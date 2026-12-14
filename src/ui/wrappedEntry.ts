import { useEffect, useState } from 'react';
import {
  wrappedEntry,
  wrappedInvite,
  wrappedInvited,
  wrappedOpened,
  wrappedSignInPending,
  wrappedUnseen,
  type WrappedEntry,
  type WrappedKV,
} from '../wrapped';
import { WRAPPED_SAMPLE_KEY, WRAPPED_SIGNIN_KEY, WRAPPED_STATE_KEY } from '../storageKeys';

/**
 * THE BROWSER HALF of how the card page is offered (`src/wrapped.ts` holds the rules). Storage
 * can be blocked or absent, so every read answers "nothing stored" and every write is dropped.
 */
const local: WrappedKV = {
  get: (k) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* blocked */
    }
  },
};

/** the development switch: a local host with the sample year chosen (`src/ui/wrapped/source.ts` reads the same key) */
export function wrappedDev(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  if (host !== 'localhost' && host !== '127.0.0.1') return false;
  const pick = local.get(WRAPPED_SAMPLE_KEY);
  return pick === 'full' || pick === 'short';
}

/** a window of this account's state changed: the dot and the invitation read it again */
const CHANGED = 'dsim:wrapped-state';

export const wrappedStore = {
  unseen: (uid: string | null): boolean => !!uid && wrappedUnseen(local, WRAPPED_STATE_KEY, uid),
  invite: (uid: string | null, now?: number): boolean => !!uid && wrappedInvite(local, WRAPPED_STATE_KEY, uid, now),
  invited(uid: string): void {
    wrappedInvited(local, WRAPPED_STATE_KEY, uid);
    window.dispatchEvent(new Event(CHANGED));
  },
  opened(uid: string): void {
    wrappedOpened(local, WRAPPED_STATE_KEY, uid);
    window.dispatchEvent(new Event(CHANGED));
  },
  /** "Sign in to see your year" was pressed */
  markSignIn(): void {
    try {
      sessionStorage.setItem(WRAPPED_SIGNIN_KEY, String(Date.now()));
    } catch {
      /* blocked */
    }
  },
  /** true once, when a sign-in was asked for in the last few minutes */
  takeSignIn(): boolean {
    try {
      const raw = sessionStorage.getItem(WRAPPED_SIGNIN_KEY);
      if (raw === null) return false;
      sessionStorage.removeItem(WRAPPED_SIGNIN_KEY);
      return wrappedSignInPending(raw);
    } catch {
      return false;
    }
  },
};

/**
 * True once nothing else is asking for the player: no dialog or modal backdrop in the document for
 * two checks in a row (about 1.5 s), so the terms and username gates, a reward claim, an
 * announcement and a start guard all go first. Stays true until `active` drops.
 */
export function useQuiet(active: boolean): boolean {
  const [quiet, setQuiet] = useState(false);
  useEffect(() => {
    if (!active) {
      setQuiet(false);
      return;
    }
    let calm = 0;
    const id = window.setInterval(() => {
      const busy = document.querySelector('.ds-modal-backdrop, [role="dialog"], [aria-modal="true"]') !== null;
      calm = busy ? 0 : calm + 1;
      if (calm >= 2) {
        setQuiet(true);
        window.clearInterval(id);
      }
    }, 750);
    return () => window.clearInterval(id);
  }, [active]);
  return active && quiet;
}

/** where the page is offered to this visitor right now, and whether its dot shows */
export function useWrappedEntry(
  uid: string | null,
  admin: boolean,
): { entry: WrappedEntry; unseen: boolean; invite: boolean } {
  const [, bump] = useState(0);
  useEffect(() => {
    const on = (): void => bump((n) => n + 1);
    window.addEventListener(CHANGED, on);
    return () => window.removeEventListener(CHANGED, on);
  }, []);
  const entry = wrappedEntry({ signedIn: uid !== null, admin, dev: wrappedDev() });
  return {
    entry,
    unseen: entry !== null && entry !== 'signin' && wrappedStore.unseen(uid),
    // inside the window only, for a signed-in account that neither answered nor opened it this year
    invite: entry === 'open' && wrappedStore.invite(uid),
  };
}
