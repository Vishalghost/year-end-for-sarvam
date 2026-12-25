/*
 * Simulated suppliers: code decides their terms, templates word them. No model, no clock.
 *
 * They see only a PublicRequest and are never given the owner's limit. Prices come from a
 * made-up demo table, or from `basePricePaise` if the server passes one. The server must derive
 * that honestly (a price list, past purchases) and never from the owner's limit, or the
 * bargaining is staged.
 */
import type { Language, Move, Offer, PublicRequest, Supplier, Understood } from '../shared/types';
import { addDays, money, spokenDate, unitPrice } from './format';
import { lookupGood } from './goods';
import { PHRASES, type SupplierPhrases } from './phrases';

export interface SimulatedPersona extends Supplier {
  kind: 'simulated';
  character: string;
  /** Opening price and floor, as fractions above (or below) the base price. */
  opening: number;
  floor: number;
  /** Share of the remaining gap given up at each counter. */
  concede: number;
  holdChance: number;
  deliveryRupees: number;
  freeDeliveryChance: number;
  creditStart: number;
  creditMax: number;
  lateChance: number;
  missingChance: number;
  chatty: boolean;
}

export interface SimState {
  turn: number;
  /** True if the last counter was refused outright; they will not refuse twice in a row. */
  held: boolean;
  items: {
    itemId: string;
    available: boolean;
    pricePaise: number;
    floorPaise: number;
    qualityMatches: boolean | null;
    quality: string | null;
  }[];
  deliveryChargePaise: number;
  freeDeliveryOk: boolean;
  deliveryDate: string;
  creditDays: number;
  creditMax: number;
}

export const simulatedSuppliers: SimulatedPersona[] = [
  {
    id: 'sim-sharma',
    name: 'Sharma Wholesale',
    language: 'hi-IN',
    kind: 'simulated',
    character: 'Friendly, starts high and comes down slowly; often waives delivery.',
    opening: 0.14,
    floor: -0.02,
    concede: 0.3,
    holdChance: 0.15,
    deliveryRupees: 80,
    freeDeliveryChance: 0.8,
    creditStart: 7,
    creditMax: 15,
    lateChance: 0.1,
    missingChance: 0.05,
    chatty: false,
  },
  {
    id: 'sim-selvam',
    name: 'Selvam Traders',
    language: 'ta-IN',
    kind: 'simulated',
    character: 'Blunt and cheap, but charges for delivery and dislikes credit.',
    opening: 0.04,
    floor: -0.04,
    concede: 0.5,
    holdChance: 0.35,
    deliveryRupees: 150,
    freeDeliveryChance: 0.1,
    creditStart: 0,
    creditMax: 7,
    lateChance: 0.2,
    missingChance: 0.1,
    chatty: false,
  },
  {
    id: 'sim-lakshmi',
    name: 'Lakshmi Agencies',
    language: 'te-IN',
    kind: 'simulated',
    character: 'Chatty, mid-priced, generous with credit.',
    opening: 0.11,
    floor: 0.02,
    concede: 0.4,
    holdChance: 0.2,
    deliveryRupees: 100,
    freeDeliveryChance: 0.5,
    creditStart: 15,
    creditMax: 30,
    lateChance: 0.1,
    missingChance: 0.05,
    chatty: true,
  },
  {
    id: 'sim-metro',
    name: 'Metro Foods',
    language: 'en-IN',
    kind: 'simulated',
    character: 'Businesslike, holds firm often, delivery already included.',
    opening: 0.09,
    floor: 0.01,
    concede: 0.35,
    holdChance: 0.45,
    deliveryRupees: 0,
    freeDeliveryChance: 1,
    creditStart: 7,
    creditMax: 10,
    lateChance: 0.15,
    missingChance: 0.05,
    chatty: false,
  },
];

const DEFAULT_BASE_PAISE = 10_000;

/** A repeatable number in [0, 1) for this key. */
function roll(seed: number, key: string): number {
  let hash = 2166136261;
  for (const char of `${seed}|${key}`) {
    hash = Math.imul(hash ^ char.codePointAt(0)!, 16777619);
  }
  hash = Math.imul(hash ^ (hash >>> 15), 2246822507);
  hash = Math.imul(hash ^ (hash >>> 13), 3266489909);
  return ((hash ^ (hash >>> 16)) >>> 0) / 4294967296;
}

/** Suppliers quote in steps of 50 paise. */
const step = (paise: number) => Math.max(50, Math.round(paise / 50) * 50);

function open(
  persona: SimulatedPersona,
  request: PublicRequest,
  seed: number,
  basePricePaise: Readonly<Record<string, number>>,
): SimState {
  const chance = (key: string) => roll(seed, `${persona.id}|${key}`);
  const phrases = PHRASES[persona.language];
  const items = request.items.map((item) => {
    const good = lookupGood(item.name);
    const base =
      basePricePaise[item.id] ?? (good ? good.demoPriceRupees * 100 : DEFAULT_BASE_PAISE);
    const jitter = 1 + (chance(`price|${item.id}`) - 0.5) * 0.04;
    const floorPaise = step(base * jitter * (1 + persona.floor));
    const matches =
      item.quality === null ? null : chance(`quality|${item.id}`) >= persona.missingChance * 2;
    return {
      itemId: item.id,
      available: chance(`stock|${item.id}`) >= persona.missingChance,
      pricePaise: Math.max(floorPaise, step(base * jitter * (1 + persona.opening))),
      floorPaise,
      qualityMatches: matches,
      quality: matches === null ? null : matches ? item.quality : phrases.regular,
    };
  });
  const charge = persona.deliveryRupees * (0.8 + 0.4 * chance('charge'));
  return {
    turn: 0,
    held: false,
    items,
    deliveryChargePaise: Math.round(charge / 10) * 1000,
    freeDeliveryOk: chance('free') < persona.freeDeliveryChance,
    // No clock here, so a supplier is never earlier than asked: on the day, or a day late.
    deliveryDate: addDays(request.deliverBy, chance('late') < persona.lateChance ? 1 : 0),
    creditDays: persona.creditStart,
    creditMax: persona.creditMax,
  };
}

interface Facts {
  items?: SimState['items'];
  charge?: number;
  date?: string;
  credit?: number;
}

/** Builds the words in one language for a set of facts. */
function words(facts: Facts, request: PublicRequest, language: Language): string {
  const phrases = PHRASES[language];
  const parts: string[] = [];
  for (const entry of facts.items ?? []) {
    const item = request.items.find((candidate) => candidate.id === entry.itemId)!;
    let name = item.localName[language];
    if (!entry.available) {
      parts.push(phrases.noStock(name));
      continue;
    }
    if (entry.qualityMatches === false) name = phrases.onlyRegular(name);
    else if (entry.qualityMatches) name = `${name} (${item.quality})`;
    parts.push(phrases.item(name, unitPrice(entry.pricePaise, item.unit, language)));
  }
  if (facts.charge !== undefined) {
    parts.push(facts.charge === 0 ? phrases.free : phrases.charge(money(facts.charge, language)));
  }
  if (facts.date !== undefined) parts.push(phrases.delivery(spokenDate(facts.date, language)));
  if (facts.credit !== undefined) {
    parts.push(facts.credit === 0 ? phrases.cash : phrases.credit(facts.credit));
  }
  return parts.join(', ');
}

function heard(
  facts: Facts,
  extra: Partial<Pick<Understood, 'answer' | 'wantsToEnd'>>,
): Understood {
  return {
    items: (facts.items ?? []).map((entry) => ({
      itemId: entry.itemId,
      available: entry.available,
      pricePaise: entry.available ? entry.pricePaise : null,
      priceFor: entry.available ? 'unit' : null,
      quality: entry.available ? entry.quality : null,
      qualityMatches: entry.available ? entry.qualityMatches : null,
    })),
    deliveryChargePaise: facts.charge ?? null,
    deliveryDate: facts.date ?? null,
    creditDays: facts.credit ?? null,
    answer: null,
    asks: null,
    wantsToEnd: false,
    ...extra,
  };
}

/** The terms in an offer that are not what this supplier said, with their real values. */
function differences(offer: Offer, state: SimState): Facts {
  const items = state.items.filter((mine) => {
    const theirs = offer.items.find((entry) => entry.itemId === mine.itemId);
    // Leaving an item out is the buyer's choice (often its price), so it is nothing to object to.
    if (!theirs || theirs.available === false) return false;
    if (!mine.available) return theirs.available === true || theirs.pricePaise !== null;
    if (theirs.pricePaise !== null && theirs.pricePaise !== mine.pricePaise) return true;
    return theirs.qualityMatches !== null && theirs.qualityMatches !== mine.qualityMatches;
  });
  const facts: Facts = {};
  if (items.length > 0) facts.items = items;
  if (offer.deliveryChargePaise !== null && offer.deliveryChargePaise !== state.deliveryChargePaise)
    facts.charge = state.deliveryChargePaise;
  if (offer.deliveryDate !== null && offer.deliveryDate !== state.deliveryDate)
    facts.date = state.deliveryDate;
  if (offer.creditDays !== null && offer.creditDays !== state.creditDays)
    facts.credit = state.creditDays;
  return facts;
}

type Situation = {
  [K in keyof SupplierPhrases]: SupplierPhrases[K] extends ((body: string) => string)[] ? K : never;
}[keyof SupplierPhrases];

interface Reply {
  situation: Situation;
  facts: Facts;
  extra?: Partial<Pick<Understood, 'answer' | 'wantsToEnd'>>;
}

/** Decides the reply and updates `state`, which is this turn's private copy. */
function decide(persona: SimulatedPersona, state: SimState, move: Move, seed: number): Reply {
  const about = (ids: string[]) => {
    const chosen = state.items.filter((item) => ids.includes(item.itemId));
    return chosen.length > 0 ? chosen : state.items;
  };

  switch (move.type) {
    case 'greet':
      return { situation: 'greet', facts: { items: state.items } };
    case 'ask':
    case 'clarify':
      switch (move.term) {
        case 'price':
        case 'quality':
          return { situation: 'rates', facts: { items: about(move.itemIds) } };
        case 'delivery-date':
          return { situation: 'rates', facts: { date: state.deliveryDate } };
        case 'delivery-charge':
          return { situation: 'rates', facts: { charge: state.deliveryChargePaise } };
        case 'credit-days':
          return { situation: 'rates', facts: { credit: state.creditDays } };
      }
      break;
    case 'counter': {
      const targets = new Map(move.prices.map((price) => [price.itemId, price.pricePaise]));
      const asked = about([...targets.keys()]);
      const holds =
        !state.held && roll(seed, `${persona.id}|hold|${state.turn}`) < persona.holdChance;
      let accepted = true;
      let lowered = false;
      for (const item of asked) {
        const target = targets.get(item.itemId);
        if (!item.available || target === undefined) {
          accepted = false;
          continue;
        }
        if (target >= item.pricePaise) continue;
        const gap = item.pricePaise - item.floorPaise;
        if (!holds && gap > 0) {
          const give = Math.min(gap, Math.ceil((gap * persona.concede) / 50) * 50);
          item.pricePaise = Math.max(target, item.pricePaise - give);
          lowered = true;
        }
        if (item.pricePaise !== target) accepted = false;
      }
      state.held = !accepted && !lowered;
      // Agreeing to some prices and not others is neither a yes nor a no. A "no" would also make
      // the listener treat the agreed prices as mere repetition of its own numbers.
      const some = asked.some((item) => item.pricePaise === targets.get(item.itemId));
      const atFloor = asked.every((item) => item.pricePaise <= item.floorPaise);
      return {
        situation: accepted ? 'accept' : lowered ? 'lower' : atFloor ? 'final' : 'hold',
        facts: { items: asked },
        extra: { answer: accepted ? 'yes' : some ? null : 'no' },
      };
    }
    case 'ask-free-delivery': {
      if (state.freeDeliveryOk) state.deliveryChargePaise = 0;
      const free = state.deliveryChargePaise === 0;
      return {
        situation: free ? 'yesFree' : 'noFree',
        facts: { charge: state.deliveryChargePaise },
        extra: { answer: free ? 'yes' : 'no' },
      };
    }
    case 'ask-credit': {
      const agreed = move.days <= state.creditMax;
      state.creditDays = agreed ? move.days : state.creditMax;
      return {
        situation: agreed ? 'yesCredit' : 'noCredit',
        facts: { credit: state.creditDays },
        extra: { answer: agreed ? 'yes' : 'no' },
      };
    }
    case 'decline-to-share-limit':
      return { situation: 'rates', facts: { items: state.items } };
    case 'explain-who':
      return { situation: 'noted', facts: {} };
    case 'read-back':
    case 'confirm-order': {
      const wrong = differences(move.offer, state);
      if (Object.keys(wrong).length > 0) {
        return { situation: 'object', facts: wrong, extra: { answer: 'no' } };
      }
      return move.type === 'read-back'
        ? { situation: 'agree', facts: {}, extra: { answer: 'yes' } }
        : { situation: 'thanks', facts: { date: state.deliveryDate }, extra: { answer: 'yes' } };
    }
    case 'hold-for-owner':
      return { situation: 'wait', facts: {} };
    case 'end':
      return { situation: 'bye', facts: {}, extra: { wantsToEnd: true } };
  }
  return { situation: 'noted', facts: {} };
}

/** One supplier turn. Pass `null` as the state for the first turn of a call. */
export function simulate(
  persona: SimulatedPersona,
  state: SimState | null,
  move: Move,
  request: PublicRequest,
  seed: number,
  basePricePaise: Readonly<Record<string, number>> = {},
): { state: SimState; text: string; english: string; understood: Understood } {
  const before = state ?? open(persona, request, seed, basePricePaise);
  const now: SimState = { ...before, items: before.items.map((item) => ({ ...item })) };
  const { situation, facts, extra = {} } = decide(persona, now, move, seed);
  const pick = roll(seed, `${persona.id}|variant|${now.turn}`);
  now.turn += 1;

  const say = (language: Language) => {
    const phrases = PHRASES[language];
    const variants = phrases[situation];
    const index = Math.floor(pick * variants.length);
    const line = variants[index]!(words(facts, request, language));
    return persona.chatty && situation === 'greet' ? phrases.chat[index]!(line) : line;
  };

  return {
    state: now,
    text: say(persona.language),
    english: say('en-IN'),
    understood: heard(
      // Copies, so that later turns cannot change what was returned.
      { ...facts, items: facts.items?.map((item) => ({ ...item })) },
      extra,
    ),
  };
}
