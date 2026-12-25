'use client';

import { useSyncExternalStore } from 'react';

export type Route = { view: 'scan' } | { view: 'items' } | { view: 'item'; id: string };

const subscribe = (cb: () => void) => {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
};

export function parseRoute(hash: string): Route {
  const item = /^#\/item\/(.+)$/.exec(hash);
  if (item) return { view: 'item', id: decodeURIComponent(item[1]) };
  return hash === '#/items' ? { view: 'items' } : { view: 'scan' };
}

/** Routes live in the hash so the phone's back gesture works between screens. */
export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash, () => '');
  return parseRoute(hash);
}

export const itemHref = (id: string) => `#/item/${encodeURIComponent(id)}`;
