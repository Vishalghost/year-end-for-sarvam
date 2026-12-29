/*
 * Everything a visitor can ask for, with the limits that keep a public link affordable. Knows
 * nothing about HTTP. All of it is in memory and gone when a session ends.
 */
import type { Language } from '../../shared/types';
import type { NewRequest, NewSupplier, SpokenDraft, SupplierEvent } from '../../shared/wire';
import type { Sarvam } from '../sarvam';
import type { HumanCall } from '../session/humanCall';
import { captureOwner, draftFromText, type OwnerCapture } from '../session/ownerCapture';
import { newToken, Session, type SupplierListener } from '../session/session';

export interface Limits {
  /** Credits that may be spent in one Indian day. */
  dailyCredits: number;
  liveSessions: number;
  /** For each visitor, in one hour. */
  sessionsPerHour: number;
  draftsPerHour: number;
}

/** About what one session can cost; a new one needs this much left. */
export const SESSION_CREDITS = 15;
const DRAFT_CREDITS = 1;
const INVITE_LIFE_MS = 30 * 60_000;
const MAX_INVITES_PER_HOUR = 30;
const MAX_CAPTURES = 2;
/** The longest a session is kept, including the time the owner takes to choose. */
export const SESSION_LIFE_MS = 15 * 60_000;
/** Time for the last goodbyes, and to read the result, before a session is forgotten. */
const LINGER_MS = 5 * 60_000;
/** How long a dropped connection may take to come back. */
export const GRACE_MS = 30_000;
const HOUR_MS = 60 * 60_000;

export class Refused extends Error {
  constructor(readonly reason: 'busy' | 'expired' | 'changed') {
    super(reason);
  }
}

interface Invite {
  language: Language;
  /** Set once the owner has started the calls. */
  session: Session | null;
  waiting: Set<SupplierListener>;
  timer: NodeJS.Timeout;
}

interface Kept {
  session: Session;
  owners: number;
  orphanTimer: NodeJS.Timeout | undefined;
  timers: NodeJS.Timeout[];
}

export class Hub {
  private readonly sessions = new Map<string, Kept>();
  private readonly invites = new Map<string, Invite>();
  private readonly uses = new Map<string, number[]>();
  private readonly supplierTimers = new Map<string, NodeJS.Timeout>();
  private readonly supplierLinks = new Map<string, number>();
  /** Sessions being created, which count as live. */
  private starting = 0;
  private captures = 0;

  constructor(
    private readonly sarvam: Sarvam,
    private readonly limits: Limits,
    private readonly today: () => string,
  ) {}

  get available(): boolean {
    return this.affords(SESSION_CREDITS);
  }

  createInvite(visitor: string, language: Language): string {
    this.use(visitor, 'invite', MAX_INVITES_PER_HOUR);
    const token = newToken();
    const timer = setTimeout(() => this.dropInvite(token), INVITE_LIFE_MS);
    this.invites.set(token, { language, session: null, waiting: new Set(), timer });
    return token;
  }

  async draft(visitor: string, text: string): Promise<SpokenDraft> {
    if (!this.affords(DRAFT_CREDITS)) throw new Refused('busy');
    this.use(visitor, 'draft', this.limits.draftsPerHour);
    return draftFromText(this.sarvam, text, this.today());
  }

  capture(visitor: string): OwnerCapture {
    if (!this.affords(DRAFT_CREDITS) || this.captures >= MAX_CAPTURES) throw new Refused('busy');
    this.use(visitor, 'draft', this.limits.draftsPerHour);
    this.captures += 1;
    let open = true;
    const close = () => {
      if (open) this.captures -= 1;
      open = false;
    };
    const capture = captureOwner(this.sarvam, this.today);
    return {
      audio: capture.audio,
      finish: () => capture.finish().finally(close),
      cancel() {
        capture.cancel();
        close();
      },
    };
  }

  async createSession(
    visitor: string,
    input: { request: NewRequest; suppliers: NewSupplier[] },
  ): Promise<string> {
    const tokens = input.suppliers.flatMap((s) => (s.kind === 'human' ? [s.inviteToken] : []));
    const usable = (token: string) => this.invites.get(token)?.session === null;
    if (new Set(tokens).size !== tokens.length || !tokens.every(usable)) {
      throw new Refused('expired');
    }
    const live = [...this.sessions.values()].filter(({ session }) => session.busy).length;
    if (live + this.starting >= this.limits.liveSessions || !this.available) {
      throw new Refused('busy');
    }
    this.use(visitor, 'session', this.limits.sessionsPerHour);

    // The language on the invite is the one its page speaks.
    const suppliers = input.suppliers.map((s) =>
      s.kind === 'human' ? { ...s, language: this.invites.get(s.inviteToken)!.language } : s,
    );
    this.starting += 1;
    let session: Session;
    try {
      session = await Session.create(
        { request: input.request, suppliers },
        this.sarvam,
        this.today,
      );
    } finally {
      this.starting -= 1;
    }
    // Checked again: an invite can run out, or be used, while the names are looked up.
    if (!tokens.every(usable)) {
      session.dispose();
      throw new Refused('expired');
    }
    const kept: Kept = { session, owners: 0, orphanTimer: undefined, timers: [] };
    this.sessions.set(session.id, kept);
    kept.timers.push(
      setTimeout(() => session.passAll(), SESSION_LIFE_MS),
      setTimeout(() => this.forget(session.id), SESSION_LIFE_MS + LINGER_MS),
    );
    this.watchForOwner(kept);
    for (const token of tokens) {
      const invite = this.invites.get(token)!;
      invite.session = session;
      clearTimeout(invite.timer);
      for (const listener of invite.waiting) this.attach(token, session, listener);
    }
    session.start();
    return session.id;
  }

  session(id: string): Session {
    const kept = this.sessions.get(id);
    if (!kept) throw new Refused('expired');
    return kept.session;
  }

  /** An owner's screen is open. If none is for a while, the calls end instead of running on. */
  ownerConnected(id: string): () => void {
    const kept = this.sessions.get(id);
    if (!kept) throw new Refused('expired');
    kept.owners += 1;
    clearTimeout(kept.orphanTimer);
    return () => {
      kept.owners -= 1;
      if (kept.owners === 0 && this.sessions.has(id)) this.watchForOwner(kept);
    };
  }

  approve(id: string, supplierId: string): void {
    if (!this.session(id).approve(supplierId)) throw new Refused('changed');
  }

  /** The supplier's page is open, perhaps before the owner has started the calls. */
  subscribeSupplier(token: string, listener: SupplierListener): () => void {
    const invite = this.invites.get(token);
    if (!invite) throw new Refused('expired');
    invite.waiting.add(listener);
    if (invite.session) this.attach(token, invite.session, listener);
    this.supplierLinks.set(token, (this.supplierLinks.get(token) ?? 0) + 1);
    clearTimeout(this.supplierTimers.get(token));
    return () => {
      invite.waiting.delete(listener);
      const left = (this.supplierLinks.get(token) ?? 1) - 1;
      if (left > 0) return void this.supplierLinks.set(token, left);
      this.supplierLinks.delete(token);
      const call = this.humanCall(token);
      if (!call || call.over || call.status === 'waiting') return;
      this.supplierTimers.set(
        token,
        setTimeout(() => call.leave(), GRACE_MS),
      );
    };
  }

  humanCall(token: string): HumanCall | undefined {
    return this.invites.get(token)?.session?.seat(token)?.call;
  }

  dispose(): void {
    for (const id of [...this.sessions.keys()]) this.forget(id);
    for (const token of [...this.invites.keys()]) this.dropInvite(token);
  }

  private attach(token: string, session: Session, listener: SupplierListener): void {
    session.subscribeSupplier(token, listener);
  }

  private watchForOwner(kept: Kept): void {
    clearTimeout(kept.orphanTimer);
    kept.orphanTimer = setTimeout(() => {
      if (kept.session.view().chosenSupplierId === null) kept.session.passAll();
    }, GRACE_MS);
  }

  private forget(id: string): void {
    const kept = this.sessions.get(id);
    if (!kept) return;
    this.sessions.delete(id);
    clearTimeout(kept.orphanTimer);
    kept.timers.forEach(clearTimeout);
    kept.session.dispose();
    for (const [token, invite] of this.invites) {
      if (invite.session === kept.session) this.dropInvite(token);
    }
  }

  private dropInvite(token: string): void {
    const invite = this.invites.get(token);
    if (!invite) return;
    clearTimeout(invite.timer);
    clearTimeout(this.supplierTimers.get(token));
    this.supplierTimers.delete(token);
    this.supplierLinks.delete(token);
    this.invites.delete(token);
    const gone: SupplierEvent = { type: 'gone', reason: 'expired' };
    // A supplier still reading "order confirmed" keeps it.
    if (!invite.session) for (const listener of invite.waiting) listener(gone);
  }

  private affords(credits: number): boolean {
    return (
      this.sarvam.spentToday() + credits <= this.limits.dailyCredits &&
      this.sarvam.creditsLeft() >= credits
    );
  }

  /** Counts one use, or refuses it. */
  private use(visitor: string, what: string, most: number): void {
    const now = Date.now();
    if (this.uses.size > 5000) {
      for (const [key, times] of this.uses) {
        if (times.at(-1)! <= now - HOUR_MS) this.uses.delete(key);
      }
    }
    const key = `${what} ${visitor}`;
    const recent = (this.uses.get(key) ?? []).filter((time) => time > now - HOUR_MS);
    if (recent.length >= most) throw new Refused('busy');
    this.uses.set(key, [...recent, now]);
  }
}
