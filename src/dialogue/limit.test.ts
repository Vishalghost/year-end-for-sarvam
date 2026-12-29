import { describe, expect, it } from 'vitest';
import { parseOwnerRequest } from './owner';

const reply = (items: object[]) =>
  JSON.stringify({
    items: items.map((item) => ({
      localName: {},
      quality: null,
      quantity: 50,
      unit: 'kg',
      maxPriceRupees: null,
      priceUnit: null,
      ...item,
    })),
    deliveryDate: null,
    creditDays: null,
  });
const limits = (heard: string, ...items: object[]) =>
  parseOwnerRequest(reply(items), heard)?.items.map((item) => item.maxPricePaise);
const rice = { name: 'Rice' };

describe('the price limit when the model leaves it out', () => {
  it.each([
    '50 kg rice under 60 rupees a kilo, by Friday',
    '50 kg toor dal under 60, by Friday',
    '50 kg rice, maximum 60 rupees a kilo',
    '50 kg rice, maximum price: 60 per kg, 7 days credit',
    '50 kg rice, not more than Rs. 60 per kg',
    '50 kg rice at ₹60/kg',
    'rice 50 kilo 60 rupees',
    '50 किलो चावल, ६० रुपये किलो से ज़्यादा नहीं',
    '50 கிலோ அரிசி, கிலோ 60 ரூபாய்க்குள்ள',
    '50 కిలోల బియ్యం, కిలో 60 రూపాయల లోపు',
  ])('reads it from "%s"', (heard) => {
    expect(limits(heard, rice)).toEqual([6000]);
  });

  it.each([
    '50 kg rice by Friday, 7 days credit',
    '50 kg rice for 3000 rupees',
    '50 kg rice, 3000 rupees in total',
    '50 kg rice under 6000 rupees a quintal',
    '50 kg rice under 1500 rupees a bag',
    '50 kg rice, last time 55 rupees, now under 60 rupees',
    '50 kg rice, delivery within 3 days',
    '50 kg rice, under 60 kg',
  ])('does not guess from "%s"', (heard) => {
    expect(limits(heard, rice)).toEqual([null]);
  });

  it('matches prices to items in order, only when each has one', () => {
    const two = [rice, { name: 'Sugar' }];
    expect(limits('50 kg rice under 60 and 50 kg sugar under 45', ...two)).toEqual([6000, 4500]);
    expect(limits('50 kg rice and 50 kg sugar under 45', ...two)).toEqual([null, null]);
  });

  it('keeps what the model did understand', () => {
    expect(limits('50 kg rice under 60', { ...rice, maxPriceRupees: 58 })).toEqual([5800]);
    expect(limits('rice', { ...rice, maxPriceRupees: '60', priceUnit: 'kg' })).toEqual([6000]);
  });

  it('overrules "total" only when a unit was said or a total makes no sense', () => {
    const total = (rupees: number) => ({ ...rice, maxPriceRupees: rupees, priceUnit: 'total' });
    expect(limits('50 kg rice under 60 rupees a kilo', total(60))).toEqual([6000]);
    expect(limits('50 kg toor dal under 135, by Friday', total(135))).toEqual([13500]);
    expect(limits('50 kg rice under 3000 rupees', total(3000))).toEqual([null]);
    expect(limits('50 kg rice, 60 rupees for everything', total(60))).toEqual([null]);
  });
});
