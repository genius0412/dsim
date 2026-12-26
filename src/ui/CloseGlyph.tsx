/** THE ONE DISMISS GLYPH, `currentColor`. A `✕` character renders in whatever the UI font
 * makes of it, at a different optical size on every OS (design review 08-22). */
export function CloseGlyph({ size = 14 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true" style={{ verticalAlign: 'middle' }}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}
