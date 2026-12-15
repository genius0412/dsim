/**
 * THE FIELD MAT, as a poster texture: the FTC soft tiles the 3D field draws (`renderTiles.ts` in
 * `src/games/biobuzz/scene/`), at poster scale, in the card's own colour. It is the only pattern on
 * this page, and it is on the title and the summary alone (and the share image, which copies the
 * summary).
 *
 * The numbers are that file's, measured off the field CAD (am-2499 tiles); they are copied rather
 * than imported because the 3D scene is a lazy chunk of its own and this page must not pull it in:
 *   - joints every 23.502 in (a tile less one interlock), six tiles across;
 *   - a DOVETAIL interlock: flats 1.247 in long, 0.81 in apart across the joint, every 2.369 in,
 *     each tab head overhanging its neck (the flank leans back), fillets left out at this scale;
 *   - every junction an X (each run starts and ends on a 45° cut), and every run flips at its
 *     middle on another 45° cut, so a run is point-symmetric about its centre;
 *   - each tile a slightly different tone, darker only (`tileTone`: 0 to -8 %);
 *   - the joint a dark hairline over a softer shade, never anything lighter than the tile.
 *
 * Seams and tones are drawn as darkening (black at low alpha), so the mat takes the card's colour
 * and only deepens it. Widths are exaggerated: a real joint is 0.07 in, under a pixel here.
 *
 * The poster is a CROP of the field, `ACROSS` tiles wide: at six across (the whole field) a tile is
 * about 60 px on a phone and the interlock shrinks to a beaded line, which reads as a grid, not as
 * a field. Four across keeps every proportion of the tile and makes the tabs readable.
 */

/** tiles across the poster's width */
export const ACROSS = 4;

/** joint pitch, inches */
const L = 23.502;
const PERIOD = 2.369;
const FLAT = 1.247;
const A = 0.405;
/** how far a flat runs past its flank's centre: half a flat less a quarter period (the overhang) */
const E = FLAT / 2 - PERIOD / 4;
/** a flank's reach either side of its centre, the fillet included (`tileFlankGeometry().clear`) */
const CLEAR = E + 0.1247;

/** one run from junction to junction, in its own frame: `s` along it (0..L), `t` across */
function run(sigma: 1 | -1): [number, number][] {
  const mid = L / 2;
  const pts: [number, number][] = [
    [0, 0],
    [A, sigma * A],
  ];
  const lo = Math.ceil((A + CLEAR - mid) / (PERIOD / 2));
  const hi = Math.floor((L - A - CLEAR - mid) / (PERIOD / 2));
  for (let n = lo; n <= hi; n++) {
    const g = mid + (n * PERIOD) / 2;
    if (n === 0) {
      pts.push([mid - A, -sigma * A], [mid + A, sigma * A]);
      continue;
    }
    const f = n % 2 === 0 ? sigma : -sigma;
    pts.push([g + E, -f * A], [g - E, f * A]);
  }
  pts.push([L - A, -sigma * A], [L, 0]);
  return pts;
}

/** the 3D mat's per-tile hash, so the poster's tiles fall on the same tones */
function tRand(i: number): number {
  let t = (i * 0x9e3779b1) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/**
 * Draw the mat over whatever is on `ctx`: `ACROSS` tiles across `w`, rows hung from the bottom edge so the
 * card and the share image both end on a whole joint.
 */
export function drawMat(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const px = w / ACROSS / L;
  const cols = ACROSS;
  const rows = Math.ceil(h / (w / ACROSS)) + 1;
  const y0 = h - rows * L * px;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  ctx.clip();
  // the tiles' tones, darker only
  ctx.fillStyle = 'black';
  for (let iy = 0; iy < rows; iy++)
    for (let ix = 0; ix < cols; ix++) {
      ctx.globalAlpha = 0.11 * tRand(ix * 131 + iy * 7919 + 17);
      ctx.fillRect(ix * L * px, y0 + iy * L * px, L * px, L * px);
    }
  // the joints: x runs (constant y) lean one way, y runs the other, which makes each junction an X
  const along = run(-1);
  const down = run(1);
  const path = new Path2D();
  for (let iy = 0; iy <= rows; iy++)
    for (let ix = 0; ix < cols; ix++) {
      const ox = ix * L;
      const oy = iy * L;
      along.forEach(([s, t], k) => (k ? path.lineTo : path.moveTo).call(path, (ox + s) * px, y0 + (oy + t) * px));
    }
  for (let ix = 1; ix < cols; ix++)
    for (let iy = 0; iy < rows; iy++) {
      const ox = ix * L;
      const oy = iy * L;
      down.forEach(([s, t], k) => (k ? path.lineTo : path.moveTo).call(path, (ox + t) * px, y0 + (oy + s) * px));
    }
  ctx.strokeStyle = 'black';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = 0.12;
  ctx.lineWidth = Math.max(2, w * 0.0065);
  ctx.stroke(path);
  ctx.globalAlpha = 0.34;
  ctx.lineWidth = Math.max(1, w * 0.002);
  ctx.stroke(path);
  ctx.restore();
}
