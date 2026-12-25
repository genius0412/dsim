/**
 * SHAPES ONLY A HIGH ROBOT DRAWS, in the bay's chunk: the box and the ring with broken edges, turned parts, and the wheel
 * plate with its bolt holes. `renderRobots.ts` calls them through `BbBayHooks`, and Low has its own plain ones there.
 */
import * as THREE from 'three';
import { BB_DRIVE_MOTOR, MM } from './renderRobots';

/**
 * A BOX WITH EVERY EDGE BROKEN BY A 45° FLAT, exactly `sx × sy × sz` (2026-10-10, owner: "Make the
 * robots more high quality").
 *
 * A machined or laser-cut part has no knife edge: the edge break is a narrow flat at 45°, and it is
 * what catches the light along every edge of a real robot. At the chase camera's ~13 px/in a
 * 0.04-in flat is under a pixel wide and still reads, as a bright line, which is the point. 26 flat
 * faces, 44 triangles, flat normals — deliberately not a rounded box (`RoundedBoxGeometry` is 108+
 * triangles and its smooth normals look soft on a 0.2-in plate). A chamfer only REMOVES material,
 * so the bounding box is the plain box's and no collider is claimed.
 *
 * `c` is positive (`chamferBox` answers 0 with the plain box). Non-indexed, with `position`, `normal`
 * and `uv`, like every other part `framePart` merges.
 */
export function brokenBox(sx: number, sy: number, sz: number, c: number): THREE.BufferGeometry {
  const h = [sx / 2, sy / 2, sz / 2];
  // never more than most of a half-extent: a thin part keeps a flat face on each side
  const k = Math.min(c, ...h.map((v) => v * 0.45));
  // the corner `s` (±1 per axis) pulled in by `k` along the two axes other than `a`: the vertex of
  // the corner that lies on the face whose normal is axis `a`
  const P = (s: readonly number[], a: number): number[] => h.map((v, i) => s[i] * (i === a ? v : v - k));
  const pos: number[] = [];
  const nrm: number[] = [];
  const uv: number[] = [];
  const tri = (A: number[], B: number[], C: number[]): void => {
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
    const w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    // the solid is convex and centred on the origin, so a face's outward normal points away from it
    const cen = [A[0] + B[0] + C[0], A[1] + B[1] + C[1], A[2] + B[2] + C[2]];
    if (n[0] * cen[0] + n[1] * cen[1] + n[2] * cen[2] < 0) {
      [B, C] = [C, B];
      n = n.map((q) => -q);
    }
    const len = Math.hypot(n[0], n[1], n[2]) || 1;
    n = n.map((q) => q / len);
    // box-style UVs in inches: the two axes the face is most nearly flat in
    const ax = Math.abs(n[0]) >= Math.abs(n[1]) && Math.abs(n[0]) >= Math.abs(n[2]) ? 0 : Math.abs(n[1]) >= Math.abs(n[2]) ? 1 : 2;
    const [ua, va] = ax === 0 ? [1, 2] : ax === 1 ? [0, 2] : [0, 1];
    for (const p of [A, B, C]) {
      pos.push(p[0], p[1], p[2]);
      nrm.push(n[0], n[1], n[2]);
      uv.push(p[ua], p[va]);
    }
  };
  const quad = (A: number[], B: number[], C: number[], D: number[]): void => {
    tri(A, B, C);
    tri(A, C, D);
  };
  const corner = (a: number, sa: number, b: number, sb: number, t: number, st: number): number[] => {
    const s = [0, 0, 0];
    s[a] = sa;
    s[b] = sb;
    s[t] = st;
    return s;
  };
  for (let a = 0; a < 3; a++) {
    const b = (a + 1) % 3;
    const t = (a + 2) % 3;
    for (const sa of [1, -1]) {
      // the face whose normal is axis `a`: its four corners in order round it
      quad(
        P(corner(a, sa, b, 1, t, 1), a),
        P(corner(a, sa, b, -1, t, 1), a),
        P(corner(a, sa, b, -1, t, -1), a),
        P(corner(a, sa, b, 1, t, -1), a),
      );
      for (const sb of [1, -1]) {
        // the edge flat between face `a` and face `b`, running along axis `t`
        const hi = corner(a, sa, b, sb, t, 1);
        const lo = corner(a, sa, b, sb, t, -1);
        quad(P(hi, a), P(hi, b), P(lo, b), P(lo, a));
      }
    }
  }
  // the eight corner triangles
  for (const s0 of [1, -1]) for (const s1 of [1, -1]) for (const s2 of [1, -1]) tri(P([s0, s1, s2], 0), P([s0, s1, s2], 1), P([s0, s1, s2], 2));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/**
 * A BORED RING, `rIn … rOut` across and `[0, h]` tall about the z axis, its two TOP edges broken by
 * a 45° flat of `c` — a lathe of a six-segment profile, `seg` steps round. The bottom edges are
 * square: the ring stands on the deck and nothing sees under it.
 *
 * Built by hand rather than as a bevelled `ExtrudeGeometry` because of the normals. An extrusion's
 * side wall is flat-shaded per facet, which at the 24 steps the turret ring had read as a row of
 * light and dark stripes round its rim in every close-up; here each profile segment keeps its own
 * normal (crisp edges across the profile) while the normal turns smoothly round the axis. UVs in
 * inches: plan position on the flat faces, arc length × height on the walls. Non-indexed.
 */
export function brokenRing(rIn: number, rOut: number, h: number, c: number, seg: number): THREE.BufferGeometry {
  const k = Math.min(c, (rOut - rIn) * 0.45, h * 0.45);
  // the profile (r, z), wound so `(dz, −dr)` is the outward normal of each segment
  const P: [number, number][] = [
    [rIn, 0],
    [rOut, 0],
    [rOut, h - k],
    [rOut - k, h],
    [rIn + k, h],
    [rIn, h - k],
  ];
  const pos: number[] = [];
  const nrm: number[] = [];
  const uv: number[] = [];
  const vtx = (r: number, z: number, a: number): number[] => [r * Math.cos(a), r * Math.sin(a), z];
  for (let i = 0; i < P.length; i++) {
    const [r0, z0] = P[i];
    const [r1, z1] = P[(i + 1) % P.length];
    const len = Math.hypot(r1 - r0, z1 - z0);
    const nr = (z1 - z0) / len;
    const nz = -(r1 - r0) / len;
    // a flat face takes plan UVs, anything else arc length × height
    const flat = Math.abs(nz) > 0.999;
    for (let j = 0; j < seg; j++) {
      const a0 = (j / seg) * Math.PI * 2;
      const a1 = ((j + 1) / seg) * Math.PI * 2;
      const quad: [number, number, number][] = [
        [r0, z0, a0],
        [r1, z1, a0],
        [r1, z1, a1],
        [r0, z0, a1],
      ];
      // two triangles, wound so the face normal agrees with the profile's outward normal
      const am = (a0 + a1) / 2;
      const want = [nr * Math.cos(am), nr * Math.sin(am), nz];
      for (const t of [
        [0, 1, 2],
        [0, 2, 3],
      ]) {
        let tri = t.map((q) => quad[q]);
        const [A, B, C] = tri.map((q) => vtx(q[0], q[1], q[2]));
        const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
        const w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
        const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        if (n[0] * want[0] + n[1] * want[1] + n[2] * want[2] < 0) tri = [tri[0], tri[2], tri[1]];
        for (const [r, z, a] of tri) {
          pos.push(...vtx(r, z, a));
          nrm.push(nr * Math.cos(a), nr * Math.sin(a), nz);
          uv.push(flat ? r * Math.cos(a) : a * r, flat ? r * Math.sin(a) : z);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/** a wheel's side plate (axle along y): a disc with its bore and a ring of bolt holes */
export function wheelPlate(r: number, t: number, holes: number): THREE.BufferGeometry {
  // each circle at the steps its size needs: the disc 22, the bore 8, a Ø0.2-in bolt hole 5
  const ring = (x: number, y: number, q: number, n: number): THREE.Vector2[] =>
    Array.from({ length: n }, (_, i) => new THREE.Vector2(x + q * Math.cos((i / n) * 2 * Math.PI), y + q * Math.sin((i / n) * 2 * Math.PI)));
  const shape = new THREE.Shape(ring(0, 0, r, 22));
  const boltR = (32 * MM) / 2;
  const holeR = Math.min(0.11, (boltR * Math.PI) / holes / 2.2);
  shape.holes.push(new THREE.Path(ring(0, 0, (14 * MM) / 2, 8).reverse()));
  for (let i = 0; i < holes; i++) {
    const a = (i * Math.PI * 2) / holes;
    shape.holes.push(new THREE.Path(ring(Math.cos(a) * boltR, Math.sin(a) * boltR, holeR, 5).reverse()));
  }
  const ex = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false, steps: 1 });
  // the same one-line reorientation `platePlane` makes: shape-y → world z, depth → world −y
  ex.rotateX(Math.PI / 2);
  ex.translate(0, t / 2, 0);
  return ex;
}

/**
 * A SOLID OF REVOLUTION ABOUT +x from a profile of `[t, r]` points (t along the axis, r out from
 * it), with a crisp edge between profile segments and normals smooth round the axis — the build
 * `chamferRing` uses, for an open profile. A segment that runs onto the axis closes the part with a
 * fan (its degenerate half-quads are dropped). Wind the profile from the −t end so the solid is on
 * the axis side: then `(−dr, dt)` is each segment's outward normal.
 */
export function turnedPart(profile: readonly (readonly [number, number])[], seg: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const nrm: number[] = [];
  const uv: number[] = [];
  const vtx = (t: number, r: number, a: number): [number, number, number] => [t, r * Math.cos(a), r * Math.sin(a)];
  for (let i = 0; i + 1 < profile.length; i++) {
    const [t0, r0] = profile[i];
    const [t1, r1] = profile[i + 1];
    const len = Math.hypot(t1 - t0, r1 - r0);
    if (len < 1e-9) continue;
    const nt = -(r1 - r0) / len;
    const nr = (t1 - t0) / len;
    const flat = Math.abs(nt) > 0.999;
    for (let j = 0; j < seg; j++) {
      const a0 = (j / seg) * Math.PI * 2;
      const a1 = ((j + 1) / seg) * Math.PI * 2;
      const quad: [number, number, number][] = [
        [t0, r0, a0],
        [t1, r1, a0],
        [t1, r1, a1],
        [t0, r0, a1],
      ];
      const am = (a0 + a1) / 2;
      const want = [nt, nr * Math.cos(am), nr * Math.sin(am)];
      for (const k of [
        [0, 1, 2],
        [0, 2, 3],
      ]) {
        let tri = k.map((q) => quad[q]);
        const [A, B, C] = tri.map((q) => vtx(q[0], q[1], q[2]));
        const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
        const w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
        const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        if (Math.hypot(n[0], n[1], n[2]) < 1e-12) continue;
        if (n[0] * want[0] + n[1] * want[1] + n[2] * want[2] < 0) tri = [tri[0], tri[2], tri[1]];
        for (const [t, r, a] of tri) {
          pos.push(...vtx(t, r, a));
          nrm.push(nt, nr * Math.cos(a), nr * Math.sin(a));
          uv.push(flat ? r * Math.cos(a) : a * r, flat ? r * Math.sin(a) : t);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

/** a flywheel motor along +x from its open face: the can, and a drive motor's encoder cover behind a broken edge */
export function motorCan(R: number, len: number): THREE.BufferGeometry {
  const E = Math.min(BB_DRIVE_MOTOR.encR, R - 0.06);
  const cap = Math.min(BB_DRIVE_MOTOR.encL, len / 3);
  return turnedPart([[0, R], [len - cap - 0.03, R], [len - cap, R - 0.03], [len - cap, E], [len - 0.03, E], [len, E - 0.03], [len, 0]], 28);
}
