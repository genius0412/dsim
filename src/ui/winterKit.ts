import { useEffect, useSyncExternalStore } from 'react';
import { loadOptionalChunk } from '../optionalChunks';
import { subscribeWinter, winterChoice, winterOn, winterSeason } from '../winter';

/**
 * WINTER DECOR IN THE APP (`Winter.tsx`, docs/area/ui.md). Its chunk is fetched the first time a screen
 * asks while the decor shows, so a player with it off, and everybody from February, downloads and runs
 * nothing. A chunk that fails to load is a screen without decor.
 */
export type WinterKit = typeof import('./Winter');
let kit: WinterKit | null = null;
let asked = false;
const waiting = new Set<() => void>();

const load = (): void => {
  if (asked) return;
  asked = true;
  loadOptionalChunk('Winter', () => import('./Winter')).then(
    (m) => {
      kit = m;
      waiting.forEach((f) => f());
    },
    () => {},
  );
};

const subscribe = (f: () => void): (() => void) => {
  const off = subscribeWinter(f);
  waiting.add(f);
  return () => {
    off();
    waiting.delete(f);
  };
};

/** the decor's components while it shows, or null; follows the setting at once */
export function useWinter(): WinterKit | null {
  const on = useSyncExternalStore(subscribe, winterOn);
  const have = useSyncExternalStore(subscribe, () => kit);
  useEffect(() => {
    if (on) load();
  }, [on]);
  return on ? have : null;
}

/** in season, and this device has not been asked yet */
export const winterUnasked = (): boolean => winterSeason() && winterChoice() === null;
export const useWinterUnasked = (): boolean => useSyncExternalStore(subscribeWinter, winterUnasked);
