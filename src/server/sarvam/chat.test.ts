import { describe, expect, it, vi } from 'vitest';
import { chatReply, hang, harness, json, testConfig, type Reply } from './testing';

const messages = [{ role: 'user' as const, content: 'hi' }];
const options = { maxTokens: 200 };
const schema = { type: 'object' };
const run = async <T>(promise: Promise<T>) => {
  const settled = promise.then(
    (value) => ({ value, error: undefined }),
    (error: unknown) => ({ value: undefined, error }),
  );
  await vi.advanceTimersByTimeAsync(30_000);
  return settled;
};

describe('chat', () => {
  it('sends the documented request and records the real cost', async () => {
    const h = harness();
    await expect(h.sarvam.chat(messages, options)).resolves.toBe('ready');
    expect(h.calls[0]!.url).toBe('https://api.sarvam.ai/v2/chat/completions');
    expect(h.body()).toEqual({
      model: 'sarvam-105b-conversations',
      messages,
      max_tokens: 200,
      temperature: 0,
    });
    expect(h.sarvam.spent()).toBeCloseTo(0.06);
    expect(h.sarvam.spentToday()).toBeCloseTo(0.06);
  });

  it('asks for a strict schema and checks the JSON', async () => {
    let content = '{"a":1}';
    const h = harness(() => chatReply(content));
    await expect(h.sarvam.chatJson(messages, schema, options)).resolves.toBe('{"a":1}');
    expect(h.body().response_format).toEqual({
      type: 'json_schema',
      json_schema: { name: 'reply', strict: true, schema },
    });
    content = '{"a":';
    await expect(h.sarvam.chatJson(messages, schema, options)).rejects.toMatchObject({
      kind: 'bad-response',
    });
  });

  it.each([
    ['cut', 'length', 'truncated'],
    ['', 'stop', 'bad-response'],
    ['  ', 'stop', 'bad-response'],
    ['part', 'content_filter', 'bad-response'],
  ])('rejects %j finishing with %s', async (content, finish, kind) => {
    const h = harness(() => chatReply(content, finish));
    await expect(h.sarvam.chat(messages, options)).rejects.toMatchObject({ kind });
    expect(h.sarvam.spent()).toBeCloseTo(0.06);
  });

  it.each([0, -1, 1.5])('refuses maxTokens %s without calling', async (maxTokens) => {
    const h = harness();
    await expect(h.sarvam.chat(messages, { maxTokens })).rejects.toMatchObject({
      kind: 'invalid-request',
    });
    expect(h.calls).toHaveLength(0);
  });

  it.each([429, 503])('retries %i once, quickly, unbilled', async (status) => {
    vi.useFakeTimers();
    let n = 0;
    const h = harness(() => (n++ ? chatReply() : json({}, status)));
    await expect(run(h.sarvam.chat(messages, options))).resolves.toMatchObject({ value: 'ready' });
    expect(h.calls).toHaveLength(2);
    expect(h.sarvam.spent()).toBeCloseTo(0.06);
  });

  it('gives up after one retry', async () => {
    vi.useFakeTimers();
    const h = harness(() => json({}, 429));
    const { error } = await run(h.sarvam.chat(messages, options));
    expect(error).toMatchObject({ kind: 'rate-limited', status: 429 });
    expect(h.calls).toHaveLength(2);
    expect(h.sarvam.spent()).toBe(0);
  });

  it('retries a network failure once and counts the unclear attempt', async () => {
    vi.useFakeTimers();
    let n = 0;
    const h = harness(() => {
      if (!n++) throw new TypeError('fetch failed');
      return chatReply();
    });
    await expect(run(h.sarvam.chat(messages, options))).resolves.toMatchObject({ value: 'ready' });
    expect(h.sarvam.spent()).toBeGreaterThan(0.06);
  });

  it.each([
    [400, {}, 'invalid-request', 0],
    [401, {}, 'bad-key', 0],
    [403, {}, 'bad-key', 0],
    [402, {}, 'no-credits', 0],
    [429, { error: { code: 'insufficient_quota_error' } }, 'no-credits', 0],
    [500, {}, 'server', 1],
  ])('does not retry %i %j', async (status, body, kind, billed) => {
    const h = harness(() => json(body, status));
    await expect(h.sarvam.chat(messages, options)).rejects.toMatchObject({ kind, status });
    expect(h.calls).toHaveLength(1);
    expect(h.sarvam.spent() > 0 ? 1 : 0).toBe(billed);
  });

  it('does not wait out a long Retry-After', async () => {
    const h = harness(() => json({}, 429, { 'retry-after': '30' }));
    await expect(h.sarvam.chat(messages, options)).rejects.toMatchObject({ kind: 'rate-limited' });
    expect(h.calls).toHaveLength(1);
  });

  it('times out after 8 seconds, once, and counts it', async () => {
    vi.useFakeTimers();
    const h = harness(hang);
    let error: unknown;
    void h.sarvam.chat(messages, options).catch((caught: unknown) => (error = caught));
    await vi.advanceTimersByTimeAsync(7999);
    expect(error).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(error).toMatchObject({ kind: 'timeout' });
    expect(h.calls).toHaveLength(1);
    expect(h.sarvam.spent()).toBeGreaterThan(0);
  });

  it('uses the configured timeout', async () => {
    vi.useFakeTimers();
    const h = harness(hang, testConfig({ chatTimeoutMs: 100 }));
    const { error } = await run(h.sarvam.chat(messages, options));
    expect(error).toMatchObject({ kind: 'timeout' });
  });

  it('honours an abort before, during and between attempts', async () => {
    vi.useFakeTimers();
    const before = harness();
    await expect(
      before.sarvam.chat(messages, { ...options, signal: AbortSignal.abort() }),
    ).rejects.toMatchObject({ kind: 'aborted' });
    expect(before.calls).toHaveLength(0);
    expect(before.sarvam.spent()).toBe(0);

    const cases: Reply[] = [hang, () => json({}, 429)];
    for (const reply of cases) {
      const h = harness(reply);
      const stop = new AbortController();
      const pending = h.sarvam.chat(messages, { ...options, signal: stop.signal });
      const check = expect(pending).rejects.toMatchObject({ kind: 'aborted' });
      await vi.advanceTimersByTimeAsync(10);
      stop.abort();
      await check;
      expect(h.calls).toHaveLength(1);
    }
  });

  it('fails fast when the minute is used up', async () => {
    const h = harness();
    for (let i = 0; i < 60; i += 1) await h.sarvam.chat(messages, options);
    await expect(h.sarvam.chat(messages, options)).rejects.toMatchObject({ kind: 'rate-limited' });
    expect(h.calls).toHaveLength(60);
  });

  it('stops at the cap before calling', async () => {
    const h = harness(undefined, testConfig({ creditCap: 0.001 }));
    await expect(h.sarvam.chat(messages, options)).rejects.toMatchObject({ kind: 'credit-cap' });
    expect(h.calls).toHaveLength(0);
  });
});

describe('toEnglish', () => {
  const translated: Reply = () => json({ translated_text: 'Sixty rupees' });

  it('sends the documented request', async () => {
    const h = harness(translated);
    await expect(h.sarvam.toEnglish('साठ रुपये', 'hi-IN')).resolves.toBe('Sixty rupees');
    expect(h.calls[0]!.url).toBe('https://api.sarvam.ai/translate');
    expect(h.body()).toEqual({
      input: 'साठ रुपये',
      source_language_code: 'hi-IN',
      target_language_code: 'en-IN',
      model: 'sarvam-translate:v1',
    });
    expect(h.sarvam.spent()).toBeCloseTo((9 * 2) / 1000);
  });

  it('returns English and empty text without a call', async () => {
    const h = harness(translated);
    await expect(h.sarvam.toEnglish('Sixty rupees', 'en-IN')).resolves.toBe('Sixty rupees');
    await expect(h.sarvam.toEnglish(' ', 'ta-IN')).resolves.toBe(' ');
    expect(h.calls).toHaveLength(0);
    expect(h.sarvam.spent()).toBe(0);
  });

  it('does not retry', async () => {
    const h = harness(() => json({}, 429));
    await expect(h.sarvam.toEnglish('साठ', 'hi-IN')).rejects.toMatchObject({
      kind: 'rate-limited',
    });
    expect(h.calls).toHaveLength(1);
  });
});
