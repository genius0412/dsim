import { initPhysics } from '../../src/sim/physicsEngine';
import { initPhysics3d } from '../../src/games/biobuzz/sim3d/engine';
import { fieldChecks, roomChecks } from './field';
import { rulesChecks } from './rules';
import { robotChecks } from './robot';
import { coreChecks } from './core';
import { sim3dChecks, sim3dPerfChecks } from './sim3d';
import { hive3dChecks } from './hive3d';
import { flower3dChecks } from './flower3d';
import { predictChecks, predictPerfChecks } from './predict';
import { aiChecks, aiPerfChecks } from './ai';
import { aiPlayChecks } from './aiplay';
import { sponsorChecks } from './sponsor';
import { renderChecks, robotClearanceChecks, robotOverlapChecks } from './render';
import { tutorialChecks } from './tutorial';
import { winterChecks } from './winterDecor';
import { net3dChecks } from './net3d';
import { autoChecks } from './autos';
import { autoUiChecks } from './autosUi';
import { goldenChecks } from './golden';
import { importedChecks, importedPerfChecks } from './imported';
import { bodyHeightChecks } from './bodyHeight';
import { fitChecks } from './fit';
import { foldChecks } from './fold';
import { legalChecks } from './legal';
import { fixedChecks } from './fixed';
import { sandboxChecks } from './sandbox';
import { intakeChecks } from './intake';
import { rejectChecks } from './reject';
import { controlChecks } from './control';
import { menuStageChecks } from './menuStage';
import { WITHOUT_ZENITH, skippedWithoutZenith, zenithChecks, zenithSkipLine } from './zenith';
import type { Check } from './harness';

/**
 * THE BIOBUZZ SMOKE ENTRY POINT. Run with: `npx tsx scripts/smoke-biobuzz/index.ts`
 *
 * Five lanes, one process, one exit code. `field.ts` owns the field, the wire, the server and
 * the performance budget; `rules.ts` owns Table 10-2, Section 11 and the HUD slice;
 * `robot.ts` owns the specs and the mechanisms; `core.ts` owns the registry seam. The split is
 * what lets each lane add checks without touching one file, and the shared `check` counter is
 * what lets the whole thing be a single `npm run test:bb`.
 *
 * ── RUNNING LESS THAN ALL OF IT ────────────────────────────────────────────
 *   npx tsx scripts/smoke-biobuzz/index.ts --list
 *   npx tsx scripts/smoke-biobuzz/index.ts --lane rules
 *   npx tsx scripts/smoke-biobuzz/index.ts --lane rules,core
 *   npx tsx scripts/smoke-biobuzz/index.ts --grep pollen
 *
 * The whole suite is a physics run, so it costs real seconds and the cost is not evenly
 * spread — the footer prints each lane's own time so the expensive one is visible rather than
 * guessed at. `--lane` is the one that actually saves time: a lane not selected never RUNS.
 *
 * **`--grep` FILTERS THE REPORT, NOT THE WORK**, and the footer says so: a check's cost is in
 * the scene that was stepped before `check()` was ever called, and those scenes are ordinary
 * statements in a lane function, not addressable units. It is for reading the output of a lane
 * you are iterating on, and it is the honest version of a filter this suite can offer.
 *
 * ⚠️ **A FILTER MUST NEVER HIDE A FAILURE.** `--grep` suppresses PASSING lines only; a FAIL
 * prints whatever the filter says, and the failure count always covers every check that ran.
 * A filtered run that reported green while something was red would be worse than no filter at
 * all — the entire value of running a subset is that you still trust the exit code.
 *
 * An UNKNOWN flag is an ERROR, not an ignored word. `--lane feild` silently running the whole
 * suite is the failure mode where you think you measured something and did not.
 *
 * ── WHY `initPhysics` IS AWAITED HERE AND NOWHERE ELSE ─────────────────────
 * `solveRobots` needs the Rapier WASM module resolved before the first step, and
 * `@dimforge/rapier2d-compat` resolves it asynchronously. The browser gets this from
 * `main.tsx`, which awaits it before rendering; the server gets it at boot. A headless script
 * has neither, so it awaits at the top — top-level, once, before any world is built. Every
 * check below is synchronous precisely so this is the only await in the suite and there is no
 * ordering question about it.
 *
 * A THROW anywhere below is a suite-level failure, not a check failure. That is why each lane
 * is called inside its own try: one lane throwing must still let the others run and report,
 * because "BIOBUZZ mechanisms are fine, the perf harness blew up" is a different morning from
 * "everything is broken".
 */

/**
 * `zenith: true` marks a lane that needs the Zenith packages themselves. On a clone without them
 * (`WITHOUT_ZENITH`, `zenith.ts`: no real package AND no vendored tarball) it is skipped and named on
 * one `SKIPPED (Zenith not installed): …` line; wherever Zenith is meant to be, it always runs.
 */
const LANES: { name: string; fn: (c: Check) => void; zenith?: true }[] = [
  { name: 'CORE', fn: coreChecks },
  // step() output pinned per SIM_VERSION — see golden.ts and scripts/simGolden.ts
  { name: 'GOLDEN', fn: goldenChecks },
  { name: 'SIM3D', fn: sim3dChecks },
  // Day 2 lane A: the DYNAMIC see-saw, the real FLOWER tube, and the two prediction worlds.
  { name: 'HIVE3D', fn: hive3dChecks },
  { name: 'FLOWER3D', fn: flower3dChecks },
  { name: 'PREDICT', fn: predictChecks },
  // Day 3 lane A: the deterministic AI drivers — the seam, determinism under BOTH physics, the
  // read list, the quantized command, R102's stow/deploy, and that a bot can actually score.
  // The STATISTICAL tier-ordering claim is `npm run test:ai`, outside `npm test` (see ai.ts).
  { name: 'AI', fn: aiChecks },
  // the bots PLAY: their roster of robots, and three fixed-seed matches held to a points floor,
  // zero fouls and no stuck run. The statistics are `npm run bench:ai` (see aiplay.ts).
  { name: 'AIPLAY', fn: aiPlayChecks },
  { name: 'FIELD', fn: fieldChecks },
  // Table 10-2 scoring, the Section 11 fouls, the 1:00 cue, the HUD slice. Its own lane
  // because a RULES failure and a PHYSICS failure are different mornings, and because two
  // people add checks to `field.ts` and `rules.ts` at the same time.
  { name: 'RULES', fn: rulesChecks },
  { name: 'SERVER', fn: roomChecks },
  { name: 'ROBOT', fn: robotChecks },
  // app-level, not a game lane — see the header of sponsor.ts for why it rides this suite
  { name: 'SPONSOR', fn: sponsorChecks },
  // the 3D scene chunk's import-boundary rules (Day 1 lane B) — pure source checks, no DOM
  { name: 'RENDER', fn: renderChecks },
  // RENDER's two heaviest parts, lanes of their own so they run on other cores (2026-12-26)
  { name: 'OVERLAP', fn: robotOverlapChecks },
  { name: 'CLEARANCE', fn: robotClearanceChecks },
  // the winter decor round the field (2026-12-26): where it stands, what it costs, that it is off here
  { name: 'WINTER', fn: winterChecks },
  // the SEAM between the 3D solve and everything that carries it: room physics, the cap gate,
  // the wire codec, and the replay container (Day 2 lane C). See net3d.ts's header for why it
  // is its own lane and not more checks in SERVER.
  { name: 'NET3D', fn: net3dChecks },
  // roadmap item 6: the tutorial engine (`src/tutorial/`) and BIOBUZZ's step content. Its own
  // lane because a TUTORIAL failure and a PHYSICS failure are different mornings, and because it
  // is the only lane that drives a staged world to a goal rather than asserting a number.
  { name: 'TUTORIAL', fn: tutorialChecks },
  // what every Zenith import resolves to, that each name DSIM imports has a stand-in, and that a
  // deploy refuses the stand-ins (docs/area/autos.md, "Building without Zenith"). Runs everywhere.
  { name: 'ZENITH', fn: zenithChecks },
  // Zenith autos driven by an auto seat (docs/area/autos.md): no teleport, arrival, the heading
  // modes, the alliance rule, the commands, replay-without-seat, and the hand-back at the buzzer.
  { name: 'AUTO', fn: autoChecks, zenith: true },
  // what the Autonomous panel and the match screen say and do about the player's autos: the
  // library's refusals and Undo, plurals, the pre-match line (docs/area/autos.md). DOM-free.
  { name: 'AUTOUI', fn: autoUiChecks, zenith: true },
  // imported robots (docs/robot-import-plan.md): the mechanisms on a CAD hull — the placed mouth,
  // the 3D bands, the placed launchers and Box Tube. The cross-game checks are in smoke.ts.
  { name: 'IMPORT', fn: importedChecks },
  // the FIXED launcher (2026-10-02): the kit robot's one-wheel launcher at a setpoint — the pins
  // that prove every other launcher is untouched, where it scores from, and that the ROBOT aims
  { name: 'FIXED', fn: fixedChecks },
  // SANDBOX robots (2026-12-25): spin on the shot, a hood and a turret with their own travel, and
  // measured numbers over the derived ones (`src/sim/sandbox.ts`)
  { name: 'SANDBOX', fn: sandboxChecks },
  // the opponent's NECTAR (2026-10-24, SIM_PATCH 10): a POLLEN + NECTAR intake takes it, G408 warns
  // and cards, and REVERSE / auto-reverse / pass-through / the NECTAR bar get rid of it (`nectarReject.ts`)
  { name: 'REJECT', fn: rejectChecks },
  // G407 / G408 per manual TU07 and the Q&A (2026-11-01, SIM_PATCH 13): incidental contact is not
  // called and strategic control is — herding, MOMENTARY, the third five, G204, on top of the robot
  { name: 'CONTROL', fn: controlChecks },
  // the intake is open at its ends (2026-12-25, SIM_PATCH 16): a strafe or a turn collects, and walls,
  // robots and older replays meet what they always did
  { name: 'INTAKE', fn: intakeChecks },
  // the intake folds and lifts for real in 3D (2026-12-26, SIM_PATCH 20): it waits for room to come down
  { name: 'FOLD', fn: foldChecks },
  // a robot's declared height is built (2026-12-25, SIM_PATCH 17): the release, the solids, the limits,
  // and a replay from before it
  { name: 'HEIGHT', fn: bodyHeightChecks },
  // every part on its deck and inside the outline, over every build the builder can make (2026-12-26)
  { name: 'FIT', fn: fitChecks },
  { name: 'LEGAL', fn: legalChecks },
  { name: 'STAGE', fn: menuStageChecks },
  // EVERY ABSOLUTE WALL-CLOCK BUDGET ("this costs <= N ms"), and nothing else. A budget is a claim
  // about what the work costs on an idle machine, so `bbshard.mjs` never packs this lane beside
  // another: it runs alone after the other shards, and under `npm test` after the shared suite
  // too. Beside 17 other test processes the FULL reconcile read 9-11 ms against 8 on nearly every
  // run while costing 4.0 ms alone (2026-09-25). A check that compares two measurements taken in
  // the same moment (the paired ratios in FIELD and SERVER) is load-proof and stays in its lane.
  // Keep it LAST, so a serial `npm run test:bb` also runs it after everything else.
  { name: 'PERF', fn: perfLane },
];

/**
 * THE PERF LANE, RE-RUN WHILE THE BOX IS BUSY WITH SOMETHING ELSE. Running alone keeps this
 * suite's own load off the budgets, but not another worktree's `npm test`, which on this box is
 * routine: with one running, the bot-driven p95 read 1.85 ms against 1.5 (0.77 alone) while the
 * FULL reconcile, already best of 30, held. So if any check fails, the whole lane runs again after
 * a pause, up to `PERF_WAITS_S.length + 1` times (~35 s at most), and the first attempt in which
 * EVERY check held is the one reported. Each attempt is the same deterministic work, so this is
 * the minimum over time, like the best-of-30 inside an attempt: a slower build fails every attempt
 * and still goes red, only later. The final attempt is reported as-is when none passes.
 */
const PERF_WAITS_S = [5, 10, 20];
function perfLane(check: Check): void {
  for (let attempt = 1; ; attempt++) {
    const seen: [string, boolean, string | undefined][] = [];
    const record: Check = (name, ok, detail) => void seen.push([name, ok, detail]);
    predictPerfChecks(record);
    aiPerfChecks(record);
    sim3dPerfChecks(record);
    importedPerfChecks(record);
    const over = seen.filter(([, ok]) => !ok).map(([name]) => name);
    const wait = PERF_WAITS_S[attempt - 1];
    if (over.length === 0 || wait === undefined) {
      const tag = attempt > 1 ? ` [attempt ${attempt}]` : '';
      for (const [name, ok, detail] of seen) check(name, ok, `${detail ?? ''}${tag}`);
      return;
    }
    console.log(`[smoke-bb perf] attempt ${attempt} over budget (${over.join(' · ')}); retrying in ${wait}s`);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, wait * 1000);
  }
}

const KNOWN_FLAGS = ['--lane', '--grep', '--list', '--help'];

function die(msg: string): never {
  console.error(`[smoke-bb] ${msg}`);
  console.error(`[smoke-bb] lanes: ${LANES.map((l) => l.name.toLowerCase()).join(', ')}`);
  console.error('[smoke-bb] usage: smoke-biobuzz [--lane a,b] [--grep <substring>] [--list]');
  process.exit(2);
}

/** `--x v` or `--x=v`. An UNKNOWN flag and a flag with no value are both errors — see above. */
function readArgs(argv: string[]): { lanes?: string; grep?: string; list: boolean } {
  const out: { lanes?: string; grep?: string; list: boolean } = { list: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const eq = a.indexOf('=');
    const name = eq >= 0 ? a.slice(0, eq) : a;
    if (!name.startsWith('--')) die(`unexpected argument ${JSON.stringify(a)}`);
    if (!KNOWN_FLAGS.includes(name)) die(`unknown flag ${name}`);
    if (name === '--list') { out.list = true; continue; }
    if (name === '--help') die('usage');
    const value = eq >= 0 ? a.slice(eq + 1) : argv[++i];
    if (!value || value.startsWith('--')) die(`${name} needs a value`);
    if (name === '--lane') out.lanes = value;
    else out.grep = value;
  }
  return out;
}

const args = readArgs(process.argv.slice(2));

if (args.list) {
  for (const l of LANES) console.log(l.name.toLowerCase());
  process.exit(0);
}

/** every named lane must EXIST — a typo that quietly ran everything is the whole trap. */
const selected = (() => {
  if (!args.lanes) return LANES;
  const want = args.lanes.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
  if (want.length === 0) die('--lane needs at least one lane name');
  for (const w of want) if (!LANES.some((l) => l.name === w)) die(`no such lane ${JSON.stringify(w)}`);
  return LANES.filter((l) => want.includes(l.name));
})();

const grep = args.grep ? args.grep.toLowerCase() : '';

const bootStart = Date.now();
await initPhysics();
// Day 1 seam (`docs/biobuzz/plan-3d.md`): awaited right after the 2D module, same reasoning,
// so a lane can build a `'3d'`-physics world without adding its own boot step. `step3d` still
// throws (Day 1 lane A has not landed), so no lane below steps a `'3d'` world yet.
await initPhysics3d();
const bootMs = Date.now() - bootStart;

let failures = 0;
let ran = 0;
let hidden = 0;
const check: Check = (name, ok, detail = '') => {
  ran++;
  if (!ok) failures++;
  // a FAIL always prints; only passing lines can be filtered away.
  if (ok && grep && !name.toLowerCase().includes(grep)) { hidden++; return; }
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};

/** run one lane, counting a throw as a failure rather than as an aborted suite. */
function lane(name: string, fn: (c: Check) => void): number {
  console.log(`\n── ${name} ${'─'.repeat(Math.max(0, 60 - name.length))}`);
  const t0 = Date.now();
  // present only when `bbshard.mjs` preloads `testreads.mjs`: what this lane reads, for --changed
  const unit = (globalThis as { __dsimUnit?: { begin(id: string): void; end(): void } }).__dsimUnit;
  unit?.begin(name.toLowerCase());
  try {
    fn(check);
  } catch (e) {
    check(`${name}: the lane ran to completion`, false, e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e));
  }
  unit?.end();
  return Date.now() - t0;
}

for (const l of selected) if (l.zenith && WITHOUT_ZENITH) skippedWithoutZenith(l.name);
const timings = selected.filter((l) => !(l.zenith && WITHOUT_ZENITH)).map((l) => ({ name: l.name, ms: lane(l.name, l.fn) }));

const laneTotal = timings.reduce((a, t) => a + t.ms, 0);
const s = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
console.log(
  `\n${timings.map((t) => `${t.name} ${s(t.ms)}`).join('  ·  ')}` +
    `  ·  boot ${s(bootMs)}  ·  lanes ${s(laneTotal)}`,
);
if (selected.length < LANES.length) {
  const skipped = LANES.filter((l) => !selected.includes(l)).map((l) => l.name.toLowerCase());
  console.log(`PARTIAL RUN — lanes not run: ${skipped.join(', ')}`);
}
if (hidden > 0) console.log(`${hidden} passing checks hidden by --grep (they still RAN and still counted)`);
const zenithSkips = zenithSkipLine();
if (zenithSkips) console.log(zenithSkips);
console.log(failures === 0 ? `\n${ran} CHECKS, ALL PASS` : `\n${failures} FAILURES of ${ran} checks`);
process.exit(failures === 0 ? 0 : 1);
