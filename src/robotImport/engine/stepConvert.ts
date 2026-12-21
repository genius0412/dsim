/**
 * occt-import-js's result → plain parts, one per colour, and the messages of the STEP workers.
 * Shared by the occt worker and the Node harness (which runs occt directly), so both measure
 * exactly the same triangles.
 */
import type { OcctParams, OcctResult } from 'occt-import-js';
import { drivePartNamed } from '../motorNames';
import type { ImportErrorCode } from './importError';
import type { ZipEntry } from './zip';

/** the triangulation a file read WHOLE uses: millimetres, 0.1 % of the bounding box, 0.5 rad */
export const STEP_PARAMS: OcctParams = {
  linearUnit: 'millimeter',
  linearDeflectionType: 'bounding_box_ratio',
  linearDeflection: 0.001,
  angularDeflection: 0.5,
};

/**
 * The triangulation of a file read IN PIECES (`stepSplit.ts`): ABSOLUTE, 0.5 mm and 0.5 rad. A
 * bounding-box ratio is taken per top-level shape, and a piece's shape is only its share of the
 * robot, so every piece would mesh to a different tolerance. 0.5 mm is what 0.1 % of an FTC robot's
 * average extent comes to (the whole-file setting), and occt's time is its STEP parse, not this:
 * measured on REV's starter bot, 2 mm and 1 rad cut a 24 MB piece's 29.3 s to 27.4 s.
 */
export const STEP_PIECE_PARAMS: OcctParams = {
  linearUnit: 'millimeter',
  linearDeflectionType: 'absolute_value',
  linearDeflection: 0.5,
  angularDeflection: 0.5,
};

export interface StepPart {
  positions: Float32Array;
  indices: Uint32Array;
  /** linear RGB 0..1 */
  color: [number, number, number];
  name: string;
  /** per-vertex body id: the occt mesh (a solid) it came from, from 0 within one read */
  body?: Uint32Array;
}

/**
 * what one occt read gave: parts by colour (a body per mesh, its index), the triangles, the B-rep faces
 * it saw and its meshes (a blank read too: one per placed solid). `placementOf` (a read made with
 * `solid`, when the data proves it, `placementRuns`): the placement of each mesh. `meshSig`: each mesh's
 * B-rep faces and triangles, two numbers a mesh (`wholeRuns`). `named`: the meshes a motor name is on
 * (`motorNamed`), for the drive motor (`motorNames.ts`).
 */
export type StepParts = { kind: 'done'; parts: StepPart[]; trisIn: number; faces: number; meshes: number; meshSig: number[]; placementOf?: number[]; boxes?: number[]; named?: StepNamed[]; names?: StepNamed[] } | { kind: 'error'; message: string };

/** a mesh of one read and its name */
export type StepNamed = { mesh: number; name: string };

/**
 * Each mesh's motor name, when one says which motor or cartridge (`drivePartNamed`): its own, else the nearest assembly's
 * that holds it. A vendor's motor is an assembly of parts named for what they are (a gearbox face, a motor
 * shaft); the assembly is what carries the part number or the speed.
 */
export function motorNamed(res: Pick<OcctResult, 'meshes' | 'root'>, fallback: string | null): StepNamed[] {
  const out: StepNamed[] = [];
  const says = (n: string): boolean => !!n && MOTOR_NAMED.test(n) && drivePartNamed(n);
  const up = new Array<string>(res.meshes.length).fill('');
  const walk = (n: OcctResult['root'], near: string): void => {
    const here = says(n.name) ? n.name : near;
    for (const mi of n.meshes ?? []) if (mi < up.length) up[mi] = here;
    for (const c of n.children ?? []) walk(c, here);
  };
  if (res.root) walk(res.root, '');
  for (let mi = 0; mi < res.meshes.length; mi++) {
    const own = res.meshes[mi].name || fallback || '';
    const name = says(own) ? own : up[mi];
    if (name) out.push({ mesh: mi, name });
  }
  return out;
}

/** a part name's longest, in characters (the parts list's; a file's name for a part has no limit of its own) */
export const PART_NAME_MAX = 80;

/** a name from the file as the parts list keeps it: no control or direction-override characters, trimmed, at most
 *  `PART_NAME_MAX` */
export const partNameOf = (s: string | null | undefined): string =>
  (s ?? '').replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, PART_NAME_MAX).trim();

/**
 * Each mesh's name, for the editor's parts list (`PreparedModel.partNames`): its own, else the nearest assembly's that
 * holds it, else `fallback` (the part's, for meshes occt leaves nameless), as `partNameOf` keeps it. A mesh with none
 * is left out. ON THIS DEVICE ONLY: the bake names no part after it (`safePartName`, `glbNames.ts`).
 */
export function meshNames(res: Pick<OcctResult, 'meshes' | 'root'>, fallback: string | null): StepNamed[] {
  const up = new Array<string>(res.meshes.length).fill('');
  // the whole file's name (the top node that holds the parts) names none of them: a mesh with only that is unnamed
  const walk = (n: OcctResult['root'], near: string, top: boolean): void => {
    const here = n.name || near;
    const own = top ? '' : here;
    for (const mi of n.meshes ?? []) if (mi < up.length) up[mi] = top && (n.meshes?.length ?? 0) === 1 && !n.children?.length ? here : own;
    for (const c of n.children ?? []) walk(c, own, top && !n.name);
  };
  if (res.root) walk(res.root, '', true);
  const out: StepNamed[] = [];
  for (let mi = 0; mi < res.meshes.length; mi++) {
    const name = partNameOf(res.meshes[mi].name || up[mi] || fallback);
    if (name) out.push({ mesh: mi, name });
  }
  return out;
}

/** a name that may be a motor's or a gearbox cartridge's, a quick test before `motorFromName` and
 *  `stageFromName`: the word, a family, a vendor part number */
export const MOTOR_NAMED = /motor|yellow\s*jacket|neverest|hd\s*hex|core\s*hex|planetary|\b520[234]-\d{4}-\d{4}\b|REV-41-1[23]\d\d|REV-41-160[123]/i;

/**
 * A read of SOME FACES of one solid (read again after a blank piece) should be one body per
 * PLACEMENT, not per mesh: occt heals an open shell of faces into many shells, and every shell was a
 * body of its own (tens a placement on a real team assembly, 2026-11-27). occt's tree does not tell
 * the placements apart, but on that file it wrote each placement's meshes in a run. That is checked,
 * never assumed (`placementRuns`). `placements`: how many times the solid is placed, given only when
 * two sources agree (its own blank whole read's meshes and the assembly's occurrences). `name` is the
 * part's name, for meshes occt leaves nameless.
 */
/** `loose`: the runs are checked by their whole area, not mesh by mesh (`placementRuns`): for which bodies
 *  are one solid (`solidTable`), never to merge them */
export type StepSolidRead = { name: string | null; placements: number | null; loose?: boolean };

/**
 * THE PLACEMENT OF EACH MESH OF A READ OF ONE SOLID'S FACES, OR NULL WHEN THE DATA DOES NOT PROVE IT.
 * `placements` instances of one solid are congruent, so the meshes are cut into that many runs only
 * when every run is the same instance as the first: mesh j of every run has the first run's mesh j's
 * triangle and vertex counts and area, and lies at the same distance from its run's first mesh (both
 * unchanged by a rotation or a mirror). Shells written shell by shell across placements, or a count
 * that is one for many, fail it. Null: the read keeps a body per mesh. `boxes`: each mesh's lo and hi,
 * for `placementsJoin`.
 *
 * `loose`: occt meshes a mirrored or turned placement a little differently, so mesh j of two runs can
 * differ by a triangle and the test above refuses runs that ARE the placements (2026-12-16, a team robot:
 * every reread solid of two placements). To say which bodies are one solid (`solidTable`), never to merge
 * them, each run's whole area within `LOOSE_AREA` of the first's is enough; `placementsJoin` then checks
 * the runs in space.
 */
export function placementRuns(res: OcctResult, placements: number | null | undefined, loose = false): { placementOf: number[]; boxes: number[] } | null {
  const P = placements ?? 0;
  const M = res.meshes.length;
  if (!(P >= 1) || M === 0 || M % P !== 0) return null;
  const run = M / P;
  const facts = res.meshes.map((m) => {
    const p = m.attributes.position.array;
    const ix = m.index.array;
    let cx = 0;
    let cy = 0;
    let cz = 0;
    const n = p.length / 3;
    for (let i = 0; i < p.length; i += 3) {
      cx += p[i];
      cy += p[i + 1];
      cz += p[i + 2];
    }
    let area = 0;
    for (let t = 0; t + 2 < ix.length; t += 3) {
      const a = 3 * ix[t];
      const b = 3 * ix[t + 1];
      const c = 3 * ix[t + 2];
      const ux = p[b] - p[a];
      const uy = p[b + 1] - p[a + 1];
      const uz = p[b + 2] - p[a + 2];
      const vx = p[c] - p[a];
      const vy = p[c + 1] - p[a + 1];
      const vz = p[c + 2] - p[a + 2];
      area += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    }
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < p.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        if (p[i + k] < lo[k]) lo[k] = p[i + k];
        if (p[i + k] > hi[k]) hi[k] = p[i + k];
      }
    }
    return { tris: Math.floor(ix.length / 3), verts: n, area, c: n ? [cx / n, cy / n, cz / n] : [0, 0, 0], lo, hi };
  });
  const dist = (a: number[], b: number[]): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const out = { placementOf: res.meshes.map((_, mi) => Math.floor(mi / run)), boxes: facts.flatMap((f) => [...f.lo, ...f.hi]) };
  if (loose) {
    const area = (r: number): number => facts.slice(r * run, (r + 1) * run).reduce((s, f) => s + f.area, 0);
    const first = area(0);
    for (let r = 1; r < P; r++) if (!(Math.abs(area(r) - first) <= LOOSE_AREA * first)) return null;
    return out;
  }
  let scale = 0;
  for (let j = 0; j < run; j++) scale = Math.max(scale, dist(facts[j].c, facts[0].c));
  const tol = 1e-3 * scale + 1e-6;
  for (let r = 1; r < P; r++) {
    for (let j = 0; j < run; j++) {
      const a = facts[j];
      const b = facts[r * run + j];
      if (a.tris !== b.tris || a.verts !== b.verts) return null;
      if (Math.abs(a.area - b.area) > 1e-3 * a.area + 1e-9) return null;
      if (Math.abs(dist(a.c, facts[0].c) - dist(b.c, facts[r * run].c)) > tol) return null;
    }
  }
  // the runs alone cannot tell identical lumps placed by translation, written shell by shell, from
  // runs: `placementsJoin` checks the solid's reads together, from these boxes
  return out;
}

/** how far one placement's whole meshed area may be from another's, as a share (`placementRuns`, `loose`) */
export const LOOSE_AREA = 0.01;

/** the most meshes one placement may have for `placementsJoin` to check it (quadratic in them) */
export const RUN_CHECK_MAX = 4000;

/**
 * How far apart, as a share of a placement's size, two of its meshes' boxes may sit and still join
 * (`placementsJoin`). A face left out leaves a gap: on a real team assembly (2026-11-27) the faces of
 * a placed solid whose one face was left out joined only across gaps of a few percent of its size.
 * Boxes are not turned with a placement, so a margin is kept.
 */
export const JOIN_GAP = 0.05;

/**
 * DO A SOLID'S READS, CUT INTO PLACEMENTS, MAKE ONE PLACED SOLID EACH? Every placement's meshes, over
 * all the solid's reads (`boxes`: lo and hi per mesh, six numbers), must join into one group, boxes
 * within `JOIN_GAP` of the placement's size joining, and no two placements may sit in the same place
 * (box centres distinct). Identical lumps placed by translation and written shell by shell pass
 * `placementRuns` (counts and distances hold: from one read's meshes alone the two cuts cannot be told
 * apart), but then a placement's lumps lie a placement apart and do not join. A solid of separate lumps
 * fails too, which is safe: it keeps a body per mesh. One read's small faces need not touch each
 * other: the rest of the solid, read in its other reads, joins them.
 */
export function placementsJoin(reads: readonly { placementOf: readonly number[]; boxes: readonly number[] }[]): boolean {
  const per: number[][][] = [];
  for (const r of reads) {
    if (r.boxes.length !== 6 * r.placementOf.length) return false;
    r.placementOf.forEach((p, i) => (per[p] ??= []).push(r.boxes.slice(6 * i, 6 * i + 6)));
  }
  const centres: number[][] = [];
  let scale = 0;
  for (let p = 0; p < per.length; p++) {
    const ms = per[p];
    if (!ms || !ms.length || ms.length > RUN_CHECK_MAX) return false;
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (const m of ms) for (let k = 0; k < 3; k++) (lo[k] = Math.min(lo[k], m[k])), (hi[k] = Math.max(hi[k], m[k + 3]));
    const diag = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
    if (!Number.isFinite(diag)) return false;
    scale = Math.max(scale, diag);
    const grow = JOIN_GAP * diag + 1e-6;
    const touch = (a: number[], b: number[]): boolean => [0, 1, 2].every((k) => a[k] - grow <= b[k + 3] && b[k] - grow <= a[k + 3]);
    const seen = new Uint8Array(ms.length);
    const stack = [0];
    seen[0] = 1;
    let reached = 1;
    while (stack.length) {
      const i = stack.pop()!;
      for (let j = 0; j < ms.length; j++) {
        if (!seen[j] && touch(ms[i], ms[j])) {
          seen[j] = 1;
          reached++;
          stack.push(j);
        }
      }
    }
    if (reached !== ms.length) return false;
    centres.push([0, 1, 2].map((k) => (lo[k] + hi[k]) / 2));
  }
  const tol = 1e-3 * scale + 1e-6;
  for (let p = 0; p < centres.length; p++)
    for (let q = p + 1; q < centres.length; q++)
      if (Math.hypot(centres[p][0] - centres[q][0], centres[p][1] - centres[q][1], centres[p][2] - centres[q][2]) <= tol) return false;
  return true;
}

/** body keys in order: numeric strings, or dotted paths, compared part by part */
export function comparePaths(a: string, b: string): number {
  const x = a ? a.split('.').map(Number) : [];
  const y = b ? b.split('.').map(Number) : [];
  for (let i = 0; i < x.length && i < y.length; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return x.length - y.length;
}

/** the STEP worker's request: the file (or the zip holding it), read there, not on the main thread */
/** `keepSmall`: read every part, screws and nuts too (Full detail); without it a file read in
 *  pieces leaves out parts under `MIN_PART_MM` to read faster */
export type StepRequest = { file: Blob; name: string; entry: ZipEntry | null; keepSmall?: boolean };
export type StepStage = 'unzip' | 'read' | 'step-wasm' | 'step-index' | 'step-parse';
export type StepResponse =
  | { kind: 'progress'; stage: StepStage; frac?: number }
  | { kind: 'done'; parts: StepPart[]; trisIn: number; notes: string[]; solids?: Uint32Array; motors?: StepMotorNames; partNames?: StepMotorNames }
  | { kind: 'error'; code: ImportErrorCode | null; message: string };

/** the bodies each motor-like name was read on (`namedBodies`) */
export type StepMotorNames = { name: string; bodies: number[] }[];

/**
 * The colours occt cannot find itself. occt-import-js names and colours a mesh by looking its solid
 * up in the document AT ITS PLACED LOCATION, and that lookup succeeds only when the solid is its
 * part's whole shape. So every body of a MULTI-BODY part placed in an assembly comes back with no
 * name and no colour, and so does every shell of a solid split into faces (`stepSplit.ts`), in a
 * whole read as in pieces (measured: the fixture's 10-body part placed twice reads all grey; a
 * third of goBILDA's BIOBUZZ bot by area). The reader knows each body's styled colour from the file,
 * and occt meshes a part's bodies in its list order, solids first, then shells, once per placement.
 */
export interface StepLostBody {
  /** the B-rep faces occt will report for it */
  faces: number;
  /** its own styled colour, linear; null when it has none */
  color: [number, number, number] | null;
}

export interface StepColourHint {
  /** per multi-body part in this read: its solids in list order, and (another run) its shells */
  runs: StepLostBody[][];
  /** the colour of any mesh still without one: a piece holding one split solid's faces and nothing else */
  fill: [number, number, number] | null;
}

/** one occt worker's request (STEP text, transferred) and its answers */
export type OcctRequest = { id: number; bytes: Uint8Array; params: OcctParams; hint?: StepColourHint; solid?: StepSolidRead };
export type OcctResponse =
  | { kind: 'reading'; id: number }
  /** `heap`: the occt wasm heap's size after the read, bytes (it never shrinks: the reader's high-water) */
  | { kind: 'done'; id: number; parts: StepPart[]; trisIn: number; faces: number; heap: number; meshes: number; meshSig?: number[]; placementOf?: number[]; boxes?: number[]; named?: StepNamed[]; names?: StepNamed[] }
  | { kind: 'error'; id: number; message: string };

/**
 * CAD aluminium when a STEP body carries no colour. LINEAR, like every colour occt returns: OCCT's
 * `Quantity_Color` holds linear RGB and converts a STEP file's sRGB `COLOUR_RGB` on read (measured:
 * a fixture written as sRGB 0.95/0.55/0.10 comes back 0.89/0.26/0.01).
 */
const DEFAULT_LINEAR: [number, number, number] = [0.48, 0.5, 0.52];

/**
 * The colour of each mesh occt returned with no name and no colour, from the hint (null where it
 * stays unknown). A stretch of such meshes is explained by runs whose face counts match, a mesh
 * left over costing one; a mesh takes a colour only when every best explanation gives it the same
 * one, so two parts with the same face counts and different colours leave it grey, not guessed.
 */
export function lostColours(meshes: OcctResult['meshes'], hint: StepColourHint): ([number, number, number] | null)[] {
  const n = meshes.length;
  const out: ([number, number, number] | null)[] = new Array(n).fill(null);
  const lost = meshes.map((m) => !m.name && !m.color && !(m.brep_faces ?? []).some((f) => f.color));
  const faces = meshes.map((m) => m.brep_faces?.length ?? 0);
  const key = (c: [number, number, number] | null): string => (c ? c.join(',') : '');
  for (let a = 0; a < n; ) {
    if (!lost[a]) {
      a++;
      continue;
    }
    let b = a;
    while (b < n && lost[b]) b++;
    const L = b - a;
    // runs matching at each position of the stretch
    const at: StepLostBody[][][] = Array.from({ length: L }, () => []);
    for (let j = 0; j < L; j++) {
      for (const run of hint.runs) {
        if (!run.length || j + run.length > L) continue;
        let ok = true;
        for (let k = 0; k < run.length && ok; k++) ok = faces[a + j + k] === run[k].faces;
        if (ok) at[j].push(run);
      }
    }
    // fewest meshes left over, from the front (f) and from the back (g)
    const f = new Array<number>(L + 1).fill(Infinity);
    const g = new Array<number>(L + 1).fill(Infinity);
    f[0] = 0;
    for (let j = 0; j < L; j++) {
      f[j + 1] = Math.min(f[j + 1], f[j] + 1);
      for (const run of at[j]) f[j + run.length] = Math.min(f[j + run.length], f[j]);
    }
    g[L] = 0;
    for (let j = L - 1; j >= 0; j--) {
      g[j] = g[j + 1] + 1;
      for (const run of at[j]) g[j] = Math.min(g[j], g[j + run.length]);
    }
    // what every best explanation says each mesh is
    const says: (Set<string> | null)[] = new Array(L).fill(null);
    const say = (j: number, c: string): void => {
      (says[j] ??= new Set()).add(c);
    };
    const colourOf = new Map<string, [number, number, number]>();
    for (let j = 0; j < L; j++) {
      if (f[j] + 1 + g[j + 1] === f[L]) say(j, '');
      for (const run of at[j]) {
        if (f[j] + g[j + run.length] !== f[L]) continue;
        run.forEach((body, k) => {
          const c = key(body.color);
          if (body.color) colourOf.set(c, body.color);
          say(j + k, c);
        });
      }
    }
    for (let j = 0; j < L; j++) {
      const s = says[j];
      if (s && s.size === 1) {
        const c = colourOf.get([...s][0]);
        if (c) out[a + j] = c;
      }
    }
    a = b;
  }
  if (hint.fill) for (let i = 0; i < n; i++) if (lost[i] && !out[i]) out[i] = hint.fill;
  return out;
}

/**
 * `faces` counts the B-rep faces occt reported. Faces with no triangles is how occt says it ran out
 * of heap: its mesher catches the failure per face and the read still "succeeds" (REV's 125 MB
 * starter bot: 118,734 faces, zero triangles). `hint` gives back the colours occt cannot find
 * (`StepColourHint`); a mesh occt named or coloured is never touched.
 */
export function stepToParts(res: OcctResult, hint?: StepColourHint | null, solid?: StepSolidRead | null): StepParts {
  if (!res || !res.success) return { kind: 'error', message: 'occt could not read the file' };
  const groups = new Map<string, { color: [number, number, number]; pos: number[]; idx: number[]; name: string; body: number[] }>();
  const found = hint && (hint.runs.length || hint.fill) ? lostColours(res.meshes, hint) : null;
  // a body per mesh; for a read of one solid's faces, each mesh's placement when the data proves it
  // (`placementRuns`), which `mergeSolidReads` uses only when every read of that solid has it
  const runs = solid ? placementRuns(res, solid.placements, solid.loose) : null;
  let trisIn = 0;
  let faces = 0;
  const meshSig: number[] = [];
  const named = motorNamed(res, solid?.name ?? null);
  const names = meshNames(res, solid?.name ?? null);
  for (let mi = 0; mi < res.meshes.length; mi++) {
    const m = res.meshes[mi];
    const P = m.attributes.position.array;
    const I = m.index.array;
    const nT = Math.floor(I.length / 3);
    trisIn += nT;
    faces += m.brep_faces?.length ?? 0;
    meshSig.push(m.brep_faces?.length ?? 0, nT);
    const meshColor = m.color ?? found?.[mi] ?? DEFAULT_LINEAR;
    // triangle → colour, from the B-rep faces when they carry their own
    const triColor: ([number, number, number] | null)[] = new Array(nT).fill(null);
    for (const f of m.brep_faces ?? []) {
      if (!f.color) continue;
      for (let t = f.first; t <= f.last && t < nT; t++) triColor[t] = f.color;
    }
    const local = new Map<string, Map<number, number>>(); // colour key → (source vertex → group vertex)
    for (let t = 0; t < nT; t++) {
      const c = triColor[t] ?? meshColor;
      const key = `${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)}`;
      let g = groups.get(key);
      if (!g) {
        g = { color: [c[0], c[1], c[2]], pos: [], idx: [], name: m.name || solid?.name || 'step', body: [] };
        groups.set(key, g);
      }
      let vm = local.get(key);
      if (!vm) local.set(key, (vm = new Map()));
      for (let k = 0; k < 3; k++) {
        const v = I[3 * t + k];
        let nv = vm.get(v);
        if (nv === undefined) {
          nv = g.pos.length / 3;
          g.pos.push(P[3 * v], P[3 * v + 1], P[3 * v + 2]);
          g.body.push(mi);
          vm.set(v, nv);
        }
        g.idx.push(nv);
      }
    }
  }
  const parts: StepPart[] = [...groups.values()].map((g) => ({
    positions: new Float32Array(g.pos),
    indices: new Uint32Array(g.idx),
    color: g.color,
    name: g.name,
    body: new Uint32Array(g.body),
  }));
  return { kind: 'done', parts, trisIn, faces, meshes: res.meshes.length, meshSig, ...(runs ? { placementOf: runs.placementOf, boxes: runs.boxes } : {}), ...(named.length ? { named } : {}), ...(names.length ? { names } : {}) };
}
