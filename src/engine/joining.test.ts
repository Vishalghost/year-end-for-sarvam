import { describe, expect, it } from 'vitest';
import type { Move, Offer } from '../shared/types';
import { checkWording, toPublicRequest } from './index';
import { call, item, price, request, terms } from './testHelpers';

const readBack = (over: Partial<Offer> = {}, quality: string | null = null): Move => ({
  type: 'read-back',
  offer: {
    items: [
      {
        itemId: 'dal',
        available: true,
        pricePaise: 5400,
        qualityOffered: quality,
        qualityMatches: null,
      },
    ],
    deliveryChargePaise: 0,
    deliveryDate: null,
    creditDays: 0,
    ...over,
  },
});
const pub = toPublicRequest(request());

describe('a "no" to a counter for several items', () => {
  it('keeps the price that was agreed when only the other item was refused', () => {
    const c = call(request([item('dal'), item('oil')]));
    c.say({ items: [price('dal', 6800), price('oil', 6800)], ...terms });
    c.say({ items: [price('dal', 5400), price('oil', 6500)], answer: 'no' });
    expect(c.state.items.map((i) => i.pricePaise)).toEqual([5400, 6500]);
  });

  it('still reads a refusal that repeats every number as a refusal', () => {
    const c = call(request([item('dal'), item('oil')]));
    c.say({ items: [price('dal', 6800), price('oil', 6800)], ...terms });
    c.say({ items: [price('dal', 5400), price('oil', 5400)], answer: 'no' });
    expect(c.state.items.map((i) => i.pricePaise)).toEqual([6800, 6800]);
  });
});

describe('natural words that look like forbidden ones', () => {
  it('Telugu "at the time of delivery" is not credit', () => {
    const text = 'కందిపప్పు కిలో 54 రూపాయలు, డెలివరీ ఫ్రీ, డెలివరీ అప్పుడు పేమెంట్. సరేనా?';
    expect(checkWording(text, readBack(), pub, 'te-IN')).toBe(true);
    const onCredit = 'కందిపప్పు కిలో 54 రూపాయలు, డెలివరీ ఫ్రీ, అప్పు. సరేనా?';
    expect(checkWording(onCredit, readBack(), pub, 'te-IN')).toBe(false);
  });

  it('reads the standard Telugu spelling of litre', () => {
    const oil = toPublicRequest(request([item('oil', { unit: 'litre' })]));
    const counter: Move = {
      type: 'counter',
      prices: [{ itemId: 'oil', pricePaise: 5400 }],
      betterOfferExists: false,
    };
    expect(checkWording('50 లీటరు నూనె, 54 రూపాయలకు ఇవ్వగలరా?', counter, oil, 'te-IN')).toBe(true);
  });

  it('Tamil "and" is not "other"', () => {
    const text = 'துவரம் பருப்பு கிலோ 54 ரூபாய் மற்றும் டெலிவரி ஃப்ரீ. சரியா?';
    expect(checkWording(text, readBack(), pub, 'ta-IN')).toBe(true);
  });

  it('lets a read-back name the quality the supplier offered, but not hide a number in it', () => {
    const text = 'तूर दाल premium 54 रुपये किलो, डिलीवरी फ्री। सही है?';
    expect(checkWording(text, readBack({}, 'premium'), pub, 'hi-IN')).toBe(true);
    expect(checkWording(text, readBack(), pub, 'hi-IN')).toBe(false);
    const extra = 'तूर दाल premium 60 54 रुपये किलो, डिलीवरी फ्री। सही है?';
    expect(checkWording(extra, readBack({}, 'premium 60'), pub, 'hi-IN')).toBe(false);
  });
});
