import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { rangeFill } from '../../ui/rangeFill';
import { parseHex } from '../partColors';
import { COPY } from './copy';
import { Shell } from './LibraryDialogs';

/**
 * THE PARTS' COLOUR (Model step, Select parts, Color): an HSV wheel (hue round it, saturation out from the centre),
 * a brightness slider and a hex field, all one colour. Apply hands back `#rrggbb` (sRGB).
 */

type Hsv = { h: number; s: number; v: number };

/** HSV to three 0..255 channels, written into `out` (the wheel calls it once a pixel) */
function hsvInto(h: number, s: number, v: number, out: [number, number, number]): void {
  for (let i = 0; i < 3; i++) {
    const k = ((i === 0 ? 5 : i === 1 ? 3 : 1) + h / 60) % 6;
    out[i] = Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255);
  }
}

function hsvToHex({ h, s, v }: Hsv): string {
  const c: [number, number, number] = [0, 0, 0];
  hsvInto(h, s, v, c);
  return `#${c.map((x) => x.toString(16).padStart(2, '0')).join('')}`;
}

/** `keep`: the hue of a grey, and the saturation of black, which have none of their own */
function hexToHsv(hex: string, keep: Hsv = { h: 0, s: 0, v: 0 }): Hsv {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const v = Math.max(r, g, b);
  const d = v - Math.min(r, g, b);
  if (!v) return { ...keep, v };
  if (!d) return { h: keep.h, s: 0, v };
  const h = v === r ? (g - b) / d : v === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (60 * h + 360) % 360, s: d / v, v };
}

function Wheel({ hsv, onPick }: { hsv: Hsv; onPick: (h: number, s: number) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const dragging = useRef(false);
  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    // drawn at its size on the page, which the CSS sets
    const px = Math.max(1, Math.round((c.clientWidth || 200) * Math.min(2, window.devicePixelRatio || 1)));
    if (c.width !== px) c.width = c.height = px;
    const R = px / 2;
    const img = ctx.createImageData(px, px);
    const rgb: [number, number, number] = [0, 0, 0];
    for (let y = 0, i = 0; y < px; y++) {
      for (let x = 0; x < px; x++, i += 4) {
        const dx = x + 0.5 - R;
        const dy = y + 0.5 - R;
        const r = Math.hypot(dx, dy);
        if (r > R) continue;
        hsvInto(((Math.atan2(-dy, dx) * 180) / Math.PI + 360) % 360, Math.min(1, r / R), hsv.v, rgb);
        img.data[i] = rgb[0];
        img.data[i + 1] = rgb[1];
        img.data[i + 2] = rgb[2];
        img.data[i + 3] = Math.round(255 * Math.min(1, R - r));
      }
    }
    ctx.putImageData(img, 0, 0);
  }, [hsv.v]);

  const pick = (e: PointerEvent<HTMLCanvasElement>): void => {
    const r = e.currentTarget.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    onPick(((Math.atan2(-dy, dx) * 180) / Math.PI + 360) % 360, Math.min(1, Math.hypot(dx, dy) / (r.width / 2)));
  };
  const onKey = (e: KeyboardEvent<HTMLCanvasElement>): void => {
    const step = e.shiftKey ? 15 : 5;
    let { h, s } = hsv;
    if (e.key === 'ArrowLeft') h = (h + 360 - step) % 360;
    else if (e.key === 'ArrowRight') h = (h + step) % 360;
    else if (e.key === 'ArrowUp') s = Math.min(1, s + step / 100);
    else if (e.key === 'ArrowDown') s = Math.max(0, s - step / 100);
    else return;
    e.preventDefault();
    onPick(h, s);
  };
  const a = (hsv.h * Math.PI) / 180;
  const at = { ['--ri-x' as string]: `${50 + 50 * hsv.s * Math.cos(a)}%`, ['--ri-y' as string]: `${50 - 50 * hsv.s * Math.sin(a)}%` } as CSSProperties;
  return (
    <div className="ds-import-wheel">
      <canvas
        ref={ref}
        tabIndex={0}
        role="slider"
        aria-label={COPY.colorWheel}
        aria-valuemin={0}
        aria-valuemax={360}
        aria-valuenow={Math.round(hsv.h)}
        aria-valuetext={COPY.colorWheelValue(Math.round(hsv.h), Math.round(hsv.s * 100))}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          dragging.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          pick(e);
        }}
        onPointerMove={(e) => {
          if (dragging.current) pick(e);
        }}
        onPointerUp={() => {
          dragging.current = false;
        }}
        onPointerCancel={() => {
          dragging.current = false;
        }}
        onKeyDown={onKey}
      />
      <span className="ds-import-wheel-at" style={at} aria-hidden="true" />
    </div>
  );
}

export function ColorDialog({
  title,
  initial,
  canReset,
  full,
  onApply,
  onReset,
  onClose,
}: {
  title: string;
  /** the first selected part's colour now, `#rrggbb` */
  initial: string;
  /** some of the selection has a colour of the player's */
  canReset: boolean;
  /** why `hex` cannot be given (one colour too many); null: it can */
  full: (hex: string) => string | null;
  onApply: (hex: string) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(initial));
  // the field's own text while it is being typed in; else it follows the wheel and the slider
  const [text, setText] = useState<string | null>(null);
  const hex = hsvToHex(hsv);
  const bad = text !== null && !parseHex(text);
  const why = full(hex);
  const apply = (): void => {
    if (!bad && !why) onApply(hex);
  };
  const swatch = (c: string): CSSProperties => ({ ['--ri-swatch' as string]: c }) as CSSProperties;
  const pct = Math.round(hsv.v * 100);
  return (
    <Shell
      title={title}
      onClose={onClose}
      actions={
        <>
          {canReset ? (
            <button type="button" className="ds-btn ghost" onClick={onReset}>
              {COPY.colorReset}
            </button>
          ) : null}
          <button type="button" className="ds-btn ghost" data-padnav-back onClick={onClose}>
            {COPY.cancel}
          </button>
          <button type="button" className="ds-btn primary" disabled={bad || !!why} onClick={apply}>
            {COPY.colorApply}
          </button>
        </>
      }
    >
      <Wheel hsv={hsv} onPick={(h, s) => setHsv((c) => ({ ...c, h, s }))} />
      <label className="ds-field">
        <span className="cap">
          {COPY.colorBrightness} <span className="val">{pct}%</span>
        </span>
        <input
          className="ds-range"
          type="range"
          min={0}
          max={100}
          step={1}
          value={pct}
          style={rangeFill(pct, 0, 100)}
          onChange={(e) => setHsv((c) => ({ ...c, v: Number(e.target.value) / 100 }))}
        />
      </label>
      <div className="ds-import-colorrow">
        <label className="ds-field">
          <span className="cap">{COPY.colorHex}</span>
          <input
            className="ds-input"
            type="text"
            maxLength={7}
            spellCheck={false}
            autoComplete="off"
            aria-invalid={bad}
            value={text ?? hex}
            onBlur={() => setText(null)}
            onChange={(e) => {
              setText(e.target.value);
              const h = parseHex(e.target.value);
              if (h) setHsv((c) => hexToHsv(h, c));
            }}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              apply();
            }}
          />
        </label>
        <div className="ds-import-swatches" aria-hidden="true">
          <span className="ds-import-swatch" style={swatch(initial)} title={COPY.colorWas} />
          <span className="ds-import-swatch" style={swatch(hex)} title={COPY.colorNew} />
        </div>
      </div>
      {why ? (
        <p className="ds-hint" role="status">
          {why}
        </p>
      ) : null}
    </Shell>
  );
}
