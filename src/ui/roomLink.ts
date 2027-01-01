import type { GameId } from '../types';
import { gameServers, multiServer } from '../net/env';
import { SITE_URL } from '../seo';
import { ROOM_RETURN_KEY } from '../storageKeys';
import { entryNote, noteEntry, replaceRoute } from './pageScroll';
import { freshMark, parseRoomHash, roomHash, type AddressRoom, type RoomMark } from './roomLinkRules';

/** A ROOM'S ADDRESS, the half that reads and writes it: what it looks like and why is in `roomLinkRules.ts` */
export function roomLinkUrl(game: GameId, code: string, region?: string): string {
  // the desktop app has no address of its own to share
  const origin = window.location.protocol === 'file:' ? SITE_URL : window.location.origin;
  return `${origin}/${game}/lobby${roomHash(code, region)}`;
}

/** the room on screen and its own address, so an address re-read while in it is not a second join */
let shown: { code: string; url: string; note: RoomMark | null } | null = null;

export const addressRoom = (): AddressRoom | null => {
  const r = parseRoomHash(window.location.hash, multiServer() ? gameServers().map((s) => s.region) : []);
  return r && r.code !== shown?.code ? r : null;
};
export function addressMark(code: string): RoomMark | null {
  const mark = freshMark(entryNote(), code, Date.now());
  if (!mark) noteEntry(null); // too old: its seat goes with it
  return mark;
}

/** put the room this tab is in in the address, and (again) when it was last in it */
export function showRoomAddress(mark: Omit<RoomMark, 'at'>, region?: string): void {
  const hash = roomHash(mark.code, region);
  const url = window.location.pathname + hash;
  shown = { code: mark.code, url, note: { ...mark, at: Date.now() } };
  if (window.location.hash !== hash) replaceRoute(url);
  noteEntry(shown.note);
}
/** in a room that has no address of its own (a record run's, one on a LAN) */
export const roomWithoutAddress = (code: string): void => {
  shown = { code, url: window.location.pathname + window.location.search, note: null };
};
/** ANOTHER ADDRESS WAS OPENED OVER THE ROOM ON SCREEN: put the room's back while the player is asked.
 *  Null when no room is on screen. */
export function backToRoomAddress(): { code: string; name?: string } | null {
  if (!shown) return null;
  replaceRoute(shown.url);
  noteEntry(shown.note);
  return { code: shown.code, name: shown.note?.name };
}
export const roomScreenGone = (): void => {
  shown = null;
};

/** LEFT, or the match started: the code goes from the address and from this history entry */
export function dropRoomAddress(): void {
  takeReturn();
  if (!parseRoomHash(window.location.hash, [])) return;
  replaceRoute(window.location.pathname + window.location.search);
  noteEntry(null);
}

/**
 * OUT TO GOOGLE AND BACK. The page the auth server is told to return to has no room code in it, so the room
 * waits in this tab's own storage, once, and `roomAfterSignIn` puts it back in the address. Not the seat:
 * that was the guest's, and whoever comes back is somebody else to the room.
 */
export function pageForSignIn(): string {
  const { hash, href, pathname } = window.location;
  if (parseRoomHash(hash, [])) {
    // no mark on a link not answered yet: it asks again, now as the account
    const mark = shown?.note && { ...shown.note, seat: null, at: Date.now() };
    try {
      sessionStorage.setItem(ROOM_RETURN_KEY, JSON.stringify({ pathname, hash, mark }));
    } catch {
      /* blocked: they come back to the page without the room */
    }
  }
  return href.split('#')[0];
}
export function roomAfterSignIn(): void {
  const was = takeReturn();
  if (!was || window.location.hash || window.location.pathname !== was.pathname) return;
  replaceRoute(was.pathname + window.location.search + was.hash);
  noteEntry(was.mark);
}
function takeReturn(): { pathname: string; hash: string; mark: RoomMark | null } | null {
  try {
    const raw = sessionStorage.getItem(ROOM_RETURN_KEY);
    if (raw === null) return null;
    sessionStorage.removeItem(ROOM_RETURN_KEY);
    return JSON.parse(raw) as ReturnType<typeof takeReturn>;
  } catch {
    return null;
  }
}
