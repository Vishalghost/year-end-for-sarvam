/* QA: spending limits. Uses the real Sarvam module with a fake socket and fetch. */
import { describe, expect, it } from 'vitest';
import { Hub } from '../src/server/http/hub';
import { harness, testConfig } from '../src/server/sarvam/testing';
import { today } from './helpers';

const limits = { dailyCredits: 20, liveSessions: 1, sessionsPerHour: 10, draftsPerHour: 30 };

describe('spending limits', () => {
  it('audio sent faster than real time cannot pass the daily limit', async () => {
    const { sarvam, sockets } = harness();
    const hub = new Hub(sarvam, limits, today);
    const capture = hub.capture('visitor');
    await Promise.resolve();
    sockets[0]!.emit('open');
    // 6000 messages of one second each, sent at once. A real microphone needs 100 minutes.
    const second = Buffer.alloc(32_000);
    for (let i = 0; i < 6000; i += 1) capture.audio(second);
    const spent = sarvam.spentToday();
    capture.cancel();
    hub.dispose();
    expect(spent).toBeLessThanOrEqual(limits.dailyCredits);
  }, 60_000);

  it('when the total credit cap is used up, visitors are told (and offered the example)', () => {
    const { sarvam } = harness(undefined, testConfig({ creditCap: 5 }));
    // A session needs 15 credits; only 5 can ever be spent.
    const small = new Hub(sarvam, { ...limits, dailyCredits: 60 }, today);
    expect(small.available).toBe(false);
    small.dispose();
  });
});
