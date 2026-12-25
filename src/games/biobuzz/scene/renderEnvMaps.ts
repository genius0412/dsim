/**
 * THE GENERATED ENVIRONMENT MAPS' SOURCES: the painted domes, three's own procedural room and the HDRIs. A lazy
 * chunk that `renderEnvironment.ts` fetches (`loadEnvMaps`) and runs through the PMREM.
 */
import type * as THREE from 'three';
import { loadOptionalChunk } from '../../../optionalChunks';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { EnvironmentLook } from '../graphics/environments';
import type { EnvironmentId } from '../graphics/settings';

/** three's own procedural room, a throwaway scene of ~12 boxes */
export function roomScene(): THREE.Scene {
  return new RoomEnvironment();
}

/** the painted dome's size. 768 × 384 is two mip levels above what `PMREMGenerator` actually
 * consumes for the irradiance term and enough for the truss/silhouette to survive the background
 * blur as STRUCTURE rather than as a smear. Bigger buys nothing: the source is thrown away the
 * moment the mip chain exists, exactly as the HDRI's is. */
const SKY_W = 768;
const SKY_H = 384;

/** a hex as `#rrggbb`, for the canvas 2D API. */
function hex(c: number): string {
  return `#${c.toString(16).padStart(6, '0')}`;
}

/** DETERMINISTIC noise for the star field — the same dome every time this is painted, on every
 * machine. `Math.random` here would make a replay export's first frame differ from its second
 * and from everybody else's. */
function starRand(i: number): number {
  let t = (i * 0x9e3779b1) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** row on the canvas for an elevation in degrees (+90 = zenith at row 0). */
function rowForEl(el: number): number {
  return ((90 - el) / 180) * SKY_H;
}

/**
 * PAINT one `EnvironmentLook` onto an equirectangular canvas.
 *
 * Deliberately flat and cheap: this runs once per id, on the frame the player picks it, and the
 * blur the background is drawn with (`look.blur`) is doing most of the work of making it read as
 * a place rather than as a painting. Anything more detailed would be thrown away by that blur and
 * by the PMREM's own filtering.
 */
export function paintSky(look: EnvironmentLook): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = SKY_W;
  cv.height = SKY_H;
  const g = cv.getContext('2d')!;

  // the vertical gradient, zenith to nadir
  const grad = g.createLinearGradient(0, 0, 0, SKY_H);
  for (const [t, c] of look.sky) grad.addColorStop(Math.min(1, Math.max(0, t)), hex(c));
  g.fillStyle = grad;
  g.fillRect(0, 0, SKY_W, SKY_H);

  // STARS, in the upper dome only — below the horizon is a floor, and a star under it reads as a
  // speck of dirt on the lens.
  if (look.stars) {
    g.fillStyle = '#ffffff';
    for (let i = 0; i < 420; i++) {
      const x = starRand(i * 3) * SKY_W;
      const y = starRand(i * 3 + 1) * SKY_H * 0.46;
      const a = 0.25 + starRand(i * 3 + 2) * 0.6;
      g.globalAlpha = a * (1 - y / (SKY_H * 0.5)); // thinner toward the horizon, as a real sky is
      g.fillRect(x, y, 1.2, 1.2);
    }
    g.globalAlpha = 1;
  }

  // THE TRUSS / STRIP-LIGHT RING — a bright bar at one elevation, all the way round. Drawn with a
  // soft vertical falloff so it lights the dome around it instead of reading as a cut-out slot.
  if (look.truss) {
    const cy = rowForEl(look.truss.el);
    const half = (look.truss.h / 180) * SKY_H;
    const halo = g.createLinearGradient(0, cy - half * 3, 0, cy + half * 3);
    halo.addColorStop(0, 'rgba(0,0,0,0)');
    halo.addColorStop(0.5, hex(look.truss.color));
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = 0.5;
    g.fillStyle = halo;
    g.fillRect(0, cy - half * 3, SKY_W, half * 6);
    g.globalAlpha = 1;
    g.fillStyle = hex(look.truss.color);
    g.fillRect(0, cy - half, SKY_W, half * 2);
  }

  // A LAMP — a single soft disc (the sun, or a bank of ceiling lamps). `az` is a fraction round
  // the dome; the map's own zero azimuth is arbitrary, so this is a PLACEMENT, not a direction
  // the key light is derived from (`rig.sun` is that, and the two are set together by hand).
  if (look.lamp) {
    const cx = ((look.lamp.az % 360) / 360) * SKY_W;
    const cy = rowForEl(look.lamp.el);
    const r = (look.lamp.r / 180) * SKY_H;
    // drawn three times across the seam so a lamp near azimuth 0 is not sliced in half
    for (const dx of [-SKY_W, 0, SKY_W]) {
      const rg = g.createRadialGradient(cx + dx, cy, 0, cx + dx, cy, r);
      rg.addColorStop(0, hex(look.lamp.color));
      rg.addColorStop(0.45, `${hex(look.lamp.color)}80`);
      rg.addColorStop(1, `${hex(look.lamp.color)}00`);
      g.fillStyle = rg;
      g.fillRect(cx + dx - r, cy - r, r * 2, r * 2);
    }
  }

  // THE SILHOUETTE — a toothed dark band below the horizon: stands, bleachers, shelving. The
  // teeth are what stop it reading as a second gradient stop; their heights come from the same
  // deterministic noise the stars do.
  if (look.silhouette) {
    const s = look.silhouette;
    const y0 = s.top * SKY_H;
    const y1 = s.bottom * SKY_H;
    g.globalAlpha = s.alpha;
    g.fillStyle = hex(s.color);
    g.fillRect(0, (y0 + y1) / 2, SKY_W, SKY_H - (y0 + y1) / 2);
    const w = SKY_W / s.teeth;
    for (let i = 0; i < s.teeth; i++) {
      const h = (y1 - y0) * (0.35 + starRand(i * 7 + 11) * 0.65);
      g.fillRect(i * w, (y0 + y1) / 2 - h, w * 0.94, h);
    }
    g.globalAlpha = 1;
  }

  return cv;
}

/**
 * IDS WHOSE `.hdr` HAS ALREADY FAILED TO LOAD IN THIS DOCUMENT.
 *
 * ⚠️ MODULE SCOPE, unlike the PMREM `cache` below — and the two are opposites for a reason. A
 * generated texture belongs to ONE renderer (a PMREM is GL-context-bound, and the gallery mounts
 * several scenes), so caching it per scene is mandatory. Whether a URL can be fetched is a
 * property of the NETWORK and the page's CSP, so re-asking per scene only reproduces the same
 * refusal: the failure has to outlive the scene or it is not remembered at all.
 *
 * ⚠️ IT COUNTS, IT DOES NOT BLACKLIST ON THE FIRST MISS. One refusal is what a mobile blip, a
 * captive portal or a proxy hiccup looks like, and a document is a whole Electron run — so
 * remembering it forever meant one bad second cost a player the real environment until they
 * restarted the app. Two tries, then the stand-in: a transient failure recovers on the next
 * scene build, a host the client genuinely cannot reach still stops being re-requested.
 */
const HDRI_MAX_TRIES = 2;
const failedHdri = new Map<EnvironmentId, number>();
/**
 * ⚠️ AND THE COUNT EXPIRES. Two blips in one long Electron run still meant the stand-in until a
 * restart, so a spent count is forgotten `HDRI_RETRY_MS` after its last miss (and a success clears
 * it outright). An unreachable host is then asked once per window, not once per scene build.
 */
const HDRI_RETRY_MS = 5 * 60_000;
const hdriFailedAt = new Map<EnvironmentId, number>();

/** has this `.hdr` failed too often, too lately, to ask for again? */
export function hdriRefused(id: EnvironmentId): boolean {
  if (Date.now() - (hdriFailedAt.get(id) ?? 0) >= HDRI_RETRY_MS) failedHdri.delete(id);
  return (failedHdri.get(id) ?? 0) >= HDRI_MAX_TRIES;
}

/**
 * ⚠️ ONLY THE FETCH COUNTS AGAINST THE URL. What the caller does next runs on the GPU, and a context
 * loss there would have recorded a download that actually succeeded as an unreachable host.
 */
export async function fetchHdri(id: EnvironmentId, url: string): Promise<THREE.DataTexture> {
  try {
    const { HDRLoader } = await loadOptionalChunk('HDRLoader', () => import('three/examples/jsm/loaders/HDRLoader.js'));
    const src = await new HDRLoader().loadAsync(url);
    failedHdri.delete(id); // it CAN be fetched: earlier misses were blips, not the host
    return src;
  } catch (err) {
    failedHdri.set(id, (failedHdri.get(id) ?? 0) + 1);
    hdriFailedAt.set(id, Date.now());
    throw err;
  }
}
