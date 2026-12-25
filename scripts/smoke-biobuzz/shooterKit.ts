/**
 * THE HIGH SHOOTER, MEASURED (`renderKitShooter.ts`), part of the RENDER lane. `buildTurret` alone is the plain
 * head every tier shares, so these build whole High robots and read the dressed heads off them:
 *  (1) nothing the hood carries cuts anything that stands still, at any elevation, on any style;
 *  (2) the hood's pinion and the ring's are IN MESH the whole way: the teeth overlap in depth and
 *      never cut each other;
 *  (3) the element's own path is clear, POLLEN and NECTAR, at every hood angle;
 *  (4) a head turned all the way round clears its own drive, and the drive stands clear of the robot.
 */
import * as THREE from 'three';
import type { RobotSpec, SandboxShot } from '../../src/types';
import { coerceBiobuzzSpec } from '../../src/games/biobuzz/robotConfig';
import { BB_DEFAULT_SPEC } from '../../src/games/biobuzz/coerce';
import { BB_DECK_Z, bbHead } from '../../src/games/biobuzz/config';
import { buildRobotGroup, disposeRobotGroup, poseHood } from '../../src/games/biobuzz/scene/renderRobots';
import { bbTurretDrives, ringGear } from '../../src/games/biobuzz/scene/renderKitShooter';
import { bbChassisKeepOuts } from '../../src/games/biobuzz/parts';
import { turretRadius } from '../../src/games/biobuzz/mounts';

type Check = (name: string, ok: boolean, detail?: string) => void;
/** a flat list of triangles, nine numbers each, and the mesh each came from */
interface Tris {
  p: Float64Array;
  names: string[];
  n: number;
}

const V = new THREE.Vector3();
function trisOf(roots: readonly THREE.Object3D[], frame: THREE.Matrix4, skip: RegExp | null = null): Tris {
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
function cuts(A: Tris, B: Tris, ok: (at: readonly [number, number, number], a: string, b: string) => boolean): string[] {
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
function near(px: number, py: number, pz: number, T: THREE.Triangle): number {
  T.closestPointToPoint(V.set(px, py, pz), NEAR);
  return NEAR.distanceTo(V);
}
const NEAR = new THREE.Vector3();

export function shooterKitChecks(check: Check): void {
  const hadDoc = 'document' in globalThis;
  const stubCtx = new Proxy({}, { get: () => () => ({ addColorStop(): void {}, width: 10 }) });
  if (!hadDoc) (globalThis as { document?: unknown }).document = { createElement: () => ({ width: 0, height: 0, getContext: () => stubCtx, style: {} }) };
  const DEG = Math.PI / 180;
  const mk = (extra: Record<string, unknown>): RobotSpec => coerceBiobuzzSpec({ ...BB_DEFAULT_SPEC, ...extra } as RobotSpec);
  const mech = (kind: string, mount: string, mount2 = 'right', lift: string | null = null): Record<string, unknown> => ({ bbMech: { launcher: { kind, mount, mount2, hoodDeg: 60 }, lift: lift ? { kind: 'vslide', mount: lift } : null, intake: { kind: 'sweeper' } } });
  try {
    const moving: string[] = [];
    const teeth: string[] = [];
    const path: string[] = [];
    const sweep: string[] = [];
    let poses = 0;
    let points = 0;
    for (const shot of ['backspin', 'topspin', 'flat', 'deflector'] as SandboxShot[]) {
      const g = buildRobotGroup(mk({ sandbox: { shot }, ...mech('twinturret', 'left') }), 1, 'red', 'high');
      g.children.filter((o) => o.name === 'bb-turret').forEach((root, which) => {
        const label = `${shot} ${which ? 'NECTAR' : 'POLLEN'}`;
        const H = bbHead(which as 0 | 1);
        const head = root.userData.head as THREE.Object3D;
        const axle = root.userData.axle as THREE.Object3D;
        const pitch = root.userData.pitch as THREE.Object3D;
        const node = axle.getObjectByName('bb-deflector');
        const pinion = axle.getObjectByName('bb-kit:hood-pinion')!;
        head.rotation.z = 0;
        const pivot = node ? node.position : new THREE.Vector3();
        for (let deg = 0; deg <= 80; deg += 5) {
          poses++;
          poseHood(pitch, deg * DEG);
          g.updateMatrixWorld(true);
          const frame = axle.matrixWorld.clone().invert();
          const up = trisOf(node ? [pitch, node] : [pitch], frame);
          const still = trisOf([...axle.children.filter((o) => o !== pitch && o !== node && o !== pinion), ...head.children.filter((o) => o !== axle)], frame);
          const pin = trisOf([pinion], frame);
          // (1) only what turns about the pivot may touch what holds it, and only at the pivot
          for (const c of cuts(up, still, (at) => Math.hypot(at[0] - pivot.x, at[2] - pivot.z) < 0.8)) moving.push(`${label} ${deg}°: ${c}`);
          for (const c of cuts(pin, still, (at) => Math.hypot(at[0] - pinion.position.x, at[2] - pinion.position.z) < 0.2)) moving.push(`${label} ${deg}°: ${c}`);
          // (2) the teeth
          for (const c of cuts(pin, up, () => false)) teeth.push(`${label} ${deg}°: ${c}`);
          const deep = (T: Tris, x: number, z: number, only: RegExp): number => {
            let d = Infinity;
            for (let i = 0; i < T.n * 3; i++) if (only.test(T.names[Math.floor(i / 3)])) d = Math.min(d, Math.hypot(T.p[i * 3] - x, T.p[i * 3 + 2] - z));
            return d;
          };
          // a pinion tooth's tip reaches inside the sector's tip circle, and a sector tooth is there
          const tip = Math.max(...Array.from({ length: pin.n * 3 }, (_, i) => Math.hypot(pin.p[i * 3] - pinion.position.x, pin.p[i * 3 + 2] - pinion.position.z)));
          const reach = deep(up, pinion.position.x, pinion.position.z, /sector/);
          if (reach > tip - 0.09) teeth.push(`${label} ${deg}°: the sector's nearest tooth is ${(reach - tip).toFixed(3)} from the pinion's tips`);

          // (3) the element: up the rotation axis, round the wheel (or straight up), and away
          const R = H.elemR;
          const th = deg * DEG;
          const way: [number, number][] = [];
          if (shot === 'deflector') {
            if (deg < 30) continue; // its plate's own range (`bbDeflectorHinge`)
            const t = (-H.pathR + H.pathR * Math.sin(th)) / Math.cos(th);
            const zt = H.pathR * Math.cos(th) + t * Math.sin(th);
            for (let z = -2.6; z < zt; z += 0.25) way.push([-H.pathR, z]);
            for (let s = 0; s < 6; s += 0.25) way.push([-H.pathR + s * Math.cos(th), zt + s * Math.sin(th)]);
          } else if (shot !== 'topspin') {
            for (let z = -2.6; z < 0; z += 0.25) way.push([-H.pathR, z]);
            for (let a = 180; a > 90 + deg; a -= 5) way.push([H.pathR * Math.cos(a * DEG), H.pathR * Math.sin(a * DEG)]);
            for (let s = 0; s < 5; s += 0.25) way.push([-H.pathR * Math.sin(th) + s * Math.cos(th), H.pathR * Math.cos(th) + s * Math.sin(th)]);
          } else {
            // the tilting arm's channel, from under its wheel out past the exit
            for (let s = -0.6; s < 5; s += 0.25) way.push([-H.pathR * Math.sin(th) + s * Math.cos(th), H.pathR * Math.cos(th) + s * Math.sin(th)]);
          }
          const all = [up, still];
          const T = new THREE.Triangle();
          for (const S of all)
            for (let i = 0; i < S.n; i++) {
              const o = i * 9;
              T.a.set(S.p[o], S.p[o + 1], S.p[o + 2]);
              T.b.set(S.p[o + 3], S.p[o + 4], S.p[o + 5]);
              T.c.set(S.p[o + 6], S.p[o + 7], S.p[o + 8]);
              const tyre = S.names[i] === 'bb-turret-flywheel' || S.names[i] === 'bb-turret-belt';
              for (const [x, z] of way) {
                points++;
                const d = near(x, 0, z, T);
                // a wheel, and the hood the wheel presses it against, squeeze it by their
                // compression (a deflector's plate is off the exact line by as much); nothing else reaches into it
                if (d < R - (tyre ? 0.36 : /^bb-(turret-hood|shot-roller)$/.test(S.names[i]) ? 0.3 : /^bb-deflector/.test(S.names[i]) ? 0.24 * R : 0.06)) {
                  path.push(`${label} ${deg}°: ${S.names[i]} ${(R - d).toFixed(2)} into it at ${x.toFixed(1)}, ${z.toFixed(1)}`);
                  break;
                }
              }
            }
        }
        // (4) the head's sweep against its own drive, height by height
        const inv = root.matrixWorld.clone().invert();
        const fixed = trisOf(root.children.filter((o) => o !== head), inv);
        const STEP = 0.05;
        const out = new Map<number, number>();
        const inn = new Map<number, number>();
        const rows = (T: Tris, f: (row: number, r: number) => void): void => {
          for (let i = 0; i < T.n; i++) {
            const P = (k: number): THREE.Vector3 => new THREE.Vector3(T.p[i * 9 + k * 3], T.p[i * 9 + k * 3 + 1], T.p[i * 9 + k * 3 + 2]);
            const [a, b, c] = [P(0), P(1), P(2)];
            const n = Math.min(24, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / STEP) + 1);
            for (let u = 0; u <= n; u++) for (let v = 0; u + v <= n; v++) {
              const q = a.clone().multiplyScalar(1 - (u + v) / n).addScaledVector(b, u / n).addScaledVector(c, v / n);
              f(Math.round(q.z / STEP), Math.hypot(q.x, q.y));
            }
          }
        };
        for (const deg of [0, 20, 40, 60, 80]) {
          poseHood(pitch, deg * DEG);
          g.updateMatrixWorld(true);
          rows(trisOf([head], inv, /ring$/), (k, r) => out.set(k, Math.max(out.get(k) ?? 0, r)));
        }
        // the race under the ring turns nothing and stands under it all: only what rises past it counts
        rows(fixed, (k, r) => k * STEP > 0.6 && inn.set(k, Math.min(inn.get(k) ?? Infinity, r)));
        for (const [k, r] of inn) if ((out.get(k) ?? 0) > r - 0.03) sweep.push(`${label}: at z ${(k * STEP).toFixed(2)} the head reaches ${out.get(k)!.toFixed(2)}, the drive ${r.toFixed(2)}`);
      });
      disposeRobotGroup(g);
    }
    check(`robot/shooter: nothing on the hood cuts anything that stands still, 0° to 80° (4 styles, both heads, ${poses} poses)`, moving.length === 0 && poses === 136, [...new Set(moving)].slice(0, 8).join('; '));
    check('robot/shooter: the hood\'s pinion is in mesh with its sector the whole way, and no tooth cuts another', teeth.length === 0, [...new Set(teeth)].slice(0, 6).join('; '));
    check(`robot/shooter: a POLLEN and a NECTAR travel their whole path at every hood angle through nothing but the wheels (${points} distances)`, path.length === 0 && points > 1e6, [...new Set(path)].slice(0, 8).join('; '));
    check('robot/shooter: a head turned all the way round clears its own drive', sweep.length === 0, sweep.slice(0, 6).join('; '));

    // the ring's mesh, and where the drive stands, over every mount
    const ringBad: string[] = [];
    const placed: string[] = [];
    let drives = 0;
    let none = 0;
    for (const [length, width] of [[13.5, 14.5], [15, 17], [18, 18]])
      for (const drivetrain of ['mecanum', 'swerve'])
        for (const intakeMount of ['front', 'side'])
          for (const [kind, mount, mount2] of [['turret', 'center'], ['turret', 'front'], ['turret', 'back'], ['turret', 'left'], ['turret', 'frontleft'], ['twinturret', 'left', 'right'], ['twinturret', 'front', 'back']])
            for (const lift of [null, 'back']) {
              const spec = mk({ length, width, drivetrain, intakeMount, ...mech(kind, mount, mount2, lift) });
              const list = bbTurretDrives(spec);
              const keep = bbChassisKeepOuts(spec);
              list.forEach((d, i) => {
                drives++;
                if (!d) {
                  none++;
                  return;
                }
                const label = `${spec.length}x${spec.width} ${kind}@${mount} ${lift ?? ''} #${i}`;
                if (d.box.x0 < -spec.length / 2 + 1 || d.box.x1 > spec.length / 2 - 1 || d.box.y0 < -spec.width / 2 + 0.75 || d.box.y1 > spec.width / 2 - 0.75) placed.push(`${label} at the frame's edge`);
                for (const k of keep) if (k.what === 'tube' && k.z0 < BB_DECK_Z + 1.5 && d.box.x0 < k.cx + k.hx! && d.box.x1 > k.cx - k.hx! && d.box.y0 < k.cy + k.hy! && d.box.y1 > k.cy - k.hy!) placed.push(`${label} in the tube`);
              });
            }
    check(`robot/shooter: a turret's drive stands inside the frame and clear of the Box Tube, and 9 builds in 10 have one (${drives} turrets, ${none} with no room)`, placed.length === 0 && none * 10 <= drives, placed.slice(0, 5).join('; ') || String(none));
    {
      const spec = mk(mech('turret', 'center'));
      const g = buildRobotGroup(spec, 1, 'red', 'high');
      const root = g.getObjectByName('bb-turret')!;
      const head = root.userData.head as THREE.Object3D;
      const ring = head.getObjectByName('bb-turret-ring')!;
      const pin = root.getObjectByName('bb-kit:turret-pinion')!;
      const { rp, n } = ringGear(turretRadius(spec));
      for (let k = 0; k < 48; k++) {
        // a turn in steps that share no factor with the teeth
        head.rotation.z = -Math.PI + k * 0.1337;
        g.updateMatrixWorld(true);
        const inv = root.matrixWorld.clone().invert();
        const R = trisOf([ring], inv);
        for (const c of cuts(trisOf([pin], inv), R, () => false)) ringBad.push(`${k}: ${c}`);
        const c = pin.position;
        let d = Infinity;
        for (let i = 0; i < R.n * 3; i++) d = Math.min(d, Math.hypot(R.p[i * 3] - c.x, R.p[i * 3 + 1] - c.y));
        const tip = (rp / n) * bbTurretDrives(spec)[0]!.n + (0.9 * 2 * rp) / n;
        if (d > tip - 0.11) ringBad.push(`${k}: a ring tooth ${(d - tip).toFixed(3)} from the pinion's tips`);
      }
      check('robot/shooter: the ring gear turns with the head and its pinion stays in mesh all the way round (48 headings)', ringBad.length === 0 && ring.parent === head, ringBad.slice(0, 4).join('; '));
      disposeRobotGroup(g);
    }
  } finally {
    if (!hadDoc) delete (globalThis as { document?: unknown }).document;
  }
}
