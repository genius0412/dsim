/**
 * THE PARTS OF THE SCENE'S ROBOTS THAT LOAD LATE: an imported robot (`renderImportedRobot.ts`) and the sandbox's
 * heads (`renderShotHeads.ts`). Each chunk registers itself here as it loads. Both
 * places that draw robots, the match scene and the builder preview, go through `buildRobotGroup` and key
 * their rebuilds on `lateKey`, so such a robot is drawn as nothing until its chunk lands and rebuilt when it does.
 *
 * OPTIONAL CHUNKS (`loadOptionalChunk`): a failure never reloads the page. Each is tried `TRIES` times, then
 * given up for the page: an import is its hull as a plain block (`importStandIn`), a sandbox head the
 * standard one (`plainShot`).
 */
import * as THREE from 'three';
import type { Alliance, ImportedRobot, RobotSpec, RobotState, World } from '../../../types';
import { loadOptionalChunk } from '../../../optionalChunks';
import type { BbHeadDims } from '../config';
import type { HeadLay, HeadPart } from './renderHeads';
import type { BbWheelDetail } from './renderRobots';

export interface ImportHooks {
  build(spec: RobotSpec, imp: ImportedRobot, id: number, alliance: Alliance, detail: BbWheelDetail): THREE.Group;
  /** its own moving parts and tilting hoods, for this frame */
  pose(group: THREE.Group, world: World, r: RobotState, dt: number, wheelSpin: boolean, dir: 1 | -1): void;
  /** the mesh half of the rebuild key; asking starts the mesh's load */
  key(spec: RobotSpec): string;
  settled(specs: readonly RobotSpec[]): Promise<void>;
  /** is this geometry or material a mesh template's, never a robot group's to free? */
  shared(o: object): boolean;
  release(group: THREE.Object3D): void;
}

const TRIES = 3;
let hooks: ImportHooks | null = null;
let loading: Promise<void> | null = null;
let gone = false;
const listeners = new Set<() => void>();

/** called once, by the chunk as it loads */
export function registerImports(h: ImportHooks): void {
  hooks = h;
  lateChanged();
}
/** an import may look different now: the chunk landed or was given up, or a mesh was parsed */
export function lateChanged(): void {
  for (const f of [...listeners]) f();
}
/** be told (`lateChanged`): the preview only rebuilds when React hands it a spec. Returns the unsubscribe */
export function onLateChange(f: () => void): () => void {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
}
export const importHooks = (): ImportHooks | null => hooks;
/** the chunk is not coming */
export const importsGone = (): boolean => gone;

/** an import's hull extruded to its own height, 0.5 in off the floor: what stands in for it then */
export function importBlock(imp: ImportedRobot): THREE.BufferGeometry {
  const hull = new THREE.Shape(imp.hull.map((p) => new THREE.Vector2(p.x, p.y)));
  return new THREE.ExtrudeGeometry(hull, { depth: imp.heightIn - 0.5, bevelEnabled: false }).translate(0, 0, 0.5);
}

/** fetch optional chunk `name` until `landed` or `TRIES` are spent; never rejects */
async function fetchLate(name: string, landed: () => boolean, load: () => Promise<unknown>, wait: number): Promise<boolean> {
  for (let n = 1; !landed() && n <= TRIES; n++) {
    if (n > 1) await new Promise((r) => setTimeout(r, wait * (n - 1)));
    await loadOptionalChunk(name, load).catch(() => {});
  }
  return landed();
}

/** fetch the imports' chunk, once a page; resolves when it has landed or been given up */
export function loadImports(load: () => Promise<unknown> = () => import('./renderImportedRobot'), wait = 500): Promise<void> {
  return (loading ??= fetchLate('renderImportedRobot', () => !!hooks, load, wait).then((ok) => {
    if (ok) return;
    gone = true;
    lateChanged();
  }));
}

/** what a sandbox head is built with (`renderShotHeads.ts`) */
export interface ShotHooks {
  /** no spin: the three counter rollers on the pitch node, and what stands behind the feed */
  carriage(pitch: THREE.Group, H: BbHeadDims, part: HeadPart, detail: BbWheelDetail): void;
  rails(axle: THREE.Group, H: BbHeadDims, part: HeadPart, detail: BbWheelDetail, print: string): void;
  /** topspin: the fixed ramp and the wall behind the feed, and the shoe on the pitch node */
  ramp(axle: THREE.Group, H: BbHeadDims, part: HeadPart, detail: BbWheelDetail, lay: HeadLay, print: string): void;
  shoe(pitch: THREE.Group, H: BbHeadDims, part: HeadPart, detail: BbWheelDetail, print: string): void;
  deflector(head: THREE.Group, pitch: THREE.Group, H: BbHeadDims, part: HeadPart, detail: BbWheelDetail, print: string): void;
}
let shots: ShotHooks | null = null;
let shotsLoading: Promise<void> | null = null;
let shotsGone = false;
export const shotHeads = (): ShotHooks | null => shots;
/** called once, by the chunk as it loads */
export function registerShots(h: ShotHooks): void {
  shots = h;
  lateChanged();
}
const wantsShots = (spec: RobotSpec): boolean => (spec.sandbox?.shot ?? 'backspin') !== 'backspin';
/** fetch the sandbox heads' chunk, on `loadImports`' terms */
export function loadShots(load: () => Promise<unknown> = () => import('./renderShotHeads'), wait = 500): Promise<void> {
  return (shotsLoading ??= fetchLate('renderShotHeads', () => !!shots, load, wait).then((ok) => {
    if (ok) return;
    shotsGone = true;
    lateChanged();
  }));
}
/** the build to draw for `spec`: its own, or with the standard head where the chunk is not coming */
export function plainShot(spec: RobotSpec): RobotSpec {
  return shotsGone && !shots && wantsShots(spec) ? { ...spec, sandbox: { ...spec.sandbox!, shot: 'backspin' } } : spec;
}

type DecalPainter = typeof import('./renderDecal').paintDecal;
let decals: DecalPainter | null = null;
let decalsLoading: Promise<void> | null = null;
/** run `paint` with the decals' painter: now if it is in, else when it lands, else never (a plain deck) */
export async function withDecals(paint: (p: DecalPainter) => void): Promise<void> {
  if (!decals) {
    await (decalsLoading ??= loadOptionalChunk('renderDecal', () => import('./renderDecal')).then(
      (m) => {
        decals = m.paintDecal;
      },
      () => {
        decalsLoading = null; // the next decal asks again
      },
    ));
  }
  if (decals) paint(decals);
}

/** the key while a robot's chunk is on its way: it is not drawn yet */
export const LATE_WAIT = 'wait';
/** the half of a robot's rebuild key that loads late (`''` for a robot with neither an import nor a sandbox
 *  head); asking starts what it needs */
export function lateKey(spec: RobotSpec): string {
  let head = '';
  if (!shots && wantsShots(spec)) {
    void loadShots();
    if (!shotsGone) return LATE_WAIT;
    head = 'plain';
  }
  if (!spec.imported) return head;
  if (hooks) return head + hooks.key(spec);
  void loadImports();
  return gone ? 'block' : LATE_WAIT;
}

/** resolves once every robot among `specs` can be drawn as it will stay (`GameScene.assetsSettled`) */
export async function lateSettled(specs: readonly RobotSpec[]): Promise<void> {
  if (specs.some(wantsShots)) await loadShots();
  if (specs.some((s) => s.decal && s.decal !== 'none')) await withDecals(() => {});
  if (!specs.some((s) => s.imported)) return;
  await loadImports();
  await hooks?.settled(specs);
}

/** TEST ONLY: swap the module's state, returning what puts it back */
export function lateForTests(): () => void {
  const was = { hooks, loading, gone, shots, shotsLoading, shotsGone };
  hooks = null;
  loading = null;
  gone = false;
  shots = null;
  shotsLoading = null;
  shotsGone = false;
  return () => {
    ({ hooks, loading, gone, shots, shotsLoading, shotsGone } = was);
  };
}
