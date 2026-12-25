import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Understood } from '../../shared/types';
import type { NewRequest, NewSupplier } from '../../shared/wire';
import type { Sarvam } from '../sarvam';
import type { HumanCall } from './humanCall';
import { SILENCE_MS, UNFINISHED_MS } from './humanCall';
import { CALL_LIMIT_MS, Session } from './session';

const LIMIT = 13_577;
const wanted: NewRequest = {
  ownerLanguage: 'en-IN',
  items: [{ name: 'Toor dal', quantity: 50, unit: 'kg', quality: null, maxPricePaise: LIMIT }],
  deliverBy: '2026-12-28',
  creditDaysWanted: 0,
};
const human: NewSupplier = { kind: 'human', language: 'en-IN', inviteToken: 'invite' };
const today = () => '2026-12-25';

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

function fakeSarvam() {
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
      await new Promise((resolve) => setTimeout(resolve, 500));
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
  } satisfies Sarvam;
  return { sarvam: sarvam as Sarvam & typeof sarvam, prompts, spoken, stt: () => handlers! };
}

async function humanSession(extra: NewSupplier[] = []) {
  const fake = fakeSarvam();
  const session = await Session.create(
    { request: wanted, suppliers: [human, ...extra] },
    fake.sarvam,
    today,
  );
  const call = session.seat('invite')!.call as HumanCall;
  const out = { play: vi.fn(), stop: vi.fn() };
  call.connect(out);
  const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  const say = async (text: string, ms = 3000) => {
    call.heard(text);
    await wait(ms);
  };
  const lastBhav = () => call.view().captions.findLast((c) => c.from === 'bhav')!.text;
  const toReadBack = async () => {
    call.join();
    await wait(2500);
    await say('one forty, free delivery by the 28th, cash');
    expect(lastBhav()).toMatch(/could you do/i);
    await say('yes', 600);
    expect(lastBhav()).toMatch(/is that right/i);
  };
  return { ...fake, session, call, out, wait, say, lastBhav, toReadBack };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('a call with a person', () => {
  it('goes from greeting to an approved order', async () => {
    const s = await humanSession();
    expect(s.call.status).toBe('waiting');
    await s.toReadBack();
    await s.wait(2500);
    await s.say('yes');
    expect(s.call.status).toBe('offer-ready');
    expect(s.session.view().ranking).toEqual(['s1']);

    expect(s.session.approve('s1')).toBe(true);
    expect(s.session.approve('s1')).toBe(false);
    await s.wait(3000);
    expect(s.call.status).toBe('confirmed');
    expect(s.session.over).toBe(true);
    expect(s.session.view().calls[0]!.savedPaise).toBeGreaterThan(0);
  });

  it('says it is an AI first, and never the words of a model that breaks the rules', async () => {
    const s = await humanSession();
    await s.toReadBack();
    expect(s.spoken[0]).toMatch(/\bAI\b/);
    expect(s.sarvam.chat).toHaveBeenCalled();
    expect(s.spoken.join(' ')).not.toMatch(/999|limit/);
  });

  it('never sends the limit to a model or to the supplier page', async () => {
    const s = await humanSession();
    const seen: string[] = [];
    s.session.subscribeSupplier('invite', (event) => seen.push(JSON.stringify(event)));
    await s.toReadBack();
    expect(seen.length).toBeGreaterThan(3);
    for (const text of [...s.prompts, ...seen]) {
      expect(text).not.toMatch(/13577|135\.77|maxPrice/);
    }
  });

  it('starts again with everything said when more words arrive while thinking', async () => {
    const s = await humanSession();
    s.call.join();
    await s.wait(2500);
    await s.say('one forty, free delivery', 200);
    await s.say('by the 28th, cash', 3000);
    expect(s.prompts.at(-2)).toContain('one forty, free delivery by the 28th, cash');
    expect(s.call.view().captions.filter((c) => c.from === 'bhav')).toHaveLength(2);
  });

  it('stops talking when interrupted, and does not take a yes to a half-heard read-back', async () => {
    const s = await humanSession();
    await s.toReadBack();
    expect(s.out.stop).not.toHaveBeenCalled();
    s.stt().onPartial('ye');
    await s.wait(10);
    expect(s.out.stop).toHaveBeenCalled();
    s.stt().onFinal('yes');
    await s.wait(3000);
    expect(s.call.status).toBe('talking');
    expect(s.lastBhav()).toMatch(/is that right/i);
    await s.say('yes');
    expect(s.call.status).toBe('offer-ready');
  });

  it('does not speak over a sentence that has started', async () => {
    const s = await humanSession();
    s.call.join();
    await s.wait(2500);
    s.call.heard('one forty, free delivery by the 28th, cash');
    await s.wait(300);
    s.stt().onPartial('and also');
    await s.wait(2000);
    expect(s.call.view().captions.filter((c) => c.from === 'bhav')).toHaveLength(1);
    // The sentence never finishes, so Bhav answers what it has.
    await s.wait(UNFINISHED_MS);
    expect(s.call.view().captions.filter((c) => c.from === 'bhav')).toHaveLength(2);
  });

  it('refuses an approval while the supplier is changing the offer', async () => {
    const s = await humanSession();
    await s.toReadBack();
    await s.wait(2500);
    await s.say('yes');
    s.call.heard('no wait one fifty');
    expect(s.session.approve('s1')).toBe(false);
    expect(s.session.view().chosenSupplierId).toBeNull();
    await s.wait(3000);
    expect(s.call.status).toBe('talking');
  });

  it('asks again after silence and gives up in the end', async () => {
    const s = await humanSession();
    s.call.join();
    await s.wait(2500 + SILENCE_MS + 2500);
    expect(s.call.view().captions).toHaveLength(2);
    await s.wait(3 * (SILENCE_MS + 2500));
    expect(s.call.status).toBe('ended');
    expect(s.sarvam.listen.mock.results[0]!.value.close).toHaveBeenCalled();
  });

  it('carries on in writing when the voice, the model and the transcription all fail', async () => {
    const s = await humanSession();
    s.sarvam.speak.mockImplementation(async function* () {
      yield* [];
      throw new Error('no voice');
    });
    s.sarvam.chatJson.mockRejectedValue(new Error('no model'));
    s.call.join();
    s.stt().onError(new Error('gone') as never);
    await s.wait(8000);
    await s.say('hello', 8000);
    expect(s.call.status).toBe('talking');
    expect(s.call.view().captions.map((c) => c.from)).toEqual(['bhav', 'supplier', 'bhav']);
  });

  it('ends without a word if nobody ever joins', async () => {
    const s = await humanSession();
    await s.wait(CALL_LIMIT_MS + 10);
    expect(s.call.status).toBe('ended');
    expect(s.spoken).toEqual([]);
  });

  it('leaves no timers behind', async () => {
    const s = await humanSession();
    await s.toReadBack();
    s.session.dispose();
    await s.wait(10);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('three calls at once', () => {
  const three: NewSupplier[] = [
    { kind: 'simulated', language: 'hi-IN' },
    { kind: 'simulated', language: 'ta-IN' },
    { kind: 'simulated', language: 'te-IN' },
  ];

  it('finishes, buys no voice when nobody listens, and confirms only the chosen one', async () => {
    let ready = 0;
    for (let round = 0; round < 15; round += 1) {
      const { sarvam } = fakeSarvam();
      const session = await Session.create({ request: wanted, suppliers: three }, sarvam, today);
      session.start();
      await vi.advanceTimersByTimeAsync(CALL_LIMIT_MS + 60_000);
      const view = session.view();
      for (const call of view.calls) {
        expect(['offer-ready', 'ended']).toContain(call.status);
        if (call.status === 'offer-ready') {
          expect(call.offer!.items[0]!.pricePaise).toBeLessThanOrEqual(LIMIT);
        }
      }
      expect(sarvam.speak).not.toHaveBeenCalled();
      if (view.ranking.length > 0) {
        ready += 1;
        expect(session.approve(view.ranking[0]!)).toBe(true);
        await vi.advanceTimersByTimeAsync(20_000);
        const after = session.view().calls.map((c) => c.status);
        expect(after.filter((status) => status === 'confirmed')).toHaveLength(1);
        expect(session.over).toBe(true);
      }
      session.dispose();
    }
    expect(ready).toBeGreaterThan(5);
  });

  it('speaks both sides, in different voices, to an owner who listens', async () => {
    const { sarvam } = fakeSarvam();
    const session = await Session.create({ request: wanted, suppliers: three }, sarvam, today);
    const out = { play: vi.fn(), stop: vi.fn() };
    session.call('s1')!.listen(out);
    session.start();
    await vi.advanceTimersByTimeAsync(8000);
    const voices = new Set(
      sarvam.speak.mock.calls.map(
        (args) => (args as unknown as [string, { voice: string }])[1].voice,
      ),
    );
    expect(voices.size).toBe(2);
    expect(out.play).toHaveBeenCalled();
    session.dispose();
  });
});
