import { randomBytes, randomInt } from 'node:crypto';
import { simulatedSuppliers } from '../../dialogue';
import { rankOffers } from '../../engine';
import type { BuyRequest, SessionView } from '../../shared/types';
import type { NewRequest, NewSupplier, SupplierEvent } from '../../shared/wire';
import type { Sarvam } from '../sarvam';
import type { Call, CallContext } from './call';
import { describeItem } from './goods';
import { HumanCall } from './humanCall';
import { SimulatedCall } from './simulatedCall';

/** An unguessable id. Whoever has it may use what it names. */
export const newToken = () => randomBytes(18).toString('base64url');

/** After this the call ends politely. */
export const CALL_LIMIT_MS = 5 * 60_000;

export type SupplierListener = (event: SupplierEvent) => void;

interface HumanSeat {
  call: HumanCall;
  listeners: Set<SupplierListener>;
}

export class Session {
  readonly id = newToken();
  private readonly calls: Call[] = [];
  /** Invite token to call. */
  private readonly seats = new Map<string, HumanSeat>();
  private readonly listeners = new Set<(view: SessionView) => void>();
  private chosenSupplierId: string | null = null;
  private readonly timer: NodeJS.Timeout;

  private constructor(
    private readonly request: BuyRequest,
    suppliers: NewSupplier[],
    basePrices: Record<string, number>,
    sarvam: Sarvam,
    today: () => string,
  ) {
    const used = new Map<string, number>();
    suppliers.forEach((supplier, index) => {
      const id = `s${index + 1}`;
      const context: CallContext = {
        sarvam,
        request,
        today,
        bestOtherTotalPaise: () => this.bestTotalExcept(id),
        changed: () => this.changed(),
      };
      if (supplier.kind === 'simulated') {
        const persona = simulatedSuppliers.find((p) => p.language === supplier.language)!;
        const count = (used.get(persona.name) ?? 0) + 1;
        used.set(persona.name, count);
        const name = count > 1 ? `${persona.name} ${count}` : persona.name;
        this.calls.push(
          new SimulatedCall(context, { ...persona, id, name }, randomInt(2 ** 31), basePrices),
        );
        return;
      }
      const listeners = new Set<SupplierListener>();
      const call = new HumanCall(
        context,
        { id, name: `Supplier ${index + 1}`, language: supplier.language, kind: 'human' },
        (turn) => listeners.forEach((listener) => listener({ type: 'turn', turn })),
      );
      this.calls.push(call);
      this.seats.set(supplier.inviteToken, { call, listeners });
    });
    this.timer = setTimeout(() => {
      for (const call of this.calls) if (call.status !== 'offer-ready') call.timeUp();
    }, CALL_LIMIT_MS);
  }

  static async create(
    input: { request: NewRequest; suppliers: NewSupplier[] },
    sarvam: Sarvam,
    today: () => string,
  ): Promise<Session> {
    const described = await Promise.all(
      input.request.items.map((item, index) => describeItem(sarvam, item, `item-${index + 1}`)),
    );
    const basePrices: Record<string, number> = {};
    for (const { item, basePricePaise } of described) {
      if (basePricePaise !== undefined) basePrices[item.id] = basePricePaise;
    }
    const { ownerLanguage, deliverBy, creditDaysWanted } = input.request;
    const request: BuyRequest = {
      id: newToken(),
      ownerLanguage,
      deliverBy,
      creditDaysWanted,
      items: described.map(({ item }) => item),
    };
    return new Session(request, input.suppliers, basePrices, sarvam, today);
  }

  /** Simulated suppliers answer at once; people join when they open their link. */
  start(): void {
    for (const call of this.calls) if (call instanceof SimulatedCall) call.start();
  }

  /** Every call is finished, one way or another. */
  get over(): boolean {
    return this.calls.every((call) => call.over);
  }

  /** Somebody is still talking, or has yet to join. */
  get busy(): boolean {
    return this.calls.some((call) => call.status === 'talking' || call.status === 'waiting');
  }

  seat(token: string): HumanSeat | undefined {
    return this.seats.get(token);
  }

  call(supplierId: string): Call | undefined {
    return this.calls.find((call) => call.supplier.id === supplierId);
  }

  subscribe(listener: (view: SessionView) => void): () => void {
    this.listeners.add(listener);
    listener(this.view());
    return () => this.listeners.delete(listener);
  }

  subscribeSupplier(token: string, listener: SupplierListener): (() => void) | null {
    const seat = this.seats.get(token);
    if (!seat) return null;
    seat.listeners.add(listener);
    listener({ type: 'view', view: seat.call.supplierView() });
    listener({ type: 'turn', turn: seat.call.currentTurn });
    return () => seat.listeners.delete(listener);
  }

  /** False if that offer is no longer on the table, or another one was taken. */
  approve(supplierId: string): boolean {
    if (this.chosenSupplierId !== null) return false;
    const chosen = this.call(supplierId);
    if (!chosen?.choose()) return false;
    this.chosenSupplierId = supplierId;
    for (const call of this.calls) if (call !== chosen) call.pass();
    this.changed();
    return true;
  }

  /** The owner stops: every supplier is told politely. */
  passAll(): void {
    for (const call of this.calls) call.pass();
  }

  dispose(): void {
    clearTimeout(this.timer);
    for (const call of this.calls) call.dispose();
    this.listeners.clear();
    for (const seat of this.seats.values()) seat.listeners.clear();
  }

  view(): SessionView {
    const calls = this.calls.map((call) => call.view());
    const ready = calls.flatMap(({ supplier, status, offer }) =>
      offer && (status === 'offer-ready' || status === 'confirmed')
        ? [{ supplierId: supplier.id, offer }]
        : [],
    );
    return {
      id: this.id,
      request: this.request,
      calls,
      ranking: rankOffers(this.request, ready),
      chosenSupplierId: this.chosenSupplierId,
      example: false,
    };
  }

  private bestTotalExcept(id: string): number | null {
    const isPerson = this.call(id)?.supplier.kind === 'human';
    const totals = this.calls
      .filter((call) => call.supplier.id !== id)
      // A real person is never told of a "lower quote" that a simulated supplier made up.
      .filter((call) => call.supplier.kind === 'human' || !isPerson)
      .map((call) => call.completeTotalPaise())
      .filter((total) => total !== null);
    return totals.length > 0 ? Math.min(...totals) : null;
  }

  private changed(): void {
    const view = this.view();
    for (const listener of this.listeners) listener(view);
    for (const { call, listeners } of this.seats.values()) {
      if (listeners.size === 0) continue;
      const supplierView = call.supplierView();
      for (const listener of listeners) listener({ type: 'view', view: supplierView });
    }
  }
}
