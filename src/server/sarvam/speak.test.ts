import { describe, expect, it, vi } from 'vitest';
import { hang, harness, json, testConfig, type Reply } from './testing';

const voice = { language: 'hi-IN' as const, voice: 'test_voice' };
const TEXT = 'a'.repeat(1000); // costs 2 credits

function audio(chunks: number[][], ending: 'close' | 'hang' | 'error' = 'close') {
  const state = { cancelled: false };
  const reply: Reply = () => {
    let i = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        const chunk = chunks[i++];
        if (chunk) controller.enqueue(new Uint8Array(chunk));
        else if (ending === 'close') controller.close();
        else if (ending === 'error') controller.error(new Error('socket hang up'));
        else return new Promise<void>(() => {});
      },
      cancel() {
        state.cancelled = true;
      },
    });
    return new Response(body, { headers: { 'content-type': 'audio/pcm' } });
  };
  return { reply, state };
}

async function collect(stream: AsyncIterable<Buffer>) {
  const chunks: number[][] = [];
  for await (const chunk of stream) chunks.push([...chunk]);
  return chunks;
}

const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);

function wavHeader() {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.write('data', 36);
  header.writeUInt32LE(0xffffffff, 40);
  return [...header];
}

describe('speak', () => {
  it('sends the documented request only once read', async () => {
    const h = harness(audio([range(0, 20)]).reply);
    const stream = h.sarvam.speak('नमस्ते', voice);
    expect(h.calls).toHaveLength(0);
    await expect(collect(stream)).resolves.toEqual([range(0, 20)]);
    expect(h.calls[0]!.url).toBe('https://api.sarvam.ai/text-to-speech/stream');
    expect(h.body()).toEqual({
      text: 'नमस्ते',
      language_code: 'hi-IN',
      speaker: 'test_voice',
      model: 'bulbul:v4-flash',
      output_audio_codec: 'linear16',
      speech_sample_rate: 16000,
    });
    expect(h.sarvam.spent()).toBeCloseTo((6 * 2) / 1000);
  });

  it('yields only whole samples across odd chunks', async () => {
    const chunks = [range(0, 13), [13], [14], range(15, 20), range(20, 23)];
    const h = harness(audio(chunks).reply);
    const out = await collect(h.sarvam.speak(TEXT, voice));
    expect(out.every((chunk) => chunk.length > 0 && chunk.length % 2 === 0)).toBe(true);
    // The last odd byte is half a sample, so it is dropped.
    expect(out.flat()).toEqual(range(0, 22));
  });

  it.each([1, 3, 44, 100])('strips a WAV header arriving %i bytes at a time', async (size) => {
    const all = [...wavHeader(), ...range(0, 40)];
    const chunks = range(0, Math.ceil(all.length / size)).map((i) =>
      all.slice(i * size, (i + 1) * size),
    );
    const h = harness(audio(chunks).reply);
    expect((await collect(h.sarvam.speak(TEXT, voice))).flat()).toEqual(range(0, 40));
  });

  it('keeps a very short stream', async () => {
    const h = harness(audio([[1, 2, 3, 4]]).reply);
    expect((await collect(h.sarvam.speak(TEXT, voice))).flat()).toEqual([1, 2, 3, 4]);
  });

  it('yields as audio arrives and stops on abort', async () => {
    const source = audio([range(0, 20)], 'hang');
    const h = harness(source.reply);
    const stop = new AbortController();
    const stream = h.sarvam.speak(TEXT, { ...voice, signal: stop.signal })[Symbol.asyncIterator]();
    await expect(stream.next()).resolves.toMatchObject({ done: false });
    const next = stream.next();
    const check = expect(next).rejects.toMatchObject({ kind: 'aborted' });
    stop.abort();
    await check;
    expect(source.state.cancelled).toBe(true);
    expect(h.calls[0]!.init.signal!.aborted).toBe(true);
    expect(h.sarvam.spent()).toBeCloseTo(2);
  });

  it('cancels the download at once when aborted between reads', async () => {
    const source = audio([range(0, 20), range(0, 20)], 'hang');
    const h = harness(source.reply);
    const stop = new AbortController();
    const stream = h.sarvam.speak(TEXT, { ...voice, signal: stop.signal })[Symbol.asyncIterator]();
    await stream.next();
    stop.abort();
    expect(source.state.cancelled).toBe(true);
    await expect(stream.next()).rejects.toMatchObject({ kind: 'aborted' });
  });

  it('stops the download when the caller breaks early', async () => {
    const source = audio([range(0, 20)], 'hang');
    const h = harness(source.reply);
    for await (const chunk of h.sarvam.speak(TEXT, voice)) {
      expect(chunk).toHaveLength(20);
      break;
    }
    expect(source.state.cancelled).toBe(true);
    expect(h.sarvam.spent()).toBeCloseTo(2);
  });

  it('does not call when already aborted', async () => {
    const h = harness();
    const stream = h.sarvam.speak(TEXT, { ...voice, signal: AbortSignal.abort() });
    await expect(collect(stream)).rejects.toMatchObject({ kind: 'aborted' });
    expect(h.calls).toHaveLength(0);
    expect(h.sarvam.spent()).toBe(0);
  });

  it('aborts while waiting for the response', async () => {
    const h = harness(hang);
    const stop = new AbortController();
    const check = expect(
      collect(h.sarvam.speak(TEXT, { ...voice, signal: stop.signal })),
    ).rejects.toMatchObject({ kind: 'aborted' });
    stop.abort();
    await check;
  });

  it('never retries once audio has been yielded', async () => {
    const h = harness(audio([range(0, 20)], 'error').reply);
    await expect(collect(h.sarvam.speak(TEXT, voice))).rejects.toMatchObject({ kind: 'network' });
    expect(h.calls).toHaveLength(1);
    expect(h.sarvam.spent()).toBeCloseTo(2);
  });

  it('retries once before any audio', async () => {
    vi.useFakeTimers();
    let n = 0;
    const source = audio([range(0, 20)]);
    const h = harness((url, init) => (n++ ? source.reply(url, init) : json({}, 503)));
    const pending = collect(h.sarvam.speak(TEXT, voice));
    await vi.advanceTimersByTimeAsync(1000);
    await expect(pending).resolves.toHaveLength(1);
    expect(h.sarvam.spent()).toBeCloseTo(2);
  });

  it('times out a stalled stream', async () => {
    vi.useFakeTimers();
    const source = audio([range(0, 20)], 'hang');
    const h = harness(source.reply);
    const check = expect(collect(h.sarvam.speak(TEXT, voice))).rejects.toMatchObject({
      kind: 'timeout',
    });
    await vi.advanceTimersByTimeAsync(8000);
    await check;
    expect(source.state.cancelled).toBe(true);
  });

  it.each([
    ['nothing', audio([]).reply],
    ['only a header', audio([wavHeader()]).reply],
    ['JSON', () => json({ audios: [] }, 200, { 'content-type': 'application/json' })],
  ] as [string, Reply][])('rejects a stream of %s', async (_name, reply) => {
    const h = harness(reply);
    await expect(collect(h.sarvam.speak(TEXT, voice))).rejects.toMatchObject({
      kind: 'bad-response',
    });
    expect(h.sarvam.spent()).toBeCloseTo(2);
  });

  it('refuses bad text and work over the cap without calling', async () => {
    const h = harness(undefined, testConfig({ creditCap: 1 }));
    await expect(collect(h.sarvam.speak(' ', voice))).rejects.toMatchObject({
      kind: 'invalid-request',
    });
    await expect(collect(h.sarvam.speak('a'.repeat(3501), voice))).rejects.toMatchObject({
      kind: 'invalid-request',
    });
    await expect(collect(h.sarvam.speak(TEXT, voice))).rejects.toMatchObject({
      kind: 'credit-cap',
    });
    expect(h.calls).toHaveLength(0);
  });
});
