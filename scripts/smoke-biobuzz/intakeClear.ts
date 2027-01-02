import { bbIntakeFolds, bbStagePose, bbStageTick } from '../../src/games/biobuzz/intakeStage';
import * as THREE from 'three';
import type { RobotSpec } from '../../src/types';
import { BB_DEFAULT_SPEC } from '../../src/games/biobuzz/coerce';
import { BB_HALF_X, BB_NECTAR_R, BB_POLLEN_R, bbIntakeReach, BB_SIDE_ROLLER_H, BB_SIDE_ROLLER_R } from '../../src/games/biobuzz/config';
import { coerceBiobuzzSpec } from '../../src/games/biobuzz/coerce';
import { BB_PRESET_LIST } from '../../src/games/biobuzz/presets';
import { bbMouthFrame } from '../../src/games/biobuzz/mounts';
import { bbHopperCap, bbHopperIsFull, bbMouths } from '../../src/games/biobuzz/robot';
import { createBiobuzzWorld } from '../../src/games/biobuzz/spawn';
import { rot } from '../../src/math';
import { bbIntakeLay, hingeAt, STAGE2_R, stageAt, stageFloat, stagePose, stowAt } from '../../src/games/biobuzz/scene/renderIntakeLay';
import { buildBiobuzzRobots, buildRobotGroup, poseRamp, poseStage, rampHinge, updateBiobuzzRobots, disposeRobotGroup, tubeStations, type BbIntakeStage } from '../../src/games/biobuzz/scene/renderRobots';
import { cmd, folding, mkWorld3d, mkWorld3dPair, run3d, setup, type Check } from './harness';



/**
 * ⚠️ **NOTHING ON THE INTAKE PASSES THROUGH ANYTHING, AT ANY POSE** (owner, 2026-12-25: "The intake
 * rollers also mesh with literally everything"). Measured on built robots, both levels, over every
 * mount, reach, kind, feed, size and launcher (`BB_INTAKE_FULL=1` for every combination; the lane cycles
 * the size and the launcher), with the stage down, floated, half way and folded:
 *  (1) every wheel's SWEPT cylinder is 0.07 in or more from every part that does not turn with it;
 *  (2) the stage crosses nothing that is bolted to the robot, and nor do the ramp and the NECTAR bar
 *      through their whole swing, nor does the ramp, its arms and what carries it, on the way to the start
 *      (owner, 2026-12-29: "The ramp goes into the robot"), nor the ramp the stage or the robot in 49 steps of
 *      the way down. In eighths they passed, and met in between: "doesnt the ramp fuse with the intake for a sec?";
 *  (3) a turret's head turned right round crosses no part of the intake, down or folded;
 *  (4) folded, the stage stands no further past the frame's face than its layout says (`out`), which is
 *      what the 18 in cube is measured with;
 *  (6) both stages rise together when the carriage is lifted (owner, 2026-12-26: "Only one intake stage is
 *      lifting up. Both should be.");
 *  (5) the wheels squeeze a POLLEN with the stage down, and a NECTAR at the pose it floats to.
 */
export function intakeClearanceChecks(check: Check): void {
  const hadDoc = 'document' in globalThis;
  const stubCtx = new Proxy({}, { get: () => () => ({ addColorStop(): void {}, width: 10 }) });
  if (!hadDoc) (globalThis as { document?: unknown }).document = { createElement: () => ({ width: 0, height: 0, getContext: () => stubCtx, style: {} }) };
  type Tri = Float64Array; // nine numbers
  const A = new THREE.Vector3();
  const BOX = new THREE.Box3();
  const P = new THREE.Vector3();
  const HIT = new THREE.Vector3();
  const tris = (m: THREE.Mesh, inv?: THREE.Matrix4): Tri[] => {
    const M = inv ? inv.clone().multiply(m.matrixWorld) : m.matrixWorld;
    const p = m.geometry.getAttribute('position');
    const ix = m.geometry.index;
    const out: Tri[] = [];
    for (let i = 0; i < (ix ? ix.count : p.count); i += 3) {
      const t = new Float64Array(9);
      for (let k = 0; k < 3; k++) A.fromBufferAttribute(p as THREE.BufferAttribute, ix ? ix.getX(i + k) : i + k).applyMatrix4(M).toArray(t, 3 * k);
      out.push(t);
    }
    return out;
  };
  /** is a point of the world on a shaft, in the bearing or pulley round it, where two parts do meet? */
  type Joint = (x: number, y: number, z: number) => boolean;
  /** does an edge of one triangle pass through the other? */
  const pierces = (e: Tri, t: Tri, joint: Joint): boolean => {
    for (let k = 0; k < 3; k++) {
      const a = 3 * k;
      const b = 3 * ((k + 1) % 3);
      const [dx, dy, dz] = [e[b] - e[a], e[b + 1] - e[a + 1], e[b + 2] - e[a + 2]];
      const [ux, uy, uz] = [t[3] - t[0], t[4] - t[1], t[5] - t[2]];
      const [vx, vy, vz] = [t[6] - t[0], t[7] - t[1], t[8] - t[2]];
      const [px, py, pz] = [dy * vz - dz * vy, dz * vx - dx * vz, dx * vy - dy * vx];
      const det = ux * px + uy * py + uz * pz;
      if (Math.abs(det) < 1e-9) continue;
      const [sx, sy, sz] = [e[a] - t[0], e[a + 1] - t[1], e[a + 2] - t[2]];
      const u = (sx * px + sy * py + sz * pz) / det;
      if (u < 0 || u > 1) continue;
      const [qx, qy, qz] = [sy * uz - sz * uy, sz * ux - sx * uz, sx * uy - sy * ux];
      const v = (dx * qx + dy * qy + dz * qz) / det;
      if (v < 0 || u + v > 1) continue;
      const w = (vx * qx + vy * qy + vz * qz) / det;
      if (w > 1e-4 && w < 1 - 1e-4 && !joint(e[a] + dx * w, e[a + 1] + dy * w, e[a + 2] + dz * w)) {
        HIT.set(e[a] + dx * w, e[a + 1] + dy * w, e[a + 2] + dz * w);
        return true;
      }
    }
    return false;
  };
  const boxOf = (t: Tri): number[] => [Math.min(t[0], t[3], t[6]), Math.max(t[0], t[3], t[6]), Math.min(t[1], t[4], t[7]), Math.max(t[1], t[4], t[7]), Math.min(t[2], t[5], t[8]), Math.max(t[2], t[5], t[8])];
  const apart = (a: number[], b: number[]): boolean => a[0] > b[1] || a[1] < b[0] || a[2] > b[3] || a[3] < b[2] || a[4] > b[5] || a[5] < b[4];
  const union = (bs: number[][]): number[] => bs.reduce((o, b) => o.map((v, i) => (i % 2 ? Math.max(v, b[i]) : Math.min(v, b[i]))), [1e9, -1e9, 1e9, -1e9, 1e9, -1e9]);
  interface Solid {
    name: string;
    t: Tri[];
    b: number[][];
    u: number[];
    /** its triangles by 0.75 in cell, built when first asked */
    grid?: Map<number, number[]>;
  }
  const CELL = 0.75;
  const cells = (b: number[], each: (k: number) => void): void => {
    for (let x = Math.floor(b[0] / CELL); x <= b[1] / CELL; x++) for (let y = Math.floor(b[2] / CELL); y <= b[3] / CELL; y++) for (let z = Math.floor(b[4] / CELL); z <= b[5] / CELL; z++) each((x + 128) * 65536 + (y + 128) * 256 + z + 128);
  };
  const crossing = (moving: THREE.Mesh[], fixed: Solid[], joint: Joint): string | null => {
    for (const m of moving) {
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      const B = BOX.copy(m.geometry.boundingBox!).applyMatrix4(m.matrixWorld);
      const mu = [B.min.x, B.max.x, B.min.y, B.max.y, B.min.z, B.max.z];
      const facing = fixed.filter((f) => !apart(mu, f.u));
      if (!facing.length) continue;
      const mt = tris(m);
      const mb = mt.map(boxOf);
      for (const f of facing) {
        if (!f.grid) {
          f.grid = new Map();
          f.b.forEach((b, i) => cells(b, (k) => void (f.grid!.get(k)?.push(i) ?? f.grid!.set(k, [i]))));
        }
        for (let i = 0; i < mt.length; i++) {
          if (apart(mb[i], f.u)) continue;
          let hit = false;
          cells(mb[i], (k) => {
            if (!hit) for (const j of f.grid!.get(k) ?? []) if (!apart(mb[i], f.b[j]) && (pierces(mt[i], f.t[j], joint) || pierces(f.t[j], mt[i], joint))) hit = true;
          });
          if (hit) return `${m.name || m.parent!.name} x ${f.name} (${HIT.toArray().map((v) => v.toFixed(1))})`;
        }
      }
    }
    return null;
  };
  const solid = (m: THREE.Mesh): Solid => {
    const t = tris(m);
    const b = t.map(boxOf);
    return { name: m.name || m.parent!.name || m.geometry.type, t, b, u: union(b) };
  };
  try {
    const full = !!process.env.BB_INTAKE_FULL;
    const cap = Number(process.env.BB_INTAKE_CAP ?? 1e9);
    const sizes = [[13.5, 14.5], [15, 17], [18, 18], [14, 13], [10, 10]];
    const launchers = [{ kind: 'turret', mount: 'center' }, { kind: 'turret', mount: 'front' }, { kind: 'twinturret', mount: 'left', mount2: 'right' }, { kind: 'fixed', mount: 'front' }, { kind: 'dumper', mount: 'back' }, { kind: 'twinturret', mount: 'backleft', mount2: 'frontright' }];
    let near: [number, string] = [1e9, 'nothing measured'];
    let loose = 0; // rubber outside the cylinders the clearance is measured from
    let past: [number, string] = [-1e9, 'nothing measured'];
    const crossed = { stage: [] as string[], swing: [] as string[], ramp: [] as string[], fuse: [] as string[], head: [] as string[] };
    const rise = [1e9, 1e9, 1e9, 1e9];
    const tall: number[][] = [];
    const held: string[] = [];
    let [lifts, onWay, falls] = [0, 0, 0];
    const squeeze: [number, number] = [1e9, -1e9];
    // `BB_INTAKE_FROM` starts the sample elsewhere in the grid, so a few runs cover much of it
    let [builds, swings, heads, folds, n] = [0, 0, 0, 0, Number(process.env.BB_INTAKE_FROM ?? 0)];
    const under = (o: THREE.Object3D, r: THREE.Object3D): boolean => {
      for (let q: THREE.Object3D | null = o; q; q = q.parent) if (q === r) return true;
      return false;
    };
    for (const intakeMount of ['front', 'back', 'side', 'frontback'])
      for (const intake of ['sloped', 'vector', 'triangle'])
        for (const [kind, feed, reject] of [['sweeper', 'pollen', ''], ['sweeper', 'mixed', ''], ['sweeper', 'mixed', 'bar'], ['siderollers', 'pollen', ''], ['siderollers', 'mixed', ''], ['ramp', 'pollen', ''], ['ramp', 'mixed', '']])
          for (const turn of [...(full ? Array.from({ length: 24 }, (_, i) => i) : [n++ * 7]), ...(intake === 'sloped' && (reject || kind === 'ramp') ? [-1] : []), ...(intake === 'sloped' && kind === 'ramp' ? [-2, -3] : [])]) {
            // the lane builds every second combination of the kinds, the other half at the next mount
            if (builds >= cap || (!full && turn >= 0 && n % 2)) continue;
            const at = full || turn < 0 ? turn : Math.floor(turn / 14) * 7;
            // -1: the smallest chassis with a twin turret's second head at the mouth's corner, the
            // nearest a head comes to a parked arm; every lane run builds it
            // -2: a bolted intake (`bbIntakeFolds`), which the smallest robot has at every mount. The rest ask to fold,
            // and are bolted on where what stands over the mouth never lets it fold. -3: an 18 in one, which always folds
            const [length, width] = at === -2 ? sizes[4] : at === -3 ? sizes[2] : at < 0 ? sizes[0] : sizes[at % 5];
            const launcher = at === -2 || at === -3 ? launchers[0] : at < 0 ? launchers[5] : launchers[at % 6];
            const spec = coerceBiobuzzSpec({ ...BB_DEFAULT_SPEC, length, width, heightIn: at % 5 === 1 ? 14 : 16, intake, intakeMount, bbMech: { launcher: { ...launcher, hoodDeg: 45 }, lift: null, intake: { kind, feed, ...(reject ? { reject } : {}), ...(at === -2 ? {} : { arm: 'folding' }) } } } as unknown as RobotSpec);
            const bolted = !bbIntakeFolds(spec);
            for (const detail of full ? (['low', 'high'] as const) : ([n % 3 ? 'high' : 'low'] as const)) {
              const what = `${detail} ${spec.length}x${spec.width}x${spec.heightIn} ${intake}/${intakeMount} ${feed} ${kind}${reject} ${launcher.kind}:${launcher.mount}`;
              const g = buildRobotGroup(spec, 1, 'red', detail);
              g.updateMatrixWorld(true);
              builds++;
              const meshes: THREE.Mesh[] = [];
              g.traverse((o) => void ((o as THREE.Mesh).isMesh && !(o as THREE.InstancedMesh).isInstancedMesh && meshes.push(o as THREE.Mesh)));
              const stages = g.userData.intakeStages as BbIntakeStage[];
              const ramps = (g.userData.rampPivots as THREE.Object3D[]) ?? [];
              const headNodes = (g.userData.turretHeads as THREE.Object3D[] | undefined) ?? [];
              const inHead = (m: THREE.Object3D): boolean => headNodes.some((h) => under(m, h));
              const inRamp = (m: THREE.Object3D): boolean => ramps.some((h) => under(m, h) || (!!h.userData.arm && under(m, h.userData.arm as THREE.Object3D)));
              const inStage = (m: THREE.Object3D): boolean => stages.some((q) => under(m, q.node) || (!!q.link && under(m, q.link)));
              // only what comes near a stage's own sweep, a triangle at a time
              const zone = stages.map((q) => new THREE.Box3().setFromCenterAndSize(q.node.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(16, 16, 16).add(new THREE.Vector3(q.lay.end ? 0 : 2 * q.lay.half, q.lay.end ? 2 * q.lay.half : 0, 0))));
              const close = (m: THREE.Mesh): boolean => {
                if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
                return zone.some((z) => z.intersectsBox(BOX.copy(m.geometry.boundingBox!).applyMatrix4(m.matrixWorld)));
              };
              const still = meshes.filter((m) => !inStage(m) && !inRamp(m) && !inHead(m) && close(m)).map(solid);
              /** the stages at `k` of their fold, floated `lift`, or lifted level to `full` of their stop */
              const pose = (k: number, lift = 0, full = 0): void => {
                for (const q of stages) {
                  const [fold, up] = stowAt(q.lay, k);
                  poseStage(q, fold, Math.max(up, Math.min(lift, q.lay.lift)), q.lay.lift * full);
                  if (q.bar) q.bar.node.rotation.y = q.bar.up + (q.bar.stow - q.bar.up) * k;
                }
                for (const p of ramps) poseRamp(p, k);
                g.updateMatrixWorld(true);
              };
              // the shaft a FLOWER ramp swings on, and the hinge of the arms that carry it up for the start
              const rampPins = (L: BbIntakeStage['lay']): [number, number][] => ramps.filter((p) => p.userData.lay === L).flatMap((p) => [[p.position.x, p.position.z], rampHinge(L)!]);
              const joint: Joint = (x, y, z) =>
                stages.some(({ node, lay: L }) => {
                  const f = node.parent!;
                  const v = P.set(x, y, z);
                  f.worldToLocal(v);
                  const [hx, hz] = hingeAt(L, node.userData.pose);
                  // the second stage's axle, where the links hold it, and the links' fixed end
                  if (Math.hypot(v.x - hx, v.z - hz) < 0.45 || Math.hypot(v.x - L.lx, v.z - L.lz) < 0.45 || rampPins(L).some(([rx, rz]) => Math.hypot(v.x - rx, v.z - rz) < 0.37)) return true;
                  const [ax, az] = stageAt(L, L.ax, L.az, node.userData.pose);
                  if (Math.hypot(v.x - ax, v.z - az) < 0.37) return true;
                  const [mx, mz] = L.mid ? stageAt(L, L.mid.x, L.mid.z, node.userData.pose) : [99, 99];
                  return Math.hypot(v.x - mx, v.z - mz) < 0.3;
                });
              const poses: [string, number, number, number][] = [['down', 0, 0, 0], ['floated', 0, 0.3, 0], ['lifting', 0, 0, 0.5], ['lifted', 0, 0, 1], ['half folded', 0.5, 0, 0], ...(ramps.length ? ([['a quarter folded', 0.25, 0, 0], ['three quarters folded', 0.75, 0, 0]] as [string, number, number, number][]) : []), ['folded', 1, 0, 0]];
              for (const [name, k, lift, full] of bolted ? poses.slice(0, 2) : poses) {
                pose(k, lift, full);
                for (const q of stages) {
                  const L = q.lay;
                  // (1) each wheel, in its own node's frame
                  const sets: [string, number, { y: number; w: number }[]][] = [[`robot:sweeper:${L.edge}`, L.r, L.wheels], [`robot:transfer:${L.edge}`, STAGE2_R, (L.feed ?? []).map((y) => ({ y, w: 0.63 }))]];
                  if (L.mid) sets.push([`robot:midroller:${L.edge}`, L.mid.r, tubeStations(L).map((y) => ({ y, w: 0.2 }))]);
                  if (L.side) for (const e of ['l', 'r']) sets.push([`robot:sideroller:${L.edge}:${e}`, BB_SIDE_ROLLER_R, [{ y: 0, w: BB_SIDE_ROLLER_H }]]);
                  for (const [id, R, wheels] of sets) {
                    const node = g.getObjectByName(id);
                    if (!node) continue;
                    const up = id.includes('sideroller');
                    const inv = node.matrixWorld.clone().invert();
                    const polar = (x: number, y: number, z: number): [number, number] => (up ? [Math.hypot(x, y), z] : [Math.hypot(x, z), y]);
                    const cyl = wheels.map((w): [number, number] => [w.y - w.w / 2, w.y + w.w / 2]);
                    const off = (rr: number, a: number): number => {
                      let best = 1e9;
                      for (let i = 0; i < cyl.length; i++) {
                        const y = Math.max(cyl[i][0] - a, a - cyl[i][1], 0);
                        if (y < best) best = y;
                      }
                      const out = rr > R ? rr - R : 0;
                      return Math.sqrt(best * best + out * out);
                    };
                    const G = 0.2;
                    const [a0, a1] = [Math.min(...cyl.map((c) => c[0])), Math.max(...cyl.map((c) => c[1]))];
                    const box = up ? [-R - G, R + G, -R - G, R + G, a0 - G, a1 + G] : [-R - G, R + G, a0 - G, a1 + G, -R - G, R + G];
                    const world = new THREE.Box3(new THREE.Vector3(box[0], box[2], box[4]), new THREE.Vector3(box[1], box[3], box[5])).applyMatrix4(node.matrixWorld);
                    if (name === 'down' && !id.includes('midroller'))
                      for (const t of tris(node.children[0] as THREE.Mesh, inv)) for (let i = 0; i < 9; i += 3) {
                        const [rr, a] = polar(t[i], t[i + 1], t[i + 2]);
                        if (rr > 0.2) loose = Math.max(loose, off(rr, a));
                      }
                    for (const m of meshes) {
                      if (under(m, node) || inHead(m)) continue;
                      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
                      if (!world.intersectsBox(BOX.copy(m.geometry.boundingBox!).applyMatrix4(m.matrixWorld))) continue;
                      let d = G;
                      for (const t of tris(m, inv)) {
                        if (apart(boxOf(t), box)) continue;
                        const s = Math.max(1, Math.ceil(Math.max(Math.hypot(t[0] - t[3], t[1] - t[4], t[2] - t[5]), Math.hypot(t[3] - t[6], t[4] - t[7], t[5] - t[8]), Math.hypot(t[6] - t[0], t[7] - t[1], t[8] - t[2])) / 0.3));
                        for (let u = 0; u <= s; u++) for (let v = 0; v <= s - u; v++) {
                          const w = s - u - v;
                          const x = (t[0] * w + t[3] * u + t[6] * v) / s;
                          const y = (t[1] * w + t[4] * u + t[7] * v) / s;
                          const z = (t[2] * w + t[5] * u + t[8] * v) / s;
                          const rr = up ? Math.sqrt(x * x + y * y) : Math.sqrt(x * x + z * z);
                          // the shaft it turns on goes into it
                          if (rr < 0.21 || rr > R + d) continue;
                          const o = off(rr, up ? z : y);
                          if (o >= d) continue;
                          d = o;
                          HIT.set(x, y, z);
                        }
                      }
                      if (d < near[0] || d < 0.07) HIT.applyMatrix4(node.matrixWorld);
                      if (d < near[0]) near = [d, `${id} vs ${m.name || m.parent!.name || m.geometry.type}, ${name}, ${what}`];
                      if (d < 0.07 && process.env.BB_INTAKE_LOG) console.log(d.toFixed(3), id, m.name || m.parent!.name, name, `(${HIT.toArray().map((v) => v.toFixed(1))})`, what);
                    }
                  }
                  // (2) the stage against everything it does not carry, the ramp folded and out
                  const mine = meshes.filter((m) => under(m, q.node) || (!!q.link && under(m, q.link)));
                  // (it lowers from an intake that is down: folded they go up and come down together)
                  for (const e of ramps.length && !k ? [0, 1, 0.5] : [0]) {
                    for (const p of ramps) poseRamp(p, k, e);
                    g.updateMatrixWorld(true);
                    const hit = crossing(mine, e ? meshes.filter(inRamp).map(solid) : [...still, ...meshes.filter(inRamp).map(solid)], joint);
                    if (hit) crossed.stage.push(`${hit}, ${name}${e ? ` ramp ${e}` : ''}, ${what}`);
                  }
                  for (const p of ramps) poseRamp(p, k);
                  g.updateMatrixWorld(true);
                  if (ramps.length) {
                    const hit = crossing(meshes.filter((m) => inRamp(m) && under(m, g.getObjectByName(`robot:intake:${L.edge}`)!)), still, joint);
                    if (hit) crossed.ramp.push(`${hit}, ${name}, ${what}`);
                    onWay++;
                  }
                  // (4)
                  if (name === 'folded' && !bolted) {
                    folds++;
                    const f = g.getObjectByName(`robot:intake:${L.edge}`)!;
                    const inv = f.matrixWorld.clone().invert();
                    let u = -1e9;
                    for (const m of [...mine, ...meshes.filter((m) => !!L.visor && inRamp(m) && under(m, f))]) for (const t of tris(m, inv)) u = Math.max(u, t[0], t[3], t[6]);
                    // (one that waits for the match down is measured down)
                    if (!L.park && u - L.rail - Math.max(0, L.out) > past[0]) past = [u - L.rail - Math.max(0, L.out), `${what}: ${(u - L.rail).toFixed(3)} vs ${L.out.toFixed(3)}`];
                  }
                }
                // (3)
                if (headNodes.length && (name === 'down' || name === 'folded') && launcher.kind !== 'fixed') {
                  const parts = meshes.filter((m) => {
                    for (let q: THREE.Object3D | null = m; q; q = q.parent) if (/^robot:intake:[a-z]+$/.test(q.name)) return true;
                    return false;
                  }).map(solid);
                  const u = union(parts.map((q) => q.u));
                  for (const h of headNodes) {
                    const rest = h.rotation.z;
                    const mine = meshes.filter((m) => under(m, h)).filter((m) => new THREE.Box3().setFromObject(m).min.z < u[5]);
                    for (let i = 0; i < 24 && mine.length; i++) {
                      h.rotation.z = (i * Math.PI) / 12;
                      h.updateMatrixWorld(true);
                      const hit = crossing(mine, parts, joint);
                      if (hit) crossed.head.push(`${hit} at ${i * 15} deg, ${name}, ${what}`);
                    }
                    h.rotation.z = rest;
                    h.updateMatrixWorld(true);
                    heads++;
                  }
                }
              }
              // (2) the ramp against the stage it comes down with and the rest of the robot, all the way: between the poses above as well
              if (ramps.length && !bolted) {
                const mine = meshes.filter(inRamp);
                const its = meshes.filter(inStage);
                const rest = meshes.filter((m) => !inRamp(m) && !inStage(m)).map(solid);
                let hit: string | null = null;
                for (let i = 0; i <= 48 && !hit; i++) {
                  pose(i / 48);
                  g.updateMatrixWorld(true);
                  hit = crossing(mine, [...its.map(solid), ...rest], joint);
                  if (hit) crossed.fuse.push(`${hit} ${i}/48 folded, ${what}`);
                }
                falls++;
              }
              // (2) the ramp and the NECTAR bar through their whole swing, the stage down
              pose(0);
              const pivots: { node: THREE.Object3D; to: (t: number) => void }[] = [...ramps.map((node) => ({ node, to: (t: number) => poseRamp(node, 0, t) })), ...stages.flatMap(({ bar }) => (bar ? [{ node: bar.node as THREE.Object3D, to: (t: number) => void (bar.node.rotation.y = bar.up + (bar.down - bar.up) * t) }] : []))];
              for (const p of pivots) {
                const rest = meshes.filter((m) => !under(m, p.node) && !(p.node.userData.arm && under(m, p.node.userData.arm as THREE.Object3D)) && !inHead(m)).map(solid);
                const mine = meshes.filter((m) => (p.node.userData.arm ? inRamp(m) && (under(m, p.node) || under(m, p.node.userData.arm as THREE.Object3D)) : under(m, p.node)));
                for (let i = 0; i <= 8; i++) {
                  p.to(i / 8);
                  p.node.updateMatrixWorld(true);
                  const hit = crossing(mine, rest.filter((q) => !/kit:pinion/.test(q.name)), joint);
                  if (hit) crossed.swing.push(`${hit} at ${i}/8, ${what}`);
                }
                swings++;
                p.to(0);
                p.node.updateMatrixWorld(true);
              }
              // (6)
              for (const q of stages) {
                const L = q.lay;
                if (!L.feed || bolted) continue;
                const z = (id: string): number => g.getObjectByName(`${id}:${L.edge}`)!.getWorldPosition(new THREE.Vector3()).z;
                const low = [z('robot:sweeper'), z('robot:transfer')];
                pose(0, L.lift);
                const up = [z('robot:sweeper') - low[0], z('robot:transfer') - low[1]];
                pose(1);
                const over = [z('robot:sweeper') - low[0], z('robot:transfer') - low[1]];
                pose(0);
                lifts++;
                if (process.env.BB_INTAKE_LOG) console.log('rise', up.map((v) => v.toFixed(2)), over.map((v) => v.toFixed(2)), L.lift.toFixed(2), what);
                up.forEach((v, i) => (rise[i] = Math.min(rise[i], v)));
                // a robot 14 in tall may have its launcher's head right over the mouth
                if (spec.heightIn! >= 16) {
                  tall.push(up);
                  if (up[1] < 1.25 || up[1] < up[0] * 0.65) held.push(`${what}: ${up.map((v) => v.toFixed(2))}`);
                }
                if (L.fold > 1 && L.raise > 0.2) over.forEach((v, i) => (rise[i + 2] = Math.min(rise[i + 2], v)));
              }
              // (5)
              for (const { lay: L } of stages)
                for (const e of L.mixed ? [BB_POLLEN_R, BB_NECTAR_R] : [BB_POLLEN_R]) {
                  const a = stageFloat(L, [{ x: L.ax, z: e, r: e }]);
                  const [x, z] = stageAt(L, L.ax, L.az, stagePose(L, 0, a));
                  // a stage stopped by a launcher's head over it squeezes a NECTAR harder
                  if (a >= L.lift - 1e-9) continue;
                  const s = L.r + e - Math.hypot(x - L.ax, z - e);
                  squeeze[0] = Math.min(squeeze[0], s);
                  squeeze[1] = Math.max(squeeze[1], s);
                }
              disposeRobotGroup(g);
            }
          }
    if (process.env.BB_INTAKE_LOG) for (const c of Object.values(crossed)) console.log(c.join('\n'));
    const first = (c: string[]): string => `${c.length}: ${c.slice(0, 6).join(' | ')}`;
    check(`intake/clear: every wheel's swept cylinder is 0.07 in or more from every part that does not turn with it, down, floated and folding (${builds} builds)`, near[0] >= 0.07, `${near[0].toFixed(3)}: ${near[1]}`);
    check('intake/clear: ...and no rubber stands outside those cylinders', loose < 0.02, loose.toFixed(4));
    check('intake/clear: the stage crosses nothing on the robot at any of those poses, the FLOWER ramp up with it, folded or out', crossed.stage.length === 0, first(crossed.stage));
    check(`intake/clear: the ramp and the NECTAR bar cross nothing through their whole swing (${swings} swings, 9 poses)`, swings > 20 && crossed.swing.length === 0, first(crossed.swing));
    check(`intake/clear: ...nor do the ramp, its arms and what carries them on the way from the start (${onWay} poses)`, onWay > 60 && crossed.ramp.length === 0, first(crossed.ramp));
    check(`intake/clear: ...nor the ramp the intake it comes down with, or anything else, anywhere on the way from the start (${falls} robots, 49 poses each)`, falls > 12 && crossed.fuse.length === 0, first(crossed.fuse));
    check(`intake/clear: a turret turned right round crosses no part of the intake, down or folded (${heads} heads)`, heads > 20 && crossed.head.length === 0, first(crossed.head));
    check(`intake/fold: folded, the stage and the FLOWER ramp with it reach no further past the frame than its layout says (${folds} folds)`, folds > 60 && past[0] <= 0.12, `${past[0].toFixed(3)}: ${past[1]}`);
    check(`intake/lift: BOTH stages ride up: on a robot 16 in tall or more the second stage's axle rises 1.25 in and 65 % of what the front one does, at 17 mouths in 20 (${tall.length} mouths)`, tall.length > 20 && held.length <= tall.length * 0.15, `${held.length} short: ${held.slice(0, 4).join('; ')}`);
    check(`intake/lift: ...and on every robot both rise, lifted and folded (${lifts} mouths)`, lifts > 20 && rise[0] >= 0.05 && rise[1] >= 0.05 && rise[2] > 1.5 && rise[3] > 0.15, `lifted ${rise[0].toFixed(2)} and ${rise[1].toFixed(2)} in, folded ${rise[2].toFixed(2)} and ${rise[3].toFixed(2)} in, at the least`);
    check('intake/contact: the wheels squeeze a POLLEN with the stage down and a NECTAR where it floats to, by 0.05 to 0.15 in', squeeze[0] > 0.05 && squeeze[1] < 0.15, squeeze.map((v) => v.toFixed(3)).join('…'));
  } finally {
    if (!hadDoc) delete (globalThis as { document?: unknown }).document;
  }
}

/** THE STAGE'S POSES, off the world alone: folded before the match, lifted whole while the hopper is full, down
 *  otherwise, and floated up by an element under it. And what it is inside of when it is folded */
export function intakePoseChecks(check: Check): void {
  const g = globalThis as { document?: unknown };
  const had = 'document' in globalThis;
  const ctx: unknown = new Proxy({}, { get: () => () => ({ addColorStop: () => {}, width: 10, data: [] }), set: () => true });
  if (!had) g.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, style: {} }) };
  try {
    const mech = (feed: string): Partial<RobotSpec> => ({ intake: 'sloped', intakeMount: 'front', length: 15, width: 17, heightIn: 16, bbMech: { launcher: { kind: 'turret', mount: 'back', hoodDeg: 60 }, lift: null, intake: { kind: 'sweeper', feed } } }) as unknown as Partial<RobotSpec>;
    for (const feed of ['pollen', 'mixed']) {
      const world = createBiobuzzWorld('match', 5, [setup(0, 'blue', folding(mech(feed)))], undefined, '3d');
      const r = world.robots[0];
      r.hopper.length = 0;
      const rig = buildBiobuzzRobots();
      const at = (): number => {
        updateBiobuzzRobots(rig, world);
        return -((rig.group.children[0].userData.intakeStages as BbIntakeStage[])[0].node.rotation.y);
      };
      // the sim's own tick for the intake, with nothing in its way
      const tick = (): number => {
        world.time += 1 / 60;
        bbStageTick(r, world.match.phase !== 'pre', world.time, () => true);
        return at();
      };
      const lay = (): BbIntakeStage['lay'] => (rig.group.children[0].userData.intakeStages as BbIntakeStage[])[0].lay;
      const pre = at();
      check(`intake/pose ${feed}: folded up before the match`, bbStagePose(r, 0, world.time).fold === 1 && pre > 1 && Math.abs(pre - lay().fold) < 1e-9, pre.toFixed(3));
      world.match.phase = 'auto';
      // nothing on the tiles near it
      const parked = world.balls.map((b) => b.pos);
      for (const b of world.balls) b.pos = { x: 500, y: 500 };
      const path: number[] = [];
      for (let i = 0; i < 24; i++) {
        path.push(tick());
      }
      check(`intake/pose ${feed}: it swings down in about 0.35 s once the match runs, without a jump`, path[10] < pre && path[10] > 0.05 && path[23] < 1e-6 && path.every((a, i) => (i ? path[i - 1] : pre) - a > -1e-9 && (i ? path[i - 1] : pre) - a < 0.2), path.map((a) => a.toFixed(2)).join(' '));
      // a NECTAR under the roller lifts it, and it comes back down
      const L = lay();
      const f = bbMouthFrame(bbMouths(r.spec)[0], r.spec.length / 2, r.spec.width / 2);
      const b = world.balls.find((q) => q.state.kind === 'ground')!;
      if (feed === 'mixed') b.color = 'red';
      const put = rot({ x: f.ox + L.ax, y: 0 }, r.heading);
      const big = feed === 'mixed' ? BB_NECTAR_R : BB_POLLEN_R;
      b.pos = { x: r.pos.x + put.x, y: r.pos.y + put.y };
      b.z = 0;
      world.time += 1 / 60;
      const up = at();
      const want = stagePose(L, 0, stageFloat(L, [{ x: L.ax, z: big, r: big }])).tip;
      check(`intake/pose ${feed}: an element under the roller lifts the stage until the wheels only squeeze it (radius ${big})`, Math.abs(up - want) < 0.02, `${up.toFixed(3)} vs ${want.toFixed(3)}`);
      b.pos = { x: 500, y: 500 };
      for (let i = 0; i < 40; i++) {
        tick();
      }
      check(`intake/pose ${feed}: ...and it springs back down`, at() < 0.01, at().toFixed(3));
      // full, up; room again, down
      while (!bbHopperIsFull(r)) r.hopper.push(r.hopper[0] ?? b.color);
      for (let i = 0; i < 30; i++) {
        tick();
      }
      const node = (rig.group.children[0].userData.intakeStages as BbIntakeStage[])[0].node;
      const [front, second] = [stageAt(L, L.ax, L.az, node.userData.pose)[1] - L.az, hingeAt(L, node.userData.pose)[1] - L.pz];
      r.hopper.length = 1;
      for (let i = 0; i < 30; i++) {
        tick();
      }
      check(`intake/pose ${feed}: room in the hopper brings it down again`, hingeAt(L, node.userData.pose)[1] - L.pz < 0.01 && at() < 0.01, at().toFixed(3));
      // (owner, 2026-12-26: "I still dont know why you're lifting only one intake when full")
      check(`intake/pose ${feed}: ⚠️ a FULL hopper lifts BOTH stages together, 1.4 in or more and by the same`, second >= 1.4 && Math.abs(front - second) < 0.01, `front ${front.toFixed(2)} in, second ${second.toFixed(2)} in`);
      // a rejoin or a scrub draws the pose the state names at once
      const fresh = buildBiobuzzRobots();
      updateBiobuzzRobots(fresh, world);
      check(`intake/pose ${feed}: a client that joins now draws the same pose`, Math.abs(-(fresh.group.children[0].userData.intakeStages as BbIntakeStage[])[0].node.rotation.y - at()) < 1e-6);
      world.balls.forEach((q, i) => (q.pos = parked[i]));
    }

    // THE 18 IN CUBE: every starter robot as it starts, folded or bolted on, measured on the built group
    for (const p of BB_PRESET_LIST) {
      const spec = coerceBiobuzzSpec({ ...BB_DEFAULT_SPEC, ...p } as unknown as RobotSpec);
      const robot = buildRobotGroup(spec, 1, 'red', 'high');
      const box = new THREE.Box3();
      for (const s of robot.userData.intakeStages as BbIntakeStage[]) {
        if (!bbIntakeFolds(spec)) continue;
        poseStage(s, ...stowAt(s.lay, 1));
        if (s.bar) s.bar.node.rotation.y = s.bar.stow;
      }
      robot.updateMatrixWorld(true);
      for (const s of robot.userData.intakeStages as BbIntakeStage[]) box.expandByObject(s.node.parent!, true);
      const x = Math.max(box.max.x, spec.length / 2) - Math.min(box.min.x, -spec.length / 2);
      const y = Math.max(box.max.y, spec.width / 2) - Math.min(box.min.y, -spec.width / 2);
      // (a roller is drawn up to 0.02 past the reach the rule has for it, and Sniper has one bolted on at each end)
      const mouths = bbMouths(spec).length;
      check(`intake/cube: ${p.name} starts inside the 18 in cube`, x <= 18 + 0.02 * mouths && y <= 18 + 0.02 * mouths && box.max.z <= 18, `${x.toFixed(2)} x ${y.toFixed(2)} x ${box.max.z.toFixed(2)}`);
      // ⚠️ IT NEVER COMES DOWN ON ANYTHING (owner, 2026-12-26: "How are you handling the fact that the intake may
      // drop onto a wall or another robot?"). Lifted, the solid reaches as far out as lowered and the drawing keeps
      // to it within 0.5 in, so a robot driven at a wall or another robot with its intake out stops with the room
      // for it to come down, full or empty. What is under it otherwise (a foot bar, or anything a FOLDED intake was
      // put against) makes it wait: the FOLD lane
      const reach = bbIntakeReach(spec);
      // (intakes on the sides: it strafes left at what is in the way, and the other robot's front is square to it)
      const side = spec.intakeMount === 'side';
      let past = 0;
      for (const s of robot.userData.intakeStages as BbIntakeStage[])
        for (let i = 0; i <= 10; i++) {
          poseStage(s, 0, 0, (s.lay.lift * i) / 10);
          robot.updateMatrixWorld(true);
          const b = new THREE.Box3().setFromObject(s.node, true).max;
          past = Math.max(past, (side ? b.y - spec.width / 2 : b.x - spec.length / 2) - reach);
        }
      check(`intake/drop: ${p.name} lifted stands no more than 0.52 in past its solid`, past <= 0.52, past.toFixed(2));
      const gaps: number[] = [];
      for (const other of [false, true])
        for (const n of [bbHopperCap(spec), 0]) {
          const w = other ? mkWorld3dPair('free', 3, spec, spec) : mkWorld3d('free', 3, spec);
          w.balls.length = 0;
          const [r, o] = w.robots;
          r.hopper = Array.from({ length: n }, () => 'yellow' as const);
          const [half, flat] = side ? [spec.width / 2, spec.length / 2] : [spec.length / 2, spec.width / 2];
          Object.assign(r, { pos: { x: BB_HALF_X - 30, y: 40 }, heading: side ? -Math.PI / 2 : 0 });
          if (o) Object.assign(o, { pos: { x: BB_HALF_X - flat - 0.3, y: 40 }, heading: side ? 0 : Math.PI / 2 });
          const gap = (): number => (o ? o.pos.x - flat : BB_HALF_X) - r.pos.x - half;
          run3d(w, new Map([[0, side ? cmd({ driveX: -1 }) : cmd({ driveY: 1, leftDrive: 1, rightDrive: 1 })]]), 1.5);
          gaps.push(gap());
          r.hopper = [];
          run3d(w, new Map(), 0.5);
          gaps.push(gap());
        }
      // (two robots pushed together press a little way in. A bolted intake never comes down, so it may be 0.2)
      check(`intake/drop: ${p.name} against a wall or a robot has the room for its intake to come down, full or empty`, gaps.every((q) => q > reach - (bbIntakeFolds(spec) ? 0.12 : 0.2) && q < reach + 0.5), gaps.map((q) => q.toFixed(2)).join(' '));
      disposeRobotGroup(robot);
    }
    // ...and every plain sweeper of the builder's range, by the layout's own number (every other build: lane LEGAL)
    const past: string[] = [];
    let asked = 0;
    for (const [length, width] of [[14, 14.5], [15, 15], [15, 17], [16, 16], [18, 18]])
      for (const intakeMount of ['front', 'back', 'side', 'frontback'])
        for (const feed of ['pollen', 'mixed'] as const)
          for (const [kind, mount] of [['turret', 'center'], ['turret', 'back'], ['dumper', 'back'], ['fixed', 'back']]) {
            const spec = coerceBiobuzzSpec({ ...BB_DEFAULT_SPEC, length, width, heightIn: 16, intake: 'sloped', intakeMount, bbMech: { launcher: { kind, mount, hoodDeg: 60 }, lift: null, intake: { kind: 'sweeper', feed, arm: 'folding' } } } as unknown as RobotSpec);
            const o = { x: spec.length, y: spec.width };
            for (const m of bbMouths(spec)) {
              const L = bbIntakeLay(spec, m);
              o[L.end ? 'x' : 'y'] += Math.max(0, L.out);
            }
            asked++;
            if (o.x > 18.1 || o.y > 18.1) past.push(`${spec.length} x ${spec.width} ${spec.intakeMount} ${feed} ${kind} ${mount}: ${o.x.toFixed(2)} x ${o.y.toFixed(2)}`);
          }
    check('intake/cube: folded inside 18 in on every plain sweeper', past.length === 0 && asked === 160, past.length ? `${past.length}: ${past.slice(0, 3).join('; ')}` : `${asked} builds`);
  } finally {
    if (!had) delete g.document;
  }
}
