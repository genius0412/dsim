/**
 * The editor's 3D preview: the normalised model on field tiles, the 18-in cube, the measured hull
 * on the floor, the wheel contacts, a front arrow, and the mechanism placements. Everything is in
 * the MODEL frame (inches, +x front, +y left, +z up, origin at the footprint's box centre), which
 * does not move when a wheel is dragged. Renders on demand: a frame per control change or
 * `update`, nothing while idle.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { ImportedMech, Vec2 } from '../../types';
import { bodiesInBox, boxOf } from '../boxPick';
import { bbox, triangleBody, type MeshPart } from '../geometry';
import type { MotionPart } from '../types';
import { splitMoving } from './bakeScene';
import type { GizmoLayer } from './gizmo';
import { buildMeshGroup, creaseParts, disposeTree } from './meshGroup';

/** one placement the player can drag in the 3D view (MODEL frame, inches; `ui/mechMove.ts` writes it back) */
export interface GizmoHandle {
  /** `shooter`, `place`, `intake:front:from` ... (the editor's own key) */
  key: string;
  label: string;
  x: number;
  y: number;
  z: number;
  /** a point (a launcher, where it places), a span's end or middle, or a fixed launcher's FACING tip */
  shape: 'point' | 'end' | 'mid' | 'aim';
  /** a span's handles slide along one model axis only */
  axis?: 'x' | 'y';
  bad?: boolean;
}

/** what the view tells the editor when a handle is picked or moved */
export interface GizmoCallbacks {
  select(key: string | null): void;
  move(key: string, p: { x: number; y: number; z: number }): void;
}

export interface PreviewState {
  /** the normalised model, MODEL frame (compared by identity): what a click picks, and what is drawn
   *  unless `shown` is set */
  parts: MeshPart[] | null;
  /** every triangle of a model kept at Full detail, MODEL frame (compared by identity): drawn in place
   *  of `parts`, which stay the hidden mesh a click is tested against (`NormalisedModel.shownParts`) */
  shown?: MeshPart[] | null;
  hull: Vec2[] | null;
  /** FL, FR, BL, BR */
  wheels: Vec2[] | null;
  /** every floor-contact cluster */
  contacts: Vec2[] | null;
  /** the wheelbase centre */
  origin: Vec2 | null;
  mech: ImportedMech | null;
  size: { length: number; width: number; height: number } | null;
  showCube: boolean;
  /** draw the shape physics uses: the footprint hull as a prism up to the model's height */
  showCollision: boolean;
  /** the moving parts as measured (MODEL frame, starting pose; compared by identity) */
  motion: MotionPart[] | null;
  /** run every moving part (wheels roll, rollers and flywheels turn, a turret sweeps, a ramp deploys
   *  and folds) — the editor's way of showing what was set up */
  playing: boolean;
  /** bodies to tint: the moving part being edited (`active`), the others, and the part active in the parts list
   *  (`focus`, tinted as one under the pointer) */
  highlight: { active: number[]; others: number[]; focus?: number[] } | null;
  /** clicking a part reports its body (`onPickBody`); hovering tints it */
  picking: boolean;
  /**
   * BOX SELECT, while picking: a left drag (or one finger) draws a box and reports what it takes (`onPickBox`). The
   * right button turns the view, the middle one pans, two fingers turn and zoom. Off: the drag turns the view
   */
  boxing?: boolean;
  /** not picking, a click on a part, or on a shot's arrow, still reports it (the Moving parts step opens its row) */
  selectable?: boolean;
  /** bodies left out of the picture and of what a click can hit, so a part behind them can be clicked; compared by value */
  hidden?: readonly number[] | null;
  /** the bodies of the solid a body is in (`SolidIndex.peers`): hovering tints the whole solid */
  peers?: ((body: number) => readonly number[]) | null;
  /** the placements to edit in 3D, with the selected one under the move gizmo; null = none */
  gizmo: { handles: GizmoHandle[]; selected: string | null } | null;
  /**
   * THE MOVING PART BEING EDITED (its row, `MotionPart.group`): its axle or hinge drawn as a thin line, and, with
   * `pose: 'loop'`, it alone runs on a loop (what is geared to it and what rides it too), resting while the
   * pointer is over the view so a click picks a part where it is drawn. `start` and `end` hold it at either end
   * of its travel (reduced motion: nothing loops). Null: none. Compared by value
   */
  focus?: { row: number; pose: 'loop' | 'start' | 'end' } | null;
  /** each launcher's shot at rest (MODEL frame, inches; degrees counter-clockwise from the front), drawn as an
   *  arrow; `on`: the one being edited. Compared by value */
  shots?: { at: [number, number, number]; deg: number; on: boolean }[] | null;
}

/** the editor's camera presets (lane 4) */
export type PreviewView = 'iso' | 'top' | 'front' | 'side';

export interface PreviewController {
  update(state: Partial<PreviewState>): void;
  resize(width: number, height: number): void;
  /** back to the default 3/4 view */
  resetView(): void;
  /** one of the camera presets, framed on the model */
  setView(view: PreviewView): void;
  /** called with the body under a click while `picking` or `selectable` (`shift`: the one body, not its axle;
   *  `alt`: hide it). A click on a shot's arrow, while `selectable` and not picking: body −1, `shot` its index */
  onPickBody(cb: ((body: number, shift: boolean, alt: boolean, shot?: number) => void) | null): void;
  /** called with the bodies a box took while `boxing` (`bodiesInBox`; none is not reported). `leaving`: Ctrl or
   *  Command held at the end, take them out; `alt`: hide them */
  onPickBox(cb: ((bodies: number[], leaving: boolean, alt: boolean) => void) | null): void;
  /** called when a placement handle is picked or dragged while `gizmo` is set */
  onGizmo(cb: GizmoCallbacks | null): void;
  dispose(): void;
}

const TILE_IN = 24;
const CUBE_IN = 18;
const COLORS = {
  tile: 0x5c6066,
  seam: 0x3a3d42,
  cube: 0xd8dde3,
  cubeOver: 0xf0a020,
  hull: 0x3fb6ff,
  wheel: 0x58d68d,
  contact: 0xb0b8c0,
  origin: 0xffffff,
  front: 0xffffff,
  intake: 0x58d68d,
  shooter: 0xff7a45,
  place: 0xc58cff,
  pickActive: 0x36c5ff,
  pickOther: 0xffb347,
  pickHover: 0xffffff,
};

function line(points: THREE.Vector3[], color: number, loop = false): THREE.Line {
  const g = new THREE.BufferGeometry().setFromPoints(points);
  const m = new THREE.LineBasicMaterial({ color, depthTest: true });
  return loop ? new THREE.LineLoop(g, m) : new THREE.Line(g, m);
}

function marker(radius: number, color: number): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.12, 24), new THREE.MeshBasicMaterial({ color }));
  m.rotation.x = Math.PI / 2; // cylinder axis y → z
  return m;
}

export function createPreview(canvas: HTMLCanvasElement, initial: Partial<PreviewState> = {}): PreviewController {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, globalThis.devicePixelRatio || 1));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  // something for a metal finish to reflect (`finishOf`): the match lights robots the same way
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envMap = pmrem.fromScene(room, 0.04).texture;
  room.dispose();
  pmrem.dispose();
  scene.environment = envMap;
  scene.environmentIntensity = 0.4;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x50555c, 1.6));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(30, 20, 60);
  scene.add(key);

  // three tiles a side, with seams
  const floor = new THREE.Group();
  const tiles = new THREE.Mesh(new THREE.PlaneGeometry(TILE_IN * 3, TILE_IN * 3), new THREE.MeshStandardMaterial({ color: COLORS.tile, roughness: 0.95 }));
  floor.add(tiles);
  for (let i = -1; i <= 2; i++) {
    const c = (i - 0.5) * TILE_IN;
    floor.add(line([new THREE.Vector3(c, -1.5 * TILE_IN, 0.01), new THREE.Vector3(c, 1.5 * TILE_IN, 0.01)], COLORS.seam));
    floor.add(line([new THREE.Vector3(-1.5 * TILE_IN, c, 0.01), new THREE.Vector3(1.5 * TILE_IN, c, 0.01)], COLORS.seam));
  }
  scene.add(floor);

  const cubeMat = new THREE.LineBasicMaterial({ color: COLORS.cube, transparent: true, opacity: 0.7 });
  const cube = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(CUBE_IN, CUBE_IN, CUBE_IN)), cubeMat);
  cube.position.set(0, 0, CUBE_IN / 2);
  scene.add(cube);

  const overlays = new THREE.Group();
  scene.add(overlays);
  let model: THREE.Group | null = null;
  /** what a click is tested against when `shown` is drawn: the measured parts, never drawn, so the
   *  ray walks a quarter of a million triangles and not every one of the CAD */
  let pickModel: THREE.Group | null = null;

  const camera = new THREE.PerspectiveCamera(35, 1, 0.5, 2000);
  camera.up.set(0, 0, 1);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = false;
  controls.maxPolarAngle = Math.PI * 0.495;
  controls.minDistance = 10;
  controls.maxDistance = 250;
  // box select needs the left drag and one finger; what they did goes to the right button and two fingers
  const turnMouse = { ...controls.mouseButtons };
  const turnTouch = { ...controls.touches };
  let boxOn = false;
  const syncButtons = (): void => {
    const on = !!state.boxing && state.picking;
    if (on === boxOn) return;
    boxOn = on;
    controls.mouseButtons = on ? { LEFT: null, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE } : { ...turnMouse };
    controls.touches = on ? { ONE: null, TWO: THREE.TOUCH.DOLLY_ROTATE } : { ...turnTouch };
    dropDrag();
    if (hover < 0) canvas.style.cursor = on ? 'crosshair' : '';
  };

  const state: PreviewState = {
    parts: null,
    shown: null,
    hull: null,
    wheels: null,
    contacts: null,
    origin: null,
    mech: null,
    size: null,
    showCube: true,
    showCollision: false,
    motion: null,
    playing: false,
    highlight: null,
    picking: false,
    gizmo: null,
  };
  /** the moving parts' nodes, posed by the play loop */
  let moving: { node: THREE.Object3D; part: MotionPart; turret: number; angle: number; rest: THREE.Vector3 }[] = [];
  const tints = new THREE.Group();
  scene.add(tints);
  let hover = -1;
  let pickCb: ((body: number, shift: boolean, alt: boolean, shot?: number) => void) | null = null;
  let boxCb: ((bodies: number[], leaving: boolean, alt: boolean) => void) | null = null;
  /** the box being drawn, over the canvas */
  let boxEl: HTMLDivElement | null = null;
  const endBox = (): void => {
    boxEl?.remove();
    boxEl = null;
  };

  let frame = 0;
  const render = (): void => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      renderer.render(scene, camera);
    });
  };
  controls.addEventListener('change', render);

  const resetView = (): void => setView('iso');
  function setView(view: PreviewView): void {
    const h = state.size?.height ?? 12;
    controls.target.set(0, 0, h / 2);
    // straight down needs an up that is not the view axis: front (+x) up on screen
    camera.up.set(0, 0, 1);
    if (view === 'top') {
      camera.position.set(0.01, 0, 70 + h);
      camera.up.set(1, 0, 0);
    } else if (view === 'front') camera.position.set(62, 0, h / 2 + 4);
    else if (view === 'side') camera.position.set(0, 62, h / 2 + 4);
    else camera.position.set(36, 30, 26 + h / 2);
    camera.lookAt(controls.target);
    controls.update();
    camera.up.set(0, 0, 1);
    render();
  }

  const rebuildOverlays = (): void => {
    disposeTree(overlays);
    overlays.clear();
    const z = 0.06;
    if (state.hull && state.hull.length >= 3) {
      overlays.add(line(state.hull.map((p) => new THREE.Vector3(p.x, p.y, z)), COLORS.hull, true));
      // front arrow just past the hull's front edge
      const b = bbox(state.hull);
      const arrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(b.maxX + 1.5, (b.minY + b.maxY) / 2, z), 5, COLORS.front, 1.6, 1.2);
      overlays.add(arrow);
    }
    for (const c of state.contacts ?? []) {
      const m = marker(0.35, COLORS.contact);
      m.position.set(c.x, c.y, z);
      overlays.add(m);
    }
    for (const w of state.wheels ?? []) {
      const m = marker(0.8, COLORS.wheel);
      m.position.set(w.x, w.y, z + 0.02);
      overlays.add(m);
    }
    if (state.origin) {
      const o = state.origin;
      overlays.add(line([new THREE.Vector3(o.x - 1, o.y, z), new THREE.Vector3(o.x + 1, o.y, z)], COLORS.origin));
      overlays.add(line([new THREE.Vector3(o.x, o.y - 1, z), new THREE.Vector3(o.x, o.y + 1, z)], COLORS.origin));
    }
    const mech = state.mech;
    if (mech && state.hull && state.hull.length >= 3) {
      const b = bbox(state.hull);
      for (const it of mech.intakes ?? []) {
        const zz = 0.5;
        const pts =
          it.edge === 'front'
            ? [new THREE.Vector3(b.maxX, it.from, zz), new THREE.Vector3(b.maxX, it.to, zz)]
            : it.edge === 'back'
              ? [new THREE.Vector3(b.minX, it.from, zz), new THREE.Vector3(b.minX, it.to, zz)]
              : it.edge === 'left'
                ? [new THREE.Vector3(it.from, b.maxY, zz), new THREE.Vector3(it.to, b.maxY, zz)]
                : [new THREE.Vector3(it.from, b.minY, zz), new THREE.Vector3(it.to, b.minY, zz)];
        const dir = new THREE.Vector3().subVectors(pts[1], pts[0]);
        const bar = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.6, Math.abs(dir.x)), Math.max(0.6, Math.abs(dir.y)), 0.6), new THREE.MeshBasicMaterial({ color: COLORS.intake }));
        bar.position.copy(pts[0]).add(pts[1]).multiplyScalar(0.5);
        overlays.add(bar);
      }
      for (const [p, color] of [[mech.shooter, COLORS.shooter], [mech.place, COLORS.place]] as const) {
        if (!p) continue;
        const s = new THREE.Mesh(new THREE.SphereGeometry(0.7, 16, 12), new THREE.MeshBasicMaterial({ color }));
        s.position.set(p.x, p.y, p.z);
        overlays.add(s);
        overlays.add(line([new THREE.Vector3(p.x, p.y, 0.05), new THREE.Vector3(p.x, p.y, p.z)], color));
      }
    }
    if (state.showCollision && state.hull && state.hull.length >= 3 && state.size) {
      const top = state.size.height;
      const ring = (z: number): THREE.Vector3[] => state.hull!.map((p) => new THREE.Vector3(p.x, p.y, z));
      overlays.add(line(ring(top), COLORS.hull, true));
      for (const p of state.hull) overlays.add(line([new THREE.Vector3(p.x, p.y, z), new THREE.Vector3(p.x, p.y, top)], COLORS.hull));
    }
    // each launcher's shot, the one being edited in the selection colour
    for (const s of state.shots ?? []) {
      const r = (s.deg * Math.PI) / 180;
      overlays.add(new THREE.ArrowHelper(new THREE.Vector3(Math.cos(r), Math.sin(r), 0), new THREE.Vector3(...s.at), s.on ? 7 : 5, s.on ? COLORS.pickActive : COLORS.shooter, 1.4, 1));
    }
    // the edited part's axle, hinge or rail: a thin line through its pivot, a little longer than the part
    // reaches along it at rest
    const f = state.focus;
    if (f) {
      for (const m of moving) {
        if (m.part.group !== f.row) continue;
        const a = new THREE.Vector3(...m.part.axis).normalize();
        const pivot = new THREE.Vector3(...m.part.pivot);
        let half = Math.max(1.5, m.part.radius + 1);
        const box = new THREE.Box3();
        // the node's own meshes, in its own frame (their vertices are shifted to its pivot); a rider is a node
        for (const c of m.node.children) {
          const g = (c as THREE.Mesh).isMesh ? (c as THREE.Mesh).geometry : null;
          if (!g) continue;
          if (!g.boundingBox) g.computeBoundingBox();
          if (g.boundingBox) box.union(g.boundingBox);
        }
        if (!box.isEmpty()) {
          const s = box.getSize(new THREE.Vector3());
          const c = box.getCenter(new THREE.Vector3());
          half = Math.max(half, Math.abs(c.dot(a)) + 0.5 * (Math.abs(s.x * a.x) + Math.abs(s.y * a.y) + Math.abs(s.z * a.z)) + 1);
        }
        // drawn through the part: an axle sits inside what turns on it
        const axle = line([pivot.clone().addScaledVector(a, -half - 1.5), pivot.clone().addScaledVector(a, half + 1.5)], COLORS.pickActive);
        (axle.material as THREE.LineBasicMaterial).depthTest = false;
        axle.renderOrder = 2;
        overlays.add(axle);
      }
    }
    const over = !!state.size && Math.max(state.size.length, state.size.width, state.size.height) > CUBE_IN + 1 / 64;
    cubeMat.color.setHex(over ? COLORS.cubeOver : COLORS.cube);
    cube.visible = state.showCube;
  };

  /**
   * THE MODEL, with each moving part a node of its own at its pivot (the stored mesh's layout,
   * `bakeMesh.ts`), so the play loop can turn it about its axis; a rider is its carrier's child.
   */
  const buildModel = (): void => {
    if (model) {
      scene.remove(model);
      disposeTree(model);
      model = null;
    }
    if (pickModel) {
      disposeTree(pickModel);
      pickModel = null;
    }
    moving = [];
    if (!state.parts) return;
    // hidden parts are out of the picture and of the click test alike
    const hide = state.hidden?.length ? [{ bodies: state.hidden }] : null;
    const visible = (ps: MeshPart[]): MeshPart[] => (hide ? splitMoving(ps, hide).rest : ps);
    if (state.shown) {
      pickModel = buildMeshGroup(visible(state.parts), 'pick');
      pickModel.updateMatrixWorld(true);
    }
    const parts = creaseParts(visible(state.shown ?? state.parts));
    const motion = state.motion ?? [];
    const { rest, moving: groups } = splitMoving(parts, motion);
    model = buildMeshGroup(rest, 'preview');
    const nodes: (THREE.Group | null)[] = motion.map(() => null);
    let turrets = 0;
    const make = (i: number, depth = 0): THREE.Group | null => {
      if (nodes[i] || depth > 8) return nodes[i];
      const m = motion[i];
      const parent = m.parent >= 0 && m.parent !== i ? make(m.parent, depth + 1) : null;
      const node = new THREE.Group();
      const base = parent ? motion[m.parent].pivot : [0, 0, 0];
      node.position.set(m.pivot[0] - base[0], m.pivot[1] - base[1], m.pivot[2] - base[2]);
      const shifted = groups[i].map((p) => {
        const a = new Float32Array(p.positions.length);
        for (let k = 0; k < a.length; k += 3) {
          a[k] = p.positions[k] - m.pivot[0];
          a[k + 1] = p.positions[k + 1] - m.pivot[1];
          a[k + 2] = p.positions[k + 2] - m.pivot[2];
        }
        return { ...p, positions: a };
      });
      const meshes = buildMeshGroup(shifted, 'moving');
      for (const c of [...meshes.children]) node.add(c);
      (parent ?? model!).add(node);
      nodes[i] = node;
      moving.push({ node, part: m, turret: m.role === 'turret' ? turrets++ : 0, angle: 0, rest: node.position.clone() });
      return node;
    };
    for (let i = 0; i < motion.length; i++) make(i);
    scene.add(model);
  };

  /** the triangles of `bodies` as one tinted overlay (starting pose; picking stops the play loop) */
  const tint = (bodies: ReadonlySet<number>, color: number, opacity: number): THREE.Mesh | null => {
    if (!state.parts || !bodies.size) return null;
    const hidden = new Set(state.hidden ?? []);
    const pos: number[] = [];
    for (const p of state.parts) {
      if (!p.body) continue;
      const n = Math.floor((p.indices ? p.indices.length : p.positions.length / 3) / 3);
      for (let t = 0; t < n; t++) {
        const tb = triangleBody(p, t);
        if (!bodies.has(tb) || hidden.has(tb)) continue;
        for (let c = 0; c < 3; c++) {
          const v = p.indices ? p.indices[3 * t + c] : 3 * t + c;
          pos.push(p.positions[3 * v], p.positions[3 * v + 1], p.positions[3 * v + 2]);
        }
      }
    }
    if (!pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    return new THREE.Mesh(g, mat);
  };
  const rebuildTints = (): void => {
    disposeTree(tints);
    tints.clear();
    // the tints are drawn in the starting pose: not while the edited part is out of it
    const h = focusMoved() ? null : state.highlight;
    const others = tint(new Set(h?.others ?? []), COLORS.pickOther, 0.35);
    const active = tint(new Set(h?.active ?? []), COLORS.pickActive, 0.55);
    const hov = state.picking && hover >= 0 ? tint(new Set(state.peers ? state.peers(hover) : [hover]), COLORS.pickHover, 0.45) : null;
    const listed = h?.focus?.length ? tint(new Set(h.focus), COLORS.pickHover, 0.45) : null;
    for (const m of [others, active, hov, listed]) if (m) tints.add(m);
  };

  // ---- placement handles: drawn, picked and moved in 3D by `gizmo.ts` -----------------------------
  // LAZY (bundleaudit's `gizmo` route): the layer and three's TransformControls are fetched the first
  // time a state carries `gizmo`, so the engine chunk carries neither for the steps that do not edit a
  // placement. Until the layer lands the view shows no handles; the map and the fields still move them.
  let layer: GizmoLayer | null = null;
  let layerLoad: Promise<void> | null = null;
  let disposed = false;
  let gizmoCb: GizmoCallbacks | null = null;
  const loadLayer = (): void => {
    if (layerLoad) return;
    layerLoad = import('./gizmo').then(
      ({ createGizmoLayer }) => {
        if (disposed) return;
        layer = createGizmoLayer({
          scene,
          camera,
          canvas,
          controls,
          render,
          state,
          callbacks: () => gizmoCb,
          colors: { intake: COLORS.intake, shooter: COLORS.shooter, place: COLORS.place },
        });
        layer.update(null);
        render();
      },
      (err) => {
        // offline, or a deploy replaced the chunk: the map and the fields still move the placements
        console.warn('[import] the 3D handles did not load', err);
        layerLoad = null;
      },
    );
  };
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  // ---- picking: a click (not a drag) on a part reports its body ---------------------------------
  const bodyAt = (clientX: number, clientY: number): number => {
    const target = pickModel ?? model;
    if (!target) return -1;
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return -1;
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObject(target, true)[0];
    const geo = (hit?.object as THREE.Mesh | undefined)?.geometry as THREE.BufferGeometry | undefined;
    const attr = geo?.getAttribute('_body');
    if (!hit?.face || !attr) return -1;
    return Math.round(attr.getX(hit.face.a));
  };
  /** the shot arrow a click is on (within 8 px of its shaft on screen), or −1 */
  const shotAt = (clientX: number, clientY: number): number => {
    const r = canvas.getBoundingClientRect();
    const scr = (p: THREE.Vector3): { x: number; y: number } => {
      const v = p.clone().project(camera);
      return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
    };
    let best = -1;
    let near = 8;
    (state.shots ?? []).forEach((s, i) => {
      const a = new THREE.Vector3(...s.at);
      const rad = (s.deg * Math.PI) / 180;
      const tip = a.clone().add(new THREE.Vector3(Math.cos(rad), Math.sin(rad), 0).multiplyScalar(s.on ? 7 : 5));
      const p = scr(a);
      const q = scr(tip);
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const l2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((clientX - p.x) * dx + (clientY - p.y) * dy) / l2));
      const d = Math.hypot(clientX - (p.x + t * dx), clientY - (p.y + t * dy));
      if (d < near) {
        near = d;
        best = i;
      }
    });
    return best;
  };
  let down: { x: number; y: number; t: number; box: boolean } | null = null;
  let hoverAt = 0;
  /** the fingers and buttons down: a second one is a turn or a zoom, never a click or a box */
  const pointers = new Set<number>();
  const drawBox = (x: number, y: number): void => {
    const d = down;
    if (!d) return;
    if (!boxEl) {
      boxEl = document.createElement('div');
      boxEl.className = 'ds-import-box';
      canvas.parentElement?.appendChild(boxEl);
    }
    const r = canvas.getBoundingClientRect();
    const [x0, x1] = [Math.max(r.left, Math.min(d.x, x)), Math.min(r.right, Math.max(d.x, x))];
    const [y0, y1] = [Math.max(r.top, Math.min(d.y, y)), Math.min(r.bottom, Math.max(d.y, y))];
    boxEl.classList.toggle('cross', x < d.x);
    boxEl.style.left = `${x0 - r.left}px`;
    boxEl.style.top = `${y0 - r.top}px`;
    boxEl.style.width = `${Math.max(0, x1 - x0)}px`;
    boxEl.style.height = `${Math.max(0, y1 - y0)}px`;
  };
  const takeBox = (from: { x: number; y: number }, e: PointerEvent): void => {
    const r = canvas.getBoundingClientRect();
    if (!state.parts || !boxCb || !r.width || !r.height) return;
    const at = (x: number, y: number) => ({ x: ((x - r.left) / r.width) * 2 - 1, y: -((y - r.top) / r.height) * 2 + 1 });
    const { rect, mode } = boxOf(at(from.x, from.y), at(e.clientX, e.clientY));
    camera.updateMatrixWorld();
    const m = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const got = bodiesInBox(state.parts, m.elements, rect, mode, { hidden: state.hidden, peers: state.peers });
    if (got.length) boxCb(got, e.ctrlKey || e.metaKey, e.altKey);
  };
  const dropDrag = (): void => {
    down = null;
    endBox();
  };
  const onCancel = (e: PointerEvent): void => {
    pointers.delete(e.pointerId);
    dropDrag();
  };
  /** Escape lets go of the box being drawn, and is spent on it */
  const onBoxKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || !boxEl) return;
    e.preventDefault();
    e.stopPropagation();
    dropDrag();
  };
  const onDown = (e: PointerEvent): void => {
    if (e.isPrimary) pointers.clear();
    pointers.add(e.pointerId);
    if (pointers.size > 1) return dropDrag();
    // a click that confirms a G-grab is the grab's alone
    if (layer?.down(e.clientX, e.clientY)) return;
    down = { x: e.clientX, y: e.clientY, t: performance.now(), box: boxOn && e.button === 0 };
  };
  const onUp = (e: PointerEvent): void => {
    const d = down;
    const boxed = boxEl !== null;
    pointers.delete(e.pointerId);
    dropDrag();
    if (!d || e.button !== 0) return;
    if (boxed) return takeBox(d, e);
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5 || performance.now() - d.t > 600) return;
    if (state.gizmo) {
      layer?.click(e.clientX, e.clientY);
      return;
    }
    if (!(state.picking || state.selectable) || !pickCb) return;
    if (!state.picking) {
      const s = shotAt(e.clientX, e.clientY);
      if (s >= 0) return pickCb(-1, e.shiftKey, e.altKey, s);
    }
    const b = bodyAt(e.clientX, e.clientY);
    if (b >= 0) pickCb(b, e.shiftKey, e.altKey);
  };
  const onMove = (e: PointerEvent): void => {
    if (layer?.move(e.clientX, e.clientY, down !== null)) return;
    if (down?.box && (boxEl || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5)) return drawBox(e.clientX, e.clientY);
    if (!state.picking || down) return;
    const now = performance.now();
    if (now - hoverAt < 70) return;
    hoverAt = now;
    const b = bodyAt(e.clientX, e.clientY);
    if (b === hover) return;
    hover = b;
    canvas.style.cursor = b >= 0 ? 'pointer' : boxOn ? 'crosshair' : '';
    rebuildTints();
    render();
  };
  // the edited part's loop rests while the pointer is over the view, so a click picks a part where it is drawn
  let inside = false;
  const onEnter = (): void => {
    inside = true;
    syncPlay();
    rebuildTints();
    render();
  };
  const onLeave = (): void => {
    inside = false;
    hover = -1;
    canvas.style.cursor = boxOn ? 'crosshair' : '';
    syncPlay();
    rebuildTints();
    render();
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onCancel);
  window.addEventListener('keydown', onBoxKey, true);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerenter', onEnter);
  canvas.addEventListener('pointerleave', onLeave);

  // ---- play: every moving part runs, on a loop, until stopped -----------------------------------
  let playFrame = 0;
  let playLast = 0;
  let playT = 0;
  /** with Play off, only the edited part runs (`focus`), and what is geared to it */
  const runsNow = (m: (typeof moving)[number]): boolean => state.playing || m.part.group === state.focus?.row;
  const pose = (dt: number): void => {
    playT += dt;
    // a ramp or a folding part deploys and folds back every four seconds
    const swing = 0.5 - 0.5 * Math.cos((playT * Math.PI) / 2);
    for (const m of moving) {
      const role = m.part.role;
      if (m.part.follows || !runsNow(m)) continue; // after its leader, below
      if (role === 'wheel') m.angle += 4 * dt;
      else if (role === 'roller') m.angle += 9 * dt;
      else if (role === 'flywheel') m.angle += 16 * dt;
      else if (role === 'turret') m.angle = (m.turret ? -0.6 : 0.6) * Math.sin(playT * 1.3);
      else if (role === 'spin') m.angle += Math.min(26, (m.part.amount ?? 0) * 2 * Math.PI) * dt;
      else if (role === 'swing' || role === 'slide') m.angle = (m.part.amount ?? 0) * swing;
      else m.angle = m.part.deploy * swing;
      place(m);
    }
    // a geared part moves as its leader does, times the ratio
    for (let pass = 0; pass < 4; pass++) {
      for (const m of moving) {
        const f = m.part.follows;
        const lead = f ? moving.find((o) => o.part === state.motion?.[f.index]) : undefined;
        if (!f || !lead || lead === m) continue;
        m.angle = lead.angle * f.ratio;
        place(m);
      }
    }
  };
  /** the edited part runs on its own: Play is off, it asks to loop, it has a node, and the pointer is not over the view */
  const focusLoops = (): boolean => !state.playing && state.focus?.pose === 'loop' && !inside && moving.some((m) => m.part.group === state.focus!.row);
  /** the edited part is drawn out of its starting pose (its loop runs, or it is held at its end) */
  const focusMoved = (): boolean => focusLoops() || (!state.playing && state.focus?.pose === 'end');
  /** hold the edited part at the far end of its travel (reduced motion's End) */
  const holdEnd = (): void => {
    const f = state.focus;
    if (!f || f.pose !== 'end' || state.playing) return;
    for (const m of moving) {
      if (m.part.group !== f.row) continue;
      const role = m.part.role;
      m.angle = role === 'swing' || role === 'slide' ? (m.part.amount ?? 0) : role === 'turret' ? 0.6 : role === 'ramp' || role === 'fold' ? m.part.deploy : Math.PI / 2;
      place(m);
    }
    for (const m of moving) {
      const fl = m.part.follows;
      const lead = fl ? moving.find((o) => o.part === state.motion?.[fl.index]) : undefined;
      if (fl && lead && lead !== m && lead.part.group === f.row) {
        m.angle = lead.angle * fl.ratio;
        place(m);
      }
    }
  };
  /** a part at its value: a slide moved along its axis (inches, the model's own unit), the rest turned */
  const place = (m: (typeof moving)[number]): void => {
    if (m.part.role === 'slide') m.node.position.copy(m.rest).addScaledVector(new THREE.Vector3(...m.part.axis), m.angle);
    else m.node.quaternion.setFromAxisAngle(new THREE.Vector3(...m.part.axis), m.angle);
  };
  const still = (): void => {
    for (const m of moving) {
      m.angle = 0;
      m.node.position.copy(m.rest);
      m.node.quaternion.identity();
    }
  };
  const runs = (): boolean => (state.playing && !state.picking) || focusLoops();
  const loop = (now: number): void => {
    playFrame = 0;
    if (!runs()) return;
    const dt = playLast ? Math.min(0.1, (now - playLast) / 1000) : 0;
    playLast = now;
    pose(dt);
    renderer.render(scene, camera);
    playFrame = requestAnimationFrame(loop);
  };
  /** what runs changed (Play, the edited part, its pose): everything back to rest first */
  let runKey = '';
  const syncPlay = (): void => {
    const key = `${state.playing && !state.picking}|${focusLoops() ? state.focus!.row : ''}|${state.focus?.pose === 'end' && !state.playing ? state.focus.row : ''}`;
    if (key !== runKey) {
      runKey = key;
      if (playFrame) cancelAnimationFrame(playFrame);
      playFrame = 0;
      playT = 0;
      still();
      holdEnd();
    }
    if (runs() && !playFrame) {
      playLast = 0;
      playFrame = requestAnimationFrame(loop);
    }
  };

  const update = (next: Partial<PreviewState>): void => {
    const modelChanged =
      (next.parts !== undefined && next.parts !== state.parts) ||
      (next.shown !== undefined && next.shown !== state.shown) ||
      (next.motion !== undefined && next.motion !== state.motion) ||
      next.hidden !== undefined;
    const gizmoChanged = next.gizmo !== undefined && next.gizmo !== state.gizmo;
    // `focus` and `shots` are made afresh each render: compared by value
    const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
    if (next.focus !== undefined && same(next.focus, state.focus)) delete next.focus;
    if (next.shots !== undefined && same(next.shots, state.shots)) delete next.shots;
    if (next.hidden !== undefined && same(next.hidden, state.hidden)) delete next.hidden;
    const focusChanged = next.focus !== undefined;
    const tintChanged =
      modelChanged ||
      focusChanged ||
      (next.playing !== undefined && next.playing !== state.playing) ||
      (next.highlight !== undefined && next.highlight !== state.highlight) ||
      (next.picking !== undefined && next.picking !== state.picking) ||
      (next.peers !== undefined && next.peers !== state.peers);
    const was = state.gizmo?.selected ?? null;
    if (modelChanged) runKey = '';
    Object.assign(state, next);
    if (gizmoChanged) {
      if (state.gizmo) loadLayer();
      layer?.update(was);
    }
    if (!state.picking && hover >= 0) {
      hover = -1;
      canvas.style.cursor = '';
    }
    syncButtons();
    if (modelChanged) buildModel();
    if (tintChanged) rebuildTints();
    rebuildOverlays();
    syncPlay();
    render();
  };

  const resize = (width: number, height: number): void => {
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    camera.updateProjectionMatrix();
    render();
  };

  resize(canvas.clientWidth || canvas.width || 640, canvas.clientHeight || canvas.height || 480);
  update(initial);
  resetView();

  // DEV BUILDS ONLY (the offscreen editor probe, `scripts/cadfieldprobe.cjs --phases edit`): where on screen a
  // click lands on a body, and what the edited part and the shots are doing. Vite drops the block from a
  // production build (checked by grepping `dist` for the name)
  if (import.meta.env.DEV) {
    // `any`: a point over the body in view, whatever is drawn on top of it there
    const bodyScreen = (body: number, any = false): { x: number; y: number } | null => {
      if (!state.parts) return null;
      const r = canvas.getBoundingClientRect();
      const v = new THREE.Vector3();
      // every triangle of the body, then up to 80 of them spread over it, tried until one is in view and on top
      const hits: [MeshPart, number][] = [];
      if ((state.hidden ?? []).includes(body)) return null;
      for (const p of state.parts) {
        if (!p.body) continue;
        const n = Math.floor((p.indices ? p.indices.length : p.positions.length / 3) / 3);
        for (let t = 0; t < n; t++) if (triangleBody(p, t) === body) hits.push([p, t]);
      }
      const step = Math.max(1, Math.floor(hits.length / 80));
      for (let k = 0; k < hits.length; k += step) {
        const [p, t] = hits[k];
        v.set(0, 0, 0);
        for (let c = 0; c < 3; c++) {
          const q = p.indices ? p.indices[3 * t + c] : 3 * t + c;
          v.x += p.positions[3 * q] / 3;
          v.y += p.positions[3 * q + 1] / 3;
          v.z += p.positions[3 * q + 2] / 3;
        }
        v.project(camera);
        const x = r.left + ((v.x + 1) / 2) * r.width;
        const y = r.top + ((1 - v.y) / 2) * r.height;
        if (Math.abs(v.x) < 0.98 && Math.abs(v.y) < 0.98 && (any || bodyAt(x, y) === body)) return { x, y };
      }
      return null;
    };
    const project = (p: [number, number, number]): { x: number; y: number } => {
      const r = canvas.getBoundingClientRect();
      const v = new THREE.Vector3(...p).project(camera);
      return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
    };
    (canvas as unknown as { __dsimPreviewProbe?: unknown }).__dsimPreviewProbe = {
      bodyScreen,
      bodyAt,
      project,
      running: () => playFrame !== 0,
      angles: () => moving.map((m) => ({ row: m.part.group, role: m.part.role, angle: +m.angle.toFixed(3) })),
      shots: () => state.shots ?? null,
      shotScreen: (i: number): { x: number; y: number } | null => {
        const s = state.shots?.[i];
        if (!s) return null;
        const rad = (s.deg * Math.PI) / 180;
        const len = (s.on ? 7 : 5) * 0.5;
        return project([s.at[0] + Math.cos(rad) * len, s.at[1] + Math.sin(rad) * len, s.at[2]]);
      },
      hidden: () => state.hidden ?? [],
      focus: () => state.focus ?? null,
      lines: () => overlays.children.filter((c) => (c as THREE.Line).isLine && !(c.parent instanceof THREE.ArrowHelper)).length,
    };
  }

  return {
    update,
    resize,
    resetView,
    setView,
    onPickBody(cb): void {
      pickCb = cb;
    },
    onPickBox(cb): void {
      boxCb = cb;
    },
    onGizmo(cb): void {
      gizmoCb = cb;
    },
    dispose(): void {
      if (frame) cancelAnimationFrame(frame);
      if (playFrame) cancelAnimationFrame(playFrame);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onBoxKey, true);
      endBox();
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerenter', onEnter);
      canvas.removeEventListener('pointerleave', onLeave);
      controls.removeEventListener('change', render);
      disposed = true;
      layer?.dispose();
      controls.dispose();
      disposeTree(scene);
      if (pickModel) disposeTree(pickModel);
      envMap.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
