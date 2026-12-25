/**
 * THE HIGH ROBOT'S BUILD KIT: what its three files share (`kitChassis.ts`, `renderKitShooter.ts`,
 * `kitIntake.ts`), and what a robot holds. Drawn on High, Ultra and Extreme only. Ships in the bay's lazy chunk
 * (`renderBay.ts` registers it), so Low and Medium neither download nor draw any of it.
 *
 * It works on a finished group: `deck` gives `buildFrame` the High deck, `dress` swaps the geometry
 * of named meshes and adds a few merged ones. Node names, pivots and the footprint are
 * `renderRobots.ts`'s and stay as they were. No part glows.
 */
import * as THREE from 'three';
import type { Alliance, RobotSpec } from '../../../types';
import { BB_NECTAR_R, BB_POLLEN_R } from '../config';
import { bbLauncherOf } from '../mechs';
import { dressShooter } from './renderKitShooter';
import { SHARED_GEO, SHARED_MAT } from './renderRobots';
import { dressIntake } from './kitIntake';
import { dressChassis, dressDumper, dressTube } from './kitChassis';

// ── materials ────────────────────────────────────────────────────────────────────────────────

const MATS = new Map<string, THREE.MeshStandardMaterial>();
/** a material every robot shares: never disposed with a group, and twinned once by the physical
 *  tier even though it carries a map (`userData.bbShared`, `renderSurfaceRobots.ts`) */
export function kitMat(key: string, p: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  let m = MATS.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial(p);
    m.userData.bbShared = true;
    MATS.set(key, m);
    SHARED_MAT.add(m);
  }
  return m;
}
/** small parts of many colours in one mesh */
export const mixMat = (): THREE.MeshStandardMaterial => kitMat('mix', { vertexColors: true, roughness: 0.55, metalness: 0.15 });
const TINT = new THREE.Color();
/** paint a part for `mixMat` */
export function paint(g: THREE.BufferGeometry, hex: string): THREE.BufferGeometry {
  TINT.set(hex);
  const n = g.getAttribute('position').count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) TINT.toArray(c, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

export const BLACK = '#15181d';
export const STEEL = '#b9c0c9';
export const PRINT = '#23282f';

/** a disc or post about an axis: `x`, `y` or `z` */
export function rod(r: number, len: number, axis: 'x' | 'y' | 'z', x: number, y: number, z: number, seg = 14): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, len, seg);
  if (axis === 'x') g.rotateZ(Math.PI / 2);
  else if (axis === 'z') g.rotateX(Math.PI / 2);
  return g.translate(x, y, z);
}

// ── the parts ────────────────────────────────────────────────────────────────────────────────

/** a flanged bearing on a plate, its boss toward `s` along y */
export function bearing(x: number, z: number, y: number, s: 1 | -1, r = 0.42): THREE.BufferGeometry[] {
  return [
    paint(rod(r, 0.09, 'y', x, y + s * 0.045, z, 18), STEEL),
    paint(rod(r * 0.68, 0.05, 'y', x, y + s * 0.11, z, 16), '#3a4049'),
    paint(rod(r * 0.42, 0.24, 'y', x, y + s * 0.12, z, 6), STEEL),
  ];
}
/** a socket-head screw on a plate along y */
export const screwY = (x: number, z: number, y: number, s: 1 | -1, r = 0.13): THREE.BufferGeometry => paint(rod(r, 0.12, 'y', x, y + s * 0.06, z, 8), '#2b3038');

// ── the elements a robot holds ───────────────────────────────────────────────────────────────

/** a place a held element is drawn: its node's mesh, and where element `i` of `n` sits */
export interface HeldSite {
  mesh: THREE.InstancedMesh;
  /** which hopper entries it shows: all, or the next to leave of one kind (`null` = any) */
  pick: 'all' | 'next' | 'pollen' | 'nectar';
  at: (i: number, r: number) => [number, number, number];
}
const HELD_COLORS: Record<string, number> = { yellow: 0xf2d14b, red: 0xe2564d, blue: 0x007be1 };
let heldGeo: THREE.SphereGeometry | null = null;
export function heldSite(parent: THREE.Object3D, pick: HeldSite['pick'], n: number, at: HeldSite['at']): HeldSite {
  if (!heldGeo) {
    heldGeo = new THREE.SphereGeometry(1, 20, 14);
    SHARED_GEO.add(heldGeo);
  }
  const mesh = new THREE.InstancedMesh(heldGeo, kitMat('held', { roughness: 0.5, metalness: 0.02 }), n);
  mesh.name = 'bb-kit:held';
  mesh.count = 0;
  mesh.visible = false;
  mesh.frustumCulled = false;
  parent.add(mesh);
  return { mesh, pick, at };
}
const M4 = new THREE.Matrix4();
const HC = new THREE.Color();
/** DRAW WHAT THE ROBOT HOLDS (`sync`, High): a dumper's bucket shows its whole load, a shooter the
 *  element next to leave, standing in its feed. Off `r.hopper` alone, redone when it changes. */
export function poseHeld(group: THREE.Object3D, hopper: readonly string[]): void {
  const sites = group.userData.kitHeld as HeldSite[] | undefined;
  if (!sites) return;
  const key = hopper.join();
  if (group.userData.kitHeldKey === key) return;
  group.userData.kitHeldKey = key;
  for (const s of sites) {
    const list = s.pick === 'all' ? hopper : hopper.filter((c) => s.pick === 'next' || (c === 'yellow') === (s.pick === 'pollen')).slice(-1);
    const n = Math.min(list.length, s.mesh.instanceMatrix.count);
    for (let i = 0; i < n; i++) {
      const r = list[i] === 'yellow' ? BB_POLLEN_R : BB_NECTAR_R;
      const [x, y, z] = s.at(i, r);
      s.mesh.setMatrixAt(i, M4.makeScale(r, r, r).setPosition(x, y, z));
      s.mesh.setColorAt(i, HC.setHex(HELD_COLORS[list[i]] ?? HELD_COLORS.yellow));
    }
    s.mesh.count = n;
    s.mesh.visible = n > 0;
    s.mesh.instanceMatrix.needsUpdate = true;
    if (s.mesh.instanceColor) s.mesh.instanceColor.needsUpdate = true;
  }
}

/** DRESS a finished High group. `renderRobots.ts` calls it last; imports never reach it. */
export function dressRobot(group: THREE.Group, spec: RobotSpec, id: number, _alliance: Alliance, accent: string): void {
  dressChassis(group, spec, id);
  dressIntake(group);
  dressTube(group, id);

  const held: HeldSite[] = [];
  group.userData.kitHeld = held;
  const launcher = bbLauncherOf(spec, 0);
  let which: 0 | 1 = 0;
  for (const t of [...group.children]) {
    if (t.name === 'bb-turret') {
      dressShooter(t, spec, which, accent);
      const pick = launcher.kind === 'twinturret' ? (which ? 'nectar' : 'pollen') : 'next';
      held.push(heldSite(t.userData.head as THREE.Object3D, pick, 1, () => [0, 0, 1]));
      which = 1;
    } else if (t.name === 'bb-fixed-shooter') {
      dressShooter(t, spec, 0, accent);
      const head = t.getObjectByName('bb-fixed-head');
      if (head) held.push(heldSite(head, 'next', 1, () => [0, 0, 1]));
    }
  }
  if (launcher.kind === 'dumper') dressDumper(group, spec, launcher.mount);
}
