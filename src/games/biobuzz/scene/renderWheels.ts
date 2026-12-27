import * as THREE from 'three';

/**
 * THE DRIVE WHEELS' SHAPES, each measured off goBILDA's own STEP file and drawn from the numbers.
 * Millimetres here, inches out. A wheel's axle is +y, and a roller sits at the top.
 *
 * Nothing here picks a wheel, places one or turns one: `renderRobots.ts` does (`BB_WHEEL_PARTS`,
 * `buildDriveWheel`, `buildWheels`), and `renderWheelRoll.ts` says how fast.
 */

/**
 * 3625-0202-0104, THE 104 mm GRIPFORCE MECANUM (STEP 3625-0100-0104 left slant, 3625-0001-0104 right).
 *
 * What makes it read as THIS wheel, in the order a camera gets it: fat black barrels that all but touch;
 * eleven yellow ears a side, each folded square to its own roller's axle with the pin's bright head on
 * it; and a small black hub you can see through. The plate is one sheet folded twice an arm (a ramp out
 * of the flat ring, then the ear), NOT a disc: a disc hides the rollers, which is what the wheel looked
 * like until 2026-12-26.
 */
export const GRIPFORCE = {
  r: 52,
  rollers: 11,
  /** the barrel's waist radius, and the rubber's length along its own axis */
  rollerR: 8.6,
  rollerL: 40,
  /** ear face to ear face; the pin heads stand 0.9 proud of it on each side */
  w: 37.8,
  plateT: 1.5,
  /** the flat ring's outer face, from the wheel's middle (the hub between the plates is 12) */
  plateY: 7.5,
  /** the ear's outer face, from the wheel's centre along its roller's axle */
  earD: 22,
  /** the plate's furthest point from the axle: 3 inside the rubber */
  plateR: 49,
  /** the black ring on the flat, and the hub's web, windows and bore */
  ringR: 29,
  windowR: 22.7,
  webR: 16,
  boreR: 7,
  /** M4 screws through both plates, on the 32 mm square pattern */
  boltR: 16 * Math.SQRT2,
} as const;
const W = GRIPFORCE;
/** 3624-0014-0096, the 96 mm omni: two rows of eight stubby barrels, the rows half a pitch apart and
 *  0.6 into each other, on an all-black plastic body with a dished face */
export const OMNI96 = { r: 48, rollers: 8, rollerR: 6, rollerL: 20.1, w: 24, rowY: 5.7, dishR: 28, lipR: 35, bodyR: 45.5, bodyY: 7, boreR: 7 } as const;
/** 3626-0014-0096 and -0072, the Hogback tractions: a thin rubber band, notched along both shoulders, on
 *  a black plastic wheel of eight spokes. `webR` to `windowR` is the windows between them. */
export const HOGBACK = {
  96: { r: 48, w: 24, shoulderR: 45.5, webR: 26, windowR: 40.5, boreR: 7 },
  72: { r: 36, w: 24, shoulderR: 33.6, webR: 18, windowR: 28.5, boreR: 7 },
} as const;
/** half the crown's flat, and how deep the shoulder notches are */
const CROWN_Y = 6.9;
const NOTCH = 1.3;
export const GRIPFORCE_YELLOW = '#f8cc05';
/** every wheel's rubber, a neutral near-black */
export const WHEEL_RUBBER = '#2d2d2f';
const HUB = '#191b1e';
const WEB = '#25272b';
/** a black tyre's own wheel, a shade that reads inside it from across the field */
const CORE = '#8d959e';
const CORE_WEB = '#6c747d';
const PIN = '#c9ced4';

type V = readonly [number, number, number];
const PITCH = (2 * Math.PI) / W.rollers;
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V): V => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** `r` out from the axle at `a` round from the top, at height `y` along it */
const polar = (r: number, a: number, y: number): V => [r * Math.sin(a), y, r * Math.cos(a)];
/** carry a point `a` round the axle */
const turn = (p: V, a: number): V => [p[0] * Math.cos(a) + p[2] * Math.sin(a), p[1], p[2] * Math.cos(a) - p[0] * Math.sin(a)];

/** loose triangles, wound so the front is on the `out` side whichever way the corners come */
class Soup {
  private pos: number[] = [];
  private nrm: number[] = [];
  private col: number[] = [];
  private ink = new THREE.Color();
  constructor(private hand: 1 | -1) {}
  color(hex: string): this {
    this.ink.set(hex);
    return this;
  }
  /** a triangle facing `out`; `n` gives each corner its own normal, else it is flat */
  tri(a: V, b: V, c: V, out: V, n?: readonly [V, V, V]): void {
    const f = cross(sub(b, a), sub(c, a));
    let v = [a, b, c];
    let m: readonly V[] = n ?? [unit(f), unit(f), unit(f)];
    if (dot(f, out) < 0) {
      v = [a, c, b];
      m = n ? [n[0], n[2], n[1]] : m.map((q): V => [-q[0], -q[1], -q[2]]);
    }
    // a right-slant wheel is the left one in a mirror, which turns every winding over
    const order = this.hand > 0 ? [0, 1, 2] : [0, 2, 1];
    for (const i of order) {
      this.pos.push(v[i][0] / 25.4, (v[i][1] * this.hand) / 25.4, v[i][2] / 25.4);
      this.nrm.push(m[i][0], m[i][1] * this.hand, m[i][2]);
      this.col.push(this.ink.r, this.ink.g, this.ink.b);
    }
  }
  quad(a: V, b: V, c: V, d: V, out: V, n?: readonly [V, V, V, V]): void {
    this.tri(a, b, c, out, n && [n[0], n[1], n[2]]);
    this.tri(a, c, d, out, n && [n[0], n[2], n[3]]);
  }
  fan(pts: readonly V[], out: V): void {
    for (let i = 1; i + 1 < pts.length; i++) this.tri(pts[0], pts[i], pts[i + 1], out);
  }
  build(colors: boolean): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    if (colors) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}

/**
 * THE BARREL'S RADIUS at `s` along its own axis: as fat as it can be without breaking the wheel's
 * cylinder, which is exactly what the STEP's rollers measure. It is not `R - hypot(rho, s/√2)`: the
 * point of the barrel nearest the rim is off to one side of the axle's own radius, and that formula is
 * 0.2 mm thin at the ends.
 */
export function gripforceBarrel(s: number): number {
  const rho = W.r - W.rollerR;
  let r: number = W.rollerR;
  for (let i = 0; i <= 24; i++) {
    const f = (Math.sign(s) * i) / 40;
    // (rho + r·cos f)² + ½(s + r·sin f)² = R², for r
    const c = Math.cos(f);
    const n = Math.sin(f);
    const A = c * c + (n * n) / 2;
    const B = rho * c + (s * n) / 2;
    const C = rho * rho + (s * s) / 2 - W.r * W.r;
    r = Math.min(r, (-B + Math.sqrt(B * B - A * C)) / A);
  }
  return r;
}

/** THE ELEVEN ROLLERS, `hand` +1 for a left-slant wheel (the top roller runs along (+1, +1)). Eleven
 *  equal runs of the buffer, the top one first: the RENDER lane reads one roller out of it. */
export function mecanumRollers(high: boolean, hand: 1 | -1): THREE.BufferGeometry {
  const seg = high ? 7 : 6;
  const S = new Soup(hand);
  // the rubber ends in a rounded lip behind the ear, so the flat end sits a little inside its length
  const e = W.rollerL / 2 - 0.6;
  const st = (high ? [-e, -8, 8, e] : [-e, 0, e]).map((s): [number, number] => [s, gripforceBarrel(s)]);
  for (let i = 0; i < W.rollers; i++) {
    const at = (s: number, r: number, k: number): { p: V; n: V } => {
      const f = (k * 2 * Math.PI) / seg;
      const rad = r * Math.cos(f);
      const side = (r * Math.sin(f)) / Math.SQRT2;
      const q = s / Math.SQRT2;
      const p = turn([q + side, q - side, W.r - W.rollerR + rad], i * PITCH);
      const n = turn([Math.sin(f) / Math.SQRT2, -Math.sin(f) / Math.SQRT2, Math.cos(f)], i * PITCH);
      return { p, n };
    };
    for (let j = 0; j + 1 < st.length; j++) {
      for (let k = 0; k < seg; k++) {
        const c = [at(st[j][0], st[j][1], k), at(st[j][0], st[j][1], k + 1), at(st[j + 1][0], st[j + 1][1], k + 1), at(st[j + 1][0], st[j + 1][1], k)];
        S.quad(c[0].p, c[1].p, c[2].p, c[3].p, c[0].n, [c[0].n, c[1].n, c[2].n, c[3].n]);
      }
    }
    for (const q of [1, -1] as const) {
      const out = turn([q, q, 0], i * PITCH);
      S.fan(Array.from({ length: seg }, (_, k) => at(q * e, st[0][1], k).p), out);
    }
  }
  return S.build(false);
}

/** the ramp's outward tilt: its plane faces 17° round from the top, 60° up out of the flat */
const RAMP_A = (17 * Math.PI) / 180;
const N_FLAT: V = [0, -1, 0];
const N_RAMP: V = [(Math.sin(RAMP_A) * Math.sqrt(3)) / 2, -0.5, (Math.cos(RAMP_A) * Math.sqrt(3)) / 2];
const N_EAR: V = [-Math.SQRT1_2, -Math.SQRT1_2, 0];
/** a point of the ear's outer face: `u` across it, `z` out from the wheel's axle */
const ear = (u: number, z: number): V => [W.earD * Math.SQRT1_2 + u * Math.SQRT1_2, W.earD * Math.SQRT1_2 - u * Math.SQRT1_2, z];
/** the fold between the flat and the ramp, at `t` along it */
const foldFlat = (t: number): V => [31.47 * Math.sin(RAMP_A) + t * Math.cos(RAMP_A), W.plateY, 31.47 * Math.cos(RAMP_A) - t * Math.sin(RAMP_A)];
/** the fold between the ramp and the ear, at `u` across the ear */
const foldEar = (u: number): V => ear(u, 33.01 - 0.643 * u);
/** the same corner on the sheet's inner face: one thickness in from every plane that meets there */
const inner = (p: V, a: V, b: V = a): V => {
  const k = W.plateT / (1 + dot(a, b));
  return [p[0] + (a[0] + b[0]) * k, p[1] + (a[1] + b[1]) * k, p[2] + (a[2] + b[2]) * k];
};
/** the ramp's two ends on the flat, and on the ear */
const FLAT_T = [-6.9, 7.6] as const;
const EAR_U = [-4.66, 5.4] as const;
/** the ear round its pin, from the leading side to the trailing one */
const EAR_HIGH: readonly [number, number][] = [[3.87, 43], [2.3, 45.6], [-2.2, 45.8], [-4.6, 42.6]];
const EAR_LOW: readonly [number, number][] = [[2.8, 45.8], [-3.7, 45.8]];

/** EVERYTHING THAT IS NOT RUBBER, in one painted mesh: both folded plates, the pins, the black ring,
 *  the hub's web and its screws. Low has the plates without a thickness and the hub as a black disc. */
export function mecanumMetal(high: boolean, hand: 1 | -1): THREE.BufferGeometry {
  const S = new Soup(hand);
  const flip = (n: V): V => [-n[0], -n[1], -n[2]];
  for (const side of [1, -1] as const) {
    // the far plate is the near one turned half round about the wheel's vertical
    const put = (p: V, a: number): V => turn([p[0] * side, p[1] * side, p[2]], a);
    const up: V = [0, side, 0];
    const A = foldFlat(FLAT_T[0]);
    const B = foldFlat(FLAT_T[1]);
    const C = foldEar(EAR_U[1]);
    const D = foldEar(EAR_U[0]);
    const tip = (high ? EAR_HIGH : EAR_LOW).map(([u, z]) => ear(u, z));
    const Ai = high ? inner(A, N_FLAT, N_RAMP) : A;
    const Bi = high ? inner(B, N_FLAT, N_RAMP) : B;
    const Ci = high ? inner(C, N_RAMP, N_EAR) : C;
    const Di = high ? inner(D, N_RAMP, N_EAR) : D;
    const tipI = high ? tip.map((p) => inner(p, N_EAR)) : tip;
    for (let i = 0; i < W.rollers; i++) {
      const a = i * PITCH;
      const q = (p: V): V => put(p, a);
      S.color(GRIPFORCE_YELLOW);
      S.quad(q(A), q(B), q(C), q(D), q(flip(N_RAMP)));
      S.quad(q(Ai), q(Bi), q(Ci), q(Di), q(N_RAMP));
      S.fan([D, C, ...tip].map(q), q(flip(N_EAR)));
      S.fan([Di, Ci, ...tipI].map(q), q(N_EAR));
      if (high) {
        // the sheet's own edge: round the ear, and up the ramp's long side
        const rim = [C, ...tip, D, A];
        const rimI = [Ci, ...tipI, Di, Ai];
        const mid: V = ear(0, 40);
        for (let k = 0; k + 1 < rim.length; k++) {
          const m: V = [(rim[k][0] + rim[k + 1][0]) / 2, (rim[k][1] + rim[k + 1][1]) / 2, (rim[k][2] + rim[k + 1][2]) / 2];
          S.quad(q(rim[k]), q(rim[k + 1]), q(rimI[k + 1]), q(rimI[k]), q(k === rim.length - 2 ? [-1, 0, 0] : sub(m, mid)));
        }
        // the pin's head, a low hex button on the ear
        S.color(PIN);
        const head = (r: number, h: number, k: number): V => {
          const f = (k * Math.PI) / 3;
          const p = ear(r * Math.cos(f), W.r - W.rollerR + r * Math.sin(f));
          return [p[0] + h * Math.SQRT1_2, p[1] + h * Math.SQRT1_2, p[2]];
        };
        for (let k = 0; k < 6; k++) S.tri(q(head(2.5, 0.15, k)), q(head(2.5, 0.15, k + 1)), q(head(0, 1.1, 0)), q(flip(N_EAR)));
      }
      // the flat, from the black ring out to the ramp and across the notch to the next one
      S.color(GRIPFORCE_YELLOW);
      const next = turn(A, PITCH);
      const mid = Math.atan2(B[0], B[2]);
      const start = Math.atan2(A[0], A[2]);
      const y = W.plateY;
      const g0 = polar(W.ringR, start, y);
      const g1 = polar(W.ringR, mid, y);
      const g2 = polar(W.ringR, start + PITCH, y);
      const o = [g0, g1, g2].map(q);
      if (high) S.quad(o[1], o[2], q(next), q(B), up);
      else S.tri(o[2], q(next), q(B), up);
      if (high) S.quad(o[0], o[1], q(B), q(A), up);
      else S.quad(o[0], o[2], q(B), q(A), up);
      // the black ring, on the same steps so the two meet
      S.color(HUB);
      // (a little inside the core wall behind it, or daylight shows between two rings of flat steps)
      const r0 = high ? W.windowR - 0.7 : W.boreR;
      const w = [polar(r0, start, y), polar(r0, mid, y), polar(r0, start + PITCH, y)].map(q);
      if (high) {
        S.quad(w[0], w[1], o[1], o[0], up);
        S.quad(w[1], w[2], o[2], o[1], up);
      } else S.quad(w[0], w[2], o[2], o[0], up);
    }
  }
  if (high) hub(S);
  return S.build(true);
}

/** a plastic wheel's web from `y0` to `y1`: the bore, a solid middle out to `webR`, then eight spokes with
 *  windows between them, inside a wall at `windowR` that runs `half` each way along the axle */
function spokes(S: Soup, boreR: number, webR: number, windowR: number, y0: number, y1: number, half: number, web = WEB, wall = HUB): void {
  const n = 16;
  const at = (r: number, k: number, y: number): V => polar(r, ((k + 0.5) * 2 * Math.PI) / n, y);
  for (let k = 0; k < n; k++) {
    const m = polar(-1, ((k + 1) * 2 * Math.PI) / n, 0);
    S.color(web);
    for (const [y, s] of [[y1, 1], [y0, -1]] as const) {
      S.quad(at(boreR, k, y), at(boreR, k + 1, y), at(webR, k + 1, y), at(webR, k, y), [0, s, 0]);
      if (k % 2) S.quad(at(webR, k, y), at(webR, k + 1, y), at(windowR, k + 1, y), at(windowR, k, y), [0, s, 0]);
    }
    S.color(wall);
    if (k % 2) S.quad(at(boreR, k - 1, y0), at(boreR, k + 1, y0), at(boreR, k + 1, y1), at(boreR, k - 1, y1), m);
    S.quad(at(windowR, k, -half), at(windowR, k + 1, -half), at(windowR, k + 1, half), at(windowR, k, half), m);
  }
}

/** the GripForce's hub: the web set to one side of the middle, and the four screws through both plates */
function hub(S: Soup): void {
  spokes(S, W.boreR, W.webR, W.windowR, 0, 6, W.plateY);
  // the screws' heads and nuts, as low hex buttons
  S.color(WEB);
  for (let i = 0; i < 4; i++) {
    const c = polar(W.boltR, ((i + 0.5) * Math.PI) / 2, 0);
    for (const s of [-1, 1] as const) {
      const p = (k: number): V => [c[0] + 3.9 * Math.cos((k * Math.PI) / 3), W.plateY * s, c[2] + 3.9 * Math.sin((k * Math.PI) / 3)];
      for (let k = 0; k < 6; k++) S.tri(p(k), p(k + 1), [c[0], 11.7 * s, c[2]], [0, s, 0]);
    }
  }
}

/** a ring of quads round the axle from `[r0, y0]` to `[r1, y1]`, facing `[radial, axial]`; `smooth` shades it round */
function band(S: Soup, seg: number, r0: number, y0: number, r1: number, y1: number, face: readonly [number, number], smooth = false): void {
  for (let k = 0; k < seg; k++) {
    const a = ((k - 0.5) * 2 * Math.PI) / seg;
    const b = ((k + 0.5) * 2 * Math.PI) / seg;
    const out = (q: number): V => polar(face[0], q, face[1]);
    S.quad(polar(r0, a, y0), polar(r0, b, y0), polar(r1, b, y1), polar(r1, a, y1), out((a + b) / 2), smooth ? [out(a), out(b), out(b), out(a)].map(unit) as unknown as readonly [V, V, V, V] : undefined);
  }
}

/** THE OMNI'S SIXTEEN BARRELS, each lying along the rim: its outline is the wheel's own circle */
export function omniRollers(high: boolean): THREE.BufferGeometry {
  const O = OMNI96;
  const S = new Soup(1);
  const seg = high ? 7 : 5;
  const rho = O.r - O.rollerR;
  const e = O.rollerL / 2;
  const st = high ? [-e, -4, 4, e] : [-e, 0, e];
  for (let i = 0; i < O.rollers * 2; i++) {
    const a = (i * Math.PI) / O.rollers;
    const y = i % 2 ? -O.rowY : O.rowY;
    const at = (s: number, k: number): V => {
      const r = O.r - Math.hypot(rho, s);
      const f = (k * 2 * Math.PI) / seg;
      return turn([s, y + r * Math.sin(f), rho + r * Math.cos(f)], a);
    };
    const nrm = (k: number): V => turn([0, Math.sin((k * 2 * Math.PI) / seg), Math.cos((k * 2 * Math.PI) / seg)], a);
    for (let j = 0; j + 1 < st.length; j++) {
      for (let k = 0; k < seg; k++) S.quad(at(st[j], k), at(st[j], k + 1), at(st[j + 1], k + 1), at(st[j + 1], k), nrm(k + 0.5), [nrm(k), nrm(k + 1), nrm(k + 1), nrm(k)]);
    }
    for (const q of [1, -1] as const) S.fan(Array.from({ length: seg }, (_, k) => at(q * e, k)), turn([q, 0, 0], a));
  }
  return S.build(false);
}

/** the omni's plastic body: a drum the barrels stand out of, dished to a web in the middle */
export function omniBody(high: boolean): THREE.BufferGeometry {
  const O = OMNI96;
  const S = new Soup(1);
  const seg = high ? 16 : 10;
  const face = high ? O.w / 2 : O.bodyY;
  S.color(CORE);
  band(S, seg, O.bodyR, -O.bodyY, O.bodyR, O.bodyY, [1, 0], true);
  band(S, seg, O.dishR, -face, O.dishR, face, [-1, 0], true);
  for (const s of [1, -1] as const) {
    if (high) {
      S.color(CORE_WEB);
      band(S, seg, O.dishR, s * face, O.lipR, s * face, [0, s]);
      band(S, seg, O.lipR, s * O.bodyY, O.lipR, s * face, [1, 0], true);
      S.color(CORE);
      band(S, seg, O.lipR, s * O.bodyY, O.bodyR, s * O.bodyY, [0, s]);
    } else band(S, seg, O.dishR, s * face, O.bodyR, s * face, [0, s]);
    S.color(CORE_WEB);
    band(S, seg, O.boreR, s > 0 ? 4 : 0, O.dishR, s > 0 ? 4 : 0, [0, s]);
  }
  if (high) band(S, seg, O.boreR, 0, O.boreR, 4, [-1, 0], true);
  return S.build(true);
}

/** A HOGBACK'S TYRE: a flat crown, sloped shoulders, and (High) sixteen notches along each */
export function hogbackTyre(size: keyof typeof HOGBACK, high: boolean): THREE.BufferGeometry {
  const H = HOGBACK[size];
  const S = new Soup(1);
  const seg = high ? 32 : 12;
  const h = H.w / 2;
  // inside the wheel's own sixteen-sided wall, so no light shows between the two
  const rIn = H.windowR - 1.2;
  band(S, seg, H.r, -CROWN_Y, H.r, CROWN_Y, [1, 0], true);
  for (const s of [1, -1] as const) {
    if (!high) {
      band(S, seg, H.r, s * CROWN_Y, H.shoulderR, s * h, [0.9, s * 0.44], true);
      band(S, seg, rIn, s * h, H.shoulderR, s * h, [0, s]);
      continue;
    }
    for (let k = 0; k < seg; k++) {
      const a = ((k - 0.5) * 2 * Math.PI) / seg;
      const b = ((k + 0.5) * 2 * Math.PI) / seg;
      const d = k % 2 ? NOTCH : 0;
      const slope = (q: number): V => polar(0.9, q, s * 0.44);
      const p = (q: number, inY: boolean, dep: number): V => polar((inY ? H.r : H.shoulderR) - dep, q, s * (inY ? CROWN_Y : h));
      S.quad(p(a, true, d), p(b, true, d), p(b, false, d), p(a, false, d), slope((a + b) / 2), [slope(a), slope(b), slope(b), slope(a)]);
      S.quad(polar(rIn, a, s * h), polar(rIn, b, s * h), p(b, false, d), p(a, false, d), [0, s, 0]);
      if (!d) continue;
      S.quad(p(a, true, 0), p(b, true, 0), p(b, true, d), p(a, true, d), [0, s, 0]);
      for (const [q, w] of [[a, 1], [b, -1]] as const) S.quad(p(q, true, 0), p(q, false, 0), p(q, false, d), p(q, true, d), polar(w, q + Math.PI / 2, 0));
    }
  }
  return S.build(false);
}

/** a Hogback's plastic wheel; on Low the windows are filled */
export function hogbackCore(size: keyof typeof HOGBACK, high: boolean): THREE.BufferGeometry {
  const H = HOGBACK[size];
  const S = new Soup(1);
  if (high) spokes(S, H.boreR, H.webR, H.windowR, -4, 0, H.w / 2, CORE_WEB, CORE);
  else {
    const seg = 12;
    S.color(CORE_WEB);
    for (const [y, s] of [[0, 1], [-4, -1]] as const) S.fan(Array.from({ length: seg }, (_, k) => polar(H.windowR, ((k - 0.5) * 2 * Math.PI) / seg, y)), [0, s, 0]);
    S.color(CORE);
    band(S, seg, H.windowR, -H.w / 2, H.windowR, H.w / 2, [-1, 0], true);
  }
  return S.build(true);
}
