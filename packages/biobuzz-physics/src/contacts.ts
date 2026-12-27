/**
 * WHAT EACH ROBOT IS TOUCHING, read after a tick and never written back.
 *
 * 3D asks Rapier: a pair counts when its manifold holds a contact closer than `TOUCH_3D`, because
 * the narrow phase also lists pairs that are only near. 2D builds and frees its Rapier world inside
 * the step, so there it is the footprint against the field's own statics, the shapes the step used.
 */
import { BB_FLOWERS, BB_HALF_X, BB_HALF_Y } from '../../../src/games/biobuzz/config';
import { biobuzzColliders } from '../../../src/games/biobuzz/colliders';
import { physics3dImpl } from '../../../src/games/biobuzz/sim3d/engine';
import { polyAtPose, polySatGap } from '../../../src/sim/imported';
import { robotHullWorld } from '../../../src/sim/physics';
import { dcos, dsin } from '../../../src/math';
import type { Vec2, World } from '../../../src/types';
import type { Contact } from './types';

/** one thing a robot touches this tick; `n` points from the robot into it */
export interface Touch {
  with: Contact['with'];
  which: string;
  x: number;
  y: number;
  nx: number;
  ny: number;
}

const TOUCH_2D = 0.06;
/** the solver holds two pressed shapes up to 0.08 in apart, and a near miss starts at about 0.16 */
const TOUCH_3D = 0.1;

const WALLS = ['+x', '-x', '+y', '-y'];
/** the field's statics as polygons, named in the order `biobuzzColliders` lists them */
const STATICS = biobuzzColliders.statics.map((s, i) => {
  const box = [
    { x: -s.hx, y: -s.hy },
    { x: s.hx, y: -s.hy },
    { x: s.hx, y: s.hy },
    { x: -s.hx, y: s.hy },
  ];
  const poly = polyAtPose(box, { x: s.tx, y: s.ty }, dcos(s.rot), dsin(s.rot));
  const flowers = biobuzzColliders.statics.length - BB_FLOWERS.length;
  if (i < WALLS.length) return { poly, with: 'wall' as const, which: WALLS[i] };
  if (i < flowers) return { poly, with: 'hive' as const, which: '' };
  return { poly, with: 'flower' as const, which: String(i - flowers) };
});

/** the middle of where two touching convex shapes meet, given the axis between them */
function meeting(a: readonly Vec2[], b: readonly Vec2[], nx: number, ny: number): Vec2 {
  const span = (p: readonly Vec2[], sign: number): { d: number; lo: number; hi: number } => {
    const d = Math.max(...p.map((v) => sign * (v.x * nx + v.y * ny)));
    const t = p.filter((v) => sign * (v.x * nx + v.y * ny) > d - 0.1).map((v) => -v.x * ny + v.y * nx);
    return { d: sign * d, lo: Math.min(...t), hi: Math.max(...t) };
  };
  const A = span(a, 1);
  const B = span(b, -1);
  const lo = Math.max(A.lo, B.lo);
  const hi = Math.min(A.hi, B.hi);
  const t = (lo + hi) / 2;
  const d = (A.d + B.d) / 2;
  return { x: nx * d - ny * t, y: ny * d + nx * t };
}

function touching2d(world: World, index: number): Touch[] {
  const out: Touch[] = [];
  const hull = robotHullWorld(world.robots[index]);
  const against = (poly: readonly Vec2[], w: Contact['with'], which: string): void => {
    const g = polySatGap(hull, poly);
    if (g.gap > TOUCH_2D) return;
    const p = meeting(hull, poly, g.nx, g.ny);
    out.push({ with: w, which, x: p.x, y: p.y, nx: g.nx, ny: g.ny });
  };
  for (const s of STATICS) against(s.poly, s.with, s.which);
  for (const o of world.robots) if (o !== world.robots[index]) against(robotHullWorld(o), 'robot', String(o.id));
  return out;
}

/** which structure a 3D contact on a fixed body is with, from where it is and which way it faces */
function structureAt(x: number, y: number, nx: number, ny: number): Pick<Touch, 'with' | 'which'> {
  if (Math.abs(x) > BB_HALF_X - 0.3 && Math.abs(nx) > 0.7) return { with: 'wall', which: x > 0 ? '+x' : '-x' };
  if (Math.abs(y) > BB_HALF_Y - 0.3 && Math.abs(ny) > 0.7) return { with: 'wall', which: y > 0 ? '+y' : '-y' };
  let best = 0;
  const d = (i: number): number => (BB_FLOWERS[i].x - x) ** 2 + (BB_FLOWERS[i].y - y) ** 2;
  for (let i = 1; i < BB_FLOWERS.length; i++) if (d(i) < d(best)) best = i;
  return { with: 'flower', which: String(best) };
}

function touching3d(world: World, index: number): Touch[] {
  const p3 = physics3dImpl();
  const engine = p3.engineFor(world);
  const r = world.robots[index];
  const body = engine.robots.get(r.id);
  if (!body) return [];
  const others = new Map<number, number>();
  for (const [id, b] of engine.robots) others.set(b.handle, id);
  const elements = new Set<number>();
  for (const b of engine.elements.values()) elements.add(b.handle);
  const found = new Map<string, Touch & { points: number }>();
  for (let i = 0; i < body.numColliders(); i++) {
    const own = body.collider(i);
    engine.world3d.contactPairsWith(own, (other) => {
      const groups = other.collisionGroups() >>> 0;
      if (groups === p3.GROUP_TILES) return;
      const parent = other.parent();
      if (parent && elements.has(parent.handle)) return;
      const robot = parent ? others.get(parent.handle) : undefined;
      if (robot === r.id) return;
      engine.world3d.contactPair(own, other, (m, flipped) => {
        for (let c = 0; c < m.numSolverContacts(); c++) {
          if (m.solverContactDist(c) > TOUCH_3D) continue;
          const at = m.solverContactPoint(c);
          if (!at) continue;
          const n = m.normal();
          const s = flipped ? -1 : 1;
          const nx = s * n.x;
          const ny = s * n.y;
          const what =
            robot !== undefined
              ? { with: 'robot' as const, which: String(robot) }
              : groups === p3.GROUP_TRAY >>> 0 || groups === p3.GROUP_FRAME >>> 0
                ? { with: 'hive' as const, which: '' }
                : structureAt(at.x, at.y, nx, ny);
          const key = `${what.with}:${what.which}`;
          const was = found.get(key);
          if (!was) found.set(key, { ...what, x: at.x, y: at.y, nx, ny, points: 1 });
          else {
            // the middle of every point it touches at, as in 2D
            was.points++;
            was.x += (at.x - was.x) / was.points;
            was.y += (at.y - was.y) / was.points;
          }
        }
      });
    });
  }
  return [...found.keys()].sort().map((k) => {
    const { points: _, ...t } = found.get(k)!;
    return t;
  });
}

export function touching(world: World, index: number, is3d: boolean): Touch[] {
  return is3d ? touching3d(world, index) : touching2d(world, index);
}
