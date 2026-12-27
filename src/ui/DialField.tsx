import { useEffect, useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { DialRange } from '../sim/sandboxLimits';
import { numberCommit, numberText } from '../robotImport/ui/numberCommit';
import { rangeFill } from './rangeFill';
import { fromPosition, isRatio, nudge, RATIO_STEPS, toPosition } from './dialScale';

/**
 * ONE NUMBER OF THE ROBOT BUILDER: a caption, its value and a slider. On a SANDBOX robot (`typed`) the value
 * is a field the player types in, with its unit beside it, over a slider that spans the wide range
 * (`dialScale.ts`). A standard robot's number is what it always was: a readout over an even slider.
 */
export function DialField({
  label,
  value,
  range,
  unit,
  spoken,
  show,
  readout,
  typed = false,
  wide = false,
  onChange,
}: {
  label: string;
  value: number;
  /** what the coercer clamps to; `step` is the standard slider's, and a typed number's grid */
  range: DialRange;
  /** beside the typed number: `rpm`, `in`, `°` */
  unit: string;
  /** the unit as a screen reader says it */
  spoken: string;
  /** a standard robot's readout, when it is not the number and its unit */
  show?: ReactNode;
  /** what the number comes to, beside a typed one */
  readout?: ReactNode;
  typed?: boolean;
  wide?: boolean;
  onChange: (v: number) => void;
}) {
  const id = useId();
  const field = `ds-field${wide ? ' wide' : ''}`;
  const { min, max, step } = range;
  if (!typed) {
    return (
      <label className={field}>
        <span className="cap">
          {label} <span className="val">{show ?? `${value} ${unit}`}</span>
        </span>
        <input
          className="ds-range"
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-valuetext={`${value} ${spoken}`}
          style={rangeFill(value, min, max)}
          onChange={(e) => onChange(Number(e.target.value))}
        />
      </label>
    );
  }
  const ratio = isRatio(range);
  const at = ratio ? toPosition(value, range) : value;
  const [lo, hi] = ratio ? [0, RATIO_STEPS] : [min, max];
  const keys = (e: KeyboardEvent<HTMLInputElement>): void => {
    const by = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
    if (!ratio || !by) return;
    e.preventDefault();
    onChange(nudge(value, by, range));
  };
  return (
    <div className={`${field} ds-dial`}>
      <span className="cap">
        <label htmlFor={id}>{label}</label>
        <span className="ds-dial-num">
          {readout !== undefined && <span className="val">{readout}</span>}
          <TypedNumber id={id} value={value} range={range} onCommit={onChange} />
          <span className="unit">{unit}</span>
        </span>
      </span>
      <input
        className="ds-range"
        type="range"
        min={lo}
        max={hi}
        step={ratio ? 1 : step}
        value={at}
        aria-label={label}
        aria-valuetext={`${value} ${spoken}`}
        style={rangeFill(at, lo, hi)}
        onKeyDown={keys}
        onChange={(e) => onChange(ratio ? fromPosition(Number(e.target.value), range) : Number(e.target.value))}
      />
    </div>
  );
}

/** the typed half: Enter or leaving it puts the number on the dial's grid and inside its range (`numberCommit`) */
function TypedNumber({ id, value, range, onCommit }: { id: string; value: number; range: DialRange; onCommit: (v: number) => void }) {
  const [text, setText] = useState(numberText(value, range));
  useEffect(() => setText(numberText(value, range)), [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const commit = (raw: string): void => {
    const r = numberCommit(raw, { ...range, value });
    setText(r.text);
    if (r.commit !== null) onCommit(r.commit);
  };
  return (
    <input
      id={id}
      className="ds-input"
      type="number"
      // a phone's decimal pad has no minus key
      inputMode={range.min < 0 ? 'text' : 'decimal'}
      min={range.min}
      max={range.max}
      step={range.step}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={(e) => commit(e.currentTarget.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit(e.currentTarget.value);
      }}
    />
  );
}
