/* Shared by the QA tests. Nothing here reaches Sarvam. */
import { vi } from 'vitest';
import type { HumanCall } from '../src/server/session/humanCall';
import { Session } from '../src/server/session/session';
import { fakeSarvam } from '../src/server/session/testing';
import type { NewRequest, NewSupplier } from '../src/shared/wire';

export const wanted: NewRequest = {
  ownerLanguage: 'en-IN',
  items: [{ name: 'Toor dal', quantity: 50, unit: 'kg', quality: null, maxPricePaise: 13_577 }],
  deliverBy: '2026-12-28',
  creditDaysWanted: 0,
};
export const human: NewSupplier = { kind: 'human', language: 'en-IN', inviteToken: 'invite' };
export const today = () => '2026-12-25';

export async function humanSession(extra: NewSupplier[] = [], fake = fakeSarvam()) {
  const session = await Session.create(
    { request: wanted, suppliers: [human, ...extra] },
    fake.sarvam,
    today,
  );
  const call = session.seat('invite')!.call as HumanCall;
  const out = { play: vi.fn(), stop: vi.fn() };
  call.connect(out);
  const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);
  const say = async (text: string, ms = 3000) => {
    call.heard(text);
    await wait(ms);
  };
  const toReadBack = async () => {
    call.join();
    await wait(2500);
    await say('one forty, free delivery by the 28th, cash');
    await say('yes', 600);
  };
  const toOnHold = async () => {
    await toReadBack();
    await wait(2500);
    await say('yes');
  };
  return { ...fake, session, call, out, wait, say, toReadBack, toOnHold };
}
