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
 *  (6) a topspin wheel's axle is carried in a plate either side, and those by two plates that stand on the
 *      turntable, and the four of them close the head from the side at every angle.
 */
import * as THREE from 'three';
import type { RobotSpec, SandboxShot } from '../../src/types';
import { coerceBiobuzzSpec } from '../../src/games/biobuzz/robotConfig';
import { BB_DEFAULT_SPEC } from '../../src/games/biobuzz/coerce';
import { BB_DECK_Z, BB_FLYWHEEL_R, BB_HOOD_COMPRESSION, BB_SIDE_PLATE_BOTTOM_Z, BB_TURRET_AXLE_Z, bbHead } from '../../src/games/biobuzz/config';
import { buildRobotGroup, disposeRobotGroup, poseHood } from '../../src/games/biobuzz/scene/renderRobots';
import { trisOf, type Tris } from './shooterKit';

type Check = (name: string, ok: boolean, detail?: string) => void;

const DEG = Math.PI / 180;
const STEP = 0.1;
/** what guides the element, by style */
const GUIDE: Record<SandboxShot, RegExp> = {
  backspin: /^bb-turret-(hood|hood-leaf|guide)$/,
  flat: /^bb-(turret-(guide|throat)|shot-roller)$/,
  topspin: /^bb-shot-guide$/,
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
  const bad: Record<'gap' | 'slack' | 'step' | 'tube' | 'exit' | 'axle' | 'touch' | 'box', string[]> = { touch: [], box: [], gap: [], slack: [], step: [], tube: [], exit: [], axle: [] };
  const seen: string[] = [];
  let poses = 0;
  try {
    for (const shot of ['backspin', 'flat', 'topspin', 'deflector'] as SandboxShot[])
      for (const detail of ['low', 'high'] as const) {
        const most = { slack: 0, low: 0, into: 0, step: 0, exit: 0, box: [0, 0], gap: [Infinity, -Infinity] };
        for (const kind of ['twinturret', 'fixed']) {
          const g = buildRobotGroup(mk(shot, kind), 1, 'red', detail);
          g.children.filter((o) => o.name === 'bb-turret' || o.name === 'bb-fixed-shooter').forEach((root, which) => {
            const H = bbHead(which as 0 | 1);
            const R = H.elemR;
            const head = root.userData.head as THREE.Object3D;
            const axle = root.userData.axle as THREE.Object3D;
            const pitch = root.userData.pitch as THREE.Object3D;
            for (const deg of [30, 45, 60, 80]) {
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
                for (let z = BB_SIDE_PLATE_BOTTOM_Z; z < 0; z += STEP) way.push([-H.pathR, z]);
                bend = way.length;
                const arc = 90 * DEG - th;
                const n = Math.max(1, Math.round((arc * H.pathR) / STEP));
                for (let i = 0; i <= n; i++) way.push([-H.pathR * Math.cos((arc * i) / n), H.pathR * Math.sin((arc * i) / n)]);
                held = way.length;
                for (let s = STEP; s < 5; s += STEP) way.push([-H.pathR * Math.sin(th) + s * Math.cos(th), H.pathR * Math.cos(th) + s * Math.sin(th)]);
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
                if (shot === 'topspin') {
                  const w = axle.worldToLocal(pitch.getObjectByName('bb-turret-flywheel')!.getWorldPosition(new THREE.Vector3()));
                  gaps.push(nearest(T, [[w.x, w.z]], GUIDE.topspin, 9)[0].d - BB_FLYWHEEL_R);
                } else for (let i = bend; i < held; i++) gaps.push(on[i] + R + H.pathR - BB_FLYWHEEL_R);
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
                const w = axle.worldToLocal(pitch.getObjectByName('bb-turret-flywheel')!.getWorldPosition(new THREE.Vector3()));
                /** the plates of `name` round the axis at `x, z`: their lateral range on side `s`, how many of
                 *  twelve ways out from it meet metal within `r`, and their lowest point */
                const round = (name: RegExp, x: number, z: number, s: number, r: number): { y0: number; y1: number; ways: number; foot: number } => {
                  const hit = new Set<number>();
                  let [y0, y1, foot] = [Infinity, -Infinity, Infinity];
                  const tri = new THREE.Triangle();
                  const q = new THREE.Vector3();
                  for (let i = 0; i < T.n; i++) {
                    if (!name.test(T.names[i]) || T.p[i * 9 + 1] * s < 0) continue;
                    for (const k of [0, 3, 6]) {
                      y0 = Math.min(y0, T.p[i * 9 + k + 1] * s);
                      y1 = Math.max(y1, T.p[i * 9 + k + 1] * s);
                      foot = Math.min(foot, T.p[i * 9 + k + 2]);
                    }
                    tri.a.fromArray(T.p, i * 9);
                    tri.b.fromArray(T.p, i * 9 + 3);
                    tri.c.fromArray(T.p, i * 9 + 6);
                    for (let j = 0; j < 12; j++) {
                      const p = new THREE.Vector3(x + r * Math.cos((j * Math.PI) / 6), tri.a.y, z + r * Math.sin((j * Math.PI) / 6));
                      if (tri.closestPointToPoint(p, q).distanceTo(p) < 0.02) hit.add(j);
                    }
                  }
                  return { y0, y1, ways: hit.size, foot };
                };
                /** how far a shaft of `name` on the axis at `x, z` reaches to side `s` */
                const ends = (name: RegExp, x: number, z: number, s: number): number => {
                  let far = -Infinity;
                  for (let i = 0; i < T.n * 3; i++) if (name.test(T.names[Math.floor(i / 3)]) && Math.hypot(T.p[i * 3] - x, T.p[i * 3 + 2] - z) < 0.95) far = Math.max(far, T.p[i * 3 + 1] * s);
                  return far;
                };
                // its outline from the side: the ways out from the pivot to the wheel, between the turntable and it
                const plates: number[][] = [];
                for (let i = 0; i < T.n; i++) if (/^bb-(shot-arm|turret-side-plate)$/.test(T.names[i])) plates.push([0, 2, 3, 5, 6, 8].map((k) => T.p[i * 9 + k]));
                const covered = (x: number, z: number): boolean => plates.some(([ax, az, bx, bz, cx, cz]) => {
                  const [u, v, q] = [(bx - ax) * (z - az) - (bz - az) * (x - ax), (cx - bx) * (z - bz) - (cz - bz) * (x - bx), (ax - cx) * (z - cz) - (az - cz) * (x - cx)];
                  return (u >= 0 && v >= 0 && q >= 0) || (u <= 0 && v <= 0 && q <= 0);
                });
                let [open, all, out, rim] = [0, 0, 0, 0];
                const far = Math.hypot(w.x, w.z);
                const up = Math.atan2(w.z, w.x);
                for (let r = 1.2; r < far; r += 0.15) for (let a = up; a < Math.PI + Math.asin(Math.min(1, 1.5 / r)); a += 0.15 / r) {
                  // past the fixed plate's edge, only what is under the wheel's own cheek
                  if (r > far - 0.6 && a > up + 0.35) continue;
                  all++;
                  if (!covered(r * Math.cos(a), r * Math.sin(a))) open++;
                }
                for (let r = 0.1; r < BB_FLYWHEEL_R; r += 0.1) for (let a = 0; a < Math.PI * 2; a += 0.1 / r) {
                  rim++;
                  if (!covered(w.x + r * Math.cos(a), w.z + r * Math.sin(a))) out++;
                }
                // (High's plates are pocketed like every other head's, so its limit is on ribs, not on a hole: Low has the same outlines)
                if (open > all * (detail === 'high' ? 0.45 : 0.12) || out > rim * 0.2) bad.box.push(`${label}: ${((open / all) * 100).toFixed(0)}% open, ${((out / rim) * 100).toFixed(0)}% of the wheel outside`);
                most.box = [Math.max(most.box[0], open / all), Math.max(most.box[1], out / rim)];
                for (const s of [1, -1]) {
                  const arm = round(/^bb-shot-arm$/, w.x, w.z, s, 0.5);
                  const root = round(/^bb-shot-arm$/, 0, 0, s, 0.6);
                  const side = round(/^bb-turret-side-plate$/, 0, 0, s, 1.05);
                  const [a, b] = [ends(/^bb-shot-hub$/, w.x, w.z, s), ends(/^bb-(shot-hub|turret-shaft)$/, 0, 0, s)];
                  if (arm.ways < 12 || a < arm.y1) bad.axle.push(`${label}: its axle reaches ${a.toFixed(2)}, the plate ${arm.y1.toFixed(2)}, ${arm.ways}/12 round it`);
                  if (root.ways < 12 || side.ways < 8 || b < side.y1) bad.axle.push(`${label}: the pivot reaches ${b.toFixed(2)}, the fixed plate ${side.y1.toFixed(2)}, ${root.ways} and ${side.ways}/12 round it`);
                  if (Math.abs(side.foot - BB_SIDE_PLATE_BOTTOM_Z) > 0.02 || arm.y1 > side.y0) bad.axle.push(`${label}: the fixed plate's foot is at ${side.foot.toFixed(2)}`);
                }
              }
            }
          });
          disposeRobotGroup(g);
        }
        const f = (v: number): string => v.toFixed(3);
        seen.push(shot === 'deflector' ? `${shot} ${detail}: plate ${f(most.slack)} off, ${f(most.into)} into it, ${most.exit.toFixed(2)}° from square` : `${shot} ${detail}: gap ${f(most.gap[0])}..+${f(most.gap[1])}, off ${f(most.slack)} (30°: ${f(most.low)}), into ${f(most.into)}, step ${f(most.step)}, exit ${most.exit.toFixed(1)}°${shot === 'topspin' ? `, ${(most.box[0] * 100).toFixed(1)}% open, ${(most.box[1] * 100).toFixed(1)}% of the wheel outside` : ''}`);
      }
    if (process.env.HOODS) console.log(seen.join('\n'));
    const show = (l: string[]): string => `${l.length}: ${l.slice(0, process.env.HOODS ? 40 : 6).join('; ')}`;
    check(`robot/hoods: the wheel and the guide are an element less the squeeze apart along the whole arc (${poses} heads: 4 styles, POLLEN, NECTAR and fixed, Low and High, 30° to 80°)`, bad.gap.length === 0 && poses === 96, show(bad.gap));
    check(`robot/hoods: the guide goes on from the turntable to the lip: never over ${LIMIT.slack.high} in off the element from 45° up, ${LIMIT.slack.low} at 30°`, bad.slack.length === 0, show(bad.slack));
    check(`robot/hoods: ...and no step in it is over ${LIMIT.step} in`, bad.step.length === 0, show(bad.step));
    check(`robot/hoods: nothing else is in the element's way, and the guide by no more than ${LIMIT.into} in`, bad.tube.length === 0, show(bad.tube));
    check('robot/hoods: the guide\'s last touch is square across the shot', bad.exit.length === 0, show(bad.exit));
    check('robot/hoods: an element on a deflector touches the plate where it turns, to 0.01 in, and the plate faces halfway between straight up and the shot', bad.touch.length === 0, show(bad.touch));
    check('robot/hoods: a topspin head is one box from 30° to 80°: seen from the side there is no way through between the wheel and the turntable but the pockets in its plates, and the wheel is inside its cheeks', bad.box.length === 0, show(bad.box));
    check('robot/hoods: a topspin wheel\'s axle runs through a plate on both sides, and their pivot through two plates that stand on the turntable', bad.axle.length === 0, show(bad.axle));
  } finally {
    if (!hadDoc) delete (globalThis as { document?: unknown }).document;
  }
}
