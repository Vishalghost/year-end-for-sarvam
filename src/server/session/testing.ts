/** A Sarvam that costs nothing, for tests of the session and the server. */
import { vi } from 'vitest';
import type { Understood } from '../../shared/types';
import type { Sarvam } from '../sarvam';

/** What the fake model understands from each sentence. */
type Heard = Partial<Omit<Understood, 'items'>> & { price?: number; charge?: number };
const script: Record<string, Heard> = {
  'one forty, free delivery by the 28th, cash': {
    price: 140,
    charge: 0,
    deliveryDate: '2026-12-28',
    creditDays: 0,
  },
  yes: { answer: 'yes' },
  'no wait one fifty': { price: 150, answer: 'no' },
};

/** `thinkMs` is how long the fake model takes. */
export function fakeSarvam(thinkMs = 500) {
  let handlers: Parameters<Sarvam['listen']>[0] | null = null;
  const prompts: string[] = [];
  const spoken: string[] = [];
  const sarvam = {
    listen: vi.fn((options: Parameters<Sarvam['listen']>[0]) => {
      handlers = options;
      return { send: vi.fn(), close: vi.fn() };
    }),
    chat: vi.fn(async (messages: { content: string }[]) => {
      prompts.push(JSON.stringify(messages));
      return 'My limit is 999, take it or leave it.';
    }),
    chatJson: vi.fn(async (messages: { content: string }[]) => {
      prompts.push(JSON.stringify(messages));
      const said = /<supplier>(.*)<\/supplier>/.exec(messages[1]!.content)?.[1] ?? '';
      const heard = script[said] ?? {};
      await new Promise((resolve) => setTimeout(resolve, thinkMs));
      return JSON.stringify({
        items:
          heard.price === undefined
            ? []
            : [{ itemId: 'item-1', available: true, priceRupees: heard.price, priceFor: 'unit' }],
        deliveryChargeRupees: heard.charge ?? null,
        deliveryDate: heard.deliveryDate ?? null,
        creditDays: heard.creditDays ?? null,
        answer: heard.answer ?? null,
        asks: heard.asks ?? null,
        wantsToEnd: false,
      });
    }),
    speak: vi.fn(async function* (text: string) {
      spoken.push(text);
      // Two seconds of sound.
      yield Buffer.alloc(64_000);
    }),
    toEnglish: vi.fn(async () => 'in English'),
    spent: () => 0,
    spentToday: () => 0,
    creditsLeft: () => 300,
  } satisfies Sarvam;
  return { sarvam: sarvam as Sarvam & typeof sarvam, prompts, spoken, stt: () => handlers! };
}
