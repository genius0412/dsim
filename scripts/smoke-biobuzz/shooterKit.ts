/**
 * THE HOODED HEADS AND THEIR MOTORS, MEASURED (`renderHeads.ts`, `renderShotHeads.ts`), part of the RENDER
 * lane (a deflector's are in `deflectorKit.ts`, the hoods' own surface in `hoods.ts`):
 *  (1) nothing the hood carries cuts anything that stands still, at any elevation, on any style, Low and High;
 *  (2) the element's own path is clear, POLLEN and NECTAR, at every hood angle;
 *  (3) the motors in sight: two on a single shooter, turret or fixed, one a head on a twin, none on a
 *      deflector or a dumper, each beside or behind the wheel it drives and joined to it by a belt;
 *      and no servo, gear or linkage on any head;
 *  (4) nothing that turns the turret shows: above the panel there is a ring, a table and the head;
 *  (5) no internals: no node of a robot is a battery, hub, drive motor, servo, wire or feed;
 *  (6) a counter-roller hood is short: it covers no more than 75 degrees of the wheel, however wide its travel is set.
 */
import * as THREE from 'three';
import { SANDBOX_FLAT_HOOD, SANDBOX_TOPSPIN_HOOD } from '../../src/sim/sandbox';
import type { RobotSpec, SandboxHood, SandboxShot } from '../../src/types';
import { coerceBiobuzzSpec } from '../../src/games/biobuzz/robotConfig';
import { BB_DEFAULT_SPEC } from '../../src/games/biobuzz/coerce';
import { BB_SIDE_PLATE_BOTTOM_Z, BB_TOP_ENTRY, BB_TOP_RISE, bbTopTurn, bbTopWheelAt, BB_TURRET_PLATE_TOP_Z, bbHead, type BbHeadDims, bbUpperDeckZ } from '../../src/games/biobuzz/config';
import { bbShooterMotors, buildRobotGroup, disposeRobotGroup, poseHood } from '../../src/games/biobuzz/scene/renderRobots';

type Check = (name: string, ok: boolean, detail?: string) => void;
/** a flat list of triangles, nine numbers each, and the mesh each came from */
export interface Tris {
  p: Float64Array;
  names: string[];
  n: number;
}

const V = new THREE.Vector3();
export function trisOf(roots: readonly THREE.Object3D[], frame: THREE.Matrix4, skip: RegExp | null = null): Tris {
  const list: number[] = [];
  const names: string[] = [];
  const m4 = new THREE.Matrix4();
  for (const root of roots)
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || m.name === 'bb-kit:held' || skip?.test(m.name)) return;
      const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute;
      const idx = m.geometry.getIndex();
      const n = idx ? idx.count : pos.count;
      m4.multiplyMatrices(frame, m.matrixWorld);
      for (let i = 0; i < n; i++) {
        V.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(m4);
        list.push(V.x, V.y, V.z);
        if (i % 3 === 0) names.push(m.name);
      }
    });
  return { p: new Float64Array(list), names, n: names.length };
}

/** does segment a→b cross the triangle at `t` of `T` (strictly inside both, by a hair) */
function crosses(ax: number, ay: number, az: number, bx: number, by: number, bz: number, P: Float64Array, o: number): [number, number, number] | null {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const e1x = P[o + 3] - P[o], e1y = P[o + 4] - P[o + 1], e1z = P[o + 5] - P[o + 2];
  const e2x = P[o + 6] - P[o], e2y = P[o + 7] - P[o + 1], e2z = P[o + 8] - P[o + 2];
  const hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x;
  const a = e1x * hx + e1y * hy + e1z * hz;
  if (Math.abs(a) < 1e-12) return null;
  const f = 1 / a;
  const sx = ax - P[o], sy = ay - P[o + 1], sz = az - P[o + 2];
  const u = f * (sx * hx + sy * hy + sz * hz);
  if (u < 1e-4 || u > 1 - 1e-4) return null;
  const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
  const v = f * (dx * qx + dy * qy + dz * qz);
  if (v < 1e-4 || u + v > 1 - 1e-4) return null;
  const t = f * (e2x * qx + e2y * qy + e2z * qz);
  if (t < 1e-4 || t > 1 - 1e-4) return null;
  return [ax + dx * t, ay + dy * t, az + dz * t];
}

/** where the edges of `A` cross faces of `B` or the other way round, less what `ok` allows */
export function cuts(A: Tris, B: Tris, ok: (at: readonly [number, number, number], a: string, b: string) => boolean): string[] {
  const CELL = 0.5;
  const grid = new Map<string, number[]>();
  const span = (P: Float64Array, o: number, k: number): [number, number] => [Math.min(P[o + k], P[o + 3 + k], P[o + 6 + k]), Math.max(P[o + k], P[o + 3 + k], P[o + 6 + k])];
  const cells = (P: Float64Array, o: number, f: (key: string) => void): void => {
    const [x0, x1] = span(P, o, 0), [y0, y1] = span(P, o, 1), [z0, z1] = span(P, o, 2);
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++)
      for (let j = Math.floor(y0 / CELL); j <= Math.floor(y1 / CELL); j++)
        for (let k = Math.floor(z0 / CELL); k <= Math.floor(z1 / CELL); k++) f(`${i},${j},${k}`);
  };
  for (let t = 0; t < B.n; t++) cells(B.p, t * 9, (k) => (grid.get(k) ?? grid.set(k, []).get(k)!).push(t));
  const out = new Set<string>();
  for (let t = 0; t < A.n; t++) {
    const o = t * 9;
    const seen = new Set<number>();
    cells(A.p, o, (k) => {
      for (const u of grid.get(k) ?? []) seen.add(u);
    });
    const box = [0, 1, 2].map((k) => span(A.p, o, k));
    for (const u of seen) {
      const q = u * 9;
      if ([0, 1, 2].some((k) => { const [a, b] = span(B.p, q, k); return a > box[k][1] || b < box[k][0]; })) continue;
      const pair = `${A.names[t]} x ${B.names[u]}`;
      if (out.has(pair)) continue;
      for (let e = 0; e < 3; e++) {
        const i = o + e * 3, j = o + ((e + 1) % 3) * 3;
        const k = q + e * 3, l = q + ((e + 1) % 3) * 3;
        const hit = crosses(A.p[i], A.p[i + 1], A.p[i + 2], A.p[j], A.p[j + 1], A.p[j + 2], B.p, q) ?? crosses(B.p[k], B.p[k + 1], B.p[k + 2], B.p[l], B.p[l + 1], B.p[l + 2], A.p, o);
        if (hit && !ok(hit, A.names[t], B.names[u])) {
          out.add(pair);
          pairAt.set(pair, hit);
          break;
        }
      }
    }
  }
  return [...out].map((p) => `${p} at ${pairAt.get(p)!.map((v) => v.toFixed(2))}`);
}
const pairAt = new Map<string, [number, number, number]>();

/** how near a point comes to a triangle */
export function near(px: number, py: number, pz: number, T: THREE.Triangle): number {
  T.closestPointToPoint(V.set(px, py, pz), NEAR);
  return NEAR.distanceTo(V);
}
const NEAR = new THREE.Vector3();

/** THE WAY AN ELEMENT GOES THROUGH A HEAD, axle frame `[x, z]`: up the turret's axis, round the wheel and off along the
 *  shot at `th`, every `step` or so; the wheel has it from `bend` to `held`. A topspin head's wheel is over the element, which bends forward
 *  over a corner to it (`bbTopWheelAt`). */
export function elementWay(H: BbHeadDims, topspin: boolean, th: number, step: number, from = -Infinity): { way: [number, number][]; bend: number; held: number; z0: number } {
  const way: [number, number][] = [];
  const arc = (x: number, z: number, r: number, a: number, b: number): void => {
    const n = Math.max(1, Math.round((Math.abs(b - a) * r) / step));
    for (let i = 0; i <= n; i++) way.push([x + r * Math.cos(a + ((b - a) * i) / n), z + r * Math.sin(a + ((b - a) * i) / n)]);
  };
  const at = bbTopWheelAt(H);
  const z0 = topspin ? BB_TURRET_PLATE_TOP_Z - at.z : BB_SIDE_PLATE_BOTTOM_Z;
  const x = topspin ? -at.x : -H.pathR;
  for (let z = Math.max(z0, from); z < (topspin ? z0 + BB_TOP_RISE : 0); z += step) way.push([x, z]);
  if (topspin) arc(x + bbTopTurn(H), z0 + BB_TOP_RISE, bbTopTurn(H), Math.PI, Math.PI / 2 + BB_TOP_ENTRY);
  const bend = way.length;
  if (topspin) arc(0, 0, H.pathR, BB_TOP_ENTRY - Math.PI / 2, th - Math.PI / 2);
  else arc(0, 0, H.pathR, Math.PI, Math.PI / 2 + th);
  const held = way.length;
  const [ex, ez] = way[held - 1];
  for (let s = step; s < 5; s += step) way.push([ex + s * Math.cos(th), ez + s * Math.sin(th)]);
  return { way, bend, held, z0 };
}

export function shooterKitChecks(check: Check): void {
  const hadDoc = 'document' in globalThis;
  const stubCtx = new Proxy({}, { get: () => () => ({ addColorStop(): void {}, width: 10 }) });
  if (!hadDoc) (globalThis as { document?: unknown }).document = { createElement: () => ({ width: 0, height: 0, getContext: () => stubCtx, style: {} }) };
  const DEG = Math.PI / 180;
  const mk = (extra: Record<string, unknown>): RobotSpec => coerceBiobuzzSpec({ ...BB_DEFAULT_SPEC, ...extra } as RobotSpec);
  const mech = (kind: string, mount: string, intake = 'sweeper'): Record<string, unknown> => ({ bbMech: { launcher: { kind, mount, mount2: 'right', hoodDeg: 60 }, lift: null, intake: { kind: intake } } });
  const rootsOf = (g: THREE.Object3D): THREE.Object3D[] => g.children.filter((o) => o.name === 'bb-turret' || o.name === 'bb-fixed-shooter');
  const count = (g: THREE.Object3D, want: RegExp): number => {
    let n = 0;
    g.traverse((o) => void (want.test(o.name) && n++));
    return n;
  };
  try {
    const moving: string[] = [];
    const path: string[] = [];
    let poses = 0;
    let points = 0;
    for (const shot of ['backspin', 'topspin', 'flat'] as SandboxShot[])
      for (const detail of ['low', 'high'] as const) for (const [kind, hood] of [['twinturret'], ['fixed'], ...(shot === 'flat' ? [['turret', { min: 30, max: 80 }]] : [])] as [string, SandboxHood?][]) {
        // (a counter-roller or a topspin head is drawn for its own travel, and no further)
        const own = shot === 'topspin' ? SANDBOX_TOPSPIN_HOOD : shot === 'flat' && !hood ? SANDBOX_FLAT_HOOD : { min: 30, max: 80 };
        const [lo, hi] = [own.min, own.max];
        const g = buildRobotGroup(mk({ sandbox: { shot, ...(hood ? { hood } : {}) }, ...mech(kind, kind === 'fixed' ? 'back' : 'left') }), 1, 'red', detail);
        rootsOf(g).forEach((root, which) => {
          const label = `${shot} ${detail} ${kind === 'fixed' ? 'fixed' : which ? 'NECTAR' : 'POLLEN'}`;
          const H = bbHead(which as 0 | 1);
          const head = root.userData.head as THREE.Object3D;
          const axle = root.userData.axle as THREE.Object3D;
          const pitch = root.userData.pitch as THREE.Object3D;
          head.rotation.z = 0;
          for (let deg = lo; deg <= hi; deg += 5) {
            poses++;
            poseHood(pitch, deg * DEG);
            g.updateMatrixWorld(true);
            const frame = axle.matrixWorld.clone().invert();
            const leaf = pitch.userData.leaf as THREE.Object3D | undefined;
            const up = trisOf(leaf ? [pitch, leaf] : [pitch], frame);
            const still = trisOf([...axle.children.filter((o) => o !== pitch && o !== leaf), ...head.children.filter((o) => o !== axle)], frame);
            // (1) only what turns about the pivot may touch what holds it, and only at the pivot
            for (const c of cuts(up, still, (at) => Math.hypot(at[0], at[2]) < 0.8)) moving.push(`${label} ${deg}°: ${c}`);
            if (leaf) for (const c of cuts(trisOf([pitch], frame), trisOf([leaf], frame), () => false)) moving.push(`${label} ${deg}°: ${c}`);

            // (2) the element: up the rotation axis, round the wheel, and away
            const R = H.elemR;
            const th = deg * DEG;
            const { way } = elementWay(H, shot === 'topspin', th, 0.25);
            const T = new THREE.Triangle();
            for (const S of [up, still])
              for (let i = 0; i < S.n; i++) {
                const o = i * 9;
                T.a.set(S.p[o], S.p[o + 1], S.p[o + 2]);
                T.b.set(S.p[o + 3], S.p[o + 4], S.p[o + 5]);
                T.c.set(S.p[o + 6], S.p[o + 7], S.p[o + 8]);
                const tyre = S.names[i] === 'bb-turret-flywheel';
                for (const [x, z] of way) {
                  points++;
                  const d = near(x, 0, z, T);
                  // the wheel, and what it presses the element against, squeeze it by their
                  // compression; nothing else reaches into it
                  if (d < R - (tyre ? 0.36 : /^bb-(turret-(hood|hood-leaf|guide|throat)|shot-(roller|guide))$/.test(S.names[i]) ? 0.3 : 0.06)) {
                    path.push(`${label} ${deg}°: ${S.names[i]} ${(R - d).toFixed(2)} into it at ${x.toFixed(1)}, ${z.toFixed(1)}`);
                    break;
                  }
                }
              }
          }
        });
        disposeRobotGroup(g);
      }
    check(`robot/shooter: nothing on the hood cuts anything that stands still, over the hood's travel (3 styles, both heads and fixed, Low and High, ${poses} poses)`, moving.length === 0 && poses === 166, `${poses}; ${[...new Set(moving)].slice(0, 8).join('; ')}`);
    check(`robot/shooter: a POLLEN and a NECTAR travel their whole path at every hood angle through nothing but the wheels (${points} distances)`, path.length === 0 && points > 1e6, [...new Set(path)].slice(0, 8).join('; '));

    // (3) to (5), over every style, launcher, intake, tier and body height
    const wrong: string[] = [];
    const loose: string[] = [];
    const drive: string[] = [];
    const inside: string[] = [];
    const tilt: string[] = [];
    const seen = new Map<string, number>();
    let [builds, motors] = [0, 0];
    for (const detail of ['low', 'high'] as const)
      for (const shot of [undefined, 'backspin', 'flat', 'topspin', 'deflector'] as (SandboxShot | undefined)[])
        for (const [kind, mount] of [['turret', 'center'], ['turret', 'back'], ['twinturret', 'left'], ['fixed', 'front'], ['fixed', 'back'], ['dumper', 'back']]) {
          const spec = mk({ ...(shot ? { sandbox: { shot } } : {}), heightIn: [14, 16, 18][builds % 3], ...mech(kind, mount, ['sweeper', 'siderollers', 'ramp'][builds++ % 3]) });
          const label = `${detail} ${shot ?? 'standard'} ${kind}@${mount}`;
          const g = buildRobotGroup(spec, 1, 'red', detail);
          g.updateMatrixWorld(true);
          const each = kind === 'dumper' || shot === 'deflector' ? 0 : kind === 'twinturret' ? 1 : 2;
          const roots = rootsOf(g);
          const total = count(g, /motor/);
          if (total !== each * roots.length || (kind !== 'dumper' && shot !== 'deflector' && bbShooterMotors(spec) !== each)) wrong.push(`${label}: ${total} motors, ${each} a head`);
          seen.set(kind, Math.max(seen.get(kind) ?? 0, total));
          roots.forEach((root) => {
            const axle = root.userData.axle as THREE.Object3D;
            const list: THREE.Object3D[] = [];
            root.traverse((o) => void (/motor/.test(o.name) && list.push(o)));
            const belts = count(root, /belt|bb-shot-link/);
            for (const m of list) {
              motors++;
              const at = axle.worldToLocal(new THREE.Box3().setFromObject(m, true).getCenter(new THREE.Vector3()));
              const w = axle.worldToLocal(root.getObjectByName('bb-turret-flywheel')!.getWorldPosition(new THREE.Vector3()));
              if (Math.hypot(at.x - w.x, at.z - w.z) > 7 || !belts) loose.push(`${label}: a motor ${Math.hypot(at.x - w.x, at.z - w.z).toFixed(1)} in from the wheel, ${belts} belts`);
            }
            // (4) nothing outside the turntable's own ring above the panel, and nothing that turns it
            const head = root.userData.head as THREE.Object3D | undefined;
            root.traverse((o) => void (/servo|gear|pinion|sector|horn|rod\b|linkage/i.test(o.name) && tilt.push(`${label}: ${o.name}`)));
            if (root.name !== 'bb-turret' || !head) return;
            root.traverse((o) => {
              if (/kit:(race|base)/.test(o.name)) drive.push(`${label}: ${o.name}`);
              if (!(o as THREE.Mesh).isMesh) return;
              for (let q: THREE.Object3D | null = o; q; q = q.parent) if (q === head) return;
              if (o.name === 'bb-turret-ring') return;
              const b = new THREE.Box3().setFromObject(o, true);
              if (b.max.z > bbUpperDeckZ(spec) + 0.03) drive.push(`${label}: ${o.name} stands ${(b.max.z - bbUpperDeckZ(spec)).toFixed(2)} over the panel and does not turn`);
            });
          });
          g.traverse((o) => void (/battery|control-?hub|expansion|wire|cable|loom|feeder|robot:frame:feed|drive-motor|gearbox|servo|kit:(pack|hub|motor|esc|standoff|belt)/i.test(o.name) && inside.push(`${label}: ${o.name}`)));
          disposeRobotGroup(g);
        }
    check(`robot/motors: the only motors drawn drive a flywheel: two on a single shooter, turret or fixed, one a head on a twin, none on a deflector or a dumper (${builds} builds, ${motors} motors)`, wrong.length === 0 && builds === 60 && motors === 80, `${motors}; ${wrong.slice(0, 6).join('; ')}`);
    check('robot/motors: ...and each is within a belt of its wheel, with the belt drawn', loose.length === 0, loose.slice(0, 6).join('; '));
    check('robot/turret: nothing that turns the turret is drawn: over the top panel there is a plain ring, and what turns on it', drive.length === 0, [...new Set(drive)].slice(0, 6).join('; '));
    check('robot/shooter: no head of any style, tier or launcher shows a servo, a gear or a linkage (owner, 2026-12-26)', tilt.length === 0, [...new Set(tilt)].slice(0, 6).join('; '));
    check('robot/internals: no robot carries a battery, hub, drive motor, servo, wire or feed in its drawing', inside.length === 0, [...new Set(inside)].slice(0, 6).join('; '));

    // (6)
    const wide: string[] = [];
    for (const hoods of [undefined, { min: 0, max: 90 }]) for (const kind of ['turret', 'fixed']) {
      const g = buildRobotGroup(mk({ sandbox: { shot: 'flat', ...(hoods ? { hood: hoods } : {}) }, ...mech(kind, 'back') }), 1, 'red', 'high');
      const root = rootsOf(g)[0];
      const pitch = root.userData.pitch as THREE.Object3D;
      poseHood(pitch, 60 * DEG);
      g.updateMatrixWorld(true);
      const T = trisOf([pitch], (root.userData.axle as THREE.Object3D).matrixWorld.clone().invert(), /belt|flywheel|motor/);
      let [lo, hi, far] = [Infinity, -Infinity, 0];
      for (let i = 0; i < T.n * 3; i++) {
        const [x, z] = [T.p[i * 3], T.p[i * 3 + 2]];
        far = Math.max(far, Math.hypot(x, z));
        if (Math.hypot(x, z) < 2.5) continue;
        const a = Math.atan2(z, x) / DEG;
        lo = Math.min(lo, a < -90 ? a + 360 : a);
        hi = Math.max(hi, a < -90 ? a + 360 : a);
      }
      if (hi - lo > 75 || far > bbHead(0).pathR + bbHead(0).elemR + 1.6) wide.push(`${kind} ${hoods ? 'widest' : 'default'}: ${(hi - lo).toFixed(0)}° wide, out to ${far.toFixed(2)}`);
      if (process.env.HOODS) console.log(kind, (hi - lo).toFixed(0), far.toFixed(2));
      disposeRobotGroup(g);
    }
    check('robot/shooter: a counter-roller hood is a short carriage: it covers 75° of the wheel at the most, however wide its travel is set', wide.length === 0, wide.join('; '));
  } finally {
    if (!hadDoc) delete (globalThis as { document?: unknown }).document;
  }
}
