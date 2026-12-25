/**
 * THE HIGH ROBOT'S INTAKE: vector wheels, gecko wheels, pocketed arms, belts, bearings, the 5203 and
 * the servos, and the FLOWER ramp's formed sheet. In the bay's lazy chunk, called by `renderKit.ts`'s
 * `dressRobot`.
 *
 * Everything is built from the group's own `BbIntakeLay` (`renderIntakeLay.ts`), the numbers Low's plain
 * shapes are built from, and hung on the same nodes. A node's own mesh becomes its aluminium or its
 * rubber; what else is on it is one painted mesh, `robot:kit:<name>:<edge>`.
 */
import * as THREE from 'three';
import { BB_RAMP_DECK_Z, BB_RAMP_FLOOR_Z, BB_RAMP_IN, BB_RAMP_OUT, BB_SIDE_ROLLER_H, BB_SIDE_ROLLER_HUB_R, BB_SIDE_ROLLER_R } from '../config';
import {
  armOutline,
  BAR_GEAR,
  BAR_PINION,
  BAR_R,
  barServo,
  GUARD_GAP,
  GUARD_SHEET_T,
  hull,
  motorPosts,
  nectarBar,
  PIVOT_HUB_R,
  SERVO,
  STAGE2_R,
  Y_ARM,
  Y_BAR_ARM,
  Y_BELT,
  Y_LUG,
  Y_MOTOR,
  Y_RAMP_BELT,
  type BbIntakeLay,
} from './renderIntakeLay';
import {
  ALU,
  BB_DRIVE_MOTOR,
  BB_GUIDE_Z,
  BB_RAMP_STANDOFFS,
  BB_RAMP_TAIL,
  BB_ROLLER_RIBS,
  bbPrinted,
  BB_SWING_ARM_T,
  BB_SWING_ARM_Y,
  bbBarArm,
  bbGuide,
  bbLugOutline,
  bbRampArm,
  bbRampLocal,
  bbRampSheetHalf,
  beltLoop,
  chamferBoxAt,
  clipLine,
  extrudeY,
  filletPoly,
  framePart,
  pocketSize,
  servoBox,
  solidMat,
  tag,
  TUBING,
  tubeStations,
} from './renderRobots';
import { turnedPart } from './renderKitShapes';
import { BLACK, STEEL, mixMat, paint, rod, screwY } from './renderKit';

type Pt = [number, number];
const MM = 1 / 25.4;
const mid = (p: readonly [number, number]): number => (p[0] + p[1]) / 2;
const wide = (p: readonly [number, number]): number => p[1] - p[0];
const PULLEY = '#8d95a0';
const DARK = '#22262d';

// ── rubber ───────────────────────────────────────────────────────────────────────────────────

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

/** a big wheel's printed hub (in) */
const BIG_HUB_R = 0.62;

/** a GECKO WHEEL about the y axis: a round tread cut with fine shallow chevrons. A big one is a rim on
 *  six soft spokes; a small one is solid to its hub */
function gecko(r: number, y: number, w: number, plain = false): THREE.BufferGeometry[] {
  const big = r > 1.2;
  const N = big ? (plain ? 16 : BB_ROLLER_RIBS) : plain ? 9 : 12;
  const step = (2 * Math.PI) / N;
  const rin = big ? r - 0.26 : 0.4;
  // broad lands with a narrow groove between two
  const tread = (at: number, off: number): { y: number; p: Pt[] } => ({ y: at, p: Array.from({ length: N }, (_, i): Pt[] => [[(i + off - 0.4) * step, r], [(i + off + 0.4) * step, r], [(i + off + 0.5) * step, r - 0.05]]).flat() });
  const rim = (at: number): { y: number; p: Pt[] } => ({ y: at, p: tread(at, 0).p.map(([t]): Pt => [t, rin]) });
  const [a, b] = [y - w / 2, y + w / 2];
  const out = [sweptSkin([rim(a), tread(a, 0), tread(y, 0.6), tread(b, 0), rim(b)])];
  if (big) {
    const bore = (at: number): { y: number; p: Pt[] } => ({ y: at, p: Array.from({ length: N }, (_, i): Pt => [i * step, rin]) });
    out.push(sweptSkin([bore(b), bore(a)]));
    const [r0, r1, web] = [BIG_HUB_R - 0.03, rin + 0.03, 0.24];
    for (let i = 0; i < 6; i++) {
      const spoke: Pt[] = [[r0, -web * 0.62], [(r0 + r1) / 2, -web / 2], [r1, -web * 0.75], [r1, web * 0.75], [(r0 + r1) / 2, web / 2], [r0, web * 0.62]];
      const [c, t] = [Math.cos((i * Math.PI) / 3), Math.sin((i * Math.PI) / 3)];
      out.push(extrudeY(spoke.map(([u, v]): Pt => [u * c - v * t, u * t + v * c]), w * 0.8, y));
    }
  }
  return out;
}

/** how far the ends of a vector wheel's rollers stand round it from their middles */
const VEC_TUBE_R = 0.22;
const VEC_HALF = 0.62;
/** the rubber of one VECTOR WHEEL, a goBILDA one in shape and 57 mm across: eight pieces of rubber tube
 *  at 45 degrees round its rim, whose surfaces lie on the wheel's own circle. `s` is its end of the mouth: at the bottom of the turn the
 *  outer end of a barrel leads forward, so it drags what it touches in toward the middle as well as back */
function vectorRollers(R: number, y: number, s: 1 | -1): THREE.BufferGeometry[] {
  const M = 3;
  const rho = R - VEC_TUBE_R;
  const pts = Array.from({ length: M + 1 }, (_, i) => {
    const t = -VEC_HALF + (2 * VEC_HALF * i) / M;
    return new THREE.Vector2(R - Math.hypot(rho, t * Math.SQRT1_2), t);
  });
  const barrel = new THREE.LatheGeometry(pts, 7).rotateZ((-s * Math.PI) / 4).translate(0, y, -rho);
  return Array.from({ length: 8 }, (_, i) => barrel.clone().rotateY((i / 8) * Math.PI * 2));
}
/** ...and its printed hub: a drum, and a lobed disc at each face that holds the ends of the rollers */
function vectorHub(R: number, y: number, w: number, s: 1 | -1): THREE.BufferGeometry[] {
  const rho = R - VEC_TUBE_R;
  const out = [rod(rho - VEC_TUBE_R - 0.02, w - 0.1, 'y', 0, y, 0, 14)];
  for (const e of [1, -1] as const) {
    const lean = Math.atan2(-rho, s * e * VEC_HALF * Math.SQRT1_2);
    const star = Array.from({ length: 8 }, (_, k): Pt[] => {
      const a = lean + (k * Math.PI) / 4;
      return [[a - 0.17, rho + 0.1], [a + 0.17, rho + 0.1], [a + Math.PI / 8, rho - 0.2]].map(([t, r]): Pt => [r * Math.cos(t), r * Math.sin(t)]);
    }).flat();
    out.push(extrudeY(star, 0.08, y + e * (w / 2 - 0.04)));
  }
  return out;
}

/** a sheet bent round the y axis through (x, z): between radii `r0` and `r1`, from angle `a0` to `a1`,
 *  `w` wide about `y`, shaded as one smooth curve */
function bentSheet(x: number, z: number, r0: number, r1: number, a0: number, a1: number, y: number, w: number, n: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const nrm: number[] = [];
  type V = readonly [number, number, number]; // radius, angle, y
  const quad = (q: readonly V[], out: (v: V) => readonly [number, number, number]): void => {
    for (const i of [0, 2, 1, 0, 3, 2]) {
      const v = q[i];
      pos.push(x + v[0] * Math.cos(v[1]), v[2], z + v[0] * Math.sin(v[1]));
      nrm.push(...out(v));
    }
  };
  const [lo, hi] = [y - w / 2, y + w / 2];
  for (let i = 0; i < n; i++) {
    const [b, c] = [a0 + ((a1 - a0) * i) / n, a0 + ((a1 - a0) * (i + 1)) / n];
    quad([[r1, b, lo], [r1, c, lo], [r1, c, hi], [r1, b, hi]], (v) => [Math.cos(v[1]), 0, Math.sin(v[1])]);
    quad([[r0, c, lo], [r0, b, lo], [r0, b, hi], [r0, c, hi]], (v) => [-Math.cos(v[1]), 0, -Math.sin(v[1])]);
    quad([[r0, b, hi], [r1, b, hi], [r1, c, hi], [r0, c, hi]], () => [0, 1, 0]);
    quad([[r0, c, lo], [r1, c, lo], [r1, b, lo], [r0, b, lo]], () => [0, -1, 0]);
  }
  quad([[r0, a0, lo], [r1, a0, lo], [r1, a0, hi], [r0, a0, hi]], () => [Math.sin(a0), 0, -Math.cos(a0)]);
  quad([[r0, a1, hi], [r1, a1, hi], [r1, a1, lo], [r0, a1, lo]], () => [-Math.sin(a1), 0, Math.cos(a1)]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  return g;
}

// ── aluminium ────────────────────────────────────────────────────────────────────────────────

const circle = (x: number, z: number, r: number, n: number): Pt[] => Array.from({ length: n }, (_, i): Pt => [x + r * Math.cos((2 * Math.PI * i) / n), z + r * Math.sin((2 * Math.PI * i) / n)]);
/** how far a ray from `c` toward angle `a` runs before it leaves the convex `H` */
function toEdge(H: readonly Pt[], c: Pt, a: number): number {
  const [dx, dy] = [Math.cos(a), Math.sin(a)];
  let best = Infinity;
  H.forEach(([x0, y0], i) => {
    const [x1, y1] = H[(i + 1) % H.length];
    const [ex, ey] = [x1 - x0, y1 - y0];
    const det = dx * ey - dy * ex;
    if (det <= 1e-9) return;
    best = Math.min(best, ((x0 - c[0]) * ey - (y0 - c[1]) * ex) / det);
  });
  return best;
}
/** a convex outline moved in by `d` all round */
const shrink = (H: readonly Pt[], d: number): Pt[] => H.reduce<Pt[]>((P, a, i) => clipLine(P, a, H[(i + 1) % H.length], d), [...H]);
const WEB = 0.17;
const holes = (P: Pt[][], min = 0.26): Pt[][] => P.filter((p) => p.length > 2 && pocketSize(p) > min).map((p) => filletPoly(p, 0.13, 2).reverse());
/** triangles zigzagging between the two chords of a plate, from `u0` to `u1` along the line a to b */
function strut(H: readonly Pt[], a: Pt, b: Pt, u0: number, u1: number): Pt[][] {
  const t = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const n = Math.max(1, Math.round((u1 - u0) / 0.8));
  if (u1 - u0 < 0.45) return [];
  const node = (u: number, up: boolean): Pt => {
    const c: Pt = [a[0] + u * Math.cos(t), a[1] + u * Math.sin(t)];
    const d = t + (up ? Math.PI / 2 : -Math.PI / 2);
    const r = toEdge(H, c, d);
    return [c[0] + r * Math.cos(d), c[1] + r * Math.sin(d)];
  };
  const p = Array.from({ length: n + 1 }, (_, i) => node(u0 + ((u1 - u0) * i) / n, i % 2 === 1));
  p.unshift(node(u0, true));
  p.push(node(u1, n % 2 === 0));
  const out: Pt[][] = [];
  for (let i = 1; i + 1 < p.length; i++) {
    let P: Pt[] = [p[i - 1], p[i], p[i + 1]];
    if ((P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) - (P[1][1] - P[0][1]) * (P[2][0] - P[0][0]) < 0) P = P.reverse();
    const T = P;
    // a web's half along each side that another pocket is on; the third side is the chord
    for (let k = 0; k < 3; k++) {
      const [q0, q1] = [T[k], T[(k + 1) % 3]];
      const chord = (q0 === p[i - 1] && q1 === p[i + 1]) || (q1 === p[i - 1] && q0 === p[i + 1]);
      if (!chord) P = clipLine(P, q0, q1, WEB / 2);
    }
    out.push(P);
  }
  return out;
}
/** pockets between spokes from a boss at `c` out to the edge, `n` round from `a0` to `a1` */
function spokes(H: readonly Pt[], c: Pt, rin: number, a0: number, a1: number, n: number, rmax: number, hub: Pt): Pt[][] {
  const out: Pt[][] = [];
  for (let i = 0; i < n; i++) {
    const [b0, b1] = [a0 + ((a1 - a0) * i) / n, a0 + ((a1 - a0) * (i + 1)) / n];
    const far = (t: number): number => {
      let r = Math.min(toEdge(H, c, t), rmax);
      while (r > 0 && Math.hypot(c[0] + r * Math.cos(t) - hub[0], c[1] + r * Math.sin(t) - hub[1]) < PIVOT_HUB_R + 0.16) r -= 0.05;
      return r;
    };
    const at = (k: number, r: number): Pt => {
      const m = WEB / 2 / r;
      const t = b0 + m + (b1 - b0 - 2 * m) * k;
      return [c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)];
    };
    const outer = [0, 0.33, 0.67, 1].map((k) => at(k, Math.max(rin + 0.02, far(b0 + (b1 - b0) * k))));
    if (Math.min(...[0, 1].map((k) => far(b0 + (b1 - b0) * k))) < rin + 0.25) continue;
    out.push([...outer, at(1, rin), at(0.5, rin), at(0, rin)]);
  }
  return out;
}
/** a side arm: its outline and its pockets */
function arm(L: BbIntakeLay): { o: Pt[]; cut: Pt[][] } {
  const o = armOutline(L, L.plain ? 9 : 12);
  const H = shrink(o, WEB);
  const P: Pt = [L.px, L.pz];
  const A: Pt = [L.ax, L.az];
  const l = Math.hypot(A[0] - P[0], A[1] - P[1]);
  const back = Math.atan2(P[1] - A[1], P[0] - A[0]);
  const nose = L.r + GUARD_GAP - 0.05;
  if (L.guard) {
    const long = l - nose - PIVOT_HUB_R > 0.5;
    const n = L.r > 1.6 ? 6 : 5;
    const cut = spokes(H, A, 0.52, back - Math.PI, back + Math.PI, n, long ? nose : 9, P);
    if (long) cut.push(...strut(H, P, A, PIVOT_HUB_R + 0.12, l - nose - WEB / 2));
    return { o, cut: holes(cut) };
  }
  if (L.mid) {
    const m = l - Math.hypot(L.mid.x - A[0], L.mid.z - A[1]);
    return { o, cut: holes([...strut(H, P, A, PIVOT_HUB_R + 0.1, m - 0.42), ...strut(H, P, A, m + 0.42, l - 0.5)]) };
  }
  return { o, cut: holes(strut(H, P, A, PIVOT_HUB_R + 0.1, l - 0.5)) };
}

// ── hardware ─────────────────────────────────────────────────────────────────────────────────

/** a belt over two toothed pulleys, `y` its middle */
function belt(x0: number, z0: number, r0: number, x1: number, z1: number, r1: number, y: number, w: number, n = 8): THREE.BufferGeometry[] {
  const p = [paint(extrudeY(beltLoop(x0, z0, r0, x1, z1, r1, n), w * 0.7, y), BLACK)];
  for (const [x, z, r] of [[x0, z0, r0], [x1, z1, r1]]) p.push(paint(rod(r - 0.05, w, 'y', x, y, z, n + 6), PULLEY));
  return p;
}
/** a flanged bearing flush in a plate, seen from the side `s` */
const seat = (x: number, z: number, y: number, s: number, r = 0.31, n = 16): THREE.BufferGeometry[] => [paint(rod(r, 0.05, 'y', x, y + s * 0.025, z, n), STEEL), paint(rod(r * 0.6, 0.03, 'y', x, y + s * 0.06, z, n - 4), '#3a4049')];
/** a goBILDA 5203 on its face at `y`, its body running −y */
function gearmotor(x: number, z: number, y: number, n: number): THREE.BufferGeometry[] {
  const D = BB_DRIVE_MOTOR;
  const part = (p: Pt[], hex: string): THREE.BufferGeometry => paint(turnedPart(p, n).rotateZ(-Math.PI / 2).translate(x, y, z), hex);
  const e = D.len - D.encL;
  return [
    part([[0, 0.2], [0, D.gearR - 0.04], [0.04, D.gearR], [D.gearL - 0.32, D.gearR], [D.gearL - 0.32, D.canR]], '#aeb5be'),
    part([[D.gearL - 0.32, D.gearR + 0.004], [D.gearL, D.gearR + 0.004], [D.gearL, D.canR]], '#d9b13a'),
    part([[D.gearL, D.canR], [e, D.canR], [e, D.encR]], '#3a4048'),
    part([[e, D.encR], [D.len - 0.05, D.encR], [D.len, D.encR - 0.05], [D.len, 0]], BLACK),
  ];
}
/** a servo whose shaft leaves toward `s` along y at (x, z), its top face at `y`: the case, the mounting
 *  flange and the horn on the shaft */
function servo(x: number, z: number, y: number, s: 1 | -1, up: boolean): THREE.BufferGeometry[] {
  const [x0, x1, z0, z1] = servoBox(x, z, up);
  const [f0, f1, g0, g1] = servoBox(x, z, up, SERVO.flange);
  const c = (a: number, b: number): number => (a + b) / 2;
  // the flange is centred on the case
  const [fx, fz] = [c(x0, x1), c(z0, z1)];
  return [
    paint(chamferBoxAt(x1 - x0, SERVO.h, z1 - z0, fx, y - (s * SERVO.h) / 2, fz, 0.03), BLACK),
    paint(chamferBoxAt(f1 - f0 - (up ? 0.06 : 0), 0.1, g1 - g0 - (up ? 0 : 0.06), fx, y - s * 0.42, fz, 0.02), DARK),
    paint(rod(0.24, 0.1, 'y', x, y + s * 0.05, z, 14), STEEL),
  ];
}

export function dressIntake(group: THREE.Object3D): void {
  const mounts: THREE.Object3D[] = [];
  group.traverse((o) => void (o.userData.lay && mounts.push(o)));
  for (const g of mounts) dressMouth(g, g.name.slice('robot:intake:'.length));
}

function dressMouth(g: THREE.Object3D, edge: string): void {
  const L = g.userData.lay as BbIntakeLay;
  const key = JSON.stringify(L);
  const at = (name: string): THREE.Object3D | undefined => g.getObjectByName(`robot:${name}:${edge}`);
  /** High's shape in place of a node's own mesh, in aluminium or rubber */
  const put = (name: string, build: () => THREE.BufferGeometry[]): void => {
    const m = at(name) as THREE.Mesh | undefined;
    if (m) m.geometry = framePart(`kit:${name}|${key}`, build);
  };
  /** ...and everything else on it, painted */
  const kit = (to: string | null, name: string, build: () => THREE.BufferGeometry[]): void => {
    const n = to === null ? g : at(to);
    if (n) addTo(n, `robot:kit:${name}:${edge}`, `parts:${name}|${key}`, build);
  };
  const alu = (name: string, build: () => THREE.BufferGeometry[]): void => {
    put(name, () => build().map((p) => (p.deleteAttribute('color'), p)));
    const m = at(name) as THREE.Mesh | undefined;
    if (!m) return;
    m.material = solidMat(ALU, 0.45, 0.35);
    tag(m, 'alu');
  };
  const sides = [1, -1] as const;
  // sides of a round part, and of a small one
  const N = L.plain ? 10 : 16;
  const BN = L.plain ? 4 : 8;
  const bolt = (x: number, z: number, y: number, s: 1 | -1, r: number): THREE.BufferGeometry => (L.plain ? paint(rod(r, 0.12, 'y', x, y + s * 0.06, z, 6), '#2b3038') : screwY(x, z, y, s, r));
  const lugY = (q: number): number => q * (L.half - mid(Y_LUG));
  const armY = (q: number): number => q * (L.half - mid(Y_ARM));

  // ── bolted to the robot: the pivot plates, pocketed
  alu('intake:fixed', () => sides.map((q) => {
    const o = bbLugOutline(L, q, L.plain ? 8 : 12);
    const back: Pt = [Math.min(...o.map((p) => p[0])), L.pz];
    const cut = L.end && !L.bare ? holes(strut(shrink(o, WEB), back, [L.px, L.pz], 0.5, L.px - back[0] - PIVOT_HUB_R - 0.08)) : [];
    return extrudeY(o, wide(Y_LUG), lugY(q), 0.02, cut);
  }));
  kit(null, 'fixed', () => {
    const p: THREE.BufferGeometry[] = [];
    const inside = L.half - Y_LUG[1];
    for (const q of sides) {
      // the bolts through the plate into the body's side plate, or into its face on a flank
      const x = L.rail + (L.bare ? 0.2 : L.end ? -3.85 : -2.6);
      for (const z of L.end ? [L.pz - 0.42, L.pz + 0.18] : [L.pz - 0.5, L.pz + 0.15]) p.push(bolt(x, z, q * inside, -q as 1 | -1, 0.13));
      p.push(...seat(L.px, L.pz, q * (L.half - Y_LUG[0]), q, 0.31, N));
      if (L.swing === 'ramp') p.push(paint(rod(0.16, 0.42, 'y', L.rx, q * (L.half - Y_LUG[0] + 0.1), L.rz, 10), STEEL));
      if (L.end && !L.bare) for (const z of [BB_GUIDE_Z[0] + 0.4, BB_GUIDE_Z[1] - 0.4]) p.push(bolt(L.rail - 0.6, z, q * (L.half - 2.86), -q as 1 | -1, 0.12));
    }
    if (L.motor) {
      const face = L.half - Y_MOTOR[1];
      p.push(...gearmotor(L.px, L.pz, face, N));
      // its shaft: through the pulley and the arm into the pivot plate's bearing
      p.push(paint(rod(4 * MM, Y_MOTOR[1] - Y_LUG[1], 'y', L.px, (face + L.half - Y_LUG[1]) / 2, L.pz, 10), STEEL));
      // the plate it is bolted to, stood off the pivot plate by two posts behind the arm
      const posts = motorPosts(L);
      p.push(paint(extrudeY(hull([...circle(L.px, L.pz, 0.86, N), ...posts.flatMap(([x, z]) => circle(x, z, 0.17, BN))]), wide(Y_MOTOR), L.half - mid(Y_MOTOR), 0.015, [circle(L.px, L.pz, 0.24, 10).reverse()]), ALU));
      for (const [x, z] of posts) p.push(paint(rod(0.11, Y_MOTOR[0] - Y_LUG[1], 'y', x, L.half - (Y_MOTOR[0] + Y_LUG[1]) / 2, z, 6), STEEL));
      // ...and the cage behind it, whose end plate holds the second stage's shaft
      const end = face - BB_DRIVE_MOTOR.len - 0.1;
      if (L.feed) {
        p.push(paint(extrudeY(circle(L.px, L.pz, 0.9, N), 0.1, end, 0.015), ALU));
        for (const d of [90, 210, 330]) p.push(paint(rod(0.06, face - end, 'y', L.px + 0.81 * Math.cos((d * Math.PI) / 180), (face + end) / 2, L.pz + 0.81 * Math.sin((d * Math.PI) / 180), 6), STEEL));
      }
    }
    // the servo the stage swings on: its horn is bolted to the −y arm, its flange to the pivot plate
    // by a block behind the arm
    const holder = (x: number, z: number, q: 1 | -1, up: boolean): void => {
      const top = L.half - Y_ARM[1] - 0.12;
      p.push(...servo(x, z, q * top, q, up));
      const [x0, , z0, z1] = servoBox(x, z, up, SERVO.flange);
      const far = up ? z1 : x0;
      const y0 = top - 0.37;
      const [cx, cz] = up ? [x, far - SERVO.off / 2 - 0.16] : [far - SERVO.off / 2 + 0.46, (z0 + z1) / 2];
      p.push(paint(chamferBoxAt(up ? 0.6 : 0.3, inside - y0, up ? 0.3 : 0.6, up ? cx : cx - 0.18, q * ((inside + y0) / 2), cz, 0.02), ALU));
    };
    if (L.servo) holder(L.px, L.pz, -1, false);
    if (L.swing === 'ramp' && !L.bare) {
      // the FLOWER ramp's servo, behind on the other side, and its belt outboard to the arm's hub
      holder(L.rsx, L.rsz, 1, L.rsUp);
      const y = L.half - mid(Y_RAMP_BELT);
      p.push(paint(rod(0.12, y - (L.half - Y_ARM[1] - 0.12), 'y', L.rsx, (y + L.half - Y_ARM[1] - 0.12) / 2, L.rsz, 10), STEEL));
      p.push(...belt(L.rsx, L.rsz, 0.28, L.rx, L.rz, 0.3, y, wide(Y_RAMP_BELT), BN));
    }
    if (L.feed) p.push(paint(rod(0.157, L.feed.y1 - L.feed.y0, 'y', L.px, (L.feed.y0 + L.feed.y1) / 2, L.pz, 8), STEEL));
    return p;
  });

  // ── the printed guides low in the mouth's corners, each with its foot against the wheel pod's plate
  put('intake:guides', () => sides.flatMap((q) => {
    const s = new THREE.Shape();
    bbGuide(L, q, L.plain ? 6 : 9).forEach(([a, b], i) => void (i ? s.lineTo(a, b) : s.moveTo(a, b)));
    s.closePath();
    const h = BB_GUIDE_Z[1] - BB_GUIDE_Z[0];
    return [new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false }).translate(0, 0, BB_GUIDE_Z[0]), chamferBoxAt(0.9, 0.12, h, L.rail - 0.6, q * (L.half - 2.8), mid(BB_GUIDE_Z), 0.02)];
  }));

  // ── the second stage
  if (L.feed) {
    const F = L.feed;
    put('intake:transfer', () => F.y.flatMap((y) => gecko(STAGE2_R, y, 16 * MM, L.plain)));
    const t = at('transfer')!;
    t.add(bbPrinted(new THREE.Mesh(framePart(`kit:feedhubs|${key}`, () => F.y.map((y) => rod(0.42, 0.72, 'y', 0, y, 0, 12)))), g.userData.tint as string, `robot:intake:feedhubs:${edge}`));
  }

  // ── the stage: the arms and the front bar in aluminium
  const local = (p: THREE.BufferGeometry[]): THREE.BufferGeometry[] => p.map((q) => q.translate(-L.px, 0, -L.pz));
  const { o, cut } = arm(L);
  alu('intake:stage', () => {
    const p = sides.map((q) => extrudeY(o, wide(Y_ARM), armY(q), 0.02, cut));
    if (L.bar) {
      // a flat bar with a row of holes, across the noses of the arms
      const B = L.bar;
      const w = L.half - Y_ARM[0];
      const s = new THREE.Shape([[-w, B.z0], [w, B.z0], [w, B.z1], [-w, B.z1]].map(([a, b]) => new THREE.Vector2(a, b)));
      const n = Math.floor((2 * w - 1.4) / 0.63);
      for (let i = 0; i <= n; i++) s.holes.push(new THREE.Path(circle((i - n / 2) * 0.63, (B.z0 + B.z1) / 2, 0.157, 8).reverse().map(([a, b]) => new THREE.Vector2(a, b))));
      p.push(new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: false }).rotateX(Math.PI / 2).rotateZ(Math.PI / 2).translate(B.x - 0.12, 0, 0));
    }
    return local(p);
  });
  kit('stage', 'stage', () => {
    const p: THREE.BufferGeometry[] = [];
    const inner = L.half - Y_ARM[1];
    // the roller's shaft, and the steel rod from arm to arm behind the guard
    p.push(paint(rod(0.157, 2 * (L.half - Y_ARM[0]), 'y', L.ax, 0, L.az, 8), STEEL));
    if (L.mid) p.push(paint(rod(0.157, 2 * (L.half - Y_ARM[0]), 'y', L.mid.x, 0, L.mid.z, 8), STEEL));
    if (L.rod) {
      p.push(paint(rod(0.118, 2 * inner, 'y', L.rod[0], 0, L.rod[1], 10), STEEL));
      for (const q of sides) p.push(bolt(...L.rod, q * (L.half - Y_ARM[0]), q, 0.12));
    }
    if (L.bar) for (const q of sides) for (const z of [L.bar.z0 + 0.25, L.bar.z1 - 0.25]) p.push(paint(rod(0.12, 0.05, 'x', L.bar.x + 0.025, armY(q), z, 8), '#2b3038'));
    for (const q of sides) {
      p.push(...seat(L.ax, L.az, q * (L.half - Y_ARM[0]), q, 0.31, N));
      if (L.mid) p.push(...seat(L.mid.x, L.mid.z, q * (L.half - Y_ARM[0]), q, 0.26, N));
      // the hub it turns on
      for (let i = 0; i < 4; i++) p.push(paint(rod(0.08, 0.04, 'y', L.px + 0.36 * Math.cos((i + 0.5) * (Math.PI / 2)), q * (L.half - Y_ARM[0] + 0.02), L.pz + 0.36 * Math.sin((i + 0.5) * (Math.PI / 2)), 6), '#2b3038'));
    }
    if (L.motor) p.push(...belt(L.px, L.pz, 0.32, L.ax, L.az, 0.45, L.half - mid(Y_BELT), wide(Y_BELT), BN));
    if (L.feed && L.mid) p.push(...(L.end ? belt(L.px, L.pz, 0.4, L.mid.x, L.mid.z, 0.4, L.belt, 0.2, BN) : belt(L.px, L.pz, 0.4, L.ax, L.az, 0.4, L.belt, 0.2, BN)), ...belt(L.mid.x, L.mid.z, 0.4, L.ax, L.az, 0.4, L.belt + 0.24, 0.2, BN));
    else if (L.feed) p.push(...belt(L.px, L.pz, 0.4, L.ax, L.az, 0.4, L.belt, 0.2, BN));
    if (L.swing === 'bar') {
      const [sx, sz] = barServo(L);
      p.push(...servo(0, 0, -(inner - 0.1), -1, false).map((s) => s.rotateY(-Math.atan2(L.az - L.pz, L.ax - L.px)).translate(sx, 0, sz)));
    }
    return local(p);
  });

  // the guard, one bent sheet with a flange at each end against the arm
  put('intake:guard', () => {
    const [a0, a1] = L.guard!;
    const r = L.r + GUARD_GAP;
    const inner = L.half - Y_ARM[1];
    return local([bentSheet(L.ax, L.az, r, r + GUARD_SHEET_T, a0, a1, 0, 2 * inner, N - 6), ...sides.map((q) => bentSheet(L.ax, L.az, r + 0.03, r + GUARD_SHEET_T + 0.05, a0, a1, q * (inner - 0.04), 0.08, N - 6))]);
  });

  // ── the roller
  put('intake:roller', () => L.wheels.filter((w) => !w.vec).flatMap((w) => gecko(L.r, w.y, w.w, L.plain)));
  put('intake:vectors', () => L.wheels.flatMap((w) => (w.vec ? vectorRollers(L.r, w.y, w.vec) : [])));
  put('intake:hubs', () => L.wheels.flatMap((w) => (w.vec ? vectorHub(L.r, w.y, w.w, w.vec) : [rod(L.mixed ? BIG_HUB_R : 0.42, w.w + 0.1, 'y', 0, w.y, 0, N), rod(0.3, w.w + 0.3, 'y', 0, w.y, 0, N - 4)])));
  if (L.mid) {
    const M = L.mid;
    put('intake:mid', () => {
      const p: THREE.BufferGeometry[] = [];
      for (const y of tubeStations(L)) {
        p.push(paint(rod(0.34, 0.34, 'y', 0, y, 0, 12), DARK));
        for (let i = 0; i < 3; i++) p.push(paint(rod(0.1, 2 * M.r, 'z', 0, y, 0, 7).rotateY((i * Math.PI) / 3), TUBING));
      }
      return p;
    });
  }

  // ── the FLOWER ramp: one formed sheet, its lip rolled under and its back edge turned down, held along
  // both sides by a rail
  put('ramp:sheet', () => [extrudeY(rampSheet(), 2 * bbRampSheetHalf(L.half), 0)]);
  put('ramp:arms', () => {
    const c = holes(strut(shrink(hull([[0.42, 0.9], [1, 0.6], [0.98, 5.5], [0.42, 5.4]]), 0.09), [0.72, 0.8], [0.72, 5.3], 0.1, 4.4), 0.18);
    return sides.flatMap((q) => [...bbRampArm(L.half, q, 0.02, c), rod(0.36, BB_SWING_ARM_T, 'y', 0, q * (L.half - BB_SWING_ARM_Y), 0, 20)]);
  });
  kit('ramp', 'ramp', () => sides.flatMap((q) => {
    const y = q * (L.half - BB_SWING_ARM_Y + BB_SWING_ARM_T / 2);
    return [
      paint(rod(0.17, 0.03, 'y', 0, y - q * 0.005, 0, 12), STEEL),
      ...BB_RAMP_STANDOFFS.map(([x, z]) => paint(rod(0.1, 0.03, 'y', x, y - q * 0.005, z, 8), '#2b3038')),
      // screws through the rail into the edge of the sheet
      ...[0.9, 1.7, 2.5, 3.2].map((u) => {
        const [x, z] = bbRampLocal(u, u < 1 ? 0.46 : 0.55);
        return paint(rod(0.08, 0.04, 'y', x, q * (bbRampSheetHalf(L.half) + BB_SWING_ARM_T + 0.02), z, 6), '#2b3038');
      }),
    ];
  }));

  // ── the NECTAR bar: an aluminium tube on two arms, geared to its servo at the −y end
  put('nectarbar:bar', () => {
    const { len } = nectarBar(L);
    const p = [rod(BAR_R, 2 * (L.half - Y_BAR_ARM[0]), 'y', len, 0, 0, 18)];
    const H = shrink(bbBarArm(len), 0.12);
    const c = holes(strut(H, [0, 0], [len, 0], 0.4, len - 0.35), 0.15);
    for (const q of sides) {
      const y = q * (L.half - mid(Y_BAR_ARM));
      p.push(extrudeY(bbBarArm(len), wide(Y_BAR_ARM), y, 0.015, c));
    }
    p.push(extrudeY(gearOutline(BAR_GEAR, 34), wide(Y_BAR_ARM) - 0.02, -(L.half - mid(Y_BAR_ARM))));
    return p;
  });
  kit('barpinion', 'pinion', () => [paint(extrudeY(gearOutline(BAR_PINION, 21), 0.18, -(L.half - mid(Y_BAR_ARM))), PULLEY), paint(rod(0.12, 0.46, 'y', 0, -(L.half - 0.74), 0, 10), STEEL)]);

  // ── the side rollers: the same ribbed rubber, upright, round a spoked hub
  for (const e of ['l', 'r']) {
    const wheel = g.getObjectByName(`robot:sideroller:${edge}:${e}`);
    if (!wheel) continue;
    const h = BB_SIDE_ROLLER_H / 2;
    (wheel.children[0] as THREE.Mesh).geometry = framePart('kit:sideTread', () => [
      sweptSkin([
        [-h + 0.12, BB_SIDE_ROLLER_HUB_R], [-h, 0.95], [-h, BB_SIDE_ROLLER_R - 0.14], [-h + 0.14, BB_SIDE_ROLLER_R], [h - 0.14, BB_SIDE_ROLLER_R], [h, BB_SIDE_ROLLER_R - 0.14], [h, 0.95], [h - 0.12, BB_SIDE_ROLLER_HUB_R],
      ].map(([y, r]) => ({ y, p: ribs(BB_SIDE_ROLLER_R, BB_SIDE_ROLLER_R - r) }))).rotateX(Math.PI / 2),
    ]);
    wheel.add(bbPrinted(new THREE.Mesh(framePart('kit:sidehub', () => [rod(BB_SIDE_ROLLER_HUB_R + 0.02, 2 * h - 0.14, 'z', 0, 0, 0, 24), rod(0.34, 2 * h - 0.04, 'z', 0, 0, 0, 14)])), g.userData.tint as string, `robot:intake:sidehub:${edge}:${e}`));
  }
}

/** a spur gear's outline, `n` teeth on a pitch circle of `r` */
function gearOutline(r: number, n: number): Pt[] {
  return Array.from({ length: n }, (_, i) => [[-0.3, -0.04], [-0.12, 0.035], [0.12, 0.035], [0.3, -0.04]].map(([k, d]): Pt => {
    const a = ((i + k) / n) * 2 * Math.PI;
    return [(r + d) * Math.cos(a), (r + d) * Math.sin(a)];
  })).flat();
}

/** the outline of a side roller `d` under its radius: broad ribs, a narrow groove between two, and a
 *  vertex on each axis */
function ribs(r: number, d: number): Pt[] {
  const N = 16;
  const step = (Math.PI * 2) / N;
  return Array.from({ length: N }, (_, i): Pt[] => [
    [(i - 0.36) * step, r - d],
    [i * step, r - d],
    [(i + 0.36) * step, r - d],
    [(i + 0.5) * step, r - d - (d > 0.06 ? 0 : 0.06)],
  ]).flat();
}

/** painted parts as a mesh of their own (`mixMat`: always tagged 'nylon', the bare-metal twins take a
 *  vertex colour for a metal's own) */
function addTo(parent: THREE.Object3D, name: string, key: string, build: () => THREE.BufferGeometry[]): void {
  const m = new THREE.Mesh(framePart(`kit:intake:${key}`, build), mixMat());
  tag(m, 'nylon');
  m.name = name;
  parent.add(m);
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
