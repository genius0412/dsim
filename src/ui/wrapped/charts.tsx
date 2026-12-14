import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import type { GameId } from '../../games/types';
import { fmtInt } from './format';

/**
 * THE FIGURES ON THE WRAPPED CARDS. Plain HTML bars and one inline SVG line, no chart library.
 *
 * Every bar starts at 0 and is measured against the largest value it is shown beside, so a bar
 * twice as long is twice as many. Values are printed on the figure itself rather than read off an
 * axis. A length reaches the CSS as a custom property (`--wr-v`, 0 to 1), never as a size in JSX.
 *
 * Colour is the card's: a figure is drawn in the poster's own ink (`--wr-ink`, dimmed by mixing
 * toward the fill), so it reads on any of the fields. The exceptions are named where they occur: a
 * game's segment in the time card's split bar wears its `--ds-viz-*` fill on an ink slab, the best
 * run's bar is gold, the busiest month the rhythm card's peak colour.
 *
 * MOTION is CSS (`wrapped.css`): a bar is drawn at its full length and GROWS from 0 by `transform`
 * when the card arrives for the first time (`.wr-card.run`), so nothing here knows about it.
 */

/** a bar's length as 0 to 1 (`--wr-v`), and its place in the figure (`--wr-i`) for the stagger */
const share = (v: number, of: number, i = 0): CSSProperties => ({ '--wr-v': of > 0 ? Math.max(0, v) / of : 0, '--wr-i': i }) as CSSProperties;

/** one thick bar split by game on a slab of the poster's ink, a legend row per game under it */
export function SplitBar({
  parts,
  label,
  top,
}: {
  parts: { game: GameId; name: string; value: number; text: string }[];
  /** what the bar is, for a screen reader */
  label: string;
  /** the most-played game: its slice is the shape that carries over to the next card */
  top?: GameId;
}) {
  const total = parts.reduce((n, p) => n + p.value, 0);
  return (
    <div className="wr-split">
      <div className="wr-split-bar" role="img" aria-label={label}>
        <span className="wr-split-grow">
          {parts.map((p, i) => (
            <span key={p.game} className={`wr-split-seg wr-g-${p.game}${p.game === top ? ' top' : ''}`} style={share(p.value, total, i)} />
          ))}
        </span>
      </div>
      <ul className="wr-legend">
        {parts.map((p, i) => (
          <li key={p.game} style={share(0, 0, i)}>
            <span className={`wr-swatch wr-g-${p.game}`} aria-hidden="true" />
            <span className="wr-legend-name">{p.name}</span>
            <span className="wr-legend-val ds-num">{p.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** labelled horizontal bars, one per row, against the largest; `on` is full ink, the rest dimmed */
export function RowBars({ rows }: { rows: { key: string; label: ReactNode; value: number; text: string; on?: boolean }[] }) {
  const max = Math.max(0, ...rows.map((r) => r.value));
  return (
    <ul className="wr-rows">
      {rows.map((r, i) => (
        <li key={r.key} className={r.on ? 'on' : undefined} style={share(0, 0, i)}>
          <span className="wr-row-label">{r.label}</span>
          <span className="wr-row-val ds-num">{r.text}</span>
          <span className="wr-row-track" aria-hidden="true">
            <span className="wr-row-fill" style={share(r.value, max, i)} />
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Two (or more) columns rising side by side from one baseline, the value over each and the label
 * under it: the best run against the first. The figure takes the card's spare height.
 */
export function RiseBars({ bars, label }: { bars: { key: string; label: string; value: number; text: string; on?: boolean }[]; label: string }) {
  const max = Math.max(0, ...bars.map((b) => b.value));
  return (
    <div className="wr-rise" role="img" aria-label={label}>
      {bars.map((b, i) => (
        <span key={b.key} className={`wr-rise-col${b.on ? ' on' : ''}`}>
          <span className="wr-rise-plot">
            <span className="wr-rise-val ds-num" style={share(b.value, max, i)}>
              {b.text}
            </span>
            <span className="wr-rise-bar" style={share(b.value, max, i)} />
          </span>
          <span className="wr-rise-label">{b.label}</span>
        </span>
      ))}
    </div>
  );
}

/** columns against the largest, a label under each; the tallest is the peak colour and carries its value */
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
    <div className={`wr-cols ${className}`} role="img" aria-label={label} style={{ '--wr-cn': values.length } as CSSProperties}>
      {values.map((v, i) => (
        <span key={i} className={`wr-col${i === peak ? ' on' : ''}`}>
          <span className="wr-col-plot">
            {i === peak && (
              <span className="wr-col-val ds-num" style={share(v, max, i)}>
                {fmtInt(v)}
              </span>
            )}
            <span className="wr-col-bar" style={share(v, max, i)} />
          </span>
          <span className="wr-col-label">{labels[i]}</span>
        </span>
      ))}
    </div>
  );
}

/** the size of an element in CSS px, kept current; 0×0 until it is laid out */
function useSize<T extends HTMLElement>(): [RefObject<T>, number, number] {
  const ref = useRef<T>(null);
  const [size, setSize] = useState<[number, number]>([0, 0]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = (): void => setSize([el.clientWidth, el.clientHeight]);
    read();
    if (typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size[0], size[1]];
}

/**
 * A rating line, oldest left, with the area under it solid. The one figure here that does NOT
 * start at 0: a rating near 1500 drawn from 0 is a flat line, so the scale is the series' own
 * range, and the first, last and peak values are printed so the range is never implied. The area
 * fills to the plot's floor, which is the series' minimum, not 0, for the same reason.
 *
 * Drawn in the plot's own CSS pixels (measured), not a stretched viewBox: a stretched one needs
 * `vector-effect: non-scaling-stroke` to keep the stroke even, and under that Chrome lays the
 * dash pattern out in screen space, so the `pathLength="1"` the CSS draws the line with broke it
 * into dashes. In real pixels the stroke is even without it and `stroke-dashoffset` works.
 */
export function Sparkline({ series, label }: { series: readonly number[]; label: string }) {
  const [ref, w, h] = useSize<HTMLDivElement>();
  if (series.length < 2) return null;
  const lo = Math.min(...series);
  const hi = Math.max(...series);
  const span = hi - lo || 1;
  const n = series.length - 1;
  // 8px of air at the top so the stroke and the peak dot are never clipped
  const yf = (v: number): number => 8 / Math.max(h, 1) + (1 - (v - lo) / span) * (1 - 8 / Math.max(h, 1));
  const pts = series.map((v, i) => `${((i / n) * w).toFixed(1)},${(yf(v) * h).toFixed(1)}`);
  const line = `M${pts.join('L')}`;
  const area = `${line}L${w},${h}L0,${h}Z`;
  const pk = series.indexOf(hi);
  const dot = { '--wr-x': pk / n, '--wr-y': yf(hi) } as CSSProperties;
  const start = { '--wr-x': 0, '--wr-y': yf(series[0]) } as CSSProperties;
  // the dot that rides the line's tip while it draws: the same path, the same length fraction
  const rider = { offsetPath: `path('${line}')` } as CSSProperties;
  return (
    <div className="wr-spark">
      <div ref={ref} className="wr-spark-plot" role="img" aria-label={label}>
        {w > 0 && h > 0 && (
          <>
            <svg viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
              <path className="wr-spark-area" d={area} />
              <path className="wr-spark-line" d={line} pathLength={1} />
              {/* the head's trailing fade: three short dashes riding just behind the tip */}
              {TRAIL.map((l) => (
                <path key={l} className="wr-spark-trail" d={line} pathLength={1} style={{ '--wr-tl': l } as CSSProperties} />
              ))}
            </svg>
            <span className="wr-spark-dot wr-spark-start" style={start} aria-hidden="true" />
            <span className="wr-spark-dot wr-spark-pk" style={dot} aria-hidden="true" />
            <span className="wr-spark-rider" style={rider} aria-hidden="true" />
            <span className="wr-spark-peak ds-num" style={dot} aria-hidden="true">
              {fmtInt(hi)}
            </span>
          </>
        )}
      </div>
      <div className="wr-spark-ends ds-num" aria-hidden="true">
        <span>{fmtInt(series[0])}</span>
        <span>{fmtInt(series[series.length - 1])}</span>
      </div>
    </div>
  );
}

/** the trail behind the rating line's head, as fractions of the line, longest (and faintest) first */
const TRAIL = [0.16, 0.09, 0.04];

/** a head-to-head record as one bar, wins in full ink from the left and losses dimmed from the right */
export function HeadToHead({ wins, losses }: { wins: number; losses: number }) {
  const total = wins + losses;
  return (
    <div className="wr-h2h" aria-hidden="true">
      <span className="wr-h2h-bar">
        <span className="wr-h2h-w" style={share(wins, total)} />
        <span className="wr-h2h-l" style={share(losses, total)} />
      </span>
      <span className="wr-h2h-ends ds-num">
        <span>{fmtInt(wins)} W</span>
        <span>{fmtInt(losses)} L</span>
      </span>
    </div>
  );
}

const filledOf = (top: number): number => Math.max(1, Math.min(100, Math.round(top)));
/** a dot's place in the diagonal wave: its column plus its row */
const wave = (i: number): number => (i % 10) + Math.floor(i / 10);

/**
 * When this player's own dot lands, in ms from the card's start: after every other filled dot of
 * the wave (which fills at 600 + wave × 40), so it is the last. `Top N%` lands just after it.
 */
export function dotsBeat(top: number): number {
  const filled = filledOf(top);
  let last = 0;
  for (let i = 0; i < filled - 1; i++) last = Math.max(last, wave(i));
  return 600 + last * 40 + 380;
}

/**
 * A hundred drivers as a 10×10 grid of dots, this player's top slice filled from the first. The
 * last filled dot is this player (`me`): it lands on its own, at `me` ms, with a ring.
 */
export function DotGrid({ top, me, label }: { top: number; me: number; label: string }) {
  const filled = filledOf(top);
  return (
    <div className="wr-dots" role="img" aria-label={label} style={{ '--wr-me': me } as CSSProperties}>
      {Array.from({ length: 100 }, (_, i) => (
        <span key={i} className={i === filled - 1 ? 'on me' : i < filled ? 'on' : undefined} style={{ '--wr-t': wave(i) } as CSSProperties} />
      ))}
    </div>
  );
}
