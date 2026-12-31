import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import './results.css';
import type { HudSnapshot, EloResultRow } from '../game';
import { appChannel, lanActive } from '../net/env';
import { PTS_FOUL_MINOR, PTS_FOUL_MAJOR, SIM_DT } from '../config';
import { SAME_OPPONENT_DAYS } from '../rankedDecay';
import { ResultsAd, useResultsAd } from './AdSlot';
import { isImportedSpec } from '../net/imported';
import type { MatchResultInfo } from '../net/session';
import type { MatchDriver, RecordRankInfo, StaffRole } from '../net/protocol';
import type { Replay, ReplayResult } from '../sim/replay';
import type { RobotSetup } from '../sim/spawn';
import { moduleFor } from '../games';
import { recordBanner } from './recordBanner';
import { firstPracticeRun, practiceBestBefore } from '../net/practiceRuns';
import type { FoulTally } from '../toastFeed';
import { tutorialSeen } from '../tutorial/flag';
import type { MatchAudio } from '../audio';
import { DRIVETRAIN_LABELS } from './labelData';
import { seasonFor } from '../seasons';
import { SupporterBadge } from './SupporterBadge';
import { Marquee } from './Marquee';
import { useDialog } from './useDialog';
import { ReportDialog } from './ReportDialog';
import { ScoreReportDialog } from './ScoreReportDialog';
import { cardBeats, cardRows, runningTotals, sheetGroups, sheetHeight, type Section, type SheetGroup } from './revealPlan';
import { playReveal, type RevealHandle } from './revealPlay';
import type { Alliance, ScoreBreakdown } from '../types';

/**
 * THE RESULTS SCREEN: one stage for the reveal and for everything after it (owner, 2026-12-26: "I'm not even
 * sure if there is a need for this second screen with the white background").
 *
 * TWO SLANTED PANELS IN THE ALLIANCES' COLOURS, AND THE SCORE BETWEEN THEM ON THE DARK ARENA. The type leans
 * with the panels, so what stands beside an edge keeps one distance from it at every height. The winner has the wide panel and its light on; the other is in
 * shade. A run alone is one panel and the arena.
 *
 * ⚠️ WHAT IS RENDERED HERE IS THE RESTING SCREEN, whole and final from the first frame. The reveal
 * (`revealPlay.ts`) only plays the same elements IN from where the count has them, so a skip, reduced
 * motion, a resize and coming back to the results are all just this. Nothing at rest moves: what can land
 * late (a rating, a placing) has its box already.
 *
 * It lies on the arena, so it is dark in both themes. `ResultsHost.tsx` owns when it is mounted.
 */

// the shared builder labels ("X-drive", 07-21), plus the duo board's mixed sentinel
const DRIVETRAIN_LABEL: Record<string, string> = {
  ...DRIVETRAIN_LABELS,
  // sentinel for a mixed-drivetrain duo run (overall board only, no dt-specific)
  overall: 'Mixed',
};
const prettyDrivetrain = (d: string): string => DRIVETRAIN_LABEL[d] ?? d;

/** the runs already shown: the reveal is one moment per match, however often its results are opened */
const revealed = new WeakSet<object>();
/** a room going back by itself sooner than this skips the reveal: the way out needs the time */
const REVEAL_ROOM_MS = 12_000;

/** one driver's roster row: name, "YOU" marker, drivetrain, and (ranked, once `done`) the
 * ELO delta. Built from the match's own recorded `RobotSetup`s (`Replay.setups`), not a
 * second roster the server sends separately — a replay already has to carry this to be
 * reproducible, so it is the one source both this screen and a later replay viewer agree on. */
interface RosterEntry {
  robotId: number;
  /** the driver, where the room said who sat here, else the robot */
  name: string;
  /** the robot, when `name` is the driver's */
  robot: string;
  /**
   * The badge fields for this seat, from `matchStart.drivers` (`MatchDriver`).
   *
   * They are NOT on `RobotSetup` and must not be: a setup is replay input, re-simulated
   * verbatim years later, and a membership that lapses afterwards would change what an old
   * replay claims. The roster reads them off the LIVE room instead, so a solo run, a replay
   * and an older server all land on `undefined` and the row renders bare — which is what it
   * drew before this existed.
   */
  supporter?: boolean;
  role?: StaffRole;
  /** `0` is UNSET, not team zero (`RobotSpec.teamNumber`) — every bot and every stock preset
   *  is 0, so the row tests truthiness and prints the app's usual `-` for the rest. */
  teamNumber: number;
  isLocal: boolean;
  elo: EloResultRow | null;
}

function rosterFor(
  setups: readonly RobotSetup[],
  alliance: Alliance,
  localRobotId: number | undefined,
  eloResults: EloResultRow[] | null,
  drivers: readonly MatchDriver[] = [],
): RosterEntry[] {
  return setups
    .filter((s) => s.alliance === alliance && !s.passive)
    .map((s) => {
      const d = drivers.find((x) => x.robotId === s.id);
      return {
        robotId: s.id,
        name: d?.name || s.spec.name || `Driver ${s.id}`,
        robot: (d?.name && s.spec.name) || '',
        teamNumber: s.spec.teamNumber,
        isLocal: s.id === localRobotId,
        elo: eloResults?.find((r) => r.robotId === s.id) ?? null,
        supporter: d?.supporter,
        role: d?.role,
      };
    });
}

/** the small "Updating rating…" line for a ranked match whose per-driver deltas have not
 * landed yet. Same 9s give-up as the old dedicated rating block. */
function useEloPending(ranked: boolean, eloResults: EloResultRow[] | null): string | null {
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    if (!ranked || eloResults !== null) return;
    const id = window.setTimeout(() => setTimedOut(true), 9000);
    return () => window.clearTimeout(id);
  }, [ranked, eloResults]);
  if (!ranked || eloResults !== null) return null;
  // alpha builds never persist — the server sends no eloResult, so say so up front
  // instead of spinning on "Updating rating…"
  if (appChannel() === 'alpha') return 'Not rated on this test build.';
  return timedOut ? 'No rating change this match.' : 'Updating rating…';
}

/** what a ranked match did to the LOCAL driver's decay (`src/rankedDecay.ts`), or null when they had none */
function decayNote(eloResults: EloResultRow[] | null): string | null {
  const d = eloResults?.find((r) => r.isLocal)?.decay;
  if (!d) return null;
  if (d.skip) return `No decay won back. The same opponent counts once every ${SAME_OPPONENT_DAYS} days.`;
  return d.left > 0 ? `Won back ${d.back} points of decay. ${d.left} to go.` : `Won back the last ${d.back} points of decay.`;
}

/**
 * The rematch control, in EVERY multiplayer mode — ranked, custom and record alike.
 *
 * It reads its pressed state from the SERVER tally rather than a local guess, so
 * everyone in the room always sees the same count, and it is a VOTE: the match only
 * restarts once every connected driver has pressed it. Declining costs nothing —
 * you simply do not press — which is what makes "everyone agrees" a gate rather
 * than a way to lean on somebody.
 */
function RematchVote({
  vote,
  onToggle,
  primary,
  unrated = false,
}: {
  vote: { votes: number; need: number; mine: boolean };
  onToggle: () => void;
  primary: boolean;
  /** after a RANKED match: the server plays the rematch unrated (`Room.maybeRematch`) */
  unrated?: boolean;
}) {
  const waiting = vote.mine && vote.votes < vote.need;
  // PRESSED is `.on` + `aria-pressed`, separate from the row's primary/secondary rank: a vote is a
  // toggle, and the flush keycap with its ring (styles.css) is what says it counted.
  return (
    <button
      className={`${rank(primary)}${vote.mine ? ' on' : ''}`}
      aria-pressed={vote.mine}
      onClick={onToggle}
    >
      {waiting ? 'WAITING…' : unrated ? 'UNRATED REMATCH' : 'REMATCH'} {vote.votes}/{vote.need}
    </button>
  );
}

/** THE ONE PRIMARY in a results action row (design review 06-06): the next step this context
 * expects. Ranked → find new opponents; a custom host → back to the room; solo → play again;
 * otherwise the rematch vote. WATCH REPLAY and MENU are never it. */
type ResultsAction = 'queue' | 'lobby' | 'rematch' | 'vote' | null;
function primaryAction(o: { queue: boolean; lobby: boolean; rematch: boolean; vote: boolean }): ResultsAction {
  return o.queue ? 'queue' : o.lobby ? 'lobby' : o.rematch ? 'rematch' : o.vote ? 'vote' : null;
}
const rank = (on: boolean): string => (on ? 'primary' : 'secondary');

export interface ResultsProps {
  hud: HudSnapshot;
  /** the score is FINALIZED (see `HudSnapshot.resultFinal`) — the reveal lands then, not on a timer */
  final: boolean;
  /** the final score never arrived (see `HudSnapshot.resultLost`) */
  lost: boolean;
  /** ranked match? shows per-driver ELO deltas inline in the roster */
  ranked: boolean;
  /** per-driver ELO changes, or null until the server's eloResult lands */
  eloResults: EloResultRow[] | null;
  /** SOLO only (`!session` at the call site) — doubles as the single-alliance-half
   *  layout switch: a solo run has nobody to show an opposing half for. */
  canRematch: boolean;
  onRematch: () => void;
  /** SOLO RECORD run only: start a fresh run (GameView's `onRestartRun`). A record run is
   *  server-hosted, so `canRematch` is false for it and RUN AGAIN needs its own callback. */
  onRunAgain?: () => void;
  /** duo-record co-op vote (null unless this run has one) */
  rematchVote: { votes: number; need: number; mine: boolean } | null;
  onRematchVote: () => void;
  onQueueAgain?: () => void;
  onBackToLobby?: () => void;
  /** `'rooms3'`: when (this client's clock) the room goes back to its lobby by itself */
  returnAt?: number | null;
  onExit: () => void;
  matchResult: MatchResultInfo | null;
  /**
   * The finished SOLO PRACTICE run, kept apart from `matchResult` on purpose: that one is the
   * SERVER's authoritative payload, and a locally produced stand-in would quietly claim this
   * score was witnessed. Nothing witnessed it — that is what offline means — and the replay is
   * offered on exactly those terms.
   */
  practiceRun: { replay: Replay; result: ReplayResult } | null;
  /** record run's leaderboard standing, or null until the server's recordResult
   * lands (or forever if anonymous) */
  recordResult: RecordRankInfo | null;
  signedIn: boolean;
  /** on a LAN match, is THIS client the one hosting it? — decides which of the two LAN
   *  lines the results screen shows, since only the host keeps the match */
  lanHost?: boolean;
  /** `tick`: open it there, a call pressed in the score lines */
  onWatchReplay?: (replay: Replay, tick?: number) => void;
  /** the OTHER drivers in this match, reportable by robot id (empty in solo). `imported` says whether
   *  that driver's robot was an import; absent, it is read off the match's own recorded setups */
  reportable?: { robotId: number; name: string; imported?: boolean }[];
  /** send a report; absent in solo / on an older session */
  onReport?: (robotId: number, reason: string, detail: string) => void;
  /** file a MISSCORE claim about this match — see ScoreReportDialog */
  onReportScore?: (detail: string) => void;
  /** open the account screen. A signed-out RECORD run is offered the sign-in that would put
   *  its score on the board; absent, the offer degrades to a plain sentence. */
  onSignIn?: () => void;
  /** this client's own robot id (`GameController.localRobotId`) — marks the "YOU" row
   *  in a roster built from `matchResult`/`practiceRun`'s recorded setups. Optional so
   *  an older caller still renders (just without the marker). */
  localRobotId?: number;
  /** who is in each seat (`matchStart.drivers`) — the roster's badge source. Empty in
   *  solo, in a replay, and against a server older than the fields. */
  drivers?: readonly MatchDriver[];
  /** the seats of the match being finished, known before its result is: they lay the sheet out while
   *  the field settles. The finished replay's own setups win once they are here. */
  setups?: readonly RobotSetup[] | null;
  /** what was called in this match, by rule (`foulTally`) */
  fouls?: readonly FoulTally[];
  /** a RECORD run, said before the result can say it, so the wait is already the right sheet */
  recordRun?: boolean;
  /** the sound the reveal plays through; absent or null is silence */
  revealBus?: () => ReturnType<MatchAudio['revealBus']>;
  /** what of the field is left to draw, and whether a press right now is only a skip */
  onCover?: (cover: { drawn: boolean; revealing: boolean }) => void;
}

const ALLIANCE_NAME: Record<Alliance, string> = { red: 'Red', blue: 'Blue' };
const minus = (n: number): string => (n < 0 ? `−${-n}` : String(n));
const signed = (n: number): string => (n > 0 ? `+${n}` : minus(n));

/**
 * A line set to a WIDTH needs the width of its own ink: how wide it is and where it starts, in em. Read off a
 * canvas, so nothing on the page is laid out to learn it, and again once the app's faces are in.
 */
let pen: CanvasRenderingContext2D | null = null;
function useInk(): (text: string) => CSSProperties {
  const [, again] = useState(0);
  useEffect(() => {
    let live = true;
    void document.fonts?.ready.then(() => live && again((n) => n + 1));
    return () => {
      live = false;
    };
  }, []);
  return (text) => {
    pen ??= document.createElement('canvas').getContext('2d');
    if (!pen) return {};
    pen.font = `800 100px ${getComputedStyle(document.documentElement).getPropertyValue('--ds-font-ui') || 'sans-serif'}`;
    const m = pen.measureText(text);
    const track = 2.5 * (text.length - 1);
    const from = -m.actualBoundingBoxLeft;
    return { '--w-ink': (m.actualBoundingBoxRight - from - track) / 100, '--w0': from / 100 } as CSSProperties;
  };
}

/** a screen held upright, or a phone: the notes are at the foot of the lines, where there is room for them */
const NARROW = '(max-aspect-ratio: 1/1), (max-height: 480px)';
const useNarrow = (): boolean =>
  useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(NARROW);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => window.matchMedia(NARROW).matches,
  );

const RATE_MS = 900;
/**
 * A driver's rating: the new value and the signed change, there for good. The viewer's own counts from the
 * old one, once, when the verdict is up (or whenever the server's answer lands after it).
 */
function Rating({ elo, you, show, still, note }: { elo: EloResultRow | null; you: boolean; show: boolean; still: boolean; note: string | null }) {
  const from = Math.round(elo?.before ?? 0);
  const to = Math.round(elo?.after ?? 0);
  const value = useRef<HTMLElement>(null);
  const up = show && !!elo;
  useLayoutEffect(() => {
    const text = value.current?.firstChild;
    if (!up || !you || still || !text || from === to) return;
    let raf = 0;
    let t0 = 0;
    const step = (t: number): void => {
      t0 ||= t;
      const p = Math.min(1, Math.max(0, (t - t0 - 600) / RATE_MS));
      text.nodeValue = String(Math.round(from + (to - from) * (1 - (1 - p) ** 3)));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    text.nodeValue = String(from);
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      text.nodeValue = String(to);
    };
  }, [up, you, still, from, to]);
  return (
    <span className="rv-rate">
      {elo ? (
        <>
          <span className="ds-sr">Rating </span>
          <b ref={value}>{String(to)}</b> <i>{signed(to - from)}</i>
        </>
      ) : (
        you && note && <span className="rv-rate-note">{note}</span>
      )}
    </span>
  );
}

/** the names on a panel, with what each driver's rating did */
function Seats({ roster, ranked, show, still, note }: { roster: readonly RosterEntry[]; ranked: boolean; show: boolean; still: boolean; note: string | null }) {
  return (
    <ul className="rv-who">
      {roster.map((p) => (
        <li key={p.robotId} className={`rv-seat${p.isLocal ? ' you' : ''}${p.robot ? ' named' : ''}`} data-f>
          <span className="rv-name">
            <Marquee text={p.name} />
            {/* a SIBLING of the clip: `Marquee` measures its text against it. The status disc only, no earned
                badges: the name is what shrinks, and three of them cost a loser's panel the whole name. */}
            <SupporterBadge supporter={p.supporter} role={p.role} />
            {p.isLocal && <span className="rv-you">YOU</span>}
          </span>
          {(p.robot || !!p.teamNumber) && <span className="rv-team">{[p.robot, p.teamNumber].filter(Boolean).join(' · ')}</span>}
          {ranked && <Rating elo={p.elo} you={p.isLocal} show={show} still={still} note={note} />}
        </li>
      ))}
    </ul>
  );
}

/** the figure on a panel. A single digit is set at the size of three, so a low score is not a poster of itself. */
const Total = ({ value }: { value: string }): JSX.Element => (
  <div className="rv-num">
    <strong data-f>{value}</strong>
  </div>
);
/** the section a red card adds */
const FORFEIT = 'RED CARD';
/** the characters in the longest figure of these sections */
const wideOf = (groups: readonly SheetGroup[]): number => Math.max(2, ...groups.flatMap((g) => g.values.map((v) => minus(v).length)));
const digits = (v: string): number => (v.length < 2 ? 3 : v.length);

/** WHERE THE POINTS CAME FROM, between the panels: a line per section with its sum, and under it every row of it */
function Sheet({ groups, columns, onCall }: { groups: readonly SheetGroup[]; columns: readonly Alliance[]; /** what pressing a line does, for a foul's */ onCall: (label: string) => (() => void) | undefined }) {
  const name = (label: string): ReactNode => {
    const watch = onCall(label);
    return watch ? (
      <button type="button" className="rv-call" title="Watch it in the replay" aria-label={`${label}, watch it in the replay`} onClick={watch}>
        {label}
      </button>
    ) : (
      label
    );
  };
  const two = columns.length > 1;
  const line = (label: string, values: readonly number[], cls: string): JSX.Element => {
    const cell = (i: number): JSX.Element => {
      const v = values[i];
      const tone = v === 0 ? ' nil' : two && v < values[1 - i] ? ' less' : '';
      return (
        <span role="cell" className={`rv-v${tone}`}>
          {minus(v)}
        </span>
      );
    };
    return (
      <div role="row" className={`rv-line ${cls}`} key={label}>
        {two && cell(0)}
        <span role="rowheader" className="rv-l">
          {name(label)}
        </span>
        {cell(two ? 1 : 0)}
      </div>
    );
  };
  return (
    <div role="table" aria-label="Score breakdown" className="rv-sheetrows">
      <div role="row" className="ds-sr">
        {two && <span role="columnheader">Red</span>}
        <span role="columnheader">Points</span>
        <span role="columnheader">{two ? 'Blue' : ALLIANCE_NAME[columns[0]]}</span>
      </div>
      {groups.map((g) => (
        // the points taken away are a character longer than any other line: that room is its own line's
        <div role="rowgroup" className="rv-group" key={g.label} style={g.label === FORFEIT ? ({ '--dg': wideOf([g]) } as CSSProperties) : undefined}>
          {line(g.label, g.values, 'sum')}
          {g.note && <div className="rv-line note">{name(g.note)}</div>}
          {g.lines.map((l) => line(l.label, l.values, 'part'))}
        </div>
      ))}
    </div>
  );
}

export function Results({
  hud,
  final,
  ranked,
  eloResults,
  canRematch,
  onRematch,
  onRunAgain,
  rematchVote,
  onRematchVote,
  onQueueAgain,
  onBackToLobby,
  returnAt = null,
  onExit,
  matchResult,
  practiceRun,
  recordResult,
  signedIn,
  lanHost,
  onWatchReplay,
  reportable,
  onReport,
  onReportScore,
  onSignIn,
  localRobotId,
  drivers,
  setups: liveSetups,
  fouls = [],
  recordRun = false,
  revealBus,
  onCover,
}: ResultsProps) {
  const [reporting, setReporting] = useState<'player' | 'score' | null>(null);
  const [scoreReported, setScoreReported] = useState(false);
  // THE REPORT LINKS STAY MOUNTED while their form is open (06-03): unmounting the element
  // that had focus dropped a keyboard user on <body>. Closing a form hands focus back here.
  const reportBtn = useRef<HTMLButtonElement>(null);
  const scoreBtn = useRef<HTMLButtonElement>(null);
  const scoreDone = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (scoreReported) scoreDone.current?.focus();
  }, [scoreReported]);
  // the stage is modal (17-08). No onClose: the results are answered by a button. The report forms are
  // the app's popup over it (`ReportPopup.tsx`), with their own Escape
  const stageRef = useDialog();
  const narrow = useNarrow();
  const ink = useInk();

  const red = hud.alliance === 'red' ? hud.score : hud.oppScore;
  const blue = hud.alliance === 'blue' ? hud.score : hud.oppScore;
  /**
   * THE TOTALS SHOWN ARE THE SAVED ONES. Online, the server's finalized result is the score of
   * record; the HUD beside it is this client's PREDICTED world, which can run a few ticks past
   * the last snapshot. The breakdown rows still come from the HUD — the field has settled by the
   * time this reveals, so they agree — but the numbers a driver reads as "the score" are exactly
   * the numbers that were saved. Solo practice has no server, and its own settled world IS the result.
   */
  const saved = (matchResult ?? practiceRun)?.result ?? null;
  const redFinal = saved ? saved.score.red : red.total;
  const blueFinal = saved ? saved.score.blue : blue.total;
  const winner: Alliance | 'tie' = redFinal > blueFinal ? 'red' : blueFinal > redFinal ? 'blue' : 'tie';

  // A run with nobody opposing, record or practice, has no winner, and the player's own fouls (which are
  // "awarded" to the empty opposing alliance) SUBTRACT from the net score shown + saved.
  const isRecord = recordRun || matchResult?.kind === 'record';
  const own = hud.alliance;
  const other: Alliance = own === 'red' ? 'blue' : 'red';
  const penaltyPts = saved ? saved.foulPoints[other] : hud.oppScore.foulPoints; // points the player's fouls handed the other alliance
  const netScore = Math.max(0, (saved ? saved.score[own] : hud.score.total) - penaltyPts);

  // THE ROSTER: who actually played, pulled from the match's own recorded setups rather than a second
  // roster the server would have to send separately.
  const run = matchResult ?? practiceRun;
  const setups = run?.replay.setups ?? liveSetups ?? [];
  const elo = ranked ? eloResults : null;
  const rosters: Record<Alliance, RosterEntry[]> = {
    red: rosterFor(setups, 'red', localRobotId, elo, drivers),
    blue: rosterFor(setups, 'blue', localRobotId, elo, drivers),
  };
  const eloNote = useEloPending(ranked, eloResults);
  const decay = ranked ? decayNote(eloResults) : null;

  // SOLO means NOBODY TO SHOW AN OPPOSING PANEL FOR, which is not the same as "no session": a practice
  // with AI seats has a real opponent, a real score and a real winner. `rosterFor` drops `passive`
  // setups, so a practice dummy is absent from the roster and a bot is not.
  const single = isRecord || (canRematch && (rosters.red.length === 0 || rosters.blue.length === 0));
  const columns: readonly Alliance[] = single ? [own] : ['red', 'blue'];
  const finals = single ? [netScore] : columns.map((a) => (a === 'red' ? redFinal : blueFinal));
  const shown = finals.map((v) => (final ? String(v) : '–'));

  // ---- THE BREAKDOWN: the game's own through the module slot (its rows are `[label, mine, opp]`), Chain
  // Reaction's, or DECODE's
  const pair = (mine: number, opp: number): readonly number[] =>
    single ? [mine] : own === 'red' ? [mine, opp] : [opp, mine];
  const val = (label: string, get: (s: ScoreBreakdown) => number): readonly [string, readonly number[]] => [
    label,
    pair(get(hud.score), get(hud.oppScore)),
  ];
  const f = hud.fouls; // fouls COMMITTED by each alliance
  const c = hud.chain;
  const gameRows = moduleFor(hud.game).resultsRows;
  let sections: Section[] = gameRows
    ? (gameRows(hud) ?? []).map(([title, rows]): Section => [title, rows.map(([label, m, o]) => [label, pair(m, o)] as const)])
    : hud.game === 'chain'
      ? c
        ? [
            ['SCORING', [['Particles ×mult', pair(c.particlePts, c.oppParticlePts)]]],
            [
              'RING STAND / PARK',
              [
                [
                  'Leave / Descend / Ascend / Park',
                  pair(hud.score.total - c.particlePts - c.foulPts, hud.oppScore.total - c.oppParticlePts - c.oppFoulPts),
                ],
              ],
            ],
            ['PENALTIES', [['Fouls awarded', pair(c.foulPts, c.oppFoulPts)]]],
          ]
        : []
      : [
          [
            'AUTONOMOUS',
            [
              val('Leave', (s) => s.leave),
              val('Classified', (s) => s.autoClassified),
              val('Overflow', (s) => s.autoOverflow),
              val('Pattern', (s) => s.autoPattern),
            ],
          ],
          [
            'DRIVER-CONTROLLED',
            [
              val('Classified', (s) => s.teleClassified),
              val('Overflow', (s) => s.teleOverflow),
              val('Pattern', (s) => s.telePattern),
            ],
          ],
          ['END OF MATCH', [val('Depot', (s) => s.depot), val('Base return', (s) => s.base)]],
          [
            // penalty POINTS awarded to each alliance (from the OPPONENT's fouls), not counts, so
            // the breakdown reconciles with each total
            'PENALTIES',
            [
              ['Minor', pair(f[other].minor * PTS_FOUL_MINOR, f[own].minor * PTS_FOUL_MINOR)],
              ['Major', pair(f[other].major * PTS_FOUL_MAJOR, f[own].major * PTS_FOUL_MAJOR)],
            ],
          ],
        ];
  if (single) {
    // NOBODY FOULS A RUN WITH NO OPPONENT, so the game's own line is always 0 here. What there is to say is
    // the run's own fouls, taken off the net score.
    const committed = f[own].minor + f[own].major ? `${f[own].minor} minor, ${f[own].major} major` : '';
    sections = sections.filter(([t]) => t !== 'PENALTIES');
    sections.push(['PENALTIES', [[committed || 'Penalties', [0 - penaltyPts]]]]);
  }
  // WHAT EACH FOUL WAS, a line per rule in place of the game's own, where the calls this screen saw add up to
  // the points (a driver who rejoined has not seen them all)
  const calls = fouls
    .filter((x) => !single || x.offender === own)
    .map((x) => ({
      tick: x.tick,
      label: `${single ? '' : `${ALLIANCE_NAME[x.offender]} `}${x.act}${x.count > 1 ? ` ×${x.count}` : ''}`,
      values: single ? [-x.points] : columns.map((a) => (a === x.offender ? 0 : x.points)),
    }));
  const pen = sections.findIndex(([t]) => t === 'PENALTIES');
  const itemised =
    calls.length > 0 &&
    pen >= 0 &&
    columns.every((_, i) => sections[pen][1].reduce((n, [, v]) => n + v[i], 0) === calls.reduce((n, x) => n + x.values[i], 0));
  if (itemised) sections[pen] = ['PENALTIES', calls.map((x) => [x.label, x.values] as const)];
  const onCall = (label: string): (() => void) | undefined => {
    const call = itemised ? calls.find((x) => x.label === label) : undefined;
    // two seconds before the call, so it is seen happening
    return call && run && onWatchReplay ? () => onWatchReplay(run.replay, Math.max(0, call.tick - 2 / SIM_DT)) : undefined;
  };
  const carded = columns.map((a) => !!(a === 'red' ? red : blue).voided);
  /** what the reveal counts to: a red card takes it away afterwards, in front of everybody */
  let earned = finals;
  if (carded.some(Boolean)) {
    // A VOIDED total is 0 with a full breakdown beside it, which reads as a bug unless the line that
    // takes it away is there
    const had = columns.map((_, i) => sections.reduce((n, [, rows]) => n + rows.reduce((m, [, v]) => m + v[i], 0), 0));
    earned = finals.map((v, i) => (carded[i] ? Math.max(0, had[i]) : v));
    sections.push([FORFEIT, [[isRecord ? 'Forfeits the run' : 'Forfeits the match', carded.map((x, i) => (x ? 0 - earned[i] : 0))]]]);
  }
  const cards = columns.map((a, i) => cardRows(hud.cards.filter((x) => x.alliance === a), carded[i], hud.cardCounts?.[a].yellow));
  const colours = cards.flat().map((x) => x.colour);
  const groups = sheetGroups(sections);
  const totals = runningTotals(groups.filter((g) => g.label !== FORFEIT), earned);

  // ---- what it is called
  const season = seasonFor(hud.game).name;
  const format = rosters.red.length && rosters.blue.length ? ` ${rosters.red.length}V${rosters.blue.length}` : '';
  // `canRematch` (no session) is what makes a run solo practice, bots or not
  const modeLabel = isRecord
    ? `${rosters[own].length > 1 ? 'DUO' : 'SOLO'} RECORD RUN`
    : canRematch
      ? 'SOLO PRACTICE'
      : `${ranked ? 'RANKED' : lanActive() ? 'LAN' : 'CUSTOM'}${format}`;
  const lead: Alliance | 'tie' = single ? own : final ? winner : 'tie';
  const wins = !single && lead !== 'tie';
  const before = single && !isRecord && practiceRun ? practiceBestBefore(practiceRun.replay) : null;
  const beaten = final && before !== null && netScore > before;
  const banner = isRecord ? recordBanner(recordResult) : { text: beaten ? 'PERSONAL BEST' : '' };
  /** the words a run earned, over FINAL SCORE. A plain placing is not one: it is on the line under the names */
  const best = banner.tone === 'quiet' ? '' : banner.text;
  const gold = banner.tone === 'gold';
  const plain = !final ? 'NO FINAL SCORE' : earned[0] ? 'FINAL SCORE' : 'MATCH OVER';

  // ---- the reveal
  const adRoom = useResultsAd() && !isRecord;
  const { yellowMs, redMs } = cardBeats(colours, canRematch);
  /** decided on the first frame and never again: results that have been seen are not taken away */
  const [play] = useState(
    () =>
      final &&
      !!run &&
      !revealed.has(run) &&
      !(returnAt !== null && returnAt - Date.now() < REVEAL_ROOM_MS + yellowMs + redMs) &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const [live, setLive] = useState(!play);
  /** the verdict is up: what it is about may be said */
  const [open, setOpen] = useState(!play);
  const [said, setSaid] = useState(false);
  useEffect(() => {
    if (run && final) revealed.add(run);
  }, [run, final]);
  useEffect(() => {
    if (open) setSaid(true);
  }, [open]);
  const facts = {
    // the server is still ranking this run: worth a short wait before the reveal decides
    pending: isRecord && !recordResult && signedIn && appChannel() !== 'alpha',
    best: best ? (gold ? ('wr' as const) : ('pb' as const)) : null,
  };
  const now = useRef(facts);
  now.current = facts;
  const viewer = hud.spectator ? null : own;
  const reveal = useRef<RevealHandle | null>(null);
  // before paint, so the first frame already has everything in its opening place
  useLayoutEffect(() => {
    if (!play || !stageRef.current) return;
    const h = playReveal(stageRef.current, {
      totals,
      finals,
      winner: single ? null : winner,
      lead: single ? own : winner === 'tie' ? 'red' : winner,
      won: winner === 'tie' ? null : viewer === null || viewer === winner,
      brisk: canRematch,
      cards: colours,
      run: () => now.current,
      bus: revealBus?.() ?? null,
      onVerdict: () => setOpen(true),
      onRest: () => {
        setOpen(true);
        setLive(true);
      },
    });
    reveal.current = h;
    return h.off;
    // one per mount: what changes underneath it is read through `now`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const cover = useRef(onCover);
  cover.current = onCover;
  useEffect(() => cover.current?.({ drawn: false, revealing: !live }), [live]);
  useEffect(() => () => cover.current?.({ drawn: true, revealing: false }), []);
  // THE ACTIONS ARE NOBODY'S TO PRESS until they are up, and then focus is on the next step
  const bar = useRef<HTMLElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  const skip = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    stageRef.current?.querySelectorAll('.rv-bar, .rv-col, .rv-side').forEach((e) => e.toggleAttribute('inert', !live));
  }, [live, stageRef]);
  useEffect(() => {
    if (!live) return skip.current?.focus({ preventScroll: true });
    const row = actions.current;
    const target = row?.querySelector<HTMLButtonElement>('button.primary') ?? row?.querySelector('button') ?? bar.current?.querySelector('button');
    target?.focus({ preventScroll: true });
    // the dialog's own first focus may have been a link at the foot of a phone's table
    stageRef.current?.querySelector('.rv-mid')?.scrollTo(0, 0);
  }, [live, stageRef]);

  const primary = primaryAction({
    queue: !isRecord && !!onQueueAgain,
    lobby: !isRecord && !!onBackToLobby,
    rematch: canRematch || (isRecord && !!onRunAgain),
    vote: !!rematchVote,
  });
  const returnNote = returnAt !== null && !isRecord ? `Back to the room in ${Math.max(0, Math.ceil((returnAt - Date.now()) / 1000))} s` : '';

  const first = useMemo(() => !!practiceRun && firstPracticeRun(), [practiceRun]);
  /** one next step, after the first match and never again */
  const next = !first
    ? ''
    : moduleFor(hud.game).tutorial && !tutorialSeen(hud.game)
      ? 'New here? Try the tutorial on the Play page.'
      : itemised && penaltyPts > 20
        ? `Fouls cost you ${penaltyPts} points. Press one in the list to watch it.`
        : '';

  /** what happened to the run, and the two quiet links */
  const notes = (
    <div className="rv-notes">
      {!final && <p>Couldn’t get the final score from the server. Check Career for the result.</p>}
      {decay && <p>{decay}</p>}
      {matchResult && !isRecord && (
        <p>
          {/* A LAN MATCH WAS NOT RECORDED BY THE SERVER THAT RAN IT: a LAN box has no database.
              What happened depends on which end of the room you are: the HOST keeps it (and
              their account gets it once they are online), and a guest keeps nothing. */}
          {lanActive()
            ? lanHost
              ? signedIn
                ? 'Saved on this computer. It goes to your account next time you’re online.'
                : 'Saved on this computer. Sign in to save it to your account.'
              : 'Match over. The host keeps the replay.'
            : 'Match recorded.'}
        </p>
      )}
      {/* A practice run was not on a leaderboard and never will be, so the copy promises only
          what happened: the run is kept, and it is yours to watch. */}
      {practiceRun && !matchResult && (
        <p>{signedIn ? 'Saved to your practice replays.' : 'Saved on this device. Sign in to keep it on your account.'}</p>
      )}
      {next && <p>{next}</p>}
      {/* THE REPORTS are quiet links, not buttons in the row: rare, deliberate, and never under
          a thumb aiming for the exit. They stay mounted while their form is open. */}
      {!isRecord && (onReport || onReportScore) && (
        <div className="rv-reports">
          {onReport && reportable && reportable.length > 0 && (
            <button ref={reportBtn} className="ds-linkbtn" aria-expanded={reporting === 'player'} onClick={() => setReporting('player')}>
              Report a player
            </button>
          )}
          {/* ...and the SCORE itself: the score is the server's arithmetic, so a wrong one is
              nobody's misconduct and must not ask the reporter to name a culprit. Only on a
              match that actually scored. */}
          {onReportScore && matchResult && !scoreReported && (
            <button ref={scoreBtn} className="ds-linkbtn" aria-expanded={reporting === 'score'} onClick={() => setReporting('score')}>
              Report a misscore
            </button>
          )}
          {/* the link is gone once the claim is filed (one per match), so the confirmation
              takes the focus it would otherwise drop */}
          {scoreReported && (
            <p ref={scoreDone} tabIndex={-1} role="status">
              Misscore reported. A moderator will check the replay.
            </p>
          )}
        </div>
      )}
    </div>
  );

  /** what is on one panel. `words` is the line over the number; a world record's gold carries its own. */
  const lock = (a: Alliance, i: number, words: JSX.Element): JSX.Element => (
    <div className="rv-lock">
      <div className="rv-top">
        <div className="rv-word">{words}</div>
        <Total value={shown[i]} />
      </div>
      {cards[i].length > 0 && (
        <ul className="rv-cards" style={{ '--cards': cards[i].length } as CSSProperties}>
          {cards[i].map((x, n) => (
            <li key={`${x.colour} ${x.who} ${n}`} className={`rv-card ${x.colour}`}>
              <i className="rv-face" data-f aria-hidden="true" />
              <span className="rv-card-text" data-f>
                <b>{x.what}</b>
                {(x.who || x.rule) && (
                  <span className="rv-card-by">
                    {x.who && <span>{x.who}</span>}
                    {x.rule && <span>{x.rule}</span>}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      <Seats roster={rosters[a]} ranked={ranked} show={open} still={!play} note={eloNote} />
      {isRecord && <RecordStanding info={recordResult} signedIn={signedIn} onSignIn={onSignIn} />}
      {beaten && (
        <p className="rv-standing">
          {signed(netScore - (before ?? 0))} over your best
        </p>
      )}
    </div>
  );
  const role = (a: Alliance): string => (single || lead === a ? 'win' : lead === 'tie' ? 'even' : 'lose');
  /** a nought, or no score at all, does not get the light */
  const lit = final && !(single && finals[0] === 0) && lead !== 'tie' ? ' lit' : final && !single && lead === 'tie' ? ' lit tie' : '';
  const place = { '--n-max': Math.max(...shown.map(digits), ...totals.flat().map((v) => String(v).length)) } as CSSProperties;

  return (
    <div
      className={`rv lead-${lead}${play ? '' : ' still'}${single ? ' single' : ''}${lit}${open ? ' open' : ''}${best && open ? ' best' : ''}${adRoom ? ' with-ad' : ''}${rosters.red.length > 1 || rosters.blue.length > 1 ? ' duo' : ''}${ranked ? ' ranked' : ''}`}
      data-phase={live ? 'rest' : 'reveal'}
      data-at="rest"
      ref={stageRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={isRecord ? 'Run results' : 'Match results'}
      style={place}
    >
      {/* THE OUTCOME, said once (06-19). Mounted empty from the start: a live region has to
          exist before the text lands in it, or the text is not announced. */}
      <p className="ds-sr" aria-live="polite">
        {!said
          ? ''
          : !final
            ? 'No final score'
            : single
              ? `${best ? `${best[0]}${best.slice(1).toLowerCase()}. ` : ''}${isRecord ? 'Net score' : 'Final score'} ${finals[0]}`
              : winner === 'tie'
                ? `Tie, ${redFinal} to ${blueFinal}`
                : `${ALLIANCE_NAME[winner]} wins ${Math.max(redFinal, blueFinal)} to ${Math.min(redFinal, blueFinal)}`}
        {said && columns.map((a, i) => cards[i].map((x) => `. ${ALLIANCE_NAME[a]}: ${[x.what, x.who, x.rule].filter(Boolean).join(', ')}`))}
      </p>
      <div className="rv-scrim" />

      <div className="rv-col">
        <div className="rv-mid" style={{ '--rows': sheetHeight(groups), '--dg': wideOf(groups.filter((g) => g.label !== FORFEIT)) } as CSSProperties}>
          <p className="rv-mode">
            <span>{modeLabel}</span>
            <span>{season}</span>
          </p>
          {final && lead === 'tie' && (
            <h2 className="rv-tie">
              <span>TIE</span>
            </h2>
          )}
          {final ? <Sheet groups={groups} columns={columns} onCall={onCall} /> : !single && <h2 className="rv-none">No final score</h2>}
          {narrow && notes}
          {/* AFTER the notes in the tab order, and its box is held from the first frame */}
          {adRoom && <div className="rv-ad">{live && <ResultsAd />}</div>}
        </div>
      </div>

      {columns.map((a, i) => (
        <div key={a} className={`rv-half ${a} ${role(a)}`}>
          <div className="rv-panel" aria-hidden="true">
            <i className="rv-fill" />
            <i className="rv-shade" />
            <i className="rv-flash" />
          </div>
          <section
            className="rv-side"
            aria-label={`${ALLIANCE_NAME[a]} alliance`}
            style={{ '--n-own': digits(shown[i]), ...ink(wins ? `${ALLIANCE_NAME[a].toUpperCase()} WINS` : best && !gold ? best : single ? 'PERSONAL BEST' : 'BLUE WINS') } as CSSProperties}
          >
            {lock(
              a,
              i,
              single ? (
                <h2 className="rv-swap" data-f>
                  <span>{plain}</span>
                  {best && !gold && <span>{best}</span>}
                </h2>
              ) : (
                <h2 data-f>
                  {ALLIANCE_NAME[a].toUpperCase()}
                  {lead === a && (
                    <span className="rv-mask">
                      <span className="rv-wins">WINS</span>
                    </span>
                  )}
                </h2>
              ),
            )}
          </section>
          {gold && (
            <div className="rv-gold">
              <div className="rv-gold-in">
                <section className="rv-side" aria-label="World record" style={{ '--n-own': digits(shown[i]), ...ink(best) } as CSSProperties}>
                  {lock(a, i, <h2>{best}</h2>)}
                </section>
              </div>
            </div>
          )}
        </div>
      ))}

      {!live && (
        <div className="rv-corner">
          {/* what must not be hidden while this is up: the room going back by itself, a rematch vote */}
          {returnNote && <span>{returnNote}</span>}
          {rematchVote && rematchVote.votes > 0 && (
            <span>
              REMATCH {rematchVote.votes}/{rematchVote.need}
            </span>
          )}
          <button type="button" ref={skip} onClick={() => reveal.current?.skip()}>
            SKIP
          </button>
        </div>
      )}

      <footer className="rv-bar" ref={bar}>
        {/* ⚠️ MENU IS ON EVERY BOARD, and alone on the left so nothing that lands later moves it: the final
            score may never come (`lost`), and a tablet has no Escape. */}
        <div className="overlay-buttons">
          <button className="secondary" onClick={onExit}>
            MENU
          </button>
        </div>
        <div className="rv-info">
          {/* THE ROOM GOES BACK BY ITSELF (`'rooms3'`): everybody is told when, so nobody reads
              MENU as the only way out. Re-read on every HUD render, so it counts down. */}
          {returnNote && <p className="rv-return">{returnNote}</p>}
          {!narrow && notes}
        </div>
        {/* THE NEXT STEP, primary rightmost (ui-standard §6) */}
        <div className="overlay-buttons rv-actions" ref={actions}>
          {onWatchReplay && run && (
            <button className="secondary" onClick={() => onWatchReplay(run.replay)}>
              WATCH REPLAY
            </button>
          )}
          {final && rematchVote && <RematchVote vote={rematchVote} onToggle={onRematchVote} primary={primary === 'vote'} unrated={ranked} />}
          {/* REMATCH plays these same people on these same sides. This re-opens the room, so the
              next game is built from whoever is in it then. */}
          {final && onBackToLobby && !isRecord && (
            <button className={rank(primary === 'lobby')} onClick={onBackToLobby}>
              BACK TO ROOM
            </button>
          )}
          {final && (canRematch || (isRecord && onRunAgain)) && (
            <button className={rank(primary === 'rematch')} onClick={isRecord ? (onRunAgain ?? onRematch) : onRematch}>
              {single ? 'RUN AGAIN' : 'REMATCH'}
            </button>
          )}
          {/* finds NEW opponents without going out to the menu and back in through Play */}
          {final && onQueueAgain && !isRecord && (
            <button className={rank(primary === 'queue')} onClick={onQueueAgain}>
              QUEUE AGAIN
            </button>
          )}
        </div>
      </footer>

      {reporting === 'score' && onReportScore && (
        <ScoreReportDialog
          onSubmit={(detail) => {
            onReportScore(detail);
            setScoreReported(true);
            setReporting(null);
          }}
          onClose={() => {
            setReporting(null);
            scoreBtn.current?.focus();
          }}
        />
      )}
      {reporting === 'player' && onReport && reportable && (
        <ReportDialog
          // an import is read off the match's own setups (`isImportedSpec`): that is what the
          // "Offensive robot picture or model" reason is offered against
          drivers={reportable.map((d) => ({
            ...d,
            imported: d.imported ?? isImportedSpec(setups.find((s) => s.id === d.robotId)?.spec),
          }))}
          onSubmit={(rid, reason, detail) => onReport(rid, reason, detail)}
          onClose={() => {
            setReporting(null);
            reportBtn.current?.focus();
          }}
        />
      )}
    </div>
  );
}

/**
 * The line under the names on a record run: the category and the placing, or why there is none yet.
 *
 * Null info ⇒ the run is still being scored, or the build does not persist, or it was
 * anonymous (anonymous runs are never persisted, so no rank will ever exist).
 */
function RecordStanding({
  info,
  signedIn,
  onSignIn,
}: {
  info: RecordRankInfo | null;
  signedIn: boolean;
  /** opens the account screen. Optional, so a caller that cannot navigate still renders — it
   *  just gets the sentence without the offer, rather than an arrow pointing at nothing. */
  onSignIn?: () => void;
}) {
  const offer = !info && !signedIn && onSignIn && appChannel() !== 'alpha';
  return (
    <div className="rv-standing">
      {info ? (
        <>
          <span>
            {info.mode === 'duo' ? 'Duo' : 'Solo'} {prettyDrivetrain(info.drivetrain)}
          </span>
          <span>
            #{info.rank} of {info.total}
          </span>
        </>
      ) : offer ? (
        // ⚠️ A BUTTON, not a sentence with an arrow stuck on the end: a signed-out player could read
        // the offer and had no way at all to take it from this screen
        <button className="ds-linkbtn" onClick={onSignIn}>
          Sign in to save this run
        </button>
      ) : appChannel() === 'alpha' ? (
        // alpha builds are not persisted server-side (no recordResult ever arrives) —
        // don't leave a signed-in player spinning on "Saving…"
        'Not saved on this test build.'
      ) : signedIn ? (
        'Saving your run…'
      ) : (
        'Sign in next time to save a run to the leaderboard.'
      )}
    </div>
  );
}
