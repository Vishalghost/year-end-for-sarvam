/* Hash routes, so that any static host can serve the app without rewrite rules. */
import { useSyncExternalStore } from 'react';

export type Route =
  | { name: 'ask' }
  | { name: 'session'; id: string }
  | { name: 'join'; token: string }
  | { name: 'not-found' };

export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, '') || '/';
  if (path === '/') return { name: 'ask' };
  const [, kind, value] = /^\/(s|join)\/([A-Za-z0-9_-]+)$/.exec(path) ?? [];
  if (kind === 's' && value) return { name: 'session', id: value };
  if (kind === 'join' && value) return { name: 'join', token: value };
  return { name: 'not-found' };
}

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

export function useRoute(): Route {
  return parseRoute(useSyncExternalStore(subscribe, () => window.location.hash));
}

export function navigate(path: string) {
  window.location.hash = path;
}
