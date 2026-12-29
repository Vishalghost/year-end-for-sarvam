import type { Language, Move, Offer, PublicRequest } from '../shared/types';
import { lookup, normalize } from './numberWords';

/*
 * Decides whether a model-written sentence is safe to speak. It errs towards no: a refused sentence
 * is replaced by a fixed template.
 */

const MAX_LENGTH = 600;

const list = (text: string) => text.trim().split(/\s+/).map(normalize);

/** Exact match, or for Indic words a match of the start, which covers case endings. */
function matcher(words: string, except = '') {
  const entries = list(words);
  const exceptions = except ? list(except) : [];
  const exact = new Set(entries);
  const stems = entries.filter((word) => !/^([a-z₹]+|रु)$/.test(word));
  return (token: string | undefined) =>
    token !== undefined &&
    !exceptions.some((word) => token.startsWith(word)) &&
    (exact.has(token) || stems.some((stem) => token.startsWith(stem)));
}

const isRupee = matcher('₹ rs inr रु rupee rupees रुपये रुपए रुपया रुपय रूपये रूपए ரூபா ரூவா ரூ రూపాయ రూ');
const isPaise = matcher('paise paisa पैसे पैसा பைசா పైస');
const isDay = matcher('day days दिन நாள் நாட்கள் రోజు');
const isUnit = {
  kg: matcher('kg kgs kilo kilos kilogram kilograms किलो केजी கிலோ கேஜி కిలో కేజీ'),
  litre: matcher('l ltr litre litres liter liters लीटर லிட்டர் లీటర్ లీటరు'),
  piece: matcher('pc pcs piece pieces पीस नग பீஸ் துண்டு పీస్'),
};
const isDeliveryLabel = matcher(
  'delivery transport freight charge charges डिलीवरी डिलिवरी भाड़ा चार्ज டெலிவரி சார்ஜ் கட்டணம் ' +
    'డెలివరీ ఛార్జ్ చార్జ్ రవాణా',
);
const isTotalLabel = matcher('total कुल टोटल மொத்தம் டோட்டல் మొత్తం టోటల్');
const isCredit = matcher(
  'credit उधार क्रेडिट கடன் கிரெடிட் అప్పు అరువు ఉద్దెర క్రెడిట్',
  // "at that time"
  'అప్పుడు',
);
const isPayment = matcher('payment पेमेंट பேமெண்ட் పేమెంట్');
const isFree = matcher('free मुफ्त फ्री இலவச ஃப்ரீ ఫ్రీ ఉచిత');
const isRelativeDay = matcher(
  'today tomorrow tonight yesterday आज कल परसों இன்று இன்னிக்கு நாளை நாளன்னைக்கு ఈరోజు ఇవాళ రేపు ఎల్లుండి',
);

const isOtherOffer = matcher(
  'another other others else elsewhere someone somebody anyone cheaper better competitor ' +
    'competitors competing rival next nearby market offered offering quoted quoting getting ' +
    'दूसरा दूसरी दूसरे किसी अन्य सस्ता सस्ती सस्ते बेहतर बाज़ार मार्केट ऑफर ऑफ़र मिल ' +
    'வேற வேறு வேறொரு மற்ற இன்னொரு இன்னொருத்த மலிவ மார்க்கெட் ஆஃபர் கிடைக்க கிடைச்ச ' +
    'వేరే వేరొక ఇంకో ఇంకొక మరో మరొక ఇతర చౌక మార్కెట్ ఆఫర్ దొరుకు దొరికి తక్కువకే తక్కువకు',
  // "and"
  'மற்றும்',
);

/** Only the prewritten order may say that anything is settled. */
const isSettled = matcher(
  'confirm confirmed confirms confirming confirmation booked finalised finalized accepted ' +
    'कन्फ़र्म कन्फर्म पक्का கன்ஃபர்ம் கன்பார்ம் உறுதி కన్ఫర్మ్ ఖరారు',
);

/** Words after "one" (or एक, ஒரு, ఒక) that show it means "a", not a price. */
const isAfterArticle = matcher(
  'moment minute second sec more thing time last बार मिनट बात सेकंड पल और चीज़ ' +
    'நிமிஷ நிமிட முறை தடவ விஷய நொடி నిమిష నిముష సారి విషయ క్షణ',
);
const ARTICLES = new Set(list('one एक ஒரு ఒక'));
const BEFORE_ARTICLE = new Set(list('no which this that the any each'));
/** दो after these is "give", as in कर दो. */
const BEFORE_GIVE = new Set(list('दे कर बता भेज रख लगा छोड़ करवा दिलवा बोल'));

const MONTH_NAMES = [
  'january jan जनवरी ஜனவரி జనవరి',
  'february feb फरवरी பிப்ரவரி ఫిబ్రవరి',
  'march मार्च மார்ச் మార్చి',
  'april apr अप्रैल ஏப்ரல் ఏప్రిల్',
  'may मई மே మే',
  'june jun जून ஜூன் జూన్',
  'july jul जुलाई ஜூலை జూలై',
  'august aug अगस्त ஆகஸ்ட் ఆగస్టు ఆగస్ట్',
  'september sept sep सितंबर सितम्बर செப்டம்பர் సెప్టెంబర్',
  'october oct अक्टूबर அக்டோபர் అక్టోబర్',
  'november nov नवंबर नवम्बर நவம்பர் నవంబర్',
  'december dec दिसंबर दिसम्बर டிசம்பர் డిసెంబర్',
].map(list);
const monthOf = (token: string | undefined): number | null => {
  if (token === undefined) return null;
  const index = MONTH_NAMES.findIndex((names) =>
    names.some(
      (name) =>
        token === name || (name.length > 3 && !/^[a-z]+$/.test(name) && token.startsWith(name)),
    ),
  );
  return index < 0 ? null : index + 1;
};

// Sunday first, as Date.getUTCDay counts.
const WEEKDAYS = [
  'sunday रविवार इतवार ஞாயிறு ஞாயிற்று ఆదివారం',
  'monday सोमवार திங்கள் సోమవారం',
  'tuesday मंगलवार செவ்வாய் మంగళవారం',
  'wednesday बुधवार புதன் బుధవారం',
  'thursday गुरुवार बृहस्पतिवार வியாழ గురువారం',
  'friday शुक्रवार வெள்ளி శుక్రవారం',
  'saturday शनिवार சனிக் శనివారం',
].map((names) => matcher(names));

/**
 * Latin-letter words allowed in a Hindi, Tamil or Telugu sentence. Any other could be a number that
 * is not read, such as "pachpan".
 */
const LATIN_IN_INDIC = new Set([
  'ai',
  'bhav',
  'ok',
  'rs',
  'inr',
  'kg',
  'kgs',
  'l',
  'ltr',
  'pc',
  'pcs',
]);

const isDateMarker = matcher('तारीख तारीक़ தேதி తేదీ తారీఖు');
const isOrdinalSuffix = matcher('st nd rd th वीं वां ஆம் ம் వ');
const FILLERS = new Set(list('of the को की का ஆம் వ'));

interface Token {
  text: string;
  /** Item ids when this token stands for a mention of an item. */
  item?: string[];
}

interface Found {
  value: number;
  /** Token positions, first and one past the last. */
  start: number;
  end: number;
  ordinal: boolean;
}

function tokenize(sentence: string): string[] {
  return (
    normalize(sentence)
      .replace(/₹/g, ' ₹ ')
      .replace(/%/g, ' percent ')
      .replace(/(?<![\p{L}\p{M}])(rs|रु|ரூ|రూ)\./gu, '$1 ')
      // Punctuation is kept as "|" so that nothing is read across it, as in "27 December, 15 days".
      .replace(/(?!(?<=\d)\.(?=\d))[,;:.!?।|]/g, ' | ')
      .replace(/(\d)(?=[^\d.\s])/g, '$1 ')
      .replace(/([^\d.\s])(?=\d)/g, '$1 ')
      .replace(/(?!(?<=\d)\.(?=\d))[^\p{L}\p{M}\p{N}₹|]/gu, ' ')
      .split(/\s+/)
      .filter(Boolean)
  );
}

/** Replaces item names and wanted qualities, which may contain digits, by single tokens. */
function markItems(tokens: string[], request: PublicRequest, language: Language): Token[] {
  const names: { words: string[]; ids: string[] }[] = [];
  const add = (name: string | null | undefined, id: string | null) => {
    const words = tokenize(name ?? '');
    if (words.length === 0) return;
    const same = names.find((entry) => entry.words.join(' ') === words.join(' '));
    if (!same) names.push({ words, ids: id ? [id] : [] });
    else if (id && !same.ids.includes(id)) same.ids.push(id);
  };
  for (const item of request.items) {
    add(item.name, item.id);
    add(item.localName[language], item.id);
    add(item.localName['en-IN'], item.id);
    add(item.quality, null);
  }
  names.sort((a, b) => b.words.length - a.words.length);

  const matches = (token: string | undefined, word: string, last: boolean) => {
    if (token === word) return true;
    if (!last || token === undefined) return false;
    if (/^[a-z]+$/.test(word)) return token === `${word}s`;
    // Tamil and Telugu drop the last vowel or virama before a case ending.
    const stem = word.replace(/[\u0BC1\u0BCD\u0C41\u0C4D\u0C3F]$/, '');
    return (
      stem.length >= 3 &&
      token.startsWith(stem) &&
      !/^[\u0BCD\u0C4D]/.test(token.slice(stem.length))
    );
  };

  const marked: Token[] = [];
  for (let i = 0; i < tokens.length;) {
    const hit = names.find((name) =>
      name.words.every((word, k) => matches(tokens[i + k], word, k === name.words.length - 1)),
    );
    if (hit) {
      marked.push(hit.ids.length > 0 ? { text: '#item', item: hit.ids } : { text: '#quality' });
      i += hit.words.length;
    } else {
      marked.push({ text: tokens[i]! });
      i += 1;
    }
  }
  return marked;
}

/** Reads every number. null if anything number-like cannot be worked out. */
function readNumbers(tokens: Token[]): Found[] | null {
  const found: Found[] = [];
  const at = (i: number) => tokens[i]?.text;
  type Group = Found & { last: 'value' | 'scale' | 'digits'; thousands: number };
  // The assertion stops TypeScript narrowing to null: the helpers below assign it.
  let current = null as Group | null;
  let before: { add: number; start: number } | null = null;

  const flush = () => {
    if (current) {
      const { value, start, end, ordinal, thousands } = current;
      found.push({ value: thousands + value, start, end, ordinal });
    }
    current = null;
  };
  const begin = (value: number, i: number, last: 'value' | 'digits', ordinal = false) => {
    flush();
    const start = before?.start ?? i;
    current = { value: value + (before?.add ?? 0), start, end: i + 1, ordinal, last, thousands: 0 };
    before = null;
  };

  for (let i = 0; i < tokens.length; i += 1) {
    const text = at(i)!;
    if (/^\d+(\.\d+)?$/.test(text)) {
      begin(Number(text), i, 'digits');
      continue;
    }
    // A number character in a script or form that is not read.
    if (/\p{N}/u.test(text)) return null;

    const next = at(i + 1);
    const previous = at(i - 1);
    const idiom =
      (ARTICLES.has(text) &&
        !current &&
        (isAfterArticle(next) || BEFORE_ARTICLE.has(previous ?? ''))) ||
      (text === 'दो' && BEFORE_GIVE.has(previous ?? '') && lookup(next ?? '')?.kind !== 'scale') ||
      (text === 'second' && (previous === 'one' || previous === 'a'));
    const word = idiom ? null : lookup(text);
    const open = current;

    if (!word) {
      if (open && text === 'and') {
        if (next === 'a' && at(i + 2) === 'half') {
          open.value += 0.5;
          open.end = i + 3;
          i += 2;
          continue;
        }
        if (open.last === 'scale' && lookup(next ?? '')?.kind === 'value') continue;
      }
      if (before) {
        // सवा सौ is a quarter more than one hundred; with nothing after it the word is opaque.
        return null;
      }
      flush();
      continue;
    }

    if (word.kind === 'opaque') return null;
    if (word.kind === 'before') {
      flush();
      before = { add: word.add, start: i };
    } else if (word.kind === 'value') {
      const joins =
        open &&
        !before &&
        ((open.last === 'scale' && word.value < open.value + open.thousands) ||
          (open.last === 'value' &&
            open.value % 10 === 0 &&
            open.value % 100 >= 20 &&
            word.value < 10));
      if (joins) {
        open.value += word.value;
        open.end = i + 1;
        open.last = 'value';
      } else {
        begin(word.value, i, 'value');
        if (word.value >= 100) current!.last = 'scale';
      }
    } else if (word.kind === 'scale') {
      if (!open || before) begin(1, i, 'value');
      const group = current!;
      if (word.value >= 1000) {
        group.thousands += group.value * word.value;
        group.value = 0;
      } else {
        group.value *= word.value;
      }
      group.end = i + 1;
      group.last = 'scale';
    } else if (word.kind === 'half') {
      if (open) {
        open.value += 0.5;
        open.end = i + 1;
      } else {
        begin(0.5, i, 'value');
      }
    } else if (word.kind === 'point') {
      const digits = lookup(next ?? '');
      const decimal = /^\d+$/.test(next ?? '')
        ? next!
        : digits?.kind === 'value' && Number.isInteger(digits.value)
          ? String(digits.value)
          : null;
      if (!open || decimal === null) return null;
      open.value += Number(`0.${decimal}`);
      open.end = i + 2;
      open.last = 'digits';
      i += 1;
    } else {
      // "twenty sixth"
      if (open && open.last === 'value' && open.value % 10 === 0 && word.value < 10) {
        open.value += word.value;
        open.end = i + 1;
        open.ordinal = true;
        flush();
      } else {
        flush();
        begin(word.value, i, 'value', true);
        flush();
      }
    }
  }
  if (before) return null;
  flush();
  return found;
}

/** "58 rupees 50 paise" is one amount; "50 paise" alone is half a rupee. */
function joinPaise(found: Found[], tokens: Token[]): Found[] {
  const joined: Found[] = [];
  for (const number of found) {
    if (!isPaise(tokens[number.end]?.text)) {
      joined.push(number);
      continue;
    }
    const rupees = joined.at(-1);
    const between = rupees
      ? tokens
          .slice(rupees.end, number.start)
          .map((t) => t.text)
          .filter((t) => t !== '|')
      : [];
    const follows = rupees && isRupee(between[0]) && (between.length === 1 || between[1] === 'and');
    if (follows) {
      rupees.value += number.value / 100;
      rupees.end = number.end + 1;
    } else {
      joined.push({ ...number, value: number.value / 100, end: number.end + 1 });
    }
  }
  return joined;
}

interface Amount {
  paise: number;
  position: number;
}

interface Label {
  /** Item id, 'delivery' or 'total'. */
  key: string;
  position: number;
}

/**
 * Checks that every amount sits next to the right name. A sentence must be either all "name then
 * amount" or all "amount then name".
 */
function attached(amounts: Amount[], labels: Label[], expected: Map<string, number>): boolean {
  const attempt = (nameFirst: boolean) => {
    const used = new Set<number>();
    const served = new Set<string>();
    for (const amount of amounts) {
      const candidates = labels.filter((label) =>
        nameFirst ? label.position < amount.position : label.position > amount.position,
      );
      const label = nameFirst ? candidates.at(-1) : candidates[0];
      if (!label || used.has(label.position)) return false;
      if (expected.get(label.key) !== amount.paise) return false;
      used.add(label.position);
      served.add(label.key);
    }
    const everyItemNamed = labels.every(
      (label) => label.key === 'delivery' || label.key === 'total' || used.has(label.position),
    );
    return (
      everyItemNamed && [...expected.keys()].every((key) => key === 'total' || served.has(key))
    );
  };
  return attempt(true) || attempt(false);
}

const dateParts = (date: string) => {
  const [year, month, day] = date.split('-').map(Number);
  return { year, month, day, weekday: new Date(`${date}T00:00:00Z`).getUTCDay() };
};

export function checkWording(
  text: string,
  move: Move,
  request: PublicRequest,
  language: Language,
): boolean {
  if (text.trim() === '' || text.length > MAX_LENGTH) return false;

  const offer: Offer | null =
    move.type === 'read-back' || move.type === 'confirm-order' ? move.offer : null;
  // Once there is an offer only its own date may be said, not the date that was wanted.
  const stated = offer ? offer.deliveryDate : request.deliverBy;
  const dates = stated === null ? [] : [dateParts(stated)];

  // Numeric dates are checked first, because their parts would otherwise read as amounts.
  let dateStated = false;
  let badDate = false;
  const checkDate = (day: number, month: number | null) => {
    if (dates.some((d) => d.day === day && (month === null || d.month === month)))
      dateStated = true;
    else badDate = true;
  };
  const rest = normalize(text)
    .replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (_, _y, month, day) => {
      checkDate(Number(day), Number(month));
      return ' ';
    })
    .replace(/\b(\d{1,2})\/(\d{1,2})(\/\d{2,4})?\b/g, (_, day, month) => {
      checkDate(Number(day), Number(month));
      return ' ';
    });

  const tokens = markItems(tokenize(rest), request, language);
  const word = (i: number) => tokens[i]?.text;
  // The supplier's own name for the quality may be said back. Digits in it are still checked.
  const offeredQuality = new Set(
    offer?.items.flatMap((item) => tokenize(item.qualityOffered ?? '')) ?? [],
  );
  const mayBeLatin = (text: string) => LATIN_IN_INDIC.has(text) || offeredQuality.has(text);
  if (language !== 'en-IN' && tokens.some((t) => /^[a-z]+$/.test(t.text) && !mayBeLatin(t.text))) {
    return false;
  }
  const read = readNumbers(tokens);
  if (read === null) return false;
  const numbers = joinPaise(read, tokens);
  // "एक AI सहायक": a lone "one" that is not money is just "a" where no price is expected.
  const isArticle = ({ start, end }: Found) =>
    end === start + 1 &&
    ARTICLES.has(word(start)!) &&
    !isRupee(word(end)) &&
    !isRupee(word(start - 1));

  if (move.type === 'decline-to-share-limit') {
    if (/\p{N}/u.test(normalize(text)) || numbers.some((n) => !n.ordinal && !isArticle(n))) {
      return false;
    }
  }
  if (!offer && tokens.some((t) => isSettled(t.text))) return false;
  const mayClaimOffer = move.type === 'counter' && move.betterOfferExists;
  if (!mayClaimOffer && tokens.some((t) => isOtherOffer(t.text))) return false;

  for (const token of tokens) {
    const weekday = WEEKDAYS.findIndex((is) => is(token.text));
    if (weekday >= 0 && !dates.some((d) => d.weekday === weekday)) return false;
  }
  const aboutDelivery = offer !== null || ('term' in move && move.term === 'delivery-date');
  if (aboutDelivery && tokens.some((t) => isRelativeDay(t.text))) return false;

  const amounts: Amount[] = [];
  const days: number[] = [];
  const quoting = move.type === 'counter' || offer !== null || move.type === 'ask-credit';
  for (const number of numbers) {
    if (!quoting && isArticle(number)) continue;
    const { value, start, end, ordinal } = number;
    const previous = word(start - 1);
    const next = word(end);
    const money = isRupee(previous) || isRupee(next);

    // A date: beside a month name, or marked as a day of the month.
    let after = end;
    if (isOrdinalSuffix(word(after))) after += 1;
    let ahead = after;
    while (FILLERS.has(word(ahead) ?? '')) ahead += 1;
    let behind = start - 1;
    while (FILLERS.has(word(behind) ?? '')) behind -= 1;
    const month = monthOf(word(ahead)) ?? monthOf(word(behind));
    if (!money && month !== null && Number.isInteger(value) && value >= 1 && value <= 31) {
      checkDate(value, month);
      continue;
    }
    // "December 27, 2026"
    const beforeYear = [1, 2, 3, 4].some((back) => monthOf(word(start - back)) !== null);
    if (!money && dates.some((d) => d.year === value) && beforeYear) {
      continue;
    }
    if (!money && (ordinal || after > end || isDateMarker(word(after)))) {
      // "first" and "second" are ordinary words far more often than dates.
      if (ordinal && value <= 2 && !isDateMarker(word(after))) continue;
      checkDate(value, null);
      continue;
    }
    if (ordinal) return false;
    if (!money && isDay(next)) {
      days.push(value);
      continue;
    }
    const units = request.items.filter((item) => isUnit[item.unit](next));
    if (!money && units.length > 0) {
      if (units.some((item) => item.quantity === value)) continue;
      // "58 for one kilo"
      const perUnit =
        value === 1 &&
        (previous === 'per' ||
          previous === 'for' ||
          isRupee(word(start - 1)) ||
          /^(\d|का$|के$|की$|కి$|కు$|க்கு$)/.test(word(end + 1) ?? '') ||
          lookup(word(end + 1) ?? '') !== null);
      if (perUnit) continue;
      return false;
    }
    amounts.push({ paise: Math.round(value * 100), position: start });
  }
  if (badDate) return false;

  const saysFree = tokens.some((t) => isFree(t.text));
  const saysCredit = tokens.some((t) => isCredit(t.text));
  const saysPayment = tokens.some((t) => isPayment(t.text));

  if (move.type === 'ask-credit') {
    return amounts.length === 0 && days.length > 0 && days.every((d) => d === move.days);
  }

  let expected: Map<string, number>;
  if (move.type === 'counter') {
    if (days.length > 0 || saysFree) return false;
    expected = new Map(move.prices.map((p) => [p.itemId, p.pricePaise]));
  } else if (offer) {
    const included = offer.items.filter((item) => item.available && item.pricePaise !== null);
    expected = new Map(included.map((item) => [item.itemId, item.pricePaise!]));
    const charge = offer.deliveryChargePaise;
    if (charge !== null && charge > 0) {
      if (saysFree) return false;
      expected.set('delivery', charge);
    } else if (charge === 0 && !saysFree) {
      return false;
    }
    const credit = offer.creditDays ?? 0;
    if (days.some((d) => d !== credit || credit === 0)) return false;
    if (credit === 0 && saysCredit) return false;
    if (credit > 0 && (days.length === 0 || !(saysCredit || saysPayment))) return false;
    if (offer.deliveryDate !== null && !dateStated) return false;
  } else {
    return amounts.length === 0 && days.length === 0;
  }

  // The correct total may be said, but only as a total.
  if (offer && offer.deliveryChargePaise !== null && tokens.some((t) => isTotalLabel(t.text))) {
    let total = offer.deliveryChargePaise;
    for (const item of request.items) {
      const price = expected.get(item.id);
      if (price !== undefined) total += Math.round(price * item.quantity);
    }
    expected.set('total', total);
  }

  const labels: Label[] = [];
  let ambiguous = false;
  tokens.forEach((token, position) => {
    if (token.item) {
      const ids = token.item.filter((id) => expected.has(id));
      // Naming an item that is not part of this move would misstate it.
      if (ids.length !== 1 || token.item.length !== 1) ambiguous = true;
      else labels.push({ key: ids[0]!, position });
    } else if (isDeliveryLabel(token.text)) {
      if (!isDeliveryLabel(word(position - 1))) labels.push({ key: 'delivery', position });
    } else if (isTotalLabel(token.text)) {
      labels.push({ key: 'total', position });
    }
  });

  const itemKeys = [...expected.keys()].filter((key) => key !== 'delivery' && key !== 'total');
  // With one item in the whole request there is nothing to confuse the price with.
  const onlyOne = request.items.length === 1 && expected.size === 1 && itemKeys.length === 1;
  if (onlyOne) {
    const [price] = [...expected.values()];
    return amounts.length > 0 && amounts.every((a) => a.paise === price);
  }
  return !ambiguous && amounts.length > 0 && attached(amounts, labels, expected);
}
