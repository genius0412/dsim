import type { Alliance, Vec2 } from '../types';
import { FIELD_HALF, VIEW_MARGIN } from '../config';
import type { FieldBounds } from '../games/types';
import { viewAngleOf } from '../sim/field';
import { rot } from '../math';

/** DECODE's square field is the default when no game bounds are supplied. */
const DECODE_BOUNDS: FieldBounds = { halfX: FIELD_HALF, halfY: FIELD_HALF, viewMargin: VIEW_MARGIN };

/** field-frame <-> screen transform, including the alliance 180° rotation so
 * each driver sees their own goal at the top */
/** CSS-px bands reserved for the HUD chrome so the field never renders under
 * it (top status chips; bottom score bar + breakdown row) */
const HUD_TOP = 56;
const HUD_BOTTOM = 96;

/** how much closer the follow view is than the whole field: about a third of the field on a phone */
const FOLLOW_ZOOM = 2;

/**
 * A BAR ACROSS THE FOOT OF A SIDEWAYS PHONE, in px from the screen's bottom edge to the bar's top: the
 * tutorial's, on the one step whose card is down there (`cardAtFoot`; phone-match.css, `.ph-match .ds-tut.foot`:
 * 44 of text or button, 2 of border, 2 to the edge).
 */
export const PHONE_FOOT_BAR = 48;

export class Camera {
  w = 0; // CSS pixels
  h = 0;
  dpr = 1;
  scale = 1; // px per inch
  viewAngle = 0;
  cx = 0; // screen center the field is drawn about (CSS px)
  cy = 0;
  /** the HUD sits in the side gutters here (touch, or a short screen), so nothing else may */
  compact = false;

  /**
   * `footClearIn`: this run has a bar at the foot of a sideways phone (`PHONE_FOOT_BAR`), and that many
   * inches of floor along the driver's wall hold no robot where the bar's step is done
   * (`TutorialSpec.footClearIn`). The field then stands just high enough for the bar to end on that
   * line: 8px at 568x320, 1px at 667x375, nothing from 390 up.
   * ⚠️ FOR THE WHOLE RUN, NEVER WITH THE CARD. A field that moves when the card does moves under the driver.
   */
  configure(canvas: HTMLCanvasElement, alliance: Alliance, bounds: FieldBounds = DECODE_BOUNDS, footClearIn?: number): void {
    this.dpr = window.devicePixelRatio || 1;
    this.w = canvas.clientWidth;
    this.h = canvas.clientHeight;
    canvas.width = Math.round(this.w * this.dpr);
    canvas.height = Math.round(this.h * this.dpr);
    // view from the driver's alliance wall (blue = right wall, red = left)
    this.viewAngle = viewAngleOf(alliance);
    // fit the field to the viewport, accounting for the driver's ±90° rotation:
    // after rotating by viewAngle the field's x/y half-extents map onto screen
    // width/height by |cos|/|sin|. For a SQUARE field this reduces to the old
    // single-span fit exactly; a non-square game field fits correctly either way.
    const ex = bounds.halfX + bounds.viewMargin;
    const ey = bounds.halfY + bounds.viewMargin;
    const c = Math.abs(Math.cos(this.viewAngle));
    const s = Math.abs(Math.sin(this.viewAngle));
    const spanW = 2 * (c * ex + s * ey);
    const spanH = 2 * (s * ex + c * ey);
    // fit within the viewport MINUS the HUD bands, and center in that band so the
    // score bar / chips never cover the field. On a TOUCH device the status card is compact (it floats over a field corner),
    // and (in landscape) the scorebar is compact, so reserve much less —
    // this is what gives the field its room back in landscape (the CSS scorebar shrink
    // in styles.css is kept in sync with the bottom band here).
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
    const landscape = this.w >= this.h;
    // compact chrome on touch devices OR any short viewport (mobile landscape) — tiny
    // top band (the compact MENU/RESET just overlaps the field corner) + a small bottom
    // band matching the compact scorebar. This hands the map its top/vertical space back.
    // Kept in sync with the CSS media condition in styles.css.
    const compact = coarse || this.h < 520;
    this.compact = compact;
    // LANDSCAPE on a phone is height-starved and gutter-rich: the field is square,
    // so fitting it to the height leaves ~250px of dead space on each side. The HUD
    // moves into those gutters (see the landscape block in styles.css) and the field
    // takes the full height — worth ~15% more field per side, ~30% more area.
    // A TABLET has the height for its score across the top (`touchStage`, `phone.css`).
    const tablet = coarse && landscape && this.h >= 600;
    const topBand = tablet ? 108 : compact ? (landscape ? 4 : 6) : HUD_TOP;
    const bottomBand = compact ? (landscape ? 4 : 72) : HUD_BOTTOM;
    const usableH = Math.max(this.h - topBand - bottomBand, 100);
    this.scale = Math.min(this.w / spanW, usableH / spanH);
    this.cx = this.w / 2;
    this.cy = topBand + usableH / 2;
    this.footClear = undefined;
    if (footClearIn !== undefined && coarse && landscape && !tablet) {
      // the field's driver-side edge on the screen, less the floor no robot is on, against the bar's top
      const half = (s * bounds.halfX + c * bounds.halfY) * this.scale;
      const short = this.cy + half - footClearIn * this.scale - (this.h - PHONE_FOOT_BAR);
      // never past the band kept at the top
      this.cy -= Math.max(0, Math.min(short, this.cy - half - topBand));
      this.footClear = footClearIn;
    }
    this.top = topBand;
    this.half = Math.max(bounds.halfX, bounds.halfY);
    this.whole = { scale: this.scale, cx: this.cx, cy: this.cy };
  }

  /** the band kept for the HUD at the top, in px */
  private top = 0;
  /** `configure`'s `footClearIn` where a phone's bar is at the foot, for `follow` */
  private footClear: number | undefined;
  /** the field's half size, in inches */
  private half = 0;
  private whole = { scale: 1, cx: 0, cy: 0 };

  /** FOLLOW A ROBOT, closer in, or show the whole field (null). Called every frame, over `configure`'s
   *  own fit; the view never turns, so the sticks mean the same in both. */
  follow(p: Vec2 | null): void {
    this.scale = this.whole.scale * (p ? FOLLOW_ZOOM : 1);
    if (!p) {
      this.cx = this.whole.cx;
      this.cy = this.whole.cy;
      return;
    }
    // Up and down it may show as much floor as the HUD at the top covers.
    // ⚠️ IT STOPS NEAR THE FIELD'S EDGE, or a robot at the wall is watched beside half a screen of
    // nothing. Sideways it may go a fifth of the screen past, so the robot stays clear of the sticks.
    const r = rot(p, this.viewAngle);
    const edge = this.half * this.scale;
    const stop = (v: number, view: number, past: number, pastLow = past): number => {
      const most = Math.max(0, edge + past - view / 2);
      const least = Math.max(0, edge + pastLow - view / 2);
      return Math.max(-least, Math.min(most, v * this.scale));
    };
    // UNDER A PHONE'S BAR AT THE FOOT (`PHONE_FOOT_BAR`) the driver's wall comes up until the bar ends on the
    // floor no robot is on, as the whole-field view stands. Stopped 12px short as in a match, up to 4 in of
    // a robot pressed on the classifier were under the bar (14px at 568x320, 9 at 844x390)
    const foot = this.footClear === undefined ? 0 : PHONE_FOOT_BAR - this.footClear * this.scale;
    this.cx = this.w / 2 - stop(r.x, this.w, this.w * 0.2);
    this.cy = this.h / 2 + stop(r.y, this.h, this.top + 8, Math.max(this.top + 8, foot));
  }

  /** set the canvas transform so draw calls use field inches */
  apply(ctx: CanvasRenderingContext2D): void {
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.translate(this.cx, this.cy);
    ctx.scale(this.scale, -this.scale);
    ctx.rotate(this.viewAngle);
  }

  worldToScreen(p: Vec2): Vec2 {
    const r = rot(p, this.viewAngle);
    return { x: this.cx + r.x * this.scale, y: this.cy - r.y * this.scale };
  }

  /** world-space direction that points "up" on the driver's screen */
  screenUpWorld(): Vec2 {
    return rot({ x: 0, y: 1 }, -this.viewAngle);
  }
}
