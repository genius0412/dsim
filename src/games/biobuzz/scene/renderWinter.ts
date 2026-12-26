import * as THREE from 'three';
import type { EnvironmentDef } from '../graphics/environments';
import { WINTER_EYE_R, WINTER_FLOOR_Z, WINTER_NEAR_EYE_R, winterLayout, type WinterLayout, type WinterLevel, type WinterTree } from '../graphics/winterLayout';
import { TREE_H, TREE_R, Soup, bakeBulbs, bulbSoup, garland, gifts, lightString, skirt, snowfall, snowfield, treeSoup, type Bulb } from './renderWinterParts';

/**
 * THE WINTER DECOR ROUND THE FIELD (owner, 2026-12-26: "optional holiday/winter effects and decor all
 * around that can be turned off"). A LAZY chunk: `renderScene.ts` imports it only while `winterOn()`
 * says the decor shows, so a player with it off, or in any other month, never fetches it.
 *
 * Its own group beside the venue's, built for the venue that is live (`graphics/winterLayout.ts` has
 * the places and the rule that keeps them out of every sight line). It is drawn, and nothing else: no
 * light, no shadow cast or received, not in the room's reflections, so the field is lit exactly as it
 * is without it.
 *
 * COST, by level (`WINTER_CAPS`, which the RENDER lane holds):
 *   low     one draw: far trees and the bulbs, baked into one mesh
 *   medium  three: the trees (instanced), everything still (one mesh), the bulbs (instanced)
 *   high    the same with the full shapes
 * Outdoors adds the wild treeline (one instanced draw), and on High the falling snow (one draw of
 * points moved on the GPU). Nothing is written per frame but that snow's time.
 */
export const WINTER_CAPS: Record<WinterLevel, { draws: number; tris: number }> = {
  low: { draws: 1, tris: 15_000 },
  medium: { draws: 4, tris: 60_000 },
  high: { draws: 5, tris: 150_000 },
};

/** the bulbs' colour: a warm white, short of POLLEN's yellow */
const WARM = 0xffb566;
const BULB_POWER = 1.55;

export interface WinterOptions {
  level: WinterLevel;
  /** the row's modelled room is the live venue */
  model: boolean;
  /** the generated venue built its seating (`bbVenueDetail` high) */
  stands: boolean;
  /** falling snow: false under `prefers-reduced-motion` */
  motion: boolean;
}

/** the skirt's radius under a tree `h` tall */
const skirtR = (h: number): number => (h / TREE_H) * TREE_R * 0.86;

function instances(name: string, geo: THREE.BufferGeometry, mat: THREE.Material, at: readonly THREE.Matrix4[]): THREE.InstancedMesh {
  const m = new THREE.InstancedMesh(geo, mat, at.length);
  m.name = name;
  at.forEach((x, i) => m.setMatrixAt(i, x));
  m.instanceMatrix.needsUpdate = true;
  m.computeBoundingSphere();
  return m;
}

const treeMatrix = (t: WinterTree, i: number): THREE.Matrix4 =>
  new THREE.Matrix4().makeRotationZ(i * 2.4).scale(new THREE.Vector3().setScalar(t.h / TREE_H)).setPosition(t.x, t.y, t.z);

/** BUILD the decor for the live venue, or null where nothing is placed. Freed by `disposeObject3D`. */
export function buildWinterDecor(def: Pick<EnvironmentDef, 'id' | 'venue'>, o: WinterOptions): THREE.Group | null {
  const lay = winterLayout(def, o.model, o.stands);
  if (!lay) return null;
  const g = new THREE.Group();
  g.name = 'bb-winter';
  const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  solid.color.setScalar(lay.tone);
  // the near pieces go last in every buffer, so leaving them out is a shorter draw, not another one
  const last = <T extends { near?: boolean }>(a: readonly T[]): T[] => [...a.filter((x) => !x.near), ...a.filter((x) => x.near)];
  lay.trees = last(lay.trees);
  lay.lights = last(lay.lights);
  lay.garlands = last(lay.garlands);
  if (o.level === 'low') buildLow(g, lay, solid);
  else buildFull(g, lay, solid, o);
  return g;
}

/**
 * LEAVE THE NEAR PIECES OUT for an eye that has gone past where they stand, so none of them is ever
 * between it and the field (`WINTER_NEAR_EYE_R`). Costs one comparison on a frame that changes nothing.
 */
export function syncWinterNear(g: THREE.Object3D, eye: THREE.Vector3): void {
  const near = Math.hypot(eye.x, eye.y) < WINTER_NEAR_EYE_R;
  if (g.userData.near === near) return;
  g.userData.near = near;
  for (const c of g.children) {
    const far = c.userData.far as number | undefined;
    if (far === undefined) continue;
    c.visible = near || far > 0;
    if ((c as THREE.InstancedMesh).isInstancedMesh) (c as THREE.InstancedMesh).count = near ? (c as THREE.InstancedMesh).instanceMatrix.count : far;
    else (c as THREE.Mesh).geometry.setDrawRange(0, near ? Infinity : far);
  }
}

/** ONE DRAW for a machine that could not hold Medium: no wires, boxes or garland */
function buildLow(g: THREE.Group, lay: WinterLayout, solid: THREE.Material): void {
  const { soup } = treeSoup('mini', 3);
  const all = new Soup();
  let wild = 0;
  const pass = (near: boolean): void => {
    lay.trees.forEach((t, i) => {
      if (!!t.near !== near) return;
      // a quarter of the treeline is enough of a treeline
      if (t.wild && wild++ % 4) return;
      all.add(soup, t.x, t.y, t.z, t.h / TREE_H, i * 2.4);
      if (!t.wild && !lay.snow) skirt(all, t.x, t.y, t.z, skirtR(t.h), false);
    });
    const bulbs: Bulb[] = [];
    for (const r of lay.lights) if (!!r.near === near) lightString(all, r, 'low', bulbs);
    bakeBulbs(all, bulbs);
  };
  if (lay.snow) snowfield(all, lay.snow, WINTER_FLOOR_Z, false);
  pass(false);
  const far = all.triangles * 3;
  pass(true);
  const m = new THREE.Mesh(all.geometry(), solid);
  m.name = 'bb-winter:all';
  if (all.triangles * 3 > far) m.userData.far = far;
  g.add(m);
}

function buildFull(g: THREE.Group, lay: WinterLayout, solid: THREE.Material, o: WinterOptions): void {
  const high = o.level === 'high';
  const props = new Soup();
  const bulbs: Bulb[] = [];
  const dressed = lay.trees.filter((t) => !t.wild);
  const wild = lay.trees.filter((t) => t.wild);
  const tree = treeSoup(high ? 'high' : 'medium', 7);
  const at = dressed.map(treeMatrix);
  const v = new THREE.Vector3();
  const pass = (near: boolean): void => {
    dressed.forEach((t, i) => {
      if (!!t.near !== near) return;
      const k = t.h / TREE_H;
      for (const b of tree.bulbs) {
        v.set(b.x, b.y, b.z).applyMatrix4(at[i]);
        bulbs.push({ x: v.x, y: v.y, z: v.z, s: b.s * Math.max(0.85, k) });
      }
      // outdoors the trunk stands in the snow
      if (lay.snow) return;
      skirt(props, t.x, t.y, t.z, skirtR(t.h), high);
      gifts(props, t.x, t.y, t.z, skirtR(t.h), high ? t.gifts ?? 0 : Math.min(2, t.gifts ?? 0), i + 1);
    });
    for (const r of lay.lights) if (!!r.near === near) lightString(props, r, o.level, bulbs);
    lay.garlands.forEach((r, i) => {
      if (!!r.near === near) garland(props, r, o.level, bulbs, i + 1);
    });
  };
  if (lay.snow) snowfield(props, lay.snow, WINTER_FLOOR_Z, high);
  pass(false);
  const farProps = props.triangles * 3;
  const farBulbs = bulbs.length;
  pass(true);
  /** how much of a draw is left for an eye past the near pieces */
  const cut = (m: THREE.Object3D, far: number, all: number): void => {
    if (far < all) m.userData.far = far;
    g.add(m);
  };

  if (at.length) cut(instances('bb-winter:trees', tree.soup.geometry(), solid, at), dressed.filter((t) => !t.near).length, at.length);
  if (wild.length) g.add(instances('bb-winter:treeline', treeSoup(high ? 'far' : 'mini', 11).soup.geometry(), solid, wild.map(treeMatrix)));
  const still = new THREE.Mesh(props.geometry(), solid);
  still.name = 'bb-winter:props';
  cut(still, farProps, props.triangles * 3);

  if (bulbs.length) {
    const glow = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: WARM, emissiveIntensity: BULB_POWER, roughness: 1, metalness: 0 });
    // a lamp, to the bloom on Extreme, as the venue's own are (`renderVenue.ts`)
    glow.userData.bloomBase = BULB_POWER;
    const m4 = new THREE.Matrix4();
    const mats = bulbs.map((b) => m4.clone().makeScale(b.s, b.s, b.s).setPosition(b.x, b.y, b.z));
    cut(instances('bb-winter:bulbs', bulbSoup(high).geometry(), glow, mats), farBulbs, mats.length);
  }

  if (high && lay.snow && o.motion) {
    const fall = snowfall(1500, WINTER_EYE_R + 50, 1500, new THREE.Color(lay.snow.color).lerp(new THREE.Color(0xffffff), 0.55).getHex());
    g.add(fall);
    const u = (fall.material as THREE.ShaderMaterial).uniforms;
    /** `t`: the world's own clock in seconds, so a still, a paused replay and an export hold still */
    g.userData.tick = (t: number, px: number): void => {
      u.uTime.value = t;
      u.uPx.value = px;
    };
  }
}
