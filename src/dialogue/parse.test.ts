import { describe, expect, it } from 'vitest';
import { LANGUAGES } from '../shared/types';
import { publicRequest } from './fixtures';
import { KIRANA_GOODS, lookupGood, parseOwnerRequest, parseUnderstood } from './index';

const GARBAGE = [
  '',
  'sorry, I cannot',
  '{',
  '}{',
  'null',
  '[]',
  '42',
  '"text"',
  '{}',
  '{"foo":1}',
  '{"items":"rice"}',
  '{"items":[null,1,"x",[],{}]}',
  '{"items":{"a":1},"creditDays":"ten","answer":"maybe"}',
  '{"deliveryDate":{"x":1},"wantsToEnd":"no"}',
];

const item = (itemId: string, priceRupees: unknown, more: object = {}) => ({
  itemId,
  available: true,
  priceRupees,
  priceFor: 'unit',
  quality: null,
  qualityMatches: null,
  ...more,
});

describe('parseUnderstood', () => {
  const request = publicRequest(2);

  it('never throws on garbage', () => {
    for (const reply of [...GARBAGE, undefined as unknown as string]) {
      expect(() => parseUnderstood(reply, request)).not.toThrow();
    }
    expect(parseUnderstood('not json', request)).toBeNull();
    expect(parseUnderstood('{"foo":1}', request)).toBeNull();
  });

  it('converts rupees to paise and drops unknown and repeated items', () => {
    const reply = JSON.stringify({
      items: [item('i1', 60.5), item('zz', 10), item('i1', 99), item('i2', 130)],
      deliveryChargeRupees: 0,
      deliveryDate: '2026-12-26',
      creditDays: 0,
      answer: 'yes',
      asks: null,
      wantsToEnd: null,
    });
    const understood = parseUnderstood('```json\n' + reply + '\n```', request)!;
    expect(understood.items.map((i) => [i.itemId, i.pricePaise])).toEqual([
      ['i1', 6050],
      ['i2', 13000],
    ]);
    expect(understood).toMatchObject({
      deliveryChargePaise: 0,
      deliveryDate: '2026-12-26',
      creditDays: 0,
      answer: 'yes',
      wantsToEnd: false,
    });
  });

  it('nulls values that cannot be right', () => {
    const understood = parseUnderstood(
      `{"items":[{"itemId":"i1","priceRupees":1e999,"priceFor":"unit"},
        {"itemId":"i2","priceRupees":-5}],
        "deliveryChargeRupees":-1,"deliveryDate":"2026-02-30","creditDays":1.5}`,
      request,
    )!;
    expect(understood.items.map((i) => [i.pricePaise, i.priceFor])).toEqual([
      [null, null],
      [null, null],
    ]);
    expect(understood).toMatchObject({
      deliveryChargePaise: null,
      deliveryDate: null,
      creditDays: null,
    });
  });

  it('does not assume a price is per unit', () => {
    const reply = JSON.stringify({ items: [item('i1', 60, { priceFor: null })] });
    expect(parseUnderstood(reply, request)!.items[0]!.priceFor).toBe('unclear');
  });
});

describe('parseOwnerRequest', () => {
  const said = (name: string, more: object = {}) => ({
    name,
    localName: { 'en-IN': name, 'hi-IN': 'model-hi', 'ta-IN': null, 'te-IN': null },
    quantity: 10,
    unit: 'kg',
    quality: null,
    maxPriceRupees: null,
    priceUnit: null,
    ...more,
  });
  const parse = (...items: object[]) =>
    parseOwnerRequest(JSON.stringify({ items, deliveryDate: null, creditDays: null }))!;

  it('never throws and returns null when there is nothing to use', () => {
    for (const reply of GARBAGE) expect(() => parseOwnerRequest(reply)).not.toThrow();
    expect(parseOwnerRequest('garbage')).toBeNull();
    expect(parseOwnerRequest('{"items":[{}]}')).toBeNull();
  });

  it('leaves missing values null', () => {
    const draft = parse(said('Sugar', { quantity: null, unit: null }));
    expect(draft.items[0]).toMatchObject({ quantity: null, maxPricePaise: null, quality: null });
    expect(draft).toMatchObject({ deliverBy: null, creditDaysWanted: null, tooManyItems: false });
  });

  it('prefers the built-in names, and keeps the model names for unknown goods', () => {
    const [sugar, other] = parse(said('sugar'), said('Dragon fruit')).items;
    expect(sugar!.localName['hi-IN']).toBe('चीनी');
    expect(other!.localName['hi-IN']).toBe('model-hi');
    expect(other!.localName['ta-IN']).toBe('Dragon fruit');
  });

  it('converts quintals, and flags bags instead of guessing their size', () => {
    const [rice, sugar] = parse(
      said('Rice', { quantity: 2, unit: 'quintal', maxPriceRupees: 5000, priceUnit: 'quintal' }),
      said('Sugar', { quantity: 4, unit: 'bag', maxPriceRupees: 2200, priceUnit: 'bag' }),
    ).items;
    expect(rice).toMatchObject({ quantity: 200, unit: 'kg', maxPricePaise: 5000 });
    expect(sugar).toMatchObject({
      quantity: null,
      needsPackSize: true,
      maxPricePaise: null,
      priceUnclear: true,
    });
  });

  it('does not guess what an unlabelled price on a quintal is for', () => {
    const [rice] = parse(said('Rice', { unit: 'quintal', maxPriceRupees: 50 })).items;
    expect(rice).toMatchObject({ maxPricePaise: null, priceUnclear: true });
  });

  it('keeps the first three items and says so', () => {
    const draft = parse(said('Rice'), said('Sugar'), said('Salt'), said('Ghee'));
    expect(draft.items.map((i) => i.name)).toEqual(['Rice', 'Sugar', 'Salt']);
    expect(draft.tooManyItems).toBe(true);
  });
});

describe('goods table', () => {
  it('has about forty goods, each findable by every name', () => {
    expect(KIRANA_GOODS.length).toBeGreaterThanOrEqual(40);
    for (const good of KIRANA_GOODS) {
      for (const language of LANGUAGES) {
        expect(lookupGood(good.localName[language])?.name).toBe(good.name);
      }
    }
    expect(lookupGood('  TOOR   dal ')?.name).toBe('Toor dal');
    expect(lookupGood('toor')).toBeNull();
  });
});
