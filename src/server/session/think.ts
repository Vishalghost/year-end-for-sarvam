/* The two model calls of a turn. Neither can fail a call: each has a safe fallback. */
import { dropEchoes, fallbackText, parseUnderstood, understandPrompt, wordPrompt } from '../../dialogue';
import { checkWording } from '../../engine';
import type { Language, Move, PublicRequest, Understood } from '../../shared/types';
import { SarvamError, type Sarvam } from '../sarvam';

/** Longest wait for the model to word a move before the prewritten sentence is used. */
const WORDING_TIMEOUT_MS = 2500;
/** Three items take about 170. A runaway reply is stopped early, so that trying again is quick. */
const UNDERSTAND_TOKENS = 350;

/**
 * Always the prewritten sentence. The greeting must say that Bhav is an AI, and a read-back or an
 * order must carry every term; the number check does not prove either.
 */
const FIXED: ReadonlySet<Move['type']> = new Set([
  'greet',
  'explain-who',
  'read-back',
  'hold-for-owner',
  'confirm-order',
]);

/**
 * Languages the model does not word. In a real Telugu call it added "and please send the goods",
 * which the number check cannot catch.
 */
const UNREVIEWED: ReadonlySet<Language> = new Set(['te-IN']);

/** null if the model gave no usable answer: Bhav then asks again, which is the honest thing to do. */
export async function understand(
  sarvam: Sarvam,
  input: {
    request: PublicRequest;
    language: Language;
    lastMove: Move | null;
    heard: string;
    today: string;
  },
  signal: AbortSignal,
): Promise<Understood | null> {
  const { messages, schema } = understandPrompt(input);
  try {
    const ask = () => sarvam.chatJson(messages, schema, { maxTokens: UNDERSTAND_TOKENS, signal });
    // Now and then the model fills the reply with blank lines. The same request then works.
    const reply = await ask().catch((error: unknown) => {
      if (error instanceof SarvamError && error.kind === 'truncated') return ask();
      throw error;
    });
    const understood = parseUnderstood(reply, input.request);
    return understood && dropEchoes(understood, input.lastMove, input.heard);
  } catch {
    return null;
  }
}

export interface Line {
  text: string;
  /** null if it has to be translated. */
  english: string | null;
}

export async function wordMove(
  sarvam: Sarvam,
  input: { move: Move; request: PublicRequest; language: Language; heard: string | null },
  signal: AbortSignal,
): Promise<Line> {
  const { move, request, language } = input;
  const fixed = (): Line => ({
    text: fallbackText(move, request, language),
    english: fallbackText(move, request, 'en-IN'),
  });
  if (FIXED.has(move.type) || UNREVIEWED.has(language)) return fixed();
  try {
    const text = await sarvam.chat(wordPrompt(input), {
      maxTokens: 200,
      temperature: 0.4,
      signal: AbortSignal.any([signal, AbortSignal.timeout(WORDING_TIMEOUT_MS)]),
    });
    if (!checkWording(text, move, request, language)) return fixed();
    return { text, english: language === 'en-IN' ? text : null };
  } catch {
    return fixed();
  }
}
