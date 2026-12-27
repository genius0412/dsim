import type { RobotSpec, World } from '../types';
import type { GameId } from '../games/types';
import type { ControlBindings } from '../input/bindings';

/**
 * THE TUTORIAL ENGINE'S TYPES — DOM-free, so the headless smoke lane builds and drives the
 * same steps the browser does (`scripts/smoke-biobuzz/tutorial.ts`).
 *
 * A TUTORIAL IS A SCRIPTED SOLO PRACTICE: a list of STEPS, each one a staged field, a goal
 * predicate over the world, and a hint that names the keys the player has actually bound.
 * Nothing here draws, and nothing here reads a clock — the card that renders a step is
 * `src/ui/TutorialCard.tsx` and the thing that drives it is `GameController`.
 *
 * ── THE ONE RULE THAT SHAPES THIS FILE: STAGING IS WORLD CONSTRUCTION ──────────
 * `docs/area/netcode.md` states the invariant solo practice depends on — a run is fully
 * SIM-DRIVEN, so that `{seed, setups, commands}` alone reproduce it. A tutorial step that
 * teleported the robot to the HIVE halfway through a run would put a fact into the world that
 * no replay could rebuild, and solo practice is RECORDED.
 *
 * So a step never touches a world that is already running. `stage` is applied to a world that
 * has just been built, at tick 0, before the robot may move and before any recorder could
 * open — the same moment `stageBiobuzz` lays out the field. Moving to the next step REBUILDS
 * the world with a fresh seed and stages that one, exactly as `GameController.restart()` does.
 * And the tutorial deliberately runs as FREE DRIVE, which is never recorded at all (see
 * `GameController.startMatch`) — a staged world is not reconstructible from `{seed, setups}`,
 * so recording one would file a replay that plays back a different situation.
 */

/** what a hint may name — the player's own bindings, and whether a pad is in their hands. */
export interface TutorialHintCtx {
  /** the LIVE bindings, straight off `GameSettings` — never `DEFAULT_BINDINGS` */
  bindings: ControlBindings;
  /** a gamepad is connected right now ⇒ name buttons rather than keys */
  gamepad: boolean;
  /**
   * A COARSE POINTER — a phone or a tablet, driving on the on-screen pad.
   *
   * It outranks nothing and is checked LAST (a pad plugged into a tablet is still a pad), but it
   * has to be here: a hint that says "hold SHIFT" on a device with no keyboard is the exact
   * failure the binding-aware hints exist to prevent, one step further along. Measured on a
   * 375-wide emulated phone while this was being built — the card read "WASD to drive" under two
   * on-screen joysticks.
   */
  touch: boolean;
  /** on touch, the right thumb drives (`MobileLayout.rightDrive`) */
  touchRight?: boolean;
  /** the Auto-intake assist is on: the intake runs by itself, so a hint must not ask for a hold */
  autoIntake?: boolean;
}

/**
 * WHERE THE CURRENT STEP WANTS THE PLAYER, drawn ON THE FIELD by the shared renderer in both
 * views (`Renderer.setTutorialTarget`). Field inches, already in the player's own alliance frame.
 *
 * Every playtest of the first tutorial failed at the same place: the card DESCRIBED a location
 * ("the taped strip in the far corner", "the open side of the up cell") and nothing on the field
 * marked it. A marker on the thing itself needs no vocabulary, so every step that names a place
 * gives one, and the label is the plain noun for it.
 */
export type TutorialTarget =
  | { kind: 'zone'; x0: number; y0: number; x1: number; y1: number; label: string }
  | { kind: 'spot'; x: number; y: number; r: number; label: string };

/** a repeated skill's tally: "2 / 3" on the card. */
export interface TutorialProgress {
  have: number;
  need: number;
}

/**
 * A CONTROL IN A HINT — drawn as a keycap on the card (`.ds-key`), so "hold SHIFT near the
 * POLLEN" can tell the key from the manual noun when both are in capitals (design review 12-10).
 * `missing` is set, and `key` empty, when the action has no bind at all: `say` then replaces the
 * whole hint with one that says so, rather than composing a sentence around a hole.
 */
export interface HintKey {
  key: string;
  /** the spoken name, when the glyph is not one ("Left arrow" for ←) */
  name?: string;
  /** the action's name ("Shoot"), present only when it is unbound */
  missing?: string;
  /** the unbound control is a pad button rather than a key */
  pad?: boolean;
}

/** one run of a hint: prose, or a control. */
export type HintPart = string | HintKey;

/** a composed hint — build one with `say` (`./hints.ts`), flatten one with `hintText`. */
export type Hint = readonly HintPart[];

/** one step of a tutorial. */
export interface TutorialStep {
  /** stable, kebab-case. It is in the HUD card's DOM and in the smoke lane's check names, so
   * renaming one invalidates both — treat it as public. */
  id: string;
  /** the card's heading. Sentence case (`docs/area/ui.md`). */
  title: string;
  /**
   * The line under the heading, composed from the player's OWN bindings.
   *
   * A function rather than a string because the bindings are rebindable and a pad can be
   * plugged in mid-tutorial: a hint baked at module load says SPACE to somebody who moved
   * fire onto F, which is the single most confusing thing a tutorial can do.
   */
  hint(ctx: TutorialHintCtx): Hint;
  /**
   * STAGE the situation this step teaches, on a world that has just been built.
   *
   * Deterministic — no clock, no `Math.random`, no DOM (the same contract `src/games/<id>/`
   * sim code is held to, and `npm test`'s source guard greps for it). Called once, at tick 0,
   * from `GameController.makeWorld`, on the world's own robot ids.
   */
  stage?(world: World, robotId: number): void;
  /**
   * HAS THE PLAYER DONE IT? Evaluated every sim tick, so it must be cheap and it must be a
   * pure read of the world.
   *
   * ⚠️ IT MUST BE FALSE ON THE STAGED WORLD. A predicate that is already true when the step
   * opens completes instantly and teaches nothing, and the failure is invisible — the card
   * flashes past. The TUTORIAL lane asserts the staged world for every step (`none is true at
   * step start`), which is the only place that can.
   */
  done(world: World, robotId: number, base?: number): boolean;
  /**
   * ARRIVING BY FINISHING THE STEP BEFORE THIS ONE KEEPS THE WORLD. The player drives on from
   * where they are, and `stage` is used only when this step is reached by Skip or Reset.
   *
   * Still inside the staging rule: nothing is written into a running world. A lesson is one
   * staged world with several goals in it, which is what lets drive, collect, score and park be
   * the route of a real match rather than five unrelated poses.
   */
  continues?: boolean;
  /** where to go, marked on the field. Read every frame, so it may follow the world (the nearest
   * loose element once the hopper is empty). A pure read. */
  target?(world: World, robotId: number): TutorialTarget | null;
  /** the tally of a skill asked for more than once. A pure read. */
  progress?(world: World, robotId: number, base?: number): TutorialProgress;
  /** ONE LINE shown when the step is done: what the action is for, with its points. */
  why?: string;
  /**
   * A NUMBER READ ON THE STEP'S FIRST TICK and handed back to `done` and `progress` as `base`.
   * For a predicate over a counter the world keeps for the whole run: steps that flow share one
   * world, so "the hive has tipped" was already true for a player who tipped it a step early.
   */
  baseline?(world: World, robotId: number): number;
  /** the tally keeps its best value: for a count the game itself takes back before the step is
   *  done (a tipping hive empties its cell a second before the tip is counted) */
  progressKeeps?: boolean;
  /** the touch pad control this step is about, which pulses while the step is active
   *  (tutorial.css): on a phone the button on screen is the instruction, not a keycap in prose */
  touchCue?: 'sticks' | 'shoot' | 'intake' | 'nectar';
  /**
   * SPECIFIC HELP for what the player is doing wrong right now (out of elements, wrong side of
   * the goal), or null when nothing is wrong. Shown once the step is `coachS` old.
   */
  coach?(world: World, robotId: number, ctx: TutorialHintCtx): Hint | null;
  /** seconds before `coach` may speak (default 8): a player doing fine is left alone. */
  coachS?: number;
  /** `done` has to hold this many seconds before the step completes, so an arrival is felt
   * rather than clipped by a corner at speed. Default 0. */
  settleS?: number;
  /**
   * Seconds after which the card offers Reset and Skip as help. It never SKIPS on its own: a
   * tutorial that moves on while somebody is still trying is a tutorial that decided they had
   * failed.
   */
  nudgeS?: number;
  /**
   * IS THIS STEP EVEN POSSIBLE ON THIS ROBOT? Absent ⇒ always.
   *
   * The player drives their OWN build through the tutorial, and a BIOBUZZ build without a Box
   * Tube physically cannot place a NECTAR in a FLOWER (`placeInFlower` refuses at the first
   * line). Offering a step the robot cannot complete is worse than not offering it, so the
   * step list is resolved against the spec once, when the runner is constructed, and the card
   * numbers the steps that are actually going to be asked for.
   */
  applies?(spec: RobotSpec): boolean;
}

/** one game's tutorial, hung on `GameModule.tutorial`. */
export interface TutorialSpec {
  game: GameId;
  steps: readonly TutorialStep[];
  /**
   * Applied to every step's world BEFORE that step's own `stage` — the common set-up a whole
   * tutorial wants (BIOBUZZ clears the opponent's half so nothing the player is not being
   * asked about is in the way). Same determinism contract as `stage`.
   */
  seedWorld?(world: World, robotId: number): void;
  /** the finished card's recap: one line per thing learned, with what it scores. */
  recap?: readonly string[];
}

/**
 * WHERE A STEP IS IN ITS LIFE.
 *  · `active`   the player is working on it;
 *  · `success`  it is done, and the SAME world keeps running so the result is seen. The card
 *                shows the tick, `why`, and Next;
 *  · `leaving`  Next was pressed and the next step needs a new world: the screen fades, and the
 *                rebuild happens under the fade;
 *  · `finished` every step is done.
 */
export type TutorialPhase = 'active' | 'success' | 'leaving' | 'finished';

/** what the HUD card renders — a projection, read at the 10 Hz HUD poll. */
export interface TutorialView {
  /** 0-based, within the steps this robot is actually being asked to do */
  index: number;
  count: number;
  id: string;
  title: string;
  hint: Hint;
  /** seconds spent on this step (sim time, so a paused tab does not age it) */
  elapsedS: number;
  /** the nudge line is due */
  stuck: boolean;
  /** every step is done — the card shows the sign-off */
  finished: boolean;
  phase: TutorialPhase;
  /** the done step's reason line, in `success` and `leaving` */
  why: string;
  /** Next will be taken now (the success has been on screen long enough to be seen) */
  canContinue: boolean;
  /** the control that means Next on this device: Enter, START, or nothing on touch (a button) */
  nextKey: HintKey | null;
  progress: TutorialProgress | null;
  /** specific help, when the step has some to give right now */
  coach: Hint | null;
  /** the finished card's recap lines */
  recap: readonly string[];
  /** the touch control to pulse, while the step is active */
  touchCue: string | null;
}
