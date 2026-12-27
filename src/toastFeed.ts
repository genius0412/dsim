import type { Alliance } from './types';
import { parsePenaltyEvent, type PenaltyLine } from './sim/penaltyLog';
import { ruleCode } from './penaltyFeed';

/**
 * WHAT THE EVENT LOG SHOWS. A scripted 2v2 DECODE match logged 62 sanction lines and stood five
 * of them on screen at once (owner: "foul/penalty notifications flood the screen"), so fouls get
 * ONE line, repeats count up in it, and everything else keeps its own room. Display only: the
 * strings, the wire and the replay log are untouched. DOM-free and clock-free.
 */

export const TOAST_MS = 2500;
/** a foul line outlives the 3 s repeat of a continuing charge or a held pin, so it counts up in
 *  place instead of blinking back */
export const FOUL_TOAST_MS = 3500;
/** ...and the most lines of any kind; a phone trims to two in CSS, where the pinned lines are */
export const MAX_TOASTS = 3;

export interface Toast {
  id: number;
  text: string;
  at: number; // performance.now() ms of the latest occurrence
  /** present on a sanction line. `said` is what a screen reader hears: no count, so a repeat
   *  changes nothing in the live region and is not announced again */
  foul?: { key: string; rank: number; count: number; points: number; said: string };
}

/** own side over anyone's, then card over major over minor over warning */
function rankOf(line: PenaltyLine, mine: boolean): number {
  const weight =
    line.kind === 'card' ? (line.colour === 'red' ? 5 : 4) : line.kind === 'warning' ? 1 : line.severity === 'major' ? 3 : 2;
  return (mine ? 10 : 0) + weight;
}

/** `viewer` null is a spectator: no "you", both sides named */
function describe(line: PenaltyLine, viewer: Alliance | null, count: number, points: number): { text: string; said: string } {
  const offender = line.kind === 'foul' ? line.offender : line.alliance;
  const mine = offender === viewer;
  const who = mine ? 'YOUR' : offender.toUpperCase();
  const code = ruleCode(line.rule);
  const times = count > 1 ? ` ×${count}` : '';
  if (line.kind === 'card') {
    const name = `${line.colour.toUpperCase()} CARD`;
    return {
      text: `${name} · ${mine ? 'YOU' : who} · ${code}${times}`,
      said: `${name.toLowerCase()} for ${mine ? 'you' : offender}, ${code}`,
    };
  }
  if (line.kind === 'warning') {
    return { text: `${who} WARNING ${code}${times}`, said: `${mine ? 'your' : offender} warning, ${code}` };
  }
  const to = line.awardedTo === viewer ? 'you' : line.awardedTo;
  const major = line.severity === 'major';
  return {
    text: `${who} ${major ? 'MAJOR' : 'FOUL'} ${code}${times} · +${points} ${to.toUpperCase()}`,
    said: `${mine ? 'your' : offender} ${line.severity} foul, ${code}, ${line.points} points to ${to}`,
  };
}

export class ToastFeed {
  private list: Toast[] = [];
  private nextId = 0;

  push(text: string, viewer: Alliance | null, now: number): void {
    this.prune(now);
    const line = parsePenaltyEvent(text);
    if (!line) {
      this.list.push({ id: ++this.nextId, text, at: now });
      return;
    }
    const offender = line.kind === 'foul' ? line.offender : line.alliance;
    const grade = line.kind === 'foul' ? line.severity : line.kind === 'card' ? `${line.colour} ${line.who}` : '';
    const key = `${line.kind} ${grade} ${offender} ${ruleCode(line.rule)}`;
    const prev = this.list.find((t) => t.foul?.key === key);
    const count = (prev?.foul?.count ?? 0) + 1;
    const points = (prev?.foul?.points ?? 0) + (line.kind === 'foul' ? line.points : 0);
    const said = describe(line, viewer, count, points);
    const foul = { key, rank: rankOf(line, offender === viewer), count, points, said: said.said };
    if (prev) Object.assign(prev, { text: said.text, at: now, foul });
    else this.list.push({ id: ++this.nextId, text: said.text, at: now, foul });
  }

  /** the lines to draw: the one foul line that matters most, then the newest of the rest */
  shown(now: number): Toast[] {
    this.prune(now);
    // newest FIRST APPEARANCE breaks a tie, so two repeating rules do not trade places
    const foul = this.list.filter((t) => t.foul).sort((a, b) => b.foul!.rank - a.foul!.rank || b.id - a.id)[0];
    const rest = this.list.filter((t) => !t.foul).reverse();
    return (foul ? [foul, ...rest] : rest).slice(0, MAX_TOASTS).map((t) => ({ ...t }));
  }

  clear(): void {
    this.list = [];
  }

  private prune(now: number): void {
    this.list = this.list.filter((t) => now - t.at < (t.foul ? FOUL_TOAST_MS : TOAST_MS));
  }
}
