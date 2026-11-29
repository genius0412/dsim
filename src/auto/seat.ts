/**
 * THE AUTO SEAT: a Zenith auto driving one robot, shaped like a `BotSeat` and called exactly
 * where the bots are (docs/area/autos.md). LAZY CHUNK.
 *
 * ── THE CONTRACT, the bots' contract ──────────────────────────────────────────────────────────
 * The caller runs `seat.step(world, driverCmd)` ONCE per tick, BEFORE the game's step, puts the
 * result into the command map the recorder is handed, and passes it through `localizeCommand`
 * like any command. So a replay of a match with an auto in it re-simulates from the recorded
 * commands with NO seat at all, and the server, a client's prediction and the LAN host all agree
 * on what the robot was told. The seat reads the world and never writes it, never touches
 * `world.rngState`, and keeps its memory (the live run) to itself.
 *
 * ── WHEN IT DRIVES ────────────────────────────────────────────────────────────────────────────
 * Only in AUTO. Before AUTO it hands the driver's command through (which `robotsEnabled` then
 * ignores in `pre`), from TELEOP on it hands it through again, so a practice driver takes over
 * at the buzzer, and in FREE DRIVE it is inert unless a trial was armed (`arm`). That last rule
 * is the one the old `.pp` path broke: it froze a Free Drive robot because its flag was set in
 * every mode.
 *
 * ── HOW IT DRIVES ─────────────────────────────────────────────────────────────────────────────
 * Each tick the robot's real pose, velocity and spin go to Zenith's `createLiveRun` — the Pedro
 * v3 ForesightV3 follower and the command tree the robot's own runtime builds — and the
 * robot-frame powers that come back become sticks (`drive.ts`). The chassis moves under DSIM's
 * drivetrain, traction and contact physics like a driven robot, so it turns at its own turn
 * rate, is shoved by a partner, and cannot pass through anything. Nothing here writes a pose or
 * a heading: the heading teleport of the old path follower has no line of code to live on.
 */
import { createLiveRun, flattenSteps, simFollowerParams, type LiveRun, type SimTrace } from '@horizon36596/zenith-core';
import { SIM_DT } from '../config';
import type { RobotCommand, World } from '../types';
import { powersToCommand } from './drive';
import { AutoLoadError, loadZenithAuto, sentence, type LoadedAuto } from './load';
import { verdictFromFindings } from './verdict';
import type { AutoHost, AutoSeatStatus, GameAutoAdapter, ZenithAutoSetup } from './types';

export interface AutoSeat {
  step(world: World, driver: RobotCommand): RobotCommand;
  status(): AutoSeatStatus;
  /** the run so far as a Zenith trace (the planned-vs-driven overlay), or null before AUTO */
  trace(): SimTrace | null;
  /** the loaded auto, or null when it failed to load (`status().error` says why) */
  readonly loaded: LoadedAuto | null;
  /**
   * FREE DRIVE ONLY: play the routine once from now, as if AUTO had just begun. The caller has
   * already put the robot at the start pose (a world rebuild, as Reset does).
   */
  arm(): void;
  /**
   * The buzzer, for a caller that steps the world itself and stops at the end of AUTO without
   * stepping into TELEOP (`runAutoHeadless`): the steps still open end here, interrupted, so the
   * trace does not leave a running step at its own start. The run stays readable (`trace()`).
   */
  end(): void;
  dispose(): void;
}

/** A trial in Free Drive stops after one AUTO period, like the real one. */
const TRIAL_S = 30;

/**
 * STUCK: a PATH step whose follower is asking for real power while the robot neither moves nor
 * turns, for this long. Only path steps count, so a `wait`, a `shootAll` or a hold on a command
 * (all of which stand still on purpose) never reads as stuck; the power floor keeps a settled
 * hold at the end of a leg from counting either. A path with its own `timeoutS` is left out too:
 * the author bounded it, and driving into a wall until the timeout is a real FTC move
 * (garden-cycle's `sweep` does it), so it ends on its own rather than hanging. It is a report, not an action: the seat keeps
 * driving, and a robot that is freed (a partner moves off it) carries on.
 *
 * ⚠️ The power floor is HALF the follower's braking cap (`maxBrakingPower`), read from the
 * parameters the follower runs on. Against a wall the measured velocity is noise that flips sign
 * each tick, and Pedro caps power against the measured motion at that cap (`clampBrakingPower`),
 * so a blocked leg asks for only the cap on about half its ticks. A fixed 0.25 floor sat above
 * Pedro's default 0.2 and reset the count on those ticks, so a blocked leg never read stuck.
 */
const STUCK_S = 1.5;
const STUCK_SPEED_IN_PER_S = 1;
const STUCK_TURN_RAD_PER_S = 0.2;

/**
 * CAN'T SHOOT: how long, in match time, the status names a shooting command that gave up
 * (`AutoHost.cantShootCount`). The command has ended and the auto moved on, so this is a window
 * for the HUD to say it, not a state.
 */
const CANT_SHOOT_SHOW_S = 3;

class Seat implements AutoSeat {
  readonly loaded: LoadedAuto | null;
  private readonly error: string | null;
  private run: LiveRun | null = null;
  private host: AutoHost | null = null;
  private state: AutoSeatStatus['state'] = 'waiting';
  private trial = false;
  private trialTicks = 0;
  /** the steps running as of the last tick, outermost first */
  private active: readonly string[] = [];
  /** ids of the path steps with no timeout of their own, for the stuck test */
  private readonly pathIds: ReadonlySet<string>;
  /** the stuck test's power floor: half the follower's braking cap */
  private readonly stuckPower: number;
  private stalledTicks = 0;
  /** the host's give-up count as of the last tick, and the latest give-up: its step and match time */
  private cantShootSeen = 0;
  private cantShoot: { stepId: string; at: number } | null = null;
  /** the host's unaimed-shot count as of the last tick, and the latest: its step and match time */
  private unaimedSeen = 0;
  private outOfRange: { stepId: string; at: number } | null = null;
  /** the match time of the last tick the seat drove */
  private now = 0;

  constructor(
    world: World,
    private readonly robotId: number,
    setup: ZenithAutoSetup,
    private readonly adapter: GameAutoAdapter,
    private readonly handover: boolean = false,
    refuseErrors: boolean = false,
    preloaded?: LoadedAuto,
  ) {
    const r = world.robots.find((x) => x.id === robotId);
    let loaded: LoadedAuto | null = null;
    let error: string | null = null;
    if (!r) error = 'There is no robot in this seat.';
    else {
      try {
        loaded = preloaded ?? loadZenithAuto(setup, r.alliance, r.spec, adapter);
        // AN AUTO WITH ERRORS DOES NOT PLAY: the seat is refused like a file that would not load, so the
        // driver keeps the robot and every screen says why (`verdict.ts`)
        const v = refuseErrors ? verdictFromFindings(loaded.findings) : null;
        if (v && !v.ok) {
          error = `${v.label}.`;
          loaded = null;
        }
      } catch (e) {
        error = e instanceof AutoLoadError ? e.message : sentence('The auto could not be loaded: ', e instanceof Error ? e.message : String(e));
      }
    }
    this.loaded = loaded;
    this.error = error;
    this.pathIds = new Set(loaded ? flattenSteps(loaded.plan.steps).filter((x) => x.step.kind === 'path' && x.step.timeoutS === undefined).map((x) => x.id) : []);
    this.stuckPower = loaded ? simFollowerParams(loaded.robot).maxBrakingPower / 2 : 0;
    if (error) this.state = 'error';
  }

  private start(world: World): void {
    const loaded = this.loaded;
    if (!loaded) return;
    const host = this.adapter.createHost(world, this.robotId);
    this.host = host;
    this.run = createLiveRun(
      loaded.plan,
      loaded.robot,
      loaded.field,
      {
        command: (name, args) => host.command(name, args),
        // A condition this game cannot see never reads true, which is what Zenith's instant sim
        // does with one it cannot see: a `wait until` on it holds until the period ends.
        condition: (name) => host.condition(name) === true,
      },
      { tickS: SIM_DT },
    );
    this.state = 'running';
  }

  private stop(): void {
    if (this.run && (this.state === 'running' || this.state === 'done')) {
      this.run.cancel();
      this.host?.release();
      this.state = 'stopped';
    }
    this.trial = false;
  }

  arm(): void {
    if (!this.loaded) return;
    this.run = null;
    this.host = null;
    this.state = 'waiting';
    this.active = [];
    this.stalledTicks = 0;
    this.cantShootSeen = 0;
    this.cantShoot = null;
    this.unaimedSeen = 0;
    this.outOfRange = null;
    this.trial = true;
    this.trialTicks = 0;
  }

  end(): void {
    this.stop();
  }

  step(world: World, driver: RobotCommand): RobotCommand {
    if (!this.loaded) return driver;
    const phase = world.match.phase;
    const driving = phase === 'auto' || (this.trial && phase === 'freeplay');
    if (!driving) {
      this.stop();
      return driver;
    }
    if (this.trial && ++this.trialTicks > Math.round(TRIAL_S / SIM_DT)) {
      this.stop();
      return driver;
    }
    const r = world.robots.find((x) => x.id === this.robotId);
    if (!r) return driver;
    if (this.state === 'waiting') this.start(world);
    const run = this.run;
    const host = this.host;
    if (!run || !host || this.state === 'stopped') return driver;
    // THE ROUTINE ENDED AND THIS SEAT HANDS OVER: the driver has the robot for what is left of AUTO
    if (this.handover && this.state === 'done') return driver;
    host.world = world;
    const tick = run.tick({
      xIn: r.pos.x,
      yIn: r.pos.y,
      headingRad: r.heading,
      vxInPerS: r.vel.x,
      vyInPerS: r.vel.y,
      omegaRadPerS: r.angVel,
    });
    // a shooting command that gave up this tick has already ended, so it is named by the step
    // that was innermost on the tick before
    const gaveUp = host.cantShootCount?.() ?? 0;
    if (gaveUp > this.cantShootSeen) {
      this.cantShootSeen = gaveUp;
      const was = this.active.length ? this.active[this.active.length - 1] : tick.activeStepIds[tick.activeStepIds.length - 1];
      this.cantShoot = { stepId: was ?? '', at: world.time };
    }
    // a shot released unaimed this tick belongs to a command that is still running
    const unaimed = host.unaimedCount?.() ?? 0;
    if (unaimed > this.unaimedSeen) {
      this.unaimedSeen = unaimed;
      const now = tick.activeStepIds.length ? tick.activeStepIds[tick.activeStepIds.length - 1] : this.active[this.active.length - 1];
      this.outOfRange = { stepId: now ?? '', at: world.time };
    }
    this.now = world.time;
    this.active = tick.activeStepIds;
    if (tick.finished && this.state === 'running') {
      this.state = 'done';
      // the hand-over tick: let go of what the routine left held (an intake on) and give the robot
      // back, as the buzzer does for TELEOP. Keeps `state === 'done'` for the HUD and the trace.
      if (this.handover) {
        host.release();
        this.active = [];
        this.stalledTicks = 0;
        return driver;
      }
    }
    const inner = this.active.length ? this.active[this.active.length - 1] : null;
    const p = tick.powers;
    const asking = Math.abs(p.forward) + Math.abs(p.strafe) + Math.abs(p.turn) > this.stuckPower;
    const still = r.vel.x * r.vel.x + r.vel.y * r.vel.y < STUCK_SPEED_IN_PER_S ** 2 && Math.abs(r.angVel) < STUCK_TURN_RAD_PER_S;
    this.stalledTicks = this.state === 'running' && inner !== null && this.pathIds.has(inner) && asking && still ? this.stalledTicks + 1 : 0;
    return powersToCommand(r, tick.powers, host.buttons());
  }

  status(): AutoSeatStatus {
    if (this.error) return { state: 'error', stepId: null, timeS: 0, error: this.error };
    const active = this.state === 'running' ? this.active : [];
    const c = this.cantShoot;
    const shown = (x: { at: number } | null): boolean =>
      x !== null && (this.state === 'running' || this.state === 'done') && this.now - x.at < CANT_SHOOT_SHOW_S - 1e-9;
    const cant = shown(c);
    const o = this.outOfRange;
    return {
      state: this.state,
      stepId: active.length ? active[active.length - 1] : null,
      timeS: this.run?.timeS ?? 0,
      ...(this.handover ? { handover: true } : {}),
      ...(this.state === 'running' && this.stalledTicks * SIM_DT >= STUCK_S ? { stuck: true } : {}),
      ...(cant && c ? { cantShoot: c.stepId } : {}),
      ...(shown(o) && o ? { outOfRange: o.stepId } : {}),
    };
  }

  trace(): SimTrace | null {
    return this.run?.trace() ?? null;
  }

  dispose(): void {
    this.stop();
    this.run = null;
    this.host = null;
  }
}

export interface AutoSeatOptions {
  /**
   * HAND THE ROBOT BACK WHEN THE ROUTINE ENDS (default false: the seat then holds the end pose
   * until the buzzer, which the AUTO lane's older checks read). Solo and a room's seat whose client
   * advertised `'autoHandover'` pass true (docs/area/autos.md).
   */
  handover?: boolean;
  /** REFUSE AN AUTO WITH ERROR FINDINGS (`verdict.ts`): the seat reports `error` and drives nothing. Play sets it; "Drive it here" and Simulate do not. */
  refuseErrors?: boolean;
  /** the auto already loaded for this robot (same alliance and build), so the server plans it once */
  loaded?: LoadedAuto;
}

export function createAutoSeat(
  world: World,
  robotId: number,
  setup: ZenithAutoSetup,
  adapter: GameAutoAdapter,
  opts: AutoSeatOptions = {},
): AutoSeat {
  return new Seat(world, robotId, setup, adapter, opts.handover ?? false, opts.refuseErrors ?? false, opts.loaded);
}
