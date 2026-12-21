/**
 * THE NAMES A PLAYER TYPES FOR ROWS, AS READ (2026-12-21). A row name is text someone typed: in a share file it is
 * another player's. Every reader cleans it (`shareFile.ts`: the share reader and `coerceImportSetup`; the editor's
 * typed name, `rowName` in `ui/motionEdits.ts`). Its own module so the editor reads it without the share file.
 */
import { ROW_NAME_MAX } from './types';

/** the control and direction-override characters a row name read from a file or a record loses */
const NAME_CONTROLS = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

/** `s` without control or direction-override characters */
export const withoutControls = (s: string): string => s.replace(NAME_CONTROLS, '');

/**
 * A ROW NAME AS READ (2026-12-21): text the player typed, from a share file or a record, so another player's. Its
 * control and direction-override characters go and it is cut to `ROW_NAME_MAX`; otherwise as typed. Undefined: no
 * name (not text, or nothing left).
 */
export function cleanRowName(x: unknown): string | undefined {
  if (typeof x !== 'string') return undefined;
  const s = withoutControls(x).slice(0, ROW_NAME_MAX);
  return s.trim() ? s : undefined;
}

/** `rows` with every name in them (`name`, and the found one in `foundAs` / `foundAsMore`) as `cleanRowName` reads
 *  it; a row with nothing to clean is the same object */
export function cleanRowNames<T extends object>(rows: readonly T[]): T[] {
  const fix = (o: Record<string, unknown> | undefined, nullable: boolean): Record<string, unknown> | undefined => {
    if (!o || !('name' in o)) return o;
    if (o.name === undefined || (nullable && o.name === null)) return o;
    const n = cleanRowName(o.name);
    if (n === o.name) return o;
    const out = { ...o };
    if (n === undefined) {
      if (nullable) out.name = null;
      else delete out.name;
    } else out.name = n;
    return out;
  };
  return rows.map((g) => {
    const r = g as Record<string, unknown> & { foundAs?: Record<string, unknown>; foundAsMore?: Record<string, unknown> };
    const own = fix(r, false)!;
    const fa = fix(r.foundAs, true);
    const fm = fix(r.foundAsMore, true);
    if (own === r && fa === r.foundAs && fm === r.foundAsMore) return g;
    return { ...own, ...(fa ? { foundAs: fa } : {}), ...(fm ? { foundAsMore: fm } : {}) } as unknown as T;
  });
}
