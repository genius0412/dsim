/**
 * ZENITH AUTOS — the shared, DOM-free shapes (docs/area/autos.md).
 *
 * A Zenith auto is a `*.auto.json` file, the same file a team's robot plays through its Zenith
 * runtime. DSIM plays it by DRIVING: `seat.ts` runs Zenith's own Pedro follower and command tree
 * (`@horizon36596/zenith-core` `createLiveRun`) against the robot's real pose, and turns the
 * follower's powers into the same `RobotCommand` a driver's sticks produce. Nothing here writes a
 * pose.
 *
 * ⚠️ THIS FILE AND `coerce.ts` ARE IN THE MAIN CHUNK; NOTHING ELSE UNDER `src/auto/` IS. Neither
 * may import `@horizon36596/zenith-*` (types excepted — they are erased): the client reaches the
 * rest through a dynamic `import()` so a player who never runs an auto never downloads Zenith.
 */
import type { Alliance, RobotCommand, RobotSpec, StartPose, World } from '../types';

/**
 * WHAT A SETUP CARRIES: the auto file's text, exactly as saved, and optionally the waypoints
 * file it references. Text rather than a parsed object so the thing that rides the wire, sits in
 * localStorage and lands in a replay is the same bytes the team's robot repository holds, and
 * so the one validator (`load.ts`) sees what the author wrote.
 */
export interface ZenithAutoSetup {
  /** the `*.auto.json` text */
  auto: string;
  /** a `waypoints.json` text, when the auto names waypoints by `ref` */
  waypoints?: string;
}

/**
 * The buttons a running auto command holds this tick, ORed into the drive command. `bbRamp` is
 * BIOBUZZ's ramp toggle, the driver's own button; absent reads false, and a host that never
 * presses it leaves the command exactly as it was before the field existed.
 */
export type AutoButtons = Pick<RobotCommand, 'intake' | 'fire' | 'bbRamp' | 'bbFireUnaimed'>;

/**
 * A named command as a host runs it: the scheduler's life cycle, the one SolversLib and
 * `createLiveRun` both use. `initialize` once, then per tick `execute` and a look at
 * `isFinished` (which must answer the same when asked twice in one pass), then `end`.
 */
export interface AutoCommand {
  initialize(): void;
  execute(): void;
  isFinished(): boolean;
  end(interrupted: boolean): void;
}

/**
 * ONE ROBOT'S MECHANISMS, AS AN AUTO SEES THEM. A game builds one per seat
 * (`GameAutoAdapter.createHost`); the seat hands it the live world before every tick.
 */
export interface AutoHost {
  /** the world this tick; set by the seat before the run ticks */
  world: World;
  /** the game's command for `name`, or null when this game does not run it */
  command(name: string, args: Readonly<Record<string, string | number | boolean>>): AutoCommand | null;
  /** reads a condition now, or null when this game cannot see it (it then never reads true) */
  condition(name: string): boolean | null;
  /** the buttons held right now by whatever the auto started */
  buttons(): AutoButtons;
  /**
   * How many shooting commands have given up so far because nothing left the hopper for the
   * build's patience (BIOBUZZ `shootAll`). Only ever counts up; the seat reads it after each tick
   * and names the step (`AutoSeatStatus.cantShoot`). Absent: this game's commands never give up.
   */
  cantShootCount?(): number;
  /**
   * How many shooting commands have fired UNAIMED so far (`RobotCommand.bbFireUnaimed`): aiming
   * had the build's own aim time and the shot still would not land, so it was released anyway, as
   * the team's robot would. Only counts up; the seat names the step (`AutoSeatStatus.outOfRange`).
   */
  unaimedCount?(): number;
  /** the end of AUTO: let go of everything */
  release(): void;
}

/**
 * A GAME'S HALF OF THE SEAM. `src/auto/games.ts` is the registry; a game with no adapter plays
 * no Zenith autos, and `GameSimModule.zenithAutos` says so to the main chunk.
 */
export interface GameAutoAdapter {
  /** the command names this game runs; any other is done at once and listed as unsupported */
  commands: readonly string[];
  /** the condition names this game can read; any other never reads true */
  conditions: readonly string[];
  /** the Zenith `field.json` object this game is played on */
  field(): unknown;
  /** the Zenith season rules for the findings (start legality, the ledger), read from the field */
  rules?(field: import('@horizon36596/zenith-schema').Field): import('@horizon36596/zenith-core').SeasonRules;
  /** the Zenith `robot.json` object for a DSIM build: footprint, speeds, mouths, registry */
  robot(spec: RobotSpec): unknown;
  /**
   * Commands this game runs that THIS BUILD cannot (BIOBUZZ's `setRamp` on a build with no ramp),
   * each with the sentence the autonomous panel shows. The host still runs them, done at once.
   */
  notOnRobot?(spec: RobotSpec): Readonly<Record<string, string>>;
  /** this robot's mechanisms, for one seat */
  createHost(world: World, robotId: number): AutoHost;
  /**
   * The CANONICAL `StartPose` (what `RobotSetup.startPose` holds) that spawns a robot of
   * `alliance` at this WORLD pose. Each game mirrors a canonical pose onto an alliance its own
   * way (`GameSimModule.startLegal`'s note), so the inverse is the game's too.
   */
  canonicalStart(pose: { x: number; y: number; heading: number }, alliance: Alliance): StartPose;
  /**
   * Which of the alliance's two default anchors (`startIndex` 0 or 1, the pair a 2-robot
   * alliance spreads onto) is NEARER this CANONICAL start. A practice partner takes the other
   * one (`practiceSetups`), so a robot the auto seats never spawns on top of its partner.
   */
  defaultStartNear?(pose: StartPose): number;
  /**
   * Can this build strafe? False for a tank: its auto's path legs are then followed nose- or
   * tail-first (`load.ts` `tankHeadings`) and steered as a differential drive (`drive.ts`).
   * Absent means holonomic.
   */
  holonomic?(spec: RobotSpec): boolean;
}

/** What the seat reports for the HUD and the panel. */
export interface AutoSeatStatus {
  /** 'waiting' before AUTO, 'running', 'done' once the routine ended, 'stopped' once AUTO did */
  state: 'waiting' | 'running' | 'done' | 'stopped' | 'error';
  /** the innermost step running now, by id */
  stepId: string | null;
  /** seconds since the routine started */
  timeS: number;
  /** true when this seat gives the robot back to the driver as soon as the routine ends */
  handover?: boolean;
  /** why the auto could not run, for `state: 'error'` */
  error?: string;
  /** set while `running`: a path step with no `timeoutS` has asked for power and the robot has not moved for 1.5 s */
  stuck?: boolean;
  /**
   * Set while `running` or `done`, for 3 s of match time after a shooting command gave up with
   * nothing leaving the hopper (a pose it cannot score from): the id of the step it ran in. The
   * auto has moved on by then. The HUD reads it as `AUTO COULDN’T SHOOT ON <STEP>`.
   */
  cantShoot?: string;
  /**
   * Set while `running` or `done`, for 3 s of match time after a shooting command started firing
   * unaimed (`AutoHost.unaimedCount`): the id of its step. The HUD reads it as
   * `AUTO SHOT OUT OF RANGE ON <STEP>`: the robot fired, and from that pose it misses.
   */
  outOfRange?: string;
}
