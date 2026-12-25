/* The two model calls of a turn. Neither can fail a call: each has a safe fallback. */
import { fallbackText, parseUnderstood, understandPrompt, wordPrompt } from '../../dialogue';
import { checkWording } from '../../engine';
import type { Language, Move, PublicRequest, Understood } from '../../shared/types';
import type { Sarvam } from '../sarvam';

/** Longest wait for the model to word a move before the prewritten sentence is used. */
const WORDING_TIMEOUT_MS = 2500;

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

const NOTHING: Understood = {
  items: [],
  deliveryChargePaise: null,
  deliveryDate: null,
  creditDays: null,
  answer: null,
  asks: null,
  wantsToEnd: false,
};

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
): Promise<Understood> {
  const { messages, schema } = understandPrompt(input);
  try {
    const reply = await sarvam.chatJson(messages, schema, { maxTokens: 600, signal });
    return parseUnderstood(reply, input.request) ?? NOTHING;
  } catch {
    // Nothing understood makes Bhav ask again, which is the honest thing to do.
    return NOTHING;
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
  if (FIXED.has(move.type)) return fixed();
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
