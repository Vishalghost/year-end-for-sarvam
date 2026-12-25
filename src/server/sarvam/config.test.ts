import { inspect } from 'node:util';
import { describe, expect, it, vi } from 'vitest';
import { loadConfig } from './config';
import { FAKE_KEY, harness, json, testConfig } from './testing';

const hello = [{ role: 'user' as const, content: 'PRIVATE-WORDS sixty rupees' }];

describe('config', () => {
  it('has defaults and reads overrides', () => {
    const config = loadConfig({ SARVAM_API_KEY: ` ${FAKE_KEY} `, CREDIT_CAP: ' ' });
    expect(config).toMatchObject({
      creditCap: 300,
      ledgerPath: 'private/ledger.jsonl',
      chatTimeoutMs: 8000,
      silenceDurationMs: 600,
    });
    expect(config.apiKey.reveal()).toBe(FAKE_KEY);
    expect(
      loadConfig({ SARVAM_API_KEY: FAKE_KEY, CREDIT_CAP: '5', SILENCE_DURATION_MS: '800' }),
    ).toMatchObject({ creditCap: 5, silenceDurationMs: 800 });
  });

  it.each([
    [{}],
    [{ SARVAM_API_KEY: '  ' }],
    [{ SARVAM_API_KEY: 'sk secret value' }],
    [{ SARVAM_API_KEY: FAKE_KEY, CREDIT_CAP: 'lots' }],
  ])('rejects %j without echoing values', (env) => {
    let error: unknown;
    try {
      loadConfig(env);
    } catch (caught) {
      error = caught;
    }
    expect(error).toMatchObject({ kind: 'config' });
    expect(inspect(error)).not.toMatch(/secret|lots|sk_fake/);
  });

  it('never shows the key in the config or the client', () => {
    const { sarvam, config } = harness();
    for (const value of [config, sarvam]) {
      expect(JSON.stringify(value)).not.toContain(FAKE_KEY);
      expect(inspect(value, { depth: 10, showHidden: true })).not.toContain(FAKE_KEY);
    }
  });

  it('never puts the key or what was said into an error', async () => {
    const echo = `bad ${FAKE_KEY}: PRIVATE-WORDS`;
    const replies = [
      () => json({ error: { message: echo } }, 400),
      () => new Response(echo, { status: 200 }),
      () => json({ choices: echo }),
      (): Response => {
        throw new TypeError(echo, { cause: new Error(echo) });
      },
    ];
    for (const reply of replies) {
      const h = harness(reply, testConfig());
      const error = await h.sarvam
        .chat(hello, { maxTokens: 10 })
        .catch((caught: unknown) => caught);
      expect(error).toMatchObject({ name: 'SarvamError' });
      const shown = inspect(error, { depth: 10 }) + JSON.stringify(error);
      expect(shown).not.toMatch(/sk_fake|PRIVATE-WORDS/);
    }
  });

  it('writes neither the key nor what was said to the ledger or console', async () => {
    const warn = vi.spyOn(console, 'warn');
    const h = harness();
    await h.sarvam.chat(hello, { maxTokens: 10 });
    const { readFileSync } = await import('node:fs');
    expect(readFileSync(h.config.ledgerPath, 'utf8')).not.toMatch(/sk_fake|PRIVATE-WORDS/);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
