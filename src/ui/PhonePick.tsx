/**
 * A phone's picker: a button that says what is picked, with a real <select> laid over it, so a tap opens
 * the phone's own wheel. The select is invisible, not hidden: it is what is focused and read out.
 */
export function PhonePick({
  label,
  shown,
  value,
  options,
  onChange,
}: {
  label: string;
  /** what the button says, when shorter than the picked option's own label */
  shown?: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <span className="ds-btn ph-key ph-pick">
      <span aria-hidden="true">{shown ?? options.find((o) => o.value === value)?.label}</span>
      <svg width="10" height="6" viewBox="0 0 10 6" aria-hidden="true">
        <path d="M0 0h10L5 6z" fill="currentColor" />
      </svg>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </span>
  );
}
