import type { RobotSpec, RobotState } from '../../types';
import { clamp } from '../../math';
import { BB_SIDE_ROLLER_H, BB_SIDE_ROLLER_PROTRUDE, BB_SIDE_ROLLER_Z, bbBodyLift, bbHopperCap, bbIntakeReach } from './config';
import { bbChassisKeepOuts } from './keepOuts';
import { bbIntakeFeedOf, bbIntakeKindOf, bbLauncherOf, bbRampOnEdge } from './mechs';
import { bbIntakeEdges, bbIntakeMountOf, type BbEdge } from './mounts';

/**
 * THE INTAKE'S FOLD AND LIFT, AS THE SIM KNOWS THEM: how far each mouth still stands out when it is
 * folded, how far it rises when the hopper is full, where it is now, and what is solid there. 3D only.
 * The colliders (`sim3d/bodies.ts`), capture, the start footprint and the drawing all read this file.
 *
 * It holds no scene code: the drawn layout is a search (`scene/renderIntakeLay.ts`), too slow for the
 * server, so the two rules below are short bounds on what that search finds, and the INTAKE lane checks
 * the drawing against them over the builder's range.
 */

/** seconds a mouth takes to swing from one pose to the next, in the sim and on screen */
export const BB_STAGE_SWING_S = 0.35;
/** a hopper has to stay full this long, with nothing taken or fired, before the intake lifts (s). A robot that
 *  shoots while it collects is full for a moment after every pickup; lifting on each cost it up to a quarter of
 *  the row it was driving through */
const LIFT_AFTER_S = 0.5;
/** how far a full hopper lifts the intake (in). The least a drawn stage rises that has room to */
const LIFT = 1.4;
/** ...and beside a launcher that comes low over the mouth's end */
const LIFT_TIGHT = 0.8;
/** a launcher over the mouth leaves it room to rise only on a body lifted this far (`bbBodyLift`) */
const LIFT_UNDER_LAUNCHER = 3;
/** folding has to win at least this much to be worth it (in): below it the intake starts down */
const FOLD_WORTH = 0.5;
/** the underside of the lowest thing the arms carry over the mouth's middle (in): the roller */
const CARRIAGE_Z = 2.7;

export interface BbStageRule {
  edge: BbEdge;
  /** does it fold up for the start? */
  folds: boolean;
  /** how far past the chassis's edge it stands: folded (the whole reach where it does not fold), and down */
  foldedOut: number;
  out: number;
  /** how far a full hopper lifts it, 0 where there is no room */
  lift: number;
  /** a FLOWER ramp stands at this mouth: its hinge and arms stay at the tip line whatever the stage does,
   *  so the mouth's solid never changes */
  ramp: boolean;
  side: boolean;
}

const RULES = new WeakMap<RobotSpec, readonly BbStageRule[]>();

/** the rules for a build, one per mouth in `bbMouths` order. Empty for an import, whose intake is its CAD */
export function bbStageRules(spec: RobotSpec): readonly BbStageRule[] {
  let rules = RULES.get(spec);
  if (!rules) RULES.set(spec, (rules = spec.imported ? [] : bbIntakeEdges(bbIntakeMountOf(spec)).map((e) => ruleFor(spec, e))));
  return rules;
}

const OPPOSITE: Record<BbEdge, BbEdge> = { front: 'back', back: 'front', left: 'right', right: 'left' };
const OUTWARD: Record<BbEdge, [number, number]> = { front: [1, 0], back: [-1, 0], left: [0, 1], right: [0, -1] };

/**
 * ⚠️ THE FOLD IS BLOCKED BY WHAT STANDS BEHIND THE MOUTH, so the rule is one line in `gap`, the inches from the
 * chassis's edge back to the nearest launcher or Box Tube part. A launcher over the mouth (`gap` near 0 or
 * less) leaves the stage nowhere to go: folding would only swing it up and out in front, so it stays down.
 */
function ruleFor(spec: RobotSpec, edge: BbEdge): BbStageRule {
  const [nx, ny] = OUTWARD[edge];
  const end = nx !== 0;
  const face = (end ? spec.length : spec.width) / 2;
  let gap = Infinity;
  let tower = false;
  let tube = false;
  for (const k of bbChassisKeepOuts(spec)) {
    const g = face - (k.cx * nx + k.cy * ny) - (k.r ?? (end ? k.hx! : k.hy!));
    gap = Math.min(gap, g);
    // a Box Tube on this edge stands up through where the stage would go, at any height
    if (k.what === 'tube') [tube, tower] = [true, tower || g < 2];
  }
  const launcher = bbLauncherOf(spec, 0);
  const over = tower || gap < 0.4 || launcher.mount === edge;
  const kind = bbIntakeKindOf(spec);
  const side = kind === 'siderollers';
  const ramp = bbRampOnEdge(spec, edge);
  const mixed = bbIntakeFeedOf(spec) === 'mixed';
  const reach = bbIntakeReach(spec);
  const out = reach + (side ? BB_SIDE_ROLLER_PROTRUDE : 0);
  let folded = side
    ? Math.max(end ? (mixed ? 2.35 : 1.55) : 1.4, (end ? 5.3 : 4.6) - 0.95 * gap)
    : mixed
      ? Math.max(end ? 1.4 : 0.4, 3.4 - 0.75 * gap)
      : Math.max(0.35, 2.6 - 0.8 * gap);
  // an end mouth folds only part of the way with a launcher close behind it, and no simple rule says how far:
  // one with a tower on the robot too, or, on a low body, a double turret across it or its own guard sheet. Nor
  // does a side roller beside a dumper
  const low = bbBodyLift(spec) < LIFT_UNDER_LAUNCHER;
  const crowded = end ? (gap < 2 && tube) || (low && (launcher.kind === 'twinturret' || (mixed && gap < 1.8))) : side && gap < 1;
  if (over || ramp || crowded || folded > out - FOLD_WORTH) folded = out;
  const tight = (launcher.kind === 'dumper' && launcher.mount !== OPPOSITE[edge]) || launcher.kind === 'twinturret';
  const lift = tower ? 0 : over ? (low ? 0 : LIFT) : tight ? LIFT_TIGHT : LIFT;
  return { edge, folds: folded < out, foldedOut: folded, out, lift, ramp, side };
}

// ─────────────────────────────────────────────────────────────────────────────
// WHERE EACH MOUTH IS NOW
// ─────────────────────────────────────────────────────────────────────────────

/**
 * `RobotState.bbStage` is two numbers a mouth, `[what, since]`, in `bbMouths` order, `since` in ticks of
 * `world.time`. ABSENT MEANS EVERY MOUTH IS DOWN, which is every 2D robot and import, and most robots most of
 * the time: a mouth that has come down is taken off the wire again. It is written only when something changes.
 */
export const BB_STAGE_DOWN = 0; // down, or on its way there from `LIFTED`
export const BB_STAGE_FOLDED = 1; // folded, and WAITING there once the match has started
export const BB_STAGE_LIFTED = 2; // lifted, or on its way there from down
export const BB_STAGE_UNFOLD = 3; // on its way down from `FOLDED`
export const BB_STAGE_UNFOLD_UP = 4; // from `FOLDED` straight to lifted: the hopper is full at the start

const TICKS = 60;
const stamp = (time: number): number => Math.max(1, Math.round(time * TICKS));
const elapsed = (since: number, time: number): number => time - since / TICKS;
/** float noise in `world.time` against a whole number of ticks */
const EPS = 1e-6;
const moving = (since: number, time: number): boolean => elapsed(since, time) < BB_STAGE_SWING_S - EPS;
const ease = (t: number): number => t * t * (3 - 2 * t);

/** the state a robot starts a 3D match in: every mouth that folds, folded. Undefined where none does */
export function bbStageAtStart(spec: RobotSpec): number[] | undefined {
  const rules = bbStageRules(spec);
  return rules.some((q) => q.folds) ? rules.flatMap((q) => [q.folds ? BB_STAGE_FOLDED : BB_STAGE_DOWN, 0]) : undefined;
}

/** WHERE MOUTH `i` IS: `fold` 1 folded to 0, `lift` 0 to 1 lifted. The drawing's one input */
export function bbStagePose(r: RobotState, i: number, time: number): { fold: number; lift: number } {
  const s = r.bbStage;
  if (!s) return { fold: 0, lift: 0 };
  const what = s[2 * i] ?? BB_STAGE_DOWN;
  if (what === BB_STAGE_FOLDED) return { fold: 1, lift: 0 };
  const e = ease(clamp(elapsed(s[2 * i + 1], time) / BB_STAGE_SWING_S, 0, 1));
  switch (what) {
    case BB_STAGE_LIFTED:
      return { fold: 0, lift: e };
    case BB_STAGE_UNFOLD:
      return { fold: 1 - e, lift: 0 };
    case BB_STAGE_UNFOLD_UP:
      return { fold: 1 - e, lift: e };
    default:
      return { fold: 0, lift: 1 - e };
  }
}

/** is any mouth up and kept there by something under it, with the match running? */
export function bbStageWaiting(r: RobotState): boolean {
  const s = r.bbStage;
  if (!s) return false;
  const full = r.hopper.length >= bbHopperCap(r.spec);
  for (let i = 0; i < s.length; i += 2) if (s[i] === BB_STAGE_FOLDED || (!full && (s[i] === BB_STAGE_LIFTED || s[i] === BB_STAGE_UNFOLD_UP))) return true;
  return false;
}

/**
 * CAN MOUTH `edge` TAKE AN ELEMENT WHOSE TOP IS `top` IN UP? Only once the rollers are down on it. On its way
 * down that is before the swing ends, and the taller the element the sooner, so a shot out of a full hopper
 * costs the next pickup the honest part of the swing and no more.
 */
export function bbStageTakes(r: RobotState, edge: string, top: number, time: number): boolean {
  if (!r.bbStage) return true;
  const rules = bbStageRules(r.spec);
  const i = rules.findIndex((q) => q.edge === edge);
  if (i < 0) return true;
  const at = bbStagePose(r, i, time);
  if (r.bbStage[2 * i] === BB_STAGE_LIFTED) return false;
  // (folding swings the front roller up about 6 in)
  return CARRIAGE_Z + at.lift * rules[i].lift + at.fold * 6 <= top + 0.05;
}

// ─────────────────────────────────────────────────────────────────────────────
// WHAT IS SOLID
// ─────────────────────────────────────────────────────────────────────────────

/** what stands in front of one mouth. `null` is the lowered intake. `folded`: one box `out` deep, at the
 *  lintel's height. `lifted`: the mouth's whole reach, from `from` up (`rollers`: how far the side rollers rose) */
export type BbMouthSolid = null | { folded: true; out: number } | { folded: false; from: number; rollers: number };

/** `solidAt`'s states as one short string, '' when every mouth is down: what a collider set was built for */
export function bbStageKey(r: RobotState, time: number): string {
  const s = r.bbStage;
  if (!s) return '';
  const rules = bbStageRules(r.spec);
  let key = '';
  for (let i = 0; i < rules.length; i++) {
    const what = s[2 * i];
    // A mouth is solid where it is GOING once it may go there, so nothing drives in under it on its way down.
    // On its way up it stays solid below until it is clear.
    key += rules[i].ramp ? 'd' : what === BB_STAGE_FOLDED ? 'f' : what === BB_STAGE_UNFOLD_UP || (what === BB_STAGE_LIFTED && !moving(s[2 * i + 1], time)) ? 'u' : 'd';
  }
  return /[fu]/.test(key) ? key : '';
}

/** the solids a key names, one per mouth in `bbMouths` order; undefined for '' */
export function bbStageSolids(spec: RobotSpec, key: string): BbMouthSolid[] | undefined {
  if (!key) return undefined;
  return bbStageRules(spec).map((q, i): BbMouthSolid => {
    if (key[i] === 'f') return { folded: true, out: q.foldedOut };
    if (key[i] !== 'u') return null;
    // side rollers hang almost to the tiles, so a foot bar meets them lifted as it does down; with only the
    // rollers solid there it would catch between them
    return { folded: false, from: (q.side ? BB_SIDE_ROLLER_Z - BB_SIDE_ROLLER_H / 2 : CARRIAGE_Z) + q.lift, rollers: q.side ? q.lift : 0 };
  });
}

/** THE FOOTPRINT A ROBOT STARTS ON: `down`, with each mouth that folds drawn in. `down` is the build's own
 *  footprint and is returned as it is where nothing folds */
export function bbFoldedFootprint(spec: RobotSpec, down: { front: number; rear: number; half: number }): { front: number; rear: number; half: number } {
  const rules = bbStageRules(spec);
  if (!rules.some((q) => q.folds)) return down;
  return footprintWith(spec, down, (i) => rules[i].folds);
}

/** `robotExtents` for a robot right now: a folded mouth is not out there yet */
export function bbExtentsNow(r: RobotState, down: { front: number; rear: number; half: number }): { front: number; rear: number; half: number } {
  const s = r.bbStage;
  if (!s || !s.some((v, i) => i % 2 === 0 && v === BB_STAGE_FOLDED)) return down;
  return footprintWith(r.spec, down, (i) => s[2 * i] === BB_STAGE_FOLDED);
}

function footprintWith(spec: RobotSpec, down: { front: number; rear: number; half: number }, folded: (i: number) => boolean): { front: number; rear: number; half: number } {
  const e = { ...down };
  let half = 0;
  bbStageRules(spec).forEach((q, i) => {
    const out = folded(i) ? q.foldedOut : undefined;
    if (q.edge === 'front') e.front = out === undefined ? down.front : spec.length / 2 + out;
    else if (q.edge === 'back') e.rear = out === undefined ? down.rear : spec.length / 2 + out;
    else half = Math.max(half, out === undefined ? down.half : spec.width / 2 + out);
  });
  if (half > 0) e.half = half;
  return e;
}

// ─────────────────────────────────────────────────────────────────────────────
// THE TICK
// ─────────────────────────────────────────────────────────────────────────────

/** where a mouth wants to go: down, or straight to lifted */
export type BbStageGoal = 'down' | 'lifted';

/**
 * ONE ROBOT'S MOUTHS, THIS TICK, after the solve and before capture. `room(i, to)` says whether what would become
 * solid there is clear of everything; a mouth that has no room stays where it is and asks again next tick.
 * Going UP needs no room: the lifted intake is inside the lowered one.
 */
export function bbStageTick(r: RobotState, running: boolean, time: number, room: (i: number, to: BbStageGoal) => boolean): void {
  if (!running) return;
  const settledFull = r.hopper.length >= bbHopperCap(r.spec) && time - Math.max(r.lastIntakeAt, r.lastFireAt) > LIFT_AFTER_S;
  if (!r.bbStage && !settledFull) return;
  const rules = bbStageRules(r.spec);
  if (rules.length === 0) return;
  const now = stamp(time);
  const s = r.bbStage ?? rules.flatMap(() => [BB_STAGE_DOWN, 0]);
  let next: number[] | null = null;
  const set = (i: number, what: number, since: number): void => {
    next ??= [...s];
    next[2 * i] = what;
    next[2 * i + 1] = since;
  };
  const full = r.hopper.length >= bbHopperCap(r.spec);
  rules.forEach((q, i) => {
    const [what, since] = [s[2 * i], s[2 * i + 1]];
    // (one that is up already stays up while the hopper is full)
    const up = q.lift > 0 && full && (settledFull || what === BB_STAGE_LIFTED || what === BB_STAGE_UNFOLD_UP);
    const inFlight = what !== BB_STAGE_FOLDED && since > 0 && moving(since, time);
    // turned round part-way: the same curve run back from where it is
    const back = inFlight ? now - (Math.round(BB_STAGE_SWING_S * TICKS) - (now - since)) : now;
    switch (what) {
      case BB_STAGE_FOLDED:
        if (room(i, up ? 'lifted' : 'down')) set(i, up ? BB_STAGE_UNFOLD_UP : BB_STAGE_UNFOLD, now);
        break;
      case BB_STAGE_UNFOLD:
        if (!inFlight) set(i, up ? BB_STAGE_LIFTED : BB_STAGE_DOWN, up ? now : 0);
        break;
      case BB_STAGE_LIFTED:
      case BB_STAGE_UNFOLD_UP:
        if (up || (inFlight && what === BB_STAGE_UNFOLD_UP)) break;
        // (on its way up it is still solid below, so it needs no room to turn round)
        if (inFlight || room(i, 'down')) set(i, BB_STAGE_DOWN, back);
        break;
      default:
        if (up) set(i, BB_STAGE_LIFTED, back);
        else if (since > 0 && !inFlight) set(i, BB_STAGE_DOWN, 0);
    }
  });
  if (!next) return;
  if ((next as number[]).some((v) => v !== 0)) r.bbStage = next;
  else delete r.bbStage;
}
