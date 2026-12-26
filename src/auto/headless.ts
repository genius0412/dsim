/**
 * RUN AN AUTO HEADLESS: a real match world, the real step, one robot and its auto seat, for one
 * AUTO period, returning Zenith's trace of it. LAZY CHUNK. Pure: the world is seeded, nothing
 * reads a clock, and a run is identical every time.
 *
 * Three callers, one loop (`createHeadlessRun`), so they cannot disagree:
 *  - Zenith's "Simulate in DSIM" (`src/ui/zenithHost.ts` answers a `run` with this trace);
 *  - `npm run zenith:sim` (`scripts/zenith-sim.ts`), the command a robot repository's
 *    `zenith.json` `sim.command` can point at, so `zenith sim` and `zenith calibrate` read DSIM;
 *  - the physics package (`packages/biobuzz-physics`), which steps the same run a slice at a time
 *    so an editor can cancel it, and reads the world between ticks.
 *
 * ── WHICH FRAME THE TRACE IS IN ───────────────────────────────────────────────────────────────
 * The auto's OWN alliance's, which is the frame the file's poses and Zenith's canvas are in. The
 * run therefore puts the robot on the file's alliance, so nothing is mirrored and the recorded
 * path lies exactly over the planned one. (A match run on the other alliance is mirrored back by
 * `traceInFileFrame` before it goes to Zenith.)
 */
import type { SimTrace } from '@horizon36596/zenith-core';
import * as C from '../config';
import { simModuleFor } from '../games/sim';
import type { GameId } from '../games/types';
import { localizeCommand } from '../net/protocol';
import { startMatch } from '../sim/match';
import { DEFAULT_ASSISTS, type RobotSetup } from '../sim/spawn';
import type { Alliance, Physics, RobotCommand, RobotSpec, StartPose, World } from '../types';
import { autoAdapterFor } from './games';
import { autoStartPose, loadZenithAuto, parseAutoText, type LoadedAuto } from './load';
import { createAutoSeat, type AutoSeat } from './seat';
import type { ZenithAutoSetup } from './types';

export interface HeadlessOptions {
  game: GameId;
  spec: RobotSpec;
  setup: ZenithAutoSetup;
  /** default: the file's own alliance (see the header) */
  alliance?: Alliance;
  /** default '2d': the faster solve, and the one every physics shares the drive model with */
  physics?: Physics;
  seed?: number;
  /** seconds; default the AUTO period */
  seconds?: number;
  /** seat the robot here (world pose, inches and radians) instead of at the auto's own start */
  start?: { x: number; y: number; heading: number };
  /** more robots on the field, ids 1, 2, … in this order; default none */
  others?: readonly HeadlessOther[];
  /**
   * When the run ends: 'done' (default) as soon as the routine finishes, 'period' at the end of AUTO
   * (or `seconds`), so shots in the air land and LEAVE and PARK are assessed. The seat holds the end
   * pose meanwhile, where a match hands the robot back to its driver.
   */
  until?: 'done' | 'period';
}

/** another robot in the run: it plays its own auto, or stands where it starts when it has none */
export interface HeadlessOther {
  spec: RobotSpec;
  /** default: the first robot's alliance */
  alliance?: Alliance;
  setup?: ZenithAutoSetup;
  /** world pose; default its auto's start, else the alliance anchor farther from the first robot */
  start?: { x: number; y: number; heading: number };
}

/** One run, a tick at a time. The caller may read `world` between ticks and must never write it. */
export interface HeadlessRun {
  readonly world: World;
  readonly seat: AutoSeat;
  /** the first robot's auto, as loaded for the alliance it plays */
  readonly loaded: LoadedAuto;
  readonly alliance: Alliance;
  /** the most ticks this run can take */
  readonly maxTicks: number;
  /** one tick; false once the run is over (that call stepped nothing) */
  tick(): boolean;
  /** end the auto if it is still running, and report; call it once, after the last tick */
  finish(): HeadlessResult;
}

export interface HeadlessResult {
  trace: SimTrace;
  /** the pose the robot ended on, in the run's own frame */
  end: { x: number; y: number; heading: number };
  /** the auto's own state at the end ('done' when it finished inside the period) */
  state: string;
  error?: string;
}

const IDLE: RobotCommand = {
  driveX: 0,
  driveY: 0,
  rotate: 0,
  leftDrive: 0,
  rightDrive: 0,
  intake: false,
  fire: false,
};

export function createHeadlessRun(o: HeadlessOptions): HeadlessRun {
  const adapter = autoAdapterFor(o.game);
  if (!adapter) throw new Error(`${o.game} does not play Zenith autos`);
  const fileAlliance: Alliance = parseAutoText(o.setup.auto).alliance === 'RED' ? 'red' : 'blue';
  const alliance = o.alliance ?? fileAlliance;
  const mod = simModuleFor(o.game);
  // robot-centric, no intake or fire assist: the auto drives. Aim Assist stays ON whatever is
  // asked (`coerceAssists` forces it for every robot), so a shot leaves only when it would land,
  // exactly as in a match; `shootAll` gives up from a pose it cannot score from.
  const assists = { ...DEFAULT_ASSISTS, fieldCentric: false, aimAssist: true, autoIntake: false, autoFire: false };
  const loaded = loadZenithAuto(o.setup, alliance, o.spec, adapter);
  const startPose: StartPose = o.start ? adapter.canonicalStart(o.start, alliance) : autoStartPose(loaded, alliance, adapter);
  const setups: RobotSetup[] = [{ id: 0, alliance, spec: o.spec, assists, startIndex: 0, zenithAuto: o.setup, startPose }];
  (o.others ?? []).forEach((r, i) => {
    const side = r.alliance ?? alliance;
    let pose = r.start ? adapter.canonicalStart(r.start, side) : undefined;
    if (!pose && r.setup) pose = autoStartPose(loadZenithAuto(r.setup, side, r.spec, adapter), side, adapter);
    setups.push({
      id: i + 1,
      alliance: side,
      spec: r.spec,
      assists,
      startIndex: !pose && side === alliance && (adapter.defaultStartNear?.(startPose) ?? 0) === 0 ? 1 : 0,
      ...(r.setup ? { zenithAuto: r.setup } : {}),
      ...(pose ? { startPose: pose } : {}),
    });
  });
  const world = mod.createWorld('match', o.seed ?? 1, setups, undefined, o.physics ?? '2d');
  startMatch(world);
  const seat = createAutoSeat(world, 0, o.setup, adapter);
  const seats: [number, AutoSeat | null][] = [
    [0, seat],
    ...(o.others ?? []).map((r, i): [number, AutoSeat | null] => [i + 1, r.setup ? createAutoSeat(world, i + 1, r.setup, adapter) : null]),
  ];
  const commands = new Map<number, RobotCommand>();
  const maxTicks = Math.round((o.seconds ?? C.AUTO_DURATION) / C.SIM_DT);
  const untilDone = o.until !== 'period';
  let ticks = 0;
  let over = false;
  return {
    world,
    seat,
    loaded,
    alliance,
    maxTicks,
    tick() {
      if (over || ticks >= maxTicks || world.match.phase !== 'auto') return false;
      for (const [id, s] of seats) commands.set(id, localizeCommand(s ? s.step(world, IDLE) : IDLE));
      world.events.length = 0;
      mod.step(world, C.SIM_DT, commands);
      ticks++;
      if (untilDone && seat.status().state === 'done') over = true;
      return true;
    },
    finish() {
      over = true;
      const r = world.robots[0];
      const st = seat.status();
      // THE BUZZER: the loop stops at the end of AUTO without stepping into TELEOP, where the seat
      // would let go on its own, so the run is ended here. Without it a step still running kept the
      // `endS` it opened with, and Zenith drew a 30 s run as 0.6 s long.
      if (st.state !== 'done') seat.end();
      const trace = seat.trace();
      if (!trace) throw new Error(st.error ?? 'The auto did not run.');
      return {
        trace: { ...trace, capabilities: [...trace.capabilities, 'dsim'] },
        end: { x: r.pos.x, y: r.pos.y, heading: r.heading },
        state: st.state,
        ...(st.error ? { error: st.error } : {}),
      };
    },
  };
}

export function runAutoHeadless(o: HeadlessOptions): HeadlessResult {
  const run = createHeadlessRun(o);
  while (run.tick());
  return run.finish();
}

/**
 * A trace recorded on the alliance the file was NOT written for, put back in the file's frame
 * (the point mirror, which is its own inverse), so Zenith lays it over the plan it drew.
 */
export function traceInFileFrame(trace: SimTrace, mirrored: boolean): SimTrace {
  if (!mirrored) return trace;
  const flip = (rows: readonly (readonly [number, number, number, number])[]) =>
    rows.map(([t, x, y, h]) => [t, -x, -y, Math.atan2(Math.sin(h + Math.PI), Math.cos(h + Math.PI))] as const);
  return {
    ...trace,
    poses: flip(trace.poses),
    truthPoses: flip(trace.truthPoses),
    velocities: trace.velocities.map(([t, vx, vy, w]) => [t, -vx, -vy, w] as const),
  };
}
