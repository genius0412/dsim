/**
 * WHERE THE WINTER DECOR STANDS (`scene/renderWinter.ts`), as numbers only: no three.js. Field inches,
 * +x audience right, +y away from the audience, z up.
 *
 * THE RULE EVERY PLACE HERE KEEPS: nothing stands between an eye and the field. A sight line runs from
 * an eye to the field, so it stays inside any convex region that holds both. Three regions are used:
 *   - a modelled room: the row's `cameraRoom` box, which holds every eye. The decor is outside it.
 *   - a hall, an arena, outdoors: the 620-in circle the orbit eye can reach. The decor is past it, or
 *     behind the line the stands hold the cameras to (`venueCameraRoom`).
 *   - NEARER than that (a studio's floor curves up at 430 in, and an empty hall's far walls are out of
 *     most frames): the piece is marked `near`, and an eye further out than `WINTER_NEAR_EYE_R` does
 *     not draw it, as an eye above the rig does not draw the rig.
 * The RENDER lane sweeps every in-match eye against what this file places, and tests the modelled
 * rooms' own triangles, so a place that floats, sinks into a wall or crosses a sight line fails there.
 */
import { dcos, dsin } from '../../../math';
import type { EnvironmentDef, VenueSpec } from './environments';

export type WinterLevel = 'low' | 'medium' | 'high';

export interface WinterTree {
  x: number;
  y: number;
  /** the floor it stands on */
  z: number;
  h: number;
  /** wrapped boxes on its skirt */
  gifts?: number;
  /** a wild tree outdoors: no skirt, no lights, no ornaments */
  wild?: boolean;
  /** drawn only for an eye inside `WINTER_NEAR_EYE_R` */
  near?: boolean;
}

/** a line hung between supports: string lights, or a garland with lights in it */
export interface WinterRun {
  /** the supports, in order; the line sags `sag` between each two */
  at: readonly (readonly [number, number, number])[];
  sag: number;
  /** what holds a support: an arm this far to the wall behind it, a post down to `z`, or nothing
   * (it rests on the thing it is hung along) */
  arm?: readonly [number, number];
  postZ?: number;
  /** as a tree's */
  near?: boolean;
}

export interface WinterSnow {
  /** the cleared pad round the field, half its length and width: the ground in here keeps its own
   * colour */
  padX: number;
  padY: number;
  outerR: number;
  ground: number;
  color: number;
}

export interface WinterLayout {
  /** the room's own light, as a multiplier on the decor's colours: a hall with its dim house baked in
   * is darker than the rig that lights the field in it */
  tone: number;
  trees: WinterTree[];
  /** string lights */
  lights: WinterRun[];
  /** fir garland */
  garlands: WinterRun[];
  snow?: WinterSnow;
}

/** the ground every venue lies on (`renderVenue.ts`, `GROUND_Z`; the models are built to it) */
export const WINTER_FLOOR_Z = -0.75;
/** how far the orbit eye reaches (`ORBIT_RADIUS_MAX`): decor with no box to stand outside of is past it */
export const WINTER_EYE_R = 620;
/** an eye further than this from the field's middle does not draw a `near` piece, and no near piece
 * comes inside it. Past every match camera's default framing, short of the first of them */
export const WINTER_NEAR_EYE_R = 344;
/**
 * BEHIND THE HIVE, as each driver sees it, stays as plain as the room is: no tree stands in this band
 * either side of the line across the field, out to its widest bough. Not in the way there, but a snowy
 * tree behind a clear CELL is a busier thing to read the CELL against.
 */
export function behindHive(t: { x: number; y: number }, radius: number): boolean {
  const d = Math.abs(t.x) + 208;
  return Math.abs(t.x) > 100 && Math.abs(t.y) - radius < d * 0.165;
}
/** the narrowest an enclosed venue is built (`VENUE_MIN_HALF`) */
const MIN_HALF = 660;

/** evenly spaced supports from `a` to `b`, `n` spans */
function supports(a: readonly [number, number, number], b: readonly [number, number, number], n: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
  }
  return out;
}

/** deterministic noise, `renderVenue.ts`'s own hash: the same decor on every machine, every time */
export function winterRand(i: number): number {
  let t = (i * 0x9e3779b1) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** a hall or an arena built from boxes: trees by the far walls, lights along the walls, and a rail
 * with a garland in front of the stands where it has them */
function hall(spec: VenueSpec, stands: boolean): WinterLayout {
  const half = Math.max(spec.half, MIN_HALF);
  const z = WINTER_FLOOR_Z;
  const h = Math.min(spec.ceil * 0.52, 150);
  const trees: WinterTree[] = [];
  const garlands: WinterRun[] = [];
  const lights: WinterRun[] = [];
  // the columns stand 18 in proud of the wall, so the line hangs just in front of them
  const wx = half - 21;
  const top = Math.min(134, spec.ceil * 0.62);
  for (const sx of [-1, 1]) {
    lights.push({ at: supports([sx * wx, -(half - 34), top], [sx * wx, half - 34, top], 8), sag: 24, arm: [sx * 20, 0] });
  }
  if (stands) {
    // the front riser (`standTier`), and the line the cameras are held to 30 in in front of it
    const front = half - 24 - 6 * 32;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) trees.push({ x: sx * (half - 74), y: sy * (front - 52), z, h, gifts: 4 });
    const y = front - 9;
    const reach = half - 150;
    for (const sy of [-1, 1]) {
      // three lengths, with an aisle between them
      for (const [a, b] of [[-reach, -reach / 3 - 26], [-reach / 3 + 26, reach / 3 - 26], [reach / 3 + 26, reach]]) {
        garlands.push({ at: supports([a, sy * y, 38], [b, sy * y, 38], Math.max(2, Math.round((b - a) / 62))), sag: 9, postZ: z });
      }
    }
  } else {
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) trees.push({ x: sx * (half - 72), y: sy * 338, z, h, gifts: 2 });
      trees.push({ x: sx * 306, y: 268, z, h: Math.min(h, 118), gifts: 4, near: true });
    }
    garlands.push({ at: supports([-206, 366, 36], [206, 366, 36], 6), sag: 9, postZ: z, near: true });
    lights.push({ at: supports([-(half - 34), wx, top], [half - 34, wx, top], 8), sag: 24, arm: [0, 20] });
    lights.push({ at: supports([-(half - 34), -wx, top], [half - 34, -wx, top], 8), sag: 24, arm: [0, -20] });
  }
  return { tone: 1, trees, lights, garlands };
}

/** a studio: two trees and one string of lights on three posts, on the flat of the sweep */
function studio(): WinterLayout {
  const z = WINTER_FLOOR_Z;
  return {
    tone: 1,
    trees: [
      { x: 306, y: 268, z, h: 118, gifts: 3, near: true },
      { x: -306, y: 268, z, h: 118, gifts: 3, near: true },
    ],
    lights: [{ at: [[-204, 350, 84], [0, 400, 84], [204, 350, 84]], sag: 18, postZ: z, near: true }],
    garlands: [],
  };
}

/** outdoors: snow round a cleared pad, a snowed-in treeline, and a few lit trees past the cameras */
function outdoor(id: string, spec: VenueSpec): WinterLayout {
  const z = WINTER_FLOOR_Z;
  // a snowfield under each sky: bright enough to be snow, and dull enough that a clear CELL still stands out against it
  const color = id === 'night' ? 0x6c717a : id === 'sunset' ? 0x9d9ba6 : 0x98a3ad;
  const trees: WinterTree[] = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) trees.push({ x: sx * 664, y: sy * 312, z: z - 5, h: 158 });
  let n = 0;
  for (let i = 0; i < 68; i++) {
    const a = ((i + winterRand(9000 + i) * 0.85) / 68) * Math.PI * 2;
    const r = 1010 + winterRand(9100 + i) * 560;
    n++;
    const h = 170 + winterRand(9200 + n) * 190;
    if (behindHive({ x: dcos(a) * r, y: dsin(a) * r }, h * 0.35)) continue;
    trees.push({ x: dcos(a) * r, y: dsin(a) * r, z: z - 6, h, wild: true });
  }
  return {
    tone: 1,
    trees,
    lights: [-1, 1].map((sx) => ({ at: supports([sx * 662, -216, 112], [sx * 662, 216, 112], 4), sag: 20, postZ: z })),
    garlands: [],
    snow: { padX: 286, padY: 214, outerR: spec.half * 1.32, ground: spec.floor, color },
  };
}

/**
 * THE MODELLED ROOMS, each measured off its own triangles (2026-12-26, a ray and an occupancy map per
 * room): `scripts/smoke-biobuzz/winterDecor.ts` repeats the measurement against the shipped file.
 */
const MODELS: Record<string, () => WinterLayout> = {
  /**
   * Houston's hall: our stage deck is at the floor's plane and the hall floor a 24-in riser under it.
   * Free floor outside the camera box: the gap in the drape west of the scorers' tables, the one
   * between the two pairs of tables, and the open floor off the stage's near end. The
   * tables' cloth front is at y 153.8 with its top at 5.3; the drape's rail is at y 202, z 69; the
   * grandstand's front rail at y −473, z 12.
   */
  grb: () => {
    const hallZ = -24.75;
    const table = (a: number, b: number): WinterRun => ({ at: supports([a, 151.6, 5.4], [b, 151.6, 5.4], 3), sag: 5 });
    const rail = (a: number, b: number): WinterRun => ({ at: supports([a, -470.4, 12], [b, -470.4, 12], Math.round((b - a) / 58)), sag: 8 });
    return {
      tone: 0.62,
      trees: [
        { x: -250, y: 175, z: hallZ, h: 128, gifts: 4 },
        { x: 252, y: 165.5, z: hallZ, h: 98, gifts: 2 },
        { x: -396, y: -196, z: hallZ, h: 128, gifts: 4 },
      ],
      lights: [
        { at: supports([-186, 198.6, 69], [562, 198.6, 69], 11), sag: 11 },
        { at: supports([-466, 58, 69], [-354, 58, 69], 2), sag: 9 },
      ],
      garlands: [table(-104, -18), table(16, 108), table(299, 389), table(418, 510), rail(-186, 96), rail(146, 412), rail(458, 742)],
    };
  },
  /** the auditorium's stage: its back wall at y 390.7 with the screen on the middle 480 in, planters
   * either side of it, and slanted wings from x ±515 */
  'events-stage': () => {
    const z = WINTER_FLOOR_Z;
    return {
      tone: 0.9,
      trees: [
        { x: -330, y: 326, z, h: 150, gifts: 4 },
        { x: 512, y: 296, z, h: 150, gifts: 4 },
        { x: 574, y: 176, z, h: 122, gifts: 3 },
        { x: -574, y: 176, z, h: 122, gifts: 3 },
      ],
      lights: [
        { at: supports([-506, 386, 150], [-252, 386, 150], 3), sag: 20, arm: [0, 4] },
        { at: supports([252, 386, 150], [506, 386, 150], 3), sag: 20, arm: [0, 4] },
      ],
      garlands: [],
    };
  },
  /** the gym: end walls at x −401 and 404, the bleachers' first step at y 206.9 and −244.7 */
  'basketball-court': () => {
    const z = WINTER_FLOOR_Z;
    const rail = (y: number, a: number, b: number): WinterRun => ({ at: supports([a, y, 36], [b, y, 36], Math.max(2, Math.round((b - a) / 60))), sag: 9, postZ: z });
    return {
      tone: 1,
      trees: [
        { x: 350, y: 146, z, h: 122, gifts: 4 },
        { x: -350, y: 146, z, h: 122, gifts: 4 },
        { x: 350, y: -186, z, h: 122, gifts: 4 },
        { x: -350, y: -186, z, h: 122, gifts: 4 },
      ],
      lights: [
        { at: supports([-398, -240, 132], [-398, 202, 132], 4), sag: 22, arm: [-4, 0] },
        { at: supports([400, -240, 132], [400, 202, 132], 4), sag: 22, arm: [4, 0] },
      ],
      garlands: [rail(198, -300, -140), rail(198, -100, 140), rail(198, 180, 300), rail(-236, -300, -176), rail(-236, -136, 100), rail(-236, 140, 300)],
    };
  },
  /** the steel shed: frames every 234 in from y 96, their faces at x −370.6 and 385.5, the plane's
   * nose at y 296 and its wing at y 410 */
  'aircraft-hangar': () => {
    const z = WINTER_FLOOR_Z;
    const ys = [-372, -255, -138, -21, 96, 213, 330, 447, 564];
    return {
      tone: 0.95,
      trees: [
        { x: 180, y: 340, z, h: 120, gifts: 4 },
        { x: -180, y: 340, z, h: 120, gifts: 4 },
        { x: 324, y: 214, z, h: 96, gifts: 2 },
        { x: -314, y: 214, z, h: 100, gifts: 2 },
        { x: 324, y: -214, z, h: 96, gifts: 2 },
        { x: -314, y: -214, z, h: 100, gifts: 2 },
      ],
      lights: [
        { at: ys.map((y) => [-366, y, 122] as const), sag: 20, arm: [-9, 0] },
        { at: ys.map((y) => [380, y, 122] as const), sag: 20, arm: [7, 0] },
      ],
      garlands: [],
    };
  },
};

/** the ids with a measured room of their own */
export const WINTER_MODEL_IDS: readonly string[] = Object.keys(MODELS);

/**
 * The layout for the venue that is LIVE: `model` when the row's modelled room is in, false for its
 * generated one (Low and Medium, a room whose file failed). `stands`: whether that generated room
 * built its seating (`bbVenueDetail` high). Null for a modelled room nobody measured.
 */
export function winterLayout(def: Pick<EnvironmentDef, 'id' | 'venue'>, model: boolean, stands: boolean): WinterLayout | null {
  if (model) return MODELS[def.id]?.() ?? null;
  const spec = def.venue;
  if (spec.kind === 'outdoor') return outdoor(def.id, spec);
  if (spec.kind === 'studio') return studio();
  return hall(spec, stands && spec.stands === true);
}
