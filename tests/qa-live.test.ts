/* QA: the real browser client against the real server, with a fake Sarvam. */
import type { AddressInfo } from 'node:net';
import { afterAll, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import { Hub } from '../src/server/http/hub';
import { createHttpServer } from '../src/server/http/server';
import { fakeSarvam } from '../src/server/session/testing';
import { createLiveClient } from '../src/web/data/live';
import { today, wanted } from './helpers';

const hub = new Hub(
  fakeSarvam(10).sarvam,
  { dailyCredits: 60, liveSessions: 1, sessionsPerHour: 10, draftsPerHour: 30 },
  today,
);
const app = createHttpServer({ hub, today, webRoot: 'dist', trustProxy: false });
afterAll(() => {
  app.close();
  vi.unstubAllGlobals();
});

describe('supplier page', () => {
  it('can join again after a reload in the middle of a call', async () => {
    await new Promise<void>((done) => app.server.listen(0, '127.0.0.1', done));
    const origin = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
    vi.stubGlobal('window', { location: { origin } });
    vi.stubGlobal(
      'WebSocket',
      class extends WebSocket {
        constructor(url: string) {
          super(url, { origin });
        }
      },
    );
    const token = hub.createInvite('v', 'en-IN');
    await hub.createSession('v', {
      request: wanted,
      suppliers: [{ kind: 'human', language: 'en-IN', inviteToken: token }],
    });
    const open = async () => {
      const client = createLiveClient();
      let ready = () => {};
      const seen = new Promise<void>((done) => (ready = done));
      const close = client.subscribeSupplier(token, (event) => {
        if (event.type === 'view') ready();
      });
      await seen;
      return { client, close };
    };
    const first = await open();
    await first.client.join(token);
    first.close();
    const reloaded = await open();
    await expect(reloaded.client.join(token)).resolves.toBeUndefined();
    reloaded.close();
  }, 20_000);
});
