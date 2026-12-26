/**
 * WINTER DECOR: snow, string lights and the rest, on by default from 1 December to 31 January and
 * switchable by the player (owner, 2026-12-26: "optional holiday/winter effects and decor all around
 * that can be turned off in settings & onboarding").
 *
 * Per device, like the theme and for the same reason: it is read before the first paint. CSS sees
 * one resolved state, `<html data-winter>`, present only while the decor shows. `index.html` stamps
 * it inline before any module loads and MIRRORS `winterSeason` and the key; the smoke check compares
 * the two. A renderer reads `winterOn()` and re-reads it from `subscribeWinter`.
 *
 * DRAWING ONLY. Nothing under `src/sim` or `src/games/<id>` sim code may read this: a replay plays
 * the same with it on or off.
 */
import { WINTER_KEY } from './storageKeys';

/** December or January, by the player's own clock */
export const winterSeason = (now: Date = new Date()): boolean => now.getMonth() === 11 || now.getMonth() === 0;

/** what the player chose, or null while they have not been asked */
export function loadWinterChoice(): boolean | null {
  try {
    const v = localStorage.getItem(WINTER_KEY);
    return v === 'on' ? true : v === 'off' ? false : null;
  } catch {
    return null;
  }
}

/** a choice made while storage is blocked still holds for the visit */
let session: boolean | null = null;

export const winterChoice = (): boolean | null => session ?? loadWinterChoice();

/** is the decor showing: in season, and not turned off */
export const winterOn = (now?: Date): boolean => winterSeason(now) && winterChoice() !== false;

const listeners = new Set<() => void>();
export function subscribeWinter(f: () => void): () => void {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
}

/** `<html data-winter>`, the only thing the stylesheets read */
export function stampWinter(): void {
  document.documentElement.toggleAttribute('data-winter', winterOn());
}

export function setWinter(on: boolean): void {
  session = on;
  try {
    localStorage.setItem(WINTER_KEY, on ? 'on' : 'off');
  } catch {
    /* it holds for this visit */
  }
  stampWinter();
  listeners.forEach((f) => f());
}
