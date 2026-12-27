/**
 * EVERY HOOD, MEASURED AS THE SURFACE AN ELEMENT RUNS ON, part of the RENDER lane: every launcher style, on
 * a POLLEN turret, a NECTAR one and a fixed shooter, Low and High, at 30, 45, 60 and 80 degrees. An element
 * is moved up the feed, round and out in tenths of an inch, and at each place its distance to the guide, the
 * wheel and everything else on the head is measured:
 *  (1) the gap between the wheel and the guide is right for the element and the same all along the arc;
 *  (2) the guide goes on from the turntable to the lip, with no step and no hole over a stated size;
 *  (3) nothing but the wheel and the guide touches the element, and the guide only by a hair;
 *  (4) the guide's last touch faces square across the shot;
 *  (5) a deflector's plate touches the element where it turns, at the angle that turns it into the shot;
 *  (6) a topspin wheel does not move with the guide, and its axle is in both of the plates that stand on the turntable;
 *  (7) one launcher for both sizes is the NECTAR's head, lined in to a POLLEN's size.
 */
import * as THREE from 'three';
import type { RobotSpec, SandboxShot } from '../../src/types';
import { coerceBiobuzzSpec } from '../../src/games/biobuzz/robotConfig';
import { BB_DEFAULT_SPEC } from '../../src/games/biobuzz/coerce';
import { BB_DECK_Z, BB_FLYWHEEL_R, BB_HOOD_COMPRESSION, BB_TURRET_AXLE_Z, bbHead } from '../../src/games/biobuzz/config';
import { buildRobotGroup, disposeRobotGroup, poseHood } from '../../src/games/biobuzz/scene/renderRobots';
import { bbHeadSize } from '../../src/games/biobuzz/mechs';
import { bbMuzzleLocal, bbMuzzleOf } from '../../src/games/biobuzz/robot';
import { elementWay, trisOf, type Tris } from './shooterKit';

type Check = (name: string, ok: boolean, detail?: string) => void;

const DEG = Math.PI / 180;
const STEP = 0.1;
/** what guides the element, by style */
const GUIDE: Record<SandboxShot, RegExp> = {
  backspin: /^bb-turret-(hood|hood-leaf|guide)$/,
  flat: /^bb-(turret-(guide|throat)|shot-roller)$/,
  topspin: /^bb-turret-(hood|guide)$/,
  deflector: /^bb-defl-(plate|rib|chute)$/,
};
/** how far an element may be off the guide, or into it; the biggest change from one place to the next */
const LIMIT = {
  /** from 45° up, and at 30°, where the sheet has left the guide */
  slack: { high: 0.16, low: 0.2 },
  into: 0.1,
  step: 0.06,
};

/** the nearest thing of `T` to each point of `way`, in the plane y = 0: distance and place */
function nearest(T: Tris, way: readonly (readonly [number, number])[], want: RegExp, reach: number): { d: number; at: THREE.Vector3; name: string }[] {
  const out = way.map(() => ({ d: Infinity, at: new THREE.Vector3(), name: '' }));
  const tri = new THREE.Triangle();
  const [p, q, mid] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < T.n; i++) {
    if (!want.test(T.names[i])) continue;
    tri.a.fromArray(T.p, i * 9);
    tri.b.fromArray(T.p, i * 9 + 3);
    tri.c.fromArray(T.p, i * 9 + 6);
    tri.getMidpoint(mid);
    const r = Math.max(mid.distanceTo(tri.a), mid.distanceTo(tri.b), mid.distanceTo(tri.c));
    way.forEach(([x, z], k) => {
      p.set(x, 0, z);
      if (mid.distanceTo(p) - r > Math.min(reach, out[k].d)) return;
      tri.closestPointToPoint(p, q);
      const d = q.distanceTo(p);
      if (d < out[k].d) {
        out[k].d = d;
        out[k].at.copy(q);
        out[k].name = T.names[i];
      }
    });
  }
  return out;
}

export function hoodChecks(check: Check): void {
  const hadDoc = 'document' in globalThis;
  const stubCtx = new Proxy({}, { get: () => () => ({ addColorStop(): void {}, width: 10 }) });
  if (!hadDoc) (globalThis as { document?: unknown }).document = { createElement: () => ({ width: 0, height: 0, getContext: () => stubCtx, style: {} }) };
  const mk = (shot: SandboxShot, kind: string): RobotSpec => coerceBiobuzzSpec({ ...BB_DEFAULT_SPEC, sandbox: { shot, ...(shot === 'flat' ? { hood: { min: 30, max: 80 } } : {}) }, bbMech: { launcher: { kind, mount: kind === 'fixed' ? 'back' : 'left', mount2: 'right', hoodDeg: 60 }, lift: null, intake: { kind: 'sweeper' } } } as RobotSpec);
  const bad: Record<'gap' | 'slack' | 'step' | 'tube' | 'exit' | 'axle' | 'touch', string[]> = { touch: [], gap: [], slack: [], step: [], tube: [], exit: [], axle: [] };
  const seen: string[] = [];
  let poses = 0;
  try {
    for (const shot of ['backspin', 'flat', 'topspin', 'deflector'] as SandboxShot[])
      for (const detail of ['low', 'high'] as const) {
        const most = { slack: 0, low: 0, into: 0, step: 0, exit: 0, gap: [Infinity, -Infinity] };
        for (const kind of ['twinturret', 'fixed']) {
          const g = buildRobotGroup(mk(shot, kind), 1, 'red', detail);
          g.children.filter((o) => o.name === 'bb-turret' || o.name === 'bb-fixed-shooter').forEach((root, which) => {
            const H = bbHead(which as 0 | 1);
            const R = H.elemR;
            const head = root.userData.head as THREE.Object3D;
            const axle = root.userData.axle as THREE.Object3D;
            const pitch = root.userData.pitch as THREE.Object3D;
            for (const deg of shot === 'topspin' ? [50, 60, 70, 80] : [30, 45, 60, 80]) {
              poses++;
              const label = `${shot} ${detail} ${kind === 'fixed' ? 'fixed' : which ? 'NECTAR' : 'POLLEN'} ${deg}°`;
              const th = deg * DEG;
              poseHood(pitch, th);
              g.updateMatrixWorld(true);
              const T = trisOf([head], axle.matrixWorld.clone().invert());
              // the way, and how much of it the guide has to be there for
              const way: [number, number][] = [];
              let held = 0;
              let bend = 0;
              if (shot === 'deflector') {
                const t = (-H.pathR + H.pathR * Math.sin(th)) / Math.cos(th);
                const zt = H.pathR * Math.cos(th) + t * Math.sin(th);
                for (let z = BB_DECK_Z - BB_TURRET_AXLE_Z + 0.6; z < zt - 0.01; z += STEP) way.push([-H.pathR, z]);
                way.push([-H.pathR, zt]);
                bend = way.length;
                held = way.length;
                for (let s = 0; s < 5; s += STEP) way.push([-H.pathR + s * Math.cos(th), zt + s * Math.sin(th)]);
              } else {
                const w = elementWay(H, shot === 'topspin', th, STEP);
                way.push(...w.way);
                [held, bend] = [w.held, w.bend];
              }

              // (3) what is in the element's way
              for (const [i, n] of nearest(T, way, /^(?!bb-(turret-(flywheel|belt)$))/, R).entries()) {
                const guide = GUIDE[shot].test(n.name) || /^bb-turret-(hood|hood-leaf|throat)$/.test(n.name);
                const into = R - n.d;
                if (guide) most.into = Math.max(most.into, into);
                if (into > (guide ? (shot === 'deflector' ? 0.12 * (R / 1.4) : LIMIT.into) : 0.02)) bad.tube.push(`${label}: ${n.name} ${into.toFixed(2)} into it at ${way[i].map((v) => v.toFixed(1))}`);
              }
              // (1), (2): the guide under it all the way
              const on = nearest(T, way.slice(0, held), GUIDE[shot], R + 2).map((n) => n.d - R);
              if (shot === 'deflector') {
                // up the chute, and against the plate where it turns: between them it is in the air. The plate
                // meets it there at the angle that turns straight up into the shot.
                const [m] = nearest(T, [way[held - 1]], /^bb-defl-plate$/, R + 2);
                const n = Math.atan2(way[held - 1][1] - m.at.z, way[held - 1][0] - m.at.x) / DEG;
                const tilt = Math.abs(n - (deg - 90) / 2);
                most.exit = Math.max(most.exit, tilt);
                if (Math.abs(m.d - R) > 0.01 || tilt > 0.1) bad.touch.push(`${label}: ${(m.d - R).toFixed(3)} off the plate where it turns, ${tilt.toFixed(1)}° from square`);
                const top = on.findIndex((s) => s > 0.1);
                const last = on[held - 1];
                const air = (top < 0 ? 0 : held - top) * STEP;
                if (Math.abs(last) > 0.13 * (R / 1.4) || air > 2.4 * (R / 1.4)) bad.slack.push(`${label}: ${last.toFixed(2)} off the plate, ${air.toFixed(1)} in the air`);
                most.slack = Math.max(most.slack, Math.abs(last));
              } else {
                const worst = Math.max(...on);
                const key = deg < 45 ? 'low' : 'slack';
                most[key] = Math.max(most[key], worst);
                if (worst > (deg < 45 ? LIMIT.slack.low : LIMIT.slack.high)) bad.slack.push(`${label}: a hole, the guide is ${worst.toFixed(3)} off at ${way[on.indexOf(worst)].map((v) => v.toFixed(1))}`);
                for (let i = 1; i < on.length; i++) {
                  const s = Math.abs(on[i] - on[i - 1]);
                  most.step = Math.max(most.step, s);
                  if (s > LIMIT.step) bad.step.push(`${label}: a step of ${s.toFixed(2)} at ${way[i].map((v) => v.toFixed(1))}`);
                }
                // the wheel's gap, where the element is on the arc
                const gaps: number[] = [];
                const want = 2 * R - BB_HOOD_COMPRESSION;
                for (let i = bend; i < held; i++) gaps.push(on[i] + R + H.pathR - BB_FLYWHEEL_R);
                for (const v of gaps) {
                  most.gap = [Math.min(most.gap[0], v - want), Math.max(most.gap[1], v - want)];
                  if (v < want - 0.03 || v > want + (deg < 45 ? LIMIT.slack.low : LIMIT.slack.high)) bad.gap.push(`${label}: ${v.toFixed(3)} for ${want.toFixed(2)}`);
                }
                // and the wheel does press it, by the compression
                const press = R - Math.min(...nearest(T, way, /^bb-turret-flywheel$/, R + 1).map((n) => n.d));
                if (press < BB_HOOD_COMPRESSION - 0.08 || press > BB_HOOD_COMPRESSION + 0.01) bad.gap.push(`${label}: pressed ${press.toFixed(3)}`);
                // (4) its last touch, square to the shot
                const last = nearest(T, [way[held - 1]], GUIDE[shot], R + 2)[0].at;
                const [dx, dz] = [last.x - way[held - 1][0], last.z - way[held - 1][1]];
                const off = Math.abs(Math.asin((dx * Math.cos(th) + dz * Math.sin(th)) / Math.hypot(dx, dz))) / DEG;
                most.exit = Math.max(most.exit, off);
                // the first of three counter rollers can only stand its own radius behind the lip
                if (off > (shot === 'flat' ? 13 : 2)) bad.exit.push(`${label}: ${off.toFixed(1)}°`);
              }

              // (6)
              if (shot === 'topspin') {
                const w = axle.worldToLocal(root.getObjectByName('bb-turret-flywheel')!.getWorldPosition(new THREE.Vector3()));
                const z0 = elementWay(H, true, th, STEP).z0;
                for (const s of [1, -1]) {
                  // metal of that plate all round the shaft, its foot, and how far out the shaft comes
                  let [foot, y1, shaft] = [Infinity, -Infinity, -Infinity];
                  const ways = new Set<number>();
                  const tri = new THREE.Triangle();
                  const [p, q] = [new THREE.Vector3(), new THREE.Vector3()];
                  for (let i = 0; i < T.n; i++) {
                    const plate = T.names[i] === 'bb-turret-side-plate' && T.p[i * 9 + 1] * s > 0;
                    if (!plate && T.names[i] !== 'bb-turret-shaft') continue;
                    for (const k of [0, 3, 6]) {
                      const [x, y, z] = [T.p[i * 9 + k], T.p[i * 9 + k + 1] * s, T.p[i * 9 + k + 2]];
                      if (plate) [foot, y1] = [Math.min(foot, z), Math.max(y1, y)];
                      else if (Math.hypot(x, z) < 0.3) shaft = Math.max(shaft, y);
                    }
                    if (!plate) continue;
                    tri.a.fromArray(T.p, i * 9);
                    tri.b.fromArray(T.p, i * 9 + 3);
                    tri.c.fromArray(T.p, i * 9 + 6);
                    for (let j = 0; j < 12; j++) {
                      p.set(0.6 * Math.cos((j * Math.PI) / 6), tri.a.y, 0.6 * Math.sin((j * Math.PI) / 6));
                      if (tri.closestPointToPoint(p, q).distanceTo(p) < 0.02) ways.add(j);
                    }
                  }
                  if (Math.hypot(w.x, w.z) > 1e-6 || ways.size < 12 || Math.abs(foot - z0) > 0.02 || shaft < y1) bad.axle.push(`${label}: the wheel ${Math.hypot(w.x, w.z).toFixed(2)} off the plates' bearing, ${ways.size}/12 round it, foot ${foot.toFixed(2)} for ${z0.toFixed(2)}, shaft ${shaft.toFixed(2)} in ${y1.toFixed(2)}`);
                }
              }
            }
          });
          disposeRobotGroup(g);
        }
        const f = (v: number): string => v.toFixed(3);
        seen.push(shot === 'deflector' ? `${shot} ${detail}: plate ${f(most.slack)} off, ${f(most.into)} into it, ${most.exit.toFixed(2)}° from square` : `${shot} ${detail}: gap ${f(most.gap[0])}..+${f(most.gap[1])}, off ${f(most.slack)} (30°: ${f(most.low)}), into ${f(most.into)}, step ${f(most.step)}, exit ${most.exit.toFixed(1)}°`);
      }
    // (7) one launcher for both sizes: a NECTAR's head and muzzle, its hood lined in to a POLLEN's size
    const both: string[] = [];
    for (const detail of ['low', 'high'] as const)
      for (const kind of ['turret', 'fixed', 'twinturret'] as const)
        for (const feed of ['pollen', 'mixed'] as const) {
          const spec = coerceBiobuzzSpec({ ...BB_DEFAULT_SPEC, bbMech: { launcher: { kind, mount: kind === 'fixed' ? 'front' : kind === 'turret' ? 'center' : 'left', ...(kind === 'twinturret' ? { mount2: 'right' } : {}), hoodDeg: 60 }, lift: null, intake: { kind: 'sweeper', feed } } } as RobotSpec);
          const want = kind !== 'twinturret' && feed === 'mixed';
          const label = `${kind} ${feed} ${detail}`;
          const H = bbHead(want ? 1 : 0);
          const g = buildRobotGroup(spec, 1, 'red', detail);
          g.updateMatrixWorld(true);
          const root = g.children.find((o) => o.name === 'bb-turret' || o.name === 'bb-fixed-shooter')!;
          const axle = root.userData.axle as THREE.Object3D;
          const pads: THREE.Mesh[] = [];
          g.traverse((o) => void (o.name === 'bb-turret-liner' && pads.push(o as THREE.Mesh)));
          if (bbHeadSize(spec, 0) !== (want ? 1 : 0) || Math.abs(bbMuzzleOf(spec, 1, 0).z - bbMuzzleLocal(1, want ? 1 : 0).z) > 1e-9) both.push(`${label}: the wrong head or muzzle`);
          if (pads.length !== (want ? 1 : 0)) both.push(`${label}: ${pads.length} liners`);
          for (const pad of pads) {
            const at = pad.geometry.getAttribute('position');
            const [v, rs] = [new THREE.Vector3(), [] as number[]];
            for (let i = 0; i < at.count; i++) {
              axle.worldToLocal(pad.localToWorld(v.fromBufferAttribute(at, i)));
              rs.push(Math.hypot(v.x, v.z));
            }
            const [lo, hi] = [Math.min(...rs), Math.max(...rs)];
            // a facet's middle is nearer the wheel than its corners, by under a hundredth
            if (Math.abs(lo - bbHead(0).hoodR) > 0.01 || hi < H.hoodR || hi > H.hoodR + 0.07) both.push(`${label}: the liner runs ${lo.toFixed(3)} to ${hi.toFixed(3)}`);
          }
          disposeRobotGroup(g);
        }
    check("robot/hoods: one launcher that shoots both sizes is a NECTAR's head, its hood lined in to a POLLEN's, and no other head is", both.length === 0, both.join('; '));
    if (process.env.HOODS) console.log(seen.join('\n'));
    const show = (l: string[]): string => `${l.length}: ${l.slice(0, process.env.HOODS ? 40 : 6).join('; ')}`;
    check(`robot/hoods: the wheel and the guide are an element less the squeeze apart along the whole arc (${poses} heads: 4 styles, POLLEN, NECTAR and fixed, Low and High, 30° to 80°)`, bad.gap.length === 0 && poses === 96, show(bad.gap));
    check(`robot/hoods: the guide goes on from the turntable to the lip: never over ${LIMIT.slack.high} in off the element from 45° up, ${LIMIT.slack.low} at 30°`, bad.slack.length === 0, show(bad.slack));
    check(`robot/hoods: ...and no step in it is over ${LIMIT.step} in`, bad.step.length === 0, show(bad.step));
    check(`robot/hoods: nothing else is in the element's way, and the guide by no more than ${LIMIT.into} in`, bad.tube.length === 0, show(bad.tube));
    check('robot/hoods: the guide\'s last touch is square across the shot', bad.exit.length === 0, show(bad.exit));
    check('robot/hoods: an element on a deflector touches the plate where it turns, to 0.01 in, and the plate faces halfway between straight up and the shot', bad.touch.length === 0, show(bad.touch));
    check('robot/hoods: a topspin wheel stands still in both of the plates that stand on the turntable, at every angle of its guide', bad.axle.length === 0, show(bad.axle));
  } finally {
    if (!hadDoc) delete (globalThis as { document?: unknown }).document;
  }
}
