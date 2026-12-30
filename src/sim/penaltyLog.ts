import type { Alliance, CardColor } from '../types';

/**
 * THE PENALTY LINE — written once, read back once.
 *
 * Every sanction any of the three games issues reaches a human as a line in `world.events`:
 * `MINOR FOUL - BLUE +5 (G424 contact in the gate zone)`. The live HUD pops it as a toast and
 * forgets it, which is all a driver mid-match wants. A REPLAY wants the opposite — the whole
 * list, at the ticks the calls landed, so somebody can see why the score moved — and that
 * means reading the line back apart.
 *
 * A LEAF MODULE HOLDING BOTH HALVES, and that is the point. The alternative was a regex in
 * the viewer matching a template three files away (`src/sim/scoring.ts`, and BIOBUZZ's own
 * tariff wrapper, which mirrors the same text for its 20-point majors), with nothing tying
 * the two together: change "FOUL" to "PENALTY" for the toast and the replay's penalty list
 * silently empties. Here the formatter is the only way a line is written and the parser is
 * the only way one is read, `npm test` round-trips them, and the drift cannot happen.
 *
 * DOM-free and import-free, so the sim, the headless suites and the UI can all have it.
 *
 * ⚠️ These strings are USER-VISIBLE COPY, and they live in `src/sim/`, so changing one is a
 * SERVER change and needs a deploy — the same rule the foul names themselves carry.
 */

/** who a foul was awarded TO, and everything a reader needs to say what happened */
export interface FoulLine {
  kind: 'foul';
  severity: 'minor' | 'major';
  /** the alliance the points went to — the one that did NOT commit it */
  awardedTo: Alliance;
  /** the alliance that committed it (the other one) */
  offender: Alliance;
  points: number;
  rule: string;
  /** the robot that did it (`cardSubject`); absent from an older server, and where only the alliance is known */
  who?: string;
}

export interface CardLine {
  kind: 'card';
  colour: CardColor;
  /** the carded robot's alliance */
  alliance: Alliance;
  /** the team number or robot name the sim named */
  who: string;
  rule: string;
}

/** BIOBUZZ's third severity: a referee's verbal warning. No points, no tally — an event and
 *  nothing else, which is exactly what it is on a real field. */
export interface WarningLine {
  kind: 'warning';
  alliance: Alliance;
  rule: string;
  who?: string;
}

export type PenaltyLine = FoulLine | CardLine | WarningLine;

const SIDE = (a: Alliance): string => a.toUpperCase();
const otherSide = (a: Alliance): Alliance => (a === 'red' ? 'blue' : 'red');
const allianceOf = (s: string): Alliance | null =>
  s === 'RED' ? 'red' : s === 'BLUE' ? 'blue' : null;

/**
 * THE ROBOT'S NAME GOES INSIDE THE BRACKETS, AFTER THE RULE: `(G421 PINNING … · #4239)`. A client from before it reads
 * the whole bracket as the rule and still finds the code at its start. No rule text contains ` · `, so the FIRST one
 * ends the rule and the name may hold anything.
 */
const BY = ' · ';
const withWho = (rule: string, who?: string): string => (who ? `${rule}${BY}${who}` : rule);
function splitWho(text: string): { rule: string; who?: string } {
  const i = text.indexOf(BY);
  return i < 0 ? { rule: text } : { rule: text.slice(0, i), who: text.slice(i + BY.length) };
}

/** `MINOR FOUL - BLUE +5 (G424 contact in the gate zone · #4239)` — `victim` is who GAINS the points */
export const foulEventText = (
  severity: 'minor' | 'major',
  victim: Alliance,
  points: number,
  rule: string,
  who?: string,
): string => `${severity === 'major' ? 'MAJOR' : 'MINOR'} FOUL - ${SIDE(victim)} +${points} (${withWho(rule, who)})`;

/**
 * How a card line NAMES its robot: the team number, else the robot's name, else its seat. The
 * one formula, so the HUD's card signal can find the line for the robot it is drawing (the world
 * keeps a card's colour and nothing else).
 *
 * A robot's name is typed by a player: line breaks and other control characters, and the ones that turn the text
 * around, are taken out, or a line could not be read back. `clean` false is a card line from before `SIM_PATCH` 30.
 */
export const cardSubject = (spec: { teamNumber?: number | string | null; name?: string }, id: number, clean = true): string =>
  spec.teamNumber ? `#${spec.teamNumber}` : (clean ? spec.name?.replace(UNPRINTABLE, '').trim() : spec.name) || `robot ${id}`;
// eslint-disable-next-line no-control-regex
const UNPRINTABLE = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g;

/** `YELLOW CARD - RED #4239 (G408 excessive control)` */
export const cardEventText = (
  colour: CardColor,
  alliance: Alliance,
  who: string,
  rule: string,
): string => `${colour.toUpperCase()} CARD - ${SIDE(alliance)} ${who} (${rule})`;

/** `WARNING - RED (G407 … · #4239)` */
export const warningEventText = (alliance: Alliance, rule: string, who?: string): string =>
  `WARNING - ${SIDE(alliance)} (${withWho(rule, who)})`;

/**
 * THE RULE IS GREEDY TO THE LAST BRACKET, on purpose: a rule name can itself contain
 * parentheses (`G408 over-possession (continuing)` is a real one), so a lazy match would cut
 * it in half and print a stray `)`.
 */
const FOUL_RE = /^(MINOR|MAJOR) FOUL - (RED|BLUE) \+(\d+) \((.*)\)$/;
/** the robot NAME is user-supplied and may hold brackets, so it runs up to the last one that opens on a rule CODE */
const CARD_RE = /^(YELLOW|RED) CARD - (RED|BLUE) (.+) \(([A-Z]{1,2}\d{2,3}.*)\)$/;
const WARN_RE = /^WARNING - (RED|BLUE) \((.*)\)$/;

/**
 * Read one `world.events` line back as a sanction, or null when it is not one.
 *
 * Null is the common case and not a failure — the same list carries phase transitions, LEAVE
 * credits and whatever else a game pushes — so a caller filters on it rather than checking it.
 */
export function parsePenaltyEvent(text: string): PenaltyLine | null {
  const foul = FOUL_RE.exec(text);
  if (foul) {
    const awardedTo = allianceOf(foul[2]);
    if (!awardedTo) return null;
    return {
      kind: 'foul',
      severity: foul[1] === 'MAJOR' ? 'major' : 'minor',
      awardedTo,
      offender: otherSide(awardedTo),
      points: Number(foul[3]),
      ...splitWho(foul[4]),
    };
  }
  const card = CARD_RE.exec(text);
  if (card) {
    const alliance = allianceOf(card[2]);
    if (!alliance) return null;
    return {
      kind: 'card',
      colour: card[1] === 'RED' ? 'red' : 'yellow',
      alliance,
      who: card[3],
      rule: card[4],
    };
  }
  const warn = WARN_RE.exec(text);
  if (warn) {
    const alliance = allianceOf(warn[1]);
    if (!alliance) return null;
    return { kind: 'warning', alliance, ...splitWho(warn[2]) };
  }
  return null;
}
