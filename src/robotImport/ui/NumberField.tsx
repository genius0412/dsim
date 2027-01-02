import { useEffect, useState, type ReactNode } from 'react';
import { numberCommit, numberText } from './numberCommit';

/**
 * A number the player types. Typing never commits a value that is not a finite number; Enter or
 * leaving the field rounds it to `snap` (default the arrow `step`), clamps it into range and writes it
 * back, so the field never disagrees with what the editor stored (`numberCommit`). A `.ds-field` with a
 * `.cap`, like every other row.
 */
export function NumberField({
  id,
  label,
  hint,
  value,
  min,
  max,
  step,
  snap,
  normalize,
  unit,
  digits,
  suffix,
  narrow = true,
  disabled,
  onCommit,
}: {
  id?: string;
  label: string;
  hint?: ReactNode;
  value: number;
  min: number;
  max: number;
  step: number;
  /** what a typed value rounds to (default `step`, which the arrow keys move by) */
  snap?: number;
  /** applied to the committed and the shown value (an angle wrapped to −180..180) */
  normalize?: (v: number) => number;
  /** printed after the label as a `.val`, e.g. ":1" or "lb" */
  unit?: string;
  /** decimals shown, when fewer than the step's own (a wheel at 1/16 in reads 11.34, not 11.3375) */
  digits?: number;
  narrow?: boolean;
  disabled?: boolean;
  /** printed right after the number, e.g. "°" (`unit` sits after the label instead) */
  suffix?: string;
  onCommit: (v: number) => void;
}) {
  const rule = { min, max, step, snap, digits, normalize };
  const fmt = (v: number): string => numberText(v, rule);
  const [text, setText] = useState(fmt(value));
  useEffect(() => setText(fmt(value)), [value]); // eslint-disable-line react-hooks/exhaustive-deps
  // reads the FIELD, not the state: a blur can arrive in the same task as the last keystroke
  const commit = (raw: string): void => {
    const r = numberCommit(raw, { ...rule, value });
    setText(r.text);
    if (r.commit !== null) onCommit(r.commit);
  };
  const input = (
    <input
      id={id}
      className="ds-input"
      type="number"
      inputMode="decimal"
      min={min}
      max={max}
      step={step}
      value={text}
      disabled={disabled}
      onChange={(e) => setText(e.target.value)}
      onBlur={(e) => commit(e.currentTarget.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit(e.currentTarget.value);
      }}
    />
  );
  return (
    <label className={`ds-field${narrow ? ' narrow' : ''}`}>
      <span className="cap">
        {label}
        {unit ? <span className="val">{unit}</span> : hint ? <span>{hint}</span> : null}
      </span>
      {suffix ? (
        <span className="ds-import-num">
          {input}
          <span aria-hidden="true">{suffix}</span>
        </span>
      ) : (
        input
      )}
    </label>
  );
}
