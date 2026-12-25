import { SarvamError } from './errors';
import { networkError, post, type Core } from './http';
import { price } from './ledger';
import { aborted } from './limits';

export const SPEECH_MODEL = 'bulbul:v4-flash';
const SAMPLE_RATE = 16000;
const MAX_CHARACTERS = 3500;
/** The longest silence from the service, before the first sound or between two chunks. */
const IDLE_TIMEOUT_MS = 8000;
const MAX_HEADER_BYTES = 4096;

export interface SpeakOptions {
  language: string;
  voice: string;
  signal?: AbortSignal;
}

/**
 * Raw PCM was asked for, so a WAV header is not expected. In case one is sent anyway, this returns
 * the audio after it, or null while more bytes are needed to decide.
 */
function withoutWavHeader(head: Buffer): Buffer | null {
  const magic = head.subarray(0, 4).toString('latin1');
  if (!'RIFF'.startsWith(magic)) return head;
  if (head.length < 12) return null;
  if (head.toString('latin1', 8, 12) !== 'WAVE') return head;
  for (let at = 12; at + 8 <= head.length;) {
    // A streamed header often has a made-up data size, so everything after it is audio.
    if (head.toString('latin1', at, at + 4) === 'data') return head.subarray(at + 8);
    const size = head.readUInt32LE(at + 4);
    at += 8 + size + (size % 2);
  }
  if (head.length > MAX_HEADER_BYTES) {
    throw new SarvamError('bad-response', 'The audio had a header that could not be read.');
  }
  return null;
}

/** Waits for one read, giving up if the service stays quiet too long. */
function within<T>(step: Promise<T>, controller: AbortController): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new SarvamError('timeout', 'The speech stream stalled.'));
      controller.abort();
    }, IDLE_TIMEOUT_MS);
    step.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

/** linear16, 16 kHz, mono. Every chunk holds whole samples. Nothing is sent until it is read. */
export async function* speak(
  core: Core,
  text: string,
  options: SpeakOptions,
): AsyncGenerator<Buffer, void, undefined> {
  const { language, voice, signal } = options;
  const characters = [...text].length;
  if (text.trim() === '' || characters > MAX_CHARACTERS) {
    throw new SarvamError('invalid-request', 'Speech needs between 1 and 3,500 characters.');
  }

  // Cancels the request. Linked to the caller's signal for as long as the stream lasts.
  const stop = new AbortController();
  const cancel = () => stop.abort();
  if (signal?.aborted) throw aborted();
  signal?.addEventListener('abort', cancel, { once: true });

  let complete = false;
  let settle: ((outcome: 'ok' | 'maybe-billed') => void) | undefined;
  try {
    const sent = await post(
      core,
      {
        path: '/text-to-speech/stream',
        body: {
          text,
          language_code: language,
          speaker: voice,
          model: SPEECH_MODEL,
          output_audio_codec: 'linear16',
          speech_sample_rate: SAMPLE_RATE,
        },
        charge: { service: 'speak', units: characters, credits: price.speech(characters) },
        timeoutMs: IDLE_TIMEOUT_MS,
        signal: stop.signal,
        // Safe: a retry only happens before the response starts, so before any audio.
        retries: 1,
      },
      async (response, controller) => {
        const type = response.headers.get('content-type') ?? '';
        if (!response.body || type.includes('json')) {
          throw new SarvamError('bad-response', 'The response was not audio.');
        }
        return { reader: response.body.getReader(), controller };
      },
    );
    settle = sent.settle;
    const { reader, controller } = sent.value;
    // `post` unlinks its own controller once the headers arrive, so link it again for the body.
    const stopReading = () => {
      controller.abort();
      void reader.cancel().catch(() => {});
    };
    stop.signal.addEventListener('abort', stopReading, { once: true });

    let head: Buffer | null = Buffer.alloc(0);
    let carry: Buffer = Buffer.alloc(0);
    let yielded = false;
    try {
      for (;;) {
        if (stop.signal.aborted) throw aborted();
        const { done, value } = await within(reader.read(), controller);
        if (stop.signal.aborted) throw aborted();
        let audio: Buffer = done ? Buffer.alloc(0) : Buffer.from(value);
        if (head) {
          head = Buffer.concat([head, audio]);
          const body = withoutWavHeader(head);
          if (body === null && !done) continue;
          audio = body ?? Buffer.alloc(0);
          head = null;
        }
        audio = Buffer.concat([carry, audio]);
        const whole = audio.length - (audio.length % 2);
        carry = audio.subarray(whole);
        if (whole > 0) {
          yielded = true;
          yield audio.subarray(0, whole);
        }
        if (done) break;
      }
    } catch (cause) {
      if (stop.signal.aborted) throw aborted();
      throw cause instanceof SarvamError ? cause : networkError(cause);
    } finally {
      // Also runs when the caller stops reading early.
      stop.signal.removeEventListener('abort', stopReading);
      stopReading();
    }
    if (!yielded) throw new SarvamError('bad-response', 'The speech stream was empty.');
    complete = true;
  } finally {
    signal?.removeEventListener('abort', cancel);
    // A stream that was cut short is billed in full as far as anyone can tell.
    settle?.(complete ? 'ok' : 'maybe-billed');
  }
}
