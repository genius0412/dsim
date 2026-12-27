import { BB_TILE_SEAMS } from '../../games/biobuzz/config';
import { tileOutline, tileTone, TILE_JOINT, TILE_JOINT_SHADE, TILE_JOINT_SHADE_W, TILE_JOINT_W, TILE_MAT, TILE_VOID } from '../../games/biobuzz/scene/renderTiles';

/**
 * THE FIELD MAT, as a poster texture: a crop of EXACTLY the mat the BIOBUZZ 3D field paints
 * (`buildFloorTexture` in `renderField.ts`, geometry and colours from `renderTiles.ts`), tinted into
 * the card's colour. Nothing here re-derives the tile: each of the 36 tiles is its own `tileOutline`
 * polygon in its own `tileTone`, the joint is the same dark hairline over the same softer shade
 * (`TILE_JOINT*`), and what is not tile inside the wall is `TILE_VOID`, in the same order the 3D
 * painter uses, in the same orientation (`toTex`: +x right, +y up).
 *
 * THE CROP: the field's whole depth fills the poster's height, centred across; so the top and bottom
 * edges of the poster ARE the field's perimeter (the straight cut with its socket notches), and the
 * sides cut through tiles, with no seam drawn where the field has none.
 *
 * THE TINT: the grey mat is painted first, then every pixel becomes black at `1 - grey / TILE_MAT`,
 * so a full-tone tile leaves the card's colour untouched and a joint deepens it by exactly the ratio
 * it darkens the grey mat. The 3D field's look, multiplied into the poster.
 *
 * THE LINE WEIGHT is the 3D one in inches, scaled up only when the hairline would fall under one
 * pixel of the canvas (`lineScale`), both strokes by the same factor.
 */

const lo = BB_TILE_SEAMS[0];
const hi = BB_TILE_SEAMS[BB_TILE_SEAMS.length - 1];
const N = BB_TILE_SEAMS.length - 1;
const grey = (hex: string): number => parseInt(hex.slice(1, 3), 16);

/** how much the joint strokes are thickened at this pixels-per-inch (1 = the 3D weight) */
export const lineScale = (pxPerIn: number): number => Math.max(1, 1 / (TILE_JOINT_W * pxPerIn));

/** paint the grey mat, exactly as the 3D texture does, onto `ctx` (`w` x `h`, the field's depth across `h`) */
export function paintGreyMat(ctx: CanvasRenderingContext2D, w: number, h: number): number {
  const s = h / (hi - lo);
  const x0 = -w / (2 * s);
  const at = (x: number, y: number): [number, number] => [(x - x0) * s, (hi - y) * s];
  const trace = (pts: readonly [number, number][]): void => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => {
      const [px, py] = at(x, y);
      if (i) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    });
    ctx.closePath();
  };
  ctx.fillStyle = TILE_VOID;
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  ctx.clip();
  const outlines: [number, number][][] = [];
  for (let iy = 0; iy < N; iy++)
    for (let ix = 0; ix < N; ix++) {
      const o = tileOutline(ix, iy);
      outlines.push(o);
      ctx.fillStyle = tileTone(ix, iy);
      trace(o);
      ctx.fill();
    }
  const k = lineScale(s);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = TILE_JOINT_SHADE;
  ctx.lineWidth = TILE_JOINT_SHADE_W * s * k;
  for (const o of outlines) {
    trace(o);
    ctx.stroke();
  }
  ctx.strokeStyle = TILE_JOINT;
  ctx.lineWidth = TILE_JOINT_W * s * k;
  for (const o of outlines) {
    trace(o);
    ctx.stroke();
  }
  ctx.restore();
  return k;
}

/** draw the mat over whatever is on `ctx`, as darkening only: the poster's own colour, deepened where the grey mat is darker than a tile */
export function drawMat(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (!g) return;
  paintGreyMat(g, w, h);
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  const top = grey(TILE_MAT);
  for (let i = 0; i < d.length; i += 4) {
    const a = 1 - d[i] / top;
    d[i] = 0;
    d[i + 1] = 0;
    d[i + 2] = 0;
    d[i + 3] = a > 0 ? Math.round(a * 255) : 0;
  }
  g.putImageData(img, 0, 0);
  ctx.drawImage(c, 0, 0);
}
