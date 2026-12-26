/**
 * DSIM mark — a top-down robot with a raised barrel on a mint badge, echoing the
 * sim itself (drive a shooter around a 2D field). Self-contained (literal colors,
 * one gradient) so the same artwork doubles as `public/favicon.svg` — a favicon
 * file can't read the `--ds-*` vars, so these hexes are deliberate. Keep the two
 * files in sync. Scales crisply from a 20px header chip up. `aria-hidden` — the
 * wordmark beside it carries the name.
 *
 * `cap` is the snow on it while the winter decor shows (`.wx-cap`, `index.html`). Asked for by the shell's
 * own marks only: Wrapped copies this drawing into the share image.
 */
export function Logo({ size = 24, radius = 7, cap = false }: { size?: number; radius?: number; cap?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" overflow={cap ? 'visible' : undefined} aria-hidden="true">
      <defs>
        <linearGradient id="dsimGrad" x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#8fdcc2" />
          <stop offset="1" stopColor="#366758" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx={radius} fill="url(#dsimGrad)" />
      <g stroke="#14332a" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        {/* chassis */}
        <rect x="7" y="10.5" width="18" height="14.5" rx="3.4" fill="none" />
        {/* barrel */}
        <line x1="16" y1="14.6" x2="16" y2="5.5" />
      </g>
      {/* turret */}
      <circle cx="16" cy="17.7" r="3.1" fill="#14332a" />
      {cap && (
        <path
          className="wx-cap"
          fill="#f3f7f8"
          d="M-.6 5.6C-1 2 1.6-1.6 6.8-1.7 10-2.6 13-2.4 16.5-2.1 20-2.6 24-2.2 26-1.5 30.4-1.2 33 1.8 32.5 5 32 6.5 30.7 6.3 30 5 29.2 3.6 27.6 3 26 3.1 24.2 3.2 23.7 4.6 22 4.6 20.2 4.6 19.5 2.9 17 2.9 14 2.9 13.2 3.4 11.5 3.5 9.6 3.6 9.3 5.9 7.5 5.9 5.7 5.9 5.5 4 4 4.2 2.3 4.4 2.6 7.3.9 7.5-.2 7.6-.4 6.8-.6 5.6z"
        />
      )}
    </svg>
  );
}
