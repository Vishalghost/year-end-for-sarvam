import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import type { z } from 'zod';
import type { AudioOut } from '../session/voice';
import { Hub, Refused } from './hub';
import {
  approveInput,
  captureMessage,
  draftInput,
  inviteInput,
  ownerMessage,
  sessionInput,
  supplierMessage,
} from './input';

export interface ServerOptions {
  hub: Hub;
  today: () => string;
  /** The built web app. */
  webRoot: string;
  /** Set only behind a proxy that adds the visitor's address itself. */
  trustProxy: boolean;
}

const MAX_BODY = 8 * 1024;
/** Half a second of audio, with room to spare. */
const MAX_MESSAGE = 32 * 1024;
/** A browser this far behind is not listening any more. */
const MAX_BACKLOG = 4 * 1024 * 1024;
const PING_MS = 25_000;
const MAX_CAPTURE_MS = 60_000;

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const securityHeaders = (host: string) => ({
  'Content-Security-Policy': [
    "default-src 'self'",
    // Named too, because older Safari does not count WebSockets as 'self'.
    `connect-src 'self' ws://${host} wss://${host}`,
    "img-src 'self' data:",
    "style-src 'self' 'unsafe-inline'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; '),
  'Permissions-Policy': 'microphone=(self), camera=(), geolocation=()',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
});

const STATUS = { busy: 429, expired: 410, changed: 409 } as const;

class BadRequest extends Error {}

function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (!result.success) throw new BadRequest();
  return result.data;
}

async function readBody(request: IncomingMessage): Promise<unknown> {
  // A form on another site cannot send this type, so it cannot act for a visitor.
  if (!request.headers['content-type']?.startsWith('application/json')) throw new BadRequest();
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY) throw new BadRequest();
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new BadRequest();
  }
}

/** The Host header, if it is one that is safe to repeat in a header of ours. */
const hostOf = (request: IncomingMessage) => {
  const host = request.headers.host ?? '';
  return /^[A-Za-z0-9.:[\]-]{1,255}$/.test(host) ? host : 'localhost';
};

function pathOf(request: IncomingMessage): string {
  try {
    return decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
  } catch {
    throw new BadRequest();
  }
}

export function createHttpServer({ hub, today, webRoot, trustProxy }: ServerOptions) {
  const root = resolve(webRoot);

  const visitorOf = (request: IncomingMessage): string => {
    const forwarded = trustProxy ? request.headers['x-forwarded-for'] : undefined;
    // The proxy adds the address it saw at the end; anything before it can be made up.
    const last = String(forwarded ?? '')
      .split(',')
      .at(-1)!
      .trim();
    return last || request.socket.remoteAddress || 'unknown';
  };

  async function api(request: IncomingMessage, path: string): Promise<unknown> {
    if (request.method === 'GET' && path === '/api/status') return { available: hub.available };
    if (request.method !== 'POST') throw new Refused('expired');
    const visitor = visitorOf(request);
    const body = await readBody(request);
    if (path === '/api/invites') {
      return { token: hub.createInvite(visitor, parse(inviteInput, body).language) };
    }
    if (path === '/api/drafts') return hub.draft(visitor, parse(draftInput, body).text);
    if (path === '/api/sessions') {
      return { sessionId: await hub.createSession(visitor, parse(sessionInput(today()), body)) };
    }
    const approval = /^\/api\/sessions\/([A-Za-z0-9_-]+)\/approve$/.exec(path);
    if (approval) {
      hub.approve(approval[1]!, parse(approveInput, body).supplierId);
      return {};
    }
    throw new Refused('expired');
  }

  async function serveFile(request: IncomingMessage, response: ServerResponse, path: string) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return void response.writeHead(405).end();
    }
    const file = join(root, path === '/' ? 'index.html' : path);
    const known = TYPES[extname(file)];
    const inside = file.startsWith(root + sep);
    const info = inside && known ? await stat(file).catch(() => null) : null;
    if (!info?.isFile()) return void response.writeHead(404).end('Not found');
    response.writeHead(200, {
      'Content-Type': known,
      'Content-Length': info.size,
      // Built files have a hash in their name.
      'Cache-Control': path.startsWith('/assets/')
        ? 'public, max-age=31536000, immutable'
        : 'no-cache',
    });
    if (request.method === 'HEAD') return void response.end();
    createReadStream(file)
      .on('error', () => response.destroy())
      .pipe(response);
  }

  const server = createServer((request, response) => {
    void (async () => {
      for (const [name, value] of Object.entries(securityHeaders(hostOf(request)))) {
        response.setHeader(name, value);
      }
      const json = (status: number, body: unknown) =>
        response
          .writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
          .end(JSON.stringify(body));
      try {
        const path = pathOf(request);
        if (!path.startsWith('/api/')) return await serveFile(request, response, path);
        json(200, await api(request, path));
      } catch (error) {
        if (response.headersSent) return void response.destroy();
        if (error instanceof Refused) return json(STATUS[error.reason], { error: error.reason });
        if (error instanceof BadRequest) return json(400, { error: 'invalid' });
        // The kind only: a message could carry what somebody said.
        console.warn(`Request failed: ${error instanceof Error ? error.name : 'unknown error'}`);
        json(502, { error: 'failed' });
      }
    })();
  });
  server.requestTimeout = 30_000;

  const sockets = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE });
  const alive = new WeakSet<WebSocket>();
  const pings = setInterval(() => {
    for (const socket of sockets.clients) {
      if (!alive.has(socket)) socket.terminate();
      alive.delete(socket);
      if (socket.readyState === socket.OPEN) socket.ping();
    }
  }, PING_MS);

  const send = (socket: WebSocket, message: object) => {
    if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
  };
  const audioTo = (socket: WebSocket): AudioOut => ({
    play(pcm) {
      if (socket.readyState !== socket.OPEN) return;
      if (socket.bufferedAmount < MAX_BACKLOG) socket.send(pcm, { binary: true });
    },
    stop: () => send(socket, { type: 'stop' }),
  });
  /** Binary messages are audio; the rest is JSON that must fit the schema, or is ignored. */
  function receive<S extends z.ZodType>(
    socket: WebSocket,
    schema: S,
    onMessage: (message: z.output<S>) => void,
    onAudio?: (pcm: Buffer) => void,
  ) {
    socket.on('message', (data: Buffer, isBinary) => {
      if (isBinary) return onAudio?.(data);
      let message: unknown;
      try {
        message = JSON.parse(data.toString('utf8'));
      } catch {
        return;
      }
      const result = schema.safeParse(message);
      if (result.success) onMessage(result.data);
    });
  }

  function openOwner(socket: WebSocket, id: string) {
    const session = hub.session(id);
    const left = hub.ownerConnected(id);
    const unsubscribe = session.subscribe((view) => send(socket, { type: 'view', view }));
    socket.on('close', () => {
      unsubscribe();
      left();
    });
    receive(socket, ownerMessage, () => session.passAll());
  }

  function openListen(socket: WebSocket, id: string, supplierId: string) {
    const call = hub.session(id).call(supplierId);
    if (!call) throw new Refused('expired');
    socket.on('close', call.listen(audioTo(socket)));
  }

  function openSupplier(socket: WebSocket, token: string) {
    const unsubscribe = hub.subscribeSupplier(token, (event) => send(socket, event));
    let disconnect: (() => void) | null = null;
    // Sound goes to the page that joined, and to a page that comes back after a dropped line.
    const connect = () => {
      disconnect ??= hub.humanCall(token)?.connect(audioTo(socket)) ?? null;
    };
    const { status } = hub.humanCall(token) ?? {};
    if (status === 'talking' || status === 'offer-ready') connect();
    socket.on('close', () => {
      unsubscribe();
      disconnect?.();
    });
    receive(
      socket,
      supplierMessage,
      (message) => {
        const call = hub.humanCall(token);
        if (!call) return;
        if (message.type === 'join') {
          connect();
          call.join();
          // A page that comes back to a running call has nothing else to tell it that it is in.
          send(socket, { type: 'view', view: call.supplierView() });
        } else if (message.type === 'text') call.heard(message.text);
        else call.leave();
      },
      (pcm) => {
        if (disconnect) hub.humanCall(token)?.audio(pcm);
      },
    );
  }

  function openCapture(socket: WebSocket, visitor: string) {
    const capture = hub.capture(visitor);
    let finishing = false;
    const timer = setTimeout(() => socket.close(), MAX_CAPTURE_MS);
    socket.on('close', () => {
      clearTimeout(timer);
      if (!finishing) capture.cancel();
    });
    send(socket, { type: 'ready' });
    receive(
      socket,
      captureMessage,
      () => {
        if (finishing) return;
        finishing = true;
        capture
          .finish()
          .then(
            (draft) => send(socket, { type: 'draft', draft }),
            () => send(socket, { type: 'failed' }),
          )
          .finally(() => socket.close());
      },
      (pcm) => {
        if (!finishing) capture.audio(pcm);
      },
    );
  }

  server.on('upgrade', (request: IncomingMessage, stream: Duplex, head: Buffer) => {
    const refuse = (status: string) =>
      stream.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
    stream.on('error', () => stream.destroy());
    // Browsers let any site open a WebSocket, so the page's own origin is checked here.
    let origin: string;
    try {
      origin = new URL(request.headers.origin ?? '').host;
    } catch {
      return void refuse('403 Forbidden');
    }
    if (origin !== request.headers.host) return void refuse('403 Forbidden');

    const [, kind, id = '', supplierId = ''] =
      /^\/ws\/(session|listen|supplier|capture)(?:\/([A-Za-z0-9_-]+))?(?:\/([a-z0-9]+))?$/.exec(
        request.url ?? '',
      ) ?? [];
    if (!kind) return void refuse('404 Not Found');
    sockets.handleUpgrade(request, stream, head, (socket) => {
      alive.add(socket);
      socket.on('pong', () => alive.add(socket));
      socket.on('error', () => socket.terminate());
      try {
        if (kind === 'session') openOwner(socket, id);
        else if (kind === 'listen') openListen(socket, id, supplierId);
        else if (kind === 'supplier') openSupplier(socket, id);
        else openCapture(socket, visitorOf(request));
      } catch (error) {
        const reason = error instanceof Refused && error.reason === 'busy' ? 'busy' : 'expired';
        send(socket, { type: 'gone', reason });
        socket.close();
      }
    });
  });

  server.on('close', () => {
    clearInterval(pings);
    hub.dispose();
  });
  return {
    server,
    close() {
      for (const socket of sockets.clients) socket.terminate();
      server.close();
      server.closeAllConnections();
    },
  };
}
