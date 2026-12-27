import { SIM_DT } from '../config';
import type { RobotSpec, World } from '../types';
import { control, resolveHint } from './hints';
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

const ticksOf = (s: number): number => Math.round(s / SIM_DT);

/** what one `tick` asks the caller to do. */
export type TutorialTick =
  /** nothing */
  | null
  /** the step was just completed: play the cue. The world keeps running. */
  | 'success'
  /** time to move on: call `advance()` and rebuild if it says so. */
  | 'advance';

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
 *    once on Next;
 *  · the next step needs a new world: it waits for Next, however long that takes, then fades
 *    (`leaving`) and the caller rebuilds under the fade.
 *
 * ── THE CONTRACT WITH THE CALLER, IN ORDER ────────────────────────────────────
 *   1. construct the runner with the game's spec and the player's robot spec;
 *   2. build a world, and call `stage(world, robotId)` on it BEFORE the first step;
 *   3. once per sim tick, AFTER stepping, call `tick(world, robotId)`;
 *   4. on `'success'` play a cue; on `'advance'` call `advance()`, and if it answers
 *      `rebuild`, build a new world and stage it (step 2);
 *   5. Next is `next()`; Skip is `advance()` straight away, which always rebuilds.
 */
export class TutorialRunner {
  /** the steps this robot is actually being asked to do — `applies` resolved once, here, so
   * the card can number them honestly. */
  readonly steps: readonly TutorialStep[];
  private readonly spec: TutorialSpec;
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
  /** the best tally this step has shown, for `progressKeeps` */
  private best = 0;
  /** the `need` the tally had when it was first full, for `progressKeeps`; null until then */
  private full: number | null = null;
  /** the step's `baseline`, read on its first tick; null until then */
  private base: number | null = null;

  constructor(spec: TutorialSpec, robotSpec: RobotSpec) {
    this.spec = spec;
    this.steps = spec.steps.filter((s) => s.applies?.(robotSpec) ?? true);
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

  private reset(): void {
    this.ticks = 0;
    this.held = 0;
    this.settled = 0;
    this.leave = 0;
    this.best = 0;
    this.full = null;
    this.base = null;
    this.state = 'active';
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
    this.reset();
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
    if (!s) return null;
    this.ticks++;
    if (this.state === 'active') {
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
      this.state = 'success';
      this.held = 0;
      return 'success';
    }
    if (this.state === 'success') {
      this.held++;
      return this.flows && this.held >= ticksOf(TUTORIAL_FLOW_S) ? 'advance' : null;
    }
    this.leave--;
    return this.leave <= 0 ? 'advance' : null;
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
    // the last step fades too when it ends: nothing is rebuilt, but the card changes whole
    if (this.i + 1 >= this.steps.length) return true;
    this.state = 'leaving';
    this.leave = ticksOf(TUTORIAL_LEAVE_S);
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
    this.reset();
    if (this.i >= this.steps.length) {
      this.i = this.steps.length;
      this.done = true;
      return { more: false, rebuild: false };
    }
    return { more: true, rebuild: !flowed };
  }

  /** reset THIS step: the caller rebuilds and re-stages, and the clocks start over. */
  replay(): void {
    this.reset();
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
    return s.target?.(world, robotId) ?? null;
  }

  /** the step's tally: full once the step is done, and never below its best when it `progressKeeps` */
  private tally(s: TutorialStep, world: World | undefined, robotId: number): TutorialProgress | null {
    const p = world ? (s.progress?.(world, robotId, this.base ?? s.baseline?.(world, robotId) ?? 0) ?? null) : null;
    if (!p) return null;
    if (this.state !== 'active') return { have: p.need, need: p.need };
    if (!s.progressKeeps) return p;
    if (this.full !== null) return { have: this.full, need: this.full };
    return { have: Math.min(p.need, Math.max(p.have, this.best)), need: p.need };
  }

  /** what the HUD card renders. Called at the 10 Hz poll. `world` is absent only headlessly. */
  view(ctx: TutorialHintCtx, world?: World, robotId = 0): TutorialView {
    const s = this.step;
    const elapsedS = this.ticks * SIM_DT;
    const recap = this.spec.recap ?? [];
    if (!s) {
      return {
        index: this.steps.length,
        count: this.steps.length,
        id: 'done',
        // a next action, not a sign-off (design review 12-16)
        title: 'Try a Solo practice match',
        hint: ['A full match with the clock and the score.'],
        elapsedS,
        stuck: false,
        finished: true,
        phase: 'finished',
        why: '',
        canContinue: false,
        nextKey: null,
        progress: null,
        coach: null,
        recap,
        touchCue: null,
      };
    }
    const active = this.state === 'active';
    const coach = active && world && elapsedS >= (s.coachS ?? DEFAULT_COACH_S) ? (s.coach?.(world, robotId, ctx) ?? null) : null;
    // the Start control is Next. On touch there is no such button, so the card's own is the way.
    const nextKey = ctx.touch && !ctx.gamepad ? null : control(ctx, 'start', 'start');
    return {
      index: this.i,
      count: this.steps.length,
      id: s.id,
      title: s.title,
      hint: resolveHint(s.hint(ctx)),
      elapsedS,
      stuck: active && elapsedS >= (s.nudgeS ?? DEFAULT_NUDGE_S),
      finished: false,
      phase: this.state,
      why: s.why ?? '',
      canContinue: this.state === 'success' && this.held >= ticksOf(TUTORIAL_MIN_HOLD_S),
      nextKey: nextKey === null || nextKey.missing !== undefined ? null : nextKey,
      progress: this.tally(s, world, robotId),
      coach: coach ? resolveHint(coach) : null,
      recap,
      touchCue: active ? (s.touchCue ?? null) : null,
    };
  }
}
