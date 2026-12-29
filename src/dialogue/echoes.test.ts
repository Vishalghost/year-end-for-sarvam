import { describe, expect, it } from 'vitest';
import type { Move, Understood } from '../shared/types';
import { dropEchoes } from './understood';

const readBack: Move = {
  type: 'read-back',
  offer: {
    items: [
      { itemId: 'i1', available: true, pricePaise: 5900, qualityOffered: null, qualityMatches: null },
    ],
    deliveryChargePaise: 10000,
    deliveryDate: '2026-12-30',
    creditDays: 7,
  },
};
const said = (pricePaise: number, priceFor: 'unit' | 'whole-quantity' | 'pack'): Understood => ({
  items: [
    { itemId: 'i1', available: true, pricePaise, priceFor, quality: null, qualityMatches: null },
  ],
  deliveryChargePaise: null,
  deliveryDate: null,
  creditDays: null,
  answer: 'yes',
  asks: null,
  wantsToEnd: false,
});

describe('dropEchoes', () => {
  // Seen in real calls: "Yes, that is correct" came back as 59 for the whole quantity.
  it('drops a repeated price from a yes to the read-back', () => {
    const { items, answer } = dropEchoes(said(5900, 'whole-quantity'), readBack, 'Yes, correct.');
    expect(items[0]).toMatchObject({ pricePaise: null, priceFor: null });
    expect(answer).toBe('yes');
  });
  it('keeps a changed price, and a price for a pack', () => {
    for (const heard of [said(6100, 'unit'), said(5900, 'pack')]) {
      expect(dropEchoes(heard, readBack, 'Yes, but that is per bag.')).toEqual(heard);
    }
  });
  it('drops a pack that nobody mentioned', () => {
    const { items } = dropEchoes(said(5900, 'pack'), readBack, 'ஆமாம், சரிதான்.');
    expect(items[0]!.pricePaise).toBeNull();
  });
  it('believes a free delivery only if it was said or asked about', () => {
    const free = { ...said(5900, 'unit'), deliveryChargePaise: 0 };
    const credit: Move = { type: 'ask', term: 'credit-days', itemIds: [] };
    expect(dropEchoes(free, credit, '7 days credit.').deliveryChargePaise).toBeNull();
    expect(dropEchoes(free, credit, '7 days, delivery free.').deliveryChargePaise).toBe(0);
    expect(dropEchoes(free, { type: 'ask-free-delivery' }, 'Okay.').deliveryChargePaise).toBe(0);
  });
});
