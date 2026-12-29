/**
 * Bhav's connection to Sarvam: live transcription, chat, speech and translation, with per-minute
 * rate limits and a spending cap.
 *
 * Make ONE of these per server process, and run only one server process per ledger file. The rate
 * limits and the running spend total are held in memory.
 */
import type { Language } from '../../shared/types';
import { chat, chatJson, translateToEnglish, type ChatMessage, type ChatOptions } from './chat';
import type { SarvamConfig } from './config';
import type { Core } from './http';
import { Ledger } from './ledger';
import { createRateLimits } from './limits';
import {
  createWebSocket,
  listen,
  type CreateSocket,
  type Listener,
  type ListenOptions,
} from './listen';
import { speak, type SpeakOptions } from './speak';

export { loadConfig, type SarvamConfig } from './config';
export { SarvamError, type ErrorKind } from './errors';
export type { ChatMessage, ChatOptions } from './chat';
export type { CreateSocket, Listener, SocketLike } from './listen';

export interface Sarvam {
  /** `auto` detects the language. */
  listen(options: ListenOptions & { language: Language | 'auto' }): Listener;
  chat(messages: ChatMessage[], options: ChatOptions): Promise<string>;
  chatJson(messages: ChatMessage[], schema: object, options: ChatOptions): Promise<string>;
  /** linear16, 16 kHz, mono, in whole samples. */
  speak(text: string, options: SpeakOptions & { language: Language }): AsyncIterable<Buffer>;
  toEnglish(text: string, from: Language): Promise<string>;
  /** Credits recorded in the ledger, over all time. */
  spent(): number;
  /** Credits left before the total cap. */
  creditsLeft(): number;
  /** Credits recorded since midnight in India. */
  spentToday(): number;
}

export interface SarvamDeps {
  fetch?: typeof fetch;
  createSocket?: CreateSocket;
}

export function createSarvam(config: SarvamConfig, deps: SarvamDeps = {}): Sarvam {
  const apiKey = () => config.apiKey.reveal();
  const ledger = new Ledger(config.ledgerPath, config.creditCap);
  const limits = createRateLimits();
  const core: Core = { fetch: deps.fetch ?? fetch, apiKey, ledger, limits };
  const listenCore = {
    createSocket: deps.createSocket ?? createWebSocket,
    apiKey,
    ledger,
    limits,
    silenceDurationMs: config.silenceDurationMs,
  };
  const timeout = config.chatTimeoutMs;

  return {
    listen: (options) => listen(listenCore, options),
    chat: (messages, options) => chat(core, timeout, messages, options),
    chatJson: (messages, schema, options) => chatJson(core, timeout, messages, schema, options),
    speak: (text, options) => speak(core, text, options),
    toEnglish: (text, from) => translateToEnglish(core, timeout, text, from),
    spent: () => ledger.spent(),
    creditsLeft: () => ledger.left(),
    spentToday: () => ledger.spentToday(),
  };
}
