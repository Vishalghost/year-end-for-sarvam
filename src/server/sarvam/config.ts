import { z } from 'zod';
import { SarvamError } from './errors';

/** A value that does not show up when the config is logged or serialised. */
export interface Secret {
  reveal(): string;
}

export interface SarvamConfig {
  apiKey: Secret;
  /** Total the ledger may ever reach, in credits (taken as rupees). */
  creditCap: number;
  /** Only ONE server process may use a ledger file: the running total is kept in memory. */
  ledgerPath: string;
  chatTimeoutMs: number;
  /** Quiet time after which a supplier's sentence counts as finished. */
  silenceDurationMs: number;
}

const blankAsMissing = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

const blankable = <T extends z.ZodType>(schema: T) => z.preprocess(blankAsMissing, schema);

const envSchema = z.object({
  // Printable ASCII only: fetch quotes an invalid header value back in its error message.
  SARVAM_API_KEY: blankable(
    z
      .string()
      .trim()
      .regex(/^[\x21-\x7e]+$/, 'must not contain spaces or non-ASCII characters'),
  ),
  CREDIT_CAP: blankable(z.coerce.number().positive().default(300)),
  SARVAM_LEDGER_PATH: blankable(z.string().default('private/ledger.jsonl')),
  CHAT_TIMEOUT_MS: blankable(z.coerce.number().int().positive().default(8000)),
  SILENCE_DURATION_MS: blankable(z.coerce.number().int().positive().default(600)),
});

export function loadConfig(env: Record<string, string | undefined>): SarvamConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    // Name the variables only; never echo a value.
    const names = [...new Set(parsed.error.issues.map((issue) => issue.path.join('.')))];
    throw new SarvamError('config', `Check .env. Missing or invalid: ${names.join(', ')}.`);
  }
  const values = parsed.data;
  const key = values.SARVAM_API_KEY;
  return {
    apiKey: { reveal: () => key },
    creditCap: values.CREDIT_CAP,
    ledgerPath: values.SARVAM_LEDGER_PATH,
    chatTimeoutMs: values.CHAT_TIMEOUT_MS,
    silenceDurationMs: values.SILENCE_DURATION_MS,
  };
}
