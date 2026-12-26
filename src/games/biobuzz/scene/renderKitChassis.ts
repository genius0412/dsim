/**
 * WHAT ONLY A HIGH CHASSIS HAS: its plates' machined finish, their bearings and screws, and the Box Tube's string. In
 * High's lazy chunk; `renderKit.ts`'s `dressRobot` calls it.
 */
import * as THREE from 'three';
import type { RobotSpec } from '../../../types';
import {
  BB_BOX_TUBE_DRUM_R,
  BB_BOX_TUBE_DRUM_T,
  BB_BOX_TUBE_PLATE_GAP,
  BB_BOX_TUBE_PLATE_T,
  BB_BOX_TUBE_SECTIONS,
} from '../config';
import { BB_END_OUT, bbEndPlates, bodyKey, chamferBoxAt, chassisParts, framePart, sidePlates, tag } from './renderRobots';
import { mixMat, paint, PRINT, rod, STEEL } from './renderKit';
import { metal, PLATE } from './renderKitShooter';
import { turnedPart } from './renderKitShapes';

const f = (v: number): string => v.toFixed(3);

type Way = 'x' | 'y';
/** a part that is turned about +x, stood on a face at `at`, out along `s`·axis */
const stand = (g: THREE.BufferGeometry, at: readonly [number, number, number], ax: Way, s: 1 | -1): THREE.BufferGeometry =>
  g.rotateZ(ax === 'x' ? (s > 0 ? 0 : Math.PI) : s * (Math.PI / 2)).translate(...at);
/** a flat button-head screw */
const screw = (at: readonly [number, number, number], ax: Way, s: 1 | -1): THREE.BufferGeometry => paint(stand(turnedPart([[0, 0.14], [0.05, 0.1], [0.05, 0]], 6), at, ax, s), DARK_STEEL);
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

/** WHAT THE PLATES ARE HELD WITH: a flanged bearing with the axle's hex end in it on each boss, and screws at the plates'
 *  corners and along the pod plate's top edge, where the upper plate is behind it. All of it stands inside the frame. */
function hardware(spec: RobotSpec): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  for (const { s, p } of sidePlates(spec, 'high')) {
    for (const [u, v] of p.screws) out.push(screw([u, s * p.y, v], 'y', s));
    for (const [u, v] of p.bosses)
      for (const [seg, line] of [[10, [[0, 0.44], [0.05, 0.42], [0.05, 0.27]]], [6, [[0, 0.17], [0.055, 0.17], [0.055, 0]]]] as const) out.push(paint(stand(turnedPart(line, seg), [u, s * p.y, v], 'y', s), STEEL));
  }
  for (const s of [1, -1] as const)
    for (const { outline: P, screws } of bbEndPlates(spec, s, 'high')) for (const [v, z] of screws ? [P[0], P[1], P[2], P[3]].map(([v, z]) => [v - Math.sign(v) * 0.21, z + (z < 2 ? 0.21 : -0.21)]) : []) out.push(screw([s * (spec.length / 2 - BB_END_OUT), v, z], 'x', s));
  return out;
}

export function dressChassis(group: THREE.Object3D, spec: RobotSpec): void {
  const m = group.getObjectByName('robot:frame:chassis') as THREE.Mesh | undefined;
  if (!m) return;
  m.geometry = framePart(`kit:chassis|${bodyKey(spec)}`, () => [
    ...chassisParts(spec, 'high').map(machined),
    ...hardware(spec),
  ]);
  m.material = metal();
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
