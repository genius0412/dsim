import type { NetStatus } from './session';

export interface LinkCard {
  title: string;
  text: string;
  /** still trying: the card has a spinner */
  trying?: boolean;
  /** a reload can help */
  refresh?: boolean;
}

/** WHAT THE CARD OVER A STOPPED MATCH SAYS (`ui/GameView.tsx`), or null while it runs. DOM-free, so `npm test` runs it.
 *  The 45 seconds is `RECONNECT_GRACE_MS` (server/room.ts), and the minute is `MAX_RECONNECT_ATTEMPTS` (transport.ts). */
export function linkCard(
  net: Pick<NetStatus, 'failed' | 'waitingFor' | 'ended' | 'taken' | 'lan'>,
  s: { watching: boolean; over: boolean; hosting: boolean },
): LinkCard | null {
  if (net.failed) {
    if (net.taken) return { title: 'Open in another tab', text: `${net.ended} To play it here instead, rejoin it from Play.` };
    if (net.ended) return { title: 'Disconnected', text: net.ended };
    if (net.lan) {
      if (s.hosting) return { title: 'Match over', text: `This tab stopped hosting, so the ${s.over ? 'room is closed' : 'match is over'}.` };
      return {
        title: 'Match over',
        text: `The connection to the host is gone${s.over ? '' : ', so this match is over for you'}. The host left, or one of you lost the network.`,
      };
    }
    // past the server's hold on the seat, so a refresh is for the next match
    const gone = s.over || s.watching ? '' : ' You can’t get back into this match.';
    return { title: 'Connection lost', text: `We could not reach the server and have stopped trying.${gone} Refresh the page once you are online again.`, refresh: true };
  }
  if (net.waitingFor === 'server') {
    const limit = net.lan ? 'We keep trying for a short while.' : 'We keep trying for about a minute, longer on a slow network.';
    const seat = s.watching || s.over || net.lan ? '' : ' Your place is held for 45 seconds.';
    return { title: 'Reconnecting…', text: limit + seat, trying: true };
  }
  if (net.waitingFor === 'drivers') return { title: 'Nobody is driving', text: 'The drivers have left. The match continues if one comes back within 45 seconds.' };
  return null;
}
