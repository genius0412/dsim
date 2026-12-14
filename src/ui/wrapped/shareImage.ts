import type { WrappedData } from '../../wrapped';
import { gameSplit, headlines } from './format';
import { grainCanvas } from './grain';
import { BLOBS } from './motion';

/**
 * THE SHARE IMAGE: the summary poster as a 1080×1350 PNG (4:5, the portrait size the big feeds show
 * uncropped).
 *
 * The same composition as the summary card (`SummaryPoster` in `Wrapped.tsx`): the brand-green
 * field with the FTC tile seams, the DSIM mark, the year set enormous inside the margins, the player, the headline values in a two-column grid under heavy rules, a strip of the
 * year's games in their colours, and the address. An image leaves the app, so it does not follow
 * the viewer's theme: every colour is a CATEGORY 2 poster token (`--ds-wr-pitch*`,
 * `--ds-wr-<game>`), read off the document at draw time, never written here as hex. The dimmed
 * ink is the ink at 80% over the field, the same composite the card's `--wr-dim` is and the one
 * `contrast.mjs` checks. The faces are the app's own (`--ds-font-ui`, `--ds-font-mono`), loaded
 * before the first glyph is drawn, or the canvas silently falls back to a system face.
 *
 * The DSIM mark is the `<Logo>` the summary card draws, serialised, so the image cannot drift from
 * the component. The depth is the card's too: its soft shapes at rest (`BLOBS.summary`, the same
 * table `Depth` places them from, each the highlight at 20% falling to nothing at its edge) and the
 * one grain tile (`grain.ts`). The summary card stops every loop once it has assembled, so what is
 * on screen is what this draws.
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
  const fill = token('--ds-wr-pitch');
  const ink = token('--ds-wr-pitch-ink');
  const hi = token('--ds-wr-pitch-hi');
  const gameFill = (g: string): string => token(`--ds-wr-${g}`);

  await document.fonts.ready;
  await Promise.all([
    document.fonts.load(`800 96px ${ui}`),
    document.fonts.load(`700 400px ${mono}`),
    document.fonts.load(`600 28px ${mono}`),
  ]).catch(() => undefined);
  const mark = await logoImage(logo);

  const canvas = document.createElement('canvas');
  canvas.width = SHARE_W;
  canvas.height = SHARE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no 2D context');
  const spacing = (px: number): void => {
    // letter-spacing on a canvas is not everywhere yet; the property is ignored where it is missing
    (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${px}px`;
  };
  /** the card's `--wr-dim`: the ink at 80% over the field */
  const dim = (): void => {
    ctx.fillStyle = ink;
    ctx.globalAlpha = 0.8;
  };
  const solid = (c: string): void => {
    ctx.fillStyle = c;
    ctx.globalAlpha = 1;
  };

  const M = 88; // outer margin
  const W = SHARE_W - 2 * M;

  // the field, and the mat's seams: six tiles across, the field running off the top
  solid(fill);
  ctx.fillRect(0, 0, SHARE_W, SHARE_H);
  const tile = SHARE_W / 6;
  ctx.fillStyle = ink;
  ctx.globalAlpha = 0.12;
  for (let x = 0; x <= SHARE_W; x += tile) ctx.fillRect(Math.round(x), 0, 2, SHARE_H);
  for (let y = SHARE_H; y >= 0; y -= tile) ctx.fillRect(0, Math.round(y) - 2, SHARE_W, 2);
  // the soft shapes: rings of a little alpha each, so the stack falls off linearly like the card's gradient
  const u = SHARE_W / 36;
  ctx.fillStyle = hi;
  for (const [bx, by, bs] of BLOBS.summary) {
    const r = (bs * u) / 2;
    for (let k = 0; k < 20; k++) {
      ctx.globalAlpha = 0.2 / 20;
      ctx.beginPath();
      ctx.arc((bx / 100) * SHARE_W, (by / 100) * SHARE_H, r * (1 - k / 20), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  const grain = grainCanvas();
  const pattern = grain && ctx.createPattern(grain, 'repeat');
  if (pattern) {
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, SHARE_W, SHARE_H);
  }
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  // the mark and the wordmark; the label at the right
  const markSize = 88;
  if (mark) ctx.drawImage(mark, M, M, markSize, markSize);
  solid(ink);
  ctx.font = `800 64px ${ui}`;
  ctx.fillText('DSIM', M + (mark ? markSize + 24 : 0), M + 66);
  dim();
  ctx.font = `600 26px ${mono}`;
  spacing(4);
  ctx.textAlign = 'right';
  ctx.fillText('WRAPPED', M + W, M + 58);
  ctx.textAlign = 'left';
  spacing(0);

  // the year, enormous, whole inside the margins
  solid(hi);
  spacing(-20);
  const yearPx = fit(ctx, String(d.year), (px) => `700 ${px}px ${mono}`, 420, W);
  ctx.font = `700 ${yearPx}px ${mono}`;
  ctx.fillText(String(d.year), M - 8, 520);
  spacing(0);

  // the values, two columns under heavy rules, sitting on the strip and the address
  const items = headlines(d);
  const gap = 48;
  const colW = (W - gap) / 2;
  const rowH = 120;
  const foot = SHARE_H - M; // the address's baseline
  const stripY = foot - 72;
  const gridTop = stripY - 40 - Math.ceil(items.length / 2) * rowH;

  // the player, over the grid
  let y = gridTop - 72;
  if (d.username) {
    dim();
    ctx.font = `600 34px ${mono}`;
    ctx.fillText(`@${d.username}`, M, y);
    y -= 60;
  }
  solid(ink);
  const namePx = fit(ctx, d.handle, (px) => `800 ${px}px ${ui}`, 80, W);
  ctx.font = `800 ${namePx}px ${ui}`;
  ctx.fillText(d.handle, M, y);

  items.forEach((it, i) => {
    const x = M + (i % 2) * (colW + gap);
    const ry = gridTop + Math.floor(i / 2) * rowH;
    solid(ink);
    ctx.fillRect(x, ry, colW, 4);
    dim();
    ctx.font = `600 22px ${mono}`;
    spacing(3);
    ctx.fillText(it.label.toUpperCase(), x, ry + 44);
    spacing(0);
    solid(ink);
    const px = fit(ctx, it.value, (p) => `700 ${p}px ${mono}`, 60, colW);
    ctx.font = `700 ${px}px ${mono}`;
    ctx.fillText(it.value, x, ry + 100);
  });

  // the year's games, in their colours, by matches
  const split = gameSplit(d);
  const total = split.reduce((n, g) => n + g.matches, 0);
  if (total > 0) {
    let x = M;
    for (const g of split) {
      const w = (g.matches / total) * W;
      solid(gameFill(g.game));
      ctx.fillRect(Math.round(x), stripY, Math.max(4, Math.round(w)), 20);
      x += w;
    }
  }

  // the address
  dim();
  ctx.font = `600 28px ${mono}`;
  spacing(4);
  ctx.fillText('playdsim.com', M, foot);
  spacing(0);
  ctx.globalAlpha = 1;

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
