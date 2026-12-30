import type { SeatClaim } from '../net/lobbyClient';
import type { LobbyPlayer, RoomSettings } from '../net/protocol';
import { isValidRoomCode } from '../net/roomCode';

/**
 * A ROOM'S ADDRESS: `/<game>/lobby#<region>-<CODE>` (`#<CODE>` with one server).
 *
 * ⚠️ THE CODE IS IN THE FRAGMENT, never the path or the query: a browser sends a fragment to no server, so
 * the code is in no request log and no `Referer`, and `pathFor` (page counts, the title) never sees it.
 * The region is split off again before dialling: a room name is the bare code.
 * The rules only (`roomLink.ts` is the DOM half), so the smoke suite can run them.
 */
export interface AddressRoom {
  code: string;
  region?: string;
}

/** what this tab remembers, in its own history entry, about the room the address names. A copied link has none. */
export interface RoomMark {
  code: string;
  /** when this tab was last in the room */
  at: number;
  name: string;
  settings?: RoomSettings;
  watch?: boolean;
  /** this tab's seat, where the room holds one for a lost connection: a reload asks for it before joining */
  seat?: SeatClaim | null;
}

/** how long after being in a room its address brings this tab straight back. ⚠️ Browsers restore
 *  `history.state` with an old session, so without a limit last week's room would open again by itself */
export const ROOM_BACK_MS = 10 * 60 * 1000;

export const roomHash = (code: string, region?: string): string => `#${region ? `${region}-` : ''}${code.toUpperCase()}`;

/** the room a fragment names, or null; a region this build has no server for is left out */
export function parseRoomHash(hash: string, regions: readonly string[]): AddressRoom | null {
  const m = hash.match(/^#(?:([a-z]{3})-)?([a-z0-9]{6})$/i);
  const code = m?.[2].toUpperCase() ?? '';
  if (!m || !isValidRoomCode(code)) return null;
  const region = m[1]?.toLowerCase();
  return region && regions.includes(region) ? { code, region } : { code };
}

/** the mark, when it is this room's and recent; anything else (a link, an old session) asks first */
export function freshMark(mark: unknown, code: string, now: number): RoomMark | null {
  const m = mark as Partial<RoomMark> | null | undefined;
  if (!m || m.code !== code || typeof m.at !== 'number' || typeof m.name !== 'string') return null;
  return now >= m.at && now - m.at < ROOM_BACK_MS ? (m as RoomMark) : null;
}

/** alone, host, and nobody watching on the FIRST roster: this join made the room, so nobody had it open */
export const madeByMyJoin = (list: readonly LobbyPlayer[], host: string, watching: number, me: string): boolean =>
  me !== '' && host === me && list.length === 1 && list[0].clientId === me && watching === 0;
