import { SIM_DT } from '../config';
import type { AssistConfig, RobotSpec, World } from '../types';
import { keyOrNull, menuKey, resolveHint } from './hints';
import type {
  TutorialHintCtx,
  TutorialPhase,
  TutorialSpec,
  TutorialStep,
  TutorialTarget,
  TutorialView, TutorialProgress } from './types';

/** the default nudge delay, in seconds, for a step that names none. */
const DEFAULT_NUDGE_S = 45;
/** seconds before a step's own `coach` line may speak. */
const DEFAULT_COACH_S = 8;
/** a success is on screen at least this long before Next is taken: long enough to see the tick,
 * short enough that nobody waits on it. */
export const TUTORIAL_MIN_HOLD_S = 0.9;
/** a step that keeps its world moves on by itself after this long. Nothing is taken away when it
 * does (the world, the robot and the result all stay), so it is a pace and not a deadline. */
export const TUTORIAL_FLOW_S = 3.2;
/** the fade that covers a rebuild. The card is polled at 10 Hz, so it has to outlast one poll
 * plus the veil's own 200 ms transition. */
export const TUTORIAL_LEAVE_S = 0.5;
/**
 * A STEP REACHED BY FLOW IS ON SCREEN AS AN INSTRUCTION AT LEAST THIS LONG BEFORE IT CAN BE DONE.
 *
 * A held success keeps the world stepping with live input, so the goal of the step after it can
 * be met while the card still says Done; that step then latched on its first tick and was never
 * read. Seen in the real app with BIOBUZZ's collect step (which has a world of its own now, the
 * real fix for it) and patched twice before by `baseline`. This is the floor under every other
 * flowing step: nothing is taken away, the card shows the instruction with its tally, then ticks.
 * A STAGED step needs none: its predicate is false at tick 0 and nothing moves until the player does.
 */
export const TUTORIAL_MIN_SHOW_S = 2;
/** the Start control held this long on an active step skips it: a hold, because the same control is
 * Next and a tap a moment too early must cost nothing */
export const TUTORIAL_SKIP_HOLD_S = 1;
/**
 * TURN ADVICE STAYS AS IT IS THIS LONG once it has changed (`TutorialStep.turn`). A robot sitting at the
 * limit, or circling a ball, crossed it several times a second, and the line and the lit edges blinked
 * with it. Only that yes or no is held: every other line ("Out of pollen", "Your nectar is gone") is
 * read off the world as it is, and a done step has no line at all.
 */
export const TUTORIAL_STEADY_S = 0.5;
/** the card says "keep holding" only past this, so an ordinary tap does not flash it */
const SKIP_SHOW_S = 0.2;

/**
 * AN AUTOMATIC GRAPHICS LINE ("Graphics: Medium (auto, 1.9 ms p95)"), which a lesson does not show:
 * Auto measures the machine in the first seconds of the first match, which for a new player is the
 * first step of the tutorial. Only the lines Auto writes about itself. A preset LOWERED by a slow
 * machine, a lost context, a fallback to 2D and a missing model all start differently and still show.
 */
export const isAutoGraphicsLine = (line: string): boolean => line.startsWith('Graphics: ') && line.includes('(auto');

const ticksOf = (s: number): number => Math.round(s / SIM_DT);

/**
 * THE ASSISTS A TUTORIAL RUN IS PLAYED WITH: the player's own, minus AUTO-FIRE.
 *
 * A lesson runs as free drive, and in free drive Auto-fire launches from anywhere. Every DECODE
 * robot ships with it on, so on the first step, the one whose card says "Shoot only from a launch
 * zone", the robot fired its three preloads by itself in the first half second; the Score step
 * then opened with an empty hopper and was ticked Done with fire never pressed, and on a phone its
 * card said "Hold SHOOT" over a pad that had no SHOOT button (Auto-fire hides it). A lesson that
 * teaches firing has the player fire. Everything else stays theirs: the drive frame they will play
 * with, and Auto-intake, which the hints already word for (`TutorialHintCtx.autoIntake`).
 * DOM-free, so the TUTORIAL lane runs its lessons through the same function the app does.
 */
export function tutorialAssists(a: AssistConfig): AssistConfig {
  return { ...a, autoFire: false };
}

/**
 * AUTO-FIRE COMES BACK WITH THE PLAYER'S NEXT SHOT, not with "Keep driving". Handed back on the press
 * itself, a DECODE robot parked outside a launch zone emptied its hopper by itself within a second,
 * right after a lesson that said to shoot only from inside one (free drive checks no zone). A fire
 * control still down from the lesson is not a press: it has to be seen up first.
 */
export class AutoFireReturn {
  private up = false;
  /** the fire control's level, once a frame: true on the player's first new press. `old`: the key is down
   *  only by a hold the window lost sight of (`InputManager.fireHeldOver`), which is no press */
  press(fire: boolean, old = false): boolean {
    if (old) {
      this.up = false;
      return false;
    }
    if (!fire) this.up = true;
    return fire && this.up;
  }
}

/** what one `tick` asks the caller to do. */
export type TutorialTick =
  /** nothing */
  | null
  /** the step was just completed: play the cue. The world keeps running. */
  | 'success'
  /** time to move on: call `advance()` and rebuild if it says so. */
  | 'advance'
  /** the fade a Skip asked for has covered the field: call `advance(true)`, which rebuilds. */
  | 'skip'
  /** the fade a Reset asked for has covered the field: call `replay()` and rebuild. */
  | 'replay';

/**
 * THE TUTORIAL STATE MACHINE. DOM-free, clock-free, and owned by whoever is stepping the
 * world: `GameController` in the browser, the TUTORIAL smoke lane headlessly.
 *
 * ── A SUCCESS IS HELD, NOT CUT ────────────────────────────────────────────────
 * The first version rebuilt the world on the tick a predicate went true. The player never saw
 * the element land, the goal tip or the robot parked: their own result was deleted on the frame
 * it happened, and the robot teleported. Measured on that build, six steps took 7 to 8 seconds
 * of input and a key held across the cut finished the next step too.
 *
 * So a completed step LATCHES (`success`) and the same world keeps stepping. Nothing is written
 * into it, which is all the staging rule (`./types.ts`) asks. The step then moves on in one of
 * two ways:
 *  · the next step `continues`: the world stays, so it flows on after `TUTORIAL_FLOW_S`, or at
 *    once on Next. A step reached that way cannot be done before it has been shown
 *    (`TUTORIAL_MIN_SHOW_S`): the player was driving the whole time and may have met it already;
 *  · the next step needs a new world: it waits for Next, however long that takes, then fades
 *    (`leaving`) and the caller rebuilds under the fade.
 *
 * ── THE CONTRACT WITH THE CALLER, IN ORDER ────────────────────────────────────
 *   1. construct the runner with the game's spec and the player's robot spec;
 *   2. build a world, and call `stage(world, robotId)` on it BEFORE the first step;
 *   3. once per sim tick, AFTER stepping, call `tick(world, robotId)`;
 *   4. on `'success'` play a cue; on `'advance'` call `advance()`, and if it answers
 *      `rebuild`, build a new world and stage it (step 2);
 *   5. Next is `next()`. Skip is `skip()` and Reset is `reset()`: both fade first (`leaving`),
 *      and `tick` answers `'skip'` / `'replay'` when the field is covered. Rebuilding on the
 *      press itself cut the robot across the field in plain sight (seen in the real app,
 *      2026-12-26: the veil was only ever raised by Next).
 */
export class TutorialRunner {
  /** the steps this robot is actually being asked to do — `applies` resolved once, here, so
   * the card can number them honestly. */
  readonly steps: readonly TutorialStep[];
  /** the finished card's lines for THIS robot: the spec's, then each offered step's own */
  readonly recap: readonly string[];
  private readonly spec: TutorialSpec;
  private readonly robotSpec: RobotSpec;
  private i = 0;
  private ticks = 0;
  private done = false;
  private state: 'active' | 'success' | 'leaving' = 'active';
  /** ticks since the success latched */
  private held = 0;
  /** ticks the predicate has held in a row, for `settleS` */
  private settled = 0;
  /** ticks left of the fade */
  private leave = 0;
  /** what the fade is covering: Next into a new world, a Skip, or a Reset */
  private leavingFor: 'advance' | 'skip' | 'replay' = 'advance';
  /** the step's success has latched (a fade for Skip or Reset is `leaving` without one) */
  private won = false;
  /** this step was reached by flow: the world is the player's own, so its goal may already be met */
  private flowedIn = false;
  /** the best tally this step has shown, for `progressKeeps` */
  private best = 0;
  /** the `need` the tally had when it was first full, for `progressKeeps`; null until then */
  private full: number | null = null;
  /** the step's `baseline`, read on its first tick; null until then */
  private base: number | null = null;
  /** ticks the Start control has been down since a press made on THIS active step; null when none */
  private skipHeld: number | null = null;
  /** the step's steadied `turn`, and the tick it last changed on; null until the step's first tick */
  private turn: boolean | null = null;
  private turnAt = 0;
  /** what the card was last drawn with, for `TutorialStep.turn` */
  private ctx: TutorialHintCtx | undefined;
  /** ticks since the lesson finished, for the finished card's own minimum hold */
  private finishedFor = 0;

  /** is this event line one the lesson itself brings on (`TutorialSpec.hushes`), or Auto graphics
   *  tuning itself? The controller drops both before they are heard or shown */
  hushes(line: string): boolean {
    return isAutoGraphicsLine(line) || (this.spec.hushes?.(line) ?? false);
  }

  constructor(spec: TutorialSpec, robotSpec: RobotSpec) {
    this.spec = spec;
    this.robotSpec = robotSpec;
    this.steps = spec.steps.filter((s) => s.applies?.(robotSpec) ?? true);
    this.recap = [...(spec.recap ?? []), ...this.steps.flatMap((s) => (s.recap ? [s.recap] : []))];
    // a spec whose every step was filtered out is FINISHED rather than broken: the caller
    // gets a plain free drive and the flag is set.
    this.done = this.steps.length === 0;
  }

  get index(): number {
    return this.i;
  }

  get step(): TutorialStep | null {
    return this.done ? null : (this.steps[this.i] ?? null);
  }

  get isFinished(): boolean {
    return this.done;
  }

  get phase(): TutorialPhase {
    return this.done ? 'finished' : this.state;
  }

  /** the step after this one moves on without a new world */
  private get flows(): boolean {
    return this.steps[this.i + 1]?.continues === true;
  }

  private clear(): void {
    this.won = false;
    this.flowedIn = false;
    this.leavingFor = 'advance';
    this.ticks = 0;
    this.held = 0;
    this.settled = 0;
    this.leave = 0;
    this.best = 0;
    this.full = null;
    this.base = null;
    this.skipHeld = null;
    this.turn = null;
    this.turnAt = 0;
    this.state = 'active';
  }

  /** may the step's own line speak yet? */
  private speaks(s: TutorialStep): boolean {
    const after = typeof s.coachS === 'function' ? s.coachS(this.robotSpec) : s.coachS;
    return this.ticks * SIM_DT >= (after ?? DEFAULT_COACH_S);
  }

  /** the steadied `turn`, once a tick. Nothing is held before the line may speak: no one has seen it */
  private steady(s: TutorialStep, world: World, robotId: number): void {
    if (!s.turn) return;
    const want = s.turn(world, robotId, this.turn === true, this.ctx);
    const seen = this.turn !== null && this.speaks(s);
    if (seen && (want === this.turn || this.ticks - this.turnAt < ticksOf(TUTORIAL_STEADY_S))) return;
    this.turn = want;
    this.turnAt = this.ticks;
  }

  /** `steady`'s answer, or the world's own before the step's first tick */
  private turning(s: TutorialStep, world: World, robotId: number): boolean | undefined {
    return s.turn ? (this.turn ?? s.turn(world, robotId, false, this.ctx)) : undefined;
  }

  /**
   * Apply the current step's situation to a freshly built world: `seedWorld` first, then the
   * step's own `stage`. A no-op once the tutorial is finished.
   */
  stage(world: World, robotId: number): void {
    const s = this.step;
    if (!s) return;
    this.spec.seedWorld?.(world, robotId);
    s.stage?.(world, robotId);
    this.clear();
  }

  /**
   * ONE SIM TICK, after the step that could have satisfied the predicate.
   *
   * Per TICK rather than at the 10 Hz HUD poll: several things a step asks for are cleaned up by
   * the ticks that follow them (a goal is emptied by the tip it caused), so a predicate read six
   * ticks late can look at a field that has already been tidied. For the same reason the predicate
   * is not read again once it has latched.
   */
  tick(world: World, robotId: number): TutorialTick {
    const s = this.step;
    if (!s) {
      this.finishedFor++;
      return null;
    }
    this.ticks++;
    if (this.state === 'active') {
      if (this.skipHeld !== null && ++this.skipHeld >= ticksOf(TUTORIAL_SKIP_HOLD_S)) {
        this.skipHeld = null;
        // the last step has no fade to wait for: `advance(true)` ends the lesson now
        return this.skip() ? 'skip' : null;
      }
      this.steady(s, world, robotId);
      // read once, on the tick the step opens, so a counter the world carried in is not credited
      if (this.base === null) this.base = s.baseline?.(world, robotId) ?? 0;
      if (s.progressKeeps && s.progress && this.full === null) {
        const p = s.progress(world, robotId, this.base);
        this.best = Math.max(this.best, p.have);
        // a tally that has been full STAYS full, at the size it had: the count the game takes back
        // (a tipping cell empties) also changes what the next cell needs
        if (p.have >= p.need) this.full = p.need;
      }
      if (!s.done(world, robotId, this.base)) {
        this.settled = 0;
        return null;
      }
      this.settled++;
      if (this.settled < Math.max(1, ticksOf(s.settleS ?? 0))) return null;
      // shown before it is done (`TUTORIAL_MIN_SHOW_S`)
      if (this.flowedIn && this.ticks < ticksOf(TUTORIAL_MIN_SHOW_S)) return null;
      this.state = 'success';
      this.won = true;
      this.held = 0;
      this.skipHeld = null;
      return 'success';
    }
    if (this.state === 'success') {
      this.held++;
      return this.flows && this.held >= ticksOf(s.flowS ?? TUTORIAL_FLOW_S) ? 'advance' : null;
    }
    this.leave--;
    return this.leave <= 0 ? this.leavingFor : null;
  }

  /** start the fade a rebuild happens under */
  private fade(why: 'advance' | 'skip' | 'replay'): void {
    this.state = 'leaving';
    this.skipHeld = null;
    this.leavingFor = why;
    this.leave = ticksOf(TUTORIAL_LEAVE_S);
  }

  /**
   * SKIP this step, behind the fade. Answers true when the caller should `advance(true)` right
   * now: only on the last step, which ends the tutorial and rebuilds nothing. Otherwise the fade
   * starts and `tick` answers `'skip'` when it has covered the field. Ignored during a fade.
   */
  skip(): boolean {
    if (this.done || this.state === 'leaving') return false;
    if (this.i + 1 >= this.steps.length) return true;
    this.fade('skip');
    return false;
  }

  /** RESET this step, behind the fade: `tick` answers `'replay'` when it has covered the field. */
  reset(): void {
    if (this.done || this.state === 'leaving') return;
    this.fade('replay');
  }

  /**
   * THE START CONTROL, once per frame before the ticks: `pressed` is its edge, `down` its level.
   * On a done step a press is Next, and the answer is `next()`'s. On an active step a press starts
   * the hold that skips it (`TUTORIAL_SKIP_HOLD_S`, counted by `tick`, so it does not run behind a
   * paused world). Only a press made ON the step counts: the one that was Next is an edge spent on
   * the step before, so staying on the key can never skip the step it opened.
   */
  start(pressed: boolean, down: boolean): boolean {
    if (!down) this.skipHeld = null;
    else if (pressed && !this.done && this.state === 'active') this.skipHeld = 0;
    return pressed ? this.next() : false;
  }

  /** the finished card has been up long enough that a press is an answer to IT, and not the press
   *  (or the second click) that ended the last step */
  get finishSeen(): boolean {
    return this.done && this.finishedFor >= ticksOf(TUTORIAL_MIN_HOLD_S);
  }

  /**
   * NEXT, from the card's button or the Start control. Ignored until the success has been on
   * screen for `TUTORIAL_MIN_HOLD_S`, so the press that finished the step cannot also dismiss
   * it. Answers true when the caller should `advance()` right now (the world stays); false when
   * there is nothing to do yet or the fade has started and `tick` will say when.
   */
  next(): boolean {
    if (this.state !== 'success' || this.held < ticksOf(TUTORIAL_MIN_HOLD_S)) return false;
    if (this.flows) return true;
    // the last step ends at once: nothing is rebuilt, and the finished card replaces this one
    // over the same world
    if (this.i + 1 >= this.steps.length) return true;
    this.fade('advance');
    return false;
  }

  /**
   * Move on: from a held success, or from Skip.
   *
   * `more` is false when the tutorial has just finished. `rebuild` says the caller must build
   * a new world and stage it: always after a Skip (the world is not where the next step expects),
   * never when the next step continues this one, and never on finishing, which leaves the player
   * driving where they are instead of teleporting them under a sign-off.
   */
  advance(skipped = false): { more: boolean; rebuild: boolean } {
    if (this.done) return { more: false, rebuild: false };
    const flowed = !skipped && this.flows;
    this.i++;
    this.clear();
    this.flowedIn = flowed;
    if (this.i >= this.steps.length) {
      this.i = this.steps.length;
      this.done = true;
      return { more: false, rebuild: false };
    }
    return { more: true, rebuild: !flowed };
  }

  /** reset THIS step: the caller rebuilds and re-stages, and the clocks start over. */
  replay(): void {
    this.clear();
  }

  /**
   * ABANDON the rest — Exit.
   *
   * Named `abandon` and not `finish` on purpose: `npm test` has a source check over
   * `src/game.ts` that counts `.finish()` calls and requires exactly one, because the REPLAY
   * RECORDER may only be closed inside `harvestPracticeRun`.
   */
  abandon(): void {
    this.done = true;
    this.i = this.steps.length;
  }

  /** where the current step wants the player, or null (no step, none named, or it is done). */
  target(world: World, robotId: number): TutorialTarget | null {
    const s = this.step;
    if (!s || this.state !== 'active') return null;
    // edges light with the line that names them, so not before it may speak
    const turn = this.turning(s, world, robotId);
    return s.target?.(world, robotId, turn === undefined ? undefined : turn && this.speaks(s)) ?? null;
  }

  /** the game's shot path stays out of the picture: through the whole lesson, Done and the fades
   *  included, except while the step says a shot is the thing to do. Back once the lesson is over. */
  hidesShot(world: World, robotId: number): boolean {
    const s = this.step;
    return !!s && !(this.state === 'active' && s.shot?.(world, robotId));
  }

  /** the step's tally: full once the step is done, and never below its best when it `progressKeeps` */
  private tally(s: TutorialStep, world: World | undefined, robotId: number): TutorialProgress | null {
    const p = world ? (s.progress?.(world, robotId, this.base ?? s.baseline?.(world, robotId) ?? 0) ?? null) : null;
    if (!p) return null;
    if (this.won) return { have: p.need, need: p.need };
    if (!s.progressKeeps) return p;
    if (this.full !== null) return { have: this.full, need: this.full };
    return { have: Math.min(p.need, Math.max(p.have, this.best)), need: p.need };
  }

  /** what the HUD card renders. Called at the 10 Hz poll. `world` is absent only headlessly. */
  view(ctx: TutorialHintCtx, world?: World, robotId = 0): TutorialView {
    const s = this.step;
    const elapsedS = this.ticks * SIM_DT;
    const recap = this.recap;
    // the Start control is Next. On touch there is no such button, so the card's own is the way.
    const nextKey = keyOrNull(ctx, 'start');
    if (!s) {
      return {
        index: this.steps.length,
        count: this.steps.length,
        id: 'done',
        title: 'You can play a match now',
        hint: [],
        elapsedS,
        stuck: false,
        finished: true,
        phase: 'finished',
        why: '',
        completed: false,
        canContinue: this.finishSeen,
        nextKey,
        resetKey: null,
        stayKey: menuKey(ctx),
        skipping: false,
        progress: null,
        coach: null,
        recap,
        extras: this.spec.extras?.(ctx, this.robotSpec).map(resolveHint) ?? [],
        touchCue: null,
      };
    }
    // the first card of all: a `turn` that depends on the drive style is asked again with it
    if (!this.ctx) this.turn = null;
    this.ctx = ctx;
    const active = this.state === 'active';
    const turn = active && world ? this.turning(s, world, robotId) : undefined;
    const coach = active && world && this.speaks(s) ? (s.coach?.(world, robotId, ctx, turn) ?? null) : null;
    return {
      index: this.i,
      count: this.steps.length,
      id: s.id,
      title: s.title,
      hint: resolveHint(s.hint(ctx, this.robotSpec)),
      elapsedS,
      stuck: active && elapsedS >= (s.nudgeS ?? DEFAULT_NUDGE_S),
      finished: false,
      phase: this.state,
      why: s.why ?? '',
      completed: this.won,
      canContinue: this.state === 'success' && this.held >= ticksOf(TUTORIAL_MIN_HOLD_S),
      nextKey,
      resetKey: keyOrNull(ctx, 'restart'),
      stayKey: null,
      skipping: this.skipHeld !== null && this.skipHeld >= ticksOf(SKIP_SHOW_S),
      progress: this.tally(s, world, robotId),
      coach: coach ? resolveHint(coach) : null,
      recap,
      extras: [],
      touchCue: active && !(world && s.cueIdle?.(world, robotId, turn)) ? (s.touchCue ?? null) : null,
    };
  }
}
