/* Test data only. */
import type { BuyRequest, Move, Offer, PublicRequest } from '../shared/types';
import { lookupGood } from './goods';

// The limits are odd numbers on purpose, so a test can tell if one leaks into any text.
const LIMITS = [987_654, 876_543, 765_432];

export function fullRequest(count: number, quality: string | null = null): BuyRequest {
  return {
    id: 'r1',
    ownerLanguage: 'en-IN',
    deliverBy: '2026-12-28',
    creditDaysWanted: 15,
    items: ['Toor dal', 'Sunflower oil', 'Sugar'].slice(0, count).map((name, index) => ({
      id: `i${index + 1}`,
      name,
      localName: lookupGood(name)!.localName,
      quantity: [50, 20, 25][index]!,
      unit: lookupGood(name)!.unit,
      quality: index === 0 ? quality : null,
      maxPricePaise: LIMITS[index]!,
    })),
  };
}

export function publicRequest(count: number, quality: string | null = null): PublicRequest {
  const { items, deliverBy } = fullRequest(count, quality);
  return {
    deliverBy,
    items: items.map(({ id, name, localName, quantity, unit, quality }) => ({
      id,
      name,
      localName,
      quantity,
      unit,
      quality,
    })),
  };
}

export function offer(request: PublicRequest, charge = 12_000, creditDays = 7): Offer {
  return {
    items: request.items.map((item, index) => ({
      itemId: item.id,
      available: true,
      pricePaise: [13_850, 13_000, 4_300][index]!,
      qualityOffered: null,
      qualityMatches: null,
    })),
    deliveryChargePaise: charge,
    deliveryDate: '2026-12-29',
    creditDays,
  };
}

export function allMoves(request: PublicRequest): Move[] {
  const itemIds = request.items.map((item) => item.id);
  const prices = itemIds.map((itemId, index) => ({
    itemId,
    pricePaise: [13_850, 13_000, 4_300][index]!,
  }));
  const terms = ['price', 'quality', 'delivery-date', 'delivery-charge', 'credit-days'] as const;
  const reasons = ['no-deal', 'not-available', 'supplier-left', 'too-long', 'not-chosen'] as const;
  return [
    { type: 'greet' },
    ...terms.map((term) => ({ type: 'ask' as const, term, itemIds })),
    ...terms.map((term) => ({ type: 'clarify' as const, term, itemIds })),
    { type: 'counter', prices, betterOfferExists: false },
    { type: 'counter', prices, betterOfferExists: true },
    { type: 'ask-free-delivery' },
    { type: 'ask-credit', days: 15 },
    { type: 'decline-to-share-limit' },
    { type: 'explain-who' },
    { type: 'read-back', offer: offer(request) },
    { type: 'read-back', offer: offer(request, 0, 0) },
    { type: 'hold-for-owner' },
    { type: 'confirm-order', offer: offer(request) },
    ...reasons.map((reason) => ({ type: 'end' as const, reason })),
  ];
}

export const numbersIn = (text: string): string[] => text.match(/\d+(?:\.\d+)?/g) ?? [];
