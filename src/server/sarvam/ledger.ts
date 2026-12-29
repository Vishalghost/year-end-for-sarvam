/**
 * Append-only spend record. A `reserve` line is written before each paid call and a `settle` line
 * after it, so a call cut off by a crash still counts in full.
 *
 * The file is read once, at start-up; after that the running total lives in memory. That is why
 * only ONE process (and one Ledger) may use a ledger file at a time: a second one would not see
 * the first one's spending and the cap would not hold. Writes are synchronous, so checking the cap
 * and reserving happen in one step that concurrent calls cannot interleave.
 */
import { randomUUID } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { SarvamError } from './errors';

export type Service = 'speak' | 'transcribe' | 'chat' | 'translate';

export interface Charge {
  service: Service;
  /** Characters for speech and translation, seconds for transcription, tokens for chat. */
  units: number;
  credits: number;
}

/** `maybe-billed`: no clear answer (timeout, abort, dropped connection), so it counts in full. */
export type Outcome = 'ok' | 'maybe-billed' | 'not-billed';

/** Records the result of a reserved call. Only the first use counts. */
export type Settle = (outcome: Outcome, actual?: { units: number; credits: number }) => void;

/** Sarvam prices, in rupees; one credit is taken to be one rupee. */
export const price = {
  speech: (characters: number) => (characters * 2) / 1000,
  translation: (characters: number) => (characters * 2) / 1000,
  transcription: (seconds: number) => (seconds * 0.49) / 60,
  chat: (input: number, output: number) => (input * 10 + output * 25) / 1e6,
};

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const indianDay = (ms: number) => new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 10);

interface Reservation {
  day: string;
  credits: number;
}

const isAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

export class Ledger {
  private total = 0;
  private readonly days = new Map<string, number>();
  private needsNewline = false;

  constructor(
    private readonly path: string,
    private readonly cap: number,
  ) {
    mkdirSync(dirname(path), { recursive: true });
    this.load();
  }

  spent(): number {
    return this.total;
  }

  /** What may still be spent before the cap. */
  left(): number {
    return Math.max(0, this.cap - this.total);
  }

  /** Spending reserved during the current calendar day in India. */
  spentToday(): number {
    return this.days.get(indianDay(Date.now())) ?? 0;
  }

  /** Throws `credit-cap` if the call could pass the cap. */
  reserve(charge: Charge): Settle {
    if (this.total + charge.credits > this.cap + 1e-9) {
      throw new SarvamError(
        'credit-cap',
        `Credit cap reached: ${this.total.toFixed(2)} of ${this.cap} used. ` +
          'Raise CREDIT_CAP in .env to continue.',
      );
    }
    const id = randomUUID();
    const now = Date.now();
    this.append({ type: 'reserve', id, at: new Date(now).toISOString(), ...charge });
    const day = indianDay(now);
    this.add(day, charge.credits);

    let settled = false;
    return (outcome, actual) => {
      if (settled) return;
      settled = true;
      const { units, credits } =
        outcome === 'not-billed' ? { units: 0, credits: 0 } : (actual ?? charge);
      try {
        this.append({ type: 'settle', id, outcome, units, credits });
      } catch {
        // The reservation stays counted, and a paid result is not thrown away.
        console.warn('Could not write to the spending ledger; the full reservation stays counted.');
        return;
      }
      this.add(day, credits - charge.credits);
    };
  }

  private add(day: string, credits: number): void {
    this.total += credits;
    this.days.set(day, (this.days.get(day) ?? 0) + credits);
  }

  private load(): void {
    let text: string;
    try {
      text = readFileSync(this.path, 'utf8');
    } catch (error) {
      // Any other read failure must stop spending rather than look like an empty ledger.
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw error;
    }
    this.needsNewline = text !== '' && !text.endsWith('\n');
    const calls = new Map<string, Reservation>();
    for (const line of text.split('\n')) {
      try {
        const entry = JSON.parse(line) as Record<string, unknown>;
        if (typeof entry.id !== 'string' || !isAmount(entry.credits)) continue;
        if (entry.type === 'reserve') {
          const at = Date.parse(String(entry.at));
          const day = Number.isNaN(at) ? '' : indianDay(at);
          calls.set(entry.id, { day, credits: entry.credits });
        } else {
          const call = calls.get(entry.id);
          if (call) call.credits = entry.credits;
        }
      } catch {
        // Blank or cut off by a crash. A lost settle leaves its reservation counted.
      }
    }
    for (const call of calls.values()) this.add(call.day, call.credits);
  }

  private append(line: object): void {
    const separator = this.needsNewline ? '\n' : '';
    // Set first: a write that fails part-way may leave half a line behind.
    this.needsNewline = true;
    appendFileSync(this.path, `${separator}${JSON.stringify(line)}\n`);
    this.needsNewline = false;
  }
}
