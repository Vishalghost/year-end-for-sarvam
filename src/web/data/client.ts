/*
 * The one door between the screens and the outside world. The example client in `example.ts`
 * implements it today; the real client will implement it against the server.
 */
import type { Language, RequestItem, SessionView, SupplierView, Unit } from '../../shared/types';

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

/** Where received audio goes: PCM16, 16 kHz, mono. */
export interface AudioSink {
  play(pcm: Int16Array): void;
  /** Drop everything queued, at once (someone interrupted). */
  stop(): void;
}

export class ClientError extends Error {
  readonly code: GoneReason | 'offline';
  constructor(code: GoneReason | 'offline') {
    super(code);
    this.name = 'ClientError';
    this.code = code;
  }
}

export interface OwnerCapture {
  send(pcm: Int16Array): void;
  finish(): Promise<SpokenDraft>;
  cancel(): void;
}

export type Unsubscribe = () => void;

export interface BhavClient {
  /** `example` means nothing leaves the browser and the screens say so. */
  readonly mode: 'example' | 'live';

  // Owner
  captureRequest(): Promise<OwnerCapture>;
  draftFromText(text: string): Promise<SpokenDraft>;
  createInvite(language: Language): Promise<{ token: string }>;
  createSession(input: {
    request: NewRequest;
    suppliers: NewSupplier[];
  }): Promise<{ sessionId: string }>;
  subscribeSession(sessionId: string, listener: (event: SessionEvent) => void): Unsubscribe;
  /** Receive the audio of one call, until unsubscribed. */
  listen(sessionId: string, supplierId: string, sink: AudioSink): Unsubscribe;
  approve(sessionId: string, supplierId: string): Promise<void>;
  leaveSession(sessionId: string): void;

  // Human supplier
  subscribeSupplier(token: string, listener: (event: SupplierEvent) => void): Unsubscribe;
  join(token: string): Promise<void>;
  sendAudio(token: string, pcm: Int16Array): void;
  sendText(token: string, text: string): void;
  receiveAudio(token: string, sink: AudioSink): Unsubscribe;
  leave(token: string): void;
}
