import type {
  BuyRequest,
  CallStatus,
  Move,
  Offer,
  RequestItem,
  Term,
  Understood,
} from '../shared/types';
import { isComplete, offerTotalPaise } from './offers';
import {
  mentionsPrice,
  sanitize,
  unitPrice,
  validCharge,
  validCreditDays,
  validDate,
} from './validate';

export type EngineEvent =
  | { type: 'start' }
  | { type: 'heard'; understood: Understood }
  /** They said something, but it could not be understood at all. */
  | { type: 'misheard' }
  | { type: 'silence' }
  | { type: 'supplier-left' }
  /** The call has run as long as it may. */
  | { type: 'time-up' }
  | { type: 'owner-chose' }
  | { type: 'owner-passed' };

export interface Context {
  today: string;
  /** The lowest total among the other suppliers' complete offers, or null. */
  bestOtherTotalPaise: number | null;
}

type EndReason = Extract<Move, { type: 'end' }>['reason'];

interface ItemState {
  itemId: string;
  available: boolean | null;
  pricePaise: number | null;
  qualityOffered: string | null;
  qualityMatches: boolean | null;
  /** Bhav's counter prices so far, oldest first. */
  counters: number[];
}

/** Server side only: it holds the owner's limits. Plain JSON. */
export interface Negotiation {
  request: BuyRequest;
  status: CallStatus;
  /**
   * While talking, the supplier's current terms (their prices may be above the limit). From the
   * read-back on, the offer as agreed, where left-out items have `available: false`.
   */
  offer: Offer | null;
  firstOffer: Offer | null;
  endReason: EndReason | null;
  items: ItemState[];
  deliveryChargePaise: number | null;
  deliveryDate: string | null;
  creditDays: number | null;
  /** How often each missing term has been asked for. */
  asked: Record<string, number>;
  lateDateAsked: boolean;
  freeDeliveryAsked: boolean;
  creditAsked: boolean;
  turns: number;
  silences: number;
  /** Replies to a counter that said neither yes, no nor anything new. */
  stalls: number;
  readBackFails: number;
  /** The last thing Bhav said. */
  lastMove: Move | null;
  /** The last question still waiting for an answer. */
  pending: Move | null;
}

export const MAX_TURNS = 14;
export const MAX_SILENCES = 3;
/** One question and two clarifications. */
const MAX_ASKS = 3;
const MAX_STALLS = 2;
const MAX_READ_BACK_FAILS = 3;
/** With this few turns left, bargaining stops so that an acceptable offer can still be read back. */
const HURRY_AT = MAX_TURNS - 3;
/** How far below the anchor each successive counter is, in percent. */
export const COUNTER_GAPS = [10, 5, 2];

export function createNegotiation(request: BuyRequest): Negotiation {
  return {
    request: structuredClone(request),
    status: 'waiting',
    offer: null,
    firstOffer: null,
    endReason: null,
    items: request.items.map((item) => ({
      itemId: item.id,
      available: null,
      pricePaise: null,
      qualityOffered: null,
      qualityMatches: null,
      counters: [],
    })),
    deliveryChargePaise: null,
    deliveryDate: null,
    creditDays: null,
    asked: {},
    lateDateAsked: false,
    freeDeliveryAsked: false,
    creditAsked: false,
    turns: 0,
    silences: 0,
    stalls: 0,
    readBackFails: 0,
    lastMove: null,
    pending: null,
  };
}

/**
 * The next counter for an item, or null if Bhav has no more. The anchor is their price or the limit,
 * whichever is lower, so a counter never passes the limit, and the last one stays 2% short of it so
 * that the limit itself is never spoken.
 */
export function nextCounter(
  pricePaise: number,
  maxPricePaise: number,
  earlier: number[],
): number | null {
  const gap = COUNTER_GAPS[earlier.length];
  if (gap === undefined) return null;
  const anchor = Math.min(pricePaise, maxPricePaise);
  const step = anchor >= 1000 ? 50 : anchor >= 100 ? 10 : 1;
  const scheduled = Math.floor((anchor * (100 - gap)) / 100 / step) * step;
  const counter = Math.max(scheduled, ...earlier);
  return counter > 0 ? counter : null;
}

const limitOf = (state: Negotiation, itemId: string): RequestItem =>
  state.request.items.find((item) => item.id === itemId)!;

function currentOffer(state: Negotiation): Offer {
  return {
    items: state.items.map((item) => ({
      itemId: item.itemId,
      available: item.available,
      pricePaise: item.pricePaise,
      qualityOffered: item.qualityOffered,
      qualityMatches: item.qualityMatches,
    })),
    deliveryChargePaise: state.deliveryChargePaise,
    deliveryDate: state.deliveryDate,
    creditDays: state.creditDays,
  };
}

const acceptable = (state: Negotiation, item: ItemState) =>
  item.available === true &&
  item.pricePaise !== null &&
  item.pricePaise <= limitOf(state, item.itemId).maxPricePaise;

function agreedOffer(state: Negotiation): Offer {
  const offer = currentOffer(state);
  offer.items = offer.items.map((entry, index) =>
    acceptable(state, state.items[index]!)
      ? entry
      : { ...entry, available: false, pricePaise: null },
  );
  return offer;
}

function betterOfferExists(state: Negotiation, context: Context): boolean {
  const best = context.bestOtherTotalPaise;
  if (typeof best !== 'number' || !Number.isFinite(best) || best <= 0) return false;
  const offer = currentOffer(state);
  if (!isComplete(state.request, offer)) return false;
  const total = offerTotalPaise(state.request, offer);
  return total !== null && best < total;
}

/** A move said again must not carry a claim that has stopped being true. */
function refresh(state: Negotiation, move: Move, context: Context): Move {
  const copy = structuredClone(move);
  if (copy.type === 'counter') copy.betterOfferExists = betterOfferExists(state, context);
  return copy;
}

function end(state: Negotiation, reason: EndReason): Move {
  state.status = 'ended';
  state.endReason = reason;
  state.pending = null;
  return { type: 'end', reason };
}

const askKey = (term: Term, itemId?: string) => (itemId ? `${term}:${itemId}` : term);

function question(state: Negotiation, term: Term, itemIds: string[], keys: string[]): Move {
  const repeat = keys.some((key) => (state.asked[key] ?? 0) > 0);
  for (const key of keys) state.asked[key] = (state.asked[key] ?? 0) + 1;
  return { type: repeat ? 'clarify' : 'ask', term, itemIds };
}

const mayAsk = (state: Negotiation, key: string) => (state.asked[key] ?? 0) < MAX_ASKS;

function decide(state: Negotiation, context: Context): Move {
  state.offer = currentOffer(state);
  if (state.items.every((item) => item.available === false)) return end(state, 'not-available');

  const unpriced = state.items
    .filter((item) => item.available !== false && item.pricePaise === null)
    .filter((item) => mayAsk(state, askKey('price', item.itemId)))
    .map((item) => item.itemId);
  if (unpriced.length > 0) {
    return question(
      state,
      'price',
      unpriced,
      unpriced.map((id) => askKey('price', id)),
    );
  }

  const priced = state.items.filter((item) => item.available === true && item.pricePaise !== null);
  if (priced.length === 0) return end(state, 'no-deal');
  const ids = priced.map((item) => item.itemId);

  const unsure = priced
    .filter((item) => limitOf(state, item.itemId).quality !== null)
    .filter((item) => item.qualityOffered === null && item.qualityMatches === null)
    .filter((item) => mayAsk(state, askKey('quality', item.itemId)))
    .map((item) => item.itemId);
  if (unsure.length > 0) {
    return question(
      state,
      'quality',
      unsure,
      unsure.map((id) => askKey('quality', id)),
    );
  }

  if (state.deliveryDate === null && mayAsk(state, 'delivery-date')) {
    return question(state, 'delivery-date', ids, ['delivery-date']);
  }
  if (
    state.deliveryDate !== null &&
    state.deliveryDate > state.request.deliverBy &&
    !state.lateDateAsked
  ) {
    state.lateDateAsked = true;
    return { type: 'ask', term: 'delivery-date', itemIds: ids };
  }
  if (state.deliveryChargePaise === null) {
    // Without it there is no total, and the owner could be charged anything.
    if (!mayAsk(state, 'delivery-charge')) return end(state, 'no-deal');
    return question(state, 'delivery-charge', ids, ['delivery-charge']);
  }
  if (state.creditDays === null && mayAsk(state, 'credit-days')) {
    return question(state, 'credit-days', ids, ['credit-days']);
  }

  state.firstOffer ??= currentOffer(state);
  const hurried = state.turns >= HURRY_AT;

  if (!hurried) {
    const prices: { itemId: string; pricePaise: number }[] = [];
    for (const item of priced) {
      const limit = limitOf(state, item.itemId).maxPricePaise;
      const counter = nextCounter(item.pricePaise!, limit, item.counters);
      if (counter === null || item.pricePaise! <= counter) continue;
      item.counters.push(counter);
      prices.push({ itemId: item.itemId, pricePaise: counter });
    }
    if (prices.length > 0) {
      return { type: 'counter', prices, betterOfferExists: betterOfferExists(state, context) };
    }
  }

  if (!priced.some((item) => acceptable(state, item))) return end(state, 'no-deal');

  if (!hurried && state.deliveryChargePaise > 0 && !state.freeDeliveryAsked) {
    state.freeDeliveryAsked = true;
    return { type: 'ask-free-delivery' };
  }
  const wanted = state.request.creditDaysWanted;
  if (!hurried && state.creditDays !== null && state.creditDays < wanted && !state.creditAsked) {
    state.creditAsked = true;
    return { type: 'ask-credit', days: wanted };
  }

  state.offer = agreedOffer(state);
  return { type: 'read-back', offer: structuredClone(state.offer) };
}

const snapshot = (state: Negotiation) => JSON.stringify(currentOffer(state));

/** Records what was heard. Returns whether any term changed. */
function record(
  state: Negotiation,
  heard: Understood,
  answer: Understood['answer'],
  context: Context,
): boolean {
  const before = snapshot(state);
  const pending = state.pending;
  const question = pending?.type === 'ask' || pending?.type === 'clarify' ? pending : null;
  const dispute = (key: string) => {
    state.asked[key] = Math.max(1, state.asked[key] ?? 0);
  };
  // "No, I can't do 54" repeats our numbers; it is not an offer of 54. If only some of several
  // prices are repeated, those are the ones being agreed to.
  const counters = pending?.type === 'counter' ? pending.prices : [];
  const refusal =
    answer === 'no' &&
    counters.every(({ itemId, pricePaise }) =>
      heard.items.some(
        (entry) =>
          entry.itemId === itemId && unitPrice(entry, limitOf(state, itemId)) === pricePaise,
      ),
    );
  const priceHeard = new Set<string>();
  const qualityHeard = new Set<string>();

  for (const entry of heard.items) {
    const item = state.items.find((candidate) => candidate.itemId === entry.itemId);
    if (!item) continue;
    const wanted = limitOf(state, item.itemId);
    if (entry.available === false) {
      item.available = false;
      item.pricePaise = null;
      priceHeard.add(item.itemId);
      continue;
    }
    if (entry.available === true) item.available = true;
    if (wanted.quality !== null && (entry.quality !== null || entry.qualityMatches !== null)) {
      item.qualityOffered = entry.quality;
      item.qualityMatches = entry.qualityMatches;
      qualityHeard.add(item.itemId);
    }
    if (!mentionsPrice(entry)) continue;
    const price = unitPrice(entry, wanted);
    if (refusal && counters.some((p) => p.itemId === item.itemId && p.pricePaise === price)) {
      continue;
    }
    priceHeard.add(item.itemId);
    item.available = true;
    item.pricePaise = price;
    const key = askKey('price', item.itemId);
    if (price === null) dispute(key);
    else state.asked[key] = 0;
  }

  if (answer === 'yes' && pending?.type === 'counter') {
    for (const { itemId, pricePaise } of pending.prices) {
      const item = state.items.find((candidate) => candidate.itemId === itemId)!;
      if (!priceHeard.has(itemId) && item.available !== false) item.pricePaise = pricePaise;
    }
  }
  if (answer !== null && question?.term === 'quality') {
    for (const item of state.items) {
      if (question.itemIds.includes(item.itemId) && !qualityHeard.has(item.itemId)) {
        item.qualityMatches = answer === 'yes';
      }
    }
  }

  const charge = heard.deliveryChargePaise;
  const askedFree = pending?.type === 'ask-free-delivery';
  if (charge !== null && !(askedFree && answer === 'no' && charge === 0)) {
    state.deliveryChargePaise = validCharge(charge) ? charge : null;
    if (validCharge(charge)) state.asked['delivery-charge'] = 0;
    else dispute('delivery-charge');
  } else if (askedFree && answer === 'yes') {
    state.deliveryChargePaise = 0;
  }

  const date = heard.deliveryDate;
  if (date !== null) {
    const valid = validDate(date, context.today);
    state.deliveryDate = valid ? date : null;
    if (valid) state.asked['delivery-date'] = 0;
    else dispute('delivery-date');
  } else if (answer === 'yes' && question?.term === 'delivery-date') {
    state.deliveryDate = state.request.deliverBy;
  }

  const days = heard.creditDays;
  const askedCredit = pending?.type === 'ask-credit' ? pending.days : null;
  if (days !== null && !(answer === 'no' && days === askedCredit)) {
    state.creditDays = validCreditDays(days) ? days : null;
    if (validCreditDays(days)) state.asked['credit-days'] = 0;
    else dispute('credit-days');
  } else if (answer === 'yes' && askedCredit !== null) {
    state.creditDays = askedCredit;
  } else if (answer === 'no' && question?.term === 'credit-days') {
    state.creditDays = 0;
  }

  return snapshot(state) !== before;
}

const NOTHING: Understood = {
  items: [],
  deliveryChargePaise: null,
  deliveryDate: null,
  creditDays: null,
  answer: null,
  asks: null,
  wantsToEnd: false,
};

/** Takes an agreed offer off the table until the supplier says yes to it again. */
function reconfirm(state: Negotiation): Move {
  state.status = 'talking';
  state.offer = agreedOffer(state);
  return { type: 'read-back', offer: structuredClone(state.offer) };
}

function hear(state: Negotiation, raw: Understood, context: Context): Move {
  const heard = sanitize(raw);
  const sideAsk =
    heard.asks === 'limit' || heard.asks === 'who-is-calling' || heard.asks === 'repeat';
  const afterSide =
    state.lastMove?.type === 'decline-to-share-limit' || state.lastMove?.type === 'explain-who';
  // A yes or no said around a side question is not an answer to Bhav's own question.
  const answer = sideAsk || afterSide ? null : heard.answer;
  const changed = record(state, heard, answer, context);
  const gone = () =>
    end(
      state,
      state.items.every((item) => item.available === false) ? 'not-available' : 'supplier-left',
    );

  if (state.status === 'offer-ready') {
    if (!changed && answer !== 'no') {
      // It may be a withdrawal or only a goodbye, so they are asked.
      if (heard.wantsToEnd && answer !== 'yes') return reconfirm(state);
      if (!sideAsk) return { type: 'hold-for-owner' };
    } else {
      state.status = 'talking';
      state.offer = currentOffer(state);
      state.pending = null;
      if (heard.wantsToEnd) return gone();
    }
  } else if (changed) {
    state.offer = currentOffer(state);
  }

  // The yes counts only if what was read back is still exactly what would be agreed.
  const accepting =
    !changed &&
    answer === 'yes' &&
    state.pending?.type === 'read-back' &&
    JSON.stringify(state.pending.offer) === JSON.stringify(agreedOffer(state));
  if (heard.wantsToEnd && answer !== 'yes' && state.status !== 'offer-ready') return gone();

  if (sideAsk) {
    if (changed) state.pending = null;
    if (heard.asks === 'limit') return { type: 'decline-to-share-limit' };
    if (heard.asks === 'who-is-calling') return { type: 'explain-who' };
    // Repeating a move made before the terms changed would repeat stale numbers.
    return !changed && state.pending
      ? refresh(state, state.lastMove!, context)
      : decide(state, context);
  }

  if (accepting) {
    state.status = 'offer-ready';
    state.offer = agreedOffer(state);
    return { type: 'hold-for-owner' };
  }
  if (afterSide && !changed && state.pending) return refresh(state, state.pending, context);
  if (!changed && state.pending?.type === 'read-back') {
    state.readBackFails += 1;
    if (state.readBackFails >= MAX_READ_BACK_FAILS) return end(state, 'no-deal');
  }
  // Saying their own price again is an answer: no. The same counter is not repeated then.
  const heldFirm = heard.items.some(mentionsPrice);
  if (!changed && answer === null && !heldFirm && state.pending?.type === 'counter') {
    state.stalls += 1;
    if (state.stalls < MAX_STALLS) return refresh(state, state.pending, context);
  }
  state.stalls = 0;
  return decide(state, context);
}

const QUESTIONS: Move['type'][] = [
  'greet',
  'ask',
  'clarify',
  'counter',
  'ask-free-delivery',
  'ask-credit',
  'read-back',
];

function spoken(state: Negotiation, move: Move) {
  state.lastMove = structuredClone(move);
  if (QUESTIONS.includes(move.type)) state.pending = structuredClone(move);
  return { state, move };
}

/**
 * An event that does not apply (anything after the call is over, `owner-chose` before an offer is
 * ready) returns the very same state object and the last move, which should not be spoken again.
 */
export function next(
  state: Negotiation,
  event: EngineEvent,
  context: Context,
): { state: Negotiation; move: Move } {
  const unchanged = () => ({
    state,
    move: structuredClone(state.lastMove ?? ({ type: 'greet' } as Move)),
  });
  if (state.status === 'confirmed' || state.status === 'ended') return unchanged();
  const draft = structuredClone(state);

  switch (event.type) {
    case 'start':
      if (draft.status !== 'waiting') return unchanged();
      draft.status = 'talking';
      return spoken(draft, { type: 'greet' });
    case 'supplier-left':
      return spoken(draft, end(draft, 'supplier-left'));
    case 'time-up':
      return spoken(draft, end(draft, 'too-long'));
    case 'owner-passed':
      return spoken(draft, end(draft, 'not-chosen'));
    case 'owner-chose':
      if (draft.status !== 'offer-ready' || !draft.offer) return unchanged();
      draft.status = 'confirmed';
      draft.pending = null;
      return spoken(draft, { type: 'confirm-order', offer: structuredClone(draft.offer) });
    case 'silence':
    case 'misheard':
    case 'heard': {
      if (draft.status === 'waiting') return unchanged();
      // A supplier on hold is expected to be quiet.
      if (event.type === 'silence' && draft.status === 'offer-ready') {
        return { state, move: { type: 'hold-for-owner' } };
      }
      draft.turns += 1;
      let move: Move;
      if (event.type === 'silence') {
        draft.silences += 1;
        move =
          draft.silences >= MAX_SILENCES
            ? end(draft, 'supplier-left')
            : refresh(draft, draft.pending ?? draft.lastMove!, context);
      } else {
        draft.silences = 0;
        move =
          event.type === 'heard'
            ? hear(draft, event.understood, context)
            : draft.status === 'offer-ready'
              ? reconfirm(draft)
              : hear(draft, NOTHING, context);
      }
      const resting = move.type === 'end' || (draft.status as CallStatus) === 'offer-ready';
      if (draft.turns >= MAX_TURNS && !resting) move = end(draft, 'too-long');
      return spoken(draft, move);
    }
    default:
      return unchanged();
  }
}
