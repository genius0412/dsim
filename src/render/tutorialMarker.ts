import type { TutorialTarget } from '../tutorial/types';

/**
 * THE TUTORIAL'S ON-FIELD MARKER: where the current step wants the player, drawn on the thing
 * itself in both views (`Renderer.setTutorialTarget`).
 *
 * A ring or a zone outline, the plain name of the place, a bobbing pointer above it and a dotted
 * line from the robot. Game-agnostic: it reads a `TutorialTarget` and nothing else, so any
 * game's tutorial gets it by naming a target.
 *
 * The ground of everything here is the CANVAS, which is dark in both themes (CLAUDE.md, theming
 * category 3), so the ink is fixed and does not theme.
 */
const INK = '#8CF6C9';
const INK_SOFT = 'rgba(140, 246, 201, 0.16)';
const SHADE = 'rgba(8, 12, 16, 0.86)';

/** one live query for the whole module: this is read several times a frame */
const REDUCED = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
const reduced = (): boolean => REDUCED?.matches ?? false;

/** 0..1..0 once a second; still under reduced motion */
const pulse = (tMs: number): number => (reduced() ? 0.5 : 0.5 - 0.5 * Math.cos((tMs / 1000) * Math.PI * 2));

const centre = (t: TutorialTarget): { x: number; y: number } =>
  t.kind === 'spot' ? { x: t.x, y: t.y } : { x: (t.x0 + t.x1) / 2, y: (t.y0 + t.y1) / 2 };

/** the zone's outline, grown so a 2-in tape strip still reads as a place to drive to */
const ZONE_PAD = 3;

/**
 * THE 2D VIEW. The context carries the field camera's transform (inches, y up, rotated by
 * `viewAngle`), so shapes are drawn in field inches and text is un-rotated the way the driver
 * labels are.
 */
export function drawTutorialMarker2D(
  ctx: CanvasRenderingContext2D,
  t: TutorialTarget,
  robot: { x: number; y: number } | null,
  viewAngle: number,
  tMs: number,
): void {
  const p = pulse(tMs);
  const c = centre(t);
  ctx.save();
  ctx.lineJoin = 'round';
  // the line from the robot, so the eye is led across the field instead of searching it
  if (robot) {
    const dx = c.x - robot.x;
    const dy = c.y - robot.y;
    const d = Math.hypot(dx, dy);
    if (d > 20) {
      ctx.strokeStyle = INK;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 0.9;
      ctx.setLineDash([0.1, 4]);
      ctx.lineCap = 'round';
      ctx.lineDashOffset = reduced() ? 0 : -(tMs / 90) % 4.1;
      ctx.beginPath();
      ctx.moveTo(robot.x + (dx / d) * 11, robot.y + (dy / d) * 11);
      ctx.lineTo(c.x, c.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
  }
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK_SOFT;
  let top: number;
  if (t.kind === 'spot') {
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.globalAlpha = 1 - p;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r + 1 + p * 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    top = t.r;
  } else {
    const x = Math.min(t.x0, t.x1) - ZONE_PAD;
    const y = Math.min(t.y0, t.y1) - ZONE_PAD;
    const w = Math.abs(t.x1 - t.x0) + ZONE_PAD * 2;
    const h = Math.abs(t.y1 - t.y0) + ZONE_PAD * 2;
    ctx.globalAlpha = 0.6 + 0.4 * p;
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1.1;
    ctx.setLineDash([3, 2]);
    ctx.lineDashOffset = reduced() ? 0 : -(tMs / 120) % 5;
    ctx.strokeRect(x, y, w, h);
    ctx.setLineDash([]);
    top = Math.max(w, h) / 2;
  }
  // the label and the pointer, upright whatever the view angle
  ctx.translate(c.x, c.y);
  ctx.rotate(-viewAngle);
  ctx.scale(1, -1);
  const bob = reduced() ? 0 : p * 2.5;
  const ly = -Math.min(top, 14) - 5;
  ctx.font = '700 4.6px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = SHADE;
  ctx.strokeText(t.label, 0, ly);
  ctx.fillStyle = INK;
  ctx.fillText(t.label, 0, ly);
  ctx.beginPath();
  ctx.moveTo(0, ly - 6 + bob);
  ctx.lineTo(-3, ly - 11 + bob);
  ctx.lineTo(3, ly - 11 + bob);
  ctx.closePath();
  ctx.strokeStyle = SHADE;
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.fill();
  ctx.restore();
}

type Project = (x: number, y: number, z: number, out: { x: number; y: number; visible: boolean }) => void;

const RING_N = 28;

/**
 * THE 3D VIEW: the same marker laid on the tiles through the scene's own camera. A perspective
 * camera is not an affine map, so every point of the ring is projected by itself; CSS pixels.
 */
export function drawTutorialMarker3D(
  ctx: CanvasRenderingContext2D,
  t: TutorialTarget,
  robot: { x: number; y: number } | null,
  project: Project,
  out: { x: number; y: number; visible: boolean },
  tMs: number,
): void {
  const p = pulse(tMs);
  const c = centre(t);
  const Z = 0.6;
  // the shape's own top edge ON SCREEN, which is where the label stands. Projecting a point
  // above the centre is wrong for a top-down camera: height does not move it, so the label
  // landed on the target and the pointer on the robot (measured on the phone's overhead shot).
  let topY = Infinity;
  let sumX = 0;
  let nX = 0;
  /** trace a closed loop of field points; false when any of it is off camera. The label's
   *  anchor is taken only from a loop that was traced whole: a partial one put the label over
   *  the arc that happened to be visited first. */
  const loop = (pts: readonly (readonly [number, number])[], measure = false): boolean => {
    ctx.beginPath();
    let ty = Infinity;
    let sx = 0;
    for (let i = 0; i < pts.length; i++) {
      project(pts[i][0], pts[i][1], Z, out);
      if (!out.visible) return false;
      ty = Math.min(ty, out.y);
      sx += out.x;
      if (i === 0) ctx.moveTo(out.x, out.y);
      else ctx.lineTo(out.x, out.y);
    }
    ctx.closePath();
    if (measure) {
      topY = ty;
      sumX = sx;
      nX = pts.length;
    }
    return true;
  };
  const ring = (r: number): [number, number][] =>
    Array.from({ length: RING_N }, (_, i) => {
      const a = (i / RING_N) * Math.PI * 2;
      return [c.x + Math.cos(a) * r, c.y + Math.sin(a) * r] as [number, number];
    });
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (robot) {
    const dx = c.x - robot.x;
    const dy = c.y - robot.y;
    const d = Math.hypot(dx, dy);
    if (d > 20) {
      ctx.fillStyle = INK;
      ctx.globalAlpha = 0.7;
      const step = 5;
      const off = reduced() ? 0 : ((tMs / 120) % step);
      for (let s = 12 + off; s < d - 2; s += step) {
        project(robot.x + (dx / d) * s, robot.y + (dy / d) * s, Z, out);
        if (!out.visible) continue;
        ctx.beginPath();
        ctx.arc(out.x, out.y, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK_SOFT;
  if (t.kind === 'spot') {
    if (loop(ring(t.r), true)) {
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.globalAlpha = 1 - p;
    if (loop(ring(t.r + 1 + p * 5))) {
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  } else {
    const x0 = Math.min(t.x0, t.x1) - ZONE_PAD;
    const x1 = Math.max(t.x0, t.x1) + ZONE_PAD;
    const y0 = Math.min(t.y0, t.y1) - ZONE_PAD;
    const y1 = Math.max(t.y0, t.y1) + ZONE_PAD;
    if (loop([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], true)) {
      ctx.globalAlpha = 0.6 + 0.4 * p;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 7]);
      ctx.lineDashOffset = reduced() ? 0 : -(tMs / 40) % 17;
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  // a shape that crosses the edge of the view is not drawn; the label still marks its centre
  if (nX === 0) {
    project(c.x, c.y, Z, out);
    if (out.visible) {
      topY = out.y - 8;
      sumX = out.x;
      nX = 1;
    }
  }
  // the label stands over the target, one size at any distance
  if (nX > 0) {
    const bob = reduced() ? 0 : p * 6;
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const w = ctx.measureText(t.label).width + 18;
    // kept inside the view: near an edge the label box was cut off
    const cw = ctx.canvas.clientWidth || Infinity;
    const x = Math.max(w / 2 + 4, Math.min(cw - w / 2 - 4, sumX / nX));
    // the pointer's tip rests just above the shape; the label rides over the pointer
    const y = Math.max(30, topY - 34);
    ctx.fillStyle = SHADE;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - 22, w, 26, 6);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.fillText(t.label, x, y - 4);
    ctx.beginPath();
    ctx.moveTo(x, y + 24 + bob);
    ctx.lineTo(x - 9, y + 10 + bob);
    ctx.lineTo(x + 9, y + 10 + bob);
    ctx.closePath();
    ctx.strokeStyle = SHADE;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fill();
  }
  ctx.restore();
}
