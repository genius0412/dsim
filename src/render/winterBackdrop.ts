import type { Camera } from './camera';

/**
 * THE WINTER DRESSING ROUND A 2D BOARD (owner, 2026-12-26), shared by all three games: snow banked
 * against the board's outside corners, and in a wide enough side gutter two firs seen from above with
 * a string of lights between them.
 *
 * It is the BACKDROP and nothing else. It is painted before the game draws, so the board, its outline,
 * a robot pinned to a wall, a name label and everything a game keeps beside its board all go over it;
 * and nothing in it is on the board. Drawn once per layout and theme into a canvas that already holds
 * the backdrop's own colour, so a frame costs one copy where it used to cost one fill.
 *
 * A lazy chunk (`renderer.ts`), fetched only while the decor shows.
 */

interface Ink {
  snow: string;
  snowLow: string;
  snowEdge: string;
  boughs: readonly string[];
  cap: string;
  wire: string;
  bulb: string;
  glow: string | null;
}
const LIGHT: Ink = {
  snow: '#e9eef3',
  snowLow: '#d9e1e9',
  snowEdge: '#c3ced9',
  boughs: ['#48645a', '#567468', '#658577', '#769686'],
  cap: '#f7fafc',
  wire: '#8b949c',
  bulb: '#e0a562',
  glow: null,
};
const DARK: Ink = {
  snow: '#3b4652',
  snowLow: '#2f3841',
  snowEdge: '#4b5864',
  boughs: ['#23372f', '#2c4339', '#365045', '#416053'],
  cap: '#8595a3',
  wire: '#4a535c',
  bulb: '#e6b57c',
  glow: 'rgba(230,170,100,',
};

/** what a game keeps beside its board (boxes, read-outs, a robot's label) lies within this many
 * inches of it; the gutter pieces stay past it */
const FURNITURE = 17;
/** a gutter piece's own room: the fir's radius and some air */
const FIR_R = 10.5;
const GUTTER = FURNITURE + 2 * FIR_R + 5;

const rnd = (i: number): number => {
  let t = Math.imul(i + 1, 0x9e3779b1) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** snow banked round one outside corner, in inches with the board's corner at the origin and the
 * board itself in x < 0, y < 0 */
function drift(ctx: CanvasRenderingContext2D, seed: number, ink: Ink): void {
  // how deep the bank is, along one arm and then the other, tailing off to nothing
  const arm = (k: number): [number, number][] => {
    const len = 27 + rnd(seed + k) * 9;
    return [1, 0.84, 0.64, 0.42, 0.18].map((t, i) => [-len * t, i === 0 ? 0 : (1 - t * t) * 5.2 * (0.8 + rnd(seed + k + i + 1) * 0.35)]);
  };
  const outline = (grow: number): [number, number][] => [
    ...arm(10).map(([a, d]): [number, number] => [a, d * grow]),
    [4.7 * grow, 4.7 * grow],
    ...arm(20).reverse().map(([a, d]): [number, number] => [d * grow, a]),
  ];
  const trace = (pts: [number, number][]): void => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) {
      const [x, y] = pts[i], [nx, ny] = pts[i + 1];
      ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
    }
    ctx.lineTo(...pts[pts.length - 1]);
    ctx.lineTo(0, 0);
    ctx.closePath();
  };
  const all = outline(1);
  trace(all);
  ctx.fillStyle = ink.snowLow;
  ctx.fill();
  ctx.lineWidth = 0.35;
  ctx.strokeStyle = ink.snowEdge;
  ctx.stroke();
  trace(outline(0.68));
  ctx.fillStyle = ink.snow;
  ctx.fill();
}

/** a fir from straight above: rings of separate boughs, longest and darkest underneath. A bough is a
 * tapering leaf with a toothed edge, and its snow lies along the middle of it */
function fir(ctx: CanvasRenderingContext2D, x: number, y: number, R: number, seed: number, ink: Ink): void {
  ctx.save();
  ctx.translate(x, y);
  ink.boughs.forEach((color, i) => {
    const n = 11 - i * 2;
    const r = R * (1 - i * 0.24);
    const turn = i * 0.5 + rnd(seed + i);
    for (let k = 0; k < n; k++) {
      const q = seed + i * 50 + k * 5;
      const len = r * (0.88 + rnd(q) * 0.16);
      const w = (len * 2.5) / n;
      ctx.save();
      ctx.rotate(turn + ((k + (rnd(q + 1) - 0.5) * 0.3) / n) * Math.PI * 2);
      ctx.beginPath();
      ctx.moveTo(len, 0);
      for (const side of [1, -1]) {
        const teeth = [0.8, 0.6, 0.4];
        for (const t of side > 0 ? teeth : [...teeth].reverse()) {
          const h = w * (1 - t) * 1.25 + 0.2;
          const tip: [number, number] = [len * (t + 0.03), side * h], notch: [number, number] = [len * (t - 0.05), side * h * 0.62];
          if (side > 0) (ctx.lineTo(...tip), ctx.lineTo(...notch));
          else (ctx.lineTo(...notch), ctx.lineTo(...tip));
        }
        if (side > 0) (ctx.lineTo(0, w * 0.4), ctx.lineTo(0, -w * 0.4));
      }
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 0.18;
      ctx.strokeStyle = ink.boughs[0];
      ctx.stroke();
      if (rnd(q + 2) > 0.25) {
        const s0 = len * (0.5 + rnd(q + 3) * 0.12), s1 = len * 0.9, m = (s0 + s1) / 2, h = w * 0.2;
        ctx.beginPath();
        ctx.moveTo(s0, 0);
        ctx.quadraticCurveTo(m, h * 1.5, s1, 0);
        ctx.quadraticCurveTo(m, -h * 1.5, s0, 0);
        ctx.fillStyle = ink.cap;
        ctx.fill();
      }
      ctx.restore();
    }
  });
  ctx.fillStyle = ink.cap;
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.075, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** a string of lights laid from (x, y0) to (x, y1), bowing away from the board */
function lights(ctx: CanvasRenderingContext2D, x: number, y0: number, y1: number, out: number, ink: Ink): void {
  const spans = 3;
  const at = (t: number): [number, number] => {
    const f = (t * spans) % 1;
    return [x + out * 3.6 * 4 * f * (1 - f), y0 + (y1 - y0) * t];
  };
  const N = 60;
  ctx.beginPath();
  for (let i = 0; i <= N; i++) ctx.lineTo(...at(i / N));
  ctx.lineWidth = 0.38;
  ctx.strokeStyle = ink.wire;
  ctx.stroke();
  const n = Math.max(3, Math.round(Math.abs(y1 - y0) / 7.5));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const [px, py] = at(t);
    const side = i % 2 ? 1 : -1;
    const bx = px + side * 1.9;
    if (ink.glow) {
      const g = ctx.createRadialGradient(bx, py, 0, bx, py, 4.4);
      g.addColorStop(0, `${ink.glow}0.3)`);
      g.addColorStop(1, `${ink.glow}0)`);
      ctx.fillStyle = g;
      ctx.fillRect(bx - 4.4, py - 4.4, 8.8, 8.8);
    }
    ctx.fillStyle = ink.wire;
    ctx.fillRect(Math.min(px, px + side * 1.1), py - 0.42, 1.1, 0.84);
    ctx.fillStyle = ink.bulb;
    ctx.beginPath();
    ctx.ellipse(px + side * 1.95, py, 0.98, 0.76, 0, 0, 6.284);
    ctx.fill();
  }
}

let sheet: HTMLCanvasElement | null = null;
let sheetKey = '';

/**
 * Paint the backdrop with the dressing on it. `board` is the playing surface's half-size in field
 * inches; `roomy` is false where the HUD lives in the side gutters (touch and short screens), which
 * leaves only the drifts.
 */
export function drawWinterBackdrop(
  ctx: CanvasRenderingContext2D,
  cam: Camera,
  board: { halfX: number; halfY: number },
  roomy: boolean,
  dark: boolean,
  fill: string,
): void {
  const { width, height } = ctx.canvas;
  if (!width || !height) return;
  const key = [width, height, cam.dpr, cam.scale, cam.cx, cam.cy, cam.viewAngle, board.halfX, board.halfY, roomy, dark].join();
  if (key !== sheetKey || !sheet) {
    sheet ??= document.createElement('canvas');
    sheet.width = width;
    sheet.height = height;
    sheetKey = key;
    const c = sheet.getContext('2d')!;
    c.fillStyle = fill;
    c.fillRect(0, 0, width, height);
    // inches on the SCREEN, y up: the dressing looks the same from either alliance's side
    c.setTransform(cam.dpr * cam.scale, 0, 0, -cam.dpr * cam.scale, cam.dpr * cam.cx, cam.dpr * cam.cy);
    const cs = Math.abs(Math.cos(cam.viewAngle)), sn = Math.abs(Math.sin(cam.viewAngle));
    const hx = cs * board.halfX + sn * board.halfY, hy = sn * board.halfX + cs * board.halfY;
    const ink = dark ? DARK : LIGHT;
    let seed = 1;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        c.save();
        c.scale(sx, sy);
        c.translate(hx, hy);
        drift(c, (seed += 100), ink);
        c.restore();
      }
      if (!roomy || cam.cx / cam.scale - hx < GUTTER) continue;
      const x = sx * (hx + FURNITURE + FIR_R);
      const y = hy * 0.72;
      lights(c, x, -y + FIR_R * 0.7, y - FIR_R * 0.7, sx, ink);
      fir(c, x, y, FIR_R, seed + 7, ink);
      fir(c, x, -y, FIR_R * 0.88, seed + 13, ink);
    }
  }
  ctx.drawImage(sheet, 0, 0);
}
