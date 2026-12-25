import type { Language } from '../../shared/types';
import type { Sarvam } from '../sarvam';

/** Bhav has one voice per language, and simulated suppliers another, so they are easy to tell apart. */
export const VOICES: Record<Language, { bhav: string; supplier: string }> = {
  'en-IN': { bhav: 'simran_en_customer', supplier: 'dev_en_conversational' },
  'hi-IN': { bhav: 'ritu_hi_customer', supplier: 'rahul_hi_conversational' },
  'ta-IN': { bhav: 'nila_ta_customer', supplier: 'arun_ta_customer' },
  'te-IN': { bhav: 'bindu_te_customer', supplier: 'charan_te_companion' },
};

/** Where audio goes: linear16, 16 kHz, mono. */
export interface AudioOut {
  play(pcm: Buffer): void;
  /** Drop everything that has not been heard yet. */
  stop(): void;
}

const BYTES_PER_MS = 32;

/** Resolves early, without an error, if the signal fires. */
export function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted || ms <= 0) return resolve();
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal.addEventListener('abort', finish, { once: true });
  });
}

/**
 * Speaks and waits until it has been heard: audio arrives faster than it plays. With nobody
 * listening no voice is bought. If the voice fails, the caption is still on screen. In both cases
 * the call goes on after the time it takes to say.
 */
export async function playSpeech(
  sarvam: Sarvam,
  line: { text: string; language: Language; voice: string },
  outs: () => AudioOut[],
  signal: AbortSignal,
): Promise<void> {
  const { text, language, voice } = line;
  let bytes = 0;
  let startedAt = 0;
  if (outs().length > 0) {
    try {
      for await (const chunk of sarvam.speak(text, { language, voice, signal })) {
        if (signal.aborted) break;
        startedAt ||= Date.now();
        bytes += chunk.length;
        for (const out of outs()) out.play(chunk);
      }
    } catch {
      // Cancelled, or no voice: both are handled below.
    }
  }
  const left = bytes > 0 ? startedAt + bytes / BYTES_PER_MS - Date.now() : readingTime(text);
  await pause(left, signal);
  if (signal.aborted) for (const out of outs()) out.stop();
}

/** Roughly how long the text takes to say. */
export const readingTime = (text: string) => Math.min(7000, Math.max(1500, text.length * 60));
