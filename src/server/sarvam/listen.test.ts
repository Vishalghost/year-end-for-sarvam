import type { AddressInfo } from 'node:net';
import { describe, expect, it, vi } from 'vitest';
import WebSocket, { WebSocketServer } from 'ws';
import { KEEPALIVE_AFTER_MS, MAX_BUFFERED_BYTES } from './listen';
import { FAKE_KEY, harness, testConfig } from './testing';

const SECOND = 32_000;

function callbacks() {
  return {
    onPartial: vi.fn(),
    onFinal: vi.fn(),
    onSpeechStart: vi.fn(),
    onError: vi.fn(),
  };
}

async function start(config = testConfig()) {
  vi.useFakeTimers();
  const h = harness(undefined, config);
  const on = callbacks();
  const listener = h.sarvam.listen({ language: 'ta-IN', ...on });
  await vi.advanceTimersByTimeAsync(0);
  const last = () => h.sockets[h.sockets.length - 1]!;
  return { ...h, on, listener, last };
}

const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe('listen', () => {
  it('connects with the documented settings and the key in a header', async () => {
    const h = await start(testConfig({ silenceDurationMs: 700 }));
    const url = new URL(h.last().url);
    expect(url.origin + url.pathname).toBe('wss://api.sarvam.ai/speech-to-text-realtime/ws');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      language_code: 'ta-IN',
      model: 'saaras:v4',
      stream_type: 'fast',
      mode: 'transcribe',
      encoding: 'linear16',
      sample_rate: '16000',
      silence_duration_ms: '700',
    });
    expect(h.last().headers).toEqual({ 'api-subscription-key': FAKE_KEY });
    expect(h.last().url).not.toContain(FAKE_KEY);
  });

  it('passes on events and ignores empty or unknown ones', async () => {
    const h = await start();
    const socket = h.last();
    socket.emit('open');
    socket.message({ event: 'session.begin' });
    socket.message({ event: 'vad.speech_start' });
    socket.message({ event: 'transcript.partial', text: 'அறு' });
    socket.message({ event: 'transcript.final', text: '  ' });
    socket.message({ event: 'transcript.final', text: 'அறுபது' });
    socket.message({ event: 'error', is_fatal: false, code: 'chunk_too_large' });
    socket.emit('message', Buffer.from('not json'));
    socket.emit('message', Buffer.from('null'));
    expect(h.on.onSpeechStart).toHaveBeenCalledTimes(1);
    expect(h.on.onPartial.mock.calls).toEqual([['அறு']]);
    expect(h.on.onFinal.mock.calls).toEqual([['அறுபது']]);
    expect(h.on.onError).not.toHaveBeenCalled();
  });

  it('buffers early audio, bounded to the newest, in small whole-sample frames', async () => {
    const h = await start();
    h.listener.send(Buffer.alloc(SECOND, 1));
    h.listener.send(Buffer.alloc(MAX_BUFFERED_BYTES, 2));
    expect(h.last().sent).toHaveLength(0);
    expect(h.sarvam.spent()).toBe(0);
    h.last().emit('open');
    expect(h.last().bytes).toBeLessThanOrEqual(MAX_BUFFERED_BYTES);
    expect(h.last().bytes).toBeGreaterThan(MAX_BUFFERED_BYTES - 16_000);
    expect(h.last().sent.every((frame) => frame.length <= 16_000 && frame[0] === 2)).toBe(true);
    h.listener.send(Buffer.from([1, 2, 3]));
    h.listener.send(Buffer.from([4]));
    expect(
      h
        .last()
        .sent.slice(-2)
        .map((frame) => [...frame]),
    ).toEqual([
      [1, 2],
      [3, 4],
    ]);
  });

  it('pays in 15 second slices and settles what was sent on close', async () => {
    const h = await start();
    h.last().emit('open');
    h.listener.send(Buffer.alloc(SECOND));
    expect(h.sarvam.spent()).toBeCloseTo((15 * 0.49) / 60);
    h.listener.send(Buffer.alloc(19 * SECOND));
    expect(h.sarvam.spent()).toBeCloseTo((30 * 0.49) / 60);
    h.listener.close();
    expect(h.sarvam.spent()).toBeCloseTo((20 * 0.49) / 60);
  });

  it('stops with credit-cap part way through a call', async () => {
    // Room for two slices of 0.1225 and no more.
    const h = await start(testConfig({ creditCap: 0.25 }));
    h.last().emit('open');
    for (let i = 0; i < 40; i += 1) h.listener.send(Buffer.alloc(SECOND));
    expect(h.last().bytes).toBe(30 * SECOND);
    expect(h.on.onError).toHaveBeenCalledTimes(1);
    expect(h.on.onError.mock.calls[0]![0]).toMatchObject({ kind: 'credit-cap' });
    expect(h.last().ended).toBe('closed');
    expect(h.sarvam.spent()).toBeCloseTo(0.245);
  });

  it('keeps an idle connection alive with a little silence', async () => {
    const h = await start();
    h.last().emit('open');
    h.listener.send(Buffer.alloc(3200, 1));
    await tick(KEEPALIVE_AFTER_MS - 1);
    expect(h.last().sent).toHaveLength(1);
    await tick(1);
    expect(h.last().sent).toHaveLength(2);
    expect(h.last().sent[1]).toEqual(Buffer.alloc(3200));
    await tick(KEEPALIVE_AFTER_MS);
    expect(h.last().sent).toHaveLength(3);
    // Real audio puts the next one off.
    await tick(20_000);
    h.listener.send(Buffer.alloc(3200, 1));
    await tick(20_000);
    expect(h.last().sent).toHaveLength(4);
    h.listener.close();
    await tick(10 * KEEPALIVE_AFTER_MS);
    expect(h.last().sent).toHaveLength(4);
    expect(h.sarvam.spent()).toBeCloseTo((0.5 * 0.49) / 60);
  });

  it('reconnects after a drop, keeping audio sent meanwhile', async () => {
    const h = await start();
    const first = h.last();
    first.emit('open');
    h.listener.send(Buffer.alloc(3200));
    first.emit('close', 1006, '');
    expect(first.ended).toBe('terminated');
    h.listener.send(Buffer.alloc(6400, 7));
    await tick(250);
    expect(h.sockets).toHaveLength(2);
    // The replaced socket is ignored.
    first.message({ event: 'transcript.final', text: 'old' });
    first.emit('close', 1003, '');
    h.last().emit('open');
    expect(h.last().bytes).toBe(6400);
    expect(h.on.onFinal).not.toHaveBeenCalled();
    expect(h.on.onError).not.toHaveBeenCalled();
    // The dropped connection's slice counts in full.
    expect(h.sarvam.spent()).toBeCloseTo((30 * 0.49) / 60);
  });

  it('backs off and gives up after three retries, reporting once', async () => {
    const h = await start();
    for (const delay of [250, 1000, 3000]) {
      const before = h.sockets.length;
      h.last().emit('error', new Error('boom'));
      h.last().emit('close', 1011, '');
      await tick(delay - 1);
      expect(h.sockets).toHaveLength(before);
      await tick(1);
      expect(h.sockets).toHaveLength(before + 1);
    }
    h.last().emit('close', 1011, '');
    h.last().emit('close', 1011, '');
    await tick(60_000);
    expect(h.sockets).toHaveLength(4);
    expect(h.on.onError).toHaveBeenCalledTimes(1);
    expect(h.on.onError.mock.calls[0]![0]).toMatchObject({ kind: 'network' });
  });

  it('starts counting again after a healthy spell', async () => {
    const h = await start();
    for (let i = 0; i < 8; i += 1) {
      h.last().emit('open');
      await tick(11_000);
      h.last().emit('close', 1006, '');
      await tick(250);
    }
    expect(h.sockets).toHaveLength(9);
    expect(h.on.onError).not.toHaveBeenCalled();
  });

  it('retries when the connection does not open in time', async () => {
    const h = await start();
    await tick(5000);
    expect(h.sockets[0]!.ended).toBe('terminated');
    await tick(250);
    expect(h.sockets).toHaveLength(2);
  });

  it('reconnects after an unasked session end and a backend failure', async () => {
    const h = await start();
    h.last().emit('open');
    h.last().message({ event: 'session.end' });
    await tick(250);
    expect(h.sockets).toHaveLength(2);
    h.last().message({ event: 'error', is_fatal: true, code: 'unavailable', status_code: 503 });
    h.last().emit('close', 4000, '');
    await tick(1000);
    expect(h.sockets).toHaveLength(3);
  });

  it.each([
    ['close 1003 quota', 'no-credits', [['close', 1003, 'Quota exceeded']]],
    ['close 1003 rate', 'rate-limited', [['close', 1003, 'Rate limit']]],
    ['close 1003 bare', 'rejected', [['close', 1003, '']]],
    ['close 4000', 'invalid-request', [['close', 4000, 'bad language']]],
    [
      'refused upgrade',
      'bad-key',
      [
        ['error', new Error('Unexpected server response: 403')],
        ['close', 1006, ''],
      ],
    ],
  ] as [string, string, [string, ...unknown[]][]][])(
    'never reconnects after %s',
    async (_name, kind, events) => {
      const h = await start();
      for (const [event, ...args] of events) h.last().emit(event, ...args);
      await tick(60_000);
      expect(h.sockets).toHaveLength(1);
      expect(h.on.onError).toHaveBeenCalledTimes(1);
      expect(h.on.onError.mock.calls[0]![0]).toMatchObject({ kind });
    },
  );

  it.each([
    ['invalid_subscription_key', 401, 'bad-key'],
    ['invalid_request', 400, 'invalid-request'],
    ['insufficient_quota_error', undefined, 'no-credits'],
  ])('reports a fatal %s event once, without its text', async (code, status, kind) => {
    const h = await start();
    h.last().emit('open');
    const event = { event: 'error', is_fatal: true, code, status_code: status };
    h.last().message({ ...event, message: `PRIVATE ${FAKE_KEY}` });
    h.last().message(event);
    h.last().emit('close', 1003, '');
    await tick(60_000);
    expect(h.sockets).toHaveLength(1);
    expect(h.on.onError).toHaveBeenCalledTimes(1);
    const error = h.on.onError.mock.calls[0]![0] as Error;
    expect(error).toMatchObject({ kind });
    expect(error.message).not.toMatch(/PRIVATE|sk_fake/);
  });

  it('is silent after close, however often and whenever it is closed', async () => {
    for (const moment of ['before connecting', 'connecting', 'open', 'between retries']) {
      vi.useFakeTimers();
      const h = harness();
      const on = callbacks();
      const listener = h.sarvam.listen({ language: 'en-IN', ...on });
      if (moment !== 'before connecting') await tick(0);
      if (moment === 'open') h.sockets[0]!.emit('open');
      if (moment === 'between retries') h.sockets[0]!.emit('close', 1006, '');
      listener.close();
      listener.close();
      listener.send(Buffer.alloc(3200));
      await tick(120_000);
      for (const socket of h.sockets) {
        socket.emit('open');
        socket.message({ event: 'vad.speech_start' });
        socket.message({ event: 'transcript.partial', text: 'late' });
        socket.message({ event: 'transcript.final', text: 'late' });
        socket.message({ event: 'error', is_fatal: true, status_code: 401 });
        socket.emit('error', new Error('late'));
        socket.emit('close', 1003, '');
      }
      await tick(120_000);
      expect(h.sockets.length).toBe(moment === 'before connecting' ? 0 : 1);
      expect(h.sockets.every((socket) => socket.sent.length === 0)).toBe(true);
      for (const callback of Object.values(on)) expect(callback).not.toHaveBeenCalled();
    }
  });

  it('stops at once when a callback closes it, and survives one that throws', async () => {
    const h = await start();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    h.last().emit('open');
    h.on.onPartial.mockImplementationOnce(() => {
      throw new Error('boom');
    });
    h.last().message({ event: 'transcript.partial', text: 'one' });
    h.on.onFinal.mockImplementationOnce(() => h.listener.close());
    h.last().message({ event: 'transcript.final', text: 'two' });
    h.last().message({ event: 'transcript.final', text: 'three' });
    expect(h.on.onFinal).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('reports the connection limit instead of queueing', async () => {
    vi.useFakeTimers();
    const h = harness();
    const on = callbacks();
    for (let i = 0; i < 151; i += 1) h.sarvam.listen({ language: 'en-IN', ...on });
    await tick(0);
    expect(h.sockets).toHaveLength(150);
    expect(on.onError).toHaveBeenCalledTimes(1);
    expect(on.onError.mock.calls[0]![0]).toMatchObject({ kind: 'rate-limited' });
  });
});

describe('listen against a local server', () => {
  async function serve(options: ConstructorParameters<typeof WebSocketServer>[0] = {}) {
    const server = new WebSocketServer({ port: 0, host: '127.0.0.1', ...options });
    await new Promise((done) => server.once('listening', done));
    const { port } = server.address() as AddressInfo;
    const h = harness(undefined, testConfig(), {
      createSocket: (url, headers) =>
        new WebSocket(url.replace('wss://api.sarvam.ai', `ws://127.0.0.1:${port}`), { headers }),
    });
    const close = () => {
      for (const client of server.clients) client.terminate();
      return new Promise((done) => server.close(done));
    };
    return { server, h, close };
  }

  it('speaks the protocol with a real socket', async () => {
    const { server, h, close } = await serve();
    const seen: { key?: unknown; audio?: Buffer } = {};
    server.on('connection', (client, request) => {
      seen.key = request.headers['api-subscription-key'];
      client.on('message', (data) => {
        const message = JSON.parse(String(data)) as { audio: string };
        seen.audio = Buffer.from(message.audio, 'base64');
        client.send(JSON.stringify({ event: 'transcript.final', text: 'sixty' }));
      });
    });
    const on = callbacks();
    const listener = h.sarvam.listen({ language: 'en-IN', ...on });
    listener.send(Buffer.from([1, 2, 3, 4]));
    await vi.waitFor(() => expect(on.onFinal).toHaveBeenCalledWith('sixty'));
    expect(seen.key).toBe(FAKE_KEY);
    expect([...seen.audio!]).toEqual([1, 2, 3, 4]);
    listener.close();
    await close();
    expect(on.onError).not.toHaveBeenCalled();
  });

  it('treats a refused upgrade as fatal', async () => {
    let attempts = 0;
    const { h, close } = await serve({
      verifyClient: (_info: unknown, done: (ok: boolean, code?: number) => void) => {
        attempts += 1;
        done(false, 401);
      },
    });
    const on = callbacks();
    h.sarvam.listen({ language: 'en-IN', ...on });
    await vi.waitFor(() => expect(on.onError).toHaveBeenCalledTimes(1));
    expect(on.onError.mock.calls[0]![0]).toMatchObject({ kind: 'bad-key', status: 401 });
    expect(attempts).toBe(1);
    await close();
  });

  it('can be closed while still connecting', async () => {
    const { h, close } = await serve();
    const on = callbacks();
    const listener = h.sarvam.listen({ language: 'en-IN', ...on });
    await Promise.resolve();
    listener.close();
    await close();
    for (const callback of Object.values(on)) expect(callback).not.toHaveBeenCalled();
  });
});
