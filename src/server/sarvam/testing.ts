/** Fakes shared by the tests in this folder. Nothing here touches Sarvam. */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, vi } from 'vitest';
import { loadConfig, type SarvamConfig } from './config';
import { createSarvam, type SarvamDeps } from './index';
import type { SocketLike } from './listen';

export const FAKE_KEY = 'sk_fake_key_1234567890';

const dirs: string[] = [];
afterEach(() => {
  vi.useRealTimers();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

export function testConfig(overrides: Partial<SarvamConfig> = {}): SarvamConfig {
  const dir = mkdtempSync(join(tmpdir(), 'bhav-sarvam-'));
  dirs.push(dir);
  return {
    ...loadConfig({ SARVAM_API_KEY: FAKE_KEY }),
    ledgerPath: join(dir, 'ledger.jsonl'),
    ...overrides,
  };
}

export const ledgerLines = (config: SarvamConfig) =>
  readFileSync(config.ledgerPath, 'utf8')
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line) as Record<string, unknown>);

export type Reply = (url: string, init: RequestInit) => Response | Promise<Response>;

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });

export const chatReply = (content = 'ready', finish = 'stop') =>
  json({
    choices: [{ finish_reason: finish, message: { content } }],
    usage: { prompt_tokens: 1000, completion_tokens: 2000 },
  });

/** Never answers; fails when the request is aborted, as fetch does. */
export const hang: Reply = (_url, init) =>
  new Promise<Response>((_resolve, reject) => {
    init.signal!.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
  });

export class FakeSocket implements SocketLike {
  sent: Buffer[] = [];
  ended: 'closed' | 'terminated' | null = null;
  private handlers = new Map<string, (...args: unknown[]) => void>();

  constructor(
    readonly url: string,
    readonly headers: Record<string, string>,
  ) {}

  on(event: string, handler: (...args: never[]) => void) {
    this.handlers.set(event, handler as (...args: unknown[]) => void);
  }

  send(data: string) {
    const message = JSON.parse(data) as { event: string; audio: string };
    if (message.event === 'audio_input') this.sent.push(Buffer.from(message.audio, 'base64'));
  }

  close() {
    this.ended = 'closed';
  }

  terminate() {
    this.ended = 'terminated';
  }

  emit(event: string, ...args: unknown[]) {
    this.handlers.get(event)?.(...args);
  }

  message(body: object) {
    this.emit('message', Buffer.from(JSON.stringify(body)));
  }

  get bytes() {
    return this.sent.reduce((sum, audio) => sum + audio.length, 0);
  }
}

export function harness(
  reply: Reply = () => chatReply(),
  config = testConfig(),
  deps: SarvamDeps = {},
) {
  const calls: { url: string; init: RequestInit }[] = [];
  const sockets: FakeSocket[] = [];
  const sarvam = createSarvam(config, {
    fetch: (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return reply(url, init);
    }) as unknown as typeof fetch,
    createSocket: (url, headers) => {
      const socket = new FakeSocket(url, headers);
      sockets.push(socket);
      return socket;
    },
    ...deps,
  });
  const body = (i = 0) => JSON.parse(calls[i]!.init.body as string) as Record<string, unknown>;
  return { sarvam, config, calls, sockets, body };
}
