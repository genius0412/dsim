/**
 * WHAT ONLY A HIGH CHASSIS HAS: its plates' machined finish, their bearings and screws, and the bolts of the Box Tube's flange. In
 * High's lazy chunk; `renderKit.ts`'s `dressRobot` calls it.
 */
import * as THREE from 'three';
import type { RobotSpec } from '../../../types';
import { BB_BOX_TUBE_CLAMP_H, BB_BOX_TUBE_CLAMP_HALF, BB_BOX_TUBE_FLANGE_H, BB_DECK_Z } from '../config';
import { BB_END_OUT, BB_POD_T, BB_RAKE_X, BB_SHOULDER, BB_SIDE_PLATE_Z, bbBodyLayout, bbEndPlates, type BbPlateCut, bodyKey, type BbPt, bbRakes, chassisParts, filletPoly, framePart, plateFacets, plateSolid, sidePlates, tag } from './renderRobots';
import { mixMat, paint, STEEL } from './renderKit';
import { metal, PLATE } from './renderKitShooter';
import { turnedPart } from './renderKitShapes';

type Way = 'x' | 'y';
/** a part that is turned about +x, stood on a face at `at`, out along `s`·axis */
const stand = (g: THREE.BufferGeometry, at: readonly [number, number, number], ax: Way, s: 1 | -1): THREE.BufferGeometry =>
  g.rotateZ(ax === 'x' ? (s > 0 ? 0 : Math.PI) : s * (Math.PI / 2)).translate(...at);
/** a flat button-head screw */
const SCREW_HEAD = 0.05;
const screw = (at: readonly [number, number, number], ax: Way, s: 1 | -1): THREE.BufferGeometry => paint(stand(turnedPart([[0, 0.14], [SCREW_HEAD, 0.1], [SCREW_HEAD, 0]], 6), at, ax, s), DARK_STEEL);
const DARK_STEEL = '#474e57';

/** a plate's face satin, and what a cutter left bright: its edges and the walls of its pockets */
const EDGE = '#dfe4ea';
function machined(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const ax = g.userData.plate as 0 | 1 | undefined;
  const n = g.getAttribute('normal');
  const [face, edge] = [new THREE.Color(PLATE), new THREE.Color(EDGE)];
  const c = new Float32Array(n.count * 3);
  // (the decks and fenders are sheet: their broken edges alone are bright)
  for (let i = 0; i < n.count; i++) ((ax === undefined ? Math.max(...[0, 1, 2].map((k) => Math.abs(n.getComponent(i, k)))) : Math.abs(n.getComponent(i, ax))) > 0.95 ? face : edge).toArray(c, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

/** a plate's outline a chamfer's width in, corner by corner */
function shrunk(P: readonly BbPt[], c: number): BbPt[] {
  return P.map((p, i): BbPt => {
    const [a, b] = [P[(i + P.length - 1) % P.length], P[(i + 1) % P.length]];
    const [d1, d2] = [Math.atan2(p[1] - a[1], p[0] - a[0]), Math.atan2(b[1] - p[1], b[0] - p[0])];
    const h = Math.atan2(Math.sin(d1) + Math.sin(d2), Math.cos(d1) + Math.cos(d2));
    const l = c / Math.max(0.4, Math.cos(Math.atan2(Math.sin(d2 - d1), Math.cos(d2 - d1)) / 2));
    return [p[0] - Math.sin(h) * l, p[1] + Math.cos(h) * l];
  });
}
/**
 * A PLATE WITH ITS CUTS: the outline's edge broken by a chamfer, and pocket walls that lean by as much over their whole
 * depth, which shows the same bright rim for half the triangles. `back` is drawn only where something can see it.
 */
const EDGE_CUT = 0.035;
const cutPlate: BbPlateCut = (sharp, pockets, window, s, y, t, r, back) => {
  // (the upper plate's foot is inside the deck)
  const outline = r ? filletPoly(sharp, r, 2, (p) => p[1] === BB_DECK_Z - 0.1) : sharp;
  const holes: (readonly BbPt[])[] = pockets.map((P) => filletPoly(P, 0.22, 2));
  if (window) holes.push(window);
  const loops = [outline, ...holes.map((h) => [...h].reverse())];
  const front = loops.map((L) => shrunk(L, EDGE_CUT));
  const { strip, done } = plateFacets();
  loops.forEach((L, k) =>
    L.forEach((p, i) => {
      const j = (i + 1) % L.length;
      const q = L[j];
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (l < 1e-6) return;
      const [nx, nz] = [(q[1] - p[1]) / l, (p[0] - q[0]) / l];
      if (k) return strip(s, front[k][i], front[k][j], s * y, p, q, s * (y - t), [nx * 0.94, s * 0.34, nz * 0.94]);
      strip(s, front[k][i], front[k][j], s * y, p, q, s * (y - EDGE_CUT), [nx * Math.SQRT1_2, s * Math.SQRT1_2, nz * Math.SQRT1_2]);
      strip(s, p, q, s * (y - EDGE_CUT), p, q, s * (y - t), [nx, 0, nz]);
    }),
  );
  const holed = front.slice(1).map((L) => [...L].reverse());
  return [plateSolid(front[0], holed, s, y, 0), ...(back ? [plateSolid(outline, back, s > 0 ? -1 : 1, t - y, 0)] : []), done()];
};

/** a pod plate's screws: its corners, and a row along the top edge, where the upper plate is bolted on behind it */
function podScrews(spec: RobotSpec): [number, number][] {
  const hl = spec.length / 2;
  const [z0, z1] = BB_SIDE_PLATE_Z.map((z, i) => z + (i ? -0.21 : 0.21));
  const raked = bbRakes(spec);
  const w = hl - (raked.some(Boolean) ? BB_RAKE_X + 0.1 : 0.21);
  const n = Math.max(2, Math.round((2 * w) / 3));
  const row = Array.from({ length: n + 1 }, (_, i) => -w + (2 * w * i) / n).filter((x) => Math.abs(x) < hl - 0.4);
  return [...[1, -1].flatMap((s, i): [number, number][] => [[s * (hl - 0.21), z0], ...(raked[i] ? [] : [[s * (hl - 0.21), z1] as [number, number]])]), ...row.map((x): [number, number] => [x, z1])];
}
/** an upper plate's: its two top corners */
function upperScrews(spec: RobotSpec): [number, number][] {
  const { box: B, run: [f, r] } = bbBodyLayout(spec);
  return [B!.x0 + r + 0.24, B!.x1 - f - 0.24].map((x) => [x, B!.z1 - BB_SHOULDER - 0.18]);
}

/** WHAT THE PLATES ARE HELD WITH: a flanged bearing with the axle's hex end in it on each boss, and screws at the plates'
 *  corners and along the pod plate's top edge, where the upper plate is behind it. All of it stands inside the frame. */
function hardware(spec: RobotSpec): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  for (const { s, p } of sidePlates(spec, 'high')) {
    // (sunk flush in an upper plate: a FLOWER ramp's arm goes by 0.03 in off its face)
    const pod = p.t === BB_POD_T;
    for (const [u, v] of pod ? podScrews(spec) : upperScrews(spec)) out.push(screw([u, s * (pod ? p.y : p.y - SCREW_HEAD + 0.01), v], 'y', s));
    for (const [u, v] of p.bosses)
      for (const [seg, line] of [[10, [[0, 0.44], [0.05, 0.42], [0.05, 0.27]]], [6, [[0, 0.17], [0.055, 0.17], [0.055, 0]]]] as const) out.push(paint(stand(turnedPart(line, seg), [u, s * p.y, v], 'y', s), STEEL));
  }
  for (const s of [1, -1] as const)
    for (const { outline: P, open } of bbEndPlates(spec, s)) for (const [v, z] of open ? [] : [P[0], P[1], P[2], P[3]].map(([v, z]) => [v - Math.sign(v) * 0.21, z + (z < 2 ? 0.21 : -0.21)])) out.push(screw([s * (spec.length / 2 - BB_END_OUT), v, z], 'x', s));
  return out;
}

export function dressChassis(group: THREE.Object3D, spec: RobotSpec): void {
  const m = group.getObjectByName('robot:frame:chassis') as THREE.Mesh | undefined;
  if (!m) return;
  m.geometry = framePart(`kit:chassis|${bodyKey(spec)}`, () => [
    ...chassisParts(spec, 'high', cutPlate).map(machined),
    ...hardware(spec),
  ]);
  m.material = metal();
}

// ── the box tube ─────────────────────────────────────────────────────────────────────────────

/** WHAT HOLDS THE MAST: four bolts through the flange and the top panel, and the clamp's two pinch screws */
export function dressTube(group: THREE.Object3D, id: number): void {
  const m = group.getObjectByName(`robot:${id}:tube:base`) as THREE.Mesh | undefined;
  if (!m) return;
  const deck = m.position.z;
  const g = framePart('kit:tubebolts', () => {
    const p: THREE.BufferGeometry[] = [];
    const at = BB_BOX_TUBE_CLAMP_HALF - 0.06;
    const bolt = (): THREE.BufferGeometry => turnedPart([[0, 0.115], [0.09, 0.115], [0.09, 0]], 6);
    for (const u of [at, -at]) for (const v of [at, -at]) p.push(paint(bolt().rotateY(-Math.PI / 2).translate(u, v, BB_BOX_TUBE_FLANGE_H), STEEL));
    const z = (BB_BOX_TUBE_FLANGE_H + BB_BOX_TUBE_CLAMP_H) / 2;
    for (const s of [1, -1] as const) p.push(screw([BB_BOX_TUBE_CLAMP_HALF * s, 0, z], 'x', s));
    return p;
  });
  const k = tag(new THREE.Mesh(g, mixMat()), 'alu');
  k.name = `robot:${id}:kit:tube`;
  k.position.z = deck;
  (m.parent ?? m).add(k);
}
