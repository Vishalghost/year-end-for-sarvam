/*
 * Data shapes shared by the engine, the server and the web app.
 * Money is always whole paise. Dates are YYYY-MM-DD in Indian time.
 */

export const LANGUAGES = ['en-IN', 'hi-IN', 'ta-IN', 'te-IN'] as const;
export type Language = (typeof LANGUAGES)[number];

export const UNITS = ['kg', 'litre', 'piece'] as const;
export type Unit = (typeof UNITS)[number];

export const MAX_ITEMS = 3;

export interface RequestItem {
  id: string;
  /** English name, such as "Toor dal". */
  name: string;
  /** The same name as a supplier would say it. */
  localName: Record<Language, string>;
  quantity: number;
  unit: Unit;
  /** Grade or brand wanted, or null if any will do. */
  quality: string | null;
  /** The owner's limit per unit. PRIVATE: never sent to a supplier page or to a model. */
  maxPricePaise: number;
}

export interface BuyRequest {
  id: string;
  ownerLanguage: Language;
  items: RequestItem[];
  deliverBy: string;
  /** Days of credit the owner would like. 0 means paying on delivery is fine. */
  creditDaysWanted: number;
}

/** What a supplier may see. Built field by field so that a new private field cannot leak. */
export interface PublicRequest {
  items: Pick<RequestItem, 'id' | 'name' | 'localName' | 'quantity' | 'unit' | 'quality'>[];
  deliverBy: string;
}

export interface Supplier {
  id: string;
  name: string;
  language: Language;
  kind: 'simulated' | 'human';
}

export interface ItemOffer {
  itemId: string;
  /** null until the supplier has said whether they have it. */
  available: boolean | null;
  /** Per unit of the request. null until known. */
  pricePaise: number | null;
  qualityOffered: string | null;
  /** null when no quality was asked for, or it is not known yet. */
  qualityMatches: boolean | null;
}

export interface Offer {
  items: ItemOffer[];
  deliveryChargePaise: number | null;
  deliveryDate: string | null;
  creditDays: number | null;
}

/** What the model understood from one supplier turn. Untrusted: the engine validates it. */
export interface Understood {
  items: {
    itemId: string;
    available: boolean | null;
    pricePaise: number | null;
    /** What the price was for. Only `unit` can be used as it is. */
    priceFor: 'unit' | 'whole-quantity' | 'pack' | 'unclear' | null;
    quality: string | null;
    qualityMatches: boolean | null;
  }[];
  deliveryChargePaise: number | null;
  deliveryDate: string | null;
  creditDays: number | null;
  /** The answer to Bhav's last question, if it was a yes/no one. */
  answer: 'yes' | 'no' | null;
  asks: 'limit' | 'who-is-calling' | 'repeat' | 'other' | null;
  wantsToEnd: boolean;
}

export type Term = 'price' | 'quality' | 'delivery-date' | 'delivery-charge' | 'credit-days';

/**
 * What Bhav does next. Decided by code only. It carries every number Bhav may say, and never
 * the owner's limit as such.
 */
export type Move =
  | { type: 'greet' }
  | { type: 'ask'; term: Term; itemIds: string[] }
  | { type: 'clarify'; term: Term; itemIds: string[] }
  | {
      type: 'counter';
      prices: { itemId: string; pricePaise: number }[];
      /** True only if another supplier in this request really has a lower total right now. */
      betterOfferExists: boolean;
    }
  | { type: 'ask-free-delivery' }
  | { type: 'ask-credit'; days: number }
  | { type: 'decline-to-share-limit' }
  | { type: 'explain-who' }
  | { type: 'read-back'; offer: Offer }
  | { type: 'hold-for-owner' }
  | { type: 'confirm-order'; offer: Offer }
  | {
      type: 'end';
      reason: 'no-deal' | 'not-available' | 'supplier-left' | 'too-long' | 'not-chosen';
    };

export type CallStatus =
  | 'waiting'
  | 'talking'
  /** The supplier said yes to the read-back. The offer is ready for the owner. */
  | 'offer-ready'
  | 'confirmed'
  | 'ended';

export interface Caption {
  id: string;
  from: 'bhav' | 'supplier';
  text: string;
  /** null while it is being translated, or if translation failed. */
  english: string | null;
  at: string;
}

export interface CallView {
  supplier: Supplier;
  status: CallStatus;
  captions: Caption[];
  offer: Offer | null;
  /** The first complete offer, used for "saved". */
  firstOffer: Offer | null;
  /** Items plus delivery. null while anything needed is unknown. */
  totalPaise: number | null;
  savedPaise: number | null;
  endReason: Extract<Move, { type: 'end' }>['reason'] | null;
}

/** Everything the owner's screen shows. Sent whole on every change. */
export interface SessionView {
  id: string;
  request: BuyRequest;
  calls: CallView[];
  /** Supplier ids, best first. Only offers that are ready. */
  ranking: string[];
  chosenSupplierId: string | null;
  /** True for the saved example. */
  example: boolean;
}

/** Everything a human supplier's page shows. No limits and no other suppliers. */
export interface SupplierView {
  supplier: Supplier;
  request: PublicRequest;
  status: CallStatus;
  captions: Caption[];
  offer: Offer | null;
}
