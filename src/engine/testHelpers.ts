import type { BuyRequest, Move, RequestItem, Understood } from '../shared/types';
import { createNegotiation, next, type Context, type EngineEvent, type Negotiation } from './index';

export const context: Context = { today: '2026-12-25', bestOtherTotalPaise: null };

export function item(id: string, over: Partial<RequestItem> = {}): RequestItem {
  const names: Record<string, RequestItem['localName']> = {
    dal: { 'en-IN': 'toor dal', 'hi-IN': 'तूर दाल', 'ta-IN': 'துவரம் பருப்பு', 'te-IN': 'కందిపప్పు' },
    rice: { 'en-IN': 'rice', 'hi-IN': 'चावल', 'ta-IN': 'அரிசி', 'te-IN': 'బియ్యం' },
    oil: { 'en-IN': 'sunflower oil', 'hi-IN': 'तेल', 'ta-IN': 'எண்ணெய்', 'te-IN': 'నూనె' },
  };
  return {
    id,
    name: names[id]?.['en-IN'] ?? id,
    localName: names[id] ?? { 'en-IN': id, 'hi-IN': id, 'ta-IN': id, 'te-IN': id },
    quantity: 50,
    unit: 'kg',
    quality: null,
    maxPricePaise: 6000,
    ...over,
  };
}

export const request = (items = [item('dal')], over: Partial<BuyRequest> = {}): BuyRequest => ({
  id: 'r1',
  ownerLanguage: 'en-IN',
  items,
  deliverBy: '2026-12-28',
  creditDaysWanted: 0,
  ...over,
});

export type ItemHeard = Understood['items'][number];

export const price = (itemId: string, paise: number, over: Partial<ItemHeard> = {}): ItemHeard => ({
  itemId,
  available: true,
  pricePaise: paise,
  priceFor: 'unit',
  quality: null,
  qualityMatches: null,
  ...over,
});

export const said = (over: Partial<Understood> = {}): Understood => ({
  items: [],
  deliveryChargePaise: null,
  deliveryDate: null,
  creditDays: null,
  answer: null,
  asks: null,
  wantsToEnd: false,
  ...over,
});

/** Everything but the price, all acceptable. */
export const terms = { deliveryChargePaise: 0, deliveryDate: '2026-12-27', creditDays: 7 };

export function call(buy = request(), ctx: Context = context) {
  let state: Negotiation = createNegotiation(buy);
  const send = (event: EngineEvent, over: Partial<Context> = {}): Move => {
    const result = next(state, event, { ...ctx, ...over });
    state = result.state;
    return result.move;
  };
  send({ type: 'start' });
  return {
    send,
    say: (over: Partial<Understood> = {}, c: Partial<Context> = {}) =>
      send({ type: 'heard', understood: said(over) }, c),
    get state() {
      return state;
    },
  };
}
