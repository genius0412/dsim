import type { MatchStart } from './lobbyClient';

/**
 * A tiny localStorage record of the multiplayer game this browser is currently in,
 * so the player can REJOIN the same match after navigating away / refreshing, and
 * so we can stop them from starting a SECOND game while one is live.
 *
 * It stores everything a `ServerSession` needs to reconstruct itself (the original
 * `matchStart` payload) plus the room + our clientId, which the server uses to
 * reclaim our held slot within its reconnect grace. It is a HINT: the server is the
 * authority — a rejoin fails cleanly (and we clear this) if the slot is already gone.
 */
export interface ActiveGameRef {
  room: string;
  /** the Fly region hosting the match, for reconnect routing (custom rooms need it) */
  region?: string;
  clientId: string;
  /** the SEAT'S SECRET, which is what the server actually checks on a rejoin/abandon.
   * Optional: a record written by an older build has none, and the server falls back to
   * the pre-token rule for pre-token seats. */
  seatToken?: string;
  /** the matchStart payload (seed/setups/yourRobotId/…) to rebuild the session */
  start: MatchStart;
  ranked: boolean;
  /** what kind of game, for the rejoin card's label (on Play) */
  kind: 'ranked' | 'custom' | 'record';
  savedAt: number;
  /** the tab that has the seat (`TAB_ID`), stamped by `saveActiveGame`. Absent: an older build wrote it */
  tab?: string;
}

import { ACTIVE_GAME_KEY as KEY } from '../storageKeys';
/** how long a saved ref stays valid. Comfortably longer than a match + settle, but
 * short enough that a long-abandoned entry expires on its own (the server grace is
 * far shorter, so a stale rejoin just fails cleanly regardless). */
const TTL_MS = 6 * 60 * 1000;

/** THIS PAGE LOAD. Not in `sessionStorage`: a duplicated tab copies that, and would pass for the tab it came from. */
const TAB_ID = Math.random().toString(36).slice(2);

/** remember the match, as this tab's: every tab that takes the seat saves the record on its way in */
export function saveActiveGame(ref: ActiveGameRef): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...ref, tab: TAB_ID }));
  } catch {
    /* storage unavailable — rejoin just won't be offered */
  }
}

/** the current active-game ref, or null if none / expired / corrupt (expired and
 * corrupt entries are cleared as a side effect). */
export function loadActiveGame(): ActiveGameRef | null {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const r = JSON.parse(raw) as ActiveGameRef;
    if (
      !r ||
      typeof r.room !== 'string' ||
      typeof r.clientId !== 'string' ||
      !r.start ||
      typeof r.savedAt !== 'number'
    ) {
      clearActiveGame();
      return null;
    }
    if (Date.now() - r.savedAt > TTL_MS) {
      clearActiveGame();
      return null;
    }
    return r;
  } catch {
    clearActiveGame();
    return null;
  }
}

/** another tab of this browser has taken this seat since, so a tab still reconnecting must not ask for it */
export function seatInOtherTab(room: string, clientId: string): boolean {
  const r = loadActiveGame();
  return !!r?.tab && r.tab !== TAB_ID && r.room === room && r.clientId === clientId;
}

export function clearActiveGame(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
