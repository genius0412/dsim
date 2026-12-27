import { useState, useSyncExternalStore } from 'react';
import type { GameId } from '../types';
import { inDiscordActivity } from '../net/discordActivity';
import { isUnrankedSpec } from '../net/unranked';
import { LAST_MODE_KEY } from '../storageKeys';
import type { PlayProps } from './ModeSelect';
import { peekQueue, subscribeQueue } from './queueKeeper';
import { useLanEnabled } from './useLanEnabled';

export type ModeId = 'practice' | 'free' | 'record' | 'ranked' | 'duo' | 'room' | 'rooms' | 'competitions' | 'lan';

export interface ModeEntry {
  id: ModeId;
  label: string;
  /** what it is, on a phone */
  line: string;
  go: () => void;
  /** why it cannot start now; absent when it can */
  off?: string;
}

export const SIGN_IN_FIRST = 'Sign in to play ranked';
const SOLO: readonly ModeId[] = ['practice', 'free', 'record'];
export const isSolo = (id: ModeId): boolean => SOLO.includes(id);

/**
 * EVERY WAY TO PLAY, and when each cannot: one list for the desktop's Play page and a phone's lobby and Modes.
 * An import cannot play ranked or run a record (`docs/area/robot-import.md`). LAN never needs our servers.
 */
export function useModeEntries(p: PlayProps): ModeEntry[] {
  const lan = useLanEnabled() && !inDiscordActivity();
  const offline = p.multiplayer ? undefined : 'Online play is unavailable';
  const own = offline ?? (isUnrankedSpec(p.settings.spec) ? 'Not with an imported robot' : undefined);
  const compete = p.compete ?? true;
  const all: (ModeEntry | false | undefined)[] = [
    { id: 'practice', label: 'Solo practice', line: 'A full match on your own', go: p.onSoloMatch },
    { id: 'free', label: 'Free drive', line: 'No clock, just drive', go: p.onFreeDrive },
    compete && { id: 'record', label: 'Solo record', line: 'Counts for the boards', go: p.onRecordRun, off: own },
    // ORDER (owner, 2026-10-24): Ranked, Duo record, New room, Browse rooms, Competitions, LAN
    compete && { id: 'ranked', label: 'Ranked', line: '1v1 or 2v2, by rating', go: p.onRanked, off: own ?? (p.signedIn ? undefined : SIGN_IN_FIRST) },
    compete && { id: 'duo', label: 'Duo record', line: 'Two drivers, one score', go: p.onDuoRecord, off: own },
    { id: 'room', label: 'New room', line: 'Invite your friends', go: p.onCustomRoom, off: offline },
    { id: 'rooms', label: 'Browse rooms', line: 'Join an open match', go: p.onBrowse, off: offline },
    compete && p.onCompetitions && { id: 'competitions', label: 'Competitions', line: 'Events and brackets', go: p.onCompetitions, off: offline },
    lan && { id: 'lan', label: 'LAN', line: 'Play on your own network', go: p.onLan },
  ];
  return all.filter((e): e is ModeEntry => !!e);
}

let last: Partial<Record<GameId, ModeId>> = {};
try {
  const v: unknown = JSON.parse(localStorage.getItem(LAST_MODE_KEY) ?? '{}');
  if (v && typeof v === 'object') last = v;
} catch {
  /* unreadable, or no storage here */
}

/**
 * THE MODE A PHONE'S PLAY STARTS: the one picked last in this game, Solo practice until there is one. While a
 * ranked search runs it is never Ranked again, so Play has something to do during the wait (owner, 2026-12-26).
 */
export function useLastMode(game: GameId, entries: readonly ModeEntry[]): { mode: ModeEntry; queued: boolean; choose: (id: ModeId) => void } {
  const queued = useSyncExternalStore(subscribeQueue, peekQueue, peekQueue) !== null;
  const [, redraw] = useState(0);
  const id = last[game];
  return {
    mode: entries.find((e) => e.id === id && !(queued && id === 'ranked')) ?? entries[0],
    queued,
    choose: (next) => {
      last = { ...last, [game]: next };
      redraw((n) => n + 1);
      try {
        localStorage.setItem(LAST_MODE_KEY, JSON.stringify(last));
      } catch {
        /* kept until the page closes */
      }
    },
  };
}
