/**
 * THE DEFLECTOR, MEASURED, part of the RENDER lane:
 *  (1) nothing on its head is a wheel, motor, servo or belt, and nothing powered stands above the upper
 *      deck, on Low and High, turret and fixed, POLLEN and NECTAR. What is under the deck stays inside the
 *      boxes `bbDeflectorBays` told the body layout about;
 *  (2) the plate, its link or pushrod and the rings move through their travel without cutting anything;
 *  (3) both pinions are in mesh with their rings at every heading and tilt;
 *  (4) an element's path is clear from the feed's end, up past the wheel, off the plate and away;
 *  (5) no intake, down, floated or folding, its second stage, ramp and NECTAR bar included, crosses it.
 */
import * as THREE from 'three';
import type { RobotSpec } from '../../src/types';
import { coerceBiobuzzSpec } from '../../src/games/biobuzz/robotConfig';
import { BB_DEFAULT_SPEC } from '../../src/games/biobuzz/coerce';
import { BB_DECK_Z, BB_RAMP_ANGLE, BB_TURRET_AXLE_Z, bbHead, bbUpperDeckZ } from '../../src/games/biobuzz/config';
import { BB_DEFL_MAIN_Z, bbDeflectorRing } from '../../src/games/biobuzz/scene/renderDeflector';
import { bbDeflectorBays } from '../../src/games/biobuzz/scene/renderShotHeads';
import { buildRobotGroup, disposeRobotGroup, poseHood, type BbIntakeStage } from '../../src/games/biobuzz/scene/renderRobots';
import { cuts, near, trisOf } from './shooterKit';

type Check = (name: string, ok: boolean, detail?: string) => void;

export function deflectorChecks(check: Check): void {
  const hadDoc = 'document' in globalThis;
  const stubCtx = new Proxy({}, { get: () => () => ({ addColorStop(): void {}, width: 10 }) });
  if (!hadDoc) (globalThis as { document?: unknown }).document = { createElement: () => ({ width: 0, height: 0, getContext: () => stubCtx, style: {} }) };
  const DEG = Math.PI / 180;
  const mk = (kind: string, mount: string, extra: Record<string, unknown> = {}): RobotSpec =>
    coerceBiobuzzSpec({ ...BB_DEFAULT_SPEC, sandbox: { shot: 'deflector' }, bbMech: { launcher: { kind, mount, mount2: 'right', hoodDeg: 60 }, lift: null, intake: { kind: 'sweeper' } }, ...extra } as RobotSpec);
  const rootsOf = (g: THREE.Object3D): THREE.Object3D[] => g.children.filter((o) => o.name === 'bb-turret' || o.name === 'bb-fixed-shooter');
  const meshesOf = (g: THREE.Object3D): THREE.Mesh[] => {
    const out: THREE.Mesh[] = [];
    g.traverse((o) => void ((o as THREE.Mesh).isMesh && o.name !== 'bb-kit:held' && out.push(o as THREE.Mesh)));
    return out;
  };
  try {
    // ── (1) ──
    const powered: string[] = [];
    const outside: string[] = [];
    let [heads, wheels, bare] = [0, 0, 0];
    for (const detail of ['low', 'high'] as const)
      for (const heightIn of [14, 16, 18])
        for (const intakeMount of ['front', 'side'])
          for (const [kind, mount] of [['turret', 'center'], ['turret', 'back'], ['turret', 'left'], ['twinturret', 'left'], ['fixed', 'front'], ['fixed', 'back']]) {
            const spec = mk(kind, mount, { heightIn, intakeMount });
            const label = `${detail} ${kind}@${mount} ${intakeMount} ${heightIn}`;
            const deck = bbUpperDeckZ(spec);
            const g = buildRobotGroup(spec, 1, 'red', detail);
            g.updateMatrixWorld(true);
            const inv = g.matrixWorld.clone().invert();
            const bays = bbDeflectorBays(spec);
            rootsOf(g).forEach((root, i) => {
              heads++;
              const head = root.userData.head as THREE.Object3D;
              head.traverse((o) => void (/wheel|motor|servo|belt|pinion|shaft|pulley|horn|kit:base/.test(o.name) && powered.push(`${label}: ${o.name} on the head`)));
              const bay = bays[i];
              const under = meshesOf(root).filter((m) => { for (let p: THREE.Object3D | null = m; p; p = p.parent) if (p === head) return false; return true; });
              if (!bay) {
                bare++;
                if (under.some((m) => m.name !== 'bb-kit:race')) powered.push(`${label}: parts and no bay`);
                return;
              }
              const v = new THREE.Vector3();
              if (under.filter((m) => m.name === (detail === 'low' ? 'bb-defl-wheel' : 'bb-turret-flywheel')).length === 1) wheels++;
              for (const m of under) {
                if (m.name === 'bb-kit:race') continue;
                const rod = m.name.startsWith('bb-kit:tilt-rod');
                const flat = m.name.includes('pinion');
                const pos = m.geometry.getAttribute('position');
                let [top, off] = [-Infinity, 0];
                const M = inv.clone().multiply(m.matrixWorld);
                for (let k = 0; k < pos.count; k++) {
                  v.fromBufferAttribute(pos as THREE.BufferAttribute, k).applyMatrix4(M);
                  top = Math.max(top, v.z);
                  if (!flat && !rod) off = Math.max(off, Math.min(...bay.boxes.map((b) => Math.max(b.x0 - v.x, v.x - b.x1, b.y0 - v.y, v.y - b.y1, b.z0 - v.z, v.z - b.z1 - 0.2))));
                }
                // a pinion lies flat on the deck, flush with its ring, and a fixed one's plain pushrod goes up to the plate
                if (!rod && top > deck + (flat ? BB_DEFL_MAIN_Z[1] + 0.1 : 0.03)) powered.push(`${label}: ${m.name} ${(top - deck).toFixed(2)} over the deck`);
                if (off > 0.08) outside.push(`${label}: ${m.name} ${off.toFixed(2)} outside its bay`);
              }
            });
            disposeRobotGroup(g);
          }
    check(`robot/deflector: nothing on the head is a wheel, motor, servo or belt, and nothing powered stands above the upper deck (${heads} heads, Low and High)`, powered.length === 0 && heads === 84, [...new Set(powered)].slice(0, 6).join('; '));
    check(`robot/deflector: its wheel, motor and servos stay inside the boxes the body leaves for them (${wheels} wheels, ${bare} heads with no room for one)`, outside.length === 0 && wheels + bare === heads && bare < heads * 0.2, [...new Set(outside)].slice(0, 6).join('; ') || `${wheels} + ${bare} of ${heads}`);

    // ── (2) to (4) ──
    const moving: string[] = [];
    const teeth: string[] = [];
    const path: string[] = [];
    const reach: string[] = [];
    let poses = 0;
    for (const [kind, mount] of [['twinturret', 'left'], ['fixed', 'back']]) {
      const spec = mk(kind, mount);
      const g = buildRobotGroup(spec, 1, 'red', 'high');
      rootsOf(g).forEach((root, which) => {
        const label = kind === 'fixed' ? 'fixed' : which ? 'NECTAR' : 'POLLEN';
        const H = bbHead(which as 0 | 1);
        const R = H.elemR;
        const head = root.userData.head as THREE.Object3D;
        const axle = root.userData.axle as THREE.Object3D;
        const pitch = root.userData.pitch as THREE.Object3D;
        const plate = head.getObjectByName('bb-deflector')!;
        const bay = bbDeflectorBays(spec)[which]!;
        const by = (n: string): THREE.Object3D | undefined => root.getObjectByName(n);
        const links = ['bb-kit:tilt-link', 'bb-kit:tilt-rod', 'bb-kit:tilt-horn'].flatMap((n) => by(n) ?? []);
        const ring = by('bb-kit:tilt-ring');
        const pins = ['bb-kit:turret-pinion', 'bb-kit:tilt-pinion'].flatMap((n) => by(n) ?? []);
        const G = bbDeflectorRing(which as 0 | 1, spec);
        for (let deg = 20; deg <= 80; deg += 5) {
          poses++;
          if (kind !== 'fixed') head.rotation.z = deg * 0.137;
          poseHood(pitch, deg * DEG);
          g.updateMatrixWorld(true);
          const frame = head.matrixWorld.clone().invert();
          const hinge = { x: plate.position.x + axle.position.x, z: plate.position.z + axle.position.z };
          const apart = (list: readonly THREE.Object3D[]): THREE.Object3D[] => {
            const out: THREE.Object3D[] = [];
            const walk = (o: THREE.Object3D): void => {
              if (list.includes(o)) return;
              if ((o as THREE.Mesh).isMesh) out.push(o);
              for (const c of o.children) if (!(o as THREE.Mesh).isMesh) walk(c);
            };
            walk(root);
            return out;
          };
          const still = trisOf(apart([plate, ...links, ...(ring ? [ring] : []), ...pins]), frame);
          const P = trisOf([plate], frame);
          for (const c of cuts(P, still, (at) => Math.hypot(at[0] - hinge.x, at[2] - hinge.z) < 0.35)) moving.push(`${label} ${deg}°: ${c}`);
          const L = trisOf(links, frame);
          const joint = new THREE.Vector3();
          // a link touches only what it is pinned to: the plate's lug, and the ring's pin or the servo's shaft
          for (const c of cuts(L, still, (_at, _a, b) => b === 'bb-kit:tilt-servo')) moving.push(`${label} ${deg}°: ${c}`);
          for (const l of links) {
            if (l.name === 'bb-kit:tilt-horn') continue;
            const bar = l.children[0] as THREE.Mesh;
            bar.geometry.computeBoundingBox();
            joint.set(0, 0, bar.geometry.boundingBox!.max.z - 0.14).applyMatrix4(bar.matrixWorld).applyMatrix4(frame);
            let d = Infinity;
            const T = new THREE.Triangle();
            for (let i = 0; i < P.n; i++) {
              const o = i * 9;
              T.a.set(P.p[o], P.p[o + 1], P.p[o + 2]);
              T.b.set(P.p[o + 3], P.p[o + 4], P.p[o + 5]);
              T.c.set(P.p[o + 6], P.p[o + 7], P.p[o + 8]);
              d = Math.min(d, near(joint.x, joint.y, joint.z, T));
            }
            if (d > 0.16) reach.push(`${label} ${deg}°: ${l.name} ends ${d.toFixed(2)} short of the plate`);
          }
          if (ring) {
            const O = trisOf([ring], frame);
            for (const c of cuts(O, still, () => false)) moving.push(`${label} ${deg}°: ${c}`);
            pins.forEach((pin, k) => {
              const T = trisOf([pin], frame);
              const gear = k ? O : trisOf([by('bb-defl-ring')!], frame);
              for (const c of cuts(T, gear, () => false)) teeth.push(`${label} ${deg}°: ${c}`);
              for (const c of cuts(T, trisOf([head], frame), () => false)) teeth.push(`${label} ${deg}°: ${c}`);
              const at = pin.position.clone().applyMatrix4(root.matrixWorld).applyMatrix4(frame);
              const [n, m] = [k ? bay.tiltDrive!.n : bay.yawDrive!.n, (2 * G.rp) / G.n];
              let d = Infinity;
              for (let i = 0; i < gear.n * 3; i++) d = Math.min(d, Math.hypot(gear.p[i * 3] - at.x, gear.p[i * 3 + 1] - at.y));
              if (d > (n * m) / 2 + 0.9 * m - 0.05) teeth.push(`${label} ${deg}°: ${pin.name} is out of mesh by ${(d - (n * m) / 2 - 0.9 * m).toFixed(3)}`);
            });
          }
          if (deg < 30) continue; // the plate's own range (`bbDeflectorHinge`)
          // (4) from the feed's end up the bore to the exit ray, then along it
          const th = deg * DEG;
          const up = BB_TURRET_AXLE_Z - BB_DECK_Z;
          const t = (-H.pathR + H.pathR * Math.sin(th)) / Math.cos(th);
          const zt = up + H.pathR * Math.cos(th) + t * Math.sin(th);
          const way: [number, number][] = [];
          for (let z = bay.entry.z - bbUpperDeckZ(spec); z < zt; z += 0.25) way.push([0, z]);
          for (let s = 0; s < 6; s += 0.25) way.push([s * Math.cos(th), zt + s * Math.sin(th)]);
          const T = new THREE.Triangle();
          for (const S of [P, still, L, ...(ring ? [trisOf([ring, ...pins], frame)] : [])])
            for (let i = 0; i < S.n; i++) {
              const o = i * 9;
              T.a.set(S.p[o], S.p[o + 1], S.p[o + 2]);
              T.b.set(S.p[o + 3], S.p[o + 4], S.p[o + 5]);
              T.c.set(S.p[o + 6], S.p[o + 7], S.p[o + 8]);
              // the wheel presses it by the compression, and the plate is off the exact line by up to a quarter of it
              const give = S.names[i] === 'bb-turret-flywheel' ? 0.36 : /^bb-defl-plate/.test(S.names[i]) ? 0.24 * R : 0.06;
              for (const [x, z] of way) {
                const d = near(x, 0, z, T);
                if (d < R - give) {
                  path.push(`${label} ${deg}°: ${S.names[i]} ${(R - d).toFixed(2)} into it at ${x.toFixed(1)}, ${z.toFixed(1)}`);
                  break;
                }
              }
            }
        }
      });
      disposeRobotGroup(g);
    }
    check(`robot/deflector: the plate, its link and the tilt ring cut nothing from 20° to 80° (${poses} poses)`, moving.length === 0 && poses === 39, [...new Set(moving)].slice(0, 6).join('; '));
    check('robot/deflector: the link and the pushrod reach the plate at every angle', reach.length === 0, reach.slice(0, 6).join('; '));
    check('robot/deflector: both pinions stay in mesh with their rings at every heading and tilt, and clear the head', teeth.length === 0, [...new Set(teeth)].slice(0, 6).join('; '));
    check('robot/deflector: a POLLEN and a NECTAR run from the feed\'s end up past the wheel, off the plate and away, 30° to 80°', path.length === 0, [...new Set(path)].slice(0, 6).join('; '));

    // ── (5) ──
    const intake: string[] = [];
    let [builds, faced, n] = [0, 0, 0];
    const boxOf = (m: THREE.Object3D): THREE.Box3 => new THREE.Box3().setFromObject(m, true);
    for (const intakeMount of ['front', 'back', 'side', 'frontback'])
      for (const [kind, feed, reject] of [['sweeper', 'pollen', ''], ['sweeper', 'mixed', 'bar'], ['siderollers', 'mixed', ''], ['ramp', 'mixed', '']])
        for (const [launcher, mount] of [['turret', 'center'], ['turret', 'front'], ['turret', 'left'], ['twinturret', 'left'], ['fixed', 'front'], ['fixed', 'back']]) {
          const [length, width] = [[13.5, 14.5], [15, 17], [18, 18]][n % 3];
          const spec = mk(launcher, mount, { length, width, heightIn: n++ % 4 ? 16 : 14, intakeMount, bbMech: { launcher: { kind: launcher, mount, mount2: 'right', hoodDeg: 60 }, lift: null, intake: { kind, feed, ...(reject ? { reject } : {}) } } });
          if (!bbDeflectorBays(spec).some(Boolean)) continue;
          builds++;
          const g = buildRobotGroup(spec, 1, 'red', n % 5 ? 'high' : 'low');
          g.updateMatrixWorld(true);
          // what hangs under the deck; a head over a mouth is every launcher's, and `intakeClear.ts`'s
          const own = rootsOf(g).flatMap((r) => { const h = r.userData.head as THREE.Object3D; h.removeFromParent(); return meshesOf(r); });
          const around = own.reduce((b, m) => b.union(boxOf(m)), new THREE.Box3());
          const Own = trisOf(own, new THREE.Matrix4());
          const stages = g.userData.intakeStages as BbIntakeStage[];
          const ramps = (g.userData.rampPivots as THREE.Object3D[] | undefined) ?? [];
          const parts: THREE.Mesh[] = [];
          g.traverse((o) => void (/^robot:intake:[a-z]+$/.test(o.name) && parts.push(...meshesOf(o))));
          for (const r of ramps) parts.push(...meshesOf(r));
          for (let i = 0; i <= 8; i++) {
            const k = i / 8;
            for (const q of stages) {
              q.node.rotation.y = i === 1 ? -q.lay.lift : -q.lay.fold * k;
              if (q.bar) q.bar.node.rotation.y = q.bar.up + (q.bar.down - q.bar.up) * k;
            }
            for (const r of ramps) r.rotation.y = (r.userData.lean as number) + (Math.PI / 2 + BB_RAMP_ANGLE - (r.userData.lean as number)) * k;
            g.updateMatrixWorld(true);
            const close = [...new Set(parts)].filter((m) => boxOf(m).intersectsBox(around));
            if (!close.length) continue;
            faced++;
            for (const c of cuts(trisOf(close, new THREE.Matrix4()), Own, () => false)) intake.push(`${spec.length}x${spec.width}x${spec.heightIn} ${intakeMount} ${kind} ${launcher}@${mount} ${i}/8: ${c}`);
          }
          disposeRobotGroup(g);
        }
    check(`robot/deflector: no intake crosses its wheel, motor, servos or plates, down, floated or folding, its second stage, ramp and bar included (${builds} builds, ${faced} poses close to one)`, intake.length === 0 && builds > 60 && faced > 20, `${intake.length}: ${[...new Set(intake)].slice(0, 8).join('; ')}`);
  } finally {
    if (!hadDoc) delete (globalThis as { document?: unknown }).document;
  }
}
