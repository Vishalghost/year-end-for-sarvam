import { SarvamError, type ErrorKind } from './errors';
import type { Charge, Ledger, Outcome, Settle } from './ledger';
import { aborted, sleep, type RateLimits } from './limits';

export const BASE_URL = 'https://api.sarvam.ai';

export interface Core {
  fetch: typeof fetch;
  apiKey: () => string;
  ledger: Ledger;
  limits: RateLimits;
}

const RETRY_DELAY_MS = 300;
/** A longer Retry-After than this is not a "quick retry", so the call fails instead. */
const MAX_RETRY_DELAY_MS = 2000;

/** The one thing looked for in an error body. Nothing from a body ever reaches a message. */
const QUOTA_CODE = 'insufficient_quota_error';

async function httpError(response: Response): Promise<SarvamError> {
  const { status } = response;
  let outOfCredits = false;
  try {
    outOfCredits = (await response.text()).includes(QUOTA_CODE);
  } catch {
    // The status is enough.
  }
  const [kind, advice]: [ErrorKind, string] =
    status === 402 || outOfCredits
      ? ['no-credits', 'The account has no credits left.']
      : status === 401 || status === 403
        ? ['bad-key', 'The API key was not accepted. Check SARVAM_API_KEY in .env.']
        : status === 404
          ? ['not-found', 'The endpoint or model was not found.']
          : status === 429
            ? ['rate-limited', 'Sarvam says the rate limit was hit.']
            : status >= 500
              ? ['server', 'Sarvam had a server error.']
              : ['invalid-request', 'The request was rejected.'];
  return new SarvamError(kind, `HTTP ${status}. ${advice}`, status);
}

/** A network failure, described without the cause's message, which may quote the request. */
export function networkError(cause: unknown): SarvamError {
  const code = (cause as { cause?: { code?: unknown } } | undefined)?.cause?.code;
  const detail = typeof code === 'string' && /^[A-Z_]{1,40}$/.test(code) ? ` (${code})` : '';
  return new SarvamError('network', `The connection to Sarvam failed${detail}.`);
}

export interface Call {
  path: string;
  body: object;
  charge: Charge;
  /** For each attempt: the longest wait for the headers, and the signal that cancels it. */
  timeoutMs: number;
  signal?: AbortSignal;
  /** Retries allowed after a 429, 503 or network failure. */
  retries: 0 | 1;
}

export interface Sent<T> {
  value: T;
  settle: Settle;
}

/**
 * Sends one paid POST. Every attempt takes a rate slot and reserves its cost, because every attempt
 * may be billed. `read` runs inside the timeout; the caller settles a successful attempt.
 */
export async function post<T>(
  core: Core,
  call: Call,
  read: (response: Response, controller: AbortController) => Promise<T>,
): Promise<Sent<T>> {
  const { signal, timeoutMs } = call;
  for (let attempt = 0; ; attempt += 1) {
    if (signal?.aborted) throw aborted();
    const wait = core.limits.book(call.charge.service);
    if (wait > 0) await sleep(wait, signal);
    const settle = core.ledger.reserve(call.charge);

    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal?.addEventListener('abort', cancel, { once: true });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);

    let error: SarvamError;
    let outcome: Outcome = 'maybe-billed';
    let retryable = false;
    let delay = RETRY_DELAY_MS;
    try {
      const response = await core.fetch(BASE_URL + call.path, {
        method: 'POST',
        headers: { 'api-subscription-key': core.apiKey(), 'Content-Type': 'application/json' },
        body: JSON.stringify(call.body),
        signal: controller.signal,
      });
      if (response.ok) {
        const value = await read(response, controller);
        if (signal?.aborted) throw aborted();
        return { value, settle };
      }
      error = await httpError(response);
      const { status } = response;
      if (status < 500 || status === 503) outcome = 'not-billed';
      retryable = error.kind !== 'no-credits' && (status === 429 || status === 503);
      const after = Number(response.headers.get('retry-after') ?? 0) * 1000;
      if (Number.isFinite(after)) delay = Math.max(delay, after);
    } catch (cause) {
      if (signal?.aborted) error = aborted();
      else if (timedOut) {
        error = new SarvamError('timeout', `No answer within ${timeoutMs / 1000} s.`);
      } else if (cause instanceof SarvamError) error = cause;
      else {
        error = networkError(cause);
        retryable = true;
      }
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
    }

    settle(outcome);
    if (!retryable || attempt >= call.retries || delay > MAX_RETRY_DELAY_MS) throw error;
    await sleep(delay, signal);
  }
}
