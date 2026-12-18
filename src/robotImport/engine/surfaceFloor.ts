/**
 * ONE SURFACE FLOOR ON EVERY BODY (`dropSlivers`): a CAD solid with less surface than `MIN_SURFACE_MM2` is
 * no part, left out of the mesh and so out of the count, however it was read (whole or in pieces), so a
 * sliver occt happened to mesh and one it left empty count alike.
 *
 * ⚠️ A one-face body occt leaves empty is NOT read again (2026-12-19, review). Reading a piece's one-face
 * roots again through the kernel doubled an imported robot's read time, what it recovered were mostly
 * specks, and which specks hung on how the file was cut into pieces. Such a body is no part.
 */
import type { StepPart } from './stepConvert';

/**
 * a CAD solid with less surface than this, in mm², is not a part. Near zero on purpose: the slivers a
 * file leaves are faces bounded by coincident edges, with no area to speak of, while the smallest solid
 * any measured robot meshes is over fifty times this (a speck of a motor modelled as thousands of tiny
 * surface bodies). A 1 mm² floor dropped real paint and LED bodies
 */
export const MIN_SURFACE_MM2 = 1e-6;

/** each body's box (lo, hi) and surface, over the triangles that carry it */
export function bodyFacts(parts: readonly StepPart[]): Map<number, { box: number[]; area: number }> {
  const out = new Map<number, { box: number[]; area: number }>();
  for (const p of parts) {
    if (!p.body) continue;
    const P = p.positions;
    const I = p.indices;
    for (let t = 0; t + 2 < I.length; t += 3) {
      const b = p.body[I[t]];
      let f = out.get(b);
      if (!f) out.set(b, (f = { box: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], area: 0 }));
      for (let k = 0; k < 3; k++) {
        const v = 3 * I[t + k];
        for (let c = 0; c < 3; c++) {
          if (P[v + c] < f.box[c]) f.box[c] = P[v + c];
          if (P[v + c] > f.box[c + 3]) f.box[c + 3] = P[v + c];
        }
      }
      const a = 3 * I[t];
      const b1 = 3 * I[t + 1];
      const c1 = 3 * I[t + 2];
      const ux = P[b1] - P[a];
      const uy = P[b1 + 1] - P[a + 1];
      const uz = P[b1 + 2] - P[a + 2];
      const vx = P[c1] - P[a];
      const vy = P[c1 + 1] - P[a + 1];
      const vz = P[c1 + 2] - P[a + 2];
      f.area += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    }
  }
  return out;
}

/**
 * EVERY BODY OF A SOLID UNDER `MIN_SURFACE_MM2` LEFT OUT, in place: `solids` gives a body its CAD solid (the
 * reader's table; a body past it, or with none, is a solid of its own). Only a part holding such a body is
 * rebuilt, so a read with none is untouched byte for byte. Returns the solids left out.
 */
export function dropSlivers(parts: StepPart[], solids?: ArrayLike<number> | null): number {
  const facts = bodyFacts(parts);
  const solidOf = (b: number): number => (solids && b < solids.length ? solids[b] : -1 - b);
  const area = new Map<number, number>();
  for (const [b, f] of facts) area.set(solidOf(b), (area.get(solidOf(b)) ?? 0) + f.area);
  const gone = new Set<number>();
  for (const b of facts.keys()) if (area.get(solidOf(b))! < MIN_SURFACE_MM2) gone.add(b);
  if (!gone.size) return 0;
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    if (!p.body) continue;
    let hit = false;
    for (let t = 0; t < p.indices.length && !hit; t += 3) hit = gone.has(p.body[p.indices[t]]);
    if (!hit) continue;
    const keep = new Map<number, number>();
    for (let t = 0; t < p.indices.length; t += 3) {
      const b = p.body[p.indices[t]];
      if (!gone.has(b)) keep.set(b, b);
    }
    parts.splice(i, 1, ...pickBodies([p], keep));
  }
  return new Set([...gone].map(solidOf)).size;
}

/** the triangles of some bodies, as new parts: body `from` becomes `to` (`map`) */
export function pickBodies(parts: readonly StepPart[], map: ReadonlyMap<number, number>): StepPart[] {
  const out: StepPart[] = [];
  for (const p of parts) {
    if (!p.body) continue;
    const pos: number[] = [];
    const idx: number[] = [];
    const body: number[] = [];
    const vm = new Map<number, number>();
    for (let t = 0; t + 2 < p.indices.length; t += 3) {
      const to = map.get(p.body[p.indices[t]]);
      if (to === undefined) continue;
      for (let k = 0; k < 3; k++) {
        const v = p.indices[t + k];
        let nv = vm.get(v);
        if (nv === undefined) {
          nv = pos.length / 3;
          vm.set(v, nv);
          pos.push(p.positions[3 * v], p.positions[3 * v + 1], p.positions[3 * v + 2]);
          body.push(to);
        }
        idx.push(nv);
      }
    }
    if (idx.length) out.push({ positions: new Float32Array(pos), indices: new Uint32Array(idx), color: p.color, name: p.name, body: new Uint32Array(body) });
  }
  return out;
}
