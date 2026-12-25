import { useEffect, useRef, useState } from 'react';
import type { HudSnapshot, EloResultRow } from '../game';
import { appChannel, lanActive } from '../net/env';
import { PTS_FOUL_MINOR, PTS_FOUL_MAJOR } from '../config';
import { ResultsAd, useResultsAd } from './AdSlot';
import { ReportDialog } from './ReportDialog';
import { ScoreReportDialog } from './ScoreReportDialog';
import { isImportedSpec } from '../net/imported';
import type { MatchResultInfo } from '../net/session';
import type { MatchDriver, RecordRankInfo, StaffRole } from '../net/protocol';
import type { Replay, ReplayResult } from '../sim/replay';
import type { RobotSetup } from '../sim/spawn';
import { moduleFor } from '../games';
import { recordBanner } from './recordBanner';
import { DRIVETRAIN_LABELS } from './labelData';
import type { ResultBanner } from './recordBanner';
import { seasonFor } from '../seasons';
import { SupporterBadge } from './SupporterBadge';
import { Marquee } from './Marquee';
import { useDialog } from './useDialog';
import type { Alliance, ScoreBreakdown } from '../types';

/**
 * THE RESULTS SCREEN: a full-screen SCORE SHEET in the app's own language (redesigned 2026-12-25,
 * owner: "the ugly final result screen"). It was a fixed-dark broadcast board: two full-height
 * alliance slabs, mostly empty, with the breakdown between them and the actions under it.
 *
 * Reading order, and it is the same on every board (solo, record, versus, ranked, LAN):
 *   1. the outcome, as the page title ("Blue wins"), over the SCORE CARD: one half per alliance in
 *      its chip fill, the total as the largest thing on the screen, the drivers and their ratings;
 *   2. WHERE THE POINTS CAME FROM: one table, a group per section, zeros muted, a total at the foot;
 *   3. what happened to the run (saved, rating pending, forfeit, back to the room) on one quiet line;
 *   4. the actions, one primary, rightmost.
 *
 * EVERYTHING THEMES except the alliance fills: ground `--ds-bg`, cards `--ds-panel`.
 *
 * NOTHING MOVES WHEN THE SCORE LANDS. The sheet is laid out whole from the first frame, wait
 * included: the seats come from `setups` (the live match) until the finished replay's own arrive,
 * scores and values are dashes, and an action that is not there yet holds its place, invisible.
 *
 * `GameView` owns the call site.
 */

// the shared builder labels ("X-drive", 07-21), plus the duo board's mixed sentinel
const DRIVETRAIN_LABEL: Record<string, string> = {
  ...DRIVETRAIN_LABELS,
  // sentinel for a mixed-drivetrain duo run (overall board only, no dt-specific)
  overall: 'Mixed',
};
const prettyDrivetrain = (d: string): string => DRIVETRAIN_LABEL[d] ?? d;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** count an integer from `from` to `target` over `duration` ms once `active` flips true
 * (ease-out cubic). A reduced-motion viewer gets the target immediately rather than a
 * faster version of the same animation — capping duration alone would still be motion,
 * just shorter (see CLAUDE.md's gotcha). */
function useCountUp(target: number, active: boolean, duration = 900, from = 0): number {
  const [val, setVal] = useState(from);
  useEffect(() => {
    if (!active) {
      setVal(from);
      return;
    }
    if (prefersReducedMotion()) {
      setVal(target);
      return;
    }
    let raf = 0;
    let t0 = 0;
    const tick = (t: number): void => {
      if (!t0) t0 = t;
      const p = Math.min(1, (t - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setVal(Math.round(from + (target - from) * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, active, duration, from]);
  return active ? val : from;
}

/** the count-up's own length for one breakdown value (`RowVal`). */
const ROWVAL_MS = 350;

/**
 * THE CASCADE BEAT: the stagger restarts at each SECTION, which is what makes a section read as one.
 * Worst case today is BIOBUZZ's PENALTIES at section 5: 5·110 + 55 = 605 ms, inside the `rows` phase.
 */
const rowDelay = (section: number, row: number): number => section * 110 + (row + 1) * 55;

/** a single breakdown VALUE, counting up on its own row's beat once `run` flips true. Before that it
 * is a dash, not a 0: an unscored row and an unrevealed one are different facts. */
function RowVal({ value, run, delay }: { value: number; run: boolean; delay: number }) {
  const [go, setGo] = useState(false);
  useEffect(() => {
    if (!run) {
      setGo(false);
      return;
    }
    // a reduced-motion viewer gets the value at once. The stagger is motion too, and waiting
    // out half a second of zeros is the same animation played slower — the trap the
    // `prefersReducedMotion` branch in `useCountUp` already documents.
    if (prefersReducedMotion()) {
      setGo(true);
      return;
    }
    const start = window.setTimeout(() => setGo(true), delay);
    return () => window.clearTimeout(start);
  }, [run, delay]);
  const shown = useCountUp(value, go, ROWVAL_MS);
  return <>{go ? shown : '–'}</>;
}

/**
 * THE REVEAL, once `revealed` flips true (the instant the sim's own `match_result` whoosh plays, see
 * `GameController`'s settle clock, so the sound and the reveal stay one moment):
 *
 *   rows (900ms)   the breakdown counts up, section by section
 *   totals (800ms) the totals count up; the title and the winner's tag land
 *   done           ratings, notes and the other actions fade in; focus lands on the primary
 *
 * `skip()` (click, Enter or Space) jumps straight to `done`. Reduced motion goes there at once.
 */
type Phase = 'wait' | 'rows' | 'totals' | 'done';
const PHASE_MS: Record<'rows' | 'totals', number> = { rows: 900, totals: 800 };
const PHASE_ORDER: readonly Phase[] = ['rows', 'totals', 'done'];
/** a stage click only does something while the sequence is RUNNING (`skip` is a no-op at
 * `wait` and `done`), so only then does the stage wear `cursor: pointer` (design review 06-23). */
const skippable = (p: Phase): boolean => p !== 'wait' && p !== 'done';

function usePhase(revealed: boolean): { phase: Phase; skip: () => void } {
  const [phase, setPhase] = useState<Phase>('wait');
  const timers = useRef<number[]>([]);

  const clearTimers = (): void => {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
  };

  useEffect(() => {
    clearTimers();
    if (!revealed) {
      setPhase('wait');
      return clearTimers;
    }
    if (prefersReducedMotion()) {
      setPhase('done');
      return clearTimers;
    }
    setPhase('rows');
    let t = 0;
    for (let i = 1; i < PHASE_ORDER.length; i++) {
      t += PHASE_MS[PHASE_ORDER[i - 1] as keyof typeof PHASE_MS];
      const next = PHASE_ORDER[i];
      timers.current.push(window.setTimeout(() => setPhase(next), t));
    }
    return clearTimers;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealed]);

  const skip = (): void => {
    clearTimers();
    setPhase((p) => (p === 'wait' ? p : 'done'));
  };

  // Enter / Space skip the sequence — Escape is left alone: it is already the app-wide
  // menu/exit key (GameController's global handler), and overloading it here would fight
  // that convention instead of extending it. A click anywhere on the stage also skips
  // (wired on the root element itself, not here).
  useEffect(() => {
    if (phase === 'wait' || phase === 'done') return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
        e.preventDefault();
        skip();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  return { phase, skip };
}

/** one driver's roster row: name, "YOU" marker, drivetrain, and (ranked, once `done`) the
 * ELO delta. Built from the match's own recorded `RobotSetup`s (`Replay.setups`), not a
 * second roster the server sends separately — a replay already has to carry this to be
 * reproducible, so it is the one source both this screen and a later replay viewer agree on. */
interface RosterEntry {
  robotId: number;
  name: string;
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
        name: s.spec.name || `Driver ${s.id}`,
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

function RosterList({ roster, showElo, eloLanded }: { roster: readonly RosterEntry[]; showElo: boolean; eloLanded: boolean }) {
  return (
    <ul className="resx-roster">
      {roster.map((p) => (
        <li key={p.robotId} className="resx-roster-row">
          <span className="resx-roster-name">
            <Marquee text={p.name} />
            {/* A SIBLING of the clip, never inside it: `Marquee` MEASURES its text against the clip.
                Status disc ONLY here, no worn badges: see the note in styles.css beside
                `.resx-roster-name`. */}
            <SupporterBadge supporter={p.supporter} role={p.role} />
            {p.isLocal && <span className="resx-you">YOU</span>}
          </span>
          {/* always a line, so the two halves' rows stay level when only one side has numbers */}
          <span className="resx-roster-meta">
            <span>{p.teamNumber || ''}</span>
            {showElo && (
              <span className={`resx-elo${eloLanded && p.elo ? ' in' : ''}`}>
                {p.elo ? (
                  <>
                    {Math.round(p.elo.after)}{' '}
                    <b>
                      <span aria-hidden="true">{p.elo.after >= p.elo.before ? '▲' : '▼'}</span>
                      <span className="ds-sr">{p.elo.after >= p.elo.before ? 'up' : 'down'} </span>
                      {Math.abs(p.elo.after - p.elo.before)}
                    </b>
                  </>
                ) : null}
              </span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** one section of the breakdown: its rows are `[label, one value per column]` */
type Section = readonly [string, readonly (readonly [string, readonly number[]])[]];

/**
 * WHERE THE POINTS CAME FROM: one table for every board. The section is a ROW GROUP down the left,
 * not a heading row over its rows, so BIOBUZZ is nine lines and not fifteen and one column fits
 * every window this app supports. A value column per alliance, and one on a solo or record run.
 *
 * ⚠️ ONE `<tbody key={title}>` PER SECTION: it keeps `key={label}` unique (BIOBUZZ has Park twice)
 * and it draws the rule between sections.
 */
function BreakdownTable({
  sections,
  columns,
  totals,
  totalLabel,
  rowsActive,
  totalsActive,
}: {
  sections: readonly Section[];
  columns: readonly Alliance[];
  totals: readonly number[];
  totalLabel: string;
  rowsActive: boolean;
  totalsActive: boolean;
}) {
  return (
    <section className="resx-detail" aria-label="Score breakdown">
      <table className="resx-breakdown">
        <thead>
          <tr>
            <th className="resx-detail-title" colSpan={2} scope="col">
              Points
            </th>
            {columns.map((a) => (
              <th key={a} className="resx-val" scope="col">
                <span className={`resx-col ${a}`}>{ALLIANCE_NAME[a]}</span>
              </th>
            ))}
          </tr>
        </thead>
        {sections.map(([title, rows], s) => (
          <tbody key={title}>
            {rows.map(([label, values], r) => (
              <tr key={label}>
                {r === 0 && (
                  <th className="resx-section" rowSpan={rows.length} scope="rowgroup">
                    {title}
                  </th>
                )}
                <td className="resx-cat">{label}</td>
                {values.map((v, i) => (
                  <td key={columns[i]} className={`resx-val${v === 0 || !rowsActive ? ' zero' : ''}`}>
                    <RowVal value={v} run={rowsActive} delay={rowDelay(s, r)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        ))}
        <tfoot>
          <tr>
            <th className="resx-sum" colSpan={2} scope="row">
              {totalLabel}
            </th>
            {totals.map((v, i) => (
              <td key={columns[i]} className="resx-val">
                {totalsActive ? v : '–'}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
    </section>
  );
}

/** one side of a VERSUS board: the winner names itself, a tie names both, a carded alliance says
 *  FORFEIT, and the loser keeps the slot and prints nothing so the two halves stay on one line. */
const versusBanner = (win: boolean, tie: boolean, voided: boolean): ResultBanner =>
  voided ? { text: 'FORFEIT', tone: 'quiet' } : tie ? { text: 'TIE', tone: 'quiet' } : { text: win ? 'WINNER' : '' };

const ALLIANCE_NAME: Record<Alliance, string> = { red: 'Red', blue: 'Blue' };

/**
 * ONE HALF OF THE SCORE CARD, in its alliance's fill: what the number is, the number, who drove.
 * The tag beside the label holds its height whatever is in it (`recordBanner`: a rank can land
 * seconds after the score, or never).
 */
function AllianceHalf({
  alliance,
  phase,
  banner,
  standing,
  roster,
  showElo,
  total,
  label,
  lost,
}: {
  alliance: Alliance;
  phase: Phase;
  banner: ResultBanner;
  standing?: React.ReactNode;
  roster: readonly RosterEntry[];
  showElo: boolean;
  total: number;
  /** what the number IS. The alliance's name on a versus board; a RECORD run's is a NET score, its
   *  own penalties already subtracted, and the word is what explains the negative penalties row. */
  label: string;
  /** a decided loss: the number steps down a weight so the winner's reads first */
  lost: boolean;
}) {
  const totalsActive = phase === 'totals' || phase === 'done';
  return (
    <section className={`resx-half ${alliance}${!totalsActive ? ' pending' : lost ? ' lost' : ''}`}>
      <div className="resx-half-top">
        <h3 className="resx-side">{label}</h3>
        <span className={`resx-tag${banner.tone ? ` ${banner.tone}` : ''}${totalsActive && banner.text ? ' on' : ''}`}>
          {banner.text}
        </span>
      </div>
      <strong className="resx-total-num">{totalsActive ? total : '–'}</strong>
      {standing}
      <RosterList roster={roster} showElo={showElo} eloLanded={phase === 'done'} />
    </section>
  );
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

/** focuses the row's `.primary` action the moment it appears (phase `done`), so a
 * keyboard/switch user lands on it without hunting. It was the FIRST button, which was WATCH
 * REPLAY — not what the screen expects next. */
function useFocusPrimaryAction(show: boolean): React.RefObject<HTMLDivElement> {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!show) return;
    const row = ref.current;
    const target = row?.querySelector<HTMLButtonElement>('button.primary') ?? row?.querySelector('button');
    target?.focus({ preventScroll: true });
  }, [show]);
  return ref;
}

/** THE ONE PRIMARY in a results action row (design review 06-06): the next step this context
 * expects. Ranked → find new opponents; a custom host → back to the room; solo → play again;
 * otherwise the rematch vote. WATCH REPLAY and MENU are never it. */
type ResultsAction = 'queue' | 'lobby' | 'rematch' | 'vote' | null;
function primaryAction(o: { queue: boolean; lobby: boolean; rematch: boolean; vote: boolean }): ResultsAction {
  return o.queue ? 'queue' : o.lobby ? 'lobby' : o.rematch ? 'rematch' : o.vote ? 'vote' : null;
}
const rank = (on: boolean): string => (on ? 'primary' : 'secondary');

/** final match results — a full-screen RED | BLUE broadcast board, like the FTC audience
 * display. Foul rows show the fouls each alliance COMMITTED (its own count) — the POINTS
 * for those go to the OPPONENT's total (see the footnote), so a foul always benefits the
 * fouled alliance. */
export function Results({
  hud,
  final,
  lost,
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
  recordRun = false,
}: {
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
  onWatchReplay?: (replay: Replay) => void;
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
  /** a RECORD run, said before the result can say it, so the wait is already the right sheet */
  recordRun?: boolean;
}) {
  const [reporting, setReporting] = useState(false);
  const [scoreReporting, setScoreReporting] = useState(false);
  const [scoreReported, setScoreReported] = useState(false);
  // THE REPORT LINKS STAY MOUNTED while their form is open (06-03): unmounting the element
  // that had focus dropped a keyboard user on <body>. Closing a form hands focus back here.
  const reportBtn = useRef<HTMLButtonElement>(null);
  const scoreBtn = useRef<HTMLButtonElement>(null);
  const scoreDone = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (scoreReported) scoreDone.current?.focus();
  }, [scoreReported]);
  // the stage is modal (17-08). No onClose: the results are answered by a button, and
  // Escape stays free for the report forms nested inside.
  const stageRef = useDialog();
  const red = hud.alliance === 'red' ? hud.score : hud.oppScore;
  const blue = hud.alliance === 'blue' ? hud.score : hud.oppScore;
  /**
   * THE TOTALS SHOWN ARE THE SAVED ONES. Online, the server's finalized result is the score of
   * record; the HUD beside it is this client's PREDICTED world, which can run a few ticks past
   * the last snapshot. The breakdown rows still come from the HUD — the field has settled by the
   * time this reveals, so they agree — but the numbers a driver reads as "the score" are exactly
   * the numbers that were saved. Solo practice has no server, and its own world IS the result.
   */
  const saved = matchResult?.result ?? null;
  const redFinal = saved ? saved.score.red : red.total;
  const blueFinal = saved ? saved.score.blue : blue.total;
  const winner: Alliance | 'tie' =
    redFinal > blueFinal ? 'red' : blueFinal > redFinal ? 'blue' : 'tie';

  // RECORD runs are opponent-free score attacks: no winner, and the player's own
  // fouls (which are "awarded" to the empty opposing alliance) SUBTRACT from the
  // net score shown + saved.
  const isRecord = recordRun || matchResult?.kind === 'record';
  const mine = hud.score; // the player's own breakdown
  const penaltyPts = hud.oppScore.foulPoints; // points the player's fouls handed the empty opponent
  const oppAlliance: Alliance = hud.alliance === 'red' ? 'blue' : 'red';
  const netScore = saved
    ? Math.max(0, saved.score[hud.alliance] - saved.foulPoints[oppAlliance])
    : Math.max(0, mine.total - penaltyPts);

  const revealed = final;
  const adRoom = useResultsAd() && !isRecord;
  const { phase, skip } = usePhase(revealed);
  const rowsActive = phase !== 'wait';
  const totalsActive = phase === 'totals' || phase === 'done';
  const doneVisible = phase === 'done';
  // the totals count up as part of the TOTALS BEAT, not the instant the score reveals —
  // the suspense is the point (see the phase doc comment above).
  const redTotal = useCountUp(redFinal, totalsActive, 700);
  const blueTotal = useCountUp(blueFinal, totalsActive, 700);
  const netCount = useCountUp(netScore, totalsActive, 700);
  const eloNote = useEloPending(ranked, eloResults);
  const actionsRef = useFocusPrimaryAction(doneVisible);
  const primary = primaryAction({
    queue: !isRecord && !!onQueueAgain,
    lobby: !isRecord && !!onBackToLobby,
    rematch: canRematch || (isRecord && !!onRunAgain),
    vote: !!rematchVote,
  });

  // THE ROSTER, for both branches below: who actually played, pulled from the match's own
  // recorded setups rather than a second roster the server would have to send separately.
  // `Replay.setups` already has to exist for the run to be reproducible.
  const replay = matchResult?.replay ?? practiceRun?.replay ?? null;
  const setups = replay?.setups ?? liveSetups ?? [];
  const redRoster = rosterFor(setups, 'red', localRobotId, ranked ? eloResults : null, drivers);
  const blueRoster = rosterFor(setups, 'blue', localRobotId, ranked ? eloResults : null, drivers);

  const cr = hud.game === 'chain';
  const f = hud.fouls; // fouls COMMITTED by each alliance
  const ownFouls = f[hud.alliance];

  // SOLO means NOBODY TO SHOW AN OPPOSING HALF FOR, which is not the same as "no session": a practice
  // with AI seats has a real opponent, a real score and a real winner. `rosterFor` drops `passive`
  // setups, so a practice dummy is absent from the roster and a bot is not.
  const solo = !isRecord && canRematch && (redRoster.length === 0 || blueRoster.length === 0);
  const single = solo || isRecord;
  const columns: readonly Alliance[] = single ? [hud.alliance] : ['red', 'blue'];

  /** an alliance-relative pair, in column order */
  const pair = (mine2: number, opp2: number): readonly number[] =>
    single ? [mine2] : hud.alliance === 'red' ? [mine2, opp2] : [opp2, mine2];
  const val = (label: string, get: (s: ScoreBreakdown) => number): readonly [string, readonly number[]] => [
    label,
    pair(get(hud.score), get(hud.oppScore)),
  ];

  // THE BREAKDOWN: the game's own through the module slot (its rows are `[label, mine, opp]`), Chain
  // Reaction's, or DECODE's. A record run's own fouls SUBTRACT, so it prints them as a negative row;
  // on every other board they are points awarded to the other alliance.
  const own = moduleFor(hud.game).resultsRows;
  const recordFouls: Section = [
    'PENALTIES',
    [[`Fouls (${ownFouls.minor} minor, ${ownFouls.major} major)`, [penaltyPts > 0 ? -penaltyPts : 0]]],
  ];
  const c = hud.chain;
  const sections: readonly Section[] = own
    ? (own(hud) ?? []).map(([title, rows]): Section => [title, rows.map(([label, m, o]) => [label, pair(m, o)] as const)])
    : cr
      ? c
        ? [
            ['SCORING', [['Particles ×mult', pair(c.particlePts, c.oppParticlePts)]]],
            [
              'RING STAND / PARK',
              [
                [
                  'Descend / Ascend / Park',
                  pair(
                    hud.score.total - c.particlePts - c.foulPts,
                    hud.oppScore.total - c.oppParticlePts - c.oppFoulPts,
                  ),
                ],
              ],
            ],
            isRecord ? recordFouls : ['PENALTIES', [['Fouls awarded', pair(c.foulPts, c.oppFoulPts)]]],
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
          isRecord
            ? recordFouls
            : [
                // penalty POINTS awarded to each alliance (from the OPPONENT's fouls), not counts, so
                // the breakdown reconciles with each total
                'PENALTIES',
                [
                  ['Minor', pair(f[oppAlliance].minor * PTS_FOUL_MINOR, ownFouls.minor * PTS_FOUL_MINOR)],
                  ['Major', pair(f[oppAlliance].major * PTS_FOUL_MAJOR, ownFouls.major * PTS_FOUL_MAJOR)],
                ],
              ],
        ];

  const season = seasonFor(hud.game).name;
  const format = redRoster.length && blueRoster.length ? ` ${redRoster.length}V${blueRoster.length}` : '';
  // the EYEBROW asks a different question from the layout: `canRematch` (no session) is what
  // makes a run solo practice, bots or not. A practice run against a bot is still practice.
  const runRoster = hud.alliance === 'red' ? redRoster : blueRoster;
  const modeLabel = isRecord
    ? `${runRoster.length > 1 ? 'DUO' : 'SOLO'} RECORD RUN`
    : canRematch
      ? 'SOLO PRACTICE'
      : `${ranked ? 'RANKED' : lanActive() ? 'LAN' : 'CUSTOM'}${format}`;

  const verdict = single
    ? isRecord
      ? 'Run complete'
      : 'Match complete'
    : winner === 'tie'
      ? 'Tie'
      : `${ALLIANCE_NAME[winner]} wins`;
  const headline = lost && !revealed ? 'No final score' : totalsActive ? verdict : revealed ? 'Final score' : 'Field settling…';
  const run = matchResult ?? practiceRun;

  const half = (alliance: Alliance): JSX.Element => {
    const s = alliance === 'red' ? red : blue;
    return (
      <AllianceHalf
        key={alliance}
        alliance={alliance}
        phase={phase}
        banner={
          isRecord
            ? recordBanner(recordResult)
            : versusBanner(!single && winner === alliance, !single && winner === 'tie', !!s.voided)
        }
        standing={isRecord ? <RecordStanding info={recordResult} signedIn={signedIn} onSignIn={onSignIn} /> : null}
        roster={alliance === 'red' ? redRoster : blueRoster}
        showElo={ranked}
        total={isRecord ? netCount : alliance === 'red' ? redTotal : blueTotal}
        label={isRecord ? (cr ? 'Total' : 'Net score') : single ? `${ALLIANCE_NAME[alliance]} alliance` : ALLIANCE_NAME[alliance]}
        lost={!single && winner !== 'tie' && winner !== alliance}
      />
    );
  };

  return (
    <div
      className={`resx-stage${skippable(phase) ? ' skippable' : ''}${adRoom ? ' with-ad' : ''}`}
      onClick={skip}
      ref={stageRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={isRecord ? 'Run results' : 'Match results'}
    >
      {/* THE OUTCOME, said once (06-19). Mounted empty from the start: a live region has to
          exist before the text lands in it, or the text is not announced. */}
      <p className="ds-sr" aria-live="polite">
        {doneVisible
          ? isRecord
            ? `${cr ? 'Total' : 'Net score'} ${netScore}`
            : single
              ? `Final score ${hud.alliance === 'red' ? redFinal : blueFinal}`
              : winner === 'tie'
                ? `Tie, ${redFinal} to ${blueFinal}`
                : `${verdict} ${Math.max(redFinal, blueFinal)} to ${Math.min(redFinal, blueFinal)}`
          : ''}
      </p>
      <div className={`resx-sheet${single ? ' single' : Math.max(redFinal, blueFinal) > 999 ? ' long' : ''}`}>
        <header className="resx-head">
          <p className="resx-eyebrow">
            <span>{modeLabel}</span>
            <span>{season}</span>
          </p>
          {/* keyed on the words, so a new headline fades in where the old one stood */}
          <h2 className="resx-title" key={headline}>
            {headline}
          </h2>
        </header>
        <div className="resx-board">{columns.map(half)}</div>
        <BreakdownTable
          sections={sections}
          columns={columns}
          totals={isRecord ? [netScore] : columns.map((a) => (a === 'red' ? redFinal : blueFinal))}
          totalLabel={isRecord && !cr ? 'Net score' : 'Total'}
          rowsActive={rowsActive}
          totalsActive={totalsActive}
        />
        <footer className="resx-foot">
          {/* ⚠️ MENU IS LIVE FROM THE FIRST FRAME, and alone on the left so nothing that lands later moves
              it: the final score can take `MATCH_SETTLE_MAX_S`, or never come (`lost`), and a tablet has
              no Escape. */}
          <div className="overlay-buttons" onClick={(e) => e.stopPropagation()}>
            <button className="secondary" onClick={onExit}>
              MENU
            </button>
          </div>
          <div className={`resx-notes${doneVisible || (lost && !revealed) ? ' in' : ''}`}>
            {lost && !revealed && (
              <p className="resx-note">Couldn’t get the final score from the server. Check Career for the result.</p>
            )}
            {/* A VOIDED total is 0 with a full breakdown beside it, which reads as a bug unless
                the reason is stated. */}
            {!isRecord && (red.voided || blue.voided) && (
              <p className="resx-void">
                {red.voided && blue.voided
                  ? 'Red cards. Both alliances forfeit the match.'
                  : `Red card. The ${red.voided ? 'red' : 'blue'} alliance forfeits the match.`}{' '}
                Points are shown but do not count.
              </p>
            )}
            {eloNote && <p className="resx-note">{eloNote}</p>}
            {matchResult && !isRecord && (
              <p className="resx-note">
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
              <p className="resx-note">
                {signedIn ? 'Saved to your practice replays.' : 'Saved on this device. Sign in to keep it on your account.'}
              </p>
            )}
            {/* THE ROOM GOES BACK BY ITSELF (`'rooms3'`): everybody is told when, so nobody reads
                MENU as the only way out. Re-read on every HUD render, so it counts down. */}
            {returnAt !== null && !isRecord && (
              <p className="resx-note">Back to the room in {Math.max(0, Math.ceil((returnAt - Date.now()) / 1000))} s</p>
            )}
            {/* THE REPORTS are quiet links, not buttons in the row: rare, deliberate, and never under
                a thumb aiming for the exit. They stay mounted while their form is open. */}
            {!isRecord && (
              <div className="resx-reports">
                {onReport && reportable && reportable.length > 0 && (
                  <button
                    ref={reportBtn}
                    className="ds-linkbtn results-report"
                    aria-expanded={reporting}
                    onClick={(e) => {
                      e.stopPropagation();
                      setReporting((v) => !v);
                    }}
                  >
                    Report a player
                  </button>
                )}
                {/* ...and the SCORE itself: the score is the server's arithmetic, so a wrong one is
                    nobody's misconduct and must not ask the reporter to name a culprit. Only on a
                    match that actually scored. */}
                {onReportScore && matchResult && !scoreReported && (
                  <button
                    ref={scoreBtn}
                    className="ds-linkbtn results-report"
                    aria-expanded={scoreReporting}
                    onClick={(e) => {
                      e.stopPropagation();
                      setScoreReporting((v) => !v);
                    }}
                  >
                    Report a misscore
                  </button>
                )}
                {/* the link is gone once the claim is filed (one per match), so the confirmation
                    takes the focus it would otherwise drop */}
                {scoreReported && (
                  <p className="results-report-done" ref={scoreDone} tabIndex={-1} role="status">
                    Misscore reported. A moderator will check the replay.
                  </p>
                )}
              </div>
            )}
          </div>
          {/* THE NEXT STEP, primary rightmost (ui-standard §6). Hidden in place until `done`. */}
          <div
            className={`overlay-buttons resx-actions${doneVisible ? ' in' : ''}`}
            ref={actionsRef}
            onClick={(e) => e.stopPropagation()}
          >
            {onWatchReplay && (run || !revealed) && (
              <button className="secondary" onClick={() => run && onWatchReplay(run.replay)}>
                WATCH REPLAY
              </button>
            )}
            {rematchVote && (
              <RematchVote vote={rematchVote} onToggle={onRematchVote} primary={primary === 'vote'} unrated={ranked} />
            )}
            {/* REMATCH plays these same people on these same sides. This re-opens the room, so the
                next game is built from whoever is in it then. */}
            {onBackToLobby && !isRecord && (
              <button className={`${rank(primary === 'lobby')}`} onClick={onBackToLobby}>
                BACK TO ROOM
              </button>
            )}
            {(canRematch || (isRecord && onRunAgain)) && (
              <button
                className={`${rank(primary === 'rematch')}`}
                onClick={isRecord ? (onRunAgain ?? onRematch) : onRematch}
              >
                {single ? 'RUN AGAIN' : 'REMATCH'}
              </button>
            )}
            {/* finds NEW opponents without going out to the menu and back in through Play */}
            {onQueueAgain && !isRecord && (
              <button className={`${rank(primary === 'queue')}`} onClick={onQueueAgain}>
                QUEUE AGAIN
              </button>
            )}
          </div>
        </footer>
        {/* AFTER the actions in the tab order, and its box is held from the first frame */}
        {adRoom && <div className="resx-ad">{doneVisible && <ResultsAd />}</div>}
      </div>
      {scoreReporting && onReportScore && (
        <ScoreReportDialog
          onSubmit={(detail) => {
            onReportScore(detail);
            setScoreReported(true);
            setScoreReporting(false);
          }}
          onClose={() => {
            setScoreReporting(false);
            scoreBtn.current?.focus();
          }}
        />
      )}
      {reporting && onReport && reportable && (
        <ReportDialog
          // an import is read off the match's own setups (`isImportedSpec`): that is what the
          // "Offensive robot picture or model" reason is offered against
          drivers={reportable.map((d) => ({
            ...d,
            imported: d.imported ?? isImportedSpec(setups.find((s) => s.id === d.robotId)?.spec),
          }))}
          onSubmit={(rid, reason, detail) => onReport(rid, reason, detail)}
          onClose={() => {
            setReporting(false);
            reportBtn.current?.focus();
          }}
        />
      )}
    </div>
  );
}

/**
 * The line UNDER the banner on a record run — the one that qualifies it.
 *
 * The banner (`recordBanner`) carries the headline; this carries what the headline does not
 * say, and NEVER the same fact twice. A world record and a personal best both need their
 * category and their placing spelled out; a plain placing has no headline at all, so its rank
 * IS the banner and only the category is left down here.
 *
 * Null info ⇒ the run is still being scored, or the build does not persist, or it was
 * anonymous (anonymous runs are never persisted, so no rank will ever exist). The banner is
 * blank through all three and this line is what speaks.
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
  if (!info) {
    // alpha builds are not persisted server-side (no recordResult ever arrives) —
    // don't leave a signed-in player spinning on "Saving…"
    if (appChannel() === 'alpha') {
      return <p className="resx-standing">Not saved on this test build.</p>;
    }
    if (signedIn) return <p className="resx-standing">Saving your run…</p>;
    // ⚠️ A BUTTON, not a sentence with an arrow stuck on the end. This was a `<p>` reading
    // "… see your rank →", which promises an affordance the markup did not have: a signed-out
    // player could read the offer and had no way at all to take it from this screen. The
    // stage swallows clicks to skip the sequence, hence `stopPropagation`.
    return onSignIn ? (
      <div className="resx-standing">
      <button
        className="ds-linkbtn results-report"
        onClick={(e) => {
          e.stopPropagation();
          onSignIn();
        }}
      >
        Sign in to save this run
      </button>
      </div>
    ) : (
      <p className="resx-standing">Sign in next time to save a run to the leaderboard.</p>
    );
  }
  return (
    <p className="resx-standing">
      <span>
        {info.mode === 'duo' ? 'Duo' : 'Solo'} {prettyDrivetrain(info.drivetrain)}
      </span>
      {(info.isWR || info.isPB) && (
        <span>
          #{info.rank} of {info.total}
        </span>
      )}
    </p>
  );
}
