import type { RobotSpec } from '../../types';
import { BB_DECK_Z, BB_POLLEN_R } from './config';
import { bbIntakeFeedOf, bbIntakeKindOf, bbNectarRejectOf } from './mechs';
import { bbIntakeMountOf, type BbEdge } from './mounts';
import { bbChassisKeepOuts } from './keepOuts';

/**
 * WHAT IS ON THE INTAKE'S ROLLER, for the 3D scene, the 2D sprite and the builder's plan, and where it
 * touches an element, for the sim (`bbIntakeAct`): the drawn wheels are the wheels that grip.
 *
 *  · A POLLEN-only intake: 57 mm vector wheels at both ends, which walk an element in from the end of
 *    the mouth, and a few 57 mm (2.25 in) compliant wheels between them.
 *  · A POLLEN + NECTAR intake: no vector wheels (they grip one size only). Big gecko wheels on a stage
 *    that floats up over the bigger element: 96 mm, or 72 mm where 96 would foul the robot behind it
 *    (a flank, a wheel pod whose front corner is not cut down, `podsCutDown`) or stand outside the starting
 *    cube folded (two intakes), and a size less again
 *    behind side rollers, whose motors stand in front of them.
 */
export interface BbIntakeWheel {
  /** its middle across the mouth, and its width */
  y: number;
  w: number;
  /** a vector wheel's end of the mouth (±1), 0 for a gecko wheel */
  vec: 1 | -1 | 0;
}
export interface BbIntakeAxle {
  mixed: boolean;
  /** the wheels' radius */
  r: number;
  /** the axle, behind the tip line and over the tiles */
  back: number;
  z: number;
  /** half the run of wheels between the arms */
  span: number;
}
export interface BbIntakeRoller extends BbIntakeAxle {
  wheels: BbIntakeWheel[];
  /** the middle of the belt between the wheels on the −y side, which turns the second stage */
  belt: number;
  /** are the wheel pods' corners under it cut down (a front or back mouth) */
  podsCut: boolean;
}

const MM = 1 / 25.4;
/** from the mouth's edge in to the first wheel: the ramp's swing arm, the body's plate, the pivot
 *  plate, the arm and the drive belt stand in it (`scene/renderIntakeLay.ts`) */
export const BB_WHEEL_INSET = 1.16;
/** the stage's side arms: their outer face in from the mouth's edge, and their thickness */
export const BB_ARM_IN = 0.66;
export const BB_ARM_T = 0.16;
/** a mouth reaching further than this has a shaft of flexible tubes behind the roller of a POLLEN-only
 *  intake, this far out from the frame's face */
export const BB_TUBES_REACH = 4.25;
/** ...its axis out from the frame's face, and the tubes' reach. A flank's frame side, with
 *  the sign on it, stands behind the shaft up to the deck, so there it is further out with shorter tubes */
export function bbTubes(spec: RobotSpec, edge: BbEdge): { x: number; r: number } {
  const side = bbIntakeKindOf(spec) === 'siderollers' ? 0.03 : 0;
  return edge === 'front' || edge === 'back' ? { x: 0.95 - side, r: 1.25 - side } : { x: 1.19 - side, r: 0.99 - side };
}
/** the least gap between two wheels on one shaft */
const GAP = 0.2;

/** are the wheel pods' corners cut down at this end, so a 96 mm wheel clears them? Not on swerve or
 *  X-drive, nor where a Box Tube stands on one (`bbRakes`, `renderRobots.ts`) */
function podsCutDown(spec: RobotSpec, edge: 'front' | 'back'): boolean {
  if (spec.imported || spec.drivetrain === 'swerve' || spec.drivetrain === 'xdrive') return false;
  const s = edge === 'front' ? 1 : -1;
  return !bbChassisKeepOuts(spec).some((k) => k.z0 < BB_DECK_Z + 0.05 && s * k.cx + (k.r ?? k.hx!) > spec.length / 2 - 2.4 && Math.abs(k.cy) + (k.r ?? k.hy!) > spec.width / 2 - 2.9);
}

/** the wheels' size and where their axle stands, for the sim and for `bbIntakeRoller` */
export function bbIntakeAxle(spec: RobotSpec, half: number, edge: BbEdge): BbIntakeAxle {
  const span = half - BB_WHEEL_INSET;
  // a side roller's plate hangs across the front of the arm, 3.5 in up: the wheels stand clear behind it
  const side = bbIntakeKindOf(spec) === 'siderollers';
  if (bbIntakeFeedOf(spec) !== 'mixed') {
    const r = 28.5 * MM;
    return { mixed: false, r, back: side ? 1.66 : r + 0.35, z: 2.7 + r, span };
  }
  const podsCut = (edge === 'front' || edge === 'back') && podsCutDown(spec, edge);
  const big = podsCut && bbIntakeMountOf(spec) !== 'frontback';
  const r = (side ? (podsCut ? 36 : 28.5) : big ? 48 : 36) * MM;
  const z = 2.74 + r;
  return { mixed: true, r, back: side ? 0.54 + Math.sqrt(r * r - (z - 3.6) ** 2) : r, z, span };
}

export function bbIntakeRoller(spec: RobotSpec, half: number, edge: BbEdge): BbIntakeRoller {
  const axle = bbIntakeAxle(spec, half, edge);
  const { span } = axle;
  const podsCut = (edge === 'front' || edge === 'back') && podsCutDown(spec, edge);
  if (!axle.mixed) {
    const w = 27 * MM;
    const n = half < 8.4 ? 2 : 3;
    const wheels: BbIntakeWheel[] = [];
    for (let i = 0; i < n; i++) for (const s of [1, -1] as const) wheels.push({ y: s * (span - w / 2 - i * (w + GAP)), w, vec: s });
    const inner = span - n * (w + GAP);
    const belt = -(inner - 0.2);
    // two to four, no two further apart than a POLLEN is wide
    const room = inner - 0.75;
    const g = Math.max(2, Math.min(4, Math.ceil((2 * room) / 2.7)));
    for (let i = 0; i < g; i++) wheels.push({ y: -room + (2 * room * (i + 0.5)) / g, w: 16 * MM, vec: 0 });
    return { ...axle, wheels, belt, podsCut };
  }
  const w = 24 * MM;
  // a NECTAR bar's servo stands over the shaft at the −y end, so the last wheel there is further in
  const lo = -(span - w / 2 - (bbNectarRejectOf(spec) === 'bar' ? 1.72 : 0));
  const hi = span - w / 2;
  // inboard of the servo that swings the stage, which stands 2.4 in from the edge
  const belt = lo + w / 2 + 0.47;
  // four or five, with the shaft in sight between them and no gap an element fits through
  const n = Math.max(3, Math.ceil((hi - lo) / (2 * BB_POLLEN_R + w - 0.05)));
  const wheels = Array.from({ length: n + 1 }, (_, i): BbIntakeWheel => ({ y: lo + ((hi - lo) * i) / n, w, vec: 0 }));
  return { ...axle, wheels, belt, podsCut };
}

/** a rectangle of the intake seen from above, in the mouth's frame (`bbMouthFrame`): x out of the robot,
 *  y along the edge */
export interface BbPlanRect {
  what: 'arm' | 'shaft' | 'gecko' | 'vector' | 'tube' | 'bar' | 'guard';
  x: number;
  y: number;
  w: number;
  h: number;
}
/** THE INTAKE FROM ABOVE, back to front, for the 2D sprite and the builder's plan */
export function bbIntakePlan(spec: RobotSpec, edge: BbEdge, rail: number, tip: number, half: number): BbPlanRect[] {
  const R = bbIntakeRoller(spec, half, edge);
  const x = tip - R.back;
  const inner = half - BB_ARM_IN;
  const out: BbPlanRect[] = [];
  const shaft = (at: number): void => void out.push({ what: 'shaft', x: at - 0.16, y: -inner, w: 0.32, h: 2 * inner });
  if (!R.mixed && tip - rail > BB_TUBES_REACH && !spec.imported) {
    const T = bbTubes(spec, edge);
    shaft(rail + T.x);
    for (let y = -R.span + 0.6; y < R.span; y += 1.2) out.push({ what: 'tube', x: rail + T.x - T.r, y: y - 0.1, w: 2 * T.r, h: 0.2 });
  }
  shaft(x);
  for (const w of R.wheels) out.push({ what: w.vec ? 'vector' : 'gecko', x: x - R.r, y: w.y - w.w / 2, w: 2 * R.r, h: w.w });
  if (R.mixed) out.push({ what: 'guard', x: x - 0.2, y: BB_ARM_T - inner, w: 0.2 + R.r * 0.95, h: 2 * (inner - BB_ARM_T) });
  for (const q of [1, -1]) out.push({ what: 'arm', x: rail - 0.5, y: q > 0 ? inner - BB_ARM_T : -inner, w: tip - rail + (R.mixed ? 0.3 : 0.4), h: BB_ARM_T });
  if (!R.mixed) out.push({ what: 'bar', x: tip - 0.24, y: -inner, w: 0.24, h: 2 * inner });
  return out;
}
/** the slanted rubber tubes on a vector wheel seen from above, as segments: the outer end of each is the
 *  one further back, which walks an element in to the middle */
export function bbVectorLines(p: BbPlanRect): [number, number, number, number][] {
  const s = p.y + p.h / 2 > 0 ? 1 : -1;
  return [0.2, 0.5, 0.8].map((k) => {
    const x = p.x + p.w * k;
    return [x + p.h / 2 - 0.12, p.y + (s > 0 ? 0.12 : p.h - 0.12), x - p.h / 2 + 0.12, p.y + (s > 0 ? p.h - 0.12 : 0.12)];
  });
}
