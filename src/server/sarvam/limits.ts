import { SarvamError } from './errors';
import type { Service } from './ledger';

const PER_MINUTE: Record<Service, number> = {
  chat: 60,
  speak: 150,
  transcribe: 150,
  translate: 60,
};

/**
 * How long a call may wait for a slot. Translation only makes captions, so it never queues: it is
 * better dropped than allowed to delay the call.
 */
const MAX_WAIT_MS: Record<Service, number> = {
  chat: 2000,
  speak: 2000,
  transcribe: 2000,
  translate: 0,
};

/** No 60-second window holds more than the limit for a service. */
export function createRateLimits() {
  const starts: Record<Service, number[]> = { chat: [], speak: [], transcribe: [], translate: [] };
  return {
    /** Books a slot and returns how long to wait before using it. Throws rather than queue long. */
    book(service: Service): number {
      const times = starts[service];
      const now = Date.now();
      while (times.length > 0 && times[0]! <= now - 60_000) times.shift();
      const oldest = times[times.length - PER_MINUTE[service]];
      const start = oldest === undefined ? now : Math.max(now, oldest + 60_000);
      if (start - now > MAX_WAIT_MS[service]) {
        throw new SarvamError(
          'rate-limited',
          `The ${service} limit of ${PER_MINUTE[service]} a minute is used up.`,
        );
      }
      times.push(start);
      return start - now;
    },
  };
}

export type RateLimits = ReturnType<typeof createRateLimits>;

export const aborted = () => new SarvamError('aborted', 'The call was cancelled.');

/** A wait that ends at once, with an `aborted` error, if the signal fires. */
export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(aborted());
    const stop = () => {
      clearTimeout(timer);
      reject(aborted());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop);
      resolve();
    }, ms);
    signal?.addEventListener('abort', stop, { once: true });
  });
}
