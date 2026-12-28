import type { RobotSpec } from '../../types';
import { bbDumperStand, turretLocal, turretRadius } from './deck';
import { bbShooterEdgeOf, type BbMountPos } from './mounts';
import { bbHeadSize, bbIsTurreted, bbLauncherOf, bbLiftOf } from './mechs';
import {
  BB3_NECTAR_TURRET_R,
  BB3_NECTAR_TURRET_TOP_Z,
  BB3_TURRET_R,
  BB3_TURRET_TOP_Z,
  BB_DECK_Z,
  bbBodyLift,
  BB_LAUNCH_Z0,
  BB_TURRET_RING_H,
  bbBoxTubeFrame,
  bbBoxTubeStages,
  bbBoxTubeStowedBoxes,
  bbLiftPlaceLocal,
  bbTowerBoxRobot,
  type BbBoxTubeFrame,
  type BbTowerBox,
} from './config';

/**
 * WHERE THE MECHANISMS STAND ON THE CHASSIS. Geometry only, apart from `parts.ts` (which draws, and
 * re-exports these) because the sim reads it too: the size of a gecko wheel depends on what stands
 * beside it (`intakeWheels.ts`), and the server must not load canvas code.
 */

/**
 * THE BOX TUBE AS SEEN FROM ABOVE — the stowed tower (`config.ts`'s "THE BOX TUBE" block), as the
 * boxes the 3D meshes and the collider are built from, plus its plan bounding rectangle.
 *
 * `outer` is the mast axis, `ux`/`uy` the tower's outward axis (square with the chassis; `toward` is the
 * placement point, which sizes the arm), and `cx`/`cy`/`len`/`w` the rectangle that holds every stowed part, `len` along u —
 * which is what the held-element layout keeps its discs off. `center` is not a tube mount; it
 * reads as the front edge.
 */
export function bbBoxTubeGlyph(
  spec: Pick<RobotSpec, 'length' | 'width'>,
  mount: BbMountPos,
  toward?: { x: number; y: number } | null,
): {
  cx: number;
  cy: number;
  ux: number;
  uy: number;
  len: number;
  w: number;
  outer: { x: number; y: number };
  frame: BbBoxTubeFrame;
  boxes: BbTowerBox[];
} {
  const frame = bbBoxTubeFrame(spec, mount, toward ?? null);
  const stages = bbBoxTubeStages(frame);
  const boxes = bbBoxTubeStowedBoxes(frame, stages);
  const u0 = Math.min(...boxes.map((b) => b.u0));
  const u1 = Math.max(...boxes.map((b) => b.u1));
  const v0 = Math.min(...boxes.map((b) => b.v0));
  const v1 = Math.max(...boxes.map((b) => b.v1));
  const um = (u0 + u1) / 2;
  const vm = (v0 + v1) / 2;
  return {
    cx: frame.outer.x + um * frame.ux + vm * frame.vx,
    cy: frame.outer.y + um * frame.uy + vm * frame.vy,
    ux: frame.ux,
    uy: frame.uy,
    len: u1 - u0,
    w: v1 - v0,
    outer: frame.outer,
    frame,
    boxes,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// WHAT STANDS ON THE CHASSIS — so the chassis dressing gives way to it
// ─────────────────────────────────────────────────────────────────────────────

/**
 * ONE MECHANISM'S FOOTPRINT ON THE CHASSIS, in the robot frame: a disc (`r`) or an axis-aligned
 * box (`hx`, `hy`) about (`cx`, `cy`), standing over the height band [`z0`, `z1`].
 */
export interface BbKeepOut {
  what: 'turretRing' | 'turretHead' | 'dumper' | 'tube' | 'intakeArm';
  cx: number;
  cy: number;
  r?: number;
  hx?: number;
  hy?: number;
  z0: number;
  z1: number;
}

/** the dumper's two shaft posts (`renderRobots.ts`'s `buildDumper`): their side, and how far
 * under `BB_LAUNCH_Z0` the shaft they carry sits (in) */
const DUMPER_POST = 0.6;
const DUMPER_SHAFT_DROP = 2.3;

/** a DUMPER's mounted edge as a unit vector in the robot frame (no trig: the four are exact) */
const EDGE_DIR: Record<'front' | 'back' | 'left' | 'right', { x: number; y: number }> = {
  front: { x: 1, y: 0 },
  back: { x: -1, y: 0 },
  left: { x: 0, y: 1 },
  right: { x: 0, y: -1 },
};

/** a head's sweep and top, by the size of head (`bbHeadSize`) */
// (a function: `config.ts` loads this file part-way through its own load)
const heads = (size: 0 | 1): readonly [number, number] => (size ? [BB3_NECTAR_TURRET_R, BB3_NECTAR_TURRET_TOP_Z] : [BB3_TURRET_R, BB3_TURRET_TOP_Z]);

/**
 * ⚠️ **EVERY MECHANISM'S FOOTPRINT, SO NOTHING DECORATIVE IS DRAWN THROUGH ONE** (owner,
 * 2026-09-28: "The robot itself has a lot of overlapping parts"). The sprite's end bars
 * and the arrows are chassis DRESSING: no mechanism bolts through one. Measured over 2,381 builds (every launcher on every mount × every
 * intake × every Box Tube cell), a turret on any front- or back-row cell ran its ring and head
 * through the end bar on 1,080 of them and a
 * centre turret sat on the deck arrow on 1,190. The dressing reads this list and yields.
 *
 * The numbers are the mechanisms' OWN: a turret is its fixed ring (`turretRadius`, drawn to
 * `BB_TURRET_RING_H`) and, above it, the disc its head sweeps as it aims (`BB3_TURRET_R` /
 * `BB3_NECTAR_TURRET_R`, measured off the built heads); a dumper is the box `bbMechEnvelopes` gives
 * it; a Box Tube is its stowed tower boxes. Empty for a spec that says nothing about mechanisms.
 */
export function bbChassisKeepOuts(spec: Pick<RobotSpec, 'length' | 'width'> & Partial<RobotSpec>): BbKeepOut[] {
  if (!spec.bbMech && spec.scoreMode === undefined) return [];
  const full = spec as RobotSpec;
  const out: BbKeepOut[] = [];
  const launcher = bbLauncherOf(full, 0);
  // a launcher stands on the upper body
  const up = bbBodyLift(full);
  if (bbIsTurreted(launcher)) {
    const stand: [BbMountPos, number, number][] = [[launcher.mount, ...heads(bbHeadSize(full, 0))]];
    if (launcher.kind === 'twinturret' && launcher.mount2) stand.push([launcher.mount2, ...heads(bbHeadSize(full, 1))]);
    const ring = turretRadius(spec);
    for (const [mount, sweep, top] of stand) {
      const c = turretLocal(spec, mount);
      out.push({ what: 'turretRing', cx: c.x, cy: c.y, r: ring, z0: BB_DECK_Z + up, z1: BB_DECK_Z + up + BB_TURRET_RING_H });
      out.push({ what: 'turretHead', cx: c.x, cy: c.y, r: sweep, z0: BB_DECK_Z + up + BB_TURRET_RING_H, z1: top + up });
    }
  } else if (launcher.kind === 'fixed') {
    // a FIXED shooter: the turret's head on a riser where the ring would be, facing one way — its
    // keep-out is the disc a turret head at that cell would sweep, a safe over-approximation
    const c = turretLocal(spec, launcher.mount);
    const [sweep, top] = heads(bbHeadSize(full, 0));
    out.push({ what: 'turretRing', cx: c.x, cy: c.y, r: turretRadius(spec), z0: BB_DECK_Z + up, z1: BB_DECK_Z + up + BB_TURRET_RING_H });
    out.push({ what: 'turretHead', cx: c.x, cy: c.y, r: sweep, z0: BB_DECK_Z + up + BB_TURRET_RING_H, z1: top + up });
  } else if (launcher.kind === 'dumper') {
    // Only the dumper's two POSTS reach the deck (`buildDumper`: 0.6-in square, at the pivot, just
    // inside each end of the shaft). The bucket hangs off the shaft at `BB_LAUNCH_Z0 − 2.3` and its
    // lowest point is over 6 in up — above the caps, the arrow and the end bars.
    const edge = bbShooterEdgeOf({ shooterMount: launcher.mount });
    const { pivot, half } = bbDumperStand(spec, edge);
    const v = half - DUMPER_POST / 2;
    const d = EDGE_DIR[edge];
    for (const s of [1, -1] as const) {
      out.push({
        what: 'dumper',
        cx: d.x * pivot - d.y * s * v,
        cy: d.y * pivot + d.x * s * v,
        hx: DUMPER_POST / 2,
        hy: DUMPER_POST / 2,
        z0: BB_DECK_Z,
        z1: BB_LAUNCH_Z0 + up - DUMPER_SHAFT_DROP,
      });
    }
  }
  const lift = spec.bbMech?.lift && spec.intake !== undefined ? bbLiftOf(full) : null;
  if (lift) {
    const g = bbBoxTubeGlyph(spec, lift.mount, bbLiftPlaceLocal(full));
    for (const b of g.boxes) {
      const r = bbTowerBoxRobot(g.frame, b);
      out.push({ what: 'tube', cx: (r.x0 + r.x1) / 2, cy: (r.y0 + r.y1) / 2, hx: (r.x1 - r.x0) / 2, hy: (r.y1 - r.y0) / 2, z0: r.z0, z1: r.z1 });
    }
  }
  return out;
}
