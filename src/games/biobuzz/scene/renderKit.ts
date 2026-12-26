/**
 * WHAT ONLY A HIGH ROBOT DRAWS, and what a robot holds. High, Ultra and Extreme; a lazy chunk with
 * `renderKitChassis.ts`, `renderKitIntake.ts` and `renderKitShapes.ts`, which `renderRobots.ts` fetches for the
 * first High robot (`bbLoadKit`), so Low and Medium neither download nor draw any of it.
 *
 * It works on a finished group: it swaps the geometry of the intake's named meshes and adds a few merged ones.
 * The body, its panels and the launchers are the same on every tier (`renderBody.ts`, `renderHeads.ts`).
 */
import * as THREE from 'three';
import type { RobotSpec } from '../../../types';
import { BB_NECTAR_R, BB_POLLEN_R } from '../config';
import { bbLauncherOf } from '../mechs';
import { type BbElementGeometries, loadElementGeometries } from './renderElementsGlb';
import { brokenBox, brokenRing, motorCan } from './renderKitShapes';
import { bbRegisterKit, kitMat, mixMat, paint, SHARED_GEO } from './renderRobots';
import { dressIntake } from './renderKitIntake';
import { dressChassis, dressTube } from './renderKitChassis';

// ── materials ────────────────────────────────────────────────────────────────────────────────

export { kitMat, mixMat, paint };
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

/** a place a held element is drawn: its node's meshes, POLLEN and NECTAR, and where element `i` of `n` sits */
export interface HeldSite {
  meshes: [THREE.InstancedMesh, THREE.InstancedMesh];
  /** which hopper entries it shows: all, or the next to leave of one kind (`null` = any) */
  pick: 'all' | 'next' | 'pollen' | 'nectar';
  at: (i: number, r: number) => [number, number, number];
}
const HELD_COLORS: Record<string, number> = { yellow: 0xf2d14b, red: 0xe2564d, blue: 0x007be1 };
/** the field's own elements, holes and all, once they land; a plain sphere until then */
let heldCad: BbElementGeometries | null = null;
let heldGeo: THREE.SphereGeometry | null = null;
export function heldSite(parent: THREE.Object3D, pick: HeldSite['pick'], n: number, at: HeldSite['at']): HeldSite {
  if (!heldGeo) {
    heldGeo = new THREE.SphereGeometry(1, 20, 14);
    SHARED_GEO.add(heldGeo);
    if (typeof window !== 'undefined')
      void loadElementGeometries().then(
        (g) => {
          SHARED_GEO.add(g.pollen).add(g.nectar);
          heldCad = g;
        },
        () => undefined,
      );
  }
  const one = (): THREE.InstancedMesh => {
    const mesh: THREE.InstancedMesh = new THREE.InstancedMesh(heldGeo!, kitMat('held', { roughness: 0.5, metalness: 0.02 }), n);
    mesh.name = 'bb-kit:held';
    mesh.count = 0;
    mesh.visible = false;
    mesh.frustumCulled = false;
    parent.add(mesh);
    return mesh;
  };
  return { meshes: [one(), one()], pick, at };
}
/** a flywheel a loaded robot turns, and which way */
export interface ShotWheel {
  node: THREE.Object3D;
  way: 1 | -1;
}
const M4 = new THREE.Matrix4();
const HC = new THREE.Color();
/** how fast a shooter's wheels are drawn turning, rad/s: slow enough that the hub's holes read the right
 *  way round at 60 frames a second */
const SHOT_WHEEL_SPIN = 22;
/** DRAW WHAT THE ROBOT HOLDS (`sync`, High): a dumper's bucket shows its whole load, a shooter the
 *  element next to leave, standing in its feed. Off `r.hopper` alone, redone when it changes. */
export function poseHeld(group: THREE.Object3D, hopper: readonly string[], dt: number): void {
  // a loaded shooter's wheels are up to speed
  if (hopper.length) for (const w of (group.userData.shotWheels as ShotWheel[] | undefined) ?? []) w.node.rotation.y += w.way * SHOT_WHEEL_SPIN * dt;
  const sites = group.userData.kitHeld as HeldSite[] | undefined;
  if (!sites) return;
  const key = `${hopper.join()}|${heldCad ? 'cad' : ''}`;
  if (group.userData.kitHeldKey === key) return;
  group.userData.kitHeldKey = key;
  for (const s of sites) {
    const list = s.pick === 'all' ? hopper : hopper.filter((c) => s.pick === 'next' || (c === 'yellow') === (s.pick === 'pollen')).slice(-1);
    s.meshes.forEach((mesh, kind) => {
      const geo = heldCad ? (kind ? heldCad.nectar : heldCad.pollen) : heldGeo!;
      mesh.geometry = geo;
      let k = 0;
      list.slice(0, mesh.instanceMatrix.count).forEach((c, i) => {
        if ((c !== 'yellow') !== !!kind) return;
        const r = kind ? BB_NECTAR_R : BB_POLLEN_R;
        const [x, y, z] = s.at(i, r);
        const f = heldCad ? 1 : r;
        mesh.setMatrixAt(k, M4.makeScale(f, f, f).setPosition(x, y, z));
        mesh.setColorAt(k++, HC.setHex(HELD_COLORS[c] ?? HELD_COLORS.yellow));
      });
      mesh.count = k;
      mesh.visible = k > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    });
  }
}

/** DRESS a finished High group. `renderRobots.ts` calls it last; imports never reach it. */
export function dressRobot(group: THREE.Group, spec: RobotSpec, id: number): void {
  dressChassis(group, spec);
  dressIntake(group);
  dressTube(group, id);
  const held: HeldSite[] = [];
  group.userData.kitHeld = held;
  const launcher = bbLauncherOf(spec, 0);
  // a shooter shows the element next to leave, standing in its feed; a dumper its whole load
  const heads = group.children.filter((o) => o.name === 'bb-turret' || o.name === 'bb-fixed-shooter');
  heads.forEach((t, i) => held.push(heldSite(t.userData.head as THREE.Object3D, launcher.kind === 'twinturret' ? (i ? 'nectar' : 'pollen') : 'next', 1, () => [0, 0, 1])));
  group.userData.shotWheels = heads.flatMap((t) => {
    const list: ShotWheel[] = [];
    // a wheel over the element turns against one under it: a topspin's, and a no spin's counter rollers
    t.traverse((o) => {
      const roller = o.name === 'bb-shot-roller';
      if (roller || o.name === 'bb-turret-flywheel') list.push({ node: o, way: roller || spec.sandbox?.shot === 'topspin' ? -1 : 1 });
    });
    return list;
  });
  const arm = group.userData.dumpArm as THREE.Object3D | undefined;
  if (arm) held.push(heldSite(arm, 'all', 4, arm.userData.seat as HeldSite['at']));
}

// ── registered with the scene chunk as this module loads (`bbLoadKit`) ─────────────────────────
bbRegisterKit({ dress: dressRobot, held: poseHeld, brokenBox, brokenRing, motorCan });
