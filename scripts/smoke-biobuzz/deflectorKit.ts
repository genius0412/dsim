/**
 * THE DEFLECTOR, MEASURED, part of the RENDER lane:
 *  (1) nothing on its head is a wheel, motor, servo or belt, and nothing powered is drawn at all: the wheel,
 *      its motors and what tilts the plate are under the top panel, Low and High, turret and fixed;
 *  (2) the plate moves through its travel without cutting anything, and hangs on its pins in both uprights;
 *  (3) an element's path is clear from the bore, off the plate and away.
 */
import * as THREE from 'three';
import type { RobotSpec } from '../../src/types';
import { coerceBiobuzzSpec } from '../../src/games/biobuzz/robotConfig';
import { BB_DEFAULT_SPEC } from '../../src/games/biobuzz/coerce';
import { BB_DECK_Z, BB_TURRET_AXLE_Z, bbHead } from '../../src/games/biobuzz/config';
import { buildRobotGroup, disposeRobotGroup, poseHood } from '../../src/games/biobuzz/scene/renderRobots';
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
  try {
    // ── (1) ──
    const powered: string[] = [];
    let heads = 0;
    for (const detail of ['low', 'high'] as const)
      for (const heightIn of [14, 16, 18])
        for (const intakeMount of ['front', 'side'])
          for (const [kind, mount] of [['turret', 'center'], ['turret', 'back'], ['turret', 'left'], ['twinturret', 'left'], ['fixed', 'front'], ['fixed', 'back']]) {
            const g = buildRobotGroup(mk(kind, mount, { heightIn, intakeMount }), 1, 'red', detail);
            for (const root of rootsOf(g)) {
              heads++;
              root.traverse((o) => void (/wheel|motor|servo|belt|pinion|gear|shaft|pulley|horn|rod|kit:(?!held)/.test(o.name) && powered.push(`${detail} ${kind}@${mount} ${intakeMount} ${heightIn}: ${o.name}`)));
            }
            disposeRobotGroup(g);
          }
    check(`robot/deflector: nothing on the head is a wheel, motor, servo or belt, and nothing powered is drawn over the top panel (${heads} heads, Low and High)`, powered.length === 0 && heads === 84, [...new Set(powered)].slice(0, 6).join('; '));

    // ── (2) and (3) ──
    const moving: string[] = [];
    const path: string[] = [];
    const held: string[] = [];
    let poses = 0;
    for (const detail of ['low', 'high'] as const) for (const [kind, mount] of [['twinturret', 'left'], ['fixed', 'back']]) {
      const g = buildRobotGroup(mk(kind, mount), 1, 'red', detail);
      rootsOf(g).forEach((root, which) => {
        const label = `${detail} ${kind === 'fixed' ? 'fixed' : which ? 'NECTAR' : 'POLLEN'}`;
        const H = bbHead(which as 0 | 1);
        const R = H.elemR;
        const head = root.userData.head as THREE.Object3D;
        const axle = root.userData.axle as THREE.Object3D;
        const pitch = root.userData.pitch as THREE.Object3D;
        const plate = head.getObjectByName('bb-deflector')!;
        const still = head.children.flatMap((o) => (o === axle ? [] : [o])).concat(axle.children.filter((o) => o !== pitch && o !== plate));
        for (let deg = 30; deg <= 80; deg += 5) {
          poses++;
          if (kind !== 'fixed') head.rotation.z = deg * 0.137;
          poseHood(pitch, deg * DEG);
          g.updateMatrixWorld(true);
          const frame = head.matrixWorld.clone().invert();
          const hinge = plate.getWorldPosition(new THREE.Vector3()).applyMatrix4(frame);
          const S = trisOf(still, frame);
          const P = trisOf([plate], frame);
          // the plate's pins run in the uprights
          for (const c of cuts(P, S, (at) => Math.hypot(at[0] - hinge.x, at[2] - hinge.z) < 0.35)) moving.push(`${label} ${deg}°: ${c}`);
          const T = new THREE.Triangle();
          // each pin is a round one that spans its upright, and the upright has metal round it
          for (const side of [1, -1]) {
            let [lo, hi, rib] = [Infinity, -Infinity, 0];
            for (let i = 0; i < P.n * 3; i++) if (P.names[Math.floor(i / 3)] === 'bb-defl-pin' && side * P.p[i * 3 + 1] > 0) [lo, hi] = [Math.min(lo, side * P.p[i * 3 + 1]), Math.max(hi, side * P.p[i * 3 + 1])];
            for (let i = 0; i < S.n * 3; i++) if (S.names[Math.floor(i / 3)] === 'bb-defl-rib' && side * S.p[i * 3 + 1] > 0 && Math.hypot(S.p[i * 3] - hinge.x, S.p[i * 3 + 2] - hinge.z) < 0.75) rib = Math.max(rib, side * S.p[i * 3 + 1]);
            if (!(rib > R && lo < R + 0.05 && hi > rib)) held.push(`${label} ${deg}°: a pin from ${lo.toFixed(2)} to ${hi.toFixed(2)}, its upright out to ${rib.toFixed(2)}`);
          }
          // (3) from the bore up to the exit ray, then along it
          const th = deg * DEG;
          const t = (-H.pathR + H.pathR * Math.sin(th)) / Math.cos(th);
          const zt = BB_TURRET_AXLE_Z - BB_DECK_Z + H.pathR * Math.cos(th) + t * Math.sin(th);
          const way: [number, number][] = [];
          for (let z = 0; z < zt; z += 0.25) way.push([0, z]);
          for (let s = 0; s < 6; s += 0.25) way.push([s * Math.cos(th), zt + s * Math.sin(th)]);
          for (const Q of [P, S])
            for (let i = 0; i < Q.n; i++) {
              T.a.fromArray(Q.p, i * 9);
              T.b.fromArray(Q.p, i * 9 + 3);
              T.c.fromArray(Q.p, i * 9 + 6);
              for (const [x, z] of way) {
                const q = near(x, 0, z, T);
                if (q < R - 0.06) {
                  path.push(`${label} ${deg}°: ${Q.names[i]} ${(R - q).toFixed(2)} into it at ${x.toFixed(1)}, ${z.toFixed(1)}`);
                  break;
                }
              }
            }
        }
      });
      disposeRobotGroup(g);
    }
    check(`robot/deflector: the plate cuts nothing from 30° to 80° (${poses} poses)`, moving.length === 0 && poses === 66, `${poses}; ${[...new Set(moving)].slice(0, 6).join('; ')}`);
    check('robot/deflector: a pin a side goes from the plate out through its upright at every angle', held.length === 0, held.slice(0, 6).join('; '));
    check('robot/deflector: a POLLEN and a NECTAR run up the bore, off the plate and away, 30° to 80°', path.length === 0, [...new Set(path)].slice(0, 6).join('; '));
  } finally {
    if (!hadDoc) delete (globalThis as { document?: unknown }).document;
  }
}
