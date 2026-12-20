/**
 * What a typed number commits (`NumberField`, DOM-free so smoke can check it). The arrow keys move by
 * `step`; a typed value is rounded to `snap` (default `step`: the wheel fields at 1/16 in rely on it),
 * clamped into range, then passed through `normalize` (an angle wrapping −180 to 180, say).
 */
export interface NumberRule {
  value: number;
  min: number;
  max: number;
  step: number;
  /** what a typed value rounds to; defaults to `step` */
  snap?: number;
  /** decimals shown, when fewer than the snap's own */
  digits?: number;
  /** applied to the committed value, and to the shown one */
  normalize?: (v: number) => number;
}

const decimalsOf = (n: number): number => (n >= 1 ? 0 : (String(n).split('.')[1]?.length ?? 2));

/** decimals shown: `digits`, else the finer of step and snap */
export function numberDecimals(r: Pick<NumberRule, 'step' | 'snap' | 'digits'>): number {
  return r.digits ?? Math.max(decimalsOf(r.step), decimalsOf(r.snap ?? r.step));
}

/** the field's text for a value */
export function numberText(v: number, r: Pick<NumberRule, 'step' | 'snap' | 'digits' | 'normalize'>): string {
  if (!Number.isFinite(v)) return '';
  const n = r.normalize ? r.normalize(v) : v;
  return Number(n.toFixed(numberDecimals(r))).toString();
}

/**
 * The typed text `raw` against the stored `value`: the text to show and the value to commit (null:
 * nothing changes). Untouched text commits nothing: it is the value rounded for show, and snapping THAT
 * moved a wheel at 4.796875 to 4.8125 for a Tab through the field.
 */
export function numberCommit(raw: string, r: NumberRule): { text: string; commit: number | null } {
  const shown = numberText(r.value, r);
  if (raw === shown) return { text: shown, commit: null };
  const v = Number(raw);
  if (!Number.isFinite(v) || raw.trim() === '') return { text: shown, commit: null };
  const snap = r.snap ?? r.step;
  // rounded to the snap, then cut to its own decimals (37 * 0.01 is 0.37000000000000005)
  const snapped = Number((Math.round(v / snap) * snap).toFixed(decimalsOf(snap) + 2));
  const clamped = Math.min(r.max, Math.max(r.min, snapped));
  const c = r.normalize ? r.normalize(clamped) : clamped;
  return { text: numberText(c, r), commit: Math.abs(c - r.value) > 1e-9 ? c : null };
}
