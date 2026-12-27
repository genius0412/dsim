import * as THREE from 'three';
// the stored frame from `robotImport/types` (`IMPORTED_MESH_TO_ROBOT` is the same array): the import worker's
// `liteMesh` runs this too, and must not pull the renderers' asset registry in with it
import { readStoredMotion, SPIN_LINE, staleLine, STORED_MESH_TO_ROBOT, type StoredMotion } from '../../../robotImport/types';
import { hingeNear, OWN_SHAFT_TILT_DEG, spinLine, turretAxis, turretRingBox } from '../../../robotImport/motion';
import type { MeshPart } from '../../../robotImport/geometry';

// Reached by `import()` from `renderImported.ts`'s `load` only for a mesh stored below `SPIN_LINE`
// (`needsSpinLines`), so the axle rule (`motion.ts`) is not in the scene chunk a 3D player downloads. The
// import worker's `liteMesh` runs it too, so a room's lighter copy (which carries no body ids) is cut from
// a mesh already read again.

const SPUN: ReadonlySet<string> = new Set(['wheel', 'roller', 'flywheel']);
const toRobotM = new THREE.Matrix4().fromArray(STORED_MESH_TO_ROBOT as number[]);
const toStoredM = toRobotM.clone().invert();
/** a stored axle is read again only to within the shaft rule's own gate of itself (`OWN_SHAFT_TILT_DEG`):
 *  a flywheel `onOwnShaft` turned onto its shaft by up to that much is put back on load too */
const RESTORE_COS = Math.cos((OWN_SHAFT_TILT_DEG * Math.PI) / 180);
/** a turret's axis is read again only to within this of where it was stored, inches (`RING_AXIS_SHIFT_IN`
 *  is how far the bearing rule moves it from its ring's box centre) */
const TURRET_MOVE_MAX_IN = 0.5;
/** what stands round a turret's ring: bodies with a point within this of the turret's box, inches */
const TURRET_NEAR_IN = 1;
/** a stored turret pivot is on its ring's box centre (or on its bearing) when it is this close to it,
 *  inches: the placement it was copied into is rounded to 1/64 in on each axis */
const TURRET_OLD_IN = 0.02;

/** the meshes under `o`, not under another moving part, as robot-axis inches relative to `node`'s origin */
function partsUnder(o: THREE.Object3D, node: THREE.Object3D, isMotion: ReadonlySet<THREE.Object3D>, keep?: (b: number) => boolean): MeshPart[] | null {
  const inv = node.matrixWorld.clone().invert();
  const out: MeshPart[] = [];
  let ok = true;
  const visit = (p: THREE.Object3D): void => {
    for (const c of p.children) {
      if (isMotion.has(c) || !ok) continue;
      const m = c as THREE.Mesh;
      if (m.isMesh) {
        const part = meshPart(m, inv, keep);
        if (part === null) {
          ok = false;
          return;
        }
        if (part) out.push(part);
      }
      visit(c);
    }
  };
  visit(o);
  return ok ? out : null;
}

/** one mesh as a part in `inv`'s frame (robot axes, inches); null when it carries no body ids; undefined
 *  when `keep` leaves none of its triangles */
function meshPart(m: THREE.Mesh, inv: THREE.Matrix4, keep?: (b: number) => boolean): MeshPart | null | undefined {
  const g = m.geometry;
  const pos = g.getAttribute('position');
  const body = g.getAttribute('_body');
  if (!pos || !body) return null;
  const to = new THREE.Matrix4().multiplyMatrices(toRobotM, new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
  let index: ArrayLike<number> | null = g.index ? (g.index.array as ArrayLike<number>) : null;
  if (keep) {
    // only the triangles of the bodies asked for
    const tri: number[] = [];
    const n = index ? index.length : pos.count;
    for (let t = 0; t + 2 < n; t += 3) {
      const i = index ? index[t] : t;
      if (keep(body.getX(i))) tri.push(i, index ? index[t + 1] : t + 1, index ? index[t + 2] : t + 2);
    }
    if (!tri.length) return undefined;
    index = tri;
  }
  const v = new THREE.Vector3();
  const positions = new Float32Array(pos.count * 3);
  const ids = new Uint32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(to);
    positions[3 * i] = v.x;
    positions[3 * i + 1] = v.y;
    positions[3 * i + 2] = v.z;
    ids[i] = body.getX(i);
  }
  return { positions, indices: index ? Uint32Array.from(index) : null, color: [0, 0, 0], name: '', body: ids };
}

/** move `node`'s origin by `d` (its parent's frame) and its children back by as much: nothing moves at rest */
function shiftPivot(node: THREE.Object3D, d: THREE.Vector3, info: Record<string, unknown>): void {
  node.position.add(d);
  for (const c of node.children) c.position.sub(d);
  node.userData.dsim = info;
  node.updateMatrixWorld(true);
}

/**
 * ⚠️ **A ROBOT SAVED BEFORE AN AXLE RULE CHANGED TURNS AS A NEW BAKE WOULD** (2026-11-29). The axle of
 * each wheel, roller and flywheel, and a turret's axis, are baked into the stored mesh (its node's place and
 * `extras.dsim`), and the library and a room keep that file as it was saved, so a rule fixed later
 * (`spinLine`: on the part's own shaft, never a bolt circle; `turretAxis`: on its bearing) reached a saved
 * robot only when its owner opened it in the importer and saved again. A part stored below `SPIN_LINE` has
 * its axle read again here, off its own triangles and `_body` ids, by the same rule the bake runs (a turret
 * only where the rule before measured its pivot, below, and then off what stands round its ring too): its node moves to the new pivot (its meshes and riders moved back by
 * as much, so nothing is drawn elsewhere at rest), a spinning part takes the new axis the old one's way
 * round. It runs before `prepareImportedMesh`, which drops `_body`. A geared part keeps its leader's axle;
 * a part whose meshes carry no body ids (a room's lighter copy from before) is left as stored. Only what is
 * drawn moves: the sim's launcher placement is the spec's, and a turret's shots leave from it as before.
 * Returns how many parts moved.
 */
export function restoreSpinLines(scene: THREE.Object3D): number {
  scene.updateMatrixWorld(true);
  const motion: { o: THREE.Object3D; info: StoredMotion }[] = [];
  scene.traverse((o) => {
    const info = readStoredMotion((o.userData as { dsim?: unknown }).dsim);
    if (info) motion.push({ o, info });
  });
  const isMotion = new Set(motion.map((m) => m.o));
  let moved = 0;
  for (const { o: node, info } of motion) {
    const turret = info.role === 'turret';
    const hinge = info.role === 'ramp' || info.role === 'fold';
    if ((!SPUN.has(info.role) && !turret && !hinge) || !staleLine(info)) continue;
    // a node at rest is a translation only: the parent's axes are the stored mesh's
    if (!node.quaternion.equals(new THREE.Quaternion()) || !node.scale.equals(new THREE.Vector3(1, 1, 1))) continue;
    const parts = partsUnder(node, node, isMotion);
    if (!parts || !parts.length) continue;
    const bodies = new Set<number>();
    for (const p of parts) for (const b of p.body!) bodies.add(b);
    const raw = node.userData.dsim as Record<string, unknown>;
    if (hinge) {
      // the rod it is bored round, a spinning part's shaft included (`hingeNear`)
      const around = turretSurroundings(scene, node, parts, bodies);
      if (!around) continue;
      const a = new THREE.Vector3(...info.axis).applyMatrix4(new THREE.Matrix4().extractRotation(toRobotM)).normalize();
      const rod = hingeNear([...parts, ...around], [...bodies], [a.x, a.y, a.z], bodies);
      if (!rod || !Number.isFinite(rod[0] + rod[1] + rod[2])) continue;
      shiftPivot(node, new THREE.Vector3(...rod).applyMatrix4(toStoredM), { ...raw, line: SPIN_LINE });
      moved++;
      continue;
    }
    if (turret) {
      // ⚠️ A STORED TURRET PIVOT IS THE LAUNCHER PLACEMENT, AND ONE ON ITS RING'S BOX CENTRE IS NOT ON ITS
      // BEARING (2026-12-02). The bake turns a turret about the spec's `mech.shooter` (`storedSceneOf`). A
      // launcher the rule before the bearing rule put on its ring's box centre, or one the editor left there
      // (`buildReadPlacements`: every build before 2026-12-02), is drawn about its bearing; one the player
      // placed anywhere else is theirs, and one already on its bearing stays
      const box = turretRingBox(parts, [...bodies]);
      if (!box || Math.hypot(box[0], box[1]) > TURRET_OLD_IN) continue;
      const around = turretSurroundings(scene, node, parts, bodies);
      if (!around) continue;
      const ax = turretAxis([...parts, ...around], [...bodies]);
      if (!ax || !Number.isFinite(ax[0] + ax[1]) || Math.hypot(ax[0], ax[1]) <= TURRET_OLD_IN || Math.hypot(ax[0], ax[1]) > TURRET_MOVE_MAX_IN) continue;
      shiftPivot(node, new THREE.Vector3(ax[0], ax[1], 0).applyMatrix4(toStoredM), { ...raw, line: SPIN_LINE });
      moved++;
      continue;
    }
    const on = spinLine(parts, [...bodies], info.role);
    if (!on) continue;
    // the new axis and pivot in the stored frame (the node's), the old axis's way round
    const a = new THREE.Vector3(...on.axis).applyMatrix4(new THREE.Matrix4().extractRotation(toStoredM)).normalize();
    const was = a.dot(new THREE.Vector3(...info.axis));
    if (was < 0) a.negate();
    // the same axle read again, never another one: off by more than the shaft rule's own gate, the
    // stored one stands
    if (Math.abs(was) < RESTORE_COS) continue;
    const d = new THREE.Vector3(...on.pivot).applyMatrix4(toStoredM);
    if (!Number.isFinite(a.x + a.y + a.z + d.x + d.y + d.z)) continue;
    shiftPivot(node, d, { ...raw, axis: [a.x, a.y, a.z], radius: on.radius, line: SPIN_LINE });
    moved++;
  }
  return moved;
}

/**
 * The bodies standing round a turret, outside it, whole, in its node's frame: the bearing or gear its
 * axis is read off may be the frame's (`ringAxis`). A body is taken when any point of it is within
 * `TURRET_NEAR_IN` of the turret's box; then every triangle of it. Null when a mesh carries no body ids.
 */
function turretSurroundings(scene: THREE.Object3D, node: THREE.Object3D, own: readonly MeshPart[], bodies: ReadonlySet<number>): MeshPart[] | null {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const p of own) {
    for (let i = 0; i < p.positions.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        const x = p.positions[i + k];
        if (x < lo[k]) lo[k] = x;
        if (x > hi[k]) hi[k] = x;
      }
    }
  }
  const inv = node.matrixWorld.clone().invert();
  const meshes: THREE.Mesh[] = [];
  const inTurret = new Set<THREE.Object3D>();
  node.traverse((o) => inTurret.add(o));
  scene.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && !inTurret.has(o)) meshes.push(o as THREE.Mesh);
  });
  // pass 1: the bodies with a point near the turret's box
  const near = new Set<number>();
  const v = new THREE.Vector3();
  for (const m of meshes) {
    const pos = m.geometry.getAttribute('position');
    const body = m.geometry.getAttribute('_body');
    if (!pos) continue;
    if (!body) return null;
    const to = new THREE.Matrix4().multiplyMatrices(toRobotM, new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(to);
      if (v.x < lo[0] - TURRET_NEAR_IN || v.x > hi[0] + TURRET_NEAR_IN || v.y < lo[1] - TURRET_NEAR_IN || v.y > hi[1] + TURRET_NEAR_IN || v.z < lo[2] - TURRET_NEAR_IN || v.z > hi[2] + TURRET_NEAR_IN) continue;
      const b = body.getX(i);
      if (!bodies.has(b)) near.add(b);
    }
  }
  // pass 2: those bodies whole
  const out: MeshPart[] = [];
  if (!near.size) return out;
  for (const m of meshes) {
    const part = meshPart(m, inv, (b) => near.has(b));
    if (part === null) return null;
    if (part) out.push(part);
  }
  return out;
}
