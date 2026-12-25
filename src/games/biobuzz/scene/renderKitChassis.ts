/**
 * THE HIGH CHASSIS: the pod plates' and the upper body's machined finish and hardware, the end
 * plates, the Box Tube and the dumper. High, Ultra and Extreme only, in the bay's lazy
 * chunk; `renderKit.ts`'s `dressRobot` calls it.
 *
 * THE RULE (owner, 2026-12-25: "The details are extremely forced"): every part here holds, turns,
 * guides or drives something you can see, and joins what it holds. The layout of a plate is
 * `renderRobots.ts`'s, shared with Low; this file adds what bolts to it.
 */
import * as THREE from 'three';
import type { RobotSpec } from '../../../types';
import { chassisFill } from '../../../config';
import { clampCosmetics } from '../../../cosmetics';
import {
  BB_BOX_TUBE_DRUM_R,
  BB_BOX_TUBE_DRUM_T,
  BB_BOX_TUBE_PLATE_GAP,
  BB_BOX_TUBE_PLATE_T,
  BB_BOX_TUBE_SECTIONS,
  BB_DECK_Z,
  bbBodyLift,
  BB_DUMP_SEAT_PITCH,
  BB_LAUNCH_Z0,
} from '../config';
import { bbDeflectorRing } from './renderDeflector';
import { bbShooterEdgeOf, edgeGeom, type BbMountPos } from '../mounts';
import { bbMarkDeck, bbShapeKey } from '../parts';
import {
  BB_PLATE_BAND,
  BB_PLATE_T,
  BB_SIDE_PLATE_Z,
  BB_SIGN_H,
  BB_SIGN_W,
  type BbPt,
  bbEndPockets,
  bbInnerHalfWidth,
  bbRakes,
  BB_BODY_T,
  BB_BODY_TOP_T,
  bbBodyLayout,
  bbBodyPlates,
  bbPodTop,
  bbSidePlate,
  boxesHit,
  bbBodyBoxes,
  platePath,
  bbSidePlateWheels,
  butterflyTraction,
  chamferBoxAt,
  clipLine,
  filletPoly,
  framePart,
  plateExtrude,
  polyPath,
  sidePlateGeo,
  tag,
  trussCell,
} from './renderRobots';
import { turnedPart } from './renderKitShapes';
import { bayParts, motorParts, printedParts } from './renderBay';
import { bbTurretDrives } from './renderKitShooter';
import { heldSite, type HeldSite, kitMat, mixMat, paint, PRINT, rod, STEEL } from './renderKit';

const f = (v: number): string => v.toFixed(3);

// ── the metal ────────────────────────────────────────────────────────────────────────────────

/** machined aluminium on High's standard material, tinted per face (`machined`) */
const aluMat = (): THREE.MeshStandardMaterial => kitMat('machined', { color: '#dfe4ea', vertexColors: true, roughness: 0.38, metalness: 0.62 });
/** the satin face of a plate, and what a cutter left bright: its edges and pocket walls. Near white,
 *  because Extreme's finish multiplies them by the metal's own colour. */
const FACE = new THREE.Color('#e0e3e6');
const EDGE = new THREE.Color('#ffffff');
/** a plate's faces satin and every cut edge bright. `ax` is the axis the plate is thin along. */
function machined(g: THREE.BufferGeometry, ax: 0 | 1 | 2): THREE.BufferGeometry {
  const n = g.getAttribute('normal');
  const c = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) (Math.abs(n.getComponent(i, ax)) > 0.95 ? FACE : EDGE).toArray(c, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}
const DARK_STEEL = '#565d66';
/** a button-head screw standing on a face at `at`, out along `s`·axis */
function bolt(at: readonly [number, number, number], ax: 'x' | 'y' | 'z', s: 1 | -1, r = 0.15): THREE.BufferGeometry {
  const g = turnedPart([[0, r], [0.08, r * 0.62], [0.08, 0]], 6).rotateZ(Math.PI / 2);
  if (s < 0) g.rotateX(Math.PI);
  if (ax === 'x') g.rotateZ(-Math.PI / 2);
  else if (ax === 'z') g.rotateX(Math.PI / 2);
  return paint(g.translate(...at), DARK_STEEL);
}
const slab = (pts: readonly BbPt[], holes: readonly (readonly BbPt[])[], t: number, c = 0.03): THREE.BufferGeometry => {
  const s = polyPath(new THREE.Shape(), pts, false);
  for (const h of holes) s.holes.push(polyPath(new THREE.Path(), h, true));
  return plateExtrude(s, t, c, 4);
};
/** `slab` standing in the x–z plane, `t` thick from `y` toward `+y` */
const slabXZ = (pts: readonly BbPt[], holes: readonly (readonly BbPt[])[], t: number, y: number, c = 0.03): THREE.BufferGeometry =>
  slab(pts, holes, t, c).rotateX(Math.PI / 2).translate(0, y + t, 0);

// ── the side plates ──────────────────────────────────────────────────────────────────────────

const STANDOFF_R = 0.17;
/** a round post along y whose ends are inside what it joins */
const post = (r: number, len: number, x: number, y: number, z: number): THREE.BufferGeometry => paint(new THREE.CylinderGeometry(r, r, len, 12, 1, true).translate(x, y, z), '#d3d8dd');
/** where a standoff ties the outer plate to the inner one, `[u, v]`: on the chords, at the truss's
 *  nodes, clear of every wheel */
export function bbStandoffs(spec: RobotSpec): BbPt[] {
  const wheels = bbSidePlateWheels(spec);
  if (!wheels.length) return [];
  const tr = spec.drivetrain === 'butterfly' ? wheels.flatMap((w) => butterflyTraction(spec, w.x) ?? []).map((t) => ({ x: t.x, r: 1.95 })) : [];
  const all = [...wheels.map((w) => ({ ...w, z: w.r })), ...tr.map((t) => ({ ...t, z: t.r }))];
  const hl = spec.length / 2;
  const top = BB_SIDE_PLATE_Z[1] - BB_PLATE_BAND / 2 - 0.05;
  const bot = BB_SIDE_PLATE_Z[0] + BB_PLATE_BAND / 2;
  const [front, rear] = bbRakes(spec);
  const at: BbPt[] = [[0, bot], [hl - 0.5, bot], [-hl + 0.5, bot], [0, top]];
  for (const s of [1, -1] as const) {
    at.push([s * 3.0, bot], [s * 3.0, top]);
    if (!(s > 0 ? front : rear)) at.push([s * (hl - 0.5), top]);
  }
  return at.filter(([u, v]) => all.every((w) => Math.hypot(u - w.x, v - w.z) > w.r + STANDOFF_R + 0.12));
}

function plateParts(spec: RobotSpec): THREE.BufferGeometry[] {
  const hw = spec.width / 2;
  const hl = spec.length / 2;
  const { bosses } = bbSidePlate(spec, 'high');
  const off = bbStandoffs(spec);
  const B = bbBodyLayout(spec).box;
  const gap = hw - BB_PLATE_T - (bbInnerHalfWidth(spec) + BB_PLATE_T);
  const out: THREE.BufferGeometry[] = [];
  const classic = clampCosmetics(spec).plate === 'classic';
  // the web beside the sign, where its panel is bolted
  const zs = BB_DECK_Z / 2;
  for (const s of [1, -1] as const) {
    out.push(machined(sidePlateGeo(spec, 'high').translate(0, s * (hw - BB_PLATE_T / 2), 0), 1));
    for (const [u, v] of off) {
      out.push(post(STANDOFF_R, gap, u, s * (hw - BB_PLATE_T - gap / 2), v), bolt([u, s * hw, v], 'y', s));
    }
    // no inner plate to tie to: the plate is bolted to the cross members' ends
    if (!off.length) for (const e of [1, -1]) for (const dx of [0.45, 0.95]) out.push(bolt([e * (hl - dx), s * hw, BB_SIDE_PLATE_Z[1] - 0.45], 'y', s));
    for (const b of bosses) {
      // the axle's flanged bearing, and the hex shaft in it
      const race = (r0: number, r1: number, t: number, hex: string): THREE.BufferGeometry =>
        paint(turnedPart([[t, 0], [t, r0], [t, r1 - 0.03], [t - 0.03, r1], [0, r1]].reverse().map(([a, r]): [number, number] => [a, r]), 12).rotateZ(s > 0 ? Math.PI / 2 : -Math.PI / 2).translate(b.u, s * hw, b.v), hex);
      out.push(race(0.1, 0.42, 0.06, '#dfe3e7'), race(0.1, 0.29, 0.075, '#43494f'));
      out.push(paint(rod(0.17, 0.2, 'y', b.u, s * (hw + 0.02), b.v, 6), '#c9ced4'));
    }
    // the bolts through the pod plate's top band and the upper plate behind it
    if (B && Math.abs(hw - Math.abs(s > 0 ? B.y1 : B.y0)) < 1) {
      const n = Math.max(2, Math.round((B.x1 - B.x0 - 1) / 2.6));
      for (let i = 0; i <= n; i++) out.push(bolt([B.x0 + 0.5 + ((B.x1 - B.x0 - 1) * i) / n, s * hw, bbPodTop(spec) - 0.21], 'y', s, 0.14));
    }
    // the sign's frame is printed (`signFrames`); its screws
    if (!classic) continue;
    for (const u of [1, -1]) for (const v of [1, -1]) out.push(bolt([u * (BB_SIGN_W / 2 + 0.15), s * (hw + 0.11), zs + v * (v > 0 ? 0.85 : 1.1)], 'y', s, 0.1));
  }
  return out;
}

/** the frames round the two signs, their top corners cut */
function signFrames(spec: RobotSpec): THREE.BufferGeometry[] {
  if (clampCosmetics(spec).plate !== 'classic') return [];
  const hw = spec.width / 2;
  const [iw, ih] = [BB_SIGN_W / 2, BB_SIGN_H / 2];
  const [w, h] = [iw + 0.3, ih + 0.24];
  const frame: BbPt[] = [[-w, -h], [w, -h], [w, h - 0.4], [w - 0.4, h], [0.4 - w, h], [-w, h - 0.4]];
  return ([1, -1] as const).map((s) => slabXZ(frame, [[[-iw, -ih], [iw, -ih], [iw, ih], [-iw, ih]]], 0.12, s > 0 ? hw - 0.01 : -hw - 0.11, 0.03).translate(0, 0, BB_DECK_Z / 2));
}

// ── the upper body ────────────────────────────────────────────────────────────────────────────

/** THE BODY'S METAL: the two rising side plates, what ties them, and the brackets
 *  the motors and the top plate are bolted to */
function bodyParts(spec: RobotSpec): THREE.BufferGeometry[] {
  const lay = bbBodyLayout(spec);
  const B = lay.box;
  const out: THREE.BufferGeometry[] = [];
  const inner = bbInnerHalfWidth(spec);
  const hw = spec.width / 2;
  const boxed = spec.drivetrain === 'swerve' || spec.drivetrain === 'xdrive';
  // a motor's face plate, bolted to the side plate beside it
  for (const m of lay.motors) {
    const wall = boxed ? hw - BB_PLATE_T : inner;
    const y0 = Math.abs(m.y) - 0.78;
    const [w, c] = [wall - y0, (wall + y0) / 2];
    out.push(machined(chamferBoxAt(0.12, w, 1.56, m.x - m.dir * 0.06, m.sy * c, m.z, 0), 0));
    for (const [y, z] of [[0.5, 0.5], [-0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]]) out.push(bolt([m.x - m.dir * 0.12, m.y + y, m.z + z], 'x', m.dir > 0 ? -1 : 1, 0.09));
  }
  if (!B) return out;
  const zt = B.z1 - BB_BODY_TOP_T;
  for (const p of bbBodyPlates(spec, 'high')) {
    const face = p.y - p.s * BB_BODY_T;
    out.push(machined(plateExtrude(platePath(p), BB_BODY_T, 0.03, 4).rotateX(Math.PI / 2).translate(0, p.s > 0 ? p.y : p.y + BB_BODY_T, 0), 1));
    // angle brackets tie it to the top plate, and to the lid where it stands on one
    const [f, r] = lay.run;
    const xs = [B.x0 + r + 0.75, (B.x0 + r + B.x1 - f) / 2, B.x1 - f - 0.75];
    const clear = (x: number, z: number): boolean => ![...bbBodyBoxes(lay).map((q) => q.b), ...(lay.tube ? [[lay.tube.x0, lay.tube.x1, lay.tube.y0, lay.tube.y1, 0, 99] as const] : [])].some((q) => boxesHit([x - 0.4, x + 0.4, Math.min(face, face - p.s * 0.6), Math.max(face, face - p.s * 0.6), z - 0.6, z + 0.6], [...q] as [number, number, number, number, number, number], 0));
    // a deflector's ring clamp hangs under the top plate, where the bracket would be
    const clamp = (x: number): boolean => spec.sandbox?.shot === 'deflector' && lay.discs.some((d, i) => Math.hypot(Math.max(0, Math.abs(x - d.x) - 0.35), Math.max(0, Math.abs(face - d.y) - 0.55)) < bbDeflectorRing(i as 0 | 1, spec).race + 0.3);
    for (const x of xs) {
      if (clear(x, zt - 0.3) && !clamp(x)) {
        out.push(machined(chamferBoxAt(0.7, 0.55, 0.1, x, face - p.s * 0.275, zt - 0.05, 0), 2), machined(chamferBoxAt(0.7, 0.1, 0.5, x, face - p.s * 0.05, zt - 0.34, 0), 1));
        out.push(bolt([x, face - p.s * 0.32, B.z1], 'z', 1, 0.14));
      }
      if (hw - Math.abs(p.y) > 1 && clear(x, BB_DECK_Z + 0.3)) out.push(machined(chamferBoxAt(0.7, 0.55, 0.1, x, face - p.s * 0.275, BB_DECK_Z + 0.05, 0), 2), machined(chamferBoxAt(0.7, 0.1, 0.5, x, face - p.s * 0.05, BB_DECK_Z + 0.34, 0), 1));
    }
    for (const [x, z] of lay.ties) out.push(bolt([x, p.y, z], 'y', p.s, 0.15));
  }
  // round tubes across, between the plates
  for (const [x, z] of lay.ties) out.push(post(0.2, B.y1 - B.y0 - 2 * BB_BODY_T, x, (B.y0 + B.y1) / 2, z));
  // the arms that hold a feed's roller shafts, from its cheeks
  for (const l of lay.lanes)
    for (const r of l.rollers) {
      const p = l.path[r.k];
      const from: BbPt = lay.lanes.length > 1 && l.rollers[0].d === l.rollers[l.rollers.length - 1].d ? [r.d, zt - 0.35] : [p.d + p.n[0] * Math.min(0.7, p.c), Math.min(p.z + p.n[1] * Math.min(0.7, p.c), zt - 0.36)];
      for (const s of [1, -1]) out.push(machined(armPlate(from, [r.d, r.z]).translate(0, (s > 0 ? r.v + l.half + 0.1 : r.v - l.half - 0.22), 0).rotateZ(Math.atan2(l.dir[1], l.dir[0])), l.dir[0] ? 1 : 0));
    }
  return out;
}
/** a link plate between two points, round at both ends, in the x-z plane */
function armPlate(a: BbPt, b: BbPt): THREE.BufferGeometry {
  const th = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const end = (c: BbPt, r: number, from: number): BbPt[] => Array.from({ length: 5 }, (_, i): BbPt => [c[0] + r * Math.cos(from + (i / 4) * Math.PI), c[1] + r * Math.sin(from + (i / 4) * Math.PI)]);
  return slabXZ([...end(b, 0.34, th - Math.PI / 2), ...end(a, 0.34, th + Math.PI / 2)], [], 0.12, 0, 0.02);
}

// ── the ends ─────────────────────────────────────────────────────────────────────────────────

/** AN END PLATE: an aluminium truss, as the side plates are; a full one over a thin sheet in the
 *  chassis colour (owner, 2026-09-21: closed), a corner one open to the wheel */
function endPlateParts(w: number, h: number, s: 1 | -1, fill: string | null): THREE.BufferGeometry[] {
  const [u, v] = [w / 2, h / 2];
  const T = BB_PLATE_T;
  const pk = bbEndPockets(w, h).map((P) => filletPoly(P, 0.25, 1));
  const box: BbPt[] = [[-u, -v], [u, -v], [u, v], [-u, v]];
  // y–z faces; the webs outward
  const stand = (g: THREE.BufferGeometry, x: number): THREE.BufferGeometry => g.rotateX(Math.PI / 2).rotateZ(Math.PI / 2).translate(x, 0, 0);
  if (!fill) return [machined(stand(slab(box, pk, T, 0.03), -T / 2), 0)];
  const face = 0.13;
  return [machined(stand(slab(box, pk, face, 0.03), s > 0 ? T / 2 - face : -T / 2), 0), paint(stand(slab(box, [], T - face, 0), s > 0 ? -T / 2 : -T / 2 + face), fill)];
}

/** THE HIGH CHASSIS on a finished group */
export function dressChassis(group: THREE.Object3D, spec: RobotSpec, id: number): void {
  const plates = group.getObjectByName('robot:frame:plates') as THREE.Mesh | undefined;
  if (plates) {
    plates.geometry = framePart(`kit:plates|${bbShapeKey(spec)}|${clampCosmetics(spec).plate === 'classic'}`, () => plateParts(spec));
    plates.material = aluMat();
  }
  let body = group.getObjectByName(`robot:${id}:body:plates`) as THREE.Mesh | undefined;
  const metal = framePart(`kit:body|${bbShapeKey(spec)}`, () => bodyParts(spec));
  if (body) {
    body.geometry = metal;
    body.material = aluMat();
  } else {
    // a flat robot has only the motors' brackets
    body = tag(new THREE.Mesh(metal, aluMat()), 'alu');
    body.name = `robot:${id}:body:plates`;
    group.add(body);
  }
  const bay = group.getObjectByName(`robot:${id}:body:bay`) as THREE.Mesh | undefined;
  if (bay) bay.geometry = framePart(`kit:bay|${bbShapeKey(spec)}`, () => bayParts(spec));
  const printed = group.getObjectByName(`robot:${id}:body:printed`) as THREE.Mesh | undefined;
  if (printed) printed.geometry = framePart(`kit:printed|${bbShapeKey(spec)}|${clampCosmetics(spec).plate === 'classic'}`, () => [...signFrames(spec), ...printedParts(spec)]);
  // THE TOP PLATE IS SOLID UNDER A TURRET'S SERVO, out from the ring, so its foot bolts to metal
  const skin = group.getObjectByName('robot:frame:skin') as THREE.Mesh | undefined;
  const drives = bbTurretDrives(spec);
  if (skin && drives.some(Boolean)) {
    const { discs } = bbBodyLayout(spec);
    const pads = drives.flatMap((d, i) => (d && discs[i] ? [{ d, c: discs[i] }] : []));
    const was = skin.geometry;
    skin.geometry = framePart(`kit:skin|${bbShapeKey(spec)}|${pads.map(({ d }) => [d.phi, d.d].map(f).join()).join('|')}`, () => [
      was.clone(),
      ...pads.flatMap(({ d: { phi, d, box: b }, c }) => {
        const z = bbMarkDeck(spec)[2] - BB_BODY_TOP_T / 2;
        const from = c.r - 0.25;
        return [
          chamferBoxAt(b.x1 - b.x0, b.y1 - b.y0, BB_BODY_TOP_T, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, z, 0.04),
          chamferBoxAt(d - from, 1.2, BB_BODY_TOP_T, (d + from) / 2, 0, 0, 0.04).rotateZ(phi).translate(c.x, c.y, z),
        ];
      }),
    ]);
  }
  const fill = chassisFill(spec.chassisColor);
  group.traverse((o) => {
    const at = /:endplate:(front|back)(:[lr])?$/.exec(o.name);
    if (!at) return;
    const m = o as THREE.Mesh;
    m.geometry.computeBoundingBox();
    const { min, max } = m.geometry.boundingBox!;
    const [w, h, s] = [max.y - min.y, max.z - min.z, at[1] === 'front' ? 1 : -1] as const;
    const sheet = at[2] ? null : fill;
    m.geometry = framePart(`kit:end|${s}|${f(w)}|${f(h)}|${sheet}`, () => endPlateParts(w, h, s, sheet));
    m.material = aluMat();
  });
}

// ── the dumper ───────────────────────────────────────────────────────────────────────────────

/** a belt round two pulleys in the x–z plane, `w` wide about `y` */
export function beltLoop(a: BbPt, ra: number, b: BbPt, rb: number, w: number, y: number): THREE.BufferGeometry {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const th = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const loop = (k: number): BbPt[] => {
    const q = Math.acos((ra - rb) / d);
    const arc = (c: BbPt, r: number, a0: number, a1: number): BbPt[] => Array.from({ length: 13 }, (_, i): BbPt => [c[0] + (r + k) * Math.cos(a0 + ((a1 - a0) * i) / 12), c[1] + (r + k) * Math.sin(a0 + ((a1 - a0) * i) / 12)]);
    return [...arc(b, rb, th - q, th + q), ...arc(a, ra, th + q, th + 2 * Math.PI - q)];
  };
  return slabXZ(loop(0.09), [loop(0)], w, y - w / 2, 0);
}

/**
 * THE DUMPER: a bucket of one bent sheet between two pocketed arm plates, on a hex shaft in two
 * A-frames, driven by a 5203 on the deck through a belt to the shaft's pulley. In the plain one's
 * envelope and on its arm node (`buildDumper`, whose numbers these are).
 */
export function dressDumper(group: THREE.Object3D, spec: RobotSpec, mount: BbMountPos): void {
  const root = group.getObjectByName('robot:dumper');
  const arm = root?.userData.dumpArm as THREE.Object3D | undefined;
  if (!root || !arm) return;
  const { dist, span } = edgeGeom(spec, bbShooterEdgeOf({ shooterMount: mount }));
  const half = span * 0.86;
  const pivot = dist - Math.min(8, dist * 0.8);
  const len = dist - 0.7 - pivot;
  const shaftZ = BB_LAUNCH_Z0 + bbBodyLift(spec) - 2.3;
  const dz = 2.3;
  const base = bbMarkDeck(spec)[2];
  const key = `${f(half)}|${f(pivot)}|${f(len)}|${f(shaftZ)}|${f(base)}`;
  const posts = root.children[0] as THREE.Mesh;
  const h = shaftZ - base;
  posts.geometry = framePart(`kit:dumpposts|${key}`, () => {
    const p: THREE.BufferGeometry[] = [paint(rod(0.2, half * 2 + 0.1, 'y', pivot, 0, shaftZ, 6), '#c9ced4')];
    // an A-frame each side: a boss for the shaft and one pocket between the legs
    const A = filletPoly([[-1.15, 0], [1.15, 0], [0.42, h + 0.42], [-0.42, h + 0.42]], 0.3, 4);
    const hole = trussCell([-1.2, 1.2, 0.35, h - 0.6], null, 1, 1, 0, (P) => clipLine(clipLine(P, [1.15, 0], [0.42, h + 0.42], 0.34), [-0.42, h + 0.42], [-1.15, 0], 0.34));
    const pocket = hole.length ? [filletPoly(clipLine(clipLine([[-1.2, 0.35], [1.2, 0.35], [1.2, h - 0.6], [-1.2, h - 0.6]], [1.15, 0], [0.42, h + 0.42], 0.34), [-0.42, h + 0.42], [-1.15, 0], 0.34), 0.2, 4)] : [];
    for (const s of [1, -1] as const) {
      p.push(machined(slabXZ(A, pocket, 0.2, s > 0 ? half - 0.2 : -half).translate(pivot, 0, base), 1));
      // its foot on the deck, and the bearing the shaft turns in
      p.push(machined(chamferBoxAt(2.1, 0.5, 0.12, pivot, s * (half - 0.45), base + 0.06, 0.03), 2));
      for (const x of [-0.8, 0.8]) p.push(bolt([pivot + x, s * (half - 0.45), base + 0.12], 'z', 1));
      p.push(paint(rod(0.36, 0.06, 'y', pivot, s * (half + 0.03), shaftZ, 24), '#dfe3e7'));
    }
    // the drive, inboard of the left arm: motor, its mount, the belt and the shaft's pulley
    const y = -(half - 1.35);
    const mz = base + 0.95;
    const mx = pivot - 0.2;
    const mount0 = y + 0.42;
    p.push(machined(slabXZ(filletPoly([[mx - 0.95, base], [mx + 0.95, base], [mx + 0.95, mz + 0.4], [mx + 0.4, mz + 0.95], [mx - 0.4, mz + 0.95], [mx - 0.95, mz + 0.4]], 0.15, 3), [], 0.16, mount0 - 0.08), 1));
    p.push(...motorParts().map((g) => g.rotateZ(Math.PI / 2).translate(mx, mount0 + 0.08, mz)));
    p.push(paint(rod(0.36, 0.36, 'y', mx, y, mz, 20), '#aeb5bd'), paint(rod(0.16, 0.9, 'y', mx, y + 0.15, mz, 6), '#c9ced4'));
    p.push(paint(rod(0.62, 0.36, 'y', pivot, y, shaftZ, 28), '#aeb5bd'));
    p.push(paint(beltLoop([mx, mz], 0.36, [pivot, shaftZ], 0.62, 0.3, y), '#33383f'));
    return p;
  });
  posts.material = aluMat();
  const tray = arm.children[0] as THREE.Mesh;
  const floor = (x: number): number => dz - 1.5 + Math.tan(0.22) * (x - len / 2);
  const zTop = dz - 1.2 + BB_DUMP_SEAT_PITCH;
  const yp = half - 0.45;
  tray.geometry = framePart(`kit:tray|${key}`, () => {
    const p: THREE.BufferGeometry[] = [];
    // one arm plate a side: the pivot's boss, the bucket's wall and the lip, in one piece
    const S: BbPt[] = [[-0.45, -0.4], [0.1, -0.5], [len, floor(len) - 0.42], [len, floor(len) + 0.35], [len * 0.62, zTop], [0.15, zTop], [-0.45, 0.45]];
    const inset = (P: BbPt[]): BbPt[] => S.reduce((Q, a, i) => clipLine(Q, a, S[(i + 1) % S.length], 0.32), P);
    const pockets = trussCell([0.75, len, floor(0.4) - 0.2, zTop], null, Math.max(2, Math.round(len / 1.9)), 1, 0.32, inset).map((P) => filletPoly(P, 0.2, 4));
    for (const s of [1, -1] as const) {
      p.push(machined(slabXZ(filletPoly(S, 0.35, 4), pockets, 0.16, s > 0 ? yp - 0.08 : -yp - 0.08), 1));
      // the shaft drives it through a hub clamped to the plate
      p.push(paint(rod(0.42, 0.14, 'y', 0, s * (yp - 0.15), 0, 20), '#aeb5bd'));
      for (const [x, z] of [[len - 0.3, floor(len) - 0.12], [0.45, zTop - 0.3], [len * 0.62 - 0.1, zTop - 0.25]] as BbPt[]) p.push(bolt([x, s * (yp + 0.08), z], 'y', s, 0.13));
    }
    // the bucket: one bare sheet (a dark fill goes black on `aluMat`), up the back, round a bend and out along the floor to the lip
    const back = 0.42;
    const R = 1.1;
    const lineAt = floor(back + R);
    const top: BbPt[] = [[back, zTop - 0.15]];
    for (let i = 0; i <= 8; i++) {
      const u = i / 8;
      const [q0, q1, q2]: BbPt[] = [[back, floor(back) + R], [back, floor(back) + 0.1], [back + R, lineAt + 0.1]];
      top.push([0, 1].map((k) => (1 - u) ** 2 * q0[k] + 2 * u * (1 - u) * q1[k] + u * u * q2[k]) as BbPt);
    }
    top.push([len - 0.05, floor(len - 0.05) + 0.1]);
    const t = 0.1;
    const under = top.map(([x, z], i): BbPt => {
      const a = top[Math.max(0, i - 1)];
      const b = top[Math.min(top.length - 1, i + 1)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return [x + ((b[1] - a[1]) / l) * t, z - ((b[0] - a[0]) / l) * t];
    });
    p.push(paint(slabXZ([...under, ...top.slice().reverse()], [], (yp - 0.09) * 2, -(yp - 0.09), 0.02), '#a9b1ba'));
    // round standoffs tie the plates: under the lip, and along the back's top edge
    for (const [x, z] of [[len - 0.3, floor(len - 0.3) - 0.2], [back - 0.02 - 0.2, zTop - 0.32]] as BbPt[]) p.push(post(0.17, yp * 2 - 0.16, x, 0, z));
    return p;
  });
  tray.material = aluMat();
  // four across the floor, against the back wall
  const pitch = Math.min(3.75, (yp * 2 - 0.4) / 4);
  (group.userData.kitHeld as HeldSite[]).push(
    heldSite(arm, 'all', 4, (i, r) => {
      const x = 0.55 + r;
      return [x, (i - 1.5) * pitch, floor(x) + 0.12 + r / Math.cos(0.22)];
    }),
  );
}

// ── the box tube ─────────────────────────────────────────────────────────────────────────────

/** THE BOX TUBE'S STRING, end to end: off the spool, up the outside, over a pulley on the bearing
 *  block and down inside to the stage it pulls */
export function dressTube(group: THREE.Object3D, id: number): void {
  const m = group.getObjectByName(`robot:${id}:tube:s0`) as THREE.Mesh | undefined;
  if (!m) return;
  m.geometry.computeBoundingBox();
  const { max } = m.geometry.boundingBox!;
  const z1 = max.z;
  const w = BB_BOX_TUBE_SECTIONS[0];
  const g = framePart(`kit:string|${f(z1)}`, () => {
    const v0 = w / 2 + BB_BOX_TUBE_PLATE_GAP + BB_BOX_TUBE_PLATE_T;
    const yo = -(v0 + BB_BOX_TUBE_DRUM_T / 2); // the string, over the spool's middle
    const x = BB_BOX_TUBE_DRUM_R * 0.6;
    const r = 0.17;
    const yc = yo + r;
    const zc = z1 + 0.02;
    const p: THREE.BufferGeometry[] = [];
    const line = '#e8ebef';
    p.push(paint(rod(0.035, zc, 'z', x, yo, zc / 2, 6), line));
    const bend = new THREE.TorusGeometry(r, 0.035, 6, 10, Math.PI).rotateY(Math.PI / 2).translate(x, yc, zc);
    p.push(paint(bend, line), paint(rod(0.035, 0.4, 'z', x, yc + r, zc - 0.2, 6), line));
    // the pulley between two cheeks bolted to the bearing block
    p.push(paint(rod(r - 0.03, 0.09, 'x', x, yc, zc, 18), '#aeb5bd'));
    for (const s of [1, -1]) p.push(paint(chamferBoxAt(0.05, 0.42, 0.62, x + s * 0.085, yc + 0.02, zc - 0.1, 0.015), PRINT));
    p.push(paint(rod(0.05, 0.26, 'x', x, yc, zc, 8), STEEL));
    return p;
  });
  const k = tag(new THREE.Mesh(g, mixMat()), 'nylon');
  k.name = `robot:${id}:kit:tube`;
  // beside the base tube, which stands still in the pivot's frame
  k.position.copy(m.position);
  k.quaternion.copy(m.quaternion);
  (m.parent ?? m).add(k);
}
