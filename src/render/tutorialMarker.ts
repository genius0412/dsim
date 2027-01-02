import type { TutorialTarget } from '../tutorial/types';

/**
 * THE TUTORIAL'S ON-FIELD MARKER: where the current step wants the player, drawn on the thing
 * itself in both views (`Renderer.setTutorialTarget`).
 *
 * A ring or a zone outline, the plain name of the place, a bobbing pointer at it and a dotted
 * line from the robot. Game-agnostic: it reads a `TutorialTarget` and nothing else, so any
 * game's tutorial gets it by naming a target.
 *
 * ONE DRAWING FOR BOTH VIEWS. Every point goes through a projection to CSS pixels: the 3D scene's
 * own camera, or the flat one (`flatProject`). The 2D view used to draw in field inches, so its
 * label was 4.6 in tall: 11 px on a sideways phone, too small to read while driving, and 23 px on a
 * desktop. Text is now laid out in pixels in both, and one placement rule serves both.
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
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const smooth = (v: number): number => {
  const c = clamp01(v);
  return c * c * (3 - 2 * c);
};

interface Pt {
  x: number;
  y: number;
}
/** the robot as the marker needs it: where it is, and its footprint in its own frame when the caller
 *  has one (`footprintExtents`) */
export interface MarkerRobot extends Pt {
  heading?: number;
  front?: number;
  rear?: number;
  half?: number;
}
export interface MarkerBox {
  x: number;
  y: number;
  w: number;
  h: number;
}
type Out = { x: number; y: number; visible: boolean };
type Project = (x: number, y: number, z: number, out: Out) => void;

/** what the marker is drawn through. The renderer keeps ONE and rewrites it, never a fresh one a frame. */
export interface MarkerView {
  project: Project;
  /** the canvas in CSS px */
  w: number;
  h: number;
  dpr: number;
  /** what the tutorial card covers, in the canvas's CSS px: a label never stands under it */
  keepOut: MarkerBox | null;
  /** the touch controls and HUD chips on screen, same px: a label keeps off them as it does the card. Drawn OVER the
   *  canvas, so a name behind PASS and SHOOT could not be read at all on a 568 px phone. */
  controls?: readonly MarkerBox[];
  /** the field's own picture in the flat view, px: a label above or below its shape stays on it as
   *  far as its pointer allows. None in the 3D view, where the hall goes on past the walls. */
  field?: MarkerBox | null;
  /** the field's walls, inches from its middle: a grown zone's outline stops at them */
  walls?: { halfX: number; halfY: number };
  /** the main label's text size, px */
  font: number;
  /** line and dot weight, 1 = the 3D view's */
  weight: number;
  /** how far from a shape's middle its label may stand, px: past this it stays inside the shape.
   *  Infinity in the 3D view */
  reach: number;
}
/** a real camera, so height counts */
const inScene = (view: MarkerView): boolean => view.reach === Infinity;

/** a flat camera, the part of `Camera` the 2D view needs */
interface FlatCamera {
  w: number;
  h: number;
  dpr: number;
  scale: number;
  viewAngle: number;
  cx: number;
  cy: number;
}

/** the 2D view's projection: `Camera.worldToScreen` without the two objects it allocates a call.
 *  Reads the camera live, so the follow view and a side switch need no new closure. */
export const flatProject =
  (cam: FlatCamera): Project =>
  (x, y, _z, out) => {
    const c = Math.cos(cam.viewAngle);
    const s = Math.sin(cam.viewAngle);
    out.x = cam.cx + (x * c - y * s) * cam.scale;
    out.y = cam.cy - (x * s + y * c) * cam.scale;
    out.visible = out.x >= 0 && out.x <= cam.w && out.y >= 0 && out.y <= cam.h;
  };

/** how far above a shape's middle the 2D label may stand, in field inches: a tall zone's far end is
 *  at the board's edge or under the card */
const LABEL_REACH = 30;

export function sizeMarkerView(view: MarkerView, cam: FlatCamera, flat: boolean): void {
  view.w = cam.w;
  view.h = cam.h;
  view.dpr = cam.dpr;
  // the floor is the phone's size (the field is 2.4 px an inch there), the cap keeps the follow
  // view, twice as close, from doubling it
  view.font = flat ? Math.round(Math.max(15, Math.min(20, cam.scale * 4.2))) : 15;
  view.weight = flat ? Math.max(1, Math.min(1.6, cam.scale / 3)) : 1;
  view.reach = flat ? LABEL_REACH * cam.scale : Infinity;
}

// ---------------------------------------------------------------- where a label stands --

type Side = 'above' | 'below' | 'right' | 'left' | 'aboveR' | 'aboveL' | 'belowR' | 'belowL';
const LANE_RIGHT: readonly Side[] = ['right', 'left'];
const LANE_LEFT: readonly Side[] = ['left', 'right'];
/** in the 3D view: over the far end before the inner side, where the driver's own flower stands in front
 *  of the lane and the label read as the flower's name */
const LANE_RIGHT_3D: readonly Side[] = ['right', 'aboveR', 'left'];
const LANE_LEFT_3D: readonly Side[] = ['left', 'aboveL', 'right'];
/** below when above is taken; beside only when both are (a zone at the driver's own wall, with the robot in it),
 *  then off to one side of above or below, the pointer near the label's end. On a phone the card, a
 *  button and the robot can take the four plain places at once, and the name then faded off the robot
 *  altogether (DECODE's goal, its robot under it). */
const CORNERS: readonly Side[] = ['belowR', 'belowL', 'aboveR', 'aboveL'];
const ANY_SIDE: readonly Side[] = ['above', 'below', 'right', 'left', ...CORNERS];
/** a thing up in the air (BIOBUZZ's hive cell) seen from straight above: the empty floor on the driver's side of
 *  it first. Beside it is the hive's other cell, and its name there read as naming that one. */
const FLOOR_FIRST: readonly Side[] = ['below', 'belowR', 'belowL', 'right', 'left', 'above', 'aboveR', 'aboveL'];

/** what keeps a label from popping: which side it stands on, and the fade from the last one */
interface LabelMemo {
  text: string;
  side: Side | null;
  from: Side;
  /** 0..1 through the change from `from` to `side`: out by a half, in by 1 */
  mix: number;
  t: number;
  /** ms since the last frame; NaN on the first */
  dt: number;
  /** since when a better side has been free without a break, NaN when none is */
  freeAt: number;
  /** how much of the label what stands over it leaves (a stick, the other label), eased */
  soft: number;
  px: number;
  font: string;
  width: number;
}
/** the lead's corners, copied (the target is a fresh object every frame) into points that are reused */
interface Route {
  n: number;
  at: Pt[];
}
export interface MarkerMemo {
  main: LabelMemo;
  aim: LabelMemo;
  /** the last lead corner the robot went past, NaN when none */
  px: number;
  py: number;
  /** the corners the lead is drawn round now, and the ones it is swinging away from */
  cur: Route;
  old: Route;
  /** where it ended last frame, NaN before the first */
  ex: number;
  ey: number;
  /** when the corners last changed */
  bendAt: number;
  /** since when the target has wanted a corner that is not drawn yet, NaN when it does not */
  newAt: number;
}
const labelMemo = (): LabelMemo => ({ text: '', side: null, from: 'above', mix: 1, t: 0, dt: NaN, freeAt: NaN, soft: 1, px: 0, font: '', width: 0 });
export const markerMemo = (): MarkerMemo => ({ main: labelMemo(), aim: labelMemo(), px: NaN, py: NaN, cur: { n: 0, at: [] }, old: { n: 0, at: [] }, ex: NaN, ey: NaN, bendAt: -Infinity, newAt: NaN });

/** the shape on screen, as its label sees it */
interface Anchor {
  cx: number;
  cy: number;
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** px between a label and the edge of the canvas, and between it and the card */
const EDGE = 4;
/** a side is left when something is on it, and gone back to only with this much room to spare. The
 *  difference is the hysteresis: a robot sitting on the boundary cannot flip the label to and fro. */
const ROOM = 4;
const ROOM_BACK = 16;
/** a side counts as taken this far before the robot reaches it, while the label is still strong */
const ROBOT_ROOM = 12;
const SWAP_MS = 220;
/** ...and a better side has to stay free this long before the label goes back to it. A stick's base moves
 *  to the thumb, so driving in taps put one on the label and took it off again, and the label went to and
 *  fro with every tap. */
const RETURN_MS = 1000;
/** how fast a label gives way to what is not the robot. The boxes it gives way to are read twice a second
 *  and the other label changes sides at once: without this it went out in one frame. */
const SOFT_MS = 150;

/** the space between two boxes, px; negative when they overlap */
export const boxGap = (a: MarkerBox, b: MarkerBox): number =>
  Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w), b.y - (a.y + a.h), a.y - (b.y + b.h));

/** a label's strength by its distance from the robot: gone before it covers it, whole 16 px off.
 *  A function of distance alone, so it cannot flicker whatever the robot does. */
export const clearOfRobot = (gap: number): number => smooth(gap / 16);

const clampX = (x: number, w: number, view: MarkerView): number => Math.max(EDGE, Math.min(view.w - w - EDGE, x));
const clampY = (y: number, h: number, view: MarkerView): number => Math.max(EDGE, Math.min(view.h - h - EDGE, y));

/** between a label and its shape: the pointer's height, its bob, and a little air */
const POINTER_GAP = 30;
/** ...and with no pointer between them */
const SIDE_GAP = 8;

/** the card stands at the bottom of the screen (DECODE's score step, whose goal is along the top):
 *  labels then clear it upward, where there is more of the field left */
const cardLow = (view: MarkerView): boolean => view.keepOut !== null && view.keepOut.y > view.h - (view.keepOut.y + view.keepOut.h);

/** push a label out from under the card, down from one at the top and up from one at the bottom, over the
 *  last 24 px of sliding sideways into it and not at once. The spare `ROOM` keeps a label put here from
 *  counting as short of room; one on the open side of its shape is put its pointer's height off (`air`),
 *  so the arrow back to a shape the card covers still shows. */
function offCard(b: MarkerBox, view: MarkerView, air = EDGE + ROOM): void {
  const k = view.keepOut;
  if (!k) return;
  const low = cardLow(view);
  // clear of it on its far side already
  if (low ? b.y >= k.y + k.h + EDGE : b.y + b.h <= k.y - EDGE) return;
  const to = low ? k.y - air - b.h : k.y + k.h + air;
  if (low ? b.y <= to : b.y >= to) return;
  const over = Math.min(b.x + b.w, k.x + k.w) - Math.max(b.x, k.x);
  b.y = clampY(b.y + (to - b.y) * clamp01((over + 24) / 24), b.h, view);
}

function sideBox(side: Side, a: Anchor, w: number, h: number, gap: number, view: MarkerView, out: MarkerBox): void {
  out.w = w;
  out.h = h;
  if (side !== 'right' && side !== 'left') {
    out.x = a.cx - w / 2;
    const up = side.startsWith('above');
    out.y = up ? a.top - gap - h : a.bottom + gap;
    const f = view.field;
    const most = Math.max(0, w / 2 - 16);
    // a corner goes out as far as the field does, and never back past the middle
    if (side.endsWith('R')) out.x += f ? Math.max(0, Math.min(most, f.x + f.w - w - out.x)) : most;
    else if (side.endsWith('L')) out.x -= f ? Math.max(0, Math.min(most, out.x - f.x)) : most;
    else if (f && a.cx >= f.x && a.cx <= f.x + f.w && f.w >= w) {
      // onto the picture of the field, no farther than the pointer can still stand under the shape
      let want = Math.max(f.x, Math.min(f.x + f.w - w, out.x));
      // ...and not into the card from a shape that is clear of it
      const k = view.keepOut;
      if (k && want !== out.x) {
        const right = want > out.x;
        const held = right ? Math.max(out.x, Math.min(want, k.x - 24 - w)) : Math.min(out.x, Math.max(want, k.x + k.w + 24));
        // ...given up over 24 px as the shape goes under the card's edge, or the label past the card: at
        // once, it jumped the label sideways
        const past = cardLow(view) ? k.y - (out.y + h) : out.y - (k.y + k.h);
        const free = Math.max(right ? a.cx - k.x : k.x + k.w - a.cx, past - gap + 24);
        want = held + (want - held) * clamp01(free / 24);
      }
      out.x += Math.max(-most, Math.min(most, want - out.x));
    }
    out.x = clampX(out.x, w, view);
    if (up === cardLow(view)) offCard(out, view, gap);
  } else {
    out.x = side === 'right' ? a.right + SIDE_GAP : a.left - SIDE_GAP - w;
    out.y = clampY(a.cy - h / 2, h, view);
    offCard(out, view);
  }
}

/** the least space round a label on one side: to the canvas's edge that way (the other axis is
 *  already clamped), the card, the touch controls, the robot, the other label and the other shape (`mark`).
 *  A label BESIDE its shape that the card has pushed past it is beside nothing, so that side is taken too: "Your
 *  goal" stood on the blank page next to the field, naming a goal that was under the card.
 *  `onField`: a side or a corner that runs off the picture of the field is taken as well. */
function room(side: Side, a: Anchor, b: MarkerBox, view: MarkerView, robot: MarkerBox | null, other: MarkerBox | null, mark: MarkerBox | null, onField: boolean): number {
  const beside = side === 'right' || side === 'left';
  let r = (beside ? Math.min(b.x, view.w - b.x - b.w) : Math.min(b.y, view.h - b.y - b.h)) - EDGE;
  if (view.keepOut) r = Math.min(r, boxGap(b, view.keepOut) - EDGE);
  if (view.controls) for (const c of view.controls) r = Math.min(r, boxGap(b, c) - EDGE);
  if (beside && b.y + b.h / 2 > a.cy + 1) r = Math.min(r, a.bottom - b.y);
  if (beside && cardLow(view) && b.y + b.h / 2 < a.cy - 1) r = Math.min(r, b.y + b.h - a.top);
  if (robot) r = Math.min(r, boxGap(b, robot) - ROBOT_ROOM);
  if (other) r = Math.min(r, boxGap(b, other) - EDGE);
  // only just taken, however deep it is in: with no side free, on the ring is better than on the robot or
  // the other label, which fade it out
  if (mark) r = Math.min(r, Math.max(-1, boxGap(b, mark) - EDGE));
  // off the field as deep as it runs off. Straight above and below are brought onto it as far as they go (`sideBox`)
  const f = view.field;
  if (onField && f && side !== 'above' && side !== 'below') {
    const over = Math.max(f.x - b.x, b.x + b.w - f.x - f.w, f.y - b.y, b.y + b.h - f.y - f.h);
    if (over > 0) r = Math.min(r, -over);
  }
  return r;
}

const TRY: MarkerBox = { x: 0, y: 0, w: 0, h: 0 };

/**
 * WHERE A LABEL STANDS: on the first of `sides` with room, away from the card, the canvas's edges,
 * the robot and the other label. It stays there until something is in its way, then fades out and
 * in on the next side: a label that slid across went over the robot it was making way for. When every
 * side is taken it keeps the best, inside the canvas and off the card, and the caller fades it off
 * the robot. `mark` is the other label's shape, kept off as long as any side is free of it. Returns how strong the change leaves it, 0..1.
 */
export function placeLabel(
  m: LabelMemo,
  a: Anchor,
  w: number,
  h: number,
  gap: number,
  sides: readonly Side[],
  view: MarkerView,
  robot: MarkerBox | null,
  other: MarkerBox | null,
  tMs: number,
  out: MarkerBox,
  mark: MarkerBox | null = null,
): number {
  const dt = m.side ? tMs - m.t : NaN;
  m.t = tMs;
  m.dt = dt;
  // a lane has its two long sides and nothing else, on the field or off it
  const onField = sides.includes('above');
  const spare = (s: Side): number => {
    sideBox(s, a, w, h, gap, view, TRY);
    return room(s, a, TRY, view, robot, other, mark, onField);
  };
  const at = m.side ? sides.indexOf(m.side) : -1;
  if (at < 0) {
    m.side = sides[0];
    let best = -Infinity;
    for (const s of sides) {
      const r = spare(s);
      if (r > best) {
        best = r;
        m.side = s;
      }
      if (r >= ROOM) break;
    }
    m.mix = 1;
    m.freeAt = NaN;
  } else if (m.mix < 1) {
    m.freeAt = NaN;
    m.mix = dt > 250 || dt < 0 ? 1 : Math.min(1, m.mix + dt / SWAP_MS);
  } else {
    const now = spare(sides[at]);
    const taken = now < 0;
    let next = -1;
    let best = now + ROOM_BACK;
    for (let i = 0; i < sides.length; i++) {
      if (i === at || (i > at && !taken)) continue;
      const r = spare(sides[i]);
      if (r >= (taken ? ROOM : ROOM_BACK)) {
        next = i;
        break;
      }
      if (taken && r > best) {
        next = i;
        best = r;
      }
    }
    if (next < 0 || taken) m.freeAt = NaN;
    else {
      if (m.freeAt !== m.freeAt) m.freeAt = tMs;
      if (tMs - m.freeAt < RETURN_MS) next = -1;
    }
    if (next >= 0) {
      m.from = sides[at];
      m.side = sides[next];
      m.mix = reduced() ? 1 : 0;
    }
  }
  sideBox(m.mix < 0.5 ? m.from : m.side!, a, w, h, gap, view, out);
  out.x = clampX(out.x, w, view);
  out.y = clampY(out.y, h, view);
  offCard(out, view);
  return m.mix < 1 ? Math.abs(2 * m.mix - 1) : 1;
}

/** how strong what stands over a label leaves it, brought there over `SOFT_MS`. The touch controls are
 *  drawn over the canvas, so a label with nowhere else to go is taken away under one, not half read.
 *  `keep` is what it may never cover: the main label for the quiet one, the thing to hit for the main one. */
function soften(m: LabelMemo, b: MarkerBox, view: MarkerView, keep: MarkerBox | null): number {
  let to = keep ? clamp01(boxGap(b, keep) / 4) : 1;
  if (view.controls) for (const c of view.controls) to = Math.min(to, clamp01(1 + boxGap(b, c) / 12));
  const most = m.dt >= 0 && m.dt <= 250 && !reduced() ? m.dt / SOFT_MS : 1;
  m.soft += Math.max(-most, Math.min(most, to - m.soft));
  return m.soft;
}

// ---------------------------------------------------------------- the lead --

/** a corner is passed once the robot is this near the leg that follows it, inches. No more than that:
 *  the line then runs from the robot straight to the next corner, and at 14 in, where this started,
 *  it was drawn as near as 0.3 in to the hive frame's bar that the corner was there to go round */
const PASS = 3;
/** ...and comes back only when the robot is this far off that leg (it was driven away again) */
const BACK = 5;
/** two corners this near are the same one, inches: DECODE's first corner is level with the robot and
 *  slides with it, up to 3 in a frame on a slow phone */
const SAME = 4;

const near = (p: Pt, x: number, y: number, within: number): boolean => Math.abs(p.x - x) < within && Math.abs(p.y - y) < within;

function legDist(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const k = clamp01(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1));
  return Math.hypot(p.x - a.x - dx * k, p.y - a.y - dy * k);
}

/**
 * THE FIRST CORNER OF `via` STILL AHEAD (`via.length` when the target is next). A corner is passed
 * by reaching the leg AFTER it, and it stays passed while the robot keeps roughly to that leg: on
 * the distance alone, a robot drifting along the line's edge flipped the lead back to a corner behind
 * it. A target whose list is worked out afresh every frame (both games' are) drops its own.
 */
export function leadStart(robot: Pt, via: readonly Pt[], end: Pt, m: MarkerMemo): number {
  let start = 0;
  if (m.px === m.px) {
    for (let i = 0; i < via.length; i++) {
      if (near(via[i], m.px, m.py, SAME) && legDist(robot, via[i], via[i + 1] ?? end) < BACK) start = i + 1;
    }
    if (start > 0) ({ x: m.px, y: m.py } = via[start - 1]);
    if (start === 0) m.px = NaN;
  }
  for (let i = via.length - 1; i >= start; i--) {
    if (legDist(robot, via[i], via[i + 1] ?? end) >= PASS) continue;
    m.px = via[i].x;
    m.py = via[i].y;
    return i + 1;
  }
  return start;
}

const NO_VIA: readonly Pt[] = [];
/** how long the lead takes to swing from one way round to another */
const BEND_MS = 260;
/** a way round with a NEW corner in it has to be asked for this long without a break. DECODE's list is
 *  worked out from where the robot is, and on the edge between two answers it went to and fro every
 *  frame, taking the whole line up to 50 in with it. Losing a corner waits for nothing but the swing. */
const NEW_MS = 200;
const DOT_STEP = 5;
/** the lead starts clear of the robot's own body */
const LEAD_CLEAR = 12;

function setRoute(r: Route, from: readonly Pt[], start: number, n: number): void {
  r.n = n;
  for (let i = 0; i < n; i++) {
    const p = (r.at[i] ??= { x: 0, y: 0 });
    p.x = from[start + i].x;
    p.y = from[start + i].y;
  }
}

/** bring `m.cur` up to this frame's corners, `via` from `start` on, noting a change to swing through */
function takeRoute(m: MarkerMemo, via: readonly Pt[], start: number, end: Pt, tMs: number): void {
  const n = via.length - start;
  const { cur } = m;
  // another thing altogether (the next artifact along): its line is simply its line
  const fresh = !near(end, m.ex, m.ey, 12);
  m.ex = end.x;
  m.ey = end.y;
  if (fresh) {
    m.bendAt = -Infinity;
    m.newAt = NaN;
    setRoute(cur, via, start, n);
    return;
  }
  // the last corners of the line on screen are these ones: at most some of its first have gone
  let tail = n <= cur.n;
  for (let i = 0; tail && i < n; i++) tail = near(via[start + i], cur.at[cur.n - n + i].x, cur.at[cur.n - n + i].y, SAME);
  if (tail) m.newAt = NaN;
  else if (m.newAt !== m.newAt) m.newAt = tMs;
  if (!tail || n < cur.n) {
    if (tMs - m.bendAt < BEND_MS || tMs - m.newAt < NEW_MS) return;
    setRoute(m.old, cur.at, 0, cur.n);
    m.bendAt = tMs;
  }
  setRoute(cur, via, start, n);
}

const lengthOf = (r: Route, robot: Pt, end: Pt): number => {
  let d = 0;
  let a = end;
  for (let i = r.n - 1; i >= -1; i--) {
    const b = i < 0 ? robot : r.at[i];
    d += Math.hypot(b.x - a.x, b.y - a.y);
    a = b;
  }
  return d;
};

/** the point `s` inches back from the target along a route */
function along(r: Route, robot: Pt, end: Pt, s: number, out: Pt): void {
  let a = end;
  for (let i = r.n - 1; i >= -1; i--) {
    const b = i < 0 ? robot : r.at[i];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    if (s <= d || i < 0) {
      const k = d > 0 ? Math.min(1, s / d) : 0;
      out.x = a.x + (b.x - a.x) * k;
      out.y = a.y + (b.y - a.y) * k;
      return;
    }
    s -= d;
    a = b;
  }
}

const P_NEW: Pt = { x: 0, y: 0 };
const P_OLD: Pt = { x: 0, y: 0 };

/**
 * THE DOTS, robot to target round the corners. They are spaced FROM THE TARGET: measured from the
 * robot, every dot jumped with each inch it drove and all of them at once when a corner dropped.
 * Each one grows in at the robot's end and shrinks at the target's, so none pops as they march. When
 * the way round changes, every dot goes from its place on the old line to its place on the new one
 * over a quarter second.
 */
function drawLead(ctx: CanvasRenderingContext2D, robot: Pt, t: TutorialTarget, end: Pt, view: MarkerView, m: MarkerMemo, out: Out, tMs: number): void {
  const via = t.via ?? NO_VIA;
  takeRoute(m, via, leadStart(robot, via, end, m), end, tMs);
  const swing = reduced() ? 1 : (tMs - m.bendAt) / BEND_MS;
  const w = swing >= 0 && swing < 1 ? smooth(swing) : 1;
  const now = lengthOf(m.cur, robot, end);
  const was = w < 1 ? lengthOf(m.old, robot, end) : now;
  const total = was + (now - was) * w;
  if (total <= 20) return;
  ctx.fillStyle = INK;
  ctx.globalAlpha = 0.7 * clamp01((total - 20) / 10);
  ctx.beginPath();
  for (let s = DOT_STEP - (reduced() ? 0 : (tMs / 120) % DOT_STEP); s < total - LEAD_CLEAR; s += DOT_STEP) {
    along(m.cur, robot, end, (s / total) * now, P_NEW);
    if (w < 1) {
      along(m.old, robot, end, (s / total) * was, P_OLD);
      P_NEW.x = P_OLD.x + (P_NEW.x - P_OLD.x) * w;
      P_NEW.y = P_OLD.y + (P_NEW.y - P_OLD.y) * w;
    }
    view.project(P_NEW.x, P_NEW.y, Z, out);
    if (!out.visible) continue;
    const r = 2 * view.weight * clamp01(Math.min(s, total - LEAD_CLEAR - s) / DOT_STEP);
    ctx.moveTo(out.x + r, out.y);
    ctx.arc(out.x, out.y, r, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- the shapes --

/** just off the tiles */
const Z = 0.6;
/**
 * HOW FAR OUTSIDE A ZONE ITS OUTLINE IS DRAWN, in. None: the outline is the line to cross, and one 3 in out
 * stopped players on it with nothing happening. Only a strip too thin to read as a place (BIOBUZZ's
 * 2 in garden, a row of balls) is grown, and a step on one must count the grown strip (`zonePad`).
 */
const ZONE_PAD = 3;
const THIN_ZONE = 8;
export const zonePad = (z: { x0: number; y0: number; x1: number; y1: number }): number =>
  Math.min(Math.abs(z.x1 - z.x0), Math.abs(z.y1 - z.y0)) < THIN_ZONE ? ZONE_PAD : 0;
/** the outline of a zone, grown by its pad but never past the field's walls: a strip taped along one was
 *  drawn through it, onto the floor outside */
function zoneOutline(t: Extract<TutorialTarget, { kind: 'zone' }>, view: MarkerView, o: { x0: number; y0: number; x1: number; y1: number }): void {
  const pad = zonePad(t);
  const hx = view.walls?.halfX ?? Infinity;
  const hy = view.walls?.halfY ?? Infinity;
  const x0 = Math.min(t.x0, t.x1);
  const y0 = Math.min(t.y0, t.y1);
  const x1 = Math.max(t.x0, t.x1);
  const y1 = Math.max(t.y0, t.y1);
  o.x0 = Math.min(x0, Math.max(-hx, x0 - pad));
  o.y0 = Math.min(y0, Math.max(-hy, y0 - pad));
  o.x1 = Math.max(x1, Math.min(hx, x1 + pad));
  o.y1 = Math.max(y1, Math.min(hy, y1 + pad));
}
const RING_N = 28;
const RING_X = Array.from({ length: RING_N }, (_, i) => Math.cos((i / RING_N) * Math.PI * 2));
const RING_Y = Array.from({ length: RING_N }, (_, i) => Math.sin((i / RING_N) * Math.PI * 2));

/**
 * A point on screen, also when it is past the canvas's edge; false when it is behind the camera. The
 * scene's `project` returns before writing for a point behind it, and only for that one, so NaN going
 * in is NaN coming out. A shape with ONE point off the edge used not to be drawn at all, and its
 * label jumped to its middle: driving up to a ring in the chase view popped both.
 */
function onScreen(view: MarkerView, x: number, y: number, z: number, out: Out): boolean {
  out.x = NaN;
  view.project(x, y, z, out);
  return Math.abs(out.x) < 2e4 && Math.abs(out.y) < 2e4;
}

const BOUNDS: Anchor = { cx: 0, cy: 0, top: 0, bottom: 0, left: 0, right: 0 };

/** trace a ring (`r`) or the rectangle `x,y` to `x1,y1` as the current path, its extent in
 *  `BOUNDS`; false when any of it is behind the camera */
function trace(ctx: CanvasRenderingContext2D, view: MarkerView, x: number, y: number, r: number, x1: number, y1: number, out: Out): boolean {
  const n = r > 0 ? RING_N : 4;
  let sx = 0;
  BOUNDS.top = BOUNDS.left = Infinity;
  BOUNDS.bottom = BOUNDS.right = -Infinity;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const px = r > 0 ? x + RING_X[i] * r : i === 1 || i === 2 ? x1 : x;
    const py = r > 0 ? y + RING_Y[i] * r : i >= 2 ? y1 : y;
    if (!onScreen(view, px, py, Z, out)) return false;
    sx += out.x;
    BOUNDS.top = Math.min(BOUNDS.top, out.y);
    BOUNDS.bottom = Math.max(BOUNDS.bottom, out.y);
    BOUNDS.left = Math.min(BOUNDS.left, out.x);
    BOUNDS.right = Math.max(BOUNDS.right, out.x);
    if (i === 0) ctx.moveTo(out.x, out.y);
    else ctx.lineTo(out.x, out.y);
  }
  ctx.closePath();
  BOUNDS.cx = sx / n;
  BOUNDS.cy = (BOUNDS.top + BOUNDS.bottom) / 2;
  return true;
}

/** the anchor is the point `x, y` alone: the shape round it is partly behind the camera */
function anchorAt(view: MarkerView, x: number, y: number, z: number, a: Anchor, out: Out): boolean {
  if (!onScreen(view, x, y, z, out)) return false;
  a.cx = out.x;
  a.cy = out.y;
  a.top = out.y - 8;
  a.bottom = out.y + 8;
  a.left = out.x - 8;
  a.right = out.x + 8;
  return true;
}

/** where along a lane its label stands in the 3D view, from the middle (0) to the far end (1): a robot
 *  coming up the lane takes the room beside its near half first */
const LANE_UP = 0.5;

/** a LANE's label stands off its long sides, so those are its left and right: at the middle in the 2D
 *  view, whose card covers the far end, and nearer the far end in 3D. True when the side farther from
 *  the field's centre is the right one on screen. */
function laneAnchor(view: MarkerView, t: Extract<TutorialTarget, { kind: 'zone' }>, c: Pt, a: Anchor, out: Out): boolean {
  const alongX = Math.abs(t.x1 - t.x0) >= Math.abs(t.y1 - t.y0);
  const half = Math.min(Math.abs(t.x1 - t.x0), Math.abs(t.y1 - t.y0)) / 2 + zonePad(t);
  const k = ((alongX ? c.y : c.x) >= 0 ? 1 : -1) * half;
  const dx = alongX ? 0 : k;
  const dy = alongX ? k : 0;
  let { x, y } = c;
  if (inScene(view)) {
    // the far end is the one higher up the screen
    const ex = alongX ? (Math.abs(t.x1 - t.x0) / 2) * LANE_UP : 0;
    const ey = alongX ? 0 : (Math.abs(t.y1 - t.y0) / 2) * LANE_UP;
    if (!onScreen(view, x + ex, y + ey, Z, out)) return true;
    const plus = out.y;
    if (!onScreen(view, x - ex, y - ey, Z, out)) return true;
    const up = plus <= out.y ? 1 : -1;
    x += ex * up;
    y += ey * up;
  }
  if (!onScreen(view, x - dx, y - dy, Z, out)) return true;
  const inner = out.x;
  if (!onScreen(view, x + dx, y + dy, Z, out)) return true;
  a.cy = out.y;
  a.left = Math.min(inner, out.x);
  a.right = Math.max(inner, out.x);
  return out.x >= inner;
}

/** whether the last raised ring was seen from (nearly) straight above */
let fromAbove = false;

/**
 * A RING ROUND A POINT IN THE AIR, facing the camera, as the current path with its extent in `BOUNDS`.
 * Level at that height it still looked like a ring on the floor behind; upright and round it circles
 * the thing. Its size is the scene's own there: for three axes at right angles, the squares of their
 * lengths on screen add up to twice the scale's square, whichever way the camera looks.
 */
function traceRaised(ctx: CanvasRenderingContext2D, view: MarkerView, x: number, y: number, z: number, r: number, out: Out): boolean {
  let sq = 0;
  let up = 0;
  for (let i = 0; i < 3; i++) {
    const dx = i === 0 ? r : 0;
    const dy = i === 1 ? r : 0;
    const dz = i === 2 ? r : 0;
    if (!onScreen(view, x + dx, y + dy, z + dz, out)) return false;
    const ax = out.x;
    const ay = out.y;
    if (!onScreen(view, x - dx, y - dy, z - dz, out)) return false;
    up = ((ax - out.x) ** 2 + (ay - out.y) ** 2) / 4;
    sq += up;
  }
  // the last axis was the upright one: short on screen when the camera is over 60 degrees down
  fromAbove = up < sq / 8;
  if (!onScreen(view, x, y, z, out)) return false;
  const px = Math.sqrt(sq / 2);
  ctx.beginPath();
  for (let i = 0; i < RING_N; i++) {
    if (i === 0) ctx.moveTo(out.x + RING_X[i] * px, out.y + RING_Y[i] * px);
    else ctx.lineTo(out.x + RING_X[i] * px, out.y + RING_Y[i] * px);
  }
  ctx.closePath();
  BOUNDS.cx = out.x;
  BOUNDS.cy = out.y;
  BOUNDS.top = out.y - px;
  BOUNDS.bottom = out.y + px;
  BOUNDS.left = out.x - px;
  BOUNDS.right = out.x + px;
  return true;
}

/** the height of an intake's edge over the tiles, in */
const EDGE_Z = 3;

/** THE ROBOT'S INTAKE EDGES (`TutorialTarget.edges`): thick bars in the marker's ink over a dark one, so
 *  they read on a chassis of any colour. They breathe, and stand still under reduced motion. */
function drawEdges(ctx: CanvasRenderingContext2D, edges: NonNullable<TutorialTarget['edges']>, view: MarkerView, p: number, out: Out): void {
  ctx.beginPath();
  for (const [a, b] of edges) {
    if (!onScreen(view, a.x, a.y, EDGE_Z, out)) continue;
    const { x, y } = out;
    if (!onScreen(view, b.x, b.y, EDGE_Z, out)) continue;
    ctx.moveTo(x, y);
    ctx.lineTo(out.x, out.y);
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = SHADE;
  ctx.lineWidth = (7 + p * 2) * view.weight;
  ctx.stroke();
  ctx.globalAlpha = 0.7 + 0.3 * p;
  ctx.strokeStyle = INK;
  ctx.lineWidth = (4 + p * 2) * view.weight;
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/** the robot's body as a box, its footprint turned with it: the default DECODE build reaches past 9 in
 *  in front, and an import may sit 17 in to one side of its own origin. 11 in each way when the caller
 *  has no footprint. Up to 14 in tall, which is most of what a chase shot shows */
const ROBOT_HALF = 11;
const ROBOT_TOP = 14;

export function robotBox(view: MarkerView, robot: MarkerRobot, out: Out, box: MarkerBox): boolean {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const c = Math.cos(robot.heading ?? 0);
  const s = Math.sin(robot.heading ?? 0);
  for (let i = 0; i < 8; i++) {
    const fwd = i & 1 ? (robot.front ?? ROBOT_HALF) : -(robot.rear ?? ROBOT_HALF);
    const side = (i & 2 ? 1 : -1) * (robot.half ?? ROBOT_HALF);
    const x = robot.x + fwd * c - side * s;
    const y = robot.y + fwd * s + side * c;
    if (!onScreen(view, x, y, i & 4 ? ROBOT_TOP : 0, out)) return false;
    x0 = Math.min(x0, out.x);
    x1 = Math.max(x1, out.x);
    y0 = Math.min(y0, out.y);
    y1 = Math.max(y1, out.y);
  }
  box.x = x0;
  box.y = y0;
  box.w = x1 - x0;
  box.h = y1 - y0;
  return true;
}

// ---------------------------------------------------------------- the drawing --

/** measured once per text and size, not once a frame */
function sizeText(ctx: CanvasRenderingContext2D, m: LabelMemo, text: string, px: number, weight: number): void {
  if (m.text !== text) {
    // another place: its label starts on its own best side, with no glide from the last one's
    m.side = null;
    m.mix = 1;
  }
  if (m.text === text && m.px === px) return;
  m.text = text;
  m.px = px;
  m.font = `${weight} ${px}px system-ui, sans-serif`;
  ctx.font = m.font;
  m.width = ctx.measureText(text).width;
}

function drawLabel(ctx: CanvasRenderingContext2D, m: LabelMemo, b: MarkerBox, alpha: number): void {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = SHADE;
  ctx.beginPath();
  ctx.roundRect(b.x, b.y, b.w, b.h, 6);
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.font = m.font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(m.text, b.x + b.w / 2, b.y + b.h / 2 + m.px * 0.34);
}

/** the pointer from the label's near edge to the shape, down or up. Weak when the label has been
 *  pushed too close to leave room for it, and where it would cover the robot. */
function drawPointer(ctx: CanvasRenderingContext2D, b: MarkerBox, a: Anchor, robot: MarkerBox | null, view: MarkerView, p: number, shown: number): void {
  const down = b.y + b.h / 2 < a.cy;
  const space = down ? a.top - (b.y + b.h) : b.y - a.bottom;
  const x = Math.max(b.x + 12, Math.min(b.x + b.w - 12, a.cx));
  const d = down ? 1 : -1;
  const base = (down ? b.y + b.h : b.y) + d * (6 + (reduced() ? 0 : p * 6));
  const tip = base + d * 14;
  TRY.x = x - 9;
  TRY.w = 18;
  TRY.y = Math.min(base, tip);
  TRY.h = 14;
  let alpha = shown * clamp01((space - 18) / 12) * clamp01(Math.min(TRY.y, view.h - TRY.y - TRY.h) / 8) * clamp01(1 - (Math.abs(a.cx - x) - 24) / 24);
  if (robot) alpha *= clearOfRobot(boxGap(TRY, robot) + 6);
  if (view.keepOut) alpha *= clamp01(boxGap(TRY, view.keepOut) / 4);
  if (alpha < 0.02) return;
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.moveTo(x, tip);
  ctx.lineTo(x - 9, base);
  ctx.lineTo(x + 9, base);
  ctx.closePath();
  ctx.strokeStyle = SHADE;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.fill();
}

const END: Pt = { x: 0, y: 0 };
const MAIN: Anchor = { cx: 0, cy: 0, top: 0, bottom: 0, left: 0, right: 0 };
const MAIN_BOX: MarkerBox = { x: 0, y: 0, w: 0, h: 0 };
/** the main shape, which the quiet label keeps off: on the ring, it read as the ring's own name */
const SHAPE_BOX: MarkerBox = { x: 0, y: 0, w: 0, h: 0 };
const AIM_BOX: MarkerBox = { x: 0, y: 0, w: 0, h: 0 };
const ROBOT_BOX: MarkerBox = { x: 0, y: 0, w: 0, h: 0 };
const OUT: Out = { x: 0, y: 0, visible: false };
const ZONE = { x0: 0, y0: 0, x1: 0, y1: 0 };
/** the thing to look at (`aim`), ring and all: ground the main label may never cover */
const AIM_SHAPE: MarkerBox = { x: 0, y: 0, w: 0, h: 0 };
/** a hive cell reaches a little past the ring round its middle */
const AIM_KEEP = 1.15;

/** the ring round `aim`, as the current path with its extent in `BOUNDS` */
const traceAim = (ctx: CanvasRenderingContext2D, aim: NonNullable<TutorialTarget['aim']>, view: MarkerView): boolean =>
  aim.z !== undefined && inScene(view) ? traceRaised(ctx, view, aim.x, aim.y, aim.z, aim.r, OUT) : trace(ctx, view, aim.x, aim.y, aim.r, 0, 0, OUT);

export function drawTutorialMarker(ctx: CanvasRenderingContext2D, t: TutorialTarget, robot: MarkerRobot | null, view: MarkerView, m: MarkerMemo, tMs: number): void {
  const p = pulse(tMs);
  const out = OUT;
  const wt = view.weight;
  END.x = t.kind === 'spot' ? t.x : (t.x0 + t.x1) / 2;
  END.y = t.kind === 'spot' ? t.y : (t.y0 + t.y1) / 2;
  if (m.main.text !== t.label) {
    m.px = m.ex = NaN;
  }
  ctx.save();
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // the line from the robot, so the eye is led across the field instead of searching it
  if (robot) drawLead(ctx, robot, t, END, view, m, out, tMs);
  const body = robot && robotBox(view, robot, out, ROBOT_BOX) ? ROBOT_BOX : null;

  // the main shape
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK_SOFT;
  let seen: boolean;
  let shown = 1;
  if (t.kind === 'spot') {
    if (trace(ctx, view, t.x, t.y, t.r + 1 + p * 5, 0, 0, out)) {
      ctx.globalAlpha = 1 - p;
      ctx.lineWidth = 2 * wt;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    seen = trace(ctx, view, t.x, t.y, t.r, 0, 0, out);
    if (seen) {
      ctx.fill();
      ctx.lineWidth = 3 * wt;
      ctx.stroke();
    }
  } else {
    zoneOutline(t, view, ZONE);
    seen = trace(ctx, view, ZONE.x0, ZONE.y0, 0, ZONE.x1, ZONE.y1, out);
    if (seen) {
      ctx.globalAlpha = 0.6 + 0.4 * p;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.lineWidth = 3 * wt;
      ctx.setLineDash([10 * wt, 7 * wt]);
      ctx.lineDashOffset = reduced() ? 0 : -((tMs / 40) % 17) * wt;
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  if (t.edges?.length) drawEdges(ctx, t.edges, view, p, out);

  // its label is placed first and drawn last, so the quiet one makes way for it
  const whole = seen;
  if (seen) {
    Object.assign(MAIN, BOUNDS);
    SHAPE_BOX.x = BOUNDS.left;
    SHAPE_BOX.y = BOUNDS.top;
    SHAPE_BOX.w = BOUNDS.right - BOUNDS.left;
    SHAPE_BOX.h = BOUNDS.bottom - BOUNDS.top;
  } else seen = anchorAt(view, END.x, END.y, Z, MAIN, out);
  const lane = t.kind === 'zone' && t.lane === true;
  // "Shoot from here" lay across the hive to hit on the smallest phone, and read as the hive's name. With no other
  // place it is left out: the ring is there, and the card says to stop on it.
  let aimed: MarkerBox | null = null;
  if (t.aim && traceAim(ctx, t.aim, view)) {
    aimed = AIM_SHAPE;
    aimed.w = (BOUNDS.right - BOUNDS.left) * AIM_KEEP;
    aimed.h = (BOUNDS.bottom - BOUNDS.top) * AIM_KEEP;
    aimed.x = (BOUNDS.left + BOUNDS.right - aimed.w) / 2;
    aimed.y = (BOUNDS.top + BOUNDS.bottom - aimed.h) / 2;
  }
  if (seen) {
    let sides = ANY_SIDE;
    if (lane) {
      const right = laneAnchor(view, t, END, MAIN, out);
      sides = inScene(view) ? (right ? LANE_RIGHT_3D : LANE_LEFT_3D) : right ? LANE_RIGHT : LANE_LEFT;
    }
    MAIN.top = Math.max(MAIN.top, MAIN.cy - view.reach);
    MAIN.bottom = Math.min(MAIN.bottom, MAIN.cy + view.reach);
    sizeText(ctx, m.main, t.label, view.font, 700);
    shown = placeLabel(m.main, MAIN, m.main.width + 18, view.font + 11, lane ? SIDE_GAP : POINTER_GAP, sides, view, body, aimed, tMs, MAIN_BOX) * soften(m.main, MAIN_BOX, view, aimed);
  }
  const alpha = seen ? shown * (body ? clearOfRobot(boxGap(MAIN_BOX, body)) : 1) : 0;
  if (t.aim) drawAim(ctx, t.aim, view, m.aim, body, alpha > 0.02 ? MAIN_BOX : null, whole ? SHAPE_BOX : null, p, tMs);
  if (seen) {
    if (!lane) drawPointer(ctx, MAIN_BOX, MAIN, body, view, p, shown);
    if (alpha > 0.02) drawLabel(ctx, m.main, MAIN_BOX, alpha);
  }
  ctx.restore();
}

/**
 * THE SECOND THING WORTH SEEING (`TutorialTarget.aim`), not a place to drive to: a thin still ring
 * and a smaller name, with no fill, lead or pointer. Nothing in it moves, because movement is what
 * draws the eye to the main marker. Its label gives way to the main one, never the other way round.
 * Two exceptions to "no pointer": with the card over the thing itself, the label beside the card points
 * back at it. And with a height (`aim.z`) the 3D ring stands round the thing and not on the floor below,
 * its label beside it, because over it is the shot's own arc. Seen from above, on the floor in front of it.
 */
const RAISED_SIDES: readonly Side[] = ['right', 'left', 'above', 'below', ...CORNERS];
function drawAim(ctx: CanvasRenderingContext2D, aim: NonNullable<TutorialTarget['aim']>, view: MarkerView, m: LabelMemo, robot: MarkerBox | null, main: MarkerBox | null, shape: MarkerBox | null, p: number, tMs: number): void {
  ctx.strokeStyle = INK;
  const z = inScene(view) ? aim.z : undefined;
  fromAbove = false;
  if (traceAim(ctx, aim, view)) {
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 1.5 * view.weight;
    ctx.stroke();
  } else if (!anchorAt(view, aim.x, aim.y, z ?? Z, BOUNDS, OUT)) {
    return;
  }
  const sides = aim.z === undefined ? ANY_SIDE : z === undefined || fromAbove ? FLOOR_FIRST : RAISED_SIDES;
  // off the canvas altogether: the main label may be brought back to the edge, this one is not worth it.
  // It goes with the last of its ring, not in one frame after it.
  const left = clamp01(Math.min(BOUNDS.right, view.w - BOUNDS.left, BOUNDS.bottom, view.h - BOUNDS.top) / 16);
  if (left === 0) return;
  const px = view.font - 2;
  sizeText(ctx, m, aim.label, px, 600);
  const k = view.keepOut;
  const covered = k !== null && BOUNDS.cx >= k.x && BOUNDS.cx <= k.x + k.w && BOUNDS.cy >= k.y && BOUNDS.cy <= k.y + k.h;
  let alpha = 0.85 * left * placeLabel(m, BOUNDS, m.width + 14, px + 9, covered ? POINTER_GAP : 6, sides, view, robot, main, tMs, AIM_BOX, shape);
  if (robot) alpha *= clearOfRobot(boxGap(AIM_BOX, robot));
  alpha *= soften(m, AIM_BOX, view, main);
  if (covered) drawPointer(ctx, AIM_BOX, BOUNDS, robot, view, p, alpha);
  if (alpha > 0.02) drawLabel(ctx, m, AIM_BOX, alpha);
}
