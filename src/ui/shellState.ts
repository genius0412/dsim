import { useSyncExternalStore } from 'react';

/**
 * WHAT THE APP IS SHOWING, for the things mounted BESIDE `<App/>` in `main.tsx` that need to
 * know: the site gate (a lockdown that starts mid-match waits until the match screen is left),
 * the banner stack (hidden in a match, scoped to the game being played) and the event toasts
 * (held in a match and in a replay). `App` writes it; nothing else does.
 */
export interface ShellState {
  /** the match screen is up (a local or server match, results included) */
  inMatch: boolean;
  /** the replay viewer is up (the event toasts wait for it like a match) */
  replay: boolean;
  /** the game the player is on */
  game: string;
  /** the route, for the turn screens (`device.ts`) */
  screen: string;
  sub: string | null;
  /** the match on screen is over and its results are up */
  results: boolean;
  /** a ranked match is found and this is when its ready-up ends (0: not known yet). The turn screen counts it down */
  found: number | null;
  /** who is on the player's side of that match, for the same screen */
  foundWith: string | null;
}

let state: ShellState = { inMatch: false, replay: false, game: 'decode', screen: '', sub: null, results: false, found: null, foundWith: null };
const subs = new Set<() => void>();

export function setShellState(patch: Partial<ShellState>): void {
  const next = { ...state, ...patch };
  if ((Object.keys(next) as (keyof ShellState)[]).every((k) => next[k] === state[k])) return;
  state = next;
  subs.forEach((f) => f());
}
export const getShellState = (): ShellState => state;
export function useShellState(): ShellState {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    getShellState,
    getShellState,
  );
}

/** `App`'s way Home, for the turn screen's button */
let home = (): void => {};
export const setGoHome = (f: () => void): void => {
  home = f;
};
export const goHome = (): void => home();
