import type { GameId } from '../types';
import { gameServers, multiServer } from '../net/env';
import { SITE_URL } from '../seo';
import { entryNote, noteEntry, replaceRoute } from './pageScroll';
import { freshMark, parseRoomHash, roomHash, type AddressRoom, type RoomMark } from './roomLinkRules';

/** A ROOM'S ADDRESS, the half that reads and writes it: what it looks like and why is in `roomLinkRules.ts` */
export function roomLinkUrl(game: GameId, code: string, region?: string): string {
  // the desktop app has no address of its own to share
  const origin = window.location.protocol === 'file:' ? SITE_URL : window.location.origin;
  return `${origin}/${game}/lobby${roomHash(code, region)}`;
}

/** the room on screen, so an address re-read while in it is not a second join */
let shown: string | null = null;

export const addressRoom = (): AddressRoom | null => {
  const r = parseRoomHash(window.location.hash, multiServer() ? gameServers().map((s) => s.region) : []);
  return r && r.code !== shown ? r : null;
};
export const addressMark = (code: string): RoomMark | null => freshMark(entryNote(), code, Date.now());

/** put the room this tab is in in the address, and (again) when it was last in it */
export function showRoomAddress(mark: Omit<RoomMark, 'at'>, region?: string): void {
  shown = mark.code;
  const hash = roomHash(mark.code, region);
  if (window.location.hash !== hash) replaceRoute(window.location.pathname + hash);
  noteEntry({ ...mark, at: Date.now() });
}
export const roomScreenGone = (): void => {
  shown = null;
};

/** LEFT, or the match started: the code goes from the address and from this history entry */
export function dropRoomAddress(): void {
  if (!parseRoomHash(window.location.hash, [])) return;
  replaceRoute(window.location.pathname + window.location.search);
  noteEntry(null);
}
