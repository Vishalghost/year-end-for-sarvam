import WebSocket from 'ws';
import { SarvamError, type ErrorKind } from './errors';
import { price, type Ledger, type Outcome, type Settle } from './ledger';
import type { RateLimits } from './limits';

export const TRANSCRIPTION_MODEL = 'saaras:v4';
const URL_BASE = 'wss://api.sarvam.ai/speech-to-text-realtime/ws';

/** 16 kHz, 16-bit, mono. */
const BYTES_PER_SECOND = 32_000;
/** The service's per-message limit for `stream_type=fast`. */
const MAX_FRAME_BYTES = 16_000;
/** Audio held while there is no open socket. Older audio is dropped first. */
export const MAX_BUFFERED_BYTES = 5 * BYTES_PER_SECOND;
/** Audio is paid for in advance, this much at a time. */
export const SLICE_SECONDS = 15;
const SLICE_BYTES = SLICE_SECONDS * BYTES_PER_SECOND;
/**
 * The service closes a session after 60 s without audio. A ping does not count as audio, so a
 * short stretch of silence is sent (and billed) instead: 0.1 s every 30 s.
 */
export const KEEPALIVE_AFTER_MS = 30_000;
const KEEPALIVE_BYTES = BYTES_PER_SECOND / 10;
const CONNECT_TIMEOUT_MS = 5000;
const RECONNECT_DELAYS_MS = [250, 1000, 3000];
/** A connection that lasted this long was healthy, so the retry count starts again. */
const STABLE_AFTER_MS = 10_000;

export interface ListenOptions {
  language: string;
  onPartial(text: string): void;
  onFinal(text: string): void;
  onSpeechStart(): void;
  /** Called at most once. The listener is closed by then and nothing else is called. */
  onError(error: SarvamError): void;
}

export interface Listener {
  send(pcm16k: Buffer): void;
  close(): void;
}

/** The part of a `ws` socket that is used, so that tests can supply their own. */
export interface SocketLike {
  on(event: string, handler: (...args: never[]) => void): unknown;
  send(data: string): void;
  close(): void;
  terminate(): void;
}

export type CreateSocket = (url: string, headers: Record<string, string>) => SocketLike;

export const createWebSocket: CreateSocket = (url, headers) => new WebSocket(url, { headers });

export interface ListenCore {
  createSocket: CreateSocket;
  apiKey: () => string;
  ledger: Ledger;
  limits: RateLimits;
  silenceDurationMs: number;
}

const fatal = (kind: ErrorKind, status?: number) =>
  new SarvamError(kind, `Live transcription stopped: ${REASONS[kind] ?? 'it failed'}.`, status);

const REASONS: Partial<Record<ErrorKind, string>> = {
  'bad-key': 'the API key was not accepted',
  'no-credits': 'the account has no credits left',
  'rate-limited': 'the rate limit was hit',
  'invalid-request': 'the service rejected the request',
  rejected: 'the service refused the connection (rate limit, quota or key)',
  network: 'the connection was lost and could not be restored',
};

/** For a failure that reconnecting cannot fix, what kind it is; otherwise null. */
function fatalKind(status: number | undefined, code: string): ErrorKind | null {
  if (status === 401 || status === 403 || code === 'invalid_subscription_key') return 'bad-key';
  if (status === 402 || code === 'insufficient_quota_error') return 'no-credits';
  if (status === 400 || status === 404 || status === 413 || status === 422) {
    return 'invalid-request';
  }
  if (code === 'invalid_request' || code === 'invalid_model') return 'invalid-request';
  return null;
}

/** 1003: rate limit, quota or key. 4000: the service turned the request down. */
function closeKind(code: number, reason: string): ErrorKind | null {
  if (code === 4000) return 'invalid-request';
  if (code !== 1003) return null;
  if (/quota|credit/i.test(reason)) return 'no-credits';
  if (/rate/i.test(reason)) return 'rate-limited';
  if (/key|auth|subscription/i.test(reason)) return 'bad-key';
  return 'rejected';
}

export function listen(core: ListenCore, options: ListenOptions): Listener {
  const query = new URLSearchParams({
    language_code: options.language,
    model: TRANSCRIPTION_MODEL,
    stream_type: 'fast',
    mode: 'transcribe',
    encoding: 'linear16',
    sample_rate: '16000',
    silence_duration_ms: String(core.silenceDurationMs),
  });

  let closed = false;
  let socket: SocketLike | null = null;
  let open = false;
  let failedAttempts = 0;
  let lastAudioAt = 0;
  let queue: Buffer[] = [];
  let queuedBytes = 0;
  /** An odd last byte, kept until the rest of its sample arrives. */
  let carry: Buffer = Buffer.alloc(0);
  let slice: { settle: Settle; used: number } | null = null;
  let openedAt = 0;
  /** HTTP-like status of the current connection's failure, if the service gave one. */
  let status: number | undefined;
  let connectTimer: NodeJS.Timeout | undefined;
  let retryTimer: NodeJS.Timeout | undefined;
  let keepaliveTimer: NodeJS.Timeout | undefined;

  /** Runs a caller's callback. Its failure must not crash the socket handler. */
  function notify(callback: () => void): void {
    try {
      callback();
    } catch {
      console.warn('A transcription callback threw an error.');
    }
  }

  function settleSlice(outcome: Outcome): void {
    if (!slice) return;
    const seconds = slice.used / BYTES_PER_SECOND;
    slice.settle(
      outcome,
      outcome === 'ok' ? { units: seconds, credits: price.transcription(seconds) } : undefined,
    );
    slice = null;
  }

  function shutDown(outcome: Outcome): void {
    closed = true;
    clearTimeout(connectTimer);
    clearTimeout(retryTimer);
    clearTimeout(keepaliveTimer);
    settleSlice(outcome);
    queue = [];
    queuedBytes = 0;
    const current = socket;
    socket = null;
    if (current) {
      if (open) current.close();
      else current.terminate();
    }
    open = false;
  }

  function fail(error: SarvamError, outcome: Outcome = 'maybe-billed'): void {
    if (closed) return;
    shutDown(outcome);
    notify(() => options.onError(error));
  }

  /** Pays for and sends one message of audio. */
  function transmit(audio: Buffer): void {
    let left = audio.length;
    try {
      while (left > 0) {
        if (!slice || slice.used >= SLICE_BYTES) {
          settleSlice('ok');
          const settle = core.ledger.reserve({
            service: 'transcribe',
            units: SLICE_SECONDS,
            credits: price.transcription(SLICE_SECONDS),
          });
          slice = { settle, used: 0 };
        }
        const part = Math.min(left, SLICE_BYTES - slice.used);
        slice.used += part;
        left -= part;
      }
    } catch (error) {
      fail(
        error instanceof SarvamError
          ? error
          : new SarvamError('config', 'Could not write to the spending ledger.'),
        'ok',
      );
      return;
    }
    lastAudioAt = Date.now();
    try {
      socket!.send(JSON.stringify({ event: 'audio_input', audio: audio.toString('base64') }));
    } catch {
      // The socket's close event follows and handles the reconnect.
    }
  }

  function keepalive(): void {
    clearTimeout(keepaliveTimer);
    const due = lastAudioAt + KEEPALIVE_AFTER_MS - Date.now();
    keepaliveTimer = setTimeout(
      () => {
        if (closed || !open) return;
        if (Date.now() - lastAudioAt >= KEEPALIVE_AFTER_MS) transmit(Buffer.alloc(KEEPALIVE_BYTES));
        if (!closed) keepalive();
      },
      Math.max(0, due),
    );
  }

  function onMessage(data: unknown): void {
    let message: Record<string, unknown>;
    try {
      message = JSON.parse(String(data)) as Record<string, unknown>;
      if (typeof message !== 'object' || message === null) return;
    } catch {
      return;
    }
    const text = typeof message.text === 'string' ? message.text : '';
    switch (message.event) {
      case 'vad.speech_start':
        notify(() => options.onSpeechStart());
        break;
      case 'transcript.partial':
        if (text.trim()) notify(() => options.onPartial(text));
        break;
      case 'transcript.final':
        if (text.trim()) notify(() => options.onFinal(text));
        break;
      case 'error': {
        if (message.is_fatal !== true) break;
        status = typeof message.status_code === 'number' ? message.status_code : undefined;
        const code = typeof message.code === 'string' ? message.code : '';
        const kind = fatalKind(status, code);
        if (kind) fail(fatal(kind, status));
        // Otherwise the close that follows leads to a reconnect.
        break;
      }
      case 'session.end':
        // We never ask for the end, so the service is giving up on this session.
        drop(1000, '');
        break;
    }
  }

  /** The current connection is gone or unusable. */
  function drop(code: number, reason: string): void {
    if (closed || !socket) return;
    let kind = closeKind(code, reason) ?? fatalKind(status, '');
    // 4000 also covers "backend unavailable", which is worth another try.
    if (code === 4000 && status !== undefined && status >= 500) kind = null;
    if (kind === 'rejected' && status === 429) kind = 'rate-limited';
    if (kind) return fail(fatal(kind, status));

    clearTimeout(connectTimer);
    clearTimeout(keepaliveTimer);
    const dead = socket;
    socket = null;
    if (open && Date.now() - openedAt >= STABLE_AFTER_MS) failedAttempts = 0;
    open = false;
    // What the service received is unknown, so the whole slice counts.
    settleSlice('maybe-billed');
    dead.terminate();

    const delay = RECONNECT_DELAYS_MS[failedAttempts];
    failedAttempts += 1;
    if (delay === undefined) {
      return fail(fatal(status === 429 ? 'rate-limited' : 'network', status));
    }
    retryTimer = setTimeout(connect, delay);
  }

  function connect(): void {
    if (closed) return;
    let wait: number;
    try {
      wait = core.limits.book('transcribe');
    } catch (error) {
      return fail(error as SarvamError);
    }
    if (wait > 0) retryTimer = setTimeout(openSocket, wait);
    else openSocket();
  }

  function openSocket(): void {
    if (closed) return;
    let current: SocketLike;
    try {
      current = core.createSocket(`${URL_BASE}?${query}`, {
        'api-subscription-key': core.apiKey(),
      });
    } catch {
      return fail(new SarvamError('network', 'Could not open the transcription connection.'));
    }
    socket = current;
    status = undefined;
    // Events from a socket that has been replaced or closed are ignored.
    const live = () => !closed && socket === current;

    current.on('open', () => {
      if (!live()) return;
      clearTimeout(connectTimer);
      open = true;
      openedAt = lastAudioAt = Date.now();
      const waiting = queue;
      queue = [];
      queuedBytes = 0;
      for (const audio of waiting) {
        if (!live()) return;
        transmit(audio);
      }
      if (live()) keepalive();
    });
    current.on('message', (data: unknown) => {
      if (live()) onMessage(data);
    });
    current.on('error', (error: Error) => {
      // A refused upgrade is only reported as a message such as "Unexpected server response: 401".
      const match = /Unexpected server response: (\d{3})/.exec(error.message);
      if (match) status = Number(match[1]);
    });
    current.on('close', (code: number, reason: unknown) => {
      if (live()) drop(code, String(reason ?? ''));
    });
    connectTimer = setTimeout(() => {
      if (live()) drop(1006, '');
    }, CONNECT_TIMEOUT_MS);
  }

  // Deferred, so that no callback can run before `listen` has returned.
  queueMicrotask(connect);

  return {
    send(pcm) {
      if (closed) return;
      const joined = Buffer.concat([carry, pcm]);
      const whole = joined.length - (joined.length % 2);
      carry = joined.subarray(whole);
      for (let at = 0; at < whole && !closed; at += MAX_FRAME_BYTES) {
        const frame = joined.subarray(at, Math.min(whole, at + MAX_FRAME_BYTES));
        if (open) transmit(frame);
        else {
          queue.push(frame);
          queuedBytes += frame.length;
          while (queuedBytes > MAX_BUFFERED_BYTES) queuedBytes -= queue.shift()!.length;
        }
      }
    },
    close() {
      if (!closed) shutDown('ok');
    },
  };
}
