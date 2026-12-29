/* Reading a price limit straight from the owner's words, for when the model leaves it out.
   Only clear cases count; anything else stays empty, and the owner fills it in on the form. */
import type { Unit } from '../shared/types';

export interface SaidPrice {
  rupees: number;
  /** null if no unit was said with the price. */
  unit: Unit | null;
}

const NUMBER = String.raw`(\d+(?:\.\d{1,2})?)(?![\d.]*\d)`;
const CURRENCY = String.raw`(?:₹|\brs\b\.?|\binr\b)`;
const RUPEES = String.raw`(?:rupees?\b|rs\b\.?|₹|रु|ரூ|రూ)`;
const LIMIT = String.raw`\b(?:under|below|within|up ?to|at most|less than|(?:no|not) more than|max(?:imum)?|highest|limit)\b(?:\s+(?:price|rate|is|of|at))*\s*:?`;
/** A number that counts something else, such as "under 60 kg" or "within 3 days". */
const NOT_A_PRICE = String.raw`(?!\s*(?:kg|kilos?|kilograms?|grams?|g|quintals?|tonnes?|tons?|lit(?:re|er)s?|l|ml|pieces?|dozens?|bags?|packets?|boxes|days?|weeks?|hours?|percent|%)(?![a-z]))`;
const PRICE = new RegExp(
  `${CURRENCY}\\s*${NUMBER}|${NUMBER}\\s*${RUPEES}|${LIMIT}\\s*${NUMBER}${NOT_A_PRICE}`,
  'giu',
);
const PER =
  /^[^\s\d,.;/]*\s*(?:\/-?\s*)?(?:(?:a|an|per|each|every|for a|for each)\s+|\/\s*)([a-z]+)/iu;
const PER_SLASH = /^\s*\/\s*([a-z]+)/iu;
const FOR_THE_LOT = /\b(?:total|altogether|everything|for all|in all|whole)\b|कुल|மொத்த|మొత్తం/iu;
const FOR_BEFORE = /\bfor\s*$/iu;

function unitNamed(word: string): Unit | null | 'other' {
  if (/^(?:kg|kgs|kilo|kilos|kilogram|kilograms)$/i.test(word)) return 'kg';
  if (/^(?:l|lit(?:re|er)s?)$/i.test(word)) return 'litre';
  if (/^(?:piece|pieces|pc|pcs)$/i.test(word)) return 'piece';
  return 'other';
}

/** Indian digits to 0-9, and 1,200 to 1200. */
function plainDigits(heard: string): string {
  return heard
    .replace(/[०-९௦-௯౦-౯]/g, (digit) => {
      const code = digit.charCodeAt(0);
      return String(code - (code >= 0x0c66 ? 0x0c66 : code >= 0x0be6 ? 0x0be6 : 0x0966));
    })
    .replace(/(\d),(?=\d{2,3}(?!\d))/g, '$1');
}

/** One price for each item, in the order said, or null if that is not clear. */
export function pricesSaid(heard: string, items: number): SaidPrice[] | null {
  const said = plainDigits(heard);
  if (FOR_THE_LOT.test(said)) return null;
  const found: SaidPrice[] = [];
  for (const match of said.matchAll(PRICE)) {
    if (FOR_BEFORE.test(said.slice(0, match.index))) return null;
    const after = said
      .slice(match.index + match[0].length)
      .replace(/^\s*(?:rupees?|rs\.?)\b/iu, '');
    const word = (PER_SLASH.exec(after) ?? PER.exec(after))?.[1];
    const unit = word ? unitNamed(word) : null;
    if (unit === 'other') return null;
    found.push({ rupees: Number(match[1] ?? match[2] ?? match[3]), unit });
  }
  return found.length === items ? found : null;
}
