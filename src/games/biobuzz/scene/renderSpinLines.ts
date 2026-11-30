import * as THREE from 'three';
import { IMPORTED_MESH_TO_ROBOT } from '../../../render/importedAssets';
import { readStoredMotion, SPIN_LINE, type StoredMotion } from '../../../robotImport/types';
import { spinLine } from '../../../robotImport/motion';
import type { MeshPart } from '../../../robotImport/geometry';

// Reached by `import()` from `renderImported.ts`'s `load` only for a mesh stored below `SPIN_LINE`
// (`needsSpinLines`), so the axle rule (`motion.ts`) is not in the scene chunk a 3D player downloads.

const SPUN: ReadonlySet<string> = new Set(['wheel', 'roller', 'flywheel']);
const toRobotM = new THREE.Matrix4().fromArray(IMPORTED_MESH_TO_ROBOT as number[]);
const toStoredM = toRobotM.clone().invert();
/** a stored axle is read again only to within this of itself (10°, `OWN_SHAFT_TILT_DEG`) */
const RESTORE_COS = Math.cos((10 * Math.PI) / 180);

/**
 * ⚠️ **A ROBOT SAVED BEFORE AN AXLE RULE CHANGED TURNS AS A NEW BAKE WOULD** (2026-11-29). The axle of
 * each wheel, roller and flywheel is baked into the stored mesh (its node's place and `extras.dsim`),
 * and the library and a room keep that file as it was saved, so a rule fixed later (`spinLine`: on the
 * part's own shaft, never a bolt circle) reached a saved robot only when its owner opened it in the
 * importer and saved again. A part stored below `SPIN_LINE` has its axle read again here, off its own
 * triangles and `_body` ids, by the same `spinLine` the bake runs: its node moves to the new pivot (its
 * meshes and riders moved back by as much, so nothing is drawn elsewhere at rest) and takes the new
 * axis the old one's way round. It runs before `prepareImportedMesh`, which drops `_body`. A geared
 * part keeps its leader's axle; a part whose meshes carry no body ids (a room's lighter copy) is left as
 * stored. Returns how many parts moved.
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
    if (!SPUN.has(info.role) || info.follow || (info.line ?? 0) >= SPIN_LINE) continue;
    // a node at rest is a translation only: the parent's axes are the stored mesh's
    if (!node.quaternion.equals(new THREE.Quaternion()) || !node.scale.equals(new THREE.Vector3(1, 1, 1))) continue;
    const inv = node.matrixWorld.clone().invert();
    const parts: MeshPart[] = [];
    let ok = true;
    const visit = (o: THREE.Object3D): void => {
      for (const c of o.children) {
        if (isMotion.has(c) || !ok) continue;
        const m = c as THREE.Mesh;
        if (m.isMesh) {
          const g = m.geometry;
          const pos = g.getAttribute('position');
          const body = g.getAttribute('_body');
          if (!pos || !body) {
            ok = false;
            return;
          }
          // its vertices in the node's frame, then robot axes and inches (the node is the origin)
          const to = new THREE.Matrix4().multiplyMatrices(toRobotM, new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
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
          parts.push({ positions, indices: g.index ? Uint32Array.from(g.index.array as ArrayLike<number>) : null, color: [0, 0, 0], name: '', body: ids });
        }
        visit(c);
      }
    };
    visit(node);
    if (!ok || !parts.length) continue;
    const bodies = new Set<number>();
    for (const p of parts) for (const b of p.body!) bodies.add(b);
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
    node.position.add(d);
    for (const c of node.children) c.position.sub(d);
    const raw = node.userData.dsim as Record<string, unknown>;
    node.userData.dsim = { ...raw, axis: [a.x, a.y, a.z], radius: on.radius, line: SPIN_LINE };
    node.updateMatrixWorld(true);
    moved++;
  }
  return moved;
}

