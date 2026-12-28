/**
 * WHICH BODIES A BOX DRAWN OVER THE PREVIEW TAKES (box select, `engine/preview.ts`). Screen space is the
 * view's normalised device coordinates; `m` is the camera's projection × view matrix, column-major (three's
 * `Matrix4.elements`). DOM-free and three-free, so `npm test` checks it.
 *
 * `window` (a drag to the right): every triangle of the CAD solid is inside the box. `crossing` (a drag to the
 * left): any triangle of it touches the box, its whole face and not only its corners, so a small box in the
 * middle of a big plate takes the plate. Parts behind others count: a box is how a buried part is reached.
 */
import { triangleBody, type MeshPart } from './geometry';

export interface BoxRect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}
export type BoxMode = 'window' | 'crossing';

/** a box from its two corners, and its mode from the way it was dragged */
export function boxOf(from: { x: number; y: number }, to: { x: number; y: number }): { rect: BoxRect; mode: BoxMode } {
  return {
    rect: { minX: Math.min(from.x, to.x), minY: Math.min(from.y, to.y), maxX: Math.max(from.x, to.x), maxY: Math.max(from.y, to.y) },
    mode: to.x < from.x ? 'crossing' : 'window',
  };
}

/** does the convex polygon (`n` points, x and y in turn in `p`) touch the box: no axis parts them */
function touches(p: Float64Array, n: number, r: BoxRect): boolean {
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = p[2 * i];
    const y = p[2 * i + 1];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  if (x1 < r.minX || x0 > r.maxX || y1 < r.minY || y0 > r.maxY) return false;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    // the edge's normal
    const nx = p[2 * i + 1] - p[2 * j + 1];
    const ny = p[2 * j] - p[2 * i];
    if (nx === 0 && ny === 0) continue;
    let lo = Infinity;
    let hi = -Infinity;
    for (let k = 0; k < n; k++) {
      const d = nx * p[2 * k] + ny * p[2 * k + 1];
      if (d < lo) lo = d;
      if (d > hi) hi = d;
    }
    const a = nx * (nx > 0 ? r.minX : r.maxX) + ny * (ny > 0 ? r.minY : r.maxY);
    const b = nx * (nx > 0 ? r.maxX : r.minX) + ny * (ny > 0 ? r.maxY : r.minY);
    if (hi < a || lo > b) return false;
  }
  return true;
}

/**
 * The bodies the box takes, ascending: whole CAD solids (`peers`, `SolidIndex.peers`; none: a body is its own),
 * none of `hidden`. What is behind the camera is in no box.
 */
export function bodiesInBox(
  parts: readonly MeshPart[],
  m: ArrayLike<number>,
  rect: BoxRect,
  mode: BoxMode,
  opts: { hidden?: readonly number[] | null; peers?: ((body: number) => readonly number[]) | null } = {},
): number[] {
  const hidden = new Set(opts.hidden ?? []);
  /** the bodies seen, and those with a triangle in the box (crossing) or out of it (window) */
  const seen = new Set<number>();
  const hit = new Set<number>();
  const clip = new Float64Array(4 * 3);
  const poly = new Float64Array(2 * 4);
  for (const p of parts) {
    if (!p.body) continue;
    const nt = Math.floor((p.indices ? p.indices.length : p.positions.length / 3) / 3);
    for (let t = 0; t < nt; t++) {
      const b = triangleBody(p, t);
      if (hit.has(b) || hidden.has(b)) continue;
      seen.add(b);
      let behind = 0;
      for (let c = 0; c < 3; c++) {
        const v = 3 * (p.indices ? p.indices[3 * t + c] : 3 * t + c);
        const x = p.positions[v];
        const y = p.positions[v + 1];
        const z = p.positions[v + 2];
        for (let k = 0; k < 4; k++) clip[4 * c + k] = m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k];
        // in front of the near plane: z + w > 0
        if (clip[4 * c + 2] + clip[4 * c + 3] <= 0) behind++;
      }
      if (behind === 3) {
        if (mode === 'window') hit.add(b);
        continue;
      }
      let n = 0;
      if (!behind) {
        for (let c = 0; c < 3; c++) {
          poly[2 * c] = clip[4 * c] / clip[4 * c + 3];
          poly[2 * c + 1] = clip[4 * c + 1] / clip[4 * c + 3];
        }
        n = 3;
      } else if (mode === 'crossing') {
        // cut at the near plane: the part of the triangle in view
        for (let c = 0; c < 3; c++) {
          const a = 4 * c;
          const e = 4 * ((c + 1) % 3);
          const da = clip[a + 2] + clip[a + 3];
          const de = clip[e + 2] + clip[e + 3];
          if (da > 0) {
            poly[2 * n] = clip[a] / clip[a + 3];
            poly[2 * n++ + 1] = clip[a + 1] / clip[a + 3];
          }
          if (da > 0 !== de > 0) {
            const s = da / (da - de);
            const w = clip[a + 3] + s * (clip[e + 3] - clip[a + 3]);
            poly[2 * n] = (clip[a] + s * (clip[e] - clip[a])) / w;
            poly[2 * n++ + 1] = (clip[a + 1] + s * (clip[e + 1] - clip[a + 1])) / w;
          }
        }
      }
      if (mode === 'crossing') {
        if (touches(poly, n, rect)) hit.add(b);
      } else {
        let inside = !behind;
        for (let i = 0; i < n && inside; i++) inside = poly[2 * i] >= rect.minX && poly[2 * i] <= rect.maxX && poly[2 * i + 1] >= rect.minY && poly[2 * i + 1] <= rect.maxY;
        if (!inside) hit.add(b);
      }
    }
  }
  const out = new Set<number>();
  for (const b of seen) {
    if (out.has(b)) continue;
    const solid = (opts.peers ? opts.peers(b) : [b]).filter((x) => seen.has(x));
    if (mode === 'crossing' ? solid.some((x) => hit.has(x)) : !solid.some((x) => hit.has(x))) for (const x of solid) out.add(x);
  }
  return [...out].sort((a, b) => a - b);
}

/**
 * What a box does to the parts of moving row `i`: the ones to put in, or with `leaving` to take out. A box takes a
 * part from no other row: a click does, one part at a time, where the player sees which. Null: nothing changes.
 */
export function boxForRow(rows: readonly { bodies: readonly number[] }[], i: number, boxed: readonly number[], leaving: boolean): number[] | null {
  const own = new Set(rows[i]?.bodies ?? []);
  const other = new Set(rows.flatMap((g, j) => (j === i ? [] : g.bodies)));
  const take = boxed.filter((b) => (leaving ? own.has(b) : !own.has(b) && !other.has(b)));
  return take.length ? take : null;
}
