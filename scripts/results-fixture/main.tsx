/**
 * THE RESULTS SCREEN ON FIXTURE PROPS, for `npm run resultsaudit` (`scripts/resultsaudit.mjs`).
 *
 * The real results screen (`ResultsHost`) and the app's real stylesheets, imported in `src/main.tsx`'s order, with a
 * finished match handed in as props: no game server, no match to play, every board in a second.
 * Served from the repo root by the audit's own Vite server at `/scripts/results-fixture/`.
 *
 *   ?case=bbVersus | bbSolo | decodeVersus | decodeSolo | chainVersus | bbRecord | decodeRecord | chainRecord
 *   &ranked=1  &two=1  &wait=1  &lost=1  &tie=1  &void=1  &long=1
 *   &calls=1  the fouls by rule, long names among them   &names=1  the drivers' own names beside their robots
 *   &cards=0y.2r  the carded robots, by seat and colour (a red one voids its alliance)   &void=1  a red card nobody here saw given
 *   &wide=1  every robot a name of 24 characters and no team number
 *   &standing=wr | pb | rank | pending | anon   (a record run)
 *   &theme=light | dark
 *   &reveal=1  the score reveal plays first (without it reduced motion is asked for by the page, and they open at rest)
 *   &own=red | blue | none  whose match it was (default red)   &close=1  a two-point match
 *   &beaten=1  a solo run over the device's best   &return=N  the room goes back in N s
 *   &vote=1  the other driver has already asked for a rematch   &scene=1  a 3D scene is behind it   &late=N  rank and rating land N ms late
 *
 * The scores are chosen to be the WIDEST a board meets: three-digit values on one side and one
 * digit on the other, and BIOBUZZ's longest label ("Bottom NECTAR Bonus"), because those are what
 * wrap a label or push a value column first.
 */
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource-variable/space-grotesk';
import '../../src/ui/styles.css';
import '../../src/ui/shell.css';
import '../../src/ui/tutorial.css';
import { applyTheme } from '../../src/theme';
import { ResultsHost } from '../../src/ui/ResultsHost';
import { loadResults } from '../../src/ui/resultsLoader';
import { savePracticeRun } from '../../src/net/practiceRuns';
import { MatchAudio } from '../../src/audio';
import type { HudSnapshot } from '../../src/game';
import type { Replay, ReplayResult } from '../../src/sim/replay';
import type { MatchResultInfo } from '../../src/net/session';

const qp = new URLSearchParams(location.search);
applyTheme(qp.get('theme') === 'dark' ? 'dark' : 'light');
const name = qp.get('case') || 'bbVersus';
if (qp.get('reveal') !== '1') {
  const real = window.matchMedia.bind(window);
  window.matchMedia = (q) => (q.includes('prefers-reduced-motion') ? ({ ...real(q), matches: true, addEventListener() {}, removeEventListener() {} } as MediaQueryList) : real(q));
}

const decodeScore = (over: Record<string, number> = {}) => ({
  leave: 0, autoClassified: 0, autoOverflow: 0, autoPattern: 0,
  teleClassified: 0, teleOverflow: 0, telePattern: 0, depot: 0, base: 0,
  foulPoints: 0, voided: false, total: 0, ...over,
});

/** only what `<Results>` reads; the rest of a live HUD has no bearing on this screen */
const hudOf = (over: Record<string, unknown>): HudSnapshot =>
  ({
    game: 'decode', mode: 'match', phase: 'post', timeLeft: 0, alliance: 'red',
    score: decodeScore(), oppScore: decodeScore(),
    fouls: { red: { minor: 0, major: 0 }, blue: { minor: 0, major: 0 } },
    cards: [], resultFinal: true, resultLost: false, rematch: null, windowFocused: true,
    ...over,
  }) as unknown as HudSnapshot;

const wide = qp.get('wide') === '1';
const seat = (id: number, alliance: 'red' | 'blue', driver: string) => ({
  id, alliance, passive: false,
  spec: { name: wide ? `Maximiliano Featherston ${id}` : driver, teamName: `Team ${id}`, teamNumber: wide ? 0 : 10000 + id, drivetrain: 'mecanum' },
  assists: {}, startIndex: 0,
});

const bbAlliance = (o: Record<string, number>) => ({
  leaveCount: 0, leave: 0, parkAutoCount: 0, parkAuto: 0, parkTeleCount: 0, parkTele: 0,
  tips: 0, tipPts: 0, cellCount: 0, cellPts: 0, ownedCount: 0, ownedPts: 0, bottomCount: 0,
  bottomPts: 0, gardenCount: 0, gardenPts: 0, foul: 0, total: 0, ...o,
});

const versus = name.endsWith('Versus');
const record = name.endsWith('Record');
const long = qp.get('long') === '1';
// ?two=1: a 2v2, four seats and four rating rows — the tallest roster the half has to hold
const two = qp.get('two') === '1';
// ?wait=1: the score has not been finalized yet — the screen between the buzzer and the reveal
const setups = versus
  ? two
    ? [seat(0, 'red', long ? 'Maximiliano Featherstone-Haugh' : 'Red Driver'), seat(1, 'red', 'Red Partner'), seat(2, 'blue', 'Blue Driver'), seat(3, 'blue', 'Blue Partner')]
    : [seat(0, 'red', 'Red Driver'), seat(1, 'blue', 'Blue Driver')]
  : record && two
    ? [seat(0, 'red', 'Red Driver'), seat(1, 'red', 'Red Partner')]
    : [seat(0, 'red', 'Red Driver')];
// ?foul=1: a run that gave points away (a DECODE match always has some)
const fouled = versus || qp.get('foul') === '1';
let hud: HudSnapshot;
if (name.startsWith('bb')) {
  const red = bbAlliance({ leave: 3, tipPts: 40, gardenPts: 1, total: 44 });
  const blue = bbAlliance({ leave: 6, parkAuto: 5, tipPts: 220, cellPts: 8, ownedPts: 20, bottomPts: 15, gardenPts: 1, parkTele: 10, total: 285 });
  hud = hudOf({
    game: 'biobuzz',
    score: decodeScore({ total: 44 }),
    oppScore: decodeScore({ total: 285 }),
    gameHud: { field: { score: { red, blue } } },
  });
} else if (name.startsWith('chain')) {
  hud = hudOf({
    game: 'chain',
    chain: { scored: 12, oppScored: 10, mult: 2, oppMult: 2, catalysts: 1, oppCatalysts: 1, particlePts: 108,
      oppParticlePts: 90, endgame: 'parked', carrying: false, ringAction: null, storage: 10, mode: 'turret',
      foulPts: 5, oppFoulPts: 0 },
    score: decodeScore({ total: 118 }),
    oppScore: decodeScore({ total: 95 }),
  });
} else {
  hud = hudOf({
    score: decodeScore({ leave: 6, autoClassified: 9, autoPattern: 9, teleClassified: 117, teleOverflow: 4, telePattern: 18, base: 10, foulPoints: versus ? 15 : 0, total: versus ? 188 : 173 }),
    oppScore: decodeScore({ leave: 3, autoClassified: 3, teleClassified: 12, depot: 2, base: 20, foulPoints: fouled ? 5 : 0, total: 45 }),
    fouls: { red: { minor: fouled ? 1 : 0, major: 0 }, blue: { minor: 0, major: versus ? 1 : 0 } },
  });
}

if (qp.get('close') === '1' && name === 'bbVersus') {
  const red = bbAlliance({ leave: 6, parkAuto: 5, tipPts: 200, cellPts: 6, ownedPts: 20, bottomPts: 15, gardenPts: 1, parkTele: 30, total: 283 });
  hud = { ...hud, score: { ...hud.score, total: 283 }, gameHud: { field: { score: { red, blue: (hud as never as { gameHud: { field: { score: { blue: unknown } } } }).gameHud.field.score.blue } } } } as never;
}
if (qp.get('zero') === '1') hud = { ...hud, score: { ...hud.score, total: 0 }, gameHud: { field: { score: { red: bbAlliance({}), blue: bbAlliance({}) } } }, ...(hud.chain && { chain: { ...hud.chain, particlePts: 0, foulPts: 0 } }) } as never;
// the viewer's side swapped with everything else as it was: the same match, seen as the other alliance's
const viewer = qp.get('own') ?? 'red';
if (viewer === 'blue') hud = { ...hud, alliance: 'blue', score: hud.oppScore, oppScore: hud.score };
if (viewer === 'blue' && hud.chain) {
  const c = hud.chain;
  hud = { ...hud, chain: { ...c, particlePts: c.oppParticlePts, oppParticlePts: c.particlePts, foulPts: c.oppFoulPts, oppFoulPts: c.foulPts } };
}
if (viewer === 'none') hud = { ...hud, spectator: true };
if (qp.get('tie') === '1') hud = { ...hud, oppScore: hud.score };
const carded = (qp.get('cards') ?? '').split('.').filter(Boolean).map((k) => ({ seat: setups[+k[0]], colour: k[1] === 'r' ? ('red' as const) : ('yellow' as const) }));
if (carded.length) {
  const count = (a: string) => ({ yellow: carded.filter((x) => x.seat.alliance === a && x.colour === 'yellow').length, red: carded.filter((x) => x.seat.alliance === a && x.colour === 'red').length });
  const after = (s: HudSnapshot['score'], a: string) => (count(a).red ? { ...s, voided: true, total: 0 } : s);
  hud = {
    ...hud,
    cards: carded.map(({ seat: s, colour }) => ({ alliance: s.alliance, colour, who: wide ? s.spec.name : `#${s.spec.teamNumber}`, rule: 'G408 excessive control', mine: s.id === (viewer === 'red' ? 0 : -1) })),
    cardCounts: { red: count('red'), blue: count('blue') },
    score: after(hud.score, hud.alliance),
    oppScore: after(hud.oppScore, hud.alliance === 'red' ? 'blue' : 'red'),
  };
}
if (qp.get('void') === '1') hud = { ...hud, oppScore: { ...hud.oppScore, voided: true, total: 0 } };

// ?calls=1: what was called, adding up to the DECODE board's points (a solo run's are its own)
const calls = qp.get('calls') !== '1'
  ? []
  : versus
    ? [
        { offender: 'blue' as const, act: 'G417 touching an opponent gate', count: 1, points: 15, tick: 900 },
        { offender: 'red' as const, act: 'G408 CONTROL of the opponent’s NECTAR', count: 1, points: 5, tick: 1500 },
      ]
    : [
        { offender: 'red' as const, act: 'G408 over-possession', count: 17, points: 85, tick: 900 },
        { offender: 'red' as const, act: 'G417 touching an opponent gate', count: 1, points: 15, tick: 1500 },
      ];
if (calls.length && !versus) hud = { ...hud, oppScore: { ...hud.oppScore, foulPoints: 100 }, fouls: { ...hud.fouls, red: { minor: 17, major: 1 } } };
const practiceRun = {
  replay: { setups } as unknown as Replay,
  result: { score: viewer === 'blue' ? { red: hud.oppScore.total, blue: hud.score.total } : { red: hud.score.total, blue: hud.oppScore.total }, foulPoints: { red: 0, blue: 0, [viewer === 'blue' ? 'red' : 'blue']: hud.oppScore.foulPoints } },
} as unknown as { replay: Replay; result: ReplayResult };
if (qp.get('beaten') === '1') {
  const kept = (score: number, replay: Replay): void => {
    savePracticeRun(replay, { score: { red: score, blue: 0 }, foulPoints: { red: 0, blue: 0 } } as unknown as ReplayResult);
  };
  localStorage.clear();
  Object.assign(practiceRun.replay, { game: hud.game, setups, sim: 1, balanceVersion: 1 });
  kept(hud.score.total - 12, { ...practiceRun.replay });
  kept(hud.score.total, practiceRun.replay);
}
// counts presses, so the audit can tap each action with a finger and see it land
const noop = (): void => {
  (window as unknown as { __taps?: number }).__taps = ((window as unknown as { __taps?: number }).__taps ?? 0) + 1;
};
// ?ranked=1: what a RANKED versus board carries that the practice board does not — the server's saved
// result, rating deltas, the rematch vote, the report links and QUEUE AGAIN — because that is the
// tallest actions block this screen ever has, and the one a short window cut off.
const ranked = qp.get('ranked') === '1';
const eloResults = ranked
  ? [
      { robotId: 0, name: 'Red Driver', alliance: 'red', before: 1500, after: 1516, isLocal: true, provisional: false, games: 30 },
      { robotId: 1, name: two ? 'Red Partner' : 'Blue Driver', alliance: two ? 'red' : 'blue', before: two ? 1488 : 1520, after: 1504, isLocal: false, provisional: false, games: 30 },
      ...(two
        ? [
            { robotId: 2, name: 'Blue Driver', alliance: 'blue', before: 1490, after: 1475, isLocal: false, provisional: false, games: 30 },
            { robotId: 3, name: 'Blue Partner', alliance: 'blue', before: 1510, after: 1495, isLocal: false, provisional: false, games: 30 },
          ]
        : []),
    ]
  : null;
// the winners go up
if (practiceRun.result.score.blue > practiceRun.result.score.red) eloResults?.forEach((r) => ([r.before, r.after] = [r.after, r.before]));
const matchResult = ranked
  ? ({ kind: 'versus', result: practiceRun.result, replay: practiceRun.replay } as unknown as MatchResultInfo)
  : record
    ? ({ kind: 'record', result: practiceRun.result, replay: practiceRun.replay } as unknown as MatchResultInfo)
    : null;
const standing = qp.get('standing') ?? 'pb';
const recordResult =
  record && standing !== 'pending' && standing !== 'anon'
    ? {
        mode: two ? 'duo' : 'solo', drivetrain: 'mecanum', score: hud.score.total,
        rank: standing === 'wr' ? 1 : standing === 'pb' ? 3 : 41, total: 128, isPB: standing !== 'rank', isWR: standing === 'wr',
      }
    : null;
const lost = qp.get('lost') === '1';
const online = ranked || record;
const root = createRoot(document.getElementById('root')!);
const w = window as unknown as { __finish: () => void; __reopen: () => void; __covers: string[]; __restAt?: number; __shownAt?: number; __keys: number; };
w.__covers = [];
// a key that got past the reveal, to where the game listens for restart and Escape
w.__keys = 0;
window.addEventListener('keydown', () => void w.__keys++);
const returnAt = qp.get('return') ? Date.now() + 1000 * Number(qp.get('return')) : null;
const lateMs = Number(qp.get('late') ?? 0);
let late = lateMs > 0;
const audio = new MatchAudio();
const show = (waiting: boolean): void =>
  root.render(
    <div className="game-root">
      <div className="game-viewport">{qp.get('scene') === '1' && [0, 1].map((k) => <canvas key={k} hidden />)}</div>
      <button className="fixture-under" onClick={noop} />
    <ResultsHost
      hud={hud}
      final={!waiting && !lost}
      lost={lost}
      ranked={ranked}
      eloResults={waiting || late ? null : (eloResults as never)}
      canRematch={!online}
      onRematch={noop}
      onRunAgain={record ? noop : undefined}
      rematchVote={ranked || (record && two) ? { votes: qp.get('vote') === '1' ? 1 : 0, need: setups.length, mine: false } : null}
      onRematchVote={noop}
      onQueueAgain={ranked ? noop : undefined}
      onExit={noop}
      matchResult={waiting || lost ? null : matchResult}
      practiceRun={online || waiting || lost ? null : practiceRun}
      recordResult={waiting || late ? null : (recordResult as never)}
      signedIn={standing !== 'anon'}
      onSignIn={noop}
      onWatchReplay={noop}
      reportable={ranked ? (two ? [{ robotId: 2, name: 'Blue Driver' }, { robotId: 3, name: 'Blue Partner' }] : [{ robotId: 1, name: 'Blue Driver' }]) : []}
      onReport={ranked ? noop : undefined}
      onReportScore={online ? noop : undefined}
      setups={setups as never}
      recordRun={record}
      fouls={calls}
      drivers={qp.get('names') === '1' ? setups.map((s, i) => ({ robotId: s.id, name: ['Alice', 'Bob', 'Maximiliano_Feather', 'Dee'][i] })) : undefined}
      localRobotId={viewer === 'blue' ? setups.find((x) => x.alliance === 'blue')?.id : viewer === 'none' ? undefined : 0}
      returnAt={returnAt}
      revealBus={() => audio.revealBus()}
      onCover={(c) => {
        const now = c.revealing ? 'reveal' : c.drawn ? 'gone' : 'rest';
        w.__covers.push(now);
        if (now === 'rest') w.__restAt = performance.now();
      }}
    />
    </div>,
  );
const land = (): void => {
  w.__shownAt = performance.now();
  show(false);
  if (late)
    window.setTimeout(() => {
      late = false;
      show(false);
    }, lateMs);
};
// the chunk first, as in a match; `&hold=1` leaves the screen to `__finish`
void loadResults().then(() => (qp.get('wait') === '1' ? show(true) : qp.get('hold') === '1' ? undefined : land()));
/** `&wait=1`, then this: the score lands on the screen that was waiting for it */
w.__finish = land;
/** the results closed and opened again: the reveal is one moment, and this is not it */
w.__reopen = () => {
  root.render(<div />);
  window.setTimeout(() => show(false), 50);
};
