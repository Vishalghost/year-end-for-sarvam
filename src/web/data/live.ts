/* The real client: requests for what happens once, WebSockets for what keeps changing. */
import type { SessionView } from '../../shared/types';
import type { SessionEvent, SpokenDraft, SupplierEvent } from '../../shared/wire';
import { ClientError, type AudioSink, type BhavClient, type Connection } from './client';

const RETRY_MS = [300, 1000, 2000, 4000, 8000];
const JOIN_TIMEOUT_MS = 8000;

type ServerMessage =
  | SupplierEvent
  | { type: 'view'; view: SessionView }
  | { type: 'stop' }
  | { type: 'ready' }
  | { type: 'draft'; draft: SpokenDraft }
  | { type: 'failed' };

interface Handlers {
  onMessage(message: ServerMessage): void;
  onAudio?(pcm: Int16Array): void;
  onConnection?(state: Connection): void;
}

interface Link {
  send(message: object | Int16Array): void;
  close(): void;
}

const socketUrl = (path: string) => window.location.origin.replace(/^http/, 'ws') + path;

/** A socket that comes back after a dropped line, until it is closed or the server says "gone". */
function openLink(path: string, handlers: Handlers): Link {
  let socket: WebSocket | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;
  let finished = false;

  const finish = () => {
    finished = true;
    clearTimeout(timer);
    socket?.close();
  };

  const connect = () => {
    const current = new WebSocket(socketUrl(path));
    socket = current;
    current.binaryType = 'arraybuffer';
    current.onopen = () => {
      if (!finished) handlers.onConnection?.('live');
    };
    current.onmessage = (event: MessageEvent<string | ArrayBuffer>) => {
      if (finished) return;
      failures = 0;
      if (typeof event.data !== 'string') return handlers.onAudio?.(new Int16Array(event.data));
      const message = JSON.parse(event.data) as ServerMessage;
      if (message.type === 'gone') finish();
      handlers.onMessage(message);
    };
    current.onclose = () => {
      if (finished) return;
      const delay = RETRY_MS[failures];
      failures += 1;
      if (delay === undefined) {
        finish();
        return handlers.onMessage({ type: 'gone', reason: 'expired' });
      }
      handlers.onConnection?.('reconnecting');
      timer = setTimeout(connect, delay);
    };
  };
  connect();

  return {
    send(message) {
      if (socket?.readyState !== WebSocket.OPEN) return;
      socket.send(
        message instanceof Int16Array ? new Int16Array(message) : JSON.stringify(message),
      );
    },
    close: finish,
  };
}

async function post<T>(path: string, body: object): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ClientError('offline');
  }
  if (response.status === 429) throw new ClientError('busy');
  if (response.status === 410) throw new ClientError('expired');
  if (!response.ok) throw new ClientError('offline');
  return (await response.json()) as T;
}

export function createLiveClient(): BhavClient {
  const sessions = new Map<string, Link>();
  const suppliers = new Map<string, { link: Link; sink: AudioSink | null; started: () => void }>();

  return {
    mode: 'live',

    captureRequest: () =>
      new Promise((resolve, reject) => {
        const socket = new WebSocket(socketUrl('/ws/capture'));
        let finished: { resolve(draft: SpokenDraft): void; reject(error: Error): void } | null =
          null;
        const fail = (error: Error) => {
          reject(error);
          finished?.reject(error);
        };
        socket.onclose = () => fail(new ClientError('offline'));
        socket.onmessage = (event: MessageEvent<string>) => {
          const message = JSON.parse(event.data) as ServerMessage;
          if (message.type === 'gone') fail(new ClientError(message.reason));
          else if (message.type === 'failed') fail(new ClientError('offline'));
          else if (message.type === 'draft') finished?.resolve(message.draft);
          else if (message.type === 'ready') {
            resolve({
              send(pcm) {
                if (socket.readyState === WebSocket.OPEN) socket.send(new Int16Array(pcm));
              },
              finish: () =>
                new Promise((resolveDraft, rejectDraft) => {
                  finished = { resolve: resolveDraft, reject: rejectDraft };
                  if (socket.readyState !== WebSocket.OPEN) fail(new ClientError('offline'));
                  else socket.send(JSON.stringify({ type: 'finish' }));
                }),
              cancel: () => socket.close(),
            });
          }
        };
      }),

    draftFromText: (text) => post('/api/drafts', { text }),
    createInvite: (language) => post('/api/invites', { language }),
    createSession: (input) => post('/api/sessions', input),

    subscribeSession(id, listener) {
      const link = openLink(`/ws/session/${id}`, {
        onMessage: (message) => {
          if (message.type === 'view' || message.type === 'gone') listener(message as SessionEvent);
        },
        onConnection: (state) => listener({ type: 'connection', state }),
      });
      sessions.set(id, link);
      return () => {
        link.close();
        if (sessions.get(id) === link) sessions.delete(id);
      };
    },

    listen(id, supplierId, sink) {
      const link = openLink(`/ws/listen/${id}/${supplierId}`, {
        onMessage: (message) => {
          if (message.type === 'stop') sink.stop();
        },
        onAudio: (pcm) => sink.play(pcm),
      });
      return () => link.close();
    },

    async approve(id, supplierId) {
      await post(`/api/sessions/${id}/approve`, { supplierId });
    },

    leaveSession: (id) => sessions.get(id)?.send({ type: 'leave' }),

    subscribeSupplier(token, listener) {
      const entry = {
        sink: null as AudioSink | null,
        started: () => {},
        link: openLink(`/ws/supplier/${token}`, {
          onMessage: (message) => {
            if (message.type === 'stop') entry.sink?.stop();
            else if (
              message.type === 'view' ||
              message.type === 'turn' ||
              message.type === 'gone'
            ) {
              const event = message as SupplierEvent;
              if (event.type === 'view' && event.view.status !== 'waiting') entry.started();
              listener(event);
            }
          },
          onAudio: (pcm) => entry.sink?.play(pcm),
          onConnection: (state) => listener({ type: 'connection', state }),
        }),
      };
      suppliers.set(token, entry);
      return () => {
        entry.link.close();
        if (suppliers.get(token) === entry) suppliers.delete(token);
      };
    },

    join: (token) =>
      new Promise((resolve, reject) => {
        const entry = suppliers.get(token);
        if (!entry) return reject(new ClientError('offline'));
        const timer = setTimeout(() => reject(new ClientError('offline')), JOIN_TIMEOUT_MS);
        entry.started = () => {
          clearTimeout(timer);
          resolve();
        };
        entry.link.send({ type: 'join' });
      }),

    sendAudio: (token, pcm) => suppliers.get(token)?.link.send(pcm),
    sendText: (token, text) => suppliers.get(token)?.link.send({ type: 'text', text }),
    receiveAudio(token, sink) {
      const entry = suppliers.get(token);
      if (entry) entry.sink = sink;
      return () => {
        if (entry?.sink === sink) entry.sink = null;
      };
    },
    leave: (token) => suppliers.get(token)?.link.send({ type: 'leave' }),
  };
}

/** False on a host that only serves files, where the saved example is all there is. */
export async function serverIsThere(): Promise<boolean> {
  try {
    const response = await fetch('/api/status', { signal: AbortSignal.timeout(4000) });
    return response.ok && response.headers.get('content-type')?.includes('json') === true;
  } catch {
    return false;
  }
}
