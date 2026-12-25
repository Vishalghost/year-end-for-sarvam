/* A call with a simulated supplier: code plays the supplier, Bhav works exactly as in a real call. */
import { simulate, type SimState, type SimulatedPersona } from '../../dialogue';
import type { EngineEvent } from '../../engine';
import { Call, type CallContext, type Decision } from './call';
import { wordMove } from './think';
import { playSpeech, VOICES } from './voice';

export class SimulatedCall extends Call {
  private sim: SimState | null = null;
  private work = new AbortController();

  constructor(
    context: CallContext,
    private readonly persona: SimulatedPersona,
    /** Makes the supplier's prices and moods repeatable. */
    private readonly seed: number,
    /** A usual price per item, for goods without a demo price. Never based on the owner's limit. */
    private readonly basePricePaise: Record<string, number>,
  ) {
    const { id, name, language, kind } = persona;
    super(context, { id, name, language, kind });
  }

  start(): void {
    void this.run({ type: 'start' });
  }

  choose(): boolean {
    if (this.status !== 'offer-ready') return false;
    this.restart({ type: 'owner-chose' });
    return true;
  }

  pass(): void {
    this.restart({ type: 'owner-passed' });
  }

  timeUp(): void {
    this.restart({ type: 'time-up' });
  }

  dispose(): void {
    this.work.abort();
  }

  private restart(event: EngineEvent): void {
    if (this.over) return;
    this.work.abort();
    this.work = new AbortController();
    void this.run(event);
  }

  private async run(first: EngineEvent): Promise<void> {
    const { signal } = this.work;
    let event = first;
    let heard: string | null = null;
    while (!signal.aborted) {
      const decision = this.decide(event);
      if (!decision) return;
      await this.bhavSays(decision, heard, signal);
      if (signal.aborted) return;
      const { move } = decision;
      const reply = simulate(
        this.persona,
        this.sim,
        move,
        this.publicRequest,
        this.seed,
        this.basePricePaise,
      );
      this.sim = reply.state;
      this.caption('supplier', { text: reply.text, english: reply.english });
      await this.speak(reply.text, 'supplier', signal);
      // On hold until the owner decides, or finished.
      if (this.status !== 'talking') return;
      heard = reply.text;
      event = { type: 'heard', understood: reply.understood };
    }
  }

  private async bhavSays(
    decision: Decision,
    heard: string | null,
    signal: AbortSignal,
  ): Promise<void> {
    const { status } = decision.state;
    const final = status === 'ended' || status === 'confirmed';
    if (final) this.commit(decision);
    const line = await wordMove(
      this.context.sarvam,
      {
        move: decision.move,
        request: this.publicRequest,
        language: this.supplier.language,
        heard,
      },
      signal,
    );
    if (signal.aborted) return;
    if (!final) this.commit(decision);
    this.caption('bhav', line);
    await this.speak(line.text, 'bhav', signal);
  }

  private speak(text: string, who: 'bhav' | 'supplier', signal: AbortSignal): Promise<void> {
    const { language } = this.supplier;
    return playSpeech(
      this.context.sarvam,
      { text, language, voice: VOICES[language][who] },
      () => [...this.ownerOuts],
      signal,
    );
  }
}
