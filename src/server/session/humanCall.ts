/*
 * A call with a real person, by voice or by typing.
 *
 * A turn is: hear, understand, decide, word, speak. The negotiation moves on only when Bhav starts
 * to speak. Until then more words from the supplier cancel the turn, and it starts again with
 * everything they said, so nothing is answered half-heard.
 */
import type { EngineEvent } from '../../engine';
import type { Supplier } from '../../shared/types';
import type { Turn } from '../../shared/wire';
import type { Listener } from '../sarvam';
import { Call, type CallContext, type Decision } from './call';
import { Pace } from './pace';
import { understand, wordMove } from './think';
import { playSpeech, VOICES, type AudioOut } from './voice';

/** Quiet time after Bhav has spoken before it asks again. */
export const SILENCE_MS = 12_000;
/** How long to wait for the end of a sentence that has started. */
export const UNFINISHED_MS = 5000;
const MAX_TEXT = 500;
/** Far more than a call needs; it stops a page that floods the call. */
const MAX_CAPTIONS = 150;
const MAX_REOPENS = 3;
const REOPEN_MS = 500;

export class HumanCall extends Call {
  /** The supplier's own pages: usually one, two for a moment after a reload. */
  private readonly supplierOuts = new Set<AudioOut>();
  private readonly pace = new Pace();
  private reopened = 0;
  /** The greeting says that Bhav is an AI, so it is always heard to the end. */
  private greeting = false;
  private listener: Listener | null = null;
  private turn: Turn = 'listening';
  /** What the supplier said that has not been answered yet. */
  private unanswered = '';
  private speakingNow = false;
  /** The supplier has started a sentence that is not finished. */
  private midSentence = false;
  /** The read-back was interrupted, so a yes cannot be a yes to all of it. */
  private readBackCut = false;
  private disposed = false;
  private work = new AbortController();
  private timer: NodeJS.Timeout | undefined;

  constructor(
    context: CallContext,
    supplier: Supplier,
    private readonly onTurn: (turn: Turn) => void,
  ) {
    super(context, supplier);
  }

  get currentTurn() {
    return this.turn;
  }

  /** The supplier's own browser. */
  connect(out: AudioOut): () => void {
    this.supplierOuts.add(out);
    return () => this.supplierOuts.delete(out);
  }

  join(): void {
    if (this.status !== 'waiting' || this.listener) return;
    this.openListener();
    void this.act({ type: 'start' });
  }

  private openListener(): void {
    this.listener = this.context.sarvam.listen({
      language: this.supplier.language,
      onSpeechStart: () => {},
      onPartial: () => this.speechStarted(),
      onFinal: (text) => this.heard(text),
      onError: () => {
        this.listener = null;
        // After that, typing still works.
        if (this.over || this.reopened >= MAX_REOPENS) return;
        this.reopened += 1;
        setTimeout(() => {
          if (!this.over && !this.listener && !this.disposed) this.openListener();
        }, REOPEN_MS);
      },
    });
  }

  audio(pcm: Buffer): void {
    if (this.over || !this.pace.allows(pcm.length)) return;
    this.listener?.send(pcm);
    // The owner hears one side at a time: both at once would queue up behind each other.
    if (!this.speakingNow) for (const out of this.ownerOuts) out.play(pcm);
  }

  heard(text: string): void {
    const clean = text.trim().slice(0, MAX_TEXT);
    if (!clean || this.over || this.status === 'waiting') return;
    if (this.captions.length >= MAX_CAPTIONS) return;
    this.midSentence = false;
    if (!this.greeting) this.interrupt();
    this.unanswered = `${this.unanswered} ${clean}`.trim().slice(-2 * MAX_TEXT);
    this.caption('supplier', { text: clean, english: this.englishOf(clean) });
    if (!this.greeting) void this.answer();
  }

  leave(): void {
    this.finishWith({ type: 'supplier-left' });
  }

  choose(): boolean {
    // Words that are not answered yet may change the offer.
    if (this.status !== 'offer-ready' || this.unanswered || this.midSentence) return false;
    this.interrupt();
    void this.act({ type: 'owner-chose' });
    return true;
  }

  pass(): void {
    this.finishWith({ type: 'owner-passed' });
  }

  timeUp(): void {
    this.finishWith({ type: 'time-up' });
  }

  dispose(): void {
    this.disposed = true;
    this.work.abort();
    clearTimeout(this.timer);
    this.listener?.close();
    this.listener = null;
  }

  private englishOf(text: string): string | null {
    return this.supplier.language === 'en-IN' ? text : null;
  }

  private setTurn(turn: Turn): void {
    if (this.turn === turn) return;
    this.turn = turn;
    this.onTurn(turn);
  }

  private speechStarted(): void {
    if (this.over || this.status === 'waiting') return;
    this.midSentence = true;
    if (this.greeting) return;
    // While thinking, the finished sentence restarts the turn; while speaking, Bhav stops at once.
    if (this.speakingNow) this.interrupt();
    this.waitForTheRest();
  }

  private waitForTheRest(): void {
    this.after(UNFINISHED_MS, () => {
      this.midSentence = false;
      if (this.unanswered) void this.answer();
      else void this.act({ type: 'silence' });
    });
  }

  private interrupt(): void {
    this.work.abort();
    this.speakingNow = false;
    this.greeting = false;
    clearTimeout(this.timer);
    this.setTurn('listening');
  }

  private after(ms: number, action: () => void): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(action, ms);
  }

  private begin(): AbortSignal {
    this.work.abort();
    this.speakingNow = false;
    clearTimeout(this.timer);
    this.work = new AbortController();
    return this.work.signal;
  }

  /** Ends the call: whatever was going on is dropped and Bhav says goodbye. */
  private finishWith(event: EngineEvent): void {
    if (this.over) return;
    this.interrupt();
    this.unanswered = '';
    if (this.status !== 'waiting') return void this.act(event);
    // Nobody ever joined, so there is nobody to say goodbye to.
    const decision = this.decide(event);
    if (decision) this.commit(decision);
  }

  private async answer(): Promise<void> {
    const signal = this.begin();
    this.setTurn('thinking');
    const heard = this.unanswered;
    const understood = await understand(
      this.context.sarvam,
      {
        request: this.publicRequest,
        language: this.supplier.language,
        lastMove: this.state.lastMove,
        heard,
        today: this.context.today(),
      },
      signal,
    );
    if (signal.aborted) return;
    if (this.readBackCut && understood?.answer === 'yes') understood.answer = null;
    const decision = this.decide(
      understood ? { type: 'heard', understood } : { type: 'misheard' },
    );
    if (!decision) {
      this.unanswered = '';
      this.rest();
      return;
    }
    await this.say(decision, heard, signal);
  }

  private async act(event: EngineEvent): Promise<void> {
    const decision = this.decide(event);
    if (!decision) return this.rest();
    // The end of a call and an order are facts at once; the words about them follow.
    await this.say(decision, null, this.begin());
  }

  private async say(decision: Decision, heard: string | null, signal: AbortSignal): Promise<void> {
    const { move } = decision;
    const final = decision.state.status === 'ended' || decision.state.status === 'confirmed';
    if (final) {
      this.unanswered = '';
      this.commit(decision);
      this.listener?.close();
      this.listener = null;
    }
    const { language } = this.supplier;
    const line = await wordMove(
      this.context.sarvam,
      { move, request: this.publicRequest, language, heard },
      signal,
    );
    if (signal.aborted) return;
    // They are talking again. Their finished sentence, or the timer, starts a new turn.
    if (!final && this.midSentence) return;
    if (!final) {
      this.unanswered = '';
      this.commit(decision);
    }

    this.readBackCut = move.type === 'read-back';
    this.speakingNow = true;
    this.greeting = move.type === 'greet';
    this.setTurn('speaking');
    this.caption('bhav', line);
    await playSpeech(
      this.context.sarvam,
      { text: line.text, language, voice: VOICES[language].bhav },
      () => this.outs(),
      signal,
    );
    if (signal.aborted) return;
    this.speakingNow = false;
    this.readBackCut = false;
    const spokenOver = this.greeting;
    this.greeting = false;
    if (spokenOver && this.unanswered && !this.midSentence) return void this.answer();
    this.rest();
    if (spokenOver && this.midSentence) this.waitForTheRest();
  }

  private outs(): AudioOut[] {
    return [...this.supplierOuts, ...this.ownerOuts];
  }

  private rest(): void {
    this.setTurn('listening');
    // A supplier on hold is expected to be quiet.
    if (this.status !== 'talking') return;
    this.after(SILENCE_MS, () => void this.act({ type: 'silence' }));
  }
}
