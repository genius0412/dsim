/**
 * THE PLAYER'S PART COLOURS (`ImportSetup.colors`): drawn and baked, never measured. One entry per colour, its
 * bodies ascending, a body in one entry only. DOM-free and three-free, so `npm test` checks it.
 */
import type { MeshPart } from './geometry';
import type { PartColor } from './types';

/** the most colours a player can add to a robot: each is a material of its own in the stored mesh, on every moving
 *  part that has it, over the 48 a file's are merged to (`mergeByColour`) */
export const PART_COLORS_MAX = 24;

/** a `#rrggbb` sRGB colour in lower case, from that, `#rgb`, or either without the `#`; null for anything else */
export function parseHex(s: string): string | null {
  let h = s.trim().replace(/^#/, '').toLowerCase();
  if (/^[0-9a-f]{3}$/.test(h)) h = h.replace(/./g, (c) => c + c);
  return /^[0-9a-f]{6}$/.test(h) ? `#${h}` : null;
}

const toLinear = (v: number): number => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const toSrgb = (v: number): number => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);

/** `#rrggbb` → linear RGB 0..1, the space `MeshPart.color` is in */
export function hexToLinear(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [toLinear(((n >> 16) & 255) / 255), toLinear(((n >> 8) & 255) / 255), toLinear((n & 255) / 255)];
}

/** linear RGB 0..1 → `#rrggbb` */
export const linearToHex = (c: readonly number[]): string =>
  `#${c
    .slice(0, 3)
    .map((v) => Math.round(toSrgb(Math.min(1, Math.max(0, v))) * 255).toString(16).padStart(2, '0'))
    .join('')}`;

/** the colour `body` is drawn in, `#rrggbb`: the player's, else its part's; null: no such body */
export function bodyColor(parts: readonly MeshPart[], body: number, colors: readonly PartColor[] | undefined): string | null {
  const own = colors?.find((c) => c.bodies.includes(body));
  if (own) return own.color;
  const p = parts.find((q) => q.body?.includes(body));
  return p ? linearToHex(p.color) : null;
}

/** the entries that say anything: a body here, or one parked at another Detail */
const kept = (list: PartColor[]): PartColor[] | undefined => {
  const out = list.filter((c) => c.bodies.length || c.was?.parked?.length);
  return out.length ? out : undefined;
};

/** `bodies` given the colour `hex`, or with null their file's back. The same list when nothing changes, and when
 *  `hex` would be one colour too many (`colorsFull`) */
export function setColor(colors: readonly PartColor[] | undefined, bodies: readonly number[], hex: string | null): PartColor[] | undefined {
  const list = colors as PartColor[] | undefined;
  if (hex && colorsFull(colors, bodies, hex)) return list;
  const take = new Set(bodies);
  let same = true;
  const out: PartColor[] = (colors ?? []).map((c) => {
    const next = c.color === hex ? [...new Set([...c.bodies, ...bodies])].sort((a, b) => a - b) : c.bodies.filter((b) => !take.has(b));
    if (next.length === c.bodies.length) return c;
    same = false;
    return { ...c, bodies: next };
  });
  if (hex && take.size && !out.some((c) => c.color === hex)) {
    same = false;
    out.push({ color: hex, bodies: [...take].sort((a, b) => a - b) });
  }
  return same ? list : kept(out);
}

/** whether `hex` on `bodies` would be one colour more than `PART_COLORS_MAX` */
export function colorsFull(colors: readonly PartColor[] | undefined, bodies: readonly number[], hex: string): boolean {
  if (!colors || colors.length < PART_COLORS_MAX || colors.some((c) => c.color === hex)) return false;
  const take = new Set(bodies);
  // a colour every body of which takes the new one makes room for it
  return colors.filter((c) => c.was?.parked?.length || c.bodies.some((b) => !take.has(b))).length >= PART_COLORS_MAX;
}

/**
 * THE PARTS IN THE PLAYER'S COLOURS. Parts are merged BY COLOUR (one holds many bodies), so a recoloured body
 * leaves its part for the one part of its new colour: a colour on fifty parts is one material and one draw, not
 * fifty. Every triangle, normal and body id is kept. `parts` itself when nothing here is recoloured, and each part
 * with no recoloured body is itself.
 */
export function withColors(parts: readonly MeshPart[], colors: readonly PartColor[] | undefined): MeshPart[] {
  const at = new Map<number, number>();
  colors?.forEach((c, i) => c.bodies.forEach((b) => at.set(b, i)));
  if (!at.size) return parts as MeshPart[];
  const hit = parts.map((p) => !!p.body?.some((b) => at.has(b)));
  if (!hit.includes(true)) return parts as MeshPart[];
  /** out: slot 0 the part's own colour, i + 1 colour i */
  const slot = (b: number): number => (at.get(b) ?? -1) + 1;
  const n = colors!.length + 1;
  const nv = new Uint32Array(n);
  const nt = new Uint32Array(n);
  const count = (p: MeshPart): void => {
    for (const b of p.body!) nv[slot(b)]++;
    const c = p.indices;
    for (let t = 0, m = Math.floor((c ? c.length : p.body!.length) / 3); t < m; t++) nt[slot(p.body![c ? c[3 * t] : 3 * t])]++;
  };
  const normals = parts.every((p, i) => !hit[i] || p.normals);
  const make = (k: number, p: MeshPart | null): MeshPart => ({
    positions: new Float32Array(nv[k] * 3),
    indices: new Uint32Array(nt[k] * 3),
    normals: (p ? p.normals : normals) ? new Float32Array(nv[k] * 3) : null,
    color: p ? p.color : hexToLinear(colors![k - 1].color),
    name: p ? p.name : `color_${colors![k - 1].color.slice(1)}`,
    body: new Uint32Array(nv[k]),
  });
  // the player's colours over every part at once, then each part's own remainder
  parts.forEach((p, i) => hit[i] && count(p));
  const painted = colors!.map((_, i) => (nt[i + 1] ? make(i + 1, null) : null));
  const vAt = new Uint32Array(n);
  const tAt = new Uint32Array(n);
  const out = parts.flatMap((p, i) => {
    if (!hit[i]) return [p];
    const body = p.body!;
    nv[0] = nt[0] = vAt[0] = tAt[0] = 0;
    for (const b of body) if (!at.has(b)) nv[0]++;
    const c = p.indices;
    const m = Math.floor((c ? c.length : body.length) / 3);
    for (let t = 0; t < m; t++) if (!at.has(body[c ? c[3 * t] : 3 * t])) nt[0]++;
    const rest = make(0, p);
    const map = new Uint32Array(body.length);
    for (let v = 0; v < body.length; v++) {
      const k = slot(body[v]);
      const o = k ? painted[k - 1] : rest;
      if (!o) continue;
      const q = (map[v] = vAt[k]++);
      for (let x = 0; x < 3; x++) {
        o.positions[3 * q + x] = p.positions[3 * v + x];
        if (o.normals) o.normals[3 * q + x] = p.normals![3 * v + x];
      }
      o.body![q] = body[v];
    }
    for (let t = 0; t < m; t++) {
      const v = c ? c[3 * t] : 3 * t;
      const k = slot(body[v]);
      const o = (k ? painted[k - 1] : rest)!;
      const q = 3 * tAt[k]++;
      // a triangle is one body's (`MeshPart.body`), so its three corners went to one part
      o.indices![q] = map[v];
      o.indices![q + 1] = map[c ? c[3 * t + 1] : 3 * t + 1];
      o.indices![q + 2] = map[c ? c[3 * t + 2] : 3 * t + 2];
    }
    return nt[0] ? [rest] : [];
  });
  return [...out, ...painted.filter((p): p is MeshPart => !!p)];
}
