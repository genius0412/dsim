import { useEffect, useLayoutEffect, useRef, useState } from 'react';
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
import { practiceBestBefore } from '../net/practiceRuns';
import type { MatchAudio } from '../audio';
import type { RevealLive, RevealModel } from './revealPlan';
import { revealModule, type RevealModule } from './revealLoader';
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
 * BEFORE IT, THE REVEAL (`ScoreReveal.tsx`, 2026-12-26, owner: "Final score showing is not grand at all").
 * Three states, and each is whole:
 *   settling   the field coming to rest is what is on the screen; this is one line under it
 *   reveal     the sheet is laid out, final, unseen and inert, and the reveal plays over it onto it
 *   sheet      the resting state. Nothing on it moves after this: what lands late (a rank, a rating)
 *              has its box already
 * A match is revealed ONCE (`revealed`): coming back to its results opens on the sheet.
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
  landed,
}: {
  sections: readonly Section[];
  columns: readonly Alliance[];
  totals: readonly number[];
  totalLabel: string;
  /** false when the final score never came: every value is a dash, which is not a 0 */
  landed: boolean;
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
        {sections.map(([title, rows]) => (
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
                  <td key={columns[i]} className={`resx-val${v === 0 || !landed ? ' zero' : ''}`}>
                    {landed ? v : '–'}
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
                {landed ? v : '–'}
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
  landed,
  banner,
  standing,
  roster,
  showElo,
  total,
  label,
  lost,
}: {
  alliance: Alliance;
  /** false when the final score never came */
  landed: boolean;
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
  return (
    <section className={`resx-half ${alliance}${!landed ? ' pending' : lost ? ' lost' : ''}`}>
      <div className="resx-half-top">
        <h3 className="resx-side">{label}</h3>
        <span className={`resx-tag${banner.tone ? ` ${banner.tone}` : ''}${landed && banner.text ? ' on' : ''}`}>
          {banner.text}
        </span>
      </div>
      <strong className="resx-total-num">{landed ? total : '–'}</strong>
      {standing}
      <RosterList roster={roster} showElo={showElo} eloLanded={landed} />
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

/** focuses the row's `.primary` action the moment the sheet is live, so a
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

interface ResultsProps {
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
  /** the sound the reveal plays through; absent or null is silence */
  revealBus?: () => ReturnType<MatchAudio['revealBus']>;
  /** what of the field is left to draw, and whether a press right now is only a skip */
  onCover?: (cover: { drawn: boolean; revealing: boolean }) => void;
}

/** the results of a finished match: nothing but a line while the field settles, then `ResultsStage` */
export function Results(props: ResultsProps) {
  if (props.final || props.lost) return <ResultsStage {...props} />;
  // The field coming to rest IS the screen until the score is final (it can take `MATCH_SETTLE_MAX_S`),
  // with the HUD and its MENU live over it. This only says what is being waited for.
  return (
    <p className="resx-settling" role="status">
      Field settling
    </p>
  );
}

function ResultsStage({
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
  recordRun = false,
  revealBus,
  onCover,
}: ResultsProps) {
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

  const run = matchResult ?? practiceRun;
  const adRoom = useResultsAd() && !isRecord;
  /** decided on the first frame and never again: a sheet that has been seen is not taken away */
  const [reveal] = useState<RevealModule | null>(() =>
    final && run && !revealed.has(run) && !(returnAt !== null && returnAt - Date.now() < REVEAL_ROOM_MS) ? revealModule() : null,
  );
  const [phase, setPhase] = useState<'reveal' | 'sheet'>(reveal ? 'reveal' : 'sheet');
  /** the reveal is still fading off the live sheet */
  const [overlay, setOverlay] = useState(!!reveal);
  const [said, setSaid] = useState(false);
  const live = phase === 'sheet';
  useEffect(() => {
    if (run && final) revealed.add(run);
  }, [run, final]);
  useEffect(() => {
    if (live) setSaid(true);
  }, [live]);
  const cover = useRef(onCover);
  cover.current = onCover;
  useEffect(() => {
    cover.current?.({ drawn: false, revealing: !live });
  }, [live]);
  useEffect(() => () => cover.current?.({ drawn: true, revealing: false }), []);
  // the sheet is laid out behind the reveal, and is nobody's to press or read until it is live
  const sheetRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    sheetRef.current?.toggleAttribute('inert', !live);
  }, [live]);
  const eloNote = useEloPending(ranked, eloResults);
  // the line it had is held once the ratings land: the sheet is centred on its own height
  const eloLine = useRef(false);
  if (eloNote) eloLine.current = true;
  const actionsRef = useFocusPrimaryAction(live);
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
  const headline = final ? verdict : 'No final score';
  const finals = isRecord ? [netScore] : columns.map((a) => (a === 'red' ? redFinal : blueFinal));

  // ---- what the reveal shows, off the same sections and the same totals as the sheet
  const viewer = hud.spectator ? null : hud.alliance;
  const model = (shown: RevealModule): RevealModel => {
    const seatsOf = (r: readonly RosterEntry[]) => r.map((p) => ({ name: p.name, you: !single && p.isLocal && viewer !== null }));
    return {
      columns,
      steps: shown.revealSteps(sections, finals, columns.map((a) => !isRecord && !!(a === 'red' ? red : blue).voided)),
      finals,
      seats: { red: seatsOf(redRoster), blue: seatsOf(blueRoster) },
      winner: single ? null : winner,
      own: viewer,
      brisk: canRematch,
    };
  };
  const mineElo = ranked && viewer ? eloResults?.find((r) => r.robotId === localRobotId) : undefined;
  const before = solo && practiceRun ? practiceBestBefore(practiceRun.replay) : null;
  /** the practice mark is kept in NET points, like a record; the sheet's solo total is not net */
  const beaten = before !== null && netScore > before;
  const revealLive: RevealLive = {
    best: isRecord ? (recordResult?.isWR ? 'wr' : recordResult?.isPB ? 'pb' : null) : beaten ? 'pb' : null,
    gain: beaten && penaltyPts === 0 ? netScore - before : null,
    bestPending: isRecord && !recordResult && signedIn && appChannel() !== 'alpha',
    rating: mineElo ? { before: mineElo.before, after: mineElo.after } : null,
  };
  const returnNote = returnAt !== null && !isRecord ? `Back to the room in ${Math.max(0, Math.ceil((returnAt - Date.now()) / 1000))} s` : '';

  const half = (alliance: Alliance): JSX.Element => {
    const s = alliance === 'red' ? red : blue;
    return (
      <AllianceHalf
        key={alliance}
        alliance={alliance}
        landed={final}
        banner={
          isRecord
            ? recordBanner(recordResult)
            : single && final && beaten
              ? { text: 'PERSONAL BEST' }
              : versusBanner(!single && winner === alliance, !single && winner === 'tie', !!s.voided)
        }
        standing={isRecord ? <RecordStanding info={recordResult} signedIn={signedIn} onSignIn={onSignIn} /> : null}
        roster={alliance === 'red' ? redRoster : blueRoster}
        showElo={ranked}
        total={isRecord ? netScore : alliance === 'red' ? redFinal : blueFinal}
        label={isRecord ? (cr ? 'Total' : 'Net score') : single ? `${ALLIANCE_NAME[alliance]} alliance` : ALLIANCE_NAME[alliance]}
        lost={!single && winner !== 'tie' && winner !== alliance}
      />
    );
  };

  return (
    <div
      className={`resx-stage${live ? '' : ' revealing'}${adRoom ? ' with-ad' : ''}`}
      data-phase={phase}
      ref={stageRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={isRecord ? 'Run results' : 'Match results'}
    >
      {/* THE OUTCOME, said once (06-19). Mounted empty from the start: a live region has to
          exist before the text lands in it, or the text is not announced. */}
      <p className="ds-sr" aria-live="polite">
        {said && final
          ? isRecord
            ? `${cr ? 'Total' : 'Net score'} ${netScore}`
            : single
              ? `Final score ${hud.alliance === 'red' ? redFinal : blueFinal}`
              : winner === 'tie'
                ? `Tie, ${redFinal} to ${blueFinal}`
                : `${verdict} ${Math.max(redFinal, blueFinal)} to ${Math.min(redFinal, blueFinal)}`
          : ''}
      </p>
      <div className="resx-ground" />
      <div
        ref={sheetRef}
        className={`resx-sheet${single ? ' single' : Math.max(redFinal, blueFinal) > 999 ? ' long' : ''}`}
      >
        <header className="resx-head">
          <p className="resx-eyebrow">
            <span>{modeLabel}</span>
            <span>{season}</span>
          </p>
          <h2 className="resx-title">{headline}</h2>
        </header>
        <div className="resx-board">{columns.map(half)}</div>
        <BreakdownTable
          sections={sections}
          columns={columns}
          totals={finals}
          totalLabel={isRecord && !cr ? 'Net score' : 'Total'}
          landed={final}
        />
        <footer className="resx-foot">
          {/* ⚠️ MENU IS ON EVERY SHEET, and alone on the left so nothing that lands later moves it: the final
              score may never come (`lost`), and a tablet has no Escape. */}
          <div className="overlay-buttons">
            <button className="secondary" onClick={onExit}>
              MENU
            </button>
          </div>
          <div className="resx-notes">
            {!final && (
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
            {returnNote && <p className="resx-note">{returnNote}</p>}
            {(eloNote || eloLine.current) && <p className="resx-note">{eloNote || '\u00a0'}</p>}
            {/* THE REPORTS are quiet links, not buttons in the row: rare, deliberate, and never under
                a thumb aiming for the exit. They stay mounted while their form is open. */}
            {!isRecord && (
              <div className="resx-reports">
                {onReport && reportable && reportable.length > 0 && (
                  <button
                    ref={reportBtn}
                    className="ds-linkbtn results-report"
                    aria-expanded={reporting}
                    onClick={() => setReporting((v) => !v)}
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
                    onClick={() => setScoreReporting((v) => !v)}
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
          {/* THE NEXT STEP, primary rightmost (ui-standard §6). Without a final score there is
              nothing to go on to, and the row holds its place empty. */}
          <div
            className={`overlay-buttons resx-actions${final ? ' in' : ''}`} ref={actionsRef}>
            {onWatchReplay && (run || !final) && (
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
        {adRoom && <div className="resx-ad">{live && <ResultsAd />}</div>}
      </div>
      {reveal && overlay && (
        <reveal.ScoreReveal
          model={model(reveal)}
          live={revealLive}
          bus={() => revealBus?.() ?? null}
          timed={
            <>
              {returnNote && <span>{returnNote}</span>}
              {rematchVote && rematchVote.votes > 0 && (
                <span>
                  REMATCH {rematchVote.votes}/{rematchVote.need}
                </span>
              )}
            </>
          }
          onVerdict={() => setSaid(true)}
          onRest={() => setPhase('sheet')}
          onGone={() => setOverlay(false)}
        />
      )}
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
     return onSignIn ? (
      <div className="resx-standing">
        <button className="ds-linkbtn results-report" onClick={onSignIn}>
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
