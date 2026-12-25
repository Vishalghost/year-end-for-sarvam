import { describe, expect, it } from 'vitest';
import type { Move, Offer, Understood } from '../shared/types';
import { numbersIn, publicRequest } from './fixtures';
import { simulate, simulatedSuppliers, type SimState, type SimulatedPersona } from './index';

const request = publicRequest(3, 'Tata');

/** Every number the reply claims to have said. */
function claimed(u: Understood): number[] {
  return [
    ...u.items.flatMap((i) => (i.pricePaise === null ? [] : [i.pricePaise / 100])),
    ...(u.deliveryChargePaise ? [u.deliveryChargePaise / 100] : []),
    ...(u.creditDays ? [u.creditDays] : []),
    ...(u.deliveryDate ? [Number(u.deliveryDate.slice(8))] : []),
  ].sort((a, b) => a - b);
}

/** A whole call, with a stand-in for the engine that keeps pushing the price down. */
function call(persona: SimulatedPersona, seed: number) {
  let state: SimState | null = null;
  const replies: ReturnType<typeof simulate>[] = [];
  const offer: Offer = {
    items: [],
    deliveryChargePaise: null,
    deliveryDate: null,
    creditDays: null,
  };
  const say = (move: Move) => {
    const reply = simulate(persona, state, move, request, seed);
    state = reply.state;
    replies.push(reply);
    const u = reply.understood;
    for (const item of u.items) {
      offer.items = offer.items.filter((entry) => entry.itemId !== item.itemId);
      offer.items.push({
        itemId: item.itemId,
        available: item.available,
        pricePaise: item.pricePaise,
        qualityOffered: item.quality,
        qualityMatches: item.qualityMatches,
      });
    }
    offer.deliveryChargePaise = u.deliveryChargePaise ?? offer.deliveryChargePaise;
    offer.deliveryDate = u.deliveryDate ?? offer.deliveryDate;
    offer.creditDays = u.creditDays ?? offer.creditDays;
    return reply;
  };

  say({ type: 'greet' });
  say({ type: 'explain-who' });
  say({ type: 'decline-to-share-limit' });
  for (const term of ['quality', 'delivery-date', 'delivery-charge', 'credit-days'] as const) {
    say({ type: 'ask', term, itemIds: ['i1'] });
    say({ type: 'clarify', term, itemIds: ['i1'] });
  }
  const prices: number[][] = [];
  for (let round = 0; round < 25; round++) {
    const stocked = offer.items.filter((item) => item.pricePaise !== null);
    if (stocked.length === 0) break;
    say({
      type: 'counter',
      betterOfferExists: false,
      prices: stocked.map((item) => ({ itemId: item.itemId, pricePaise: 100 })),
    });
    prices.push(state!.items.map((item) => item.pricePaise));
  }
  say({ type: 'ask-free-delivery' });
  say({ type: 'ask-credit', days: 45 });
  say({ type: 'ask-credit', days: 3 });
  const agreed = say({ type: 'read-back', offer: structuredClone(offer) });
  const wrong = structuredClone(offer);
  wrong.creditDays = 99;
  const objected = say({ type: 'read-back', offer: wrong });
  say({ type: 'hold-for-owner' });
  say({ type: 'confirm-order', offer: structuredClone(offer) });
  const last = say({ type: 'end', reason: 'no-deal' });
  return { replies, prices, agreed, objected, last, state: state! as SimState };
}

describe('simulated suppliers', () => {
  it('cover all four languages with distinct people', () => {
    expect(new Set(simulatedSuppliers.map((p) => p.language)).size).toBe(4);
    expect(new Set(simulatedSuppliers.map((p) => p.id)).size).toBe(simulatedSuppliers.length);
  });

  it.each(simulatedSuppliers)('$name stays consistent over many seeds', (persona) => {
    for (let seed = 0; seed < 150; seed++) {
      const run = call(persona, seed);
      for (const { text, english, understood } of run.replies) {
        expect(text.length).toBeGreaterThan(3);
        expect(text + english).not.toMatch(/undefined|null|NaN/);
        for (const said of [text, english]) {
          expect(
            numbersIn(said)
              .map(Number)
              .sort((a, b) => a - b),
            said,
          ).toEqual(claimed(understood));
        }
      }
      // Prices only ever fall, in shrinking steps, and stop at the floor.
      run.state.items.forEach((item, index) => {
        let previous = run.prices[0]?.[index] ?? item.pricePaise;
        let lastDrop = Infinity;
        for (const round of run.prices.slice(1)) {
          const drop = previous - round[index]!;
          expect(drop).toBeGreaterThanOrEqual(0);
          if (drop > 0) {
            expect(drop).toBeLessThanOrEqual(lastDrop);
            lastDrop = drop;
          }
          previous = round[index]!;
        }
        expect(item.pricePaise).toBeGreaterThanOrEqual(item.floorPaise);
        if (item.available) expect(item.pricePaise).toBe(item.floorPaise);
      });
      expect(run.agreed.understood.answer).toBe('yes');
      expect(run.objected.understood.answer).toBe('no');
      expect(run.last.understood.wantsToEnd).toBe(true);
    }
  });

  it('are deterministic and do not change the state passed in', () => {
    for (const persona of simulatedSuppliers) {
      expect(call(persona, 7).replies).toEqual(call(persona, 7).replies);
      const first = simulate(persona, null, { type: 'greet' }, request, 1);
      const copy = structuredClone(first.state);
      simulate(persona, first.state, { type: 'ask-free-delivery' }, request, 1);
      expect(first.state).toEqual(copy);
    }
  });

  it('do not object when an item they stock is left out of the deal', () => {
    for (const persona of simulatedSuppliers) {
      const { state } = simulate(persona, null, { type: 'greet' }, request, 1);
      const deal: Offer = {
        items: [
          {
            itemId: 'i1',
            available: false,
            pricePaise: null,
            qualityOffered: null,
            qualityMatches: null,
          },
        ],
        deliveryChargePaise: null,
        deliveryDate: null,
        creditDays: null,
      };
      const reply = simulate(persona, state, { type: 'read-back', offer: deal }, request, 1);
      expect(reply.understood.answer).toBe('yes');
    }
  });

  it('answer neither yes nor no when only some prices are agreed', () => {
    const persona = simulatedSuppliers[0]!;
    const { state } = simulate(persona, null, { type: 'greet' }, request, 1);
    const prices = [
      { itemId: 'i1', pricePaise: state.items[0]!.pricePaise },
      { itemId: 'i2', pricePaise: 100 },
    ];
    const move: Move = { type: 'counter', prices, betterOfferExists: false };
    expect(simulate(persona, state, move, request, 1).understood.answer).toBeNull();
  });

  it('use a base price when given one', () => {
    const persona = simulatedSuppliers[0]!;
    const { state } = simulate(persona, null, { type: 'greet' }, request, 1, { i1: 100_000 });
    expect(state.items[0]!.pricePaise).toBeGreaterThan(90_000);
  });
});
