/* QA: attacks that the code withstands. Kept so that they stay that way. */
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { Hub } from '../src/server/http/hub';
import { createHttpServer } from '../src/server/http/server';
import { fakeSarvam } from '../src/server/session/testing';
import { humanSession, today, wanted } from './helpers';

const limits = { dailyCredits: 60, liveSessions: 3, sessionsPerHour: 10, draftsPerHour: 30 };

describe('links and sockets', () => {
  it('an invite cannot be reused, and two suppliers cannot share one in a request', async () => {
    const hub = new Hub(fakeSarvam(0).sarvam, limits, today);
    const token = hub.createInvite('v', 'en-IN');
    const supplier = { kind: 'human' as const, language: 'en-IN' as const, inviteToken: token };
    await expect(
      hub.createSession('v', { request: wanted, suppliers: [supplier, supplier] }),
    ).rejects.toThrow('expired');
    await hub.createSession('v', { request: wanted, suppliers: [supplier] });
    await expect(
      hub.createSession('v', { request: wanted, suppliers: [supplier] }),
    ).rejects.toThrow('expired');
    hub.dispose();
    expect(() => hub.subscribeSupplier(token, () => {})).toThrow('expired');
  });

  it('survives malformed and oversized messages, and refuses other origins', async () => {
    const hub = new Hub(fakeSarvam(0).sarvam, limits, today);
    const app = createHttpServer({ hub, today, webRoot: 'dist', trustProxy: false });
    await new Promise<void>((done) => app.server.listen(0, '127.0.0.1', done));
    const host = `127.0.0.1:${(app.server.address() as AddressInfo).port}`;
    const token = hub.createInvite('v', 'en-IN');
    const open = (origin: string) =>
      new Promise<WebSocket>((resolve, reject) => {
        const socket = new WebSocket(`ws://${host}/ws/supplier/${token}`, { origin });
        socket.on('open', () => resolve(socket));
        socket.on('error', reject);
      });
    await expect(open('http://evil.example')).rejects.toThrow('403');
    const socket = await open(`http://${host}`);
    for (const bad of ['{', 'null', '[]', '{"type":"approve"}', '{"type":"text","text":5}']) {
      socket.send(bad);
    }
    const closed = new Promise((done) => socket.on('close', done));
    socket.send(Buffer.alloc(100_000));
    await closed;
    const status = await fetch(`http://${host}/api/status`);
    expect(status.status).toBe(200);
    expect((await fetch(`http://${host}/..%2f..%2f.env`)).status).toBe(404);
    app.close();
  });
});

describe('what a supplier says', () => {
  it('"yes, but 150" at the read-back is not a yes', async () => {
    const { vi } = await import('vitest');
    vi.useFakeTimers();
    const s = await humanSession();
    await s.toReadBack();
    await s.wait(2500);
    await s.say('no wait one fifty');
    expect(s.call.status).toBe('talking');
    expect(s.session.approve('s1')).toBe(false);
    s.session.dispose();
    vi.useRealTimers();
  });
});
