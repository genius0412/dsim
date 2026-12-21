/**
 * THE PART NAMES OF A ROBOT SAVED BEFORE 2026-12-21, KEPT ON THIS DEVICE. Such a record held its file's part names
 * only as its stored mesh's node names (`<name>_<i>`, the old `safePartName`), which the library rewrites away the
 * first time it reads the record (`glbNames.ts`). Before it does, it reads them here, with the bodies each one is on
 * (the mesh's `_BODY` ids, which the editor's parts list counts in), and keeps them under the record's local names
 * key (`LibraryRobot.partNames`), so the parts list still lists them. Never written into a mesh or a share file.
 *
 * Loaded only by that first read (`library.ts`), with the meshopt decoder it needs.
 */

import { loadImporterEngine } from './engineLoader';

type Json = Record<string, unknown>;
type Named = { name: string; bodies: number[] };

const MAGIC = 0x46546c67; // 'glTF'
const CHUNK_JSON = 0x4e4f534a; // 'JSON'
const CHUNK_BIN = 0x004e4942; // 'BIN'
/** a name kept is at most this long, as a name read from a STEP file (`partNameOf`) */
const NAME_MAX = 80;
/** the most ids read from one mesh (a stored mesh's `_BODY` is one id a vertex) */
const MAX_IDS = 1 << 26;

const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const int = (v: unknown, d = 0): number => (Number.isInteger(v) && (v as number) >= 0 ? (v as number) : d);

/** the name an old node name held: its index suffix off, the underscores the old writer put for spaces and marks
 *  read as spaces; null for a node DSIM named itself or one with no name of its own */
export function oldNameOf(node: string): string | null {
  const stem = node.replace(/_\d+$/, '');
  if (stem === node || /^(part|dsim_.*|colour)$/.test(stem)) return null;
  const name = stem.replace(/_+/g, ' ').trim().slice(0, NAME_MAX);
  return name || null;
}

/** the JSON and BIN chunks of a GLB; null when it is none */
function chunks(bytes: Uint8Array): { json: Json; bin: Uint8Array | null } | null {
  if (bytes.byteLength < 20) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== MAGIC || dv.getUint32(16, true) !== CHUNK_JSON) return null;
  const len = dv.getUint32(12, true);
  if (20 + len > bytes.byteLength) return null;
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + len)));
  } catch {
    return null;
  }
  if (!isObj(json)) return null;
  const at = 20 + len;
  let bin: Uint8Array | null = null;
  if (at + 8 <= bytes.byteLength && dv.getUint32(at + 4, true) === CHUNK_BIN) bin = bytes.subarray(at + 8, Math.min(bytes.byteLength, at + 8 + dv.getUint32(at, true)));
  return { json, bin };
}

type Decoder = { ready: Promise<void>; decodeGltfBuffer: (target: Uint8Array, count: number, size: number, source: Uint8Array, mode: string, filter?: string) => void };

/** the values of accessor `ai` (an id a vertex), or null when it cannot be read */
function accessorIds(json: Json, bin: Uint8Array, ai: number, dec: Decoder): ArrayLike<number> | null {
  const acc = (json.accessors as unknown[] | undefined)?.[ai];
  if (!isObj(acc)) return null;
  const view = (json.bufferViews as unknown[] | undefined)?.[int(acc.bufferView, -1)];
  if (!isObj(view)) return null;
  const count = int(acc.count);
  const ct = acc.componentType;
  const size = ct === 5125 || ct === 5126 ? 4 : ct === 5123 ? 2 : ct === 5121 ? 1 : 0;
  if (!size || !count || count > MAX_IDS) return null;
  let data: Uint8Array;
  let stride = int(view.byteStride) || size;
  const mo = isObj(view.extensions) ? view.extensions.EXT_meshopt_compression : undefined;
  if (isObj(mo)) {
    if (int(mo.buffer, -1) !== 0) return null;
    const n = int(mo.count);
    const s = int(mo.byteStride);
    const from = int(mo.byteOffset);
    const src = bin.subarray(from, from + int(mo.byteLength));
    if (!n || !s || n * s > MAX_IDS * 4 || src.byteLength !== int(mo.byteLength)) return null;
    data = new Uint8Array(n * s);
    dec.decodeGltfBuffer(data, n, s, src, String(mo.mode), typeof mo.filter === 'string' ? mo.filter : 'NONE');
    stride = int(view.byteStride) || s;
  } else {
    if (int(view.buffer, -1) !== 0) return null;
    const from = int(view.byteOffset);
    data = bin.subarray(from, from + int(view.byteLength));
  }
  const off = int(acc.byteOffset);
  if (off + (count - 1) * stride + size > data.byteLength) return null;
  const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const out = new Float64Array(count);
  for (let k = 0; k < count; k++) {
    const at = off + k * stride;
    out[k] = ct === 5125 ? dv.getUint32(at, true) : ct === 5126 ? dv.getFloat32(at, true) : ct === 5123 ? dv.getUint16(at, true) : dv.getUint8(at);
  }
  return out;
}

/**
 * The part names an old stored mesh's nodes hold, each with the bodies it is on, or null when it holds none (a
 * mesh DSIM wrote after 2026-12-21, a file with no part names, one that cannot be read).
 */
export async function oldPartNames(blob: Blob): Promise<Named[] | null> {
  const c = chunks(new Uint8Array(await blob.arrayBuffer()));
  if (!c || !c.bin) return null;
  const { json, bin } = c;
  const nodes = Array.isArray(json.nodes) ? json.nodes : [];
  const meshes = Array.isArray(json.meshes) ? json.meshes : [];
  const wanted = nodes.filter((n): n is Json => isObj(n) && typeof n.name === 'string' && oldNameOf(n.name) !== null && isObj(meshes[int(n.mesh, -1)]));
  if (!wanted.length) return null;
  // through the one door into the engine (`engineLoader.ts`); a robot is read this way once, on its first read
  const dec = (await (await loadImporterEngine()).meshoptDecoder()) as unknown as Decoder;
  await dec.ready;
  const by = new Map<string, Set<number>>();
  for (const n of wanted) {
    const name = oldNameOf(n.name as string)!;
    const prims = (meshes[int(n.mesh)] as Json).primitives;
    for (const p of Array.isArray(prims) ? prims : []) {
      const ai = isObj(p) && isObj(p.attributes) ? p.attributes._BODY : undefined;
      if (ai === undefined) continue;
      const ids = accessorIds(json, bin, int(ai, -1), dec);
      if (!ids) continue;
      const set = by.get(name) ?? by.set(name, new Set()).get(name)!;
      for (let k = 0; k < ids.length; k++) {
        const b = Math.round(ids[k]);
        if (b >= 0 && Number.isFinite(b)) set.add(b);
      }
    }
  }
  const out = [...by].filter(([, s]) => s.size > 0).map(([name, s]) => ({ name, bodies: [...s].sort((a, b) => a - b) }));
  return out.length ? out : null;
}
