import type { BuyRequest, ItemOffer, Offer, PublicRequest } from '../shared/types';

export function toPublicRequest(request: BuyRequest): PublicRequest {
  return {
    items: request.items.map((item) => ({
      id: item.id,
      name: item.name,
      localName: {
        'en-IN': item.localName['en-IN'],
        'hi-IN': item.localName['hi-IN'],
        'ta-IN': item.localName['ta-IN'],
        'te-IN': item.localName['te-IN'],
      },
      quantity: item.quantity,
      unit: item.unit,
      quality: item.quality,
    })),
    deliverBy: request.deliverBy,
  };
}

const isAmount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

const linePaise = (pricePaise: number, quantity: number) => Math.round(pricePaise * quantity);

/**
 * Items plus delivery. In an offer `available: false` means "not part of this offer" (the supplier
 * does not have it, or no acceptable price was reached), so the total then covers the other items
 * only: a partial total. null means something needed is unknown (availability or price of any item,
 * or the delivery charge), or that no item is included at all.
 */
export function offerTotalPaise(request: BuyRequest, offer: Offer): number | null {
  let total = 0;
  let included = 0;
  for (const wanted of request.items) {
    const item = offer.items.find((entry) => entry.itemId === wanted.id);
    if (!item || item.available === null) return null;
    if (!item.available) continue;
    if (!isAmount(item.pricePaise)) return null;
    total += linePaise(item.pricePaise, wanted.quantity);
    included += 1;
  }
  if (included === 0 || !isAmount(offer.deliveryChargePaise)) return null;
  return total + offer.deliveryChargePaise;
}

const includedItems = (offer: Offer): ItemOffer[] =>
  offer.items.filter((item) => item.available === true && isAmount(item.pricePaise));

export const isComplete = (request: BuyRequest, offer: Offer): boolean =>
  request.items.every((wanted) => includedItems(offer).some((item) => item.itemId === wanted.id));

/**
 * What bargaining took off, over the items present in both offers, plus the change in delivery
 * charge. A rise is reported as 0. null if there is nothing comparable.
 */
export function savedPaise(
  request: BuyRequest,
  first: Offer | null,
  last: Offer | null,
): number | null {
  if (!first || !last) return null;
  if (!isAmount(first.deliveryChargePaise) || !isAmount(last.deliveryChargePaise)) return null;
  let saved = first.deliveryChargePaise - last.deliveryChargePaise;
  let common = 0;
  for (const wanted of request.items) {
    const before = includedItems(first).find((item) => item.itemId === wanted.id);
    const after = includedItems(last).find((item) => item.itemId === wanted.id);
    if (!before || !after) continue;
    saved +=
      linePaise(before.pricePaise!, wanted.quantity) -
      linePaise(after.pricePaise!, wanted.quantity);
    common += 1;
  }
  return common === 0 ? null : Math.max(0, saved);
}

/**
 * Best first: complete offers, then partial ones with more items, then lower total. Unknown totals
 * go last. Ties: earlier delivery, longer credit, supplier id. Quality and lateness do not change
 * the rank; they are for the owner to see.
 */
export function rankOffers(
  request: BuyRequest,
  offers: { supplierId: string; offer: Offer }[],
): string[] {
  const keyed = offers.map(({ supplierId, offer }) => {
    const total = offerTotalPaise(request, offer);
    const group = total === null ? 2 : isComplete(request, offer) ? 0 : 1;
    return {
      supplierId,
      numbers: [group, -includedItems(offer).length, total ?? 0],
      date: offer.deliveryDate ?? '9999-99-99',
      credit: offer.creditDays ?? -1,
    };
  });
  const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  keyed.sort(
    (a, b) =>
      a.numbers[0]! - b.numbers[0]! ||
      a.numbers[1]! - b.numbers[1]! ||
      a.numbers[2]! - b.numbers[2]! ||
      compareText(a.date, b.date) ||
      b.credit - a.credit ||
      compareText(a.supplierId, b.supplierId),
  );
  return keyed.map((entry) => entry.supplierId);
}
