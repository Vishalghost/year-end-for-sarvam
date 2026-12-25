import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import type { BuyRequest, Offer, Understood } from '../shared/types';
import { createNegotiation, next, offerTotalPaise, type EngineEvent } from './index';
import { item, request } from './testHelpers';

function random(seed: number) {
  let a = seed;
  const float = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    int: (max: number) => Math.floor(float() * max),
    pick: <T>(values: readonly T[]) => values[Math.floor(float() * values.length)]!,
    chance: (p: number) => float() < p,
  };
}
type Random = ReturnType<typeof random>;

const HOSTILE = [Number.NaN, Infinity, -Infinity, -1, 0, 0.5, 1e18, Number.MAX_SAFE_INTEGER];

function makeRequest(r: Random): BuyRequest {
  const ids = ['dal', 'rice', 'oil'].slice(0, 1 + r.int(3));
  return request(
    ids.map((id) =>
      item(id, {
        quantity: r.pick([1, 2.5, 10, 50]),
        quality: r.chance(0.3) ? 'Grade A' : null,
        maxPricePaise: r.pick([1, 100, 6000, 6025, 25000]),
      }),
    ),
    { creditDaysWanted: r.pick([0, 7, 30]) },
  );
}

/** `tame` supplies sensible values, so that runs also reach the later stages. */
function makeUnderstood(r: Random, buy: BuyRequest, tame: boolean): Understood {
  const number = (sensible: () => number) =>
    r.chance(tame ? 0.6 : 0.3) ? null : !tame && r.chance(0.3) ? r.pick(HOSTILE) : sensible();
  const chosen = buy.items.filter(() => r.chance(0.6));
  return {
    items: chosen.map((wanted) => ({
      itemId: !tame && r.chance(0.1) ? 'nothing' : wanted.id,
      available: r.chance(0.05) ? false : r.pick([true, null]),
      pricePaise: number(() => Math.round(wanted.maxPricePaise * r.pick([0.5, 0.9, 1, 1.1, 2]))),
      priceFor: tame ? 'unit' : r.pick(['unit', 'whole-quantity', 'pack', 'unclear', null]),
      quality: r.chance(0.2) ? 'B' : null,
      qualityMatches: r.pick([true, false, null]),
    })),
    deliveryChargePaise: number(() => r.pick([0, 5000])),
    deliveryDate: r.chance(0.6)
      ? null
      : r.pick(
          tame ? ['2026-12-27', '2026-12-30'] : ['2026-12-27', '2020-01-01', 'soon', '2026-02-31'],
        ),
    creditDays: number(() => r.pick([0, 7, 30])),
    answer: r.pick(['yes', 'yes', 'no', null]),
    asks: r.chance(0.1) ? r.pick(['limit', 'who-is-calling', 'repeat', 'other']) : null,
    wantsToEnd: r.chance(0.02),
  };
}

describe('random negotiations', () => {
  it('keeps the rules that must always hold', () => {
    const reached = { counter: 0, 'read-back': 0, 'confirm-order': 0, better: 0 };
    for (let seed = 1; seed <= 4000; seed += 1) {
      const r = random(seed);
      const buy = makeRequest(r);
      const limit = (id: string) => buy.items.find((i) => i.id === id)!.maxPricePaise;
      const tame = r.chance(0.6);
      let state = createNegotiation(buy);
      const fail = (why: string) => expect.unreachable(`seed ${seed}: ${why}`);
      const checkOffer = (offer: Offer) => {
        for (const entry of offer.items) {
          if (entry.available && !(entry.pricePaise! <= limit(entry.itemId))) fail('over limit');
        }
      };

      let turns = 0;
      for (let step = 0; step < 80; step += 1) {
        // The owner usually acts once an offer is ready.
        const roll = state.status === 'offer-ready' && r.chance(0.5) ? 95 : r.int(100);
        const event: EngineEvent =
          step === 0
            ? { type: 'start' }
            : roll < 80
              ? { type: 'heard', understood: makeUnderstood(r, buy, tame) }
              : roll < 90
                ? { type: 'silence' }
                : roll < 99
                  ? { type: 'owner-chose' }
                  : { type: r.pick(['supplier-left', 'owner-passed']) };
        const best = r.pick([null, Number.NaN, -1, 1, 100000, 1e12]);
        const before = state;
        const result = next(state, event, { today: '2026-12-25', bestOtherTotalPaise: best });
        state = result.state;
        const { move } = result;
        if (state === before) continue;
        if (event.type === 'heard' || event.type === 'silence') turns += 1;

        if (move.type === 'counter') {
          reached.counter += 1;
          for (const p of move.prices) {
            if (!(p.pricePaise > 0 && p.pricePaise <= limit(p.itemId))) fail('bad counter');
          }
          if (move.betterOfferExists) {
            reached.better += 1;
            const total = offerTotalPaise(buy, state.offer!);
            const complete = state.offer!.items.every((i) => i.available === true);
            if (!(complete && total !== null && best !== null && best > 0 && best < total)) {
              fail('false better offer');
            }
          }
        }
        if (move.type === 'read-back') {
          reached['read-back'] += 1;
          checkOffer(move.offer);
          if (offerTotalPaise(buy, move.offer) === null) fail('read back without a total');
        }
        if (move.type === 'confirm-order') {
          reached['confirm-order'] += 1;
          if (event.type !== 'owner-chose' || before.status !== 'offer-ready') fail('confirmed');
          checkOffer(move.offer);
        }
        if (state.status === 'offer-ready') checkOffer(state.offer!);
        if (turns >= 14 && state.status === 'talking') fail('too many turns');

        // NaN, undefined and the like would not come back the same.
        const restored = JSON.parse(JSON.stringify(state)) as typeof state;
        if (!isDeepStrictEqual(restored, state)) fail('state does not survive JSON');
        state = restored;
      }
      // Nothing but the owner can be keeping the call open after this many events.
      if (state.status === 'talking') fail('did not end');
    }
    for (const count of Object.values(reached)) expect(count).toBeGreaterThan(100);
  }, 20_000);
});
