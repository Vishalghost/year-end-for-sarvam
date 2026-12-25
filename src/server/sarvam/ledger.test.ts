import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { Ledger, price } from './ledger';
import { createRateLimits } from './limits';
import { ledgerLines, testConfig } from './testing';

const charge = (credits: number) => ({ service: 'chat' as const, units: 1, credits });

describe('prices', () => {
  it('matches the published rates', () => {
    expect(price.speech(1000)).toBe(2);
    expect(price.translation(500)).toBe(1);
    expect(price.transcription(60)).toBeCloseTo(0.49);
    expect(price.chat(1e6, 1e6)).toBe(35);
  });
});

describe('ledger', () => {
  it('reserves, settles once and survives a restart', () => {
    const config = testConfig();
    const ledger = new Ledger(config.ledgerPath, 10);
    const a = ledger.reserve(charge(3));
    const b = ledger.reserve(charge(2));
    ledger.reserve(charge(1)); // never settled, as after a crash
    a('ok', { units: 1, credits: 1 });
    a('not-billed');
    b('not-billed');
    expect(ledger.spent()).toBe(2);
    expect(ledgerLines(config)).toHaveLength(5);
    expect(new Ledger(config.ledgerPath, 10).spent()).toBe(2);
  });

  it('refuses to pass the cap and writes nothing', () => {
    const config = testConfig();
    const ledger = new Ledger(config.ledgerPath, 1);
    ledger.reserve(charge(1));
    expect(() => ledger.reserve(charge(0.01))).toThrow(
      expect.objectContaining({ kind: 'credit-cap' }),
    );
    expect(ledgerLines(config)).toHaveLength(1);
  });

  it('reads the file once', () => {
    const config = testConfig();
    const ledger = new Ledger(config.ledgerPath, 10);
    writeFileSync(config.ledgerPath, '{"type":"reserve","id":"x","credits":9}\n');
    expect(ledger.spent()).toBe(0);
  });

  it('copes with a line cut off by a crash', () => {
    const config = testConfig();
    new Ledger(config.ledgerPath, 10).reserve(charge(2));
    appendFileSync(config.ledgerPath, '{"type":"sett');
    new Ledger(config.ledgerPath, 10).reserve(charge(3));
    expect(new Ledger(config.ledgerPath, 10).spent()).toBe(5);
    expect(readFileSync(config.ledgerPath, 'utf8')).toContain('{"type":"sett\n');
  });

  it('counts today by the Indian calendar', () => {
    vi.useFakeTimers();
    const config = testConfig();
    // 23:59 on 1 March in India.
    vi.setSystemTime(new Date('2026-03-01T18:29:00Z'));
    const ledger = new Ledger(config.ledgerPath, 10);
    const late = ledger.reserve(charge(3));
    expect(ledger.spentToday()).toBe(3);
    // 00:01 on 2 March in India, still 1 March in UTC.
    vi.setSystemTime(new Date('2026-03-01T18:31:00Z'));
    expect(ledger.spentToday()).toBe(0);
    ledger.reserve(charge(2));
    late('ok', { units: 1, credits: 1 });
    expect(ledger.spentToday()).toBe(2);
    expect(ledger.spent()).toBe(3);
    expect(new Ledger(config.ledgerPath, 10).spentToday()).toBe(2);
  });

  it('does not treat an unreadable ledger as empty', () => {
    const config = testConfig();
    expect(() => new Ledger(`${config.ledgerPath}/..`, 10)).toThrow();
  });
});

describe('rate limits', () => {
  it('allows a burst, then waits at most two seconds', () => {
    vi.useFakeTimers();
    const limits = createRateLimits();
    for (let i = 0; i < 60; i += 1) expect(limits.book('chat')).toBe(0);
    expect(() => limits.book('chat')).toThrow(expect.objectContaining({ kind: 'rate-limited' }));
    vi.advanceTimersByTime(58_500);
    expect(limits.book('chat')).toBe(1500);
    vi.advanceTimersByTime(1500);
    expect(limits.book('chat')).toBe(0);
  });

  it('keeps services apart and never queues translation', () => {
    vi.useFakeTimers();
    const limits = createRateLimits();
    for (let i = 0; i < 60; i += 1) limits.book('translate');
    vi.advanceTimersByTime(59_900);
    expect(() => limits.book('translate')).toThrow();
    expect(limits.book('chat')).toBe(0);
    for (let i = 0; i < 150; i += 1) expect(limits.book('speak')).toBe(0);
    expect(() => limits.book('speak')).toThrow();
    expect(limits.book('transcribe')).toBe(0);
  });
});
