import { z } from 'zod';
import type { PublicRequest, Understood } from '../shared/types';
import { isDate } from './format';
import { amount, days, flag, readJson, text, toPaise } from './schema';

const itemShape = z.object({
  itemId: z.string(),
  available: flag,
  priceRupees: amount,
  priceFor: z.enum(['unit', 'whole-quantity', 'pack', 'unclear']).nullable().catch(null),
  quality: text,
  qualityMatches: flag,
});

const replyShape = z.object({
  items: z.array(z.unknown()).catch([]),
  deliveryChargeRupees: amount,
  deliveryDate: text,
  creditDays: days,
  answer: z.enum(['yes', 'no']).nullable().catch(null),
  asks: z.enum(['limit', 'who-is-calling', 'repeat', 'other']).nullable().catch(null),
  wantsToEnd: flag,
});

export function parseUnderstood(json: string, request: PublicRequest): Understood | null {
  const raw = readJson(json);
  if (typeof raw !== 'object' || raw === null) return null;
  if (!Object.keys(replyShape.shape).some((key) => key in raw)) return null;
  const reply = replyShape.safeParse(raw);
  if (!reply.success) return null;

  const known = new Set(request.items.map((item) => item.id));
  const items: Understood['items'] = [];
  for (const entry of reply.data.items) {
    const parsed = itemShape.safeParse(entry);
    if (!parsed.success || !known.delete(parsed.data.itemId)) continue;
    const { itemId, available, priceRupees, priceFor, quality, qualityMatches } = parsed.data;
    const pricePaise = toPaise(priceRupees) || null;
    items.push({
      itemId,
      available,
      pricePaise,
      // A price whose basis is not stated must be asked again, not assumed to be per unit.
      priceFor: pricePaise === null ? null : (priceFor ?? 'unclear'),
      quality,
      qualityMatches,
    });
  }

  const { deliveryChargeRupees, deliveryDate, creditDays, answer, asks, wantsToEnd } = reply.data;
  return {
    items,
    deliveryChargePaise: toPaise(deliveryChargeRupees),
    deliveryDate: deliveryDate && isDate(deliveryDate) ? deliveryDate : null,
    creditDays,
    answer,
    asks,
    wantsToEnd: wantsToEnd ?? false,
  };
}
