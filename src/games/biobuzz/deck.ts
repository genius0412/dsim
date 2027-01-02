import type { RobotSpec } from '../../types';
import { hyp } from '../../math';
import { fitSkipped, spendFit } from '../../sim/fitBudget';
import { BB_BOX_TUBE_CLAW_OUT, BB_LAUNCH_LINE_FRAC, BB3_NECTAR_TURRET_R, BB3_TURRET_R, bbPrismLimits, bbSizeGrid } from './config';
import { bbSizeLegal, bbSizeOver } from './legal';
import {
  BB_LIFT_POSITIONS,
  type BbLauncherSpec,
  bbCellsAdjacent,
  bbHeadSize,
  bbIsTurreted,
  bbLauncherBlocker,
  bbLauncherOf,
  bbLiftOf,
} from './mechs';
import {
  BB_MOUNT_POSITIONS,
  type BbEdge,
  type BbMountPos,
  EDGE_DIR,
  MOUNT_DIR,
  bbIntakeEdges,
  bbIntakeMountOf,
  bbShooterEdgeOf,
  bbShooterMountOf,
  importRingRadius,
  importTurretLocal,
  mountsClash,
} from './mounts';

/**
 * WHAT IS BOLTED WHERE, AND WHAT FITS. The upper deck's outline, the places on it where a turret, a
 * fixed shooter, a dumper and the Box Tube stand, and which cells of the 3x3 map a build of this size
 * can use. The sim, both renderers, the 2D sprite, the builder and the coercer read this one file, so
 * nothing is drawn, fired from or offered where it is not held up.
 *
 * Owner, 2026-12-26: "Make sure that the design of the robot & the robot building constraints make it
 * so that every component looks like they belong in that place and nothing is hanging over the edge."
 *
 *  · A TURRET's whole bearing stands on the flat of the deck, `BB_DECK_MARGIN` in from its edge, and its
 *    head turns inside the chassis outline.
 *  · A DOUBLE TURRET is two such bearings (smaller ones), with two heads clear of each other. Only one facing
 *    forward has to be inside the outline, for two 5-in sweeps never are, and over an intake not even that:
 *    there the panel runs out to the chassis's edge to carry it, over the intake it covers, on two posts that
 *    stand on the chassis (`bbPlatePosts`).
 *  · A FIXED SHOOTER's plinth and a DUMPER's feet stand on the flat of the deck.
 *  · THE BOX TUBE comes up through the deck, `BB_TUBE_INSET` in from both edges it is near, in a flange
 *    bolted to it. Not on a side with an intake, which folds into that space.
 *
 * ⚠️ None of it reads the robot's HEIGHT: a cell that fits, fits at every height, and a launcher does
 * not move when the height dial does. An IMPORT's parts are where they were placed on its CAD.
 *
 * `config.ts` imports this file and this file imports it: only functions cross, and none is called
 * while either is loading.
 */

/** how far the upper body stands in from the chassis edge (in): a plain edge, and one an intake or its FLOWER
 * ramp folds up against (a ramp used to narrow the body on all four sides) */
const INSET = 0.3;
const INSET_MOUTH = 2.8;
/** how far the closed body's sides stand in from the upper plates' faces: a plate, and air behind it */
export const BB_PLATE_IN = 0.24;
/** the folded shoulder between the sides and the top panel, as high as it is deep */
export const BB_SHOULDER = 0.42;
/** the deck left outside whatever is bolted to it (in) */
export const BB_DECK_MARGIN = 0.25;

export interface BbPlan {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}
type Sized = Pick<RobotSpec, 'length' | 'width'> & Partial<RobotSpec>;
interface Pt {
  x: number;
  y: number;
}

const mouthsOf = (spec: Sized): BbEdge[] => bbIntakeEdges(bbIntakeMountOf(spec as RobotSpec));

/** THE UPPER BODY'S FOOTPRINT, outside its plates (`bbUpperBody` is it with a height) */
export function bbBodyPlan(spec: Sized): BbPlan {
  const mouths = mouthsOf(spec);
  const inset = (e: BbEdge): number => (mouths.includes(e) ? INSET_MOUTH : INSET);
  return { x0: -spec.length / 2 + inset('back'), x1: spec.length / 2 - inset('front'), y0: -spec.width / 2 + inset('right'), y1: spec.width / 2 - inset('left') };
}

/** how far back from an intake edge the body's cut corners start, `[front, rear]` (0 at a plain end) */
export function bbPlanRun(spec: Sized): [number, number] {
  const U = bbBodyPlan(spec);
  const open = [spec.length / 2 - U.x1 > 1, spec.length / 2 + U.x0 > 1];
  const c = Math.min(3, Math.max(0.8, (U.x1 - U.x0 - 6) / (open[0] && open[1] ? 2 : 1)));
  return [open[0] ? c : 0, open[1] ? c : 0];
}

export interface BbDeck extends BbPlan {
  /** how much of each front and rear corner is cut off at 45 degrees, `[front, rear]` */
  cut: [number, number];
  /** how far the panel runs out over each intake edge to carry a bearing (0 but on a short robot). It is
   *  in `x0`…`y1` already */
  lip: Record<BbEdge, number>;
  /** half the width of a lip that carries one of a double's bearings, about the middle of its edge. A single
   *  turret's is as wide as the straight edge it runs out of */
  tongue?: number;
  /** a turret's bearing: its radius */
  ring: number;
}

/** a double turret's bearings, and the smallest one a head stands on (in) */
const TWIN_RING = 2.6;
const RING_MIN = 1.9;
/** the panel either side of a double's bearing where it runs out over an intake (in) */
const TONGUE_SIDE = 0.9;

/** a panel run out this far or further stands on posts, and is as wide as the deck (in) */
const POSTED_LIP = 1.4;
/** a post's middle from the chassis's edge, and from the end of the mouth it stands beside (in): behind the roller,
 *  inside the intake's arms, hinge and belts */
const POST_IN = 1.35;
const POST_ALONG = 1.9;
export const BB_POST_R = 0.4;
const POST_SOCKET = 0.74;

/**
 * THE TWO POSTS UNDER A PANEL THAT RUNS OUT OVER AN INTAKE, or null where it is short enough to hang off the body. A
 * turret there stood on a narrow shelf (owner, 2026-12-28: "the front shooter is basically unsupported below", naming
 * Droid Force 23849, whose two turrets share one flat plate on round posts). An intake between posts cannot swing.
 */
export function bbPlatePosts(spec: Sized, edge: BbEdge): Pt[] | null {
  const D = bbDeck(spec);
  if (D.lip[edge] < POSTED_LIP) return null;
  const end = edge === 'front' || edge === 'back';
  // (and its socket whole under the panel)
  const out = Math.min((end ? spec.length : spec.width) / 2 - POST_IN, { front: D.x1, back: -D.x0, left: D.y1, right: -D.y0 }[edge] - POST_SOCKET);
  return [1, -1].map((s) => {
    const along = s * ((end ? spec.width : spec.length) / 2 - POST_ALONG);
    const n = EDGE_DIR[edge];
    return { x: n.x * out - n.y * along, y: n.y * out + n.x * along };
  });
}

/** THE FLAT OF THE UPPER DECK, and the bearing it carries */
export function bbDeck(spec: Sized): BbDeck {
  const U = bbBodyPlan(spec);
  const D = { x0: U.x0 + BB_SHOULDER, x1: U.x1 - BB_SHOULDER, y0: U.y0 + BB_PLATE_IN + BB_SHOULDER, y1: U.y1 - BB_PLATE_IN - BB_SHOULDER };
  const [f, r] = bbPlanRun(spec).map((c) => (c ? c - (2 - Math.SQRT2) * BB_SHOULDER : 0));
  const lip: Record<BbEdge, number> = { front: 0, back: 0, left: 0, right: 0 };
  const most = Math.min(3.8, 0.24 * Math.min(spec.length, spec.width));
  const l = bbLauncherOf(spec as RobotSpec, 0);
  const flat = { ...D, cut: [f, r] as [number, number], lip };
  if (l.kind === 'twinturret') {
    const { ring, over } = twinReach(spec, { ...flat, ring: Math.min(TWIN_RING, most) }, l);
    for (const e of Object.keys(over) as BbEdge[]) lip[e] = over[e]!;
    return { x0: D.x0 - lip.back, x1: D.x1 + lip.front, y0: D.y0 - lip.right, y1: D.y1 + lip.left, cut: [f, r], lip, ring, tongue: Math.max(...Object.values(lip)) < POSTED_LIP ? ring + BB_DECK_MARGIN + TONGUE_SIDE : (l.mount === 'left' || l.mount === 'right' ? D.x1 - D.x0 : D.y1 - D.y0) / 2 };
  }
  const depth = Math.min(D.x1 - D.x0, D.y1 - D.y0);
  let ring = Math.min(most, Math.max(RING_MIN, depth / 2 - BB_DECK_MARGIN));
  if (l.kind === 'turret') {
    // (off the middle, no bigger than leaves its cell a different place from the middle one)
    const d = MOUNT_DIR[l.mount];
    for (const span of [d.x ? D.x1 - D.x0 : Infinity, d.y ? D.y1 - D.y0 : Infinity]) ring = Math.min(ring, Math.max(RING_MIN, span / 2 - CELL_MIN - BB_DECK_MARGIN));
    const mouths = mouthsOf(spec);
    const need = 2 * (ring + BB_DECK_MARGIN);
    for (const [ends, gap] of [[['front', 'back'], need - (D.x1 - D.x0)], [['left', 'right'], need - (D.y1 - D.y0)]] as const) {
      const over = ends.filter((e) => mouths.includes(e));
      if (gap > 0) for (const e of over) lip[e] = gap / over.length;
    }
  }
  return { x0: D.x0 - lip.back, x1: D.x1 + lip.front, y0: D.y0 - lip.right, y1: D.y1 + lip.left, cut: [f, r], lip, ring };
}

/**
 * A DOUBLE TURRET'S DECK. Its two heads stand a sweep and a sweep apart, and where the flat of the deck is too short
 * for that the panel runs out over an intake edge, as a real robot's top plate does, no further than the chassis's own
 * edge and only as far as it has to (owner, 2026-12-27: "There are existing robots that are single intake double turret
 * front and back but ours can't fit?"). The bearings shrink before the build is refused.
 */
function twinReach(spec: Sized, D: BbDeck, l: BbLauncherSpec): { ring: number; over: Partial<Record<BbEdge, number>> } {
  const mouths = mouthsOf(spec);
  const [a, b] = [MOUNT_DIR[l.mount], MOUNT_DIR[l.mount2 ?? l.mount]];
  const need = sweepOf(spec, 0) + sweepOf(spec, 1);
  const axes = [
    { ends: ['back', 'front'] as const, at: [Math.sign(a.x), Math.sign(b.x)], room: ['x0', 'x1'] as const, h: spec.length / 2, corner: !!(a.y || b.y) },
    { ends: ['right', 'left'] as const, at: [Math.sign(a.y), Math.sign(b.y)], room: ['y0', 'y1'] as const, h: spec.width / 2, corner: !!(a.x || b.x) },
  ];
  const at = (R: BbPlan, [lo, hi]: readonly ['x0' | 'y0', 'x1' | 'y1'], s: number): number => (s > 0 ? R[hi] : s < 0 ? R[lo] : (R[lo] + R[hi]) / 2);
  const tryRing = (ring: number): Partial<Record<BbEdge, number>> | null => {
    const e = ring + BB_DECK_MARGIN;
    const Q = { ...D, ring };
    const R = [ringRoom(spec, Q, 0, true), ringRoom(spec, Q, 1, true)];
    const off = axes.map((k) => at(R[0], k.room, k.at[0]) - at(R[1], k.room, k.at[1]));
    const over: Partial<Record<BbEdge, number>> = {};
    let ok = hyp(off[0], off[1]) >= need - 1e-9;
    axes.forEach((k, i) => {
      const ends = k.ends.filter((q) => mouths.includes(q));
      const far = [k.at[0], k.at[1]].filter((q) => q !== 0);
      const [d0, d1] = [D[k.room[0]], D[k.room[1]]];
      if (!ends.length || k.corner) return;
      if (k.at[0] === k.at[1]) {
        // side by side on this axis: a deck too short for a bearing carries it over the intake, as a single's is
        const gap = 2 * e - (d1 - d0);
        if (gap > 0 && !far.length) for (const q of ends) over[q] = gap / ends.length;
      } else if (!ok && far.length === 2) {
        const gap = Math.sqrt(Math.max(0, need * need - off[1 - i] * off[1 - i])) - Math.abs(off[i]);
        const out = ends.map((q) => {
          const s = q === k.ends[1] ? 1 : -1;
          const head = R[k.at[0] === s ? 0 : 1];
          return { q, now: s * at(head, k.room, s), flat: s * (s > 0 ? d1 : d0) };
        });
        // (shared by two intakes, all of it over one)
        if (out.every((o) => o.now + gap / ends.length + e <= k.h + 1e-9)) {
          for (const o of out) over[o.q] = Math.max(0, o.now + gap / ends.length + e - o.flat);
          ok = true;
        }
      }
    });
    return ok ? over : null;
  };
  // (the smallest first: most of what does not fit does not fit at any size)
  const least = tryRing(Math.min(D.ring, RING_MIN));
  if (!least) return { ring: D.ring, over: {} };
  for (let ring = D.ring; ring > RING_MIN; ring -= 0.05) {
    const over = tryRing(ring);
    if (over) return { ring, over };
  }
  return { ring: Math.min(D.ring, RING_MIN), over: least };
}

/** how far inside the flat of the deck a disc of radius `r` (0 for a point) stands: negative is over its edge */
export function bbOnDeck(D: BbDeck, p: Pt, r = 0): number {
  const side = Math.max(p.y - D.y1, D.y0 - p.y);
  // (a lip is as wide as the straight edge it runs out of, or as its tongue)
  const corner = (c: number, x: number): number => (c <= 0 ? Infinity : x > 0 ? -c - side : (-c - x - side) / Math.SQRT2);
  const on = Math.min(-side, D.x1 - p.x, p.x - D.x0, corner(D.cut[0], p.x - D.x1 + D.lip.front), corner(D.cut[1], D.x0 + D.lip.back - p.x));
  if (D.tongue === undefined) return on - r;
  const past = (lip: number, out: number, along: number): number => (lip > 0 && out + r > -lip + 1e-9 ? D.tongue! - Math.abs(along) : Infinity);
  return Math.min(on, past(D.lip.front, p.x - D.x1, p.y), past(D.lip.back, D.x0 - p.x, p.y), past(D.lip.left, p.y - D.y1, p.x), past(D.lip.right, D.y0 - p.y, p.x)) - r;
}
const rectOnDeck = (D: BbDeck, q: BbPlan): number => Math.min(...[q.x0, q.x1].flatMap((x) => [q.y0, q.y1].map((y) => bbOnDeck(D, { x, y }))));

// ── THE DUMPER ───────────────────────────────────────────────────────────────────────────────
/**
 * A DUMPER'S STAND, in its firing edge's own frame: its shaft `pivot` out from the robot's middle, its two
 * side frames `half` off the edge's middle, and each one's foot `foot` long either side of the shaft. Both
 * frames stand on the flat of the deck, so a deck narrower than the edge has a narrower bucket.
 */
export function bbDumperStand(spec: Sized, edge: BbEdge): { pivot: number; half: number; foot: number } {
  const D = bbDeck(spec);
  const end = edge === 'front' || edge === 'back';
  const [dist, span] = end ? [spec.length / 2, spec.width / 2] : [spec.width / 2, spec.length / 2];
  const near = { front: D.x1, back: -D.x0, left: D.y1, right: -D.y0 }[edge];
  const far = { front: -D.x0, back: D.x1, left: -D.y0, right: D.y1 }[edge];
  const lat = end ? Math.min(D.y1, -D.y0) : Math.min(D.x1, -D.x0);
  const foot = Math.min(1.5, (near + far) / 2 - 0.1);
  let pivot = Math.max(Math.min(dist - Math.min(8, dist * 0.8), near - foot - 0.1), foot + 0.1 - far);
  // (a Box Tube on a rail beside it stands behind it, so its shaft moves out by what the tube's flange needs)
  const tube = bbLiftOf(spec as RobotSpec)?.mount;
  if (tube && (end ? tube === 'left' || tube === 'right' : tube === 'front' || tube === 'back')) {
    const cut = end ? D.cut[edge === 'front' ? 1 : 0] : 0;
    pivot = Math.max(pivot, Math.min(foot + 2 * BB_TUBE_FLANGE + 0.12 - (far - cut), near - foot - 0.1));
  }
  let half = Math.min(span * 0.855, lat - 0.1);
  // ...and inside the corners cut off over an intake
  const n = EDGE_DIR[edge];
  const stands = (h: number): boolean =>
    [pivot - foot, pivot + foot].every((u) => [h, -h].every((v) => bbOnDeck(D, { x: n.x * u - n.y * v, y: n.y * u + n.x * v }) > 0.05));
  while (half > 1.5 && !stands(half)) half -= 0.05;
  return { pivot, half, foot };
}
/** half the line a dumper's load leaves along: `BB_LAUNCH_LINE_FRAC` of its edge, less where its bucket is narrower */
export function bbDumperLine(spec: Sized, edge: BbEdge): number {
  const span = (edge === 'front' || edge === 'back' ? spec.width : spec.length) / 2;
  return BB_LAUNCH_LINE_FRAC * span * Math.min(1, bbDumperStand(spec, edge).half / (0.855 * span));
}
/** the part of the chassis a dumper's bucket and frames stand over */
function dumperPlan(spec: Sized, edge: BbEdge): BbPlan {
  const { pivot, half, foot } = bbDumperStand(spec, edge);
  const [u0, u1, v] = [pivot - foot, edge === 'front' || edge === 'back' ? spec.length / 2 : spec.width / 2, half + 0.3];
  return edge === 'front' ? { x0: u0, x1: u1, y0: -v, y1: v } : edge === 'back' ? { x0: -u1, x1: -u0, y0: -v, y1: v } : edge === 'left' ? { x0: -v, x1: v, y0: u0, y1: u1 } : { x0: -v, x1: v, y0: -u1, y1: -u0 };
}

// ── THE BOX TUBE ─────────────────────────────────────────────────────────────────────────────
/** the mast's middle from the chassis edge (in): the flange round it is whole on the flat of the deck */
export const BB_TUBE_INSET = 1.9;
/** the flange's half-width, and the mast's, with its bearing block (in) */
export const BB_TUBE_FLANGE = 0.9;
const TUBE_HALF = 0.65;

/**
 * WHERE THE MAST STANDS, and which way its folded arm lies: along the rail, or in over the deck beside a
 * dumper. In the middle of its edge, or as near to it as a dumper across the deck leaves room for; at a
 * corner, in from both edges.
 */
export function bbTubeBase(spec: Sized, mount: BbMountPos): Pt & { sx: number; sy: number } {
  const pos = mount === 'center' ? 'front' : mount;
  const d = { x: Math.sign(MOUNT_DIR[pos].x), y: Math.sign(MOUNT_DIR[pos].y) };
  const at = { x: d.x * (spec.length / 2 - BB_TUBE_INSET), y: d.y * (spec.width / 2 - BB_TUBE_INSET) };
  if (d.x && d.y) return { ...at, sx: 0, sy: -d.y };
  const l = bbLauncherOf(spec as RobotSpec, 0);
  // (toward the rear on a side rail, the left on a front or rear one)
  let [sx, sy] = d.x ? [0, 1] : [-1, 0];
  if (l.kind === 'dumper') {
    const Q = dumperPlan(spec, bbShooterEdgeOf({ shooterMount: l.mount }));
    const room = BB_TUBE_FLANGE + 0.1;
    const n = EDGE_DIR[bbShooterEdgeOf({ shooterMount: l.mount })];
    if (d.y && n.x) {
      at.x = n.x > 0 ? Math.min(0, Q.x0 - room) : Math.max(0, Q.x1 + room);
      [sx, sy] = [0, -d.y];
    } else if (d.x && n.y) {
      at.y = n.y > 0 ? Math.min(0, Q.y0 - room) : Math.max(0, Q.y1 + room);
      [sx, sy] = [-d.x, 0];
    }
  }
  return { ...at, sx, sy };
}
/** what of the Box Tube stands over the deck: the mast, and its folded arm */
function tubePlan(spec: Sized, mount: BbMountPos): BbPlan {
  const b = bbTubeBase(spec, mount);
  const CLAW_OUT = BB_BOX_TUBE_CLAW_OUT;
  return { x0: b.x - (b.sx < 0 ? CLAW_OUT : TUBE_HALF), x1: b.x + (b.sx > 0 ? CLAW_OUT : TUBE_HALF), y0: b.y - (b.sy < 0 ? CLAW_OUT : TUBE_HALF), y1: b.y + (b.sy > 0 ? CLAW_OUT : TUBE_HALF) };
}

// ── THE TURRETS AND THE FIXED SHOOTER ────────────────────────────────────────────────────────
/** a turret bearing's radius: the sim's, and both renderers' */
export function turretRadius(spec: Sized): number {
  return spec.imported ? importRingRadius(spec.imported) : bbDeck(spec).ring;
}
/** WHAT A HEAD REACHES FROM ITS AXIS (in), POLLEN's and NECTAR's: ahead of it, behind it and either side, over every
 *  shot style, tier and hood angle. Measured off the drawn heads; the FIT lane measures them again */
export const BB_HEAD_REACH = [{ nose: 3.96, tail: 3.64, side: 2.97 }, { nose: 4.36, tail: 4.16, side: 3.37 }] as const;
/** air between a turning head and the Box Tube (in) */
const TUBE_AIR = 0.1;
/** (one head for both elements is the NECTAR one, `bbHeadSize`) */
const sizeOf = (spec: Sized, which: 0 | 1): 0 | 1 => bbHeadSize(spec as RobotSpec, which);
const sweepOf = (spec: Sized, which: 0 | 1): number => (sizeOf(spec, which) ? BB3_NECTAR_TURRET_R : BB3_TURRET_R);
const clampTo = (v: number, lo: number, hi: number): number => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
const off = (p: Pt, Q: BbPlan): [number, number] => [p.x < Q.x0 ? p.x - Q.x0 : p.x > Q.x1 ? p.x - Q.x1 : 0, p.y < Q.y0 ? p.y - Q.y0 : p.y > Q.y1 ? p.y - Q.y1 : 0];

/** where on the deck a bearing's middle may be: its own room, less what its head needs to turn (or, for a
 *  double turret, to face forward) inside the outline, as far as there is room for both */
function ringRoom(spec: Sized, D: BbDeck, which: 0 | 1, twin: boolean): BbPlan {
  const r = D.ring + BB_DECK_MARGIN;
  const [hl, hw, H] = [spec.length / 2, spec.width / 2, BB_HEAD_REACH[sizeOf(spec, which)]];
  const S = sweepOf(spec, which);
  const [fore, aft, side] = twin ? [H.nose, H.tail, H.side] : [S, S, S];
  const axis = (d0: number, d1: number, a: number, b: number): [number, number] => {
    const [lo, hi] = [d0 + r, d1 - r];
    const mid = clampTo(0, lo, hi);
    return [Math.min(Math.max(lo, a), Math.max(mid, lo)), Math.max(Math.min(hi, b), Math.min(mid, hi))];
  };
  const [x0, x1] = axis(D.x0, D.x1, aft - hl, hl - fore);
  const [y0, y1] = axis(D.y0, D.y1, side - hw, hw - side);
  if (!twin) return { x0, x1, y0, y1 };
  // (a double's panel runs out over an intake exactly as far as its bearing goes, and its head stands over the intake)
  return { x0: D.lip.back ? D.x0 + r : x0, x1: D.lip.front ? D.x1 - r : x1, y0: D.lip.right ? D.y0 + r : y0, y1: D.lip.left ? D.y1 - r : y1 };
}

/** where a turret's bearing goes for its cell: the near end of its room each way, the middle of it for a
 *  middle cell, then clear of the deck's cut corners and of the Box Tube */
function ringAt(spec: Sized, l: BbLauncherSpec, pos: BbMountPos): Pt {
  const twin = l.kind === 'twinturret';
  const which = twin && pos === l.mount2 && pos !== l.mount ? 1 : 0;
  const D = bbDeck(spec);
  const R = ringRoom(spec, D, which, twin);
  const d = MOUNT_DIR[pos];
  const [dx, dy] = pos === 'center' ? [0, 0] : [Math.sign(d.x), Math.sign(d.y)];
  const p = { x: dx ? (dx > 0 ? R.x1 : R.x0) : (R.x0 + R.x1) / 2, y: dy ? (dy > 0 ? R.y1 : R.y0) : (R.y0 + R.y1) / 2 };
  const r = D.ring + BB_DECK_MARGIN;
  const over = -bbOnDeck(D, p, r);
  if (over > 1e-9) {
    // (off a cut corner: along both edges, but two heads side by side stay as far apart as they are)
    const back = over * Math.SQRT2;
    const share = twin || !p.y ? 1 : 0.5;
    p.x -= Math.sign(p.x || 1) * back * share;
    p.y -= Math.sign(p.y) * back * (1 - share);
  }
  const lift = bbLiftOf(spec as RobotSpec);
  if (!lift) return p;
  const Q = tubePlan(spec, lift.mount);
  const S = sweepOf(spec, which) + TUBE_AIR;
  const [ox, oy] = off(p, Q);
  if (hyp(ox, oy) >= S) return p;
  // the shortest way out of its reach that stays on the deck
  let best = p;
  let far = Infinity;
  const [cx, cy] = [Math.sign(p.x - (Q.x0 + Q.x1) / 2) || 1, Math.sign(p.y - (Q.y0 + Q.y1) / 2) || 1];
  const ways: Pt[] = [
    { x: (cx > 0 ? Q.x1 : Q.x0) + cx * Math.sqrt(Math.max(0, S * S - oy * oy)), y: p.y },
    { x: p.x, y: (cy > 0 ? Q.y1 : Q.y0) + cy * Math.sqrt(Math.max(0, S * S - ox * ox)) },
  ];
  // ...or both ways at once, as far as the room goes one way and the rest the other
  for (const x of [R.x0, R.x1]) {
    const o = off({ x, y: p.y }, Q)[0];
    ways.push({ x, y: (cy > 0 ? Q.y1 : Q.y0) + cy * Math.sqrt(Math.max(0, S * S - o * o)) });
  }
  for (const y of [R.y0, R.y1]) {
    const o = off({ x: p.x, y }, Q)[1];
    ways.push({ x: (cx > 0 ? Q.x1 : Q.x0) + cx * Math.sqrt(Math.max(0, S * S - o * o)), y });
  }
  for (const w of ways) {
    const m = hyp(w.x - p.x, w.y - p.y);
    if (m < far && w.x > R.x0 - 1e-9 && w.x < R.x1 + 1e-9 && w.y > R.y0 - 1e-9 && w.y < R.y1 + 1e-9 && bbOnDeck(D, w, r) > -1e-9) [best, far] = [w, m];
  }
  return best;
}

/** what a fixed shooter's plinth and its head reach, out along its facing and behind (in): the same head */
const fixedSpan = (spec: Sized): { foot0: number; foot1: number; nose: number; tail: number; side: number } => ({ foot0: -3.5, foot1: 3.72, ...BB_HEAD_REACH[sizeOf(spec, 0)] });
/** half a plinth's width, with the feet it is bolted down by (in) */
const PLINTH_HALF = 2.3;
/** the plinth itself, along the facing, no longer than the deck under it */
export function bbFixedPlinth(spec: Sized, edge: BbEdge): { u0: number; u1: number } {
  const D = bbDeck(spec);
  const n = EDGE_DIR[edge];
  const p = fixedAt(spec, edge);
  const at = p.x * n.x + p.y * n.y;
  const near = { front: D.x1, back: -D.x0, left: D.y1, right: -D.y0 }[edge];
  const far = { front: -D.x0, back: D.x1, left: -D.y0, right: D.y1 }[edge];
  const { foot0, foot1 } = fixedSpan(spec);
  return { u0: Math.max(foot0, 0.05 - far - at), u1: Math.min(foot1, near - 0.05 - at) };
}
function fixedAt(spec: Sized, edge: BbEdge): Pt {
  const D = bbDeck(spec);
  const n = EDGE_DIR[edge];
  const h = n.x ? spec.length / 2 : spec.width / 2;
  const near = { front: D.x1, back: -D.x0, left: D.y1, right: -D.y0 }[edge];
  const { foot1, nose, tail } = fixedSpan(spec);
  // out to where its plinth ends on the deck and its nose inside the outline, and no further back than its tail is
  const u = Math.max(Math.min(near - 0.1 - foot1, h - nose), tail - h);
  return { x: n.x ? n.x * u : clampTo(0, D.x0 + D.cut[1] + 2.4, D.x1 - D.cut[0] - 2.4), y: n.y * u };
}
/** the whole head of a fixed shooter, from above */
function fixedPlan(spec: Sized, edge: BbEdge): BbPlan {
  const p = fixedAt(spec, edge);
  const n = EDGE_DIR[edge];
  const { nose, tail, side: s } = fixedSpan(spec);
  const [a, b] = [Math.min(nose * (n.x + n.y), -tail * (n.x + n.y)), Math.max(nose * (n.x + n.y), -tail * (n.x + n.y))];
  return n.x ? { x0: p.x + a, x1: p.x + b, y0: p.y - s, y1: p.y + s } : { x0: p.x - s, x1: p.x + s, y0: p.y + a, y1: p.y + b };
}

/**
 * A LAUNCHER HEAD'S OWN AXIS in the robot frame: the ONE point the sim launches from and both renderers draw
 * at, so a head can never be drawn where POLLEN does not leave from. `pos` is its cell. A DOUBLE turret has
 * two (`BbLauncherSpec.mount` and `.mount2`), so the caller names which; omitted, it is the flat `shooterMount`.
 */
export function turretLocal(spec: Sized, pos: BbMountPos = bbShooterMountOf(spec)): Pt {
  if (spec.imported) return importTurretLocal(spec.imported, spec.bbMech, pos);
  const l = bbLauncherOf(spec as RobotSpec, 0);
  if (l.kind === 'fixed') return fixedAt(spec, bbShooterEdgeOf({ shooterMount: pos }));
  // (asked several times a tick for every robot: all it reads is in the key, so an edited spec is a new answer)
  const intake = bbIntakeMountOf(spec as RobotSpec);
  const tube = bbLiftOf(spec as RobotSpec)?.mount;
  const kept = PLACED.get(spec) ?? [];
  const twin = l.kind === 'twinturret' ? l.mount2 : undefined;
  const kind = l.kind + sizeOf(spec, 0);
  let k = kept.find((q) => q.pos === pos && q.length === spec.length && q.width === spec.width && q.intake === intake && q.tube === tube && q.kind === kind && q.mount2 === twin);
  if (!k) {
    k = { pos, length: spec.length, width: spec.width, intake, tube, kind, mount2: twin, at: ringAt(spec, l, pos) };
    PLACED.set(spec, [k, ...kept.slice(0, 1)]);
  }
  return { ...k.at };
}
/** `turretLocal`'s last two answers for a spec (a double turret has two heads) */
const PLACED = new WeakMap<object, { pos: BbMountPos; length: number; width: number; intake: string; tube?: BbMountPos; kind: string; mount2?: BbMountPos; at: Pt }[]>();

// ── WHAT FITS ────────────────────────────────────────────────────────────────────────────────
/** the least a cell off the middle has to be off it to be a different place (in) */
const CELL_MIN = 0.75;
/** why a build does not fit: its turret would hang over an edge, its two turrets would, the Box Tube is at an
 *  intake, or it has no deck to stand on, or the launcher is in its way, or the robot would be over the size rules
 *  (`bbPickCell` alone says that one) */
export type BbNoFit = 'edge' | 'twin' | 'mouth' | 'deck' | 'launcher' | 'size';

/** is this cell at an edge an intake is on? */
const atMouth = (spec: Sized, p: BbMountPos): boolean => mouthsOf(spec).some((e) => EDGE_DIR[e].x * MOUNT_DIR[p].x + EDGE_DIR[e].y * MOUNT_DIR[p].y > 0.1);
/** WHY THIS LOADOUT DOES NOT FIT ON A CHASSIS OF THIS SIZE, or null where it does. An import's always does. */
export function bbNoFit(spec: Sized): BbNoFit | null {
  if (spec.imported) return null;
  const l = bbLauncherOf(spec as RobotSpec, 0);
  const lift = bbLiftOf(spec as RobotSpec);
  const D = bbDeck(spec);
  const r = D.ring + BB_DECK_MARGIN;
  if (lift && atMouth(spec, lift.mount)) return 'mouth';
  const heads: Pt[] = [];
  if (bbIsTurreted(l)) {
    const bare = { ...spec, bbMech: { ...spec.bbMech, launcher: l, lift: null } } as Sized;
    if (l.kind === 'twinturret') {
      const m2 = l.mount2 ?? l.mount;
      if (bbCellsAdjacent(l.mount, m2)) return 'twin';
      heads.push(turretLocal(spec, l.mount), turretLocal(spec, m2));
      const [a, b] = heads;
      // (each may face any way, whatever the other does)
      if (hyp(a.x - b.x, a.y - b.y) < sweepOf(spec, 0) + sweepOf(spec, 1) - 1e-6) return 'twin';
      if (heads.some((h) => bbOnDeck(D, h, r) < -1e-6)) return 'twin';
    } else {
      const R = ringRoom(bare, D, 0, false);
      const d = MOUNT_DIR[l.mount];
      if (l.mount !== 'center' && ((d.x && (R.x1 - R.x0) / 2 < CELL_MIN) || (d.y && (R.y1 - R.y0) / 2 < CELL_MIN))) return 'edge';
      heads.push(turretLocal(spec, l.mount));
      if (bbOnDeck(D, heads[0], r) < -1e-6) return 'edge';
    }
  }
  if (l.kind === 'fixed') {
    const e = bbShooterEdgeOf({ shooterMount: l.mount });
    const [p, n, { u0, u1 }] = [fixedAt(spec, e), EDGE_DIR[e], bbFixedPlinth(spec, e)];
    const [a, c] = n.x + n.y > 0 ? [u0, u1] : [-u1, -u0];
    if (rectOnDeck(D, n.x ? { x0: p.x + a, x1: p.x + c, y0: p.y - PLINTH_HALF, y1: p.y + PLINTH_HALF } : { x0: p.x - PLINTH_HALF, x1: p.x + PLINTH_HALF, y0: p.y + a, y1: p.y + c }) < 0) return 'edge';
  }
  if (!lift) return null;
  const b = bbTubeBase(spec, lift.mount);
  if (rectOnDeck(D, { x0: b.x - BB_TUBE_FLANGE, x1: b.x + BB_TUBE_FLANGE, y0: b.y - BB_TUBE_FLANGE, y1: b.y + BB_TUBE_FLANGE }) < -1e-6) return 'deck';
  const Q = tubePlan(spec, lift.mount);
  if (Math.max(-Q.x0, Q.x1) > spec.length / 2 || Math.max(-Q.y0, Q.y1) > spec.width / 2) return 'deck';
  const meets = (P: BbPlan): boolean => P.x0 < Q.x1 + TUBE_AIR && P.x1 > Q.x0 - TUBE_AIR && P.y0 < Q.y1 + TUBE_AIR && P.y1 > Q.y0 - TUBE_AIR;
  const edge = bbShooterEdgeOf({ shooterMount: l.mount });
  if (l.kind === 'dumper' ? meets(dumperPlan(spec, edge)) : l.kind === 'fixed' ? meets(fixedPlan(spec, edge)) : heads.some((h, i) => hyp(...off(h, Q)) < sweepOf(spec, i as 0 | 1) + TUBE_AIR - 1e-6)) return 'launcher';
  return null;
}

type Cells = { mount: BbMountPos; mount2?: BbMountPos; lift: BbMountPos | null };
const place = (spec: Sized, c: Cells): Sized => {
  const l = bbLauncherOf(spec as RobotSpec, 0);
  const lift = bbLiftOf(spec as RobotSpec);
  const launcher: BbLauncherSpec = { ...l, mount: c.mount };
  if (c.mount2) launcher.mount2 = c.mount2;
  return { ...spec, bbMech: { ...spec.bbMech, launcher, lift: lift && c.lift ? { ...lift, mount: c.lift } : null } };
};
/** every way to place this build's launcher and Box Tube, the nearest to the way they are placed now first. The
 *  Box Tube gives way before the launcher does */
function placings(spec: Sized): Cells[] {
  const l = bbLauncherOf(spec as RobotSpec, 0);
  const lift = bbLiftOf(spec as RobotSpec);
  const turreted = bbIsTurreted(l);
  const cell = (p: BbMountPos): [number, number] => {
    const i = BB_MOUNT_POSITIONS.indexOf(p);
    return [Math.floor(i / 3), i % 3];
  };
  const far = (a: BbMountPos, b: BbMountPos): number => {
    const [[p, q], [s, t]] = [cell(a), cell(b)];
    return (p - s) * (p - s) + (q - t) * (q - t);
  };
  const tubes = lift ? BB_LIFT_POSITIONS.filter((p) => !atMouth(spec, p)) : [null];
  const out: { c: Cells; cost: number }[] = [];
  for (const mount of turreted ? BB_MOUNT_POSITIONS : (['front', 'left', 'right', 'back'] as const)) {
    const pairs = l.kind === 'twinturret' ? BB_MOUNT_POSITIONS.filter((m) => !bbCellsAdjacent(mount, m)) : [undefined];
    for (const mount2 of pairs) {
      const blocks = bbLauncherBlocker(mount2 ? { ...l, mount, mount2 } : { ...l, mount });
      const cost = 16 * (far(mount, l.mount) + (mount2 && l.mount2 ? far(mount2, l.mount2) : 0));
      for (const at of tubes)
        if (!at || !blocks.some((b) => mountsClash({ pos: at, spansEdge: false }, b))) out.push({ c: { mount, mount2, lift: at }, cost: cost + (at ? far(at, lift!.mount) : 0) });
    }
  }
  return out.map((o, i) => ({ ...o, i })).sort((a, b) => a.cost - b.cost || a.i - b.i).map((o) => o.c);
}

/** the first of these placings that fits this size, or with `shrink` this size cut to what R105 leaves it */
function nearest(spec: Sized, list: readonly Cells[], shrink = false): Sized | null {
  for (const c of list) {
    spendFit();
    let s = place(spec, c);
    let lim = bbPrismLimits(s as RobotSpec);
    if (shrink) {
      s = { ...s, length: Math.min(s.length, lim.maxLength) };
      lim = bbPrismLimits(s as RobotSpec);
      s = { ...s, width: Math.min(s.width, lim.maxWidth) };
      // (and to a legal start: how far an intake folds in goes with the size, so it is asked again at each)
      const step = bbSizeGrid(spec);
      while (s.length >= lim.minLength && s.width >= lim.minWidth) {
        const over = bbSizeOver(s as RobotSpec);
        if (!over.length && !over.width) break;
        const cut = (v: number, by: number): number => (by ? Math.floor((v - by) / step + 1e-6) * step : v);
        s = { ...s, length: cut(s.length, over.length), width: cut(s.width, over.width) };
      }
      lim = bbPrismLimits(s as RobotSpec);
    }
    if (s.length > lim.maxLength + 1e-9 || s.width > lim.maxWidth + 1e-9 || s.length < lim.minLength || s.width < lim.minWidth) continue;
    if (!bbNoFit(s) && bbSizeLegal(s as RobotSpec)) return s;
  }
  return null;
}
const keyOf = (spec: RobotSpec, length: number, width: number): string =>
  JSON.stringify([length, width, spec.intake, bbIntakeMountOf(spec), spec.bbMech, spec.scoreMode, spec.shooterMount, spec.shooterRear, !!spec.sandbox, spec.heightIn, spec.drivetrain, !!spec.bbLowDeck]);
/** the launcher where it is, a double's two heads either way round (as they are first: `placings`) */
const sameSpots = (c: Cells, l: BbLauncherSpec): boolean => (c.mount === l.mount && c.mount2 === l.mount2) || (!!c.mount2 && c.mount === l.mount2 && c.mount2 === l.mount);
const FITS = new Map<string, Pick<RobotSpec, 'length' | 'width' | 'bbMech'> | null>();
const LEAST = 8;
const MOST = 18;
/**
 * THE NEAREST BUILD THAT FITS: this size, or less where R105 cuts it, with its launcher and Box Tube moved the least, or where no cell of
 * this size holds them, the smallest chassis over it that does. Null where none does with this intake. It
 * takes a build with its cells named (`coerceBbMech`), and what it returns it returns unchanged.
 */
export function bbFitBuild(spec: RobotSpec): RobotSpec | null {
  if (spec.imported || fitSkipped()) return spec;
  const [length, width] = [spec.length, spec.width].map((v) => (v >= LEAST && v <= MOST ? v : v > MOST ? MOST : LEAST));
  const at = { ...spec, length, width };
  const key = keyOf(spec, length, width);
  let hit = FITS.get(key);
  if (hit === undefined) {
    const list = placings(at);
    // (a launcher kept where it is, on a chassis cut a little for the Box Tube's reach or R102, before one moved. A
    // double's heads may trade places first: with NECTAR's over the intake and POLLEN's opposite, front and back start in 18 in)
    const kept = list.filter((c) => sameSpots(c, bbLauncherOf(at, 0)));
    const s = nearest(at, kept) ?? nearest(at, kept, true) ?? nearest(at, list) ?? nearest(at, list, true) ?? grown(at, list);
    hit = s && { length: s.length, width: s.width, bbMech: s.bbMech };
    if (FITS.size > 2048) FITS.clear();
    FITS.set(key, hit);
  }
  if (hit) return { ...spec, ...hit };
  // (a size too big for its intake and too small nowhere: whether it fits at all is asked from the bottom up)
  return length > LEAST || width > LEAST ? bbFitBuild({ ...spec, length: LEAST, width: LEAST }) : null;
}
/** ...on the smallest bigger chassis that holds it */
function grown(spec: Sized, all: readonly Cells[]): Sized | null {
  const step = bbSizeGrid(spec);
  // (a bigger chassis holds whatever a smaller one does, so a placing that its own biggest does not hold is out)
  const list = all.filter((c) => nearest({ ...spec, length: MOST, width: MOST }, [c], true) || nearest({ ...spec, length: Math.max(15, spec.length), width: MOST }, [c], true));
  if (!list.length) return null;
  const [nl, nw] = [spec.length, spec.width].map((v) => Math.max(0, Math.round((MOST - v) / step)));
  for (let d = 1; d <= nl + nw; d++)
    for (let k = 0; k <= d; k++) {
      // one way alone before both, the length first
      const a = k % 2 ? (k - 1) / 2 : d - k / 2;
      if (a > nl || d - a > nw) continue;
      const s = nearest({ ...spec, length: spec.length + a * step, width: spec.width + (d - a) * step }, list);
      if (s) return s;
    }
  return null;
}

const FLOORS = new Map<string, { length: number; width: number }>();
/** the smallest chassis each way, at the other's size, that some placing of this build fits on */
export function bbFitFloor(spec: RobotSpec, floor: { length: number; width: number }): { length: number; width: number } {
  const key = `${keyOf(spec, spec.length, spec.width)}|${floor.length}|${floor.width}`;
  const hit = FLOORS.get(key);
  if (hit) return hit;
  const step = bbSizeGrid(spec);
  const list = placings(spec);
  const out = { ...floor };
  if (nearest(spec, list))
    for (const k of ['length', 'width'] as const) {
      let v = Math.max(spec[k], floor[k]);
      while (v - step >= floor[k] - 1e-9 && nearest({ ...spec, [k]: v - step }, list)) v -= step;
      out[k] = v;
    }
  if (FLOORS.size > 1024) FLOORS.clear();
  FLOORS.set(key, out);
  return out;
}

const CEILS = new Map<string, { length: number; width: number }>();
/** ...and the biggest each way that is legal with its launcher where it is: at this width, cut where it has to be, for
 *  the length, and at this length for the width */
export function bbFitCeil(spec: RobotSpec, most: { length: number; width: number }): { length: number; width: number } {
  const key = `${keyOf(spec, spec.length, spec.width)}|${most.length}|${most.width}`;
  const hit = CEILS.get(key);
  if (hit) return hit;
  const step = bbSizeGrid(spec);
  const l = bbLauncherOf(spec, 0);
  const list = placings(spec).filter((c) => c.mount === l.mount && c.mount2 === l.mount2);
  const out = { ...most };
  for (const k of ['length', 'width'] as const) {
    let v = most[k];
    const holds = (): boolean => {
      const s = nearest({ ...spec, [k]: v }, list, true);
      return !!s && s[k] === v && (k === 'length' || s.length === spec.length);
    };
    while (v > spec[k] + 1e-9 && !holds()) v -= step;
    out[k] = v;
  }
  if (CEILS.size > 1024) CEILS.clear();
  CEILS.set(key, out);
  return out;
}

/** which of a build's mechanisms a cell is picked for */
export type BbPart = 'launcher' | 'launcher2' | 'lift';
/**
 * THIS BUILD WITH ONE MECHANISM MOVED TO `cell`, at this size, the others moved as little as they have to be
 * (never the launcher for the Box Tube), or why it cannot be there. The builder offers a cell by it.
 */
export function bbPickCell(spec: RobotSpec, part: BbPart, cell: BbMountPos): { mech: RobotSpec['bbMech'] } | { why: BbNoFit | 'tube' } {
  const l = bbLauncherOf(spec, 0);
  const lift = bbLiftOf(spec);
  const mine = placings(spec).filter((c) => (part === 'lift' ? c.lift === cell && c.mount === l.mount && c.mount2 === l.mount2 : c[part === 'launcher' ? 'mount' : 'mount2'] === cell));
  const s = nearest(spec, mine);
  if (s) return { mech: s.bbMech };
  if (mine.some((c) => !bbNoFit(place(spec, c)))) return { why: 'size' };
  if (part === 'lift') return { why: (mine.length && bbNoFit(place(spec, mine[0]))) || 'launcher' };
  const bare = { ...spec, bbMech: { ...spec.bbMech, launcher: l, lift: null } } as RobotSpec;
  if (lift && nearest(bare, mine)) return { why: 'tube' };
  return { why: l.kind === 'twinturret' ? 'twin' : 'edge' };
}
