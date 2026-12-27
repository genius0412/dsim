/** THE DECALS' PAINTER (`getDecalTexture` in `renderRobots.ts`), a lazy chunk: most robots have none. */
import { starPoints } from '../../../render/drawRobot';

export function paintDecal(ctx: CanvasRenderingContext2D, w: number, h: number, decal: string, accent: string): void {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = accent;
  const hw = w / 2;
  const hh = h / 2;
  switch (decal) {
    case 'stripe': {
      const sw = h * 0.18;
      ctx.fillRect(0, hh - sw / 2, w, sw);
      break;
    }
    case 'racing': {
      const sw = h * 0.1;
      const off = h * 0.15;
      ctx.fillRect(0, hh - off - sw / 2, w, sw);
      ctx.fillRect(0, hh + off - sw / 2, w, sw);
      break;
    }
    case 'chevron': {
      const d = w * 0.22;
      const notch = d * 0.55;
      const half = hh * 0.82;
      ctx.beginPath();
      ctx.moveTo(hw + d * 0.5, hh);
      ctx.lineTo(hw - d * 0.5, hh - half);
      ctx.lineTo(hw - d * 0.5 + notch, hh - half);
      ctx.lineTo(hw + d * 0.5 + notch, hh);
      ctx.lineTo(hw - d * 0.5 + notch, hh + half);
      ctx.lineTo(hw - d * 0.5, hh + half);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'hazard': {
      // rear third — LOW U, since the chassis' rear is local −x, i.e. canvas U → 0
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, w / 3, h);
      ctx.clip();
      const bw = h * 0.16;
      for (let o = -h; o < w / 3 + h; o += bw * 2) {
        ctx.beginPath();
        ctx.moveTo(o, 0);
        ctx.lineTo(o + bw, 0);
        ctx.lineTo(o + bw + h, h);
        ctx.lineTo(o + h, h);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      break;
    }
    case 'checker': {
      const cols = 4;
      const cw = w / cols;
      const bandH = h * 0.3;
      const rows = Math.max(1, Math.round(bandH / cw));
      const rh = bandH / rows;
      for (let i = 0; i < cols; i++) {
        for (let j = 0; j < rows; j++) {
          if ((i + j) % 2 === 0) ctx.fillRect(i * cw, hh - bandH / 2 + j * rh, cw, rh);
        }
      }
      break;
    }
    case 'star': {
      // Same call as 2D `drawDecal`'s `star` case (`render/drawRobot.ts`), not a
      // re-derivation: `starPoints` needs one radius meaning the same physical distance on
      // both axes, and it gets one here too because this canvas's per-pixel scale is already
      // isotropic — `h` above is `w / aspect`, chosen so canvas px map to the same inches in
      // U and V — so `Math.min(hw, hh)`, the canvas's own half-extents, IS that shared
      // physical half-dimension, with no `aspect` division needed a second time. 0.8x
      // matches the 2D case exactly, so both renderers draw the identical shape at the
      // identical size.
      const r = Math.min(hw, hh) * 0.8;
      const pts = starPoints(hw, hh, r, 0); // angle 0 ⇒ +x from centre, i.e. forward (high U)
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.closePath();
      ctx.fill();
      break;
    }
  }
}
