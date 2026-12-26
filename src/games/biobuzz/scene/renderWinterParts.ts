import * as THREE from 'three';
import { winterRand as rnd, type WinterLevel, type WinterRun, type WinterSnow } from '../graphics/winterLayout';

/**
 * THE WINTER DECOR'S SHAPES (`renderWinter.ts` places them). Everything is written into a triangle soup
 * with a colour per vertex, so any number of different things merge into one draw with one material.
 *
 * COLOURS KEEP CLEAR OF THE GAME'S: no red or blue (alliances, NECTAR), no yellow (POLLEN), no bright
 * green (the FLOWER stems). What is left is dark evergreen, snow, ivory, kraft paper, copper and slate.
 */

type RGB = readonly [number, number, number];

const linear = (hex: number): RGB => {
  const c = new THREE.Color().setHex(hex);
  return [c.r, c.g, c.b];
};
const mul = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
const lerp3 = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

const C = {
  needleIn: linear(0x14251c),
  needle: linear(0x1d3728),
  needleTip: linear(0x335643),
  snow: linear(0xe6ebf1),
  bark: linear(0x3d2e24),
  ivory: linear(0xd9d2c2),
  ivoryDark: linear(0x8f8878),
  kraft: linear(0x9b7a57),
  kraftDark: linear(0x84664a),
  slate: linear(0x585d64),
  slateDark: linear(0x4c5157),
  pine: linear(0x2c4438),
  copper: linear(0xa9714e),
  silver: linear(0xb4bcc6),
  /** the ribbon on a garland: a dull champagne, well under the field's whites */
  satin: linear(0x9c8a70),
  plum: linear(0x55434f),
  wire: linear(0x20221f),
  metal: linear(0x3a3d42),
  wood: linear(0x5b4634),
};
/** a lit bulb drawn in the soup (Low, where the bulbs have no draw of their own): brighter than
 * any paint, so it reads as lit under every rig */
const LIT: RGB = [3.4, 2.1, 1.0];

type P3 = [number, number, number];

export class Soup {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly col: number[] = [];

  /** a triangle with one colour per corner; `n` a shared normal, else the face's own */
  tri(a: P3, b: P3, c: P3, ca: RGB, cb: RGB = ca, cc: RGB = ca, n?: P3): void {
    let m = n;
    if (!m) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      const l = Math.hypot(x, y, z) || 1;
      m = [x / l, y / l, z / l];
    }
    this.pos.push(...a, ...b, ...c);
    this.nor.push(...m, ...m, ...m);
    this.col.push(...ca, ...cb, ...cc);
  }

  /** a quad, a→b→c→d round its edge */
  quad(a: P3, b: P3, c: P3, d: P3, ca: RGB, cb: RGB = ca, cc: RGB = cb, cd: RGB = ca, n?: P3): void {
    this.tri(a, b, c, ca, cb, cc, n);
    this.tri(a, c, d, ca, cc, cd, n);
  }

  /** an upright box turned by `yaw` about its own middle; `z` is its bottom */
  box(x: number, y: number, z: number, w: number, d: number, h: number, yaw: number, side: RGB, top: RGB = side): void {
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    const p = (u: number, v: number, t: number): P3 => [x + (u * w * cs - v * d * sn) / 2, y + (u * w * sn + v * d * cs) / 2, z + t * h];
    const ring: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < 4; i++) {
      const [u0, v0] = ring[i];
      const [u1, v1] = ring[(i + 1) % 4];
      this.quad(p(u0, v0, 0), p(u1, v1, 0), p(u1, v1, 1), p(u0, v0, 1), mul(side, 0.86), mul(side, 0.86), side, side);
    }
    this.quad(p(-1, -1, 1), p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1), top);
  }

  /** a tube through `pts` */
  tube(pts: readonly P3[], r: number, sides: number, c: RGB): void {
    const up = new THREE.Vector3(0, 0, 1);
    const t = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
    let prev: P3[] | null = null;
    let prevN: P3[] = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[Math.max(0, i - 1)], q = pts[Math.min(pts.length - 1, i + 1)];
      t.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]).normalize();
      a.crossVectors(t, up);
      if (a.lengthSq() < 1e-6) a.set(1, 0, 0);
      a.normalize();
      b.crossVectors(a, t);
      const ring: P3[] = [];
      const ns: P3[] = [];
      for (let k = 0; k < sides; k++) {
        const ang = (k / sides) * Math.PI * 2;
        const n: P3 = [a.x * Math.cos(ang) + b.x * Math.sin(ang), a.y * Math.cos(ang) + b.y * Math.sin(ang), a.z * Math.cos(ang) + b.z * Math.sin(ang)];
        ns.push(n);
        ring.push([pts[i][0] + n[0] * r, pts[i][1] + n[1] * r, pts[i][2] + n[2] * r]);
      }
      if (prev) for (let k = 0; k < sides; k++) this.quad(prev[k], prev[(k + 1) % sides], ring[(k + 1) % sides], ring[k], c, c, c, c, prevN[k]);
      prev = ring;
      prevN = ns;
    }
  }

  /** a solid of revolution about the vertical through (x, y): `prof` is [radius, z] from the bottom */
  lathe(x: number, y: number, prof: readonly (readonly [number, number])[], sides: number, c: RGB | ((i: number) => RGB)): void {
    const at = typeof c === 'function' ? c : () => c;
    for (let i = 0; i + 1 < prof.length; i++) {
      const [r0, z0] = prof[i];
      const [r1, z1] = prof[i + 1];
      const slope = Math.atan2(r0 - r1, z1 - z0);
      for (let k = 0; k < sides; k++) {
        const a0 = (k / sides) * Math.PI * 2, a1 = ((k + 1) / sides) * Math.PI * 2;
        const am = (a0 + a1) / 2;
        const n: P3 = [Math.cos(am) * Math.cos(slope), Math.sin(am) * Math.cos(slope), Math.sin(slope)];
        const p = (r: number, a: number, z: number): P3 => [x + r * Math.cos(a), y + r * Math.sin(a), z];
        if (r0 > 1e-4) this.tri(p(r0, a0, z0), p(r0, a1, z0), p(r1, a1, z1), at(i), at(i), at(i + 1), n);
        if (r1 > 1e-4) this.tri(p(r0, a0, z0), p(r1, a1, z1), p(r1, a0, z1), at(i), at(i + 1), at(i + 1), n);
      }
    }
  }

  /** append another soup, scaled by `s`, turned by `yaw` and moved */
  add(o: Soup, x: number, y: number, z: number, s: number, yaw: number): void {
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    for (let i = 0; i < o.pos.length; i += 3) {
      const px = o.pos[i] * s, py = o.pos[i + 1] * s;
      this.pos.push(x + px * cs - py * sn, y + px * sn + py * cs, z + o.pos[i + 2] * s);
      this.nor.push(o.nor[i] * cs - o.nor[i + 1] * sn, o.nor[i] * sn + o.nor[i + 1] * cs, o.nor[i + 2]);
    }
    for (const v of o.col) this.col.push(v);
  }

  get triangles(): number {
    return this.pos.length / 9;
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}

/** where a lit bulb hangs, and how big: full size on a string, small on a tree or a garland */
export interface Bulb {
  x: number;
  y: number;
  z: number;
  s: number;
}

// ───────────────────────────────────────────────────────────────────────────────── the tree ──

/** the height the tree shapes are drawn at; a placed tree is scaled from it */
export const TREE_H = 130;
/** its widest bough, at that height: exact, `treeSoup` fits the finished shape to it */
export const TREE_R = 45;

interface TreeDetail {
  tiers: number;
  /** boughs on the lowest and the highest tier */
  low: number;
  high: number;
  /** twigs down each side of a bough */
  twigs: number;
  ornaments: number;
  bulbs: number;
}
const TREE_DETAIL: Record<'high' | 'medium' | 'far' | 'mini', TreeDetail> = {
  high: { tiers: 16, low: 14, high: 6, twigs: 5, ornaments: 24, bulbs: 64 },
  medium: { tiers: 12, low: 11, high: 5, twigs: 3, ornaments: 14, bulbs: 36 },
  far: { tiers: 8, low: 8, high: 4, twigs: 1, ornaments: 0, bulbs: 0 },
  mini: { tiers: 6, low: 7, high: 3, twigs: 1, ornaments: 0, bulbs: 0 },
};

/** the height of a bough's spine at `s` (0 trunk, 1 tip) for a bough `len` long: up out of the trunk,
 * down under its own weight, and up again at the tip */
const droop = (s: number, len: number, k: number): number => len * (0.16 * s - k * s * s + 0.52 * k * s * s * s * s);

/**
 * AN EVERGREEN: a trunk, a dark ragged core so no light shows through, and tiers of separate boughs.
 * A bough is a drooping spine with twigs down both sides, each a narrow folded leaf hanging off it, so
 * its outline is feathered and no two tiers line up. Snow lies along the top of the boughs and on some
 * of the twigs, thicker out toward the tips, never underneath.
 */
export function treeSoup(kind: 'high' | 'medium' | 'far' | 'mini', seed: number): { soup: Soup; bulbs: Bulb[] } {
  const d = TREE_DETAIL[kind];
  const rough = kind === 'far' || kind === 'mini';
  const out = new Soup();
  const bulbs: Bulb[] = [];
  let n = seed * 1000;
  const r = (): number => rnd(n++);
  const base = 22;
  const span = TREE_H - base - 9;

  out.lathe(0, 0, [[3.1, 0], [2.7, base], [0.5, TREE_H - 5]], rough ? 4 : 7, C.bark);
  // the core: a cone with a ragged skin, well inside the boughs
  const coreN = rough ? 6 : 11;
  for (let t = 0; t < 4; t++) {
    const u0 = t / 4, u1 = (t + 1.35) / 4;
    const z0 = base + 2 + span * u0, z1 = Math.min(TREE_H - 5, base + 2 + span * u1);
    const r0 = TREE_R * 0.56 * Math.pow(1 - u0, 1.25);
    for (let k = 0; k < coreN; k++) {
      const a0 = ((k - 0.1) / coreN) * Math.PI * 2 + t, a1 = ((k + 1.1) / coreN) * Math.PI * 2 + t;
      const rr = r0 * (0.86 + r() * 0.2);
      out.tri([Math.cos(a0) * rr, Math.sin(a0) * rr, z0 - r() * 4], [Math.cos(a1) * rr, Math.sin(a1) * rr, z0 - r() * 4], [0, 0, z1], C.needleIn, C.needleIn, mul(C.needleIn, 0.8));
    }
  }

  const tips: { x: number; y: number; z: number; tier: number; a: number }[] = [];
  for (let t = 0; t < d.tiers; t++) {
    const u = t / (d.tiers - 1);
    const zt = base + span * Math.pow(u, 0.94);
    const count = Math.round(d.low + (d.high - d.low) * u);
    const reach = TREE_R * Math.pow(1 - u, 0.88) + 4.5;
    const sag = 0.62 - 0.3 * u;
    const turn = r() * Math.PI * 2;
    for (let b = 0; b < count; b++) {
      const a = turn + ((b + (r() - 0.5) * 0.5) / count) * Math.PI * 2;
      const len = reach * (0.84 + r() * 0.24);
      const z0 = zt + (r() - 0.5) * 3.2;
      const dx = Math.cos(a), dy = Math.sin(a);
      const k = sag * (0.86 + r() * 0.3);
      const shade = 0.86 + r() * 0.3;
      const spine = (s: number): P3 => [dx * len * s, dy * len * s, z0 + droop(s, len, k)];
      // lit as a rounded mass: out and up, not by each leaf's own facing
      const nrm = (side: number): P3 => {
        const x = dx * 0.62 - dy * side * 0.38, y = dy * 0.62 + dx * side * 0.38, z = 0.62;
        const l = Math.hypot(x, y, z);
        return [x / l, y / l, z / l];
      };
      // the short boughs up top are as full as the long ones, or the trunk shows between them
      const wide = Math.max(len * (rough ? 0.52 : 0.4), 8.5);
      const steps = d.twigs + 1;
      // the leaf down the middle of the bough
      for (let i = 0; i < steps; i++) {
        const s0 = 0.16 + (0.84 * i) / steps, s1 = 0.16 + (0.84 * (i + 1)) / steps;
        const p0 = spine(s0), p1 = spine(s1);
        const w0 = wide * 0.24 * (1 - s0 * 0.75), w1 = i === steps - 1 ? 0 : wide * 0.24 * (1 - s1 * 0.75);
        const c0 = mul(lerp3(C.needleIn, C.needleTip, s0 * 0.85), shade), c1 = mul(lerp3(C.needleIn, C.needleTip, s1 * 0.85), shade);
        for (const side of [-1, 1]) {
          const e0: P3 = [p0[0] - dy * side * w0, p0[1] + dx * side * w0, p0[2] - w0 * 0.55];
          const e1: P3 = [p1[0] - dy * side * w1, p1[1] + dx * side * w1, p1[2] - w1 * 0.55];
          if (side > 0) out.quad(p0, p1, e1, e0, c0, c1, c1, c0, nrm(side));
          else out.quad(p0, e0, e1, p1, c0, c0, c1, c1, nrm(side));
        }
      }
      // the twigs
      for (let i = 1; i <= d.twigs; i++) {
        for (const side of [-1, 1]) {
          const s = 0.2 + (0.72 * (i - 0.5 + (r() - 0.5) * 0.5)) / d.twigs;
          const p = spine(s);
          const l = wide * (1.12 - 0.62 * s) * (0.8 + r() * 0.4) * (rough ? 1.15 : 1);
          const fwd = 0.78 + r() * 0.2, out_ = Math.sqrt(1 - Math.min(0.97, fwd * fwd * 0.62));
          const tx = dx * fwd * 0.8 - dy * side * out_, ty = dy * fwd * 0.8 + dx * side * out_;
          const tl = Math.hypot(tx, ty);
          const ux = tx / tl, uy = ty / tl;
          const drop = l * (0.26 + r() * 0.24);
          const tip: P3 = [p[0] + ux * l, p[1] + uy * l, p[2] - drop];
          const hw = l * (rough ? 0.34 : 0.2);
          const mx = p[0] + ux * l * 0.45, my = p[1] + uy * l * 0.45, mz = p[2] - drop * 0.3;
          const m1: P3 = [mx - uy * hw, my + ux * hw, mz - hw * 0.5], m2: P3 = [mx + uy * hw, my - ux * hw, mz - hw * 0.5];
          const ci = mul(lerp3(C.needleIn, C.needle, 0.35 + s * 0.65), shade), ct = mul(C.needleTip, shade * (0.8 + r() * 0.35));
          out.tri(p, m2, tip, ci, mul(C.needle, shade), ct, nrm(side));
          out.tri(p, tip, m1, ci, ct, mul(C.needle, shade), nrm(side));
          // snow caught on the outer half of a twig
          if (r() < 0.1 + s * 0.26) {
            const q = 0.52, sw = hw * (0.34 + r() * 0.26), lift = 0.55;
            const s0: P3 = [p[0] + ux * l * 0.2, p[1] + uy * l * 0.2, p[2] - drop * 0.1 + lift];
            const s2: P3 = [p[0] + ux * l * 0.86, p[1] + uy * l * 0.86, p[2] - drop * 0.8 + lift];
            const sm: P3 = [p[0] + ux * l * q, p[1] + uy * l * q, p[2] - drop * 0.36 + lift];
            out.quad(s0, [sm[0] + uy * sw, sm[1] - ux * sw, sm[2] - sw * 0.35], s2, [sm[0] - uy * sw, sm[1] + ux * sw, sm[2] - sw * 0.35], C.snow, C.snow, C.snow, C.snow, [ux * 0.3, uy * 0.3, 0.905]);
          }
        }
      }
      // snow lying along the spine, broken and uneven
      const cuts = kind === 'mini' ? 1 : rough ? 2 : kind === 'medium' ? 3 : 5;
      let pw = 0;
      for (let i = 0; i < cuts; i++) {
        const s0 = 0.3 + (0.66 * i) / cuts, s1 = 0.3 + (0.66 * (i + 1)) / cuts;
        const w1 = (cuts > 1 && i === cuts - 1) || r() < 0.26 ? 0 : wide * (0.06 + 0.12 * r());
        if (pw + w1 > 0) {
          const p0 = spine(s0), p1 = spine(s1);
          const lift = 0.75;
          const L = (p: P3, w: number, side: number): P3 => [p[0] - dy * side * w, p[1] + dx * side * w, p[2] + lift - w * 0.42];
          const T = (p: P3): P3 => [p[0], p[1], p[2] + lift + 0.3];
          out.quad(T(p0), L(p0, pw, -1), L(p1, w1, -1), T(p1), C.snow, C.snow, C.snow, C.snow, nrm(-0.7));
          out.quad(T(p0), T(p1), L(p1, w1, 1), L(p0, pw, 1), C.snow, C.snow, C.snow, C.snow, nrm(0.7));
        }
        pw = w1;
      }
      const e = spine(0.93);
      tips.push({ x: e[0], y: e[1], z: e[2], tier: t, a });
    }
  }
  // the leader: a tuft of upright leaves at the top
  const topZ = TREE_H - 10;
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + 0.4;
    out.tri([Math.cos(a) * 3.4, Math.sin(a) * 3.4, topZ - 3], [Math.cos(a + 1.5) * 3.4, Math.sin(a + 1.5) * 3.4, topZ - 3], [Math.cos(a) * 0.6, Math.sin(a) * 0.6, TREE_H - 1], C.needle, C.needle, C.needleTip);
  }

  if (d.ornaments) {
    const paints = [C.ivory, C.copper, C.silver, C.plum];
    for (let i = 0; i < d.ornaments; i++) {
      const p = tips[Math.floor((i + 0.2 + r() * 0.6) * (tips.length / d.ornaments)) % tips.length];
      const R = 1.55 + r() * 0.75;
      out.lathe(p.x * 0.97, p.y * 0.97, [[0, p.z - 1.4 - 2 * R], [R * 0.8, p.z - 1.4 - 1.6 * R], [R, p.z - 1.4 - R], [R * 0.8, p.z - 1.4 - 0.4 * R], [0.35, p.z - 1.4], [0.3, p.z - 0.4]], kind === 'high' ? 7 : 5, mul(paints[i % 4], 1.05));
    }
    // a glass finial at the top, turned like a spindle
    out.lathe(0, 0, [[0.5, TREE_H - 4], [1.5, TREE_H - 2.4], [0.7, TREE_H - 1], [2.1, TREE_H + 1.6], [0.8, TREE_H + 4], [0.35, TREE_H + 8.5], [0, TREE_H + 11]], 8, C.silver);
    // the string of small lights, wound down the tree along the bough tips
    for (let i = 0; i < d.bulbs; i++) {
      const u = (i + 0.5) / d.bulbs;
      const zt = base + 4 + span * Math.pow(u, 0.8) * 0.97;
      const a = i * 2.399963 + r() * 0.5;
      const rr = (TREE_R * Math.pow(Math.max(0, 1 - (zt - base) / span), 0.88) + 4) * (0.88 + r() * 0.14);
      bulbs.push({ x: Math.cos(a) * rr, y: Math.sin(a) * rr, z: zt - rr * 0.18, s: 0.68 });
    }
  }
  // the twigs reach past the boughs they grow on, by an amount the seed decides: fit the whole to the
  // radius the layouts are placed by, and keep the lowest tips off the floor
  let far = 0;
  for (let i = 0; i < out.pos.length; i += 3) far = Math.max(far, Math.hypot(out.pos[i], out.pos[i + 1]));
  const fit = TREE_R / far;
  for (let i = 0; i < out.pos.length; i += 3) {
    out.pos[i] *= fit;
    out.pos[i + 1] *= fit;
    if (out.pos[i + 2] < 0.6 && out.pos[i + 2] !== 0) out.pos[i + 2] = 0.6;
  }
  for (const b of bulbs) {
    b.x *= fit;
    b.y *= fit;
  }
  return { soup: out, bulbs };
}

// ─────────────────────────────────────────────────────────────── under the tree, and on it ──

/** a felt skirt on the floor round the trunk, with folds and a stitched edge band, darker toward the
 * trunk where no light gets: it is what stands the tree on the floor in a scene with no shadow for it */
export function skirt(out: Soup, x: number, y: number, z: number, R: number, high: boolean): void {
  const n = high ? 40 : 18;
  const ring = [[0.05, 5.2, 0.3], [0.42, 2.7, 0.45], [0.86, 1, 0.86], [0.87, 1, 1], [1, 0.35, 1]] as const;
  const at = (k: number, i: number): P3 => {
    const a = (k / n) * Math.PI * 2;
    const fold = Math.sin(a * 9 + x) * 0.5 + 0.5;
    const rr = R * ring[i][0] * (i > 1 ? 0.97 + 0.045 * fold : 1);
    return [x + Math.cos(a) * rr, y + Math.sin(a) * rr, z + ring[i][1] * (0.7 + 0.6 * fold * (i > 0 ? 1 : 0.5))];
  };
  for (let i = 0; i + 1 < ring.length; i++) {
    const band = i >= 3;
    const c = band ? C.slate : C.ivory;
    for (let k = 0; k < n; k++) out.quad(at(k, i), at(k, i + 1), at(k + 1, i + 1), at(k + 1, i), mul(c, ring[i][2]), mul(c, ring[i + 1][2]));
  }
}

/**
 * A FLAT BOW, hung on the front of a garland: two full lobes pinched at the knot and two tails cut to a
 * notch. `yaw` is the way it faces.
 */
function flatBow(out: Soup, x: number, y: number, z: number, size: number, yaw: number, c: RGB): void {
  const fx = Math.cos(yaw), fy = Math.sin(yaw);
  // u across, t up, o out toward the eye
  const p = (u: number, t: number, o: number): P3 => [x - fy * u * size + fx * o * size, y + fx * u * size + fy * o * size, z + t * size];
  for (const s of [-1, 1]) {
    const lobe: [number, number][] = [[0.1, 0.1], [0.5, 0.36], [0.86, 0.36], [1, 0.12], [0.92, -0.16], [0.56, -0.24], [0.1, -0.08]];
    const mid = p(s * 0.62, 0.07, 0.42);
    for (let i = 0; i < lobe.length; i++) {
      const [u0, t0] = lobe[i], [u1, t1] = lobe[(i + 1) % lobe.length];
      const k = (u: number): number => 0.55 + 0.45 * u;
      out.tri(p(s * u0, t0, 0.12), p(s * u1, t1, 0.12), mid, mul(c, k(u0)), mul(c, k(u1)), mul(c, 1.12));
    }
    const w = 0.15;
    out.quad(p(s * 0.06 - w * 0.6, 0, 0.16), p(s * 0.06 + w * 0.6, 0, 0.16), p(s * 0.36 + w, -0.86, 0.2), p(s * 0.36, -0.74, 0.2), mul(c, 0.6), mul(c, 0.6), mul(c, 0.96), mul(c, 0.96));
    out.quad(p(s * 0.06 - w * 0.6, 0, 0.16), p(s * 0.36, -0.74, 0.2), p(s * 0.36 - w, -0.86, 0.2), p(s * 0.06 - w * 0.6, -0.02, 0.16), mul(c, 0.6), mul(c, 0.96), mul(c, 0.96), mul(c, 0.6));
  }
  const kn: [number, number][] = [[-0.14, -0.15], [0.14, -0.15], [0.14, 0.17], [-0.14, 0.17]];
  for (let i = 0; i < 4; i++) {
    const [u0, t0] = kn[i], [u1, t1] = kn[(i + 1) % 4];
    out.tri(p(u0, t0, 0.2), p(u1, t1, 0.2), p(0, 0, 0.52), mul(c, 0.8), mul(c, 0.8), mul(c, 1.05));
  }
}

/** a loop of ribbon standing off (x, y, z): out, round and back to where it is tied */
function ribbonLoop(out: Soup, x: number, y: number, z: number, a: number, len: number, w: number, lift: number, c: RGB): void {
  const dx = Math.cos(a), dy = Math.sin(a);
  const N = 7;
  let prev: [P3, P3] | null = null;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    // a teardrop in the plane of (d, z)
    const o = Math.sin(t * Math.PI) * len;
    const h = Math.sin(t * Math.PI * 2 - 0.35) * len * 0.34 + lift * Math.sin(t * Math.PI);
    const hw = (w / 2) * (0.45 + 0.55 * Math.sin(t * Math.PI));
    const p: [P3, P3] = [
      [x + dx * o - dy * hw, y + dy * o + dx * hw, z + h],
      [x + dx * o + dy * hw, y + dy * o - dx * hw, z + h],
    ];
    if (prev) out.quad(prev[0], prev[1], p[1], p[0], mul(c, 0.72 + 0.4 * t));
    prev = p;
  }
}

/** a bow: four loops, two tails and a knot */
export function bow(out: Soup, x: number, y: number, z: number, size: number, yaw: number, c: RGB = C.ivory): void {
  for (const [k, lift] of [[0, 0.3], [Math.PI, 0.3], [0.95, 0.55], [Math.PI + 0.95, 0.55]]) ribbonLoop(out, x, y, z, yaw + k, size * (lift > 0.4 ? 0.72 : 1), size * 0.42, size * lift, c);
  out.box(x, y, z, size * 0.3, size * 0.3, size * 0.32, yaw, c);
}

/**
 * A WRAPPED BOX: paper in two close tones, folded over at the lid, and a ribbon that goes right round
 * it both ways, over the lid's lip and down the sides, tied at the top.
 */
export function gift(out: Soup, x: number, y: number, z: number, w: number, d: number, h: number, yaw: number, paint: number): void {
  const papers: [RGB, RGB, RGB][] = [
    [C.kraft, C.kraftDark, C.ivory],
    [C.ivory, C.ivoryDark, C.pine],
    [C.slate, C.slateDark, C.silver],
    [C.pine, mul(C.pine, 0.82), C.kraft],
    [C.plum, mul(C.plum, 0.84), C.ivory],
  ];
  const [paper, tone, tape] = papers[paint % papers.length];
  const lid = Math.max(1.4, h * 0.2);
  out.box(x, y, z, w, d, h - lid * 0.6, yaw, tone);
  out.box(x, y, z + h - lid, w + 0.7, d + 0.7, lid, yaw, paper, mul(paper, 1.08));
  const cs = Math.cos(yaw), sn = Math.sin(yaw);
  const p = (u: number, v: number, t: number): P3 => [x + u * cs - v * sn, y + u * sn + v * cs, z + t];
  const rw = Math.min(w, d) * 0.075;
  // the two bands: up one side, over the lid, down the other
  for (const along of [0, 1]) {
    const half = (along ? d : w) / 2;
    const e = 0.14;
    const path: [number, number][] = [[-half - e, 0], [-half - e, h - lid - e], [-half - 0.35 - e, h - lid - e], [-half - 0.35 - e, h + e], [half + 0.35 + e, h + e], [half + 0.35 + e, h - lid - e], [half + e, h - lid - e], [half + e, 0]];
    for (let i = 0; i + 1 < path.length; i++) {
      const [a0, t0] = path[i], [a1, t1] = path[i + 1];
      const q = (a: number, s: number, t: number): P3 => (along ? p(-s, a, t) : p(a, s, t));
      out.quad(q(a0, -rw, t0), q(a0, rw, t0), q(a1, rw, t1), q(a1, -rw, t1), i === 3 ? tape : mul(tape, 0.86));
    }
  }
  bow(out, x, y, z + h + 0.2, Math.min(w, d) * 0.36, yaw + 0.5, tape);
}

/** the boxes on a tree's skirt: a low heap toward the field, no two the same size or paper */
export function gifts(out: Soup, x: number, y: number, z: number, R: number, count: number, seed: number): void {
  const face = Math.atan2(-y, -x);
  for (let i = 0; i < count; i++) {
    const q = seed * 40 + i * 7;
    const a = face + (i - (count - 1) / 2) * 0.62 + (rnd(q) - 0.5) * 0.18;
    const rr = R * (0.8 + (i % 2) * 0.13);
    const w = 11 + rnd(q + 1) * 8, d = 9 + rnd(q + 2) * 7, h = 6 + rnd(q + 3) * 9;
    gift(out, x + Math.cos(a) * rr, y + Math.sin(a) * rr, z, w, d, h, a + (rnd(q + 4) - 0.5) * 0.9, seed + i);
  }
}

// ─────────────────────────────────────────────────────────────────────── strings and garland ──

/** a hung line between two supports, as points: a real catenary, near enough a parabola at this sag */
function hang(a: readonly number[], b: readonly number[], sag: number, n: number): P3[] {
  const pts: P3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t - sag * 4 * t * (1 - t)]);
  }
  return pts;
}

const lengthOf = (pts: readonly P3[]): number => {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
  return l;
};

/** the point `s` in along `pts` */
function along(pts: readonly P3[], s: number): P3 {
  let left = s;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (left <= l || i === pts.length - 1) {
      const t = l ? Math.min(1, left / l) : 0;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    }
    left -= l;
  }
  return [...pts[pts.length - 1]];
}

/** what holds a line up: an arm to the wall, or a post with a weighted foot */
function holders(out: Soup, run: WinterRun, high: boolean): void {
  for (const [x, y, z] of run.at) {
    if (run.arm) {
      const [ax, ay] = run.arm;
      const l = Math.hypot(ax, ay);
      out.box(x + ax / 2, y + ay / 2, z, ax ? l : 1.4, ay ? l : 1.4, 1.4, 0, C.metal);
    } else if (run.postZ !== undefined) {
      const h = z - run.postZ;
      const foot = h > 60 ? 9 : 6;
      out.lathe(x, y, [[foot, run.postZ], [foot, run.postZ + 1.2], [foot * 0.72, run.postZ + 2.4], [1.5, run.postZ + 3], [1.1, z + 1], [1.7, z + 1.6], [1.2, z + 3], [0, z + 3.4]], high ? 8 : 5, C.metal);
    }
  }
}

/** string lights: the cable, a socket under it every `gap`, and where each bulb hangs */
export function lightString(out: Soup, run: WinterRun, level: WinterLevel, bulbs: Bulb[]): void {
  const gap = level === 'high' ? 19 : level === 'medium' ? 25 : 40;
  if (level !== 'low') holders(out, run, level === 'high');
  for (let i = 0; i + 1 < run.at.length; i++) {
    const pts = hang(run.at[i], run.at[i + 1], run.sag, level === 'high' ? 12 : 8);
    if (level !== 'low') out.tube(pts, 0.42, 3, C.wire);
    const len = lengthOf(pts);
    const n = Math.max(1, Math.round(len / gap));
    for (let k = 0; k < n; k++) {
      const p = along(pts, ((k + 0.5) / n) * len);
      if (level !== 'low') out.lathe(p[0], p[1], [[0.85, p[2] - 2.5], [0.95, p[2] - 0.5], [0.4, p[2] + 0.4]], level === 'high' ? 6 : 4, C.wire);
      bulbs.push({ x: p[0], y: p[1], z: p[2] - 2.4, s: 1 });
    }
  }
}

/** fir garland: short needles all the way round a hung rope, small lights in it, a bow at each support */
export function garland(out: Soup, run: WinterRun, level: WinterLevel, bulbs: Bulb[], seed: number): void {
  const high = level === 'high';
  holders(out, run, high);
  const step = high ? 2 : 4.4;
  const leaves = high ? 6 : 4;
  let q = seed * 3001;
  for (let i = 0; i + 1 < run.at.length; i++) {
    const pts = hang(run.at[i], run.at[i + 1], run.sag, 10);
    const len = lengthOf(pts);
    const n = Math.round(len / step);
    for (let k = 0; k <= n; k++) {
      const p = along(pts, (k / n) * len), p2 = along(pts, Math.min(len, (k / n) * len + 1));
      const t = new THREE.Vector3(p2[0] - p[0], p2[1] - p[1], p2[2] - p[2]);
      if (t.lengthSq() < 1e-9) t.set(run.at[i + 1][0] - run.at[i][0], run.at[i + 1][1] - run.at[i][1], 0);
      t.normalize();
      const a = new THREE.Vector3(-t.y, t.x, 0).normalize();
      const b = new THREE.Vector3().crossVectors(t, a);
      for (let m = 0; m < leaves; m++) {
        const ang = ((m + rnd(q++) * 0.8) / leaves) * Math.PI * 2;
        const l = 3.1 + rnd(q++) * 1.9;
        const lean = (rnd(q++) - 0.3) * 1.5;
        const ox = a.x * Math.cos(ang) + b.x * Math.sin(ang), oy = a.y * Math.cos(ang) + b.y * Math.sin(ang), oz = a.z * Math.cos(ang) + b.z * Math.sin(ang);
        const w = high ? 0.72 : 1.7;
        const tip: P3 = [p[0] + ox * l + t.x * lean * l * 0.6, p[1] + oy * l + t.y * lean * l * 0.6, p[2] + oz * l + t.z * lean * l * 0.6];
        const shade = 0.8 + rnd(q++) * 0.45;
        // snow sits on what faces up
        const cap = oz > 0.55 && rnd(q++) < 0.5 ? C.snow : mul(C.needleTip, shade);
        out.tri([p[0] + t.x * w, p[1] + t.y * w, p[2] + t.z * w], [p[0] - t.x * w, p[1] - t.y * w, p[2] - t.z * w], tip, mul(C.needle, shade * 0.8), mul(C.needle, shade * 0.8), cap, [ox * 0.8, oy * 0.8, Math.max(0.1, oz * 0.6 + 0.4)]);
      }
    }
    const lit = Math.round(len / (high ? 11 : 17));
    for (let k = 0; k < lit; k++) {
      const p = along(pts, ((k + 0.5) / lit) * len);
      const ang = rnd(q++) * Math.PI * 2;
      const ux = run.at[i + 1][0] - run.at[i][0], uy = run.at[i + 1][1] - run.at[i][1], ul = Math.hypot(ux, uy) || 1;
      bulbs.push({ x: p[0] - (uy / ul) * Math.cos(ang) * 3, y: p[1] + (ux / ul) * Math.cos(ang) * 3, z: p[2] + Math.sin(ang) * 3 + 1, s: 0.5 });
    }
  }
  if (high) {
    // each faces the field
    const [a, b] = run.at;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
    if (nx * a[0] + ny * a[1] > 0) [nx, ny] = [-nx, -ny];
    for (const [x, y, z] of run.at) flatBow(out, x + nx * 3.2, y + ny * 3.2, z, 7, Math.atan2(ny, nx), C.satin);
  }
}

/** a bulb, hanging from z 0: a pear-shaped festoon lamp, or a plain facet at the cheap levels */
export function bulbSoup(high: boolean): Soup {
  const s = new Soup();
  const white: RGB = [1, 1, 1];
  if (high) s.lathe(0, 0, [[0, -4.1], [0.95, -3.7], [1.45, -2.7], [1.2, -1.4], [0.7, 0]], 7, white);
  else s.lathe(0, 0, [[0, -4], [1.45, -2.4], [0.7, 0]], 4, white);
  return s;
}

/** the bulbs as part of the soup, for the one-draw level */
export function bakeBulbs(out: Soup, bulbs: readonly Bulb[]): void {
  for (const b of bulbs) {
    const r = 1.9 * (b.s < 1 ? 0.8 : 1);
    out.lathe(b.x, b.y, [[0, b.z - r * 2.4], [r, b.z - r * 1.3], [0, b.z]], 4, LIT);
  }
}

// ─────────────────────────────────────────────────────────────────────────────── outdoors ──

/**
 * SNOW ON THE GROUND, round a pad cleared for the field and its drive teams. The pad's own ground is
 * not touched, so the field, the alliance areas and everything a player reads there look as they did.
 * The edge is a shovelled bank a few inches high, uneven, and the snow past it lies in low drifts.
 */
export function snowfield(out: Soup, s: WinterSnow, z: number, high: boolean): void {
  const n = high ? 168 : 80;
  const color = linear(s.color);
  const rings = [0, 0.012, 0.03, 0.06, 0.11, 0.2, 0.34, 0.55, 1];
  const wave = (a: number, k: number): number => Math.sin(a * 3 + k) * 0.5 + Math.sin(a * 7 + k * 2.3) * 0.3 + Math.sin(a * 13 + k * 4.1) * 0.2;
  const at = (k: number, i: number): { p: P3; c: RGB } => {
    const a = (k / n) * Math.PI * 2;
    const f = rings[i];
    const jag = (rnd(((k % n) + 1) * 131 + i * 17) - 0.5) * 2;
    // a rounded rectangle, shovelled square to the field, its edge a little uneven
    const sq = 1 / Math.pow(Math.pow(Math.abs(Math.cos(a)) / s.padX, 9) + Math.pow(Math.abs(Math.sin(a)) / s.padY, 9), 1 / 9);
    const inner = sq + wave(a, 1) * 3 + jag * 3.4;
    const r = inner + (s.outerR - inner) * f;
    const bank = i === 0 ? -0.15 : i === 1 ? 3.6 + wave(a, 5) * 1.6 + jag : i < 4 ? 4.8 + wave(a, i) * 1.8 + jag * 0.8 : i === rings.length - 1 ? 2 : 4 + wave(a, i * 1.7) * 2.6;
    const shade = i === 0 ? 0.72 : i === 1 ? 0.92 : 1 + wave(a, i * 2.1) * 0.05;
    return { p: [Math.cos(a) * r, Math.sin(a) * r, z + bank], c: mul(color, shade) };
  };
  for (let i = 0; i + 1 < rings.length; i++) {
    for (let k = 0; k < n; k++) {
      const a = at(k, i), b = at(k, i + 1), c = at(k + 1, i + 1), d = at(k + 1, i);
      // lit as one soft surface: only the shovelled bank turns toward the pad
      const m = ((k + 0.5) / n) * Math.PI * 2;
      const lean = i === 0 ? 0.55 : i === 1 ? 0.22 : 0;
      const l = Math.hypot(lean, 1);
      out.quad(a.p, b.p, c.p, d.p, a.c, b.c, c.c, d.c, [(-Math.cos(m) * lean) / l, (-Math.sin(m) * lean) / l, 1 / l]);
    }
  }
}

const FLAKE_VERT = /* glsl */ `
uniform float uTime;
uniform float uPx;
attribute float seed;
varying float vFade;
const float H = 460.0;
void main() {
  vec3 p = position;
  float fall = 20.0 + 16.0 * seed;
  p.z = mod(p.z - uTime * fall, H);
  p.x += sin(uTime * (0.35 + seed * 0.4) + seed * 40.0) * 13.0;
  p.y += cos(uTime * (0.3 + seed * 0.35) + seed * 25.0) * 13.0;
  vec4 v = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * v;
  gl_PointSize = clamp(uPx * (2.0 + 2.2 * seed) / max(1.0, -v.z), 1.0, 9.0);
  vFade = smoothstep(0.0, 26.0, p.z) * (1.0 - smoothstep(H - 80.0, H, p.z));
}`;
const FLAKE_FRAG = /* glsl */ `
uniform vec3 uColor;
varying float vFade;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = (1.0 - smoothstep(0.35, 1.0, d)) * 0.62 * vFade;
  if (a < 0.02) discard;
  gl_FragColor = vec4(uColor, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/**
 * FALLING SNOW: one draw of points in a ring past every camera's reach, moved in the vertex shader by
 * one time uniform. None of it is ever between an eye and the field, so it falls behind the play.
 */
export function snowfall(count: number, innerR: number, outerR: number, color: number): THREE.Points {
  const pos = new Float32Array(count * 3);
  const seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const a = rnd(50000 + i * 4) * Math.PI * 2;
    const r = Math.sqrt(innerR * innerR + rnd(50001 + i * 4) * (outerR * outerR - innerR * innerR));
    pos.set([Math.cos(a) * r, Math.sin(a) * r, rnd(50002 + i * 4) * 460], i * 3);
    seed[i] = rnd(50003 + i * 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPx: { value: 900 }, uColor: { value: new THREE.Color().setHex(color) } },
    vertexShader: FLAKE_VERT,
    fragmentShader: FLAKE_FRAG,
    transparent: true,
    depthWrite: false,
  });
  const p = new THREE.Points(g, m);
  p.name = 'bb-winter:snowfall';
  return p;
}
