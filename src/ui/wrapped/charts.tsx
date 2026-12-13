import type { CSSProperties, ReactNode } from 'react';
import type { GameId } from '../../games/types';
import { fmtInt } from './format';

/**
 * THE FIGURES ON THE WRAPPED CARDS. Plain HTML bars and one inline SVG line, no chart library.
 *
 * Every bar starts at 0 and is measured against the largest value it is shown beside, so a bar
 * twice as long is twice as many. Values are printed on the figure itself rather than read off an
 * axis. A length reaches the CSS as a custom property (`--wr-v`, 0 to 1), never as a size in JSX.
 * Colour is a token: a game's segment wears its `--ds-viz-*` fill (`.wr-g-<game>`, fixed in both
 * themes and 3:1 against either panel), anything else the accent or `--ds-line-strong`.
 */

const share = (v: number, of: number): CSSProperties => ({ '--wr-v': of > 0 ? Math.max(0, v) / of : 0 }) as CSSProperties;

/** one bar split by game, with a legend row per game under it */
export function SplitBar({
  parts,
  label,
}: {
  parts: { game: GameId; name: string; value: number; text: string }[];
  /** what the bar is, for a screen reader */
  label: string;
}) {
  const total = parts.reduce((n, p) => n + p.value, 0);
  return (
    <div className="wr-split">
      <div className="wr-split-bar" role="img" aria-label={label}>
        {parts.map((p) => (
          <span key={p.game} className={`wr-split-seg wr-g-${p.game}`} style={share(p.value, total)} />
        ))}
      </div>
      <ul className="wr-legend">
        {parts.map((p) => (
          <li key={p.game}>
            <span className={`wr-swatch wr-g-${p.game}`} aria-hidden="true" />
            <span className="wr-legend-name">{p.name}</span>
            <span className="wr-legend-val ds-num">{p.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** labelled horizontal bars, one per row, against the largest */
export function RowBars({
  rows,
}: {
  rows: { key: string; label: ReactNode; value: number; text: string; on?: boolean; game?: GameId }[];
}) {
  const max = Math.max(0, ...rows.map((r) => r.value));
  return (
    <ul className="wr-rows">
      {rows.map((r) => (
        <li key={r.key} className={r.on ? 'on' : undefined}>
          <span className="wr-row-label">{r.label}</span>
          <span className="wr-row-val ds-num">{r.text}</span>
          <span className="wr-row-track" aria-hidden="true">
            <span className={`wr-row-fill${r.game ? ` wr-g-${r.game}` : ''}`} style={share(r.value, max)} />
          </span>
        </li>
      ))}
    </ul>
  );
}

/** columns against the largest, a label under each; the tallest is the accent and carries its value */
export function ColumnBars({
  values,
  labels,
  label,
  className = '',
}: {
  values: readonly number[];
  labels: readonly string[];
  label: string;
  className?: string;
}) {
  const max = Math.max(0, ...values);
  const peak = max > 0 ? values.indexOf(max) : -1;
  return (
    <div className={`wr-cols ${className}`} role="img" aria-label={label}>
      {values.map((v, i) => (
        <span key={i} className={`wr-col${i === peak ? ' on' : ''}`}>
          <span className="wr-col-plot">
            <span className="wr-col-bar" style={share(v, max)}>
              {i === peak && <span className="wr-col-val ds-num">{fmtInt(v)}</span>}
            </span>
          </span>
          <span className="wr-col-label">{labels[i]}</span>
        </span>
      ))}
    </div>
  );
}

/**
 * A rating line, oldest left. The one figure here that does NOT start at 0: a rating near 1500
 * drawn from 0 is a flat line, so the scale is the series' own range, and the first, last and
 * peak values are printed so the range is never implied.
 */
export function Sparkline({ series, label }: { series: readonly number[]; label: string }) {
  if (series.length < 2) return null;
  const lo = Math.min(...series);
  const hi = Math.max(...series);
  const span = hi - lo || 1;
  const n = series.length - 1;
  // 2 units of air top and bottom so the stroke is never clipped
  const y = (v: number): number => 2 + (1 - (v - lo) / span) * 36;
  const points = series.map((v, i) => `${((i / n) * 100).toFixed(2)},${y(v).toFixed(2)}`).join(' ');
  const pk = series.indexOf(hi);
  const dot = { '--wr-x': pk / n, '--wr-y': y(hi) / 40 } as CSSProperties;
  return (
    <div className="wr-spark">
      <div className="wr-spark-plot" role="img" aria-label={label}>
        <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
          <polyline className="wr-spark-line" points={points} vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="wr-spark-dot" style={dot} aria-hidden="true" />
        <span className="wr-spark-peak ds-num" style={dot} aria-hidden="true">
          {fmtInt(hi)}
        </span>
      </div>
      <div className="wr-spark-ends ds-num" aria-hidden="true">
        <span>{fmtInt(series[0])}</span>
        <span>{fmtInt(series[series.length - 1])}</span>
      </div>
    </div>
  );
}

/** the whole population as a track, this player's top slice at its right end */
export function Percentile({ top, label }: { top: number; label: string }) {
  return (
    <div className="wr-pct" role="img" aria-label={label}>
      <span className="wr-pct-track">
        <span className="wr-pct-fill" style={share(top, 100)} />
      </span>
      <span className="wr-pct-ends" aria-hidden="true">
        <span>Bottom</span>
        <span>Top</span>
      </span>
    </div>
  );
}
