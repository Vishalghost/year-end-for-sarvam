/*
 * The one door between the screens and the outside world. The example client in `example.ts`
 * implements it today; the real client will implement it against the server.
 */
import type { Language } from '../../shared/types';
import type {
  GoneReason,
  NewRequest,
  NewSupplier,
  SessionEvent,
  SpokenDraft,
  SupplierEvent,
} from '../../shared/wire';

export type * from '../../shared/wire';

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
