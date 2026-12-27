/**
 * THE GRAIN: one noise tile, drawn ONCE on a canvas the first time it is asked for and reused for
 * the life of the page. The cards tile it as a plain background image (`--wr-grain`, set on the
 * stage at runtime; `wrapped.css` declares it `none` until then), and the share image tiles the
 * same canvas, so the poster and the PNG carry the same texture. It is never animated and never a
 * filter: the research's one rule for grain that stays cheap on a phone.
 *
 * Specks are light and dark at a few percent alpha, so the one tile reads on every card's fill.
 * Seeded, so it is the same tile on every load.
 */

export const GRAIN_PX = 128;

let tile: HTMLCanvasElement | null = null;
let url = '';

export function grainCanvas(): HTMLCanvasElement | null {
  if (tile) return tile;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = GRAIN_PX;
  c.height = GRAIN_PX;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const img = ctx.createImageData(GRAIN_PX, GRAIN_PX);
  let s = 0x2f6b1d5;
  for (let i = 0; i < img.data.length; i += 4) {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    const r = (s >>> 0) / 4294967296;
    const v = r < 0.5 ? 0 : 255;
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = Math.round(Math.abs(r - 0.5) * 2 * 20);
  }
  ctx.putImageData(img, 0, 0);
  tile = c;
  return c;
}

/** the tile as a CSS `url()`, for `--wr-grain` */
export function grainUrl(): string {
  if (url) return url;
  const c = grainCanvas();
  url = c ? `url(${c.toDataURL('image/png')})` : 'none';
  return url;
}
