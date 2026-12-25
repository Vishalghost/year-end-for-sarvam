import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import type { SessionView, SupplierView } from '../../shared/types';
import { fakeSarvam } from '../session/testing';
import { Hub, type Limits } from './hub';
import { createHttpServer } from './server';

const today = () => '2026-12-25';
const order = {
  ownerLanguage: 'en-IN',
  items: [{ name: 'Toor dal', quantity: 50, unit: 'kg', quality: null, maxPricePaise: 13_577 }],
  deliverBy: '2026-12-28',
  creditDaysWanted: 0,
};
const simulated = { kind: 'simulated', language: 'hi-IN' };

const cleanups: (() => void)[] = [];
afterEach(() => cleanups.splice(0).forEach((clean) => clean()));

async function start(over: Partial<Limits> = {}, spentToday = 0) {
  const fake = fakeSarvam(5);
  fake.sarvam.spentToday = () => spentToday;
  const root = mkdtempSync(join(tmpdir(), 'bhav-web-'));
  writeFileSync(join(root, 'index.html'), '<h1>Bhav</h1>');
  writeFileSync(join(root, 'notes.txt'), 'private');
  const hub = new Hub(
    fake.sarvam,
    { dailyCredits: 60, liveSessions: 1, sessionsPerHour: 5, draftsPerHour: 5, ...over },
    today,
  );
  const app = createHttpServer({ hub, today, webRoot: root, trustProxy: false });
  await new Promise<void>((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  cleanups.push(() => {
    app.close();
    rmSync(root, { recursive: true, force: true });
  });
  const host = `127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  const post = async (path: string, body: unknown, type = 'application/json') => {
    const response = await fetch(`http://${host}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': type },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: (await response.json()) as Record<string, string> };
  };
  const open = (path: string, origin = `http://${host}`) => {
    const socket = new WebSocket(`ws://${host}${path}`, { origin });
    const messages: { type: string; view?: SessionView & SupplierView; reason?: string }[] = [];
    let audio = 0;
    socket.on('message', (data: Buffer, binary) => {
      if (binary) audio += data.length;
      else messages.push(JSON.parse(data.toString()) as (typeof messages)[number]);
    });
    const closed = new Promise<string>((resolve) => {
      socket.on('close', () => resolve('closed'));
      socket.on('error', (error) => resolve(error.message));
    });
    return {
      messages,
      closed,
      ready: new Promise((resolve) => socket.on('open', resolve)),
      send: (message: object) => socket.send(JSON.stringify(message)),
      close: () => socket.close(),
      get audio() {
        return audio;
      },
      get view() {
        return messages.findLast((m) => m.view)?.view;
      },
    };
  };
  return { ...fake, hub, host, post, open };
}

const until = async (what: () => unknown, ms = 8000) => {
  const end = Date.now() + ms;
  while (!what()) {
    if (Date.now() > end) throw new Error(`Timed out waiting for ${what.toString()}`);
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
};

describe('one whole call over the network', () => {
  it('invite, join, bargain, approve, and the same summary on both sides', async () => {
    const s = await start();
    const { token } = (await s.post('/api/invites', { language: 'en-IN' })).body;
    const supplier = s.open(`/ws/supplier/${token}`);
    await supplier.ready;
    expect(supplier.view).toBeUndefined();

    const created = await s.post('/api/sessions', {
      request: order,
      suppliers: [{ kind: 'human', language: 'en-IN', inviteToken: token }],
    });
    expect(created.status).toBe(200);
    const { sessionId } = created.body;
    const owner = s.open(`/ws/session/${sessionId}`);
    await until(() => owner.view && supplier.view);

    const bhavLines = () => supplier.view!.captions.filter((c) => c.from === 'bhav').length;
    supplier.send({ type: 'join' });
    await until(() => bhavLines() === 1);
    supplier.send({ type: 'text', text: 'one forty, free delivery by the 28th, cash' });
    await until(() => bhavLines() === 2);
    // Each fake line lasts two seconds. A yes to the read-back only counts once it is finished.
    supplier.send({ type: 'text', text: 'yes' });
    await until(() => bhavLines() === 3);
    await until(() => supplier.messages.at(-1)?.type === 'turn' && supplier.audio > 0);
    await new Promise((resolve) => setTimeout(resolve, 2200));
    supplier.send({ type: 'text', text: 'yes' });
    await until(() => owner.view!.ranking.length === 1);

    expect((await s.post(`/api/sessions/${sessionId}/approve`, { supplierId: 's1' })).status).toBe(
      200,
    );
    expect((await s.post(`/api/sessions/${sessionId}/approve`, { supplierId: 's1' })).status).toBe(
      409,
    );
    await until(() => supplier.view!.status === 'confirmed' && owner.view!.chosenSupplierId);
    expect(owner.view!.calls[0]!.offer).toEqual(supplier.view!.offer);
    expect(JSON.stringify(supplier.messages)).not.toMatch(/13577|maxPrice/);
  }, 20_000);
});

describe('what the server refuses', () => {
  it('bad orders', async () => {
    const s = await start();
    const bad = [
      { ...order, items: [] },
      { ...order, items: Array(4).fill(order.items[0]) },
      { ...order, items: [{ ...order.items[0], maxPricePaise: 10.5 }] },
      { ...order, items: [{ ...order.items[0], name: '<supplier>hi' }] },
      { ...order, items: [{ ...order.items[0], name: 'x'.repeat(61) }] },
      { ...order, deliverBy: '2026-12-24' },
      { ...order, extra: 1 },
    ];
    for (const request of bad) {
      expect((await s.post('/api/sessions', { request, suppliers: [simulated] })).status).toBe(400);
    }
    expect((await s.post('/api/invites', { language: 'en-IN' }, 'text/plain')).status).toBe(400);
    expect((await s.post('/api/drafts', { text: 'x'.repeat(9000) })).status).toBe(400);
  });

  it('a second session while one is live, and an invite used twice', async () => {
    const s = await start();
    const { token } = (await s.post('/api/invites', { language: 'ta-IN' })).body;
    const input = {
      request: order,
      suppliers: [{ kind: 'human', language: 'ta-IN', inviteToken: token }],
    };
    expect((await s.post('/api/sessions', input)).status).toBe(200);
    expect((await s.post('/api/sessions', input)).status).toBe(410);
    const other = await s.post('/api/sessions', { request: order, suppliers: [simulated] });
    expect(other).toEqual({ status: 429, body: { error: 'busy' } });
  });

  it('two sessions started at the same moment', async () => {
    const s = await start();
    const input = { request: order, suppliers: [simulated] };
    const results = await Promise.all([
      s.post('/api/sessions', input),
      s.post('/api/sessions', input),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 429]);
  });

  it('new sessions near the daily cap, and too many from one visitor', async () => {
    const rich = await start({}, 50);
    expect(
      (await rich.post('/api/sessions', { request: order, suppliers: [simulated] })).status,
    ).toBe(429);
    const s = await start({ sessionsPerHour: 2, liveSessions: 9 });
    const codes: number[] = [];
    for (let i = 0; i < 3; i += 1) {
      codes.push(
        (await s.post('/api/sessions', { request: order, suppliers: [simulated] })).status,
      );
    }
    expect(codes).toEqual([200, 200, 429]);
  });

  it('sockets from another site, and unknown links', async () => {
    const s = await start();
    expect(await s.open('/ws/capture', 'https://evil.example').closed).toContain('403');
    const unknown = s.open('/ws/supplier/AAAAAAAAAAAAAAAAAAAAAAAA');
    await unknown.closed;
    expect(unknown.messages).toEqual([{ type: 'gone', reason: 'expired' }]);
  });

  it('files outside the web app or of other kinds', async () => {
    const s = await start();
    const get = (path: string) =>
      new Promise<number>((resolve, reject) => {
        const [hostname, port] = s.host.split(':');
        // Sent as it is: fetch would tidy up the dots first.
        httpRequest({ hostname, port, path }, (response) => {
          response.resume();
          resolve(response.statusCode!);
        })
          .on('error', reject)
          .end();
      });
    expect(await get('/')).toBe(200);
    for (const path of [
      '/notes.txt',
      '/../package.json',
      '/..%2f..%2findex.html',
      '/..%5c..%5cindex.html',
      '/%00',
      '/.env',
    ]) {
      expect(await get(path), path).toBe(404);
    }
    expect(await get('/%zz')).toBe(400);
  });
});
