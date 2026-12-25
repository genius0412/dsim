/**
 * THE HIGH ROBOT'S INTAKE: ribbed compliant wheels and vectored ends on the roller, pocketed plates,
 * the motor, belts, bearings and servo, and the FLOWER ramp's formed sheet. In the bay's lazy chunk,
 * called by `renderKit.ts`'s `dressRobot`.
 *
 * Everything is built from the group's own `BbIntakeLay` (`renderRobots.ts`), the numbers Low's plain
 * shapes are built from, and swapped into the same nodes.
 */
import * as THREE from 'three';
import {
  BB3_MOUTH_SLOT_Z,
  BB_DECK_Z,
  BB_INTAKE_ARM_INSET,
  BB_INTAKE_ARM_T,
  BB_INTAKE_VECTOR_FRAC,
  BB_RAMP_DECK_Z,
  BB_RAMP_FLOOR_Z,
  BB_RAMP_IN,
  BB_RAMP_OUT,
  BB_SIDE_ROLLER_H,
  BB_SIDE_ROLLER_HUB_R,
  BB_SIDE_ROLLER_R,
} from '../config';
import {
  ALU,
  BB_INTAKE_MOTOR_R,
  BB_RAMP_TAIL,
  BB_ROLLER_RIBS,
  BB_SWING_ARM_T,
  bbBarArm,
  BB_SWING_ARM_Y,
  bbIntakePlate,
  bbRampLocal,
  bbRampSheetHalf,
  bbRampArm,
  beltLoop,
  chamferBoxAt,
  extrudeY,
  framePart,
  tag,
  type BbIntakeLay,
} from './renderRobots';
import { BLACK, STEEL, bearing, mixMat, paint, rod, screwY } from './renderKit';

type Pt = [number, number];

/** where a roller's two vectored ends stop: how much of it each takes */
function bbVectored(L: BbIntakeLay): { n: number; w: number } {
  const w = 1.17 * L.r;
  return { n: Math.max(1, Math.round((BB_INTAKE_VECTOR_FRAC * L.half) / w)), w };
}

/** a surface swept along y from rows of (angle, radius) points: `rows[j].p[i]` joins `rows[j + 1].p[i]`,
 *  and the rows run toward +y. Faceted. */
function sweptSkin(rows: readonly { y: number; p: readonly (readonly [number, number])[] }[]): THREE.BufferGeometry {
  const n = rows[0].p.length;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(rows.flatMap(({ y, p }) => p.flatMap(([t, r]) => [r * Math.cos(t), y, r * Math.sin(t)])), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(rows.length * n * 2), 2));
  const ix: number[] = [];
  for (let j = 0; j + 1 < rows.length; j++)
    for (let i = 0; i < n; i++) {
      const [a, b, c, d] = [j * n + i, (j + 1) * n + i, (j + 1) * n + ((i + 1) % n), j * n + ((i + 1) % n)];
      ix.push(a, b, c, a, c, d);
    }
  g.setIndex(ix);
  const out = g.toNonIndexed();
  out.computeVertexNormals();
  return out;
}

/** the outline of a ribbed wheel `d` under its radius: `BB_ROLLER_RIBS` broad ribs, a narrow groove
 *  between two, and with `axes` a vertex on each axis */
function ribs(r: number, d: number, axes = false, groove = 0.06): Pt[] {
  const step = (Math.PI * 2) / BB_ROLLER_RIBS;
  return Array.from({ length: BB_ROLLER_RIBS }, (_, i): Pt[] => [
    [(i - 0.36) * step, r - d],
    ...(axes ? [[i * step, r - d] as Pt] : []),
    [(i + 0.36) * step, r - d],
    [(i + 0.5) * step, r - d - (d > groove ? 0 : groove)],
  ]).flat();
}

/** compliant wheels side by side from `a` to `b`, all alike and nearly touching */
function wheels(r: number, a: number, b: number): THREE.BufferGeometry[] {
  const n = Math.max(1, Math.round((b - a) / 1.15));
  const w = (b - a) / n;
  const rows: { y: number; p: Pt[] }[] = [{ y: a, p: ribs(r, r * 0.55) }, { y: a, p: ribs(r, 0.09) }];
  for (let i = 0; i < n; i++) {
    const y = a + i * w;
    rows.push({ y: y + 0.05, p: ribs(r, 0) }, { y: y + w - 0.05, p: ribs(r, 0) }, { y: y + w, p: ribs(r, 0.09) });
  }
  rows.push({ y: b, p: ribs(r, r * 0.55) });
  return [sweptSkin(rows)];
}

/** the rollers of one vectored (mecanum) wheel from `y0`, `w` wide, `s` its end of the mouth: eight
 *  barrels at 45 degrees whose surfaces lie on the wheel's own circle */
function vectored(R: number, y0: number, w: number, s: 1 | -1): THREE.BufferGeometry[] {
  const N = 8;
  const rr = 0.33 * R;
  const rho = R - rr;
  const half = (w / 2 - 0.03) * Math.SQRT2 - rr * 0.35;
  const M = 3;
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= M; i++) {
    const t = -half + (2 * half * i) / M;
    pts.push(new THREE.Vector2(Math.max(0.02, (R - Math.hypot(rho, t * Math.SQRT1_2)) * (i % M ? 1 : 0.8)), t));
  }
  const barrel = new THREE.LatheGeometry([new THREE.Vector2(0.001, -half), ...pts, new THREE.Vector2(0.001, half)], 7);
  // the lathe's own axis is y, the shaft's. At the bottom of the turn the outer end leads forward,
  // so the rubber drags what it touches in toward the middle as well as back
  barrel.rotateZ((-s * Math.PI) / 4).translate(0, y0 + w / 2, -rho);
  return Array.from({ length: N }, (_, i) => barrel.clone().rotateY((i / N) * Math.PI * 2));
}

const poly = (pts: readonly Pt[], cut: number): Pt[] => {
  // corners rounded in two steps
  const n = pts.length;
  return pts.flatMap(([x, y], i): Pt[] => {
    const [px, py] = pts[(i + n - 1) % n];
    const [nx, ny] = pts[(i + 1) % n];
    const lp = Math.hypot(px - x, py - y);
    const ln = Math.hypot(nx - x, ny - y);
    const c = Math.min(cut, lp * 0.45, ln * 0.45);
    const a: Pt = [x + ((px - x) / lp) * c, y + ((py - y) / lp) * c];
    const b: Pt = [x + ((nx - x) / ln) * c, y + ((ny - y) / ln) * c];
    const q = (t: number): Pt => [(1 - t) ** 2 * a[0] + 2 * t * (1 - t) * x + t * t * b[0], (1 - t) ** 2 * a[1] + 2 * t * (1 - t) * y + t * t * b[1]];
    return [a, q(1 / 3), q(2 / 3), b];
  });
};

/** `pts` (CCW, convex) moved in by `d` along each edge's own normal: a pocket with an even web */
function inset(pts: readonly Pt[], d: number): Pt[] {
  const n = pts.length;
  const line = (i: number): { x: number; y: number; ux: number; uy: number } => {
    const [x, y] = pts[i];
    const [a, b] = pts[(i + 1) % n];
    const l = Math.hypot(a - x, b - y);
    const [ux, uy] = [(a - x) / l, (b - y) / l];
    return { x: x - uy * d, y: y + ux * d, ux, uy };
  };
  return pts.map((_, i): Pt => {
    const p = line((i + n - 1) % n);
    const q = line(i);
    const t = ((q.x - p.x) * q.uy - (q.y - p.y) * q.ux) / (p.ux * q.uy - p.uy * q.ux);
    return [p.x + p.ux * t, p.y + p.uy * t];
  });
}
const area = (p: readonly Pt[]): number => p.reduce((a, [x, y], i) => a + x * p[(i + 1) % p.length][1] - y * p[(i + 1) % p.length][0], 0) / 2;

/** a plate's pockets: the triangle ahead of the shaft and what is free above and behind it, each with
 *  an even web, and none too small to be worth a cutter */
function platePockets(L: BbIntakeLay, h: number): Pt[][] {
  const o = bbIntakePlate(L, h);
  const [z, tip, nose, top] = [o[0][1], o[2][0], o[2][1], o[3]];
  const out: Pt[][] = [];
  const front: Pt[] = [[L.ax + 0.42, z], [tip - 0.1, z], [L.ax + 0.42, nose + ((top[1] - nose) * (tip - L.ax - 0.42)) / (tip - top[0])]];
  const cand = [front];
  if (h > L.az + 1.3) cand.push([[L.rail + 0.02, L.az + 0.42], [L.ax + 0.75, L.az + 0.42], [top[0], h], [L.rail + 0.02, h]]);
  for (const c of cand) {
    if (area(c) < 0.5) continue;
    const q = inset(c, 0.24);
    if (area(q) > 0.22 && q.every((p) => p[0] > L.rail && p[1] > z)) out.push(poly(q, 0.2).reverse());
  }
  return out;
}

export function dressIntake(group: THREE.Object3D): void {
  const mounts: THREE.Object3D[] = [];
  group.traverse((o) => void (o.userData.lay && mounts.push(o)));
  for (const g of mounts) dressMouth(g, g.name.slice('robot:intake:'.length));
}

function dressMouth(g: THREE.Object3D, edge: string): void {
  const L = g.userData.lay as BbIntakeLay;
  const key = JSON.stringify(L);
  const mesh = (name: string): THREE.Mesh | undefined => g.getObjectByName(name) as THREE.Mesh | undefined;
  const put = (name: string, k: string, build: () => THREE.BufferGeometry[]): void => {
    const m = mesh(name);
    if (m) m.geometry = framePart(`kit:intake:${k}|${key}`, build);
  };
  const armIn = L.half - BB_INTAKE_ARM_INSET - BB_INTAKE_ARM_T;
  const armOut = L.half - BB_INTAKE_ARM_INSET;
  const armY = (armIn + armOut) / 2;
  const topOf = (q: 1 | -1): number => L.top[q > 0 ? 0 : 1];

  put(`robot:intake:plates:${edge}`, 'plates', () => ([1, -1] as const).map((q) => extrudeY(poly(bbIntakePlate(L, topOf(q)), 0.14), BB_INTAKE_ARM_T, q * armY, 0.035, platePockets(L, topOf(q)))));

  // ── what turns: charcoal rubber, on printed hubs in the accent and a hex shaft
  const printed = g.userData.printed as string;
  const { n, w } = bbVectored(L);
  const roll = g.getObjectByName(`robot:sweeper:${edge}`);
  if (roll) {
    put(`robot:intake:roller:${edge}`, 'roller', () => {
      const out = wheels(L.r, L.y0 + n * w, L.y1 - n * w);
      for (let i = 0; i < n; i++) out.push(...vectored(L.r, L.y0 + i * w, w, -1), ...vectored(L.r, L.y1 - (i + 1) * w, w, 1));
      return out;
    });
    mixed(mesh(`robot:intake:caps:${edge}`)!, `caps|${printed}|${key}`, () => {
      const p = [paint(rod(0.2, 2 * (armOut - 0.02), 'y', 0, 0, 0, 6), STEEL)];
      for (const s of [1, -1] as const)
        for (let i = 0; i < n; i++) {
          const y = s > 0 ? L.y1 - (i + 0.5) * w : L.y0 + (i + 0.5) * w;
          p.push(paint(rod(L.r * 0.5, w - 0.04, 'y', 0, y, 0, 8), printed));
          for (const e of [1, -1]) p.push(paint(rod(L.r * 0.74, 0.07, 'y', 0, y + e * (w / 2 - 0.05), 0, 12), printed));
        }
      return p;
    });
  }
  const back = g.getObjectByName(`robot:transfer:${edge}`);
  if (L.back && back) {
    put(`robot:intake:transfer:${edge}`, 'transfer', () => wheels(L.back!.r, L.y0, L.y1));
    addTo(back, `robot:kit:tcore:${edge}`, `tcore|${key}`, () => [paint(rod(0.2, 2 * (armOut - 0.02), 'y', 0, 0, 0, 6), STEEL)]);
  }

  // ── the drive and the hardware, one mesh in several colours
  const hardware = (): THREE.BufferGeometry[] => {
    const p: THREE.BufferGeometry[] = [];
    const loop = (x0: number, z0: number, r0: number, x1: number, z1: number, r1: number, y: number, bw: number): void => {
      p.push(paint(extrudeY(beltLoop(x0, z0, r0, x1, z1, r1, 10), bw, y), BLACK));
      for (const [x, z, r] of [[x0, z0, r0], [x1, z1, r1]]) p.push(paint(rod(r - 0.07, bw + 0.06, 'y', x, y, z, 18), '#8d95a0'));
    };
    for (const q of [1, -1] as const) {
      // a swing arm's plane is 0.13 off the plate, so its mouth's bearings are flush ones
      const seat = (x: number, z: number, r: number): void => void p.push(...(L.swing ? [paint(rod(r, 0.06, 'y', x, q * (armOut + 0.03), z, 18), STEEL)] : bearing(x, z, q * armOut, q, r)));
      if (!L.swing || q !== L.servo) seat(L.ax, L.az, 0.36);
      if (L.back) seat(L.back.ax, L.back.az, 0.3);
      // the stud a swing arm turns on
      if (L.swing && q !== L.servo) p.push(paint(rod(0.16, 0.12, 'y', L.px, q * (armOut + 0.06), L.pz, 12), STEEL));
      // the foot: an angle bolted flat to the frame's face
      const fz = Math.min(topOf(q), BB_DECK_Z + 0.4);
      p.push(paint(chamferBoxAt(0.12, BB_INTAKE_ARM_INSET - 0.03, fz - BB3_MOUTH_SLOT_Z - 0.1, L.rail + 0.09, q * (armOut + BB_INTAKE_ARM_INSET / 2 - 0.015), (fz + BB3_MOUTH_SLOT_Z + 0.1) / 2, 0.02), ALU));
      // through the plate into the brace's end, and through the foot into the frame
      p.push(screwY(L.tip - 0.23, BB3_MOUTH_SLOT_Z + 0.2, q * armOut, q, 0.1));
      const z1 = Math.min(topOf(q), BB_DECK_Z + 0.4) - 0.25;
      for (const z of [BB3_MOUTH_SLOT_Z + 0.35, z1]) p.push(paint(rod(0.09, 0.09, 'x', L.rail + 0.19, q * (armOut + BB_INTAKE_ARM_INSET / 2 - 0.02), z, 8), '#2b3038'));
    }
    if (L.motor) {
      const q = L.motor;
      const y = armIn - 0.4;
      p.push(...gearmotor(L.mx, L.mz, q * y, q));
      loop(L.ax, L.az, 0.46, L.mx, L.mz, 0.32, q * (armIn - 0.16), 0.2);
      // the motor's plate, stood off the side plate by two posts
      for (const [x, z] of motorPosts(L)) p.push(paint(rod(0.09, 0.38, 'y', x, q * (armIn - 0.19), z, 8), STEEL), screwY(x, z, q * armOut, q, 0.1));
    }
    if (L.back) loop(L.ax, L.az, 0.4, L.back.ax, L.back.az, 0.4, -(L.motor || 1) * (armIn - 0.16), 0.2);
    if (L.swing && L.servo) {
      // the servo that swings the ramp or the bar, inboard of its plate, belted outboard to the hub
      const q = L.servo;
      const y = armIn - 0.02;
      p.push(paint(chamferBoxAt(0.8, 1.45, 0.72, L.mx, q * (y - 0.725), L.sz, 0.05), BLACK));
      p.push(paint(chamferBoxAt(1.02, 0.1, 0.78, L.mx, q * (y - 0.36), L.sz, 0.02), '#2b3038'));
      loop(L.mx, L.sz, 0.24, L.px, L.pz, 0.3, q * (armOut + 0.05), 0.09);
    }
    return p;
  };
  const drive = mesh(`robot:intake:drive:${edge}`);
  if (drive) mixed(drive, `drive|${key}`, hardware);
  else addTo(g, `robot:kit:drive:${edge}`, `drive|${key}`, hardware);

  // ── the FLOWER ramp: one formed sheet, its lip rolled under and its back edge turned down
  put(`robot:ramp:sheet:${edge}`, 'sheet', () => [extrudeY(rampSheet(), 2 * bbRampSheetHalf(L.half), 0)]);
  put(`robot:ramp:arms:${edge}`, 'arms', () =>
    ([1, -1] as const).flatMap((q) => [...bbRampArm(L.half, q, 0.02), rod(0.34, BB_SWING_ARM_T, 'y', 0, q * (L.half - BB_SWING_ARM_Y), 0, 24)]),
  );
  put(`robot:nectarbar:bar:${edge}`, 'bar', () => {
    const old = mesh(`robot:nectarbar:bar:${edge}`)!;
    old.geometry.computeBoundingBox();
    const len = old.geometry.boundingBox!.max.x - 0.25;
    const p = [rod(0.25, 2 * (L.half - 0.02), 'y', len, 0, 0, 20)];
    for (const q of [1, -1]) {
      const y = q * (L.half - BB_SWING_ARM_Y);
      p.push(extrudeY(bbBarArm(len), BB_SWING_ARM_T, y, 0.02), rod(0.3, BB_SWING_ARM_T, 'y', 0, y, 0, 24));
    }
    return p;
  });

  // ── the side rollers: the same ribbed rubber, upright, round a spoked hub
  for (const e of ['l', 'r']) {
    const wheel = g.getObjectByName(`robot:sideroller:${edge}:${e}`);
    if (!wheel) continue;
    const h = BB_SIDE_ROLLER_H / 2;
    (wheel.children[0] as THREE.Mesh).geometry = framePart('kit:sideTread', () => [
      sweptSkin([
        [-h + 0.12, BB_SIDE_ROLLER_HUB_R], [-h, 0.95], [-h, BB_SIDE_ROLLER_R - 0.14], [-h + 0.14, BB_SIDE_ROLLER_R], [h - 0.14, BB_SIDE_ROLLER_R], [h, BB_SIDE_ROLLER_R - 0.14], [h, 0.95], [h - 0.12, BB_SIDE_ROLLER_HUB_R],
      ].map(([y, r]) => ({ y, p: ribs(BB_SIDE_ROLLER_R, BB_SIDE_ROLLER_R - r, true) }))).rotateX(Math.PI / 2),
    ]);
    addTo(wheel, `robot:kit:sidehub:${edge}:${e}`, `sidehub|${printed}`, () => {
      const p = [paint(rod(BB_SIDE_ROLLER_HUB_R + 0.02, 2 * h - 0.14, 'z', 0, 0, 0, 24), printed), paint(rod(0.24, 2 * h - 0.06, 'z', 0, 0, 0, 12), STEEL)];
      for (let i = 0; i < 4; i++) p.push(paint(rod(0.07, 2 * h - 0.08, 'z', 0.42 * Math.cos((i * Math.PI) / 2), 0.42 * Math.sin((i * Math.PI) / 2), 0, 8), STEEL));
      return p;
    });
  }
}

/** painted parts in place of a mesh's own (`mixMat`: always tagged 'nylon', the bare-metal twins take a
 *  vertex colour for a metal's own) */
function mixed(m: THREE.Mesh, key: string, build: () => THREE.BufferGeometry[]): void {
  m.geometry = framePart(`kit:intake:${key}`, build);
  m.material = mixMat();
  tag(m, 'nylon');
}

/** ...and as a mesh of their own */
function addTo(parent: THREE.Object3D, name: string, key: string, build: () => THREE.BufferGeometry[]): void {
  const m = new THREE.Mesh();
  mixed(m, key, build);
  m.name = name;
  parent.add(m);
}

/** where the motor's plate is stood off: behind and in front of the motor, over the belt */
function motorPosts(L: BbIntakeLay): Pt[] {
  return [[L.mx - 0.42, L.mz + 0.12], [L.mx + 0.42, L.mz + 0.12]];
}

/** a gearmotor along the shaft's axis: its plate at `y`, its can running inboard */
function gearmotor(x: number, z: number, y: number, s: 1 | -1): THREE.BufferGeometry[] {
  const R = BB_INTAKE_MOTOR_R;
  return [
    paint(rod(R, 0.62, 'y', x, y - s * 0.43, z, 24), STEEL),
    paint(rod(R - 0.05, 1.5, 'y', x, y - s * 1.48, z, 24), '#22262d'),
    paint(rod(R - 0.12, 0.12, 'y', x, y - s * 2.28, z, 20), '#4a525d'),
    paint(chamferBoxAt(1.04, 0.12, 0.66, x, y - s * 0.06, z + 0.22, 0.02), ALU),
  ];
}

/** the sheet's section in the ramp's folded frame: flat, its back edge turned down in one bend */
function rampSheet(): Pt[] {
  const t = BB_RAMP_DECK_Z - BB_RAMP_FLOOR_Z;
  const [tu, tz] = BB_RAMP_TAIL;
  const top: Pt[] = [];
  const N = 8;
  // the bend: a quadratic from the flat to the tail, tangent to the flat
  for (let i = 0; i <= N; i++) {
    const k = i / N;
    const [a, b, c] = [(1 - k) ** 2, 2 * k * (1 - k), k * k];
    top.push([a * BB_RAMP_IN + b * 0.66 + c * tu, a * BB_RAMP_DECK_Z + b * BB_RAMP_DECK_Z + c * tz]);
  }
  const under = top.map(([u, z], i): Pt => {
    const [pu, pz] = top[Math.max(0, i - 1)];
    const [nu, nz] = top[Math.min(N, i + 1)];
    const l = Math.hypot(nu - pu, nz - pz);
    return [u - ((nz - pz) / l) * t, z + ((nu - pu) / l) * t];
  });
  // the lip: a hem as thick again, rounded over
  const r = t / 2;
  const lip: Pt[] = [];
  for (let i = 0; i <= 6; i++) lip.push([BB_RAMP_OUT - r + r * Math.sin((i / 6) * Math.PI), BB_RAMP_FLOOR_Z + r - r * Math.cos((i / 6) * Math.PI)]);
  return [...lip, ...top, ...under.reverse()].map(([u, z]) => bbRampLocal(u, z));
}
