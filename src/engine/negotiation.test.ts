import { describe, expect, it } from 'vitest';
import type { Move, Offer } from '../shared/types';
import {
  createNegotiation,
  next,
  offerTotalPaise,
  rankOffers,
  savedPaise,
  toPublicRequest,
} from './index';
import { nextCounter } from './negotiation';
import { call, context, item, price, request, said, terms } from './testHelpers';

const counterPrices = (move: Move) =>
  move.type === 'counter' ? move.prices.map((p) => p.pricePaise) : move.type;

/** A call at its first read-back, for one item at an acceptable price with everything known. */
function atReadBack() {
  const c = call();
  c.say({ items: [price('dal', 5500)], ...terms });
  c.say({ answer: 'yes' });
  return c;
}

describe('gathering', () => {
  it('greets, then asks all missing prices at once', () => {
    const c = createNegotiation(request([item('dal'), item('rice')]));
    const first = next(c, { type: 'start' }, context);
    expect(first.move).toEqual({ type: 'greet' });
    expect(c.status).toBe('waiting');
    expect(next(first.state, { type: 'heard', understood: said() }, context).move).toEqual({
      type: 'ask',
      term: 'price',
      itemIds: ['dal', 'rice'],
    });
  });

  it('asks each missing term in order and takes what is volunteered', () => {
    const c = call(request([item('dal', { quality: 'Grade A' })]));
    expect(c.say({ items: [price('dal', 6500)] })).toMatchObject({ term: 'quality' });
    expect(c.say({ answer: 'yes' })).toMatchObject({ term: 'delivery-date' });
    expect(c.state.offer?.items[0]?.qualityMatches).toBe(true);
    expect(c.say({ answer: 'yes' })).toMatchObject({ term: 'delivery-charge' });
    expect(c.state.deliveryDate).toBe('2026-12-28');
    expect(c.say({ deliveryChargePaise: 10000 })).toMatchObject({ term: 'credit-days' });
    expect(c.say({ answer: 'no' }).type).toBe('counter');
    expect(c.state.creditDays).toBe(0);
    expect(c.state.firstOffer?.items[0]?.pricePaise).toBe(6500);
  });

  it('asks once about a late date and then keeps what was offered', () => {
    const c = call();
    const move = c.say({ items: [price('dal', 5500)], ...terms, deliveryDate: '2026-12-30' });
    expect(move).toEqual({ type: 'ask', term: 'delivery-date', itemIds: ['dal'] });
    expect(c.say({ answer: 'no' }).type).toBe('counter');
    expect(c.state.deliveryDate).toBe('2026-12-30');
  });
});

describe('prices', () => {
  it('divides a whole-quantity price only into whole paise', () => {
    const good = call();
    good.say({ items: [price('dal', 300000, { priceFor: 'whole-quantity' })] });
    expect(good.state.offer?.items[0]?.pricePaise).toBe(6000);
    const bad = call();
    const move = bad.say({ items: [price('dal', 300001, { priceFor: 'whole-quantity' })] });
    expect(move).toEqual({ type: 'clarify', term: 'price', itemIds: ['dal'] });
  });

  it.each([
    ['pack', price('dal', 5000, { priceFor: 'pack' })],
    ['unclear', price('dal', 5000, { priceFor: 'unclear' })],
    ['unstated unit', price('dal', 5000, { priceFor: null })],
    ['zero', price('dal', 0)],
    ['negative', price('dal', -5000)],
    ['fraction of a paisa', price('dal', 5000.5)],
    ['NaN', price('dal', Number.NaN)],
    ['far too low', price('dal', 1499)],
    ['far too high', price('dal', 24001)],
  ])('clarifies twice and then gives up: %s', (_, heard) => {
    const c = call();
    expect(c.say({ items: [heard] }).type).toBe('clarify');
    expect(c.say({ items: [heard] }).type).toBe('clarify');
    expect(c.say({ items: [heard] })).toEqual({ type: 'end', reason: 'no-deal' });
  });

  it('forgets an earlier price when a later one is unclear', () => {
    const c = call();
    c.say({ items: [price('dal', 5500)] });
    const move = c.say({ items: [price('dal', 9000, { priceFor: 'pack' })] });
    expect(move).toMatchObject({ type: 'clarify', term: 'price' });
  });

  it('leaves out an item whose price never comes and goes on with the rest', () => {
    const c = call(request([item('dal'), item('rice')]));
    c.say({ items: [price('dal', 5500)] });
    expect(c.say()).toMatchObject({ type: 'clarify', itemIds: ['rice'] });
    expect(c.say()).toMatchObject({ type: 'clarify', itemIds: ['rice'] });
    expect(c.say()).toMatchObject({ term: 'delivery-date', itemIds: ['dal'] });
  });
});

describe('bargaining', () => {
  it('concedes in shrinking steps and never reaches the limit', () => {
    const c = call();
    const seen = [counterPrices(c.say({ items: [price('dal', 6800)], ...terms }))];
    seen.push(counterPrices(c.say({ answer: 'no' })));
    seen.push(counterPrices(c.say({ answer: 'no' })));
    expect(seen).toEqual([[5400], [5700], [5850]]);
    expect(c.say({ answer: 'no' })).toEqual({ type: 'end', reason: 'no-deal' });
  });

  it('accepts a price at or below the next counter', () => {
    const c = call();
    c.say({ items: [price('dal', 6800)], ...terms });
    const move = c.say({ items: [price('dal', 5400)] });
    expect(move).toMatchObject({ type: 'read-back' });
    expect(c.state.offer?.items[0]?.pricePaise).toBe(5400);
  });

  it('takes a bare yes as the counter, and a different number over the yes', () => {
    const yes = call();
    yes.say({ items: [price('dal', 6800)], ...terms });
    yes.say({ answer: 'yes' });
    expect(yes.state.offer?.items[0]?.pricePaise).toBe(5400);
    const other = call();
    other.say({ items: [price('dal', 6800)], ...terms });
    other.say({ answer: 'yes', items: [price('dal', 5800)] });
    expect(other.state.offer?.items[0]?.pricePaise).toBe(5800);
  });

  it('does not treat a refused counter as their price', () => {
    const c = call();
    c.say({ items: [price('dal', 6800)], ...terms });
    c.say({ answer: 'no', items: [price('dal', 5400)] });
    expect(c.state.offer?.items[0]?.pricePaise).toBe(6800);
  });

  it('never counters above their ask or below an earlier counter', () => {
    expect(nextCounter(5000, 6000, [5400])).toBe(5400);
    const c = call();
    c.say({ items: [price('dal', 6800)], ...terms });
    expect(c.say({ items: [price('dal', 5000)] })).toMatchObject({ type: 'read-back' });
  });

  it('counters several items at once and offers a visibly partial deal', () => {
    const c = call(request([item('dal'), item('rice'), item('oil')]));
    const move = c.say({
      items: [price('dal', 6800), price('rice', 9000), price('oil', 0, { available: false })],
      ...terms,
    });
    expect(counterPrices(move)).toEqual([5400, 5400]);
    c.say({ items: [price('dal', 5400)] });
    c.say({ answer: 'no' });
    const readBack = c.say({ answer: 'no' });
    expect(readBack.type).toBe('read-back');
    expect(c.state.offer?.items.map((i) => [i.available, i.pricePaise])).toEqual([
      [true, 5400],
      [false, null],
      [false, null],
    ]);
  });

  it('ends when nothing is available', () => {
    const c = call();
    const move = c.say({ items: [price('dal', 0, { available: false, pricePaise: null })] });
    expect(move).toEqual({ type: 'end', reason: 'not-available' });
  });

  it('asks once for free delivery and once for credit', () => {
    const c = call(request([item('dal')], { creditDaysWanted: 15 }));
    c.say({ items: [price('dal', 5500)], ...terms, deliveryChargePaise: 10000 });
    expect(c.say({ answer: 'yes' })).toEqual({ type: 'ask-free-delivery' });
    expect(c.say({ answer: 'no' })).toEqual({ type: 'ask-credit', days: 15 });
    expect(c.say({ answer: 'yes' }).type).toBe('read-back');
    expect(c.state.offer).toMatchObject({ deliveryChargePaise: 10000, creditDays: 15 });
  });

  it('claims a better offer only when there is one for a complete offer', () => {
    const ctx = { ...context, bestOtherTotalPaise: 200000 };
    const c = call(request(), ctx);
    const move = c.say({ items: [price('dal', 6800)], ...terms });
    expect(move).toMatchObject({ betterOfferExists: true });
    expect(c.send({ type: 'silence' }, { bestOtherTotalPaise: null })).toMatchObject({
      betterOfferExists: false,
    });
    expect(c.say({ answer: 'no' }, { bestOtherTotalPaise: 340000 })).toMatchObject({
      betterOfferExists: false,
    });
    const partial = call(request([item('dal'), item('rice')]), ctx);
    expect(
      partial.say({
        items: [price('dal', 6800), price('rice', 0, { available: false })],
        ...terms,
      }),
    ).toMatchObject({ betterOfferExists: false });
  });
});

describe('read-back and the owner', () => {
  it('needs a clear yes, then holds, then confirms only for the owner', () => {
    const c = atReadBack();
    expect(c.state.lastMove?.type).toBe('read-back');
    expect(c.say().type).toBe('read-back');
    expect(c.send({ type: 'owner-chose' }).type).toBe('read-back');
    expect(c.say({ answer: 'yes' })).toEqual({ type: 'hold-for-owner' });
    expect(c.state.status).toBe('offer-ready');
    expect(c.send({ type: 'silence' })).toEqual({ type: 'hold-for-owner' });
    expect(c.send({ type: 'owner-chose' }).type).toBe('confirm-order');
    expect(c.state.status).toBe('confirmed');
  });

  it('reads back again when a yes comes with a change', () => {
    const c = atReadBack();
    const move = c.say({ answer: 'yes', deliveryChargePaise: 5000 });
    expect(move.type).not.toBe('hold-for-owner');
    expect(c.state.status).toBe('talking');
  });

  it('withdraws readiness when terms change before the owner chooses', () => {
    const c = atReadBack();
    c.say({ answer: 'yes' });
    c.say({ items: [price('dal', 7000)] });
    expect(c.state.status).toBe('talking');
    const before = c.state;
    c.send({ type: 'owner-chose' });
    expect(c.state).toBe(before);
  });

  it('ends as not chosen when the owner passes', () => {
    const c = atReadBack();
    expect(c.send({ type: 'owner-passed' })).toEqual({ type: 'end', reason: 'not-chosen' });
  });
});

describe('side questions and limits', () => {
  it('declines, explains and repeats without losing the question', () => {
    const c = call();
    c.say({ items: [price('dal', 6800)], ...terms });
    expect(c.say({ asks: 'limit' })).toEqual({ type: 'decline-to-share-limit' });
    expect(c.say({ answer: 'yes' }).type).toBe('counter');
    expect(c.state.offer?.items[0]?.pricePaise).toBe(6800);
    expect(c.say({ asks: 'who-is-calling' })).toEqual({ type: 'explain-who' });
    expect(c.say().type).toBe('counter');
    expect(c.say({ asks: 'repeat' }).type).toBe('counter');
    expect(c.say({ answer: 'yes' }).type).toBe('read-back');
    expect(c.state.offer?.items[0]?.pricePaise).toBe(5400);
  });

  it('does not repeat a read-back whose terms have since changed', () => {
    const c = atReadBack();
    c.say({ asks: 'who-is-calling', items: [price('dal', 7000)] });
    const move = c.say({ asks: 'repeat' });
    expect(move.type).toBe('counter');
    expect(c.say({ answer: 'yes' }).type).toBe('read-back');
  });

  it('leaves after three silences in a row', () => {
    const c = call();
    c.send({ type: 'silence' });
    c.send({ type: 'silence' });
    c.say();
    c.send({ type: 'silence' });
    c.send({ type: 'silence' });
    expect(c.send({ type: 'silence' })).toEqual({ type: 'end', reason: 'supplier-left' });
  });

  it('ends a call that goes on too long', () => {
    const c = call();
    let move: Move = { type: 'greet' };
    for (let turn = 0; turn < 14; turn += 1) move = c.say({ asks: 'limit' });
    expect(move).toEqual({ type: 'end', reason: 'too-long' });
  });

  it('ends when the supplier wants to', () => {
    expect(call().say({ wantsToEnd: true })).toEqual({ type: 'end', reason: 'supplier-left' });
  });

  it('never mutates its inputs', () => {
    const buy = request();
    const state = next(createNegotiation(buy), { type: 'start' }, context).state;
    const frozen = JSON.stringify(state);
    next(state, { type: 'heard', understood: said({ items: [price('dal', 6800)] }) }, context);
    expect(JSON.stringify(state)).toBe(frozen);
  });
});

describe('offers', () => {
  const offer = (prices: (number | null)[], charge: number | null = 1000): Offer => ({
    items: prices.map((p, i) => ({
      itemId: ['dal', 'rice'][i]!,
      available: p !== null,
      pricePaise: p,
      qualityOffered: null,
      qualityMatches: null,
    })),
    deliveryChargePaise: charge,
    deliveryDate: '2026-12-27',
    creditDays: 0,
  });
  const two = request([item('dal'), item('rice')]);

  it('totals what is included and is null when something is unknown', () => {
    expect(offerTotalPaise(two, offer([100, 200]))).toBe(16000);
    expect(offerTotalPaise(two, offer([100, null]))).toBe(6000);
    expect(offerTotalPaise(two, offer([null, null]))).toBeNull();
    expect(offerTotalPaise(two, offer([100, 200], null))).toBeNull();
    expect(offerTotalPaise(two, offer([100]))).toBeNull();
  });

  it('counts savings over the same items and never below zero', () => {
    expect(savedPaise(two, offer([100, 200]), offer([90, null], 0))).toBe(1500);
    expect(savedPaise(two, offer([100, 200]), offer([150, 200]))).toBe(0);
    expect(savedPaise(two, null, offer([100, 200]))).toBeNull();
  });

  it('ranks complete offers first, then by total', () => {
    expect(
      rankOffers(two, [
        { supplierId: 'partial', offer: offer([1, null]) },
        { supplierId: 'dear', offer: offer([200, 200]) },
        { supplierId: 'unknown', offer: offer([1, 1], null) },
        { supplierId: 'b', offer: offer([100, 200]) },
        { supplierId: 'a', offer: offer([100, 200]) },
      ]),
    ).toEqual(['a', 'b', 'dear', 'partial', 'unknown']);
  });

  it('strips private fields for suppliers', () => {
    const shown = JSON.stringify(toPublicRequest(request()));
    expect(shown).not.toContain('6000');
    expect(shown).not.toContain('creditDaysWanted');
  });
});
