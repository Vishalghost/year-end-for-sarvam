/* The owner says an order in any of the four languages; it becomes a draft for the form. */
import { ownerPrompt, parseOwnerRequest } from '../../dialogue';
import type { SpokenDraft } from '../../shared/wire';
import type { Sarvam } from '../sarvam';
import { Pace } from './pace';

const EMPTY: SpokenDraft = { items: [], deliverBy: null, creditDaysWanted: null };
/** Longest wait for the last words after the owner has tapped "done". */
const LAST_WORDS_MS = 3000;
const ONE_SECOND_OF_SILENCE = Buffer.alloc(32_000);

export async function draftFromText(
  sarvam: Sarvam,
  heard: string,
  today: string,
): Promise<SpokenDraft> {
  if (!heard.trim()) return EMPTY;
  const { messages, schema } = ownerPrompt({ heard, today });
  const reply = await sarvam.chatJson(messages, schema, { maxTokens: 900 });
  const draft = parseOwnerRequest(reply, heard, today);
  if (!draft) return EMPTY;
  return {
    items: draft.items.map(({ name, quantity, unit, quality, maxPricePaise }) => ({
      name,
      quantity,
      unit,
      quality,
      maxPricePaise,
    })),
    deliverBy: draft.deliverBy,
    creditDaysWanted: draft.creditDaysWanted,
  };
}

export interface OwnerCapture {
  audio(pcm: Buffer): void;
  finish(): Promise<SpokenDraft>;
  cancel(): void;
}

export function captureOwner(sarvam: Sarvam, today: () => string): OwnerCapture {
  const sentences: string[] = [];
  let partial = '';
  let failed = false;
  let settled = () => {};
  const pace = new Pace();
  const listener = sarvam.listen({
    language: 'auto',
    onSpeechStart: () => {},
    onPartial: (text) => (partial = text),
    onFinal: (text) => {
      sentences.push(text);
      partial = '';
      settled();
    },
    onError: () => {
      failed = true;
      settled();
    },
  });
  return {
    audio: (pcm) => {
      if (pace.allows(pcm.length)) listener.send(pcm);
    },
    cancel: () => listener.close(),
    async finish() {
      // Silence makes the service close the last sentence.
      listener.send(ONE_SECOND_OF_SILENCE);
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, failed ? 0 : LAST_WORDS_MS);
        settled = () => {
          clearTimeout(timer);
          resolve();
        };
      });
      listener.close();
      const heard = [...sentences, partial].join(' ').trim();
      if (failed && !heard) throw new Error('Transcription failed.');
      return draftFromText(sarvam, heard, today());
    },
  };
}
