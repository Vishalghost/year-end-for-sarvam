import type { RequestItem, Understood } from '../shared/types';

/*
 * A unit price is believed only between a quarter and four times the owner's limit. Below that it is
 * more likely a misheard number or a price for a smaller pack; above it, a price for a bag or the
 * whole lot. The absolute ceiling (one lakh rupees per unit) guards a silly limit.
 */
const LOW_FACTOR = 0.25;
const HIGH_FACTOR = 4;
const MAX_UNIT_PRICE_PAISE = 10_000_000;
/** Five thousand rupees: more than that to deliver three items to a kirana shop is a mishearing. */
const MAX_DELIVERY_PAISE = 500_000;
const MAX_CREDIT_DAYS = 90;
const MAX_DAYS_AHEAD = 60;

type Heard = Understood['items'][number];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const oneOf = <T extends string>(value: unknown, allowed: readonly T[]): T | null =>
  allowed.includes(value as T) ? (value as T) : null;

const flag = (value: unknown): boolean | null => (typeof value === 'boolean' ? value : null);

/** Absent is null. Anything else is kept so that it can be rejected and asked about again. */
const given = (value: unknown): number | null =>
  value === null || value === undefined ? null : typeof value === 'number' ? value : Number.NaN;

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim().slice(0, 80) : null;

/** Forces whatever the model sent into the declared shape. */
export function sanitize(raw: unknown): Understood {
  const source = isRecord(raw) ? raw : {};
  const items = Array.isArray(source.items) ? source.items : [];
  return {
    items: items.filter(isRecord).map((item) => ({
      itemId: typeof item.itemId === 'string' ? item.itemId : '',
      available: flag(item.available),
      pricePaise: given(item.pricePaise),
      priceFor: oneOf(item.priceFor, ['unit', 'whole-quantity', 'pack', 'unclear'] as const),
      quality: text(item.quality),
      qualityMatches: flag(item.qualityMatches),
    })),
    deliveryChargePaise: given(source.deliveryChargePaise),
    deliveryDate:
      source.deliveryDate === null || source.deliveryDate === undefined
        ? null
        : String(text(source.deliveryDate)),
    creditDays: given(source.creditDays),
    answer: oneOf(source.answer, ['yes', 'no'] as const),
    asks: oneOf(source.asks, ['limit', 'who-is-calling', 'repeat', 'other'] as const),
    wantsToEnd: source.wantsToEnd === true,
  };
}

export const mentionsPrice = (heard: Heard) =>
  heard.pricePaise !== null || heard.priceFor === 'pack' || heard.priceFor === 'unclear';

/** The price per unit in whole paise, or null if what was heard cannot be used without guessing. */
export function unitPrice(heard: Heard, item: RequestItem): number | null {
  const price = heard.pricePaise;
  if (price === null || !Number.isInteger(price) || price <= 0) return null;
  let perUnit: number;
  if (heard.priceFor === 'unit') perUnit = price;
  else if (heard.priceFor === 'whole-quantity') perUnit = price / item.quantity;
  else return null;
  // Division by a quantity such as 1.1 is not exact in floating point.
  if (Math.abs(perUnit - Math.round(perUnit)) > 1e-6) return null;
  perUnit = Math.round(perUnit);
  const low = item.maxPricePaise * LOW_FACTOR;
  const high = Math.min(item.maxPricePaise * HIGH_FACTOR, MAX_UNIT_PRICE_PAISE);
  return perUnit >= low && perUnit <= high ? perUnit : null;
}

const within = (value: number, max: number) =>
  Number.isInteger(value) && value >= 0 && value <= max;

export const validCharge = (value: number) => within(value, MAX_DELIVERY_PAISE);
export const validCreditDays = (value: number) => within(value, MAX_CREDIT_DAYS);

const dayNumber = (date: string): number | null => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const time = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== date) return null;
  return time / 86_400_000;
};

export function validDate(date: string, today: string): boolean {
  const day = dayNumber(date);
  const now = dayNumber(today);
  return day !== null && now !== null && day >= now && day - now <= MAX_DAYS_AHEAD;
}
