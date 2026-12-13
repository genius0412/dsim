import type { WrappedData } from '../../wrapped';
import { headlines } from './format';

/**
 * THE SHARE IMAGE: the summary card as a 1080×1350 PNG (4:5, the portrait size the big feeds show
 * uncropped).
 *
 * Light on dark in EITHER theme: an image leaves the app, so it does not follow the viewer's
 * theme, and its ground is the stage the results screen uses. Every colour is a CATEGORY 3 token
 * (`--ds-stage-bg`, `--ds-on-field*`), read off the document at draw time, never written here as
 * hex. The faces are the app's own (`--ds-font-ui`, `--ds-font-mono`), loaded before the first
 * glyph is drawn, or the canvas silently falls back to a system face.
 *
 * The DSIM mark is the `<Logo>` the summary card draws, serialised, so the image cannot drift from
 * the component.
 */

export const SHARE_W = 1080;
export const SHARE_H = 1350;
export const SHARE_FILENAME = 'dsim-wrapped-2026.png';

const token = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

async function logoImage(svg: SVGSVGElement | null): Promise<HTMLImageElement | null> {
  if (!svg) return null;
  // at the size it is drawn, so no browser rasterises the 32px card copy and scales it up
  const copy = svg.cloneNode(true) as SVGSVGElement;
  copy.setAttribute('width', '176');
  copy.setAttribute('height', '176');
  const markup = new XMLSerializer().serializeToString(copy);
  // a data URL, so there is no object URL to revoke (`saveBlob` is the one place that does)
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
    await img.decode();
    return img;
  } catch {
    return null;
  }
}

/** shrink `size` until `text` fits `max` px wide in `font(size)` */
function fit(ctx: CanvasRenderingContext2D, text: string, font: (px: number) => string, size: number, max: number): number {
  let px = size;
  ctx.font = font(px);
  while (px > 12 && ctx.measureText(text).width > max) {
    px -= 2;
    ctx.font = font(px);
  }
  return px;
}

export async function drawShareImage(d: WrappedData, logo: SVGSVGElement | null): Promise<Blob> {
  const ui = token('--ds-font-ui');
  const mono = token('--ds-font-mono');
  const bg = token('--ds-stage-bg');
  const ink = token('--ds-on-field');
  const dim = token('--ds-on-field-dim');
  const accent = token('--ds-on-field-accent');

  await document.fonts.ready;
  await Promise.all([
    document.fonts.load(`800 96px ${ui}`),
    document.fonts.load(`700 96px ${mono}`),
    document.fonts.load(`500 28px ${mono}`),
  ]).catch(() => undefined);
  const mark = await logoImage(logo);

  const canvas = document.createElement('canvas');
  canvas.width = SHARE_W;
  canvas.height = SHARE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no 2D context');

  const M = 96; // outer margin
  const W = SHARE_W - 2 * M;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, SHARE_W, SHARE_H);
  ctx.textBaseline = 'alphabetic';
  const caps = (px: number): string => `500 ${px}px ${mono}`;
  const spaced = (text: string, x: number, y: number, align: CanvasTextAlign = 'left'): void => {
    ctx.textAlign = align;
    // letter-spacing on a canvas is not everywhere yet; the property is ignored where it is missing
    (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '3px';
    ctx.fillText(text.toUpperCase(), x, y);
    (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '0px';
  };

  // the mark and the wordmark, the year at the right
  const markSize = 88;
  if (mark) ctx.drawImage(mark, M, M, markSize, markSize);
  ctx.fillStyle = ink;
  ctx.font = `800 72px ${ui}`;
  ctx.textAlign = 'left';
  ctx.fillText('DSIM', M + (mark ? markSize + 28 : 0), M + 68);
  ctx.fillStyle = accent;
  ctx.font = `700 72px ${mono}`;
  ctx.textAlign = 'right';
  ctx.fillText(String(d.year), M + W, M + 68);

  // the player
  let y = M + markSize + 150;
  ctx.fillStyle = dim;
  ctx.font = caps(28);
  spaced('Wrapped', M, y);
  y += 96;
  ctx.fillStyle = ink;
  const namePx = fit(ctx, d.handle, (px) => `800 ${px}px ${ui}`, 88, W);
  ctx.font = `800 ${namePx}px ${ui}`;
  ctx.textAlign = 'left';
  ctx.fillText(d.handle, M, y);
  if (d.username) {
    y += 56;
    ctx.fillStyle = dim;
    ctx.font = `500 36px ${mono}`;
    ctx.fillText(`@${d.username}`, M, y);
  }

  // the values, two columns, a hairline above each row
  const items = headlines(d);
  const colW = (W - 48) / 2;
  const rowH = 172;
  const top = SHARE_H - M - 96 - Math.ceil(items.length / 2) * rowH;
  items.forEach((it, i) => {
    const x = M + (i % 2) * (colW + 48);
    const ry = top + Math.floor(i / 2) * rowH;
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = dim;
    ctx.fillRect(x, ry, colW, 2);
    ctx.globalAlpha = 1;
    ctx.fillStyle = dim;
    ctx.font = caps(24);
    spaced(it.label, x, ry + 52);
    ctx.fillStyle = ink;
    const px = fit(ctx, it.value, (p) => `700 ${p}px ${mono}`, 76, colW);
    ctx.font = `700 ${px}px ${mono}`;
    ctx.textAlign = 'left';
    ctx.fillText(it.value, x, ry + 132);
  });

  // the address
  ctx.fillStyle = dim;
  ctx.font = `500 30px ${mono}`;
  ctx.textAlign = 'left';
  ctx.fillText('playdsim.com', M, SHARE_H - M + 8);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob returned nothing'))), 'image/png'),
  );
}


/** can this browser share an image FILE (not only a link)? */
export function canShareFiles(): boolean {
  try {
    if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') return false;
    return navigator.canShare({ files: [new File([new Uint8Array(1)], SHARE_FILENAME, { type: 'image/png' })] });
  } catch {
    return false;
  }
}
