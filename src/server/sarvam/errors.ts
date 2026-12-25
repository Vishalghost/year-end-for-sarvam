export type ErrorKind =
  | 'config'
  | 'invalid-request'
  | 'bad-key'
  | 'no-credits'
  | 'not-found'
  | 'rejected'
  | 'rate-limited'
  | 'server'
  | 'network'
  | 'timeout'
  | 'aborted'
  | 'bad-response'
  | 'truncated'
  | 'credit-cap';

/**
 * Every failure this module raises. Messages are safe to log: they are built from fixed text and
 * numbers only, so they can never carry the API key or anything a person said.
 */
export class SarvamError extends Error {
  override name = 'SarvamError';

  constructor(
    readonly kind: ErrorKind,
    message: string,
    /** HTTP status, when the server gave one. */
    readonly status?: number,
  ) {
    super(message);
  }
}
