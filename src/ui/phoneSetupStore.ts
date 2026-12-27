import { PHONE_SETUP_KEY } from '../storageKeys';

/**
 * WHO SEES FIRST-TIME SETUP: a phone that had nothing stored when DSIM first opened on it. `pending` is
 * written then, because the settings are saved on the first render and a reload part way through would
 * otherwise look like a returning player. Anybody else has no key, and no setup.
 */
export function setupPending(fresh: boolean): boolean {
  try {
    if (fresh && localStorage.getItem(PHONE_SETUP_KEY) === null) localStorage.setItem(PHONE_SETUP_KEY, 'pending');
    return localStorage.getItem(PHONE_SETUP_KEY) === 'pending';
  } catch {
    return false; // storage blocked: it would come back on every load
  }
}

/** "Run first-time setup again" (true), and finishing or skipping it (false) */
export function setSetupPending(on: boolean): void {
  try {
    localStorage.setItem(PHONE_SETUP_KEY, on ? 'pending' : 'done');
  } catch {
    // nothing to remember it in
  }
}
