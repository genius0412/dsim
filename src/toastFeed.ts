import type { Alliance, RobotState, World } from './types';
import { simPatchAtLeast } from './config';
import { cardSubject, parsePenaltyEvent, type PenaltyLine } from './sim/penaltyLog';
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

/** what moves points or gives a card over any plain warning; in each of the two own side first, then the most serious */
function rankOf(line: PenaltyLine, mine: boolean): number {
  const weight =
    line.kind === 'card' ? (line.colour === 'red' ? 5 : 4) : line.kind === 'warning' ? 1 : line.severity === 'major' ? 3 : 2;
  return (line.kind === 'warning' ? 0 : 20) + (mine ? 10 : 0) + weight;
}

/** the rules too long to read at a glance, cut to the act. Any other is shown whole, and the replay's list always is */
const SHORT: Record<string, string> = {
  'G421 PINNING an opponent for more than 3 s': 'G421 PINNING',
  'G402 crossing into the opponent’s half in AUTO': 'G402 crossing in AUTO',
  'G402 taking a SCORING ELEMENT from the opponent’s half in AUTO': 'G402 taking from the other half',
  'G408 over-possession (continuing)': 'G408 over-possession',
};

/** a rule as the player reads it: the toast's words, and the results screen's */
const actOf = (rule: string): string => SHORT[rule] ?? rule;

/** one side's fouls under one rule */
export interface FoulTally {
  offender: Alliance;
  act: string;
  count: number;
  points: number;
  /** when the first of them was called */
  tick: number;
}

/** A MATCH'S FOULS, a line per side and rule, in the order they were first called */
export function foulTally(calls: readonly { tick: number; line: PenaltyLine }[]): FoulTally[] {
  const out = new Map<string, FoulTally>();
  for (const { tick, line } of calls) {
    if (line.kind !== 'foul') continue;
    const key = `${line.offender} ${ruleCode(line.rule)}`;
    const t = out.get(key) ?? { offender: line.offender, act: actOf(line.rule), count: 0, points: 0, tick };
    out.set(key, { ...t, count: t.count + 1, points: t.points + line.points });
  }
  return [...out.values()];
}

/**
 * `viewer` null is a spectator: no "you", both sides named. `self` is the viewer's own robot as a line names it
 * (`cardSubject`): it reads YOU, and a partner reads its name.
 */
function describe(line: PenaltyLine, viewer: Alliance | null, self: string | undefined, count: number, points: number): { text: string; said: string } {
  const offender = line.kind === 'foul' ? line.offender : line.alliance;
  const mine = offender === viewer;
  const partner = mine && self !== undefined && line.who !== undefined && line.who !== self;
  const side = [offender, line.who].filter(Boolean).join(' ');
  const by = partner ? line.who! : mine ? 'your' : side;
  const who = partner ? by : mine ? 'YOUR' : [offender.toUpperCase(), line.who].filter(Boolean).join(' ');
  const rule = actOf(line.rule);
  const act = rule.toUpperCase();
  const times = count > 1 ? ` ×${count}` : '';
  if (line.kind === 'card') {
    const name = `${line.colour.toUpperCase()} CARD`;
    return {
      text: `${name} · ${mine && !partner ? 'YOU' : who} · ${act}${times}`,
      said: `${name.toLowerCase()} for ${mine && !partner ? 'you' : by}, ${rule}`,
    };
  }
  if (line.kind === 'warning') {
    return { text: `${who} WARNING ${act}${times}`, said: `${by} warning, ${rule}` };
  }
  const to = line.awardedTo === viewer ? 'you' : line.awardedTo;
  const major = line.severity === 'major';
  return {
    text: `${who} ${major ? 'MAJOR' : 'FOUL'} ${act}${times} · +${points} ${to.toUpperCase()}`,
    said: `${by} ${line.severity} foul, ${rule}, ${line.points} points to ${to}`,
  };
}

/**
 * THE VIEWER'S ROBOT AS THIS LINE NAMES IT, or '' when the line is not about it. A line carries a name and no id, so when a
 * partner has the same name a card is settled by who holds one (`carded`); a foul cannot be, and reads as the viewer's.
 */
export function selfIn(text: string, world: World, id: number): string | undefined {
  const me = world.robots.find((r) => r.id === id);
  if (!me) return undefined;
  const line = parsePenaltyEvent(text);
  if (line?.kind === 'card' && line.alliance === me.alliance) {
    const name = (r: RobotState): string => cardSubject(r.spec, r.id, simPatchAtLeast(world, 30));
    const held = world.robots.filter((r) => r.alliance === me.alliance && name(r) === line.who && world.penalties.carded[r.id] === line.colour);
    return held.length === 0 || held.includes(me) ? name(me) : '';
  }
  return cardSubject(me.spec, me.id);
}

export class ToastFeed {
  private list: Toast[] = [];
  private nextId = 0;

  push(text: string, viewer: Alliance | null, now: number, self?: string): void {
    this.prune(now);
    const line = parsePenaltyEvent(text);
    if (!line) {
      this.list.push({ id: ++this.nextId, text, at: now });
      return;
    }
    const offender = line.kind === 'foul' ? line.offender : line.alliance;
    const grade = line.kind === 'foul' ? line.severity : line.kind === 'card' ? line.colour : '';
    const key = `${line.kind} ${grade} ${offender} ${line.who ?? ''} ${ruleCode(line.rule)}`;
    const prev = this.list.find((t) => t.foul?.key === key);
    const count = (prev?.foul?.count ?? 0) + 1;
    const points = (prev?.foul?.points ?? 0) + (line.kind === 'foul' ? line.points : 0);
    const said = describe(line, viewer, self, count, points);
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
