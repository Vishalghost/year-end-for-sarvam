import { z } from 'zod';
import type { Move, PublicRequest, Understood } from '../shared/types';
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

const QUANTITY = /^\d+(\.\d+)?\s*(kgs?|kilos?|litres?|liters?|l|pieces?|pcs)?$/i;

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
      // Models put the quantity here when no grade was said.
      quality: quality && QUANTITY.test(quality) ? null : quality,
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

const FREE =
  /free|no (delivery )?charge|\b(0|zero)\b|फ्री|फ़्री|मुफ्त|मुफ़्त|शून्य|ஃப்ரீ|ஃபிரீ|இலவச|ఫ్రీ|ఉచిత/i;

const CASH =
  /cash|credit|payment|नकद|कैश|उधार|क्रेडिट|पेमेंट|கேஷ்|ரொக்க|கடன்|கிரெடிட்|பேமெண்ட்|క్యాష్|నగదు|అప్పు|క్రెడిట్|పేమెంట్/i;
const PACK =
  /\d|bag|pack|box|quintal|sack|बोरी|बोरा|पैकेट|पेटी|क्विंटल|மூட்டை|பாக்கெட்|பெட்டி|బస్తా|ప్యాకెట్|పెట్టె|క్వింటా/i;

/**
 * Removes what the model added by itself. It tends to repeat the terms of a read-back when the
 * supplier only said yes, with the wrong basis for the price, and to turn a delivery charge nobody
 * mentioned into 0. A price that differs from the read-back, or was said to be for a pack, is kept.
 */
export function dropEchoes(
  understood: Understood,
  lastMove: Move | null,
  heard: string,
): Understood {
  const aboutCredit =
    lastMove?.type === 'ask-credit' ||
    ((lastMove?.type === 'ask' || lastMove?.type === 'clarify') && lastMove.term === 'credit-days');
  const aboutCharge =
    lastMove?.type === 'ask-free-delivery' ||
    ((lastMove?.type === 'ask' || lastMove?.type === 'clarify') &&
      lastMove.term === 'delivery-charge');
  const result = { ...understood };
  if (result.deliveryChargePaise === 0 && !aboutCharge && !FREE.test(heard)) {
    result.deliveryChargePaise = null;
  }
  if (result.creditDays === 0 && !aboutCredit && !CASH.test(heard)) result.creditDays = null;
  if (lastMove?.type !== 'read-back' || result.answer !== 'yes') return result;
  const readBack = new Map(lastMove.offer.items.map((item) => [item.itemId, item.pricePaise]));
  result.items = result.items.map((item) =>
    item.pricePaise !== null &&
    item.pricePaise === readBack.get(item.itemId) &&
    (item.priceFor !== 'pack' || !PACK.test(heard))
      ? { ...item, pricePaise: null, priceFor: null, quality: null, qualityMatches: null }
      : item,
  );
  return result;
}
