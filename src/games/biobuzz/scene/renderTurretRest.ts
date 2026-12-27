import * as THREE from 'three';
import { bbSetTurretRest } from './renderRobots';

/** the rest yaws `restTurretHeads` tries, in order of preference: forward, square, back, diagonal */
const TURRET_REST_YAWS = [0, Math.PI / 2, -Math.PI / 2, Math.PI, Math.PI / 4, -Math.PI / 4, (3 * Math.PI) / 4, (-3 * Math.PI) / 4];
/** a head sample closer than this to another part counts as touching it (in) */
const TURRET_REST_PAD = 0.1;
/** the sample spacing over each head part (in), and the most samples along one of its edges. At
 *  3 per edge, a head plate crossed an intake by 1–1.8 in between samples on ~300 double turrets. */
const TURRET_REST_STEP = 0.75;
const TURRET_REST_MAX_N = 10;

/**
 * ⚠️ **THE TURRETS' REST YAW, MEASURED OFF THE BUILT PARTS** (owner, 2026-09-28: "The robot itself
 * has a lot of overlapping parts"). The match's `sync` aims every head from the sim on its first
 * frame; the builder preview and the saved-robot thumbnails never sync, so this is the pose they
 * show. Built facing +x, a head ran its plate and flywheel through the other turret on every
 * front/back or corner pair of a DOUBLE turret, and through a Box Tube stage beside it; a fixed
 * "side by side" rule traded those for heads over an intake or into a tube cell on the other side.
 *
 * So each candidate in `TURRET_REST_YAWS` is TRIED: both heads (a double turret's stay parallel)
 * are set to it, and a grid (`TURRET_REST_STEP`) over every head mesh's own box is counted against the boxes of
 * the parts it could hit — the intakes, the Box Tube and the other turret. The first yaw with the
 * fewest samples inside one wins, so a build with nothing in the way keeps its heads forward.
 */
function restTurretHeads(group: THREE.Group, heads: readonly THREE.Group[], obstacles: readonly THREE.Object3D[]): void {
  group.updateMatrixWorld(true);
  const toGroup = group.matrixWorld.clone().invert();
  const within = (o: THREE.Object3D, roots: readonly THREE.Object3D[]): boolean => {
    for (let n: THREE.Object3D | null = o; n; n = n.parent) if (roots.includes(n)) return true;
    return false;
  };
  const meshesOf = (roots: readonly THREE.Object3D[]): THREE.Mesh[] => {
    const out: THREE.Mesh[] = [];
    for (const r of roots) r.traverse((o) => (o as THREE.Mesh).isMesh && out.push(o as THREE.Mesh));
    return out;
  };
  const boxOf = (m: THREE.Mesh): THREE.Box3 => {
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    return m.geometry.boundingBox!;
  };
  const m = new THREE.Matrix4();
  const p = new THREE.Vector3();
  const score = (): number => {
    group.updateMatrixWorld(true);
    let hits = 0;
    for (const h of heads) {
      // everything but THIS head's own turret — the other turret's head moves with the candidate
      const own = h.parent!;
      const boxes = meshesOf(obstacles)
        .filter((o) => !within(o, [own]))
        .map((o) => boxOf(o).clone().applyMatrix4(m.multiplyMatrices(toGroup, o.matrixWorld)).expandByScalar(TURRET_REST_PAD));
      for (const mesh of meshesOf([h])) {
        const b = boxOf(mesh);
        m.multiplyMatrices(toGroup, mesh.matrixWorld);
        const n = [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z].map((s) => Math.min(TURRET_REST_MAX_N, Math.max(2, Math.ceil(s / TURRET_REST_STEP) + 1)));
        for (let i = 0; i < n[0]; i++)
          for (let j = 0; j < n[1]; j++)
            for (let k = 0; k < n[2]; k++) {
              p.set(
                b.min.x + ((b.max.x - b.min.x) * i) / (n[0] - 1),
                b.min.y + ((b.max.y - b.min.y) * j) / (n[1] - 1),
                b.min.z + ((b.max.z - b.min.z) * k) / (n[2] - 1),
              ).applyMatrix4(m);
              if (boxes.some((q) => q.containsPoint(p))) hits++;
            }
      }
    }
    return hits;
  };
  // together first, so a double turret's heads stand parallel whenever that is clear…
  let best = TURRET_REST_YAWS[0];
  let hits = Infinity;
  for (const yaw of TURRET_REST_YAWS) {
    for (const h of heads) h.rotation.z = yaw;
    const s = score();
    if (s < hits) [best, hits] = [yaw, s];
    if (s === 0) break;
  }
  for (const h of heads) h.rotation.z = best;
  // …and each on its own, the other held, when it is not. Swept over 1,947 turreted builds, a
  // head stood in another assembly on 876 facing forward, 60 with the heads together, 48 apart —
  // a double turret at a corner with a Box Tube in the next cell, where no pose is clear.
  if (heads.length > 1) {
    for (let pass = 0; pass < 2 && hits > 0; pass++) {
      for (const h of heads) {
        let keep = h.rotation.z;
        for (const yaw of TURRET_REST_YAWS) {
          h.rotation.z = yaw;
          const s = score();
          if (s < hits) [keep, hits] = [yaw, s];
        }
        h.rotation.z = keep;
      }
    }
  }
  group.updateMatrixWorld(true);
}

bbSetTurretRest(restTurretHeads);
