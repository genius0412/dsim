import type { Alliance, CardColor, RobotState, World } from './types';
import { simPatchAtLeast } from './config';
import { ruleCode } from './penaltyFeed';
import { cardSubject, parsePenaltyEvent, type PenaltyLine } from './sim/penaltyLog';

/**
 * WHAT THE EVENT LOG SHOWS. A scripted 2v2 DECODE match logged 62 sanction lines and stood five
 * of them on screen at once (owner: "foul/penalty notifications flood the screen"), so fouls get
 * ONE line, repeats count up in it, and everything else keeps its own room. A CARD is told in that line, in words;
 * its picture waits for the results. Display only: the strings, the wire and the replay log are untouched. DOM-free
 * and clock-free.
 */

export const TOAST_MS = 2500;
/** a foul outlives the 3 s repeat of a continuing charge or a held pin, so it counts up in
 *  place instead of blinking back. `.foul-banner`'s fade in styles.css ends with it */
export const FOUL_TOAST_MS = 4500;
/** ...and the most lines of any kind; a phone trims to two in CSS, where the pinned lines are */
export const MAX_TOASTS = 3;

/** a foul with points, or a card, as the banner beside the field says it */
export interface FoulBanner {
  /** who fouled, and in which alliance's colour it is drawn */
  who: string;
  offender: Alliance;
  /** absent, like the points, on a card that came with no foul */
  grade?: 'MAJOR FOUL' | 'MINOR FOUL';
  /** the points so far and who has them */
  award?: string;
  to?: Alliance;
}

/** a card, for `FOUL_TOAST_MS` from when it was given: a foul repeating under it does not tell it again */
export interface ToldCard {
  /** red is always a second yellow (`awardCard`) */
  colour: CardColor;
  said: string;
  at: number;
}

export interface Toast {
  id: number;
  /** the line; a foul's is its act, under the rest of its `banner` */
  text: string;
  at: number; // performance.now() ms of the latest occurrence
  /** present on a sanction line. `said` is what a screen reader hears: no count, so a repeat
   *  changes nothing in the live region and is not announced again */
  foul?: { key: string; rank: number; count: number; points: number; said: string; banner?: FoulBanner; card?: ToldCard };
}

/** what moves points over any plain warning; in each of the two own side first, then the most serious */
function rankOf(line: PenaltyLine, mine: boolean): number {
  const weight = line.kind === 'foul' ? (line.severity === 'major' ? 3 : 2) : 1;
  return (line.kind === 'warning' ? 0 : 20) + (mine ? 10 : 0) + weight;
}
/** ...and a card over them all for as long as it is told */
const rankNow = ({ rank, card }: NonNullable<Toast['foul']>): number => rank + (card ? (card.colour === 'red' ? 45 : 40) : 0);

/** the rules too long to read at a glance, cut to the act. Any other is shown whole, and the replay's list always is */
const SHORT: Record<string, string> = {
  'G407 REPEATED CONTROL of 5+ elements': 'G407 over-possession',
  'G407 STRATEGIC CONTROL of 5+ elements': 'G407 over-possession',
  'G421 PINNING an opponent for more than 3 s': 'G421 PINNING',
  'G402 crossing into the opponent’s half in AUTO': 'G402 crossing in AUTO',
  'G402 taking a SCORING ELEMENT from the opponent’s half in AUTO': 'G402 taking from the other half',
  'G408 over-possession (continuing)': 'G408 over-possession',
};

/** a rule as the player reads it: the toast's words, and the results screen's */
const actOf = (rule: string): string => SHORT[rule] ?? rule;

/** one side's fouls for one act */
export interface FoulTally {
  offender: Alliance;
  act: string;
  count: number;
  points: number;
  /** when the first of them was called */
  tick: number;
}

/** A MATCH'S FOULS, a line per side and act (one rule can cover two), in the order they were first called */
export function foulTally(calls: readonly { tick: number; line: PenaltyLine }[]): FoulTally[] {
  const out = new Map<string, FoulTally>();
  for (const { tick, line } of calls) {
    if (line.kind !== 'foul') continue;
    const key = `${line.offender} ${actOf(line.rule)}`;
    const t = out.get(key) ?? { offender: line.offender, act: actOf(line.rule), count: 0, points: 0, tick };
    out.set(key, { ...t, count: t.count + 1, points: t.points + line.points });
  }
  return [...out.values()];
}

/**
 * `viewer` null is a spectator: no "you", both sides named. `self` is the viewer's own robot as a line names it
 * (`cardSubject`): it reads YOU, and a partner reads its name.
 */
function describe(line: PenaltyLine, viewer: Alliance | null, self: string | undefined, count: number, points: number): { text: string; said: string; banner?: FoulBanner } {
  const offender = line.kind === 'foul' ? line.offender : line.alliance;
  const mine = offender === viewer;
  const partner = mine && self !== undefined && line.who !== undefined && line.who !== self;
  const side = [offender, line.who].filter(Boolean).join(' ');
  const by = partner ? line.who! : mine ? 'your' : side;
  const who = partner ? by : mine ? 'YOUR' : [offender.toUpperCase(), line.who].filter(Boolean).join(' ');
  const rule = actOf(line.rule);
  if (line.kind === 'warning') {
    return { text: `${who} WARNING ${rule.toUpperCase()}${count > 1 ? ` ×${count}` : ''}`, said: `${by} warning, ${rule}` };
  }
  if (line.kind === 'card') return { text: rule, said: rule, banner: { who, offender } };
  const to = line.awardedTo === viewer ? 'you' : line.awardedTo;
  return {
    text: rule,
    said: `${by} ${line.severity} foul, ${rule}, ${line.points} points to ${to}`,
    banner: {
      who,
      offender,
      grade: line.severity === 'major' ? 'MAJOR FOUL' : 'MINOR FOUL',
      award: `+${points} ${to.toUpperCase()}`,
      to: line.awardedTo,
    },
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
    const key = `${line.kind} ${grade} ${offender} ${line.who ?? ''} ${actOf(line.rule)}`;
    const prev = this.list.find((t) => t.foul?.key === key);
    const count = (prev?.foul?.count ?? 0) + 1;
    const points = (prev?.foul?.points ?? 0) + (line.kind === 'foul' ? line.points : 0);
    const said = describe(line, viewer, self, count, points);
    let card = prev?.foul?.card;
    if (line.kind === 'card') {
      const by = said.banner!.who === 'YOUR' ? 'your' : said.banner!.who;
      card = { colour: line.colour, said: line.colour === 'red' ? `${by} second yellow card, a red card` : `${by} yellow card`, at: now };
      // the foul that brought it is a line of the same tick: one banner for both
      const its = this.list.find((t) => t.at === now && t.foul?.banner?.award && t.foul.banner.who === said.banner!.who && ruleCode(t.text) === ruleCode(line.rule));
      if (its) {
        its.foul = { ...its.foul!, card };
        return;
      }
    }
    const foul = { key, rank: rankOf(line, offender === viewer), count, points, said: said.said, banner: said.banner, card };
    if (prev) Object.assign(prev, { text: said.text, at: now, foul });
    else this.list.push({ id: ++this.nextId, text: said.text, at: now, foul });
  }

  /** the lines to draw: the one foul line that matters most, then the newest of the rest */
  shown(now: number): Toast[] {
    this.prune(now);
    // newest FIRST APPEARANCE breaks a tie, so two repeating rules do not trade places
    const foul = this.list.filter((t) => t.foul).sort((a, b) => rankNow(b.foul!) - rankNow(a.foul!) || b.id - a.id)[0];
    const rest = this.list.filter((t) => !t.foul).reverse();
    return (foul ? [foul, ...rest] : rest).slice(0, MAX_TOASTS).map((t) => ({ ...t }));
  }

  clear(): void {
    this.list = [];
  }

  private prune(now: number): void {
    this.list = this.list.filter((t) => now - t.at < (t.foul ? FOUL_TOAST_MS : TOAST_MS));
    for (const t of this.list) if (t.foul?.card && now - t.foul.card.at >= FOUL_TOAST_MS) t.foul = { ...t.foul, card: undefined };
  }
}
