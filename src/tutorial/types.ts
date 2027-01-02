import type { Alliance, RobotSpec, Vec2, World } from '../types';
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
 * open — the same moment `stageBiobuzz` lays out the field. Moving to a step that does not
 * `continues` the one before REBUILDS the world and stages that one, behind a fade
 * (`GameController.rebuildForTutorial`).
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
  /** on touch, the buttons the player took off the pad (`MobileLayout.hidden`): they are in the match menu */
  touchHidden?: readonly string[];
  /** the Auto-intake assist is on: the intake runs by itself, so a hint must not ask for a hold */
  autoIntake?: boolean;
  /** Auto-fire is on in the player's own assists: off for the lesson, back in a match (`tutorialAssists`) */
  autoFireAfter?: boolean;
  /** the robot drives FIELD-centric: the stick's up is up the screen whichever way the robot faces.
   *  False means "forward" is the robot's own nose, which a new driver has to be told */
  fieldCentric?: boolean;
  /** the robot is driving as a TANK (a butterfly on its tank wheels too), and how its controls are
   *  laid out: 'arcade' is drive and turn, 'sides' is one stick or key pair per side. Absent when
   *  it strafes. The touch pad is always drive and turn, so 'sides' never comes with it */
  tank?: 'arcade' | 'sides';
  /** Flip front is on: "forward" is the robot's back */
  flipped?: boolean;
  /** the player's colour, so a hint can say which of two like things is theirs */
  alliance?: Alliance;
}

/**
 * WHERE THE CURRENT STEP WANTS THE PLAYER, drawn ON THE FIELD by the shared renderer in both
 * views (`Renderer.setTutorialTarget`). Field inches, already in the player's own alliance frame.
 *
 * Every playtest of the first tutorial failed at the same place: the card DESCRIBED a location
 * ("the taped strip in the far corner", "the open side of the up cell") and nothing on the field
 * marked it. A marker on the thing itself needs no vocabulary, so every step that names a place
 * gives one, and the label is the plain noun for it.
 *
 * A zone may be a `lane`: a strip running AWAY from the driver, up the field. Its far end is under
 * the tutorial card in the 2D view, which is where a label above it would go, so the 2D label
 * stands beside it instead (`render/tutorialMarker.ts`, `placeLabel`).
 */
export type TutorialTarget = (
  | { kind: 'zone'; x0: number; y0: number; x1: number; y1: number; label: string; lane?: boolean }
  | { kind: 'spot'; x: number; y: number; r: number; label: string }
) & {
  /** corners the dotted lead bends round, robot first, when the straight line crosses something solid */
  via?: readonly Vec2[];
  /** a SECOND thing worth seeing that is not where to drive (the hive a shot goes into): a quieter
   *  ring and label, with no lead and no pointer */
  aim?: {
    x: number;
    y: number;
    r: number;
    label: string;
    /** height above the tiles, in: the 3D view draws the ring there (a hive cell is near the top
     *  of its frame, and a ring on the floor under it read as a second place to drive to) */
    z?: number;
  };
  /** the edges of the ROBOT to light up, field frame: its intakes, on a step that says "intake" to
   *  somebody who has not met the word */
  edges?: readonly (readonly [Vec2, Vec2])[];
};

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
   *
   * `spec` is the robot the lesson is run with, for a step whose instruction is not the same for
   * every build (BIOBUZZ's collect step: a tank with side intakes cannot "drive over" anything).
   * Absent when a check asks with no robot: then it is the line most builds get.
   */
  hint(ctx: TutorialHintCtx, spec?: RobotSpec): Hint;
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
  target?(world: World, robotId: number, turn?: boolean): TutorialTarget | null;
  /**
   * DOES THE ROBOT HAVE TO TURN right now? Asked every sim tick, and steadied by the runner
   * (`TUTORIAL_STEADY_S`): `coach`, `target` and `cueIdle` are handed the steadied answer as `turn`, so
   * the line and the lit edges change together and neither blinks. `on` is the answer in force: ask for
   * a little more than the limit before letting go of a yes. `ctx` is the card's last one, absent
   * until it has been drawn. A step called without `turn` (a check) answers for the world as it is.
   */
  turn?(world: World, robotId: number, on: boolean, ctx?: TutorialHintCtx): boolean;
  /** the tally of a skill asked for more than once. A pure read. */
  progress?(world: World, robotId: number, base?: number): TutorialProgress;
  /** ONE LINE shown when the step is done: what the action is for, with its points. */
  why?: string;
  /**
   * THIS STEP'S LINE ON THE FINISHED CARD, after the spec's own (`TutorialSpec.recap`). On the step
   * and not in that list when the step does not `applies` to every build: the card then lists it
   * only for a robot that was offered the step. BIOBUZZ's recap told every player that a nectar
   * in a flower scores 5, including the ones whose robot cannot place one and who were never shown
   * a flower.
   */
  recap?: string;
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
   *  (tutorial.css; 'sticks' is both, 'turn' the TURN stick alone): on a phone the button on screen is the instruction, not a keycap in prose */
  touchCue?: 'sticks' | 'turn' | 'shoot' | 'intake' | 'nectar';
  /** true while that control would do nothing (Shoot with an empty hopper): the pulse stops. A pulsing
   *  button says "press me", and a playtester held a dead one for as long as it pulsed. */
  cueIdle?(world: World, robotId: number, turn?: boolean): boolean;
  /**
   * IS A SHOT THE THING TO DO RIGHT NOW? The game's shot path is drawn in a lesson only while this is true
   * (`TutorialRunner.hidesShot`): anywhere else it is a second dotted line, to somewhere the card is not
   * sending the player. Absent: never. Asked every frame.
   */
  shot?(world: World, robotId: number): boolean;
  /** seconds a held success stays up before a step that `continues` follows (default
   *  `TUTORIAL_FLOW_S`), for a `why` that takes longer to read than most. */
  flowS?: number;
  /**
   * SPECIFIC HELP for what the player is doing wrong right now (out of elements, wrong side of
   * the goal), or null when nothing is wrong. Shown once the step is `coachS` old.
   */
  coach?(world: World, robotId: number, ctx: TutorialHintCtx, turn?: boolean): Hint | null;
  /**
   * seconds before `coach` may speak (default 8): a player doing fine is left alone.
   *
   * BY BUILD where the hint is (`hint(ctx, spec)`): the line takes the hint's place, so a build with a
   * longer hint needs longer to have read it (three words a second).
   */
  coachS?: number | ((spec: RobotSpec) => number);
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
   * tutorial wants (BIOBUZZ re-lays the loose pollen a one-robot field leaves in the lesson's
   * way: `tidyField`). Same determinism contract as `stage`.
   */
  seedWorld?(world: World, robotId: number): void;
  /**
   * An event line the lesson brings on by itself: a player who does what the card says must not be
   * warned for it. A line this answers true for is neither shown nor sounded while the tutorial
   * runs. Presentation only: the rule still runs in the world.
   */
  hushes?(line: string): boolean;
  /** the finished card's recap: one line per thing learned, with what it scores. The lines every
   *  build is taught; a step that not every build gets carries its own (`TutorialStep.recap`). */
  recap?: readonly string[];
  /**
   * The finished card's second list: controls the lesson never asked for, one short line each,
   * composed like a hint so each names the player's own key, button or on-screen label. Only
   * controls this robot and this device really have.
   */
  extras?(c: TutorialHintCtx, spec: RobotSpec): readonly Hint[];
  /**
   * This lesson has a step whose card stands at the FOOT of the screen (`cardAtFoot`), and this many
   * inches of floor along the driver's wall hold no robot anywhere that step can be done. A sideways
   * phone's bar ends on that line, so it hides no robot there (`Camera.configure`).
   */
  footClearIn?: number;
}

/**
 * WHERE A STEP IS IN ITS LIFE.
 *  · `active`   the player is working on it;
 *  · `success`  it is done, and the SAME world keeps running so the result is seen. The card
 *                shows the tick, `why`, and Next;
 *  · `leaving`  a new world is coming (Next into a step that needs one, Skip, or Reset): the
 *                screen fades, and the rebuild happens under the fade;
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
  /** the done step's reason line, shown while `completed` */
  why: string;
  /** the step was DONE (not skipped or reset): the card shows the tick. `leaving` alone does not
   *  say so, because a Skip and a Reset fade too */
  completed: boolean;
  /** Next will be taken now (the success has been on screen long enough to be seen). On the finished
   *  card the same for its primary button */
  canContinue: boolean;
  /** the Start control on this device: Enter, START, or nothing on touch (a button). It is Next on a
   *  done step, a HOLD to skip on an active one, and the practice match on the finished card */
  nextKey: HintKey | null;
  /** the Restart control, which puts the step back; null on touch or unbound, like `nextKey` */
  resetKey: HintKey | null;
  /** the finished card's "Keep driving": Escape, or the pad's menu button; null on touch */
  stayKey: HintKey | null;
  /** the Start control is being held and the step will be skipped if it stays down */
  skipping: boolean;
  progress: TutorialProgress | null;
  /** specific help, when the step has some to give right now */
  coach: Hint | null;
  /** the finished card's recap lines: the spec's, then one for each step this robot was offered
   *  that has its own */
  recap: readonly string[];
  /** `TutorialSpec.extras`, resolved; only ever non-empty on the finished card */
  extras: readonly Hint[];
  /** the touch control to pulse, while the step is active */
  touchCue: string | null;
}
