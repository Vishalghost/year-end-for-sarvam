import { MAX_ITEMS, type Unit } from '../shared/types';
import type { NewRequest, SpokenDraft } from './data/client';

export interface ItemFields {
  key: string;
  name: string;
  quantity: string;
  unit: Unit;
  quality: string;
  maxPrice: string;
}

export interface FormFields {
  items: ItemFields[];
  deliverBy: string;
  creditDays: string;
}

/** Keyed `deliverBy`, `creditDays` or `<item key>.<field>`. */
export type FormErrors = Record<string, string>;

export const MAX_CREDIT_DAYS = 90;

let nextKey = 0;
export function emptyItem(): ItemFields {
  nextKey += 1;
  return { key: `item-${nextKey}`, name: '', quantity: '', unit: 'kg', quality: '', maxPrice: '' };
}

/** "1,250.50" to 125050. null if it is not a positive amount with at most two decimals. */
export function rupeesToPaise(text: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text.trim().replaceAll(',', ''));
  if (!match) return null;
  const paise = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(paise) && paise > 0 ? paise : null;
}

export function paiseToRupees(paise: number): string {
  return paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2);
}

function parseQuantity(text: string): number | null {
  const clean = text.trim().replaceAll(',', '');
  if (!/^\d+(\.\d{1,3})?$/.test(clean)) return null;
  const value = Number(clean);
  return value > 0 ? value : null;
}

export function validateForm(
  form: FormFields,
  today: string,
): { request: NewRequest | null; errors: FormErrors } {
  const errors: FormErrors = {};
  const items: NewRequest['items'] = [];

  for (const item of form.items.slice(0, MAX_ITEMS)) {
    const name = item.name.trim();
    const quantity = parseQuantity(item.quantity);
    const maxPricePaise = rupeesToPaise(item.maxPrice);
    if (!name) errors[`${item.key}.name`] = 'Enter the item name.';
    if (quantity === null) errors[`${item.key}.quantity`] = 'Enter a quantity above 0.';
    else if (item.unit === 'piece' && !Number.isInteger(quantity))
      errors[`${item.key}.quantity`] = 'Pieces must be a whole number.';
    if (maxPricePaise === null)
      errors[`${item.key}.maxPrice`] = 'Enter a price in rupees, such as 135 or 135.50.';
    if (name && quantity !== null && maxPricePaise !== null)
      items.push({
        name,
        quantity,
        unit: item.unit,
        quality: item.quality.trim() || null,
        maxPricePaise,
      });
  }

  if (!form.deliverBy) errors.deliverBy = 'Choose a delivery date.';
  else if (form.deliverBy < today) errors.deliverBy = 'The date cannot be in the past.';

  const credit = form.creditDays.trim();
  if (!/^\d+$/.test(credit) || Number(credit) > MAX_CREDIT_DAYS)
    errors.creditDays = `Enter days from 0 to ${MAX_CREDIT_DAYS}. 0 means pay on delivery.`;

  if (Object.keys(errors).length > 0 || items.length === 0) return { request: null, errors };
  return {
    errors,
    request: {
      ownerLanguage: 'en-IN',
      items,
      deliverBy: form.deliverBy,
      creditDaysWanted: Number(credit),
    },
  };
}

/** Fill the form from what was understood. What was not understood is left as it was. */
export function applyDraft(form: FormFields, draft: SpokenDraft): FormFields {
  const count = Math.min(MAX_ITEMS, draft.items.length);
  const items =
    count === 0
      ? form.items
      : draft.items.slice(0, count).map((heard, index) => {
          const item = form.items[index] ?? emptyItem();
          return {
            key: item.key,
            name: heard.name ?? item.name,
            quantity: heard.quantity === null ? item.quantity : String(heard.quantity),
            unit: heard.unit ?? item.unit,
            quality: heard.quality ?? item.quality,
            maxPrice:
              heard.maxPricePaise === null ? item.maxPrice : paiseToRupees(heard.maxPricePaise),
          };
        });
  return {
    items,
    deliverBy: draft.deliverBy ?? form.deliverBy,
    creditDays: draft.creditDaysWanted === null ? form.creditDays : String(draft.creditDaysWanted),
  };
}
