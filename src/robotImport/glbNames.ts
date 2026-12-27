/**
 * NAMES FROM THE PLAYER'S FILE NEVER LEAVE THE DEVICE (2026-12-21). A part, product or motor name read from a
 * CAD file is the team's own: the parts list may show it on this device (`LibraryRobot.partNames`, the draft's
 * model), and nothing else carries it. The bake names every node and mesh generically (`safePartName`), and a
 * GLB that leaves the device or is stored is put through `anonymiseGlb` first: a share file (`writeShareFile`),
 * a look sent to a room (`importVisualsClient`), and a library record saved by a build from before
 * (`library.ts`), so a robot stored with its file's names loses them the next time it is read.
 *
 * Byte-level, three-free and dependency-free, so the library and the room sender carry it without the engine.
 */

type Json = Record<string, unknown>;

const MAGIC = 0x46546c67; // 'glTF'
const CHUNK_JSON = 0x4e4f534a; // 'JSON'
const HEADER = 12;

/** the keys DSIM's own extras use: a moving part's (`extras.dsim`) or a hood's (`extras.dsimHood`) */
const NODE_EXTRAS = ['dsim', 'dsimHood'];
/** the generators of DSIM's two writers (`storedGlb.ts`, three's GLTFExporter in `floatGlb.ts`) */
const OWN_GENERATOR = /^(DSIM importer|THREE\.GLTFExporter[\w .-]{0,24})$/;
/** the extensions DSIM's writers use; they hold numbers and enums only. Any other is dropped with what it holds
 *  (a variant's, a light's or an unknown extension's names), and `extensionsUsed` / `Required` follow */
const OWN_EXTENSIONS = ['EXT_meshopt_compression', 'KHR_mesh_quantization'];

const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * The name item `i` of a glTF array has, BY ITS INDEX whatever it was called: a node or mesh `part_<i>`, a material
 * `colour_<i>`, anything else none. An old name is never kept because it looks generic (a file's part could be
 * called `part_3` or `dsim_robot`); DSIM's own writer names its nodes this way (`storedGlb.ts`), so it reads back
 * unchanged. Nothing finds a node by name: moving parts and hoods are found by their extras.
 */
const genericName = (key: string, i: number): string | null => (key === 'nodes' || key === 'meshes' ? `part_${i}` : key === 'materials' ? `colour_${i}` : null);

/** `o.extensions` with only DSIM's own kept; true when anything went */
function ownExtensions(o: Json): boolean {
  if (!('extensions' in o)) return false;
  const ext = o.extensions;
  const keep = isObj(ext) ? OWN_EXTENSIONS.filter((k) => k in ext) : [];
  if (keep.length && keep.length === Object.keys(ext as Json).length) return false;
  if (keep.length) o.extensions = Object.fromEntries(keep.map((k) => [k, (ext as Json)[k]]));
  else delete o.extensions;
  return true;
}

/**
 * `json` (a glTF document) with every name and every extra that is not DSIM's own made generic or dropped, IN
 * PLACE. True when anything changed. Every name is set by index (`genericName`); the share block
 * (`asset.extras.dsim`) and a moving part's or hood's node extras stay; every other extra, every extension DSIM
 * does not write, and every `uri` (a GLB DSIM writes carries its data in its own chunk) go. Idempotent.
 */
export function anonymiseGltfJson(json: Json): boolean {
  let changed = false;
  for (const [key, list] of Object.entries(json)) {
    if (!Array.isArray(list)) continue;
    if (key === 'extensionsUsed' || key === 'extensionsRequired') {
      const keep = list.filter((x) => typeof x === 'string' && OWN_EXTENSIONS.includes(x));
      if (keep.length !== list.length) {
        json[key] = keep;
        changed = true;
      }
      continue;
    }
    list.forEach((item, i) => {
      if (!isObj(item)) return;
      const name = genericName(key, i);
      if ('name' in item && (name === null || item.name !== name)) {
        if (name === null) delete item.name;
        else item.name = name;
        changed = true;
      }
      if ('uri' in item) {
        delete item.uri;
        changed = true;
      }
      if (ownExtensions(item)) changed = true;
      if ('extras' in item) {
        const keep = key === 'nodes' && isObj(item.extras) ? NODE_EXTRAS.filter((k) => k in (item.extras as Json)) : [];
        const was = item.extras as Json;
        if (keep.length) {
          if (Object.keys(was).length !== keep.length) {
            item.extras = Object.fromEntries(keep.map((k) => [k, was[k]]));
            changed = true;
          }
        } else {
          delete item.extras;
          changed = true;
        }
      }
      // a mesh's primitives carry extras and extensions too (morph target names, material variants)
      if (key === 'meshes' && Array.isArray(item.primitives)) {
        for (const p of item.primitives) {
          if (!isObj(p)) continue;
          if ('extras' in p) {
            delete p.extras;
            changed = true;
          }
          if (ownExtensions(p)) changed = true;
        }
      }
      // a material's textures and a sampler's or accessor's parts can hold extensions and extras of their own
      for (const v of Object.values(item)) {
        if (!isObj(v) || v === item.extensions || v === item.extras) continue;
        if ('extras' in v) {
          delete v.extras;
          changed = true;
        }
        if ('name' in v) {
          delete v.name;
          changed = true;
        }
        if (ownExtensions(v)) changed = true;
      }
    });
  }
  if ('extras' in json) {
    delete json.extras;
    changed = true;
  }
  if (ownExtensions(json)) changed = true;
  const asset = json.asset;
  if (isObj(asset)) {
    if ('copyright' in asset) {
      delete asset.copyright;
      changed = true;
    }
    if ('generator' in asset && !(typeof asset.generator === 'string' && OWN_GENERATOR.test(asset.generator))) {
      delete asset.generator;
      changed = true;
    }
    if ('extensions' in asset) {
      delete asset.extensions;
      changed = true;
    }
    if ('extras' in asset) {
      const dsim = isObj(asset.extras) ? asset.extras.dsim : undefined;
      if (dsim === undefined) {
        delete asset.extras;
        changed = true;
      } else if (Object.keys(asset.extras as Json).length !== 1) {
        asset.extras = { dsim };
        changed = true;
      }
    }
  }
  return changed;
}

/** the JSON chunk of a GLB, parsed, and where the chunks after it start; null when it is no GLB */
function readGlb(bytes: Uint8Array): { json: Json; restAt: number } | null {
  if (bytes.byteLength < HEADER + 8) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dv.getUint32(0, true) !== MAGIC || dv.getUint32(HEADER + 4, true) !== CHUNK_JSON) return null;
  const len = dv.getUint32(HEADER, true);
  const total = Math.min(dv.getUint32(8, true), bytes.byteLength);
  if (HEADER + 8 + len > total) return null;
  try {
    const json = JSON.parse(new TextDecoder().decode(bytes.subarray(HEADER + 8, HEADER + 8 + len))) as unknown;
    return isObj(json) ? { json, restAt: HEADER + 8 + len } : null;
  } catch {
    return null;
  }
}

/** a GLB around `json` and the chunks `rest` (each already padded, as read) */
function writeGlb(json: Json, rest: Uint8Array): Uint8Array {
  const text = new TextEncoder().encode(JSON.stringify(json));
  const padded = (text.length + 3) & ~3;
  const total = HEADER + 8 + padded + rest.length;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, MAGIC, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(HEADER, padded, true);
  dv.setUint32(HEADER + 4, CHUNK_JSON, true);
  out.set(text, HEADER + 8);
  out.fill(0x20, HEADER + 8 + text.length, HEADER + 8 + padded);
  out.set(rest, HEADER + 8 + padded);
  return out;
}

/** `glb` with its names made generic (`anonymiseGltfJson`); null when it had none to change, or is no GLB */
export function anonymiseGlb(glb: Uint8Array): Uint8Array | null {
  const r = readGlb(glb);
  if (!r || !anonymiseGltfJson(r.json)) return null;
  const dv = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
  const total = Math.min(dv.getUint32(8, true), glb.byteLength);
  return writeGlb(r.json, glb.subarray(r.restAt, total));
}

/** `blob` (a stored GLB) with its names made generic; null when it had none (only its JSON chunk is read then) */
export async function anonymiseGlbBlob(blob: Blob): Promise<Blob | null> {
  if (blob.size < HEADER + 8) return null;
  const head = new DataView(await blob.slice(0, HEADER + 8).arrayBuffer());
  if (head.getUint32(0, true) !== MAGIC || head.getUint32(HEADER + 4, true) !== CHUNK_JSON) return null;
  const len = head.getUint32(HEADER, true);
  if (HEADER + 8 + len > blob.size) return null;
  const jsonPart = new Uint8Array(await blob.slice(0, HEADER + 8 + len).arrayBuffer());
  let json: Json;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(jsonPart.subarray(HEADER + 8))) as unknown;
    if (!isObj(parsed)) return null;
    json = parsed;
  } catch {
    return null;
  }
  if (!anonymiseGltfJson(json)) return null;
  const total = Math.min(head.getUint32(8, true), blob.size);
  const rest = new Uint8Array(await blob.slice(HEADER + 8 + len, total).arrayBuffer());
  return new Blob([writeGlb(json, rest) as Uint8Array<ArrayBuffer>], { type: blob.type || 'model/gltf-binary' });
}
