/**
 * WHAT ONLY A HIGH CHASSIS HAS: the flush screws its panels are held with, and the Box Tube's string. In High's lazy
 * chunk; `renderKit.ts`'s `dressRobot` calls it.
 */
import * as THREE from 'three';
import type { RobotSpec } from '../../../types';
import {
  BB_BOX_TUBE_DRUM_R,
  BB_BOX_TUBE_DRUM_T,
  BB_BOX_TUBE_PLATE_GAP,
  BB_BOX_TUBE_PLATE_T,
  BB_BOX_TUBE_SECTIONS,
  BB_DECK_Z,
} from '../config';
import { bbMouths } from '../robot';
import { BB_BODY_TOE, BB_BODY_TOP_T, bbBodyLayout, bbSideThroat, BB_SPLIT_H, bodyKey, chamferBoxAt, framePart, solidMat, tag } from './renderRobots';
import { mixMat, paint, PRINT, rod, STEEL } from './renderKit';

const f = (v: number): string => v.toFixed(3);

/** WHERE THE UPPER BODY'S PANELS ARE SCREWED ON: near the corners of each face, `[x, y, z, axis, way]` */
function screws(spec: RobotSpec): [number, number, number, 'x' | 'y', 1 | -1][] {
  const { box: B, run: [fr, rr], tube } = bbBodyLayout(spec);
  if (!B) return [];
  const [z0, z1] = [BB_DECK_Z + BB_SPLIT_H + 0.4, B.z1 - BB_BODY_TOP_T - 0.35];
  const out: [number, number, number, 'x' | 'y', 1 | -1][] = [];
  const up = z1 - z0 > 0.9 ? [z0, z1] : [(z0 + z1) / 2];
  const k = (z: number): number => Math.max(0, (z - BB_BODY_TOE) / (B.z1 - BB_BODY_TOP_T - BB_BODY_TOE));
  const mouths = bbMouths(spec);
  const th = bbSideThroat(spec)!;
  for (const s of [1, -1] as const) {
    const y = s > 0 ? B.y1 : B.y0;
    const door = mouths.some((m) => m.edge === (s > 0 ? 'left' : 'right'));
    for (const z of up) for (const x of [B.x0 + 0.45 + rr * k(z), B.x1 - 0.45 - fr * k(z)]) if (!door || Math.abs(x - (B.x0 + B.x1) / 2) > th[0] + 0.3) out.push([x, y, z, 'y', s]);
    const [x, r] = s > 0 ? [B.x1, fr] : [B.x0, rr];
    for (const z of up) for (const v of [B.y0 + 0.45 + r * k(z), B.y1 - 0.45 - r * k(z)]) out.push([x, v, z, 'x', s]);
  }
  return out.filter(([x, y]) => !tube || x < tube.x0 - 0.3 || x > tube.x1 + 0.3 || y < tube.y0 - 0.3 || y > tube.y1 + 0.3);
}
export function dressChassis(group: THREE.Object3D, spec: RobotSpec): void {
  const at = screws(spec);
  if (!at.length) return;
  const m = tag(new THREE.Mesh(framePart(`kit:screws|${bodyKey(spec)}`, () => at.map(([x, y, z, ax, s]) => rod(0.12, 0.06, ax, x + (ax === 'x' ? s * 0.005 : 0), y + (ax === 'y' ? s * 0.005 : 0), z, 10))), solidMat(STEEL, 0.4, 0.6)), 'steel');
  m.name = 'bb-kit:screws';
  group.add(m);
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
