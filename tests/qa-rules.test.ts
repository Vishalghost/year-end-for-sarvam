/* QA: rules in docs/architecture.md. Each failing test is a confirmed bug. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkWording, createNegotiation, next, toPublicRequest } from '../src/engine';
import { fakeSarvam } from '../src/server/session/testing';
import type { BuyRequest, Move, Understood } from '../src/shared/types';
import { humanSession } from './helpers';

const request: BuyRequest = {
  id: 'r',
  ownerLanguage: 'en-IN',
  deliverBy: '2026-12-28',
  creditDaysWanted: 0,
  items: [
    {
      id: 'item-1',
      name: 'Toor dal',
      localName: { 'en-IN': 'toor dal', 'hi-IN': 'तूर दाल', 'ta-IN': 'துவரம் பருப்பு', 'te-IN': 'కంది పప్పు' },
      quantity: 50,
      unit: 'kg',
      quality: null,
      maxPricePaise: 14_000,
    },
  ],
};
const nothing: Understood = {
  items: [],
  deliveryChargePaise: null,
  deliveryDate: null,
  creditDays: null,
  answer: null,
  asks: null,
  wantsToEnd: false,
};
const context = { today: '2026-12-25', bestOtherTotalPaise: null };

function onHold() {
  let state = next(createNegotiation(request), { type: 'start' }, context).state;
  const hear = (u: Partial<Understood>) => {
    const result = next(state, { type: 'heard', understood: { ...nothing, ...u } }, context);
    state = result.state;
    return result.move;
  };
  hear({
    items: [
      { itemId: 'item-1', available: true, pricePaise: 10_000, priceFor: 'unit', quality: null, qualityMatches: null },
    ],
    deliveryChargePaise: 0,
    deliveryDate: '2026-12-28',
    creditDays: 0,
  });
  for (let i = 0; i < 6 && state.status === 'talking'; i += 1) hear({ answer: 'yes' });
  expect(state.status).toBe('offer-ready');
  return { hear, state: () => state };
}

describe('supplier withdraws while on hold', () => {
  it('"cancel it, I am not selling" removes the offer', () => {
    const s = onHold();
    s.hear({ wantsToEnd: true });
    const chosen = next(s.state(), { type: 'owner-chose' }, context);
    expect(chosen.state.status).not.toBe('confirmed');
  });
});

describe('a supplier who repeats their price', () => {
  it('is not asked for the same counter again', () => {
    let state = next(createNegotiation(request), { type: 'start' }, context).state;
    const price = {
      items: [
        { itemId: 'item-1', available: true, pricePaise: 13_900, priceFor: 'unit' as const, quality: null, qualityMatches: null },
      ],
    };
    const hear = (u: Partial<Understood>) => {
      const result = next(state, { type: 'heard', understood: { ...nothing, ...u } }, context);
      state = result.state;
      return result.move;
    };
    const first = hear({ ...price, deliveryChargePaise: 0, deliveryDate: '2026-12-28', creditDays: 0 });
    const second = hear(price);
    expect(first.type).toBe('counter');
    expect(second.type).toBe('counter');
    expect(second).not.toEqual(first);
  });
});

describe('wording check', () => {
  const pub = toPublicRequest(request);
  const counter: Move = {
    type: 'counter',
    prices: [{ itemId: 'item-1', pricePaise: 12_600 }],
    betterOfferExists: false,
  };
  it.each([
    ['claims an order without the owner', 'Okay, order confirmed at 126 rupees a kilo.', counter],
    ['claims an order in a question turn', 'Your order is confirmed, please send it.', { type: 'ask', term: 'delivery-charge', itemIds: ['item-1'] } as Move],
    ['claims a cheaper source that does not exist', 'We can buy it for less at the next shop. Could you do 126 rupees a kilo?', counter],
  ])('%s', (_name, text, move) => {
    expect(checkWording(text, move, pub, 'en-IN')).toBe(false);
  });
});

describe('call session', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('a changed price said on hold blocks approval when the model call fails', async () => {
    const s = await humanSession();
    await s.toOnHold();
    expect(s.call.status).toBe('offer-ready');
    s.sarvam.chatJson.mockRejectedValueOnce(new Error('timeout'));
    await s.say('sorry, it is one fifty now', 200);
    expect(s.session.approve('s1')).toBe(false);
  });

  it('the greeting, which says that Bhav is an AI, is not cut off', async () => {
    const s = await humanSession();
    s.call.join();
    await s.wait(100);
    s.stt().onPartial('hel');
    s.stt().onFinal('hello');
    await s.wait(1000);
    expect(s.out.stop).not.toHaveBeenCalled();
    expect(s.spoken).toHaveLength(1);
    expect(s.spoken[0]).toMatch(/\bAI\b/);
    // What they said meanwhile is answered afterwards.
    await s.wait(3000);
    expect(s.spoken.length).toBeGreaterThan(1);
  });

  it('a second page on the same link does not silence the first when it closes', async () => {
    const s = await humanSession();
    const first = { play: vi.fn(), stop: vi.fn() };
    s.call.connect(first);
    const closeSecond = s.call.connect({ play: vi.fn(), stop: vi.fn() });
    closeSecond();
    s.call.join();
    await s.wait(500);
    expect(first.play).toHaveBeenCalled();
  });

  it('a flood of typed messages is bounded', async () => {
    const s = await humanSession([], fakeSarvam());
    s.call.join();
    await s.wait(2500);
    for (let i = 0; i < 1000; i += 1) s.call.heard('hello');
    expect(s.call.view().captions.length).toBeLessThan(200);
  });

  it('a real supplier is not told of a "lower quote" that only a simulated supplier gave', async () => {
    const s = await humanSession([{ kind: 'simulated', language: 'en-IN' }]);
    s.session.start();
    // Let the simulated supplier finish, so its total is on the table.
    await s.wait(120_000);
    expect(s.session.view().calls[1]!.status).toBe('offer-ready');
    s.call.join();
    await s.wait(2500);
    await s.say('one forty, free delivery by the 28th, cash');
    const said = s.call.view().captions.filter((c) => c.from === 'bhav').map((c) => c.text);
    expect(said.join(' ')).not.toMatch(/lower total quote/);
  });
});
