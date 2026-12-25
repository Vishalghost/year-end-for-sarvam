import { randomUUID } from 'node:crypto';
import {
  createNegotiation,
  next,
  offerTotalPaise,
  savedPaise,
  toPublicRequest,
  type EngineEvent,
  type Negotiation,
} from '../../engine';
import type {
  BuyRequest,
  Caption,
  CallView,
  Move,
  PublicRequest,
  Supplier,
  SupplierView,
} from '../../shared/types';
import type { Sarvam } from '../sarvam';
import type { Line } from './think';
import type { AudioOut } from './voice';

export interface CallContext {
  sarvam: Sarvam;
  request: BuyRequest;
  today(): string;
  /** The lowest complete total among the other calls, or null. */
  bestOtherTotalPaise(): number | null;
  /** Something the screens show has changed. */
  changed(): void;
}

export interface Decision {
  state: Negotiation;
  move: Move;
}

/** What a simulated call and a call with a person have in common. */
export abstract class Call {
  protected state: Negotiation;
  protected readonly publicRequest: PublicRequest;
  protected readonly captions: Caption[] = [];
  /** The owner's browsers listening to this call. */
  protected readonly ownerOuts = new Set<AudioOut>();

  constructor(
    protected readonly context: CallContext,
    readonly supplier: Supplier,
  ) {
    this.state = createNegotiation(context.request);
    this.publicRequest = toPublicRequest(context.request);
  }

  get status() {
    return this.state.status;
  }

  get over() {
    return this.status === 'ended' || this.status === 'confirmed';
  }

  /** The complete total this supplier is offering right now, or null. */
  completeTotalPaise(): number | null {
    const { offer, status } = this.state;
    if (!offer || (status !== 'talking' && status !== 'offer-ready')) return null;
    if (!offer.items.every((item) => item.available)) return null;
    return offerTotalPaise(this.context.request, offer);
  }

  view(): CallView {
    const { offer, firstOffer, endReason, status, request } = this.state;
    return {
      supplier: this.supplier,
      status,
      captions: [...this.captions],
      offer,
      firstOffer,
      totalPaise: offer && offerTotalPaise(request, offer),
      savedPaise: savedPaise(request, firstOffer, offer),
      endReason,
    };
  }

  supplierView(): SupplierView {
    return {
      supplier: this.supplier,
      request: this.publicRequest,
      status: this.status,
      captions: [...this.captions],
      offer: this.state.offer,
    };
  }

  listen(out: AudioOut): () => void {
    this.ownerOuts.add(out);
    return () => this.ownerOuts.delete(out);
  }

  /** The owner took this offer. False if it is no longer the offer on the table. */
  abstract choose(): boolean;
  /** The owner did not take this offer, or gave up on the session. */
  abstract pass(): void;
  /** The call has run out of time. */
  abstract timeUp(): void;
  /** Stops everything and says nothing more. */
  abstract dispose(): void;

  /** Works out the next move without making it. null if the event does not apply. */
  protected decide(event: EngineEvent): Decision | null {
    const result = next(this.state, event, {
      today: this.context.today(),
      bestOtherTotalPaise: this.context.bestOtherTotalPaise(),
    });
    return result.state === this.state ? null : result;
  }

  protected commit(decision: Decision): void {
    this.state = decision.state;
    this.context.changed();
  }

  protected caption(from: Caption['from'], line: Line): void {
    const caption: Caption = {
      id: randomUUID(),
      from,
      text: line.text,
      english: line.english,
      at: new Date().toISOString(),
    };
    this.captions.push(caption);
    this.context.changed();
    if (caption.english !== null) return;
    this.context.sarvam.toEnglish(line.text, this.supplier.language).then(
      (english) => {
        caption.english = english;
        this.context.changed();
      },
      () => {
        // The original stays on screen without English.
      },
    );
  }
}
