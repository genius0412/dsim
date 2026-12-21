/**
 * A loaded model → a PREPARED one: welded, creased, and either under the triangle budget or, at FULL
 * detail, whole with a simplified copy to measure. three-free, so the import worker runs it;
 * `importerEngine.ts` re-exports it for the main-thread path.
 */
import { isFullDetail, MEASURE_TRI_BUDGET, triangleCount, type MeshPart } from '../geometry';
import { creaseParts } from './meshOps';
import type { LoadedModel } from './parse';
import { simplifyParts } from './simplify';
import { solidGroups } from '../solids';

export interface PreparedModel extends LoadedModel {
  /**
   * what is MEASURED (the footprint, the wheels, the part finders, picking), welded and creased,
   * still the SOURCE frame. Without `full` it is also what is previewed and stored.
   */
  parts: MeshPart[];
  /**
   * FULL detail: every triangle the reader made, welded and creased, in the same frame with the same
   * body ids; `parts` is then a simplification of it that keeps every body. Absent when the budget
   * simplified the model, and when the whole model fits `MEASURE_TRI_BUDGET` (`parts` is all of it).
   */
  full?: MeshPart[];
  /** the triangles the stored mesh will have: `full`'s, else `parts`' */
  trisOut: number;
  /** read at FULL detail (nothing simplified away, whether or not `full` is set) */
  fullDetail?: boolean;
  /** meshopt's largest relative error (of `parts`) */
  simplifyError: number;
  /** the CAD solids of more than one body (`ImportSetup.solids`, `solidGroups`); absent on a model read before 2026-12-16 */
  solids?: number[][];
  /** the bodies each motor-like part name is on, lumps included (`LoadedModel.motorNames`) */
  motorNames?: { name: string; bodies: number[] }[];
  /** the bodies each part name in the file is on, lumps included (`LoadedModel.partNames`): the parts list's names.
   *  Absent on a saved robot reopened (its stored mesh carries none) and on a format that names nothing */
  partNames?: { name: string; bodies: number[] }[];
}

/** `triBudget` as the simplifier takes it: Full is every triangle (`Infinity`), any other at least 1000 */
export function clampBudget(triBudget: number): number {
  return isFullDetail(triBudget) ? Infinity : Math.max(1000, Math.floor(triBudget));
}

/** the parts a model is previewed, baked and stored from: every triangle when it was kept in full */
export function shownParts(model: Pick<PreparedModel, 'parts' | 'full'>): MeshPart[] {
  return model.full ?? model.parts;
}

/**
 * Simplify once per file, in the source frame (simplification is invariant under the rotation
 * and uniform scale normalisation applies), then crease the normals. At FULL detail
 * (`isFullDetail`) nothing the reader made is dropped: the whole model is kept (`full`) and the
 * copy the editor measures is simplified to `MEASURE_TRI_BUDGET` without losing a body.
 */
export async function simplifyModel(
  model: LoadedModel,
  triBudget: number,
  onProgress?: (frac: number) => void,
  opts: { consume?: boolean } = {},
): Promise<PreparedModel> {
  // `consume`: the loaded parts are the caller's to give up (the import worker's, the main-thread
  // fallback's); they are taken out of `model` and released one by one as they are welded
  const parts = opts.consume ? model.parts.splice(0) : model.parts;
  // the bodies of one CAD solid (`solids.ts`): the reader's table and the lumps cut here
  const lumpOrigin = new Map<number, number>();
  const { solidTable, ...rest } = model;
  const solidsOf = (): number[][] => solidGroups(solidTable, lumpOrigin);
  // a lump is named as the body it was cut from
  const lumpNames = (list: readonly { name: string; bodies: number[] }[] | undefined): { name: string; bodies: number[] }[] | null => {
    if (!list?.length) return null;
    const of = new Map<number, number>();
    list.forEach((m, i) => m.bodies.forEach((b) => of.set(b, i)));
    const out = list.map((m) => ({ name: m.name, bodies: [...m.bodies] }));
    for (const b of lumpOrigin.keys()) {
      let x = b;
      for (let n = 0; n < 64 && !of.has(x); n++) {
        const o = lumpOrigin.get(x);
        if (o === undefined) break;
        x = o;
      }
      const i = of.get(x);
      if (i !== undefined && x !== b) out[i].bodies.push(b);
    }
    return out;
  };
  const motorsOf = (): { motorNames?: { name: string; bodies: number[] }[]; partNames?: { name: string; bodies: number[] }[] } => {
    const motorNames = lumpNames(model.motorNames);
    const partNames = lumpNames(model.partNames);
    return { ...(motorNames ? { motorNames } : {}), ...(partNames ? { partNames } : {}) };
  };
  if (isFullDetail(triBudget)) {
    const s = await simplifyParts(parts, MEASURE_TRI_BUDGET, onProgress, { ...opts, keepFull: true, keepBodies: true, lumpOrigin });
    const measured = creaseParts(s.parts);
    if (!s.full || s.full === s.parts) return { ...rest, parts: measured, trisOut: s.trisOut, simplifyError: 0, fullDetail: true, solids: solidsOf(), ...motorsOf() };
    const full = creaseParts(s.full);
    return { ...rest, parts: measured, full, trisOut: triangleCount(full), simplifyError: s.error, fullDetail: true, solids: solidsOf(), ...motorsOf() };
  }
  const s = await simplifyParts(parts, clampBudget(triBudget), onProgress, { ...opts, lumpOrigin });
  return { ...rest, parts: creaseParts(s.parts), trisOut: s.trisOut, simplifyError: s.error, solids: solidsOf(), ...motorsOf() };
}
