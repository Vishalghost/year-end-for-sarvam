/* What travels between the web app and the server, besides the views in types.ts. */
import type { Language, RequestItem, SessionView, SupplierView, Unit } from './types';

/** What the owner's form produces. The server adds ids and the names in each language. */
export interface NewRequest {
  ownerLanguage: Language;
  items: Omit<RequestItem, 'id' | 'localName'>[];
  deliverBy: string;
  creditDaysWanted: number;
}

export type NewSupplier =
  | { kind: 'simulated'; language: Language }
  | { kind: 'human'; language: Language; inviteToken: string };

/** What was understood from the owner's words. null fields are left for the owner to fill. */
export interface SpokenDraft {
  items: {
    name: string | null;
    quantity: number | null;
    unit: Unit | null;
    quality: string | null;
    maxPricePaise: number | null;
  }[];
  deliverBy: string | null;
  creditDaysWanted: number | null;
}

export type Connection = 'connecting' | 'live' | 'reconnecting';
export type GoneReason = 'expired' | 'busy';
/** What Bhav is doing on a human supplier's call. */
export type Turn = 'listening' | 'thinking' | 'speaking';

export type SessionEvent =
  | { type: 'view'; view: SessionView }
  | { type: 'connection'; state: Connection }
  | { type: 'gone'; reason: GoneReason };

export type SupplierEvent =
  | { type: 'view'; view: SupplierView }
  | { type: 'turn'; turn: Turn }
  | { type: 'connection'; state: Connection }
  | { type: 'gone'; reason: GoneReason };
