import * as THREE from 'three';
import { loadOptionalChunk } from '../../../optionalChunks';
import { environmentDef, environmentDefFor, type EnvironmentDef } from '../graphics/environments';
import type { EnvironmentId } from '../graphics/settings';

/**
 * THE ENVIRONMENT MAP — a PAINTED dome, three's own procedural room or a CC0 HDRI fetched from Poly
 * Haven, run through `PMREMGenerator` and handed to the scene (`docs/biobuzz/plan-3d.md` §4.5).
 *
 * ── WHAT A PMREM IS FOR, IN ONE LINE ───────────────────────────────────────────────────────
 * A `MeshStandardMaterial` with nothing to reflect is a flat-shaded polygon. `scene.environment`
 * gives every PBR material in the scene an image to gather light from — the diffuse term from
 * its low-frequency content and the specular term from a roughness-indexed mip chain, which is
 * what `PMREMGenerator` pre-filters. One texture, generated once, read by every material with
 * no per-material wiring.
 *
 * ── THE THREE RULES §4.5 SETS, AND WHERE EACH IS KEPT ──────────────────────────────────────
 *   ON DEMAND   — an HDRI is fetched by `HDRLoader` the first time its id is selected, and
 *                 never otherwise. It is `HDRLoader` and NOT `RGBELoader`: three 0.186 renamed
 *                 it and the old name now logs a deprecation warning on every load, which is a
 *                 line of console noise a player would see for picking a setting. Same loader,
 *                 same `.hdr` parser. It is a chunk of its own too (2026-12-25), fetched with the
 *                 first HDRI: one environment of the list is one.
 *   CACHED      — twice over. Poly Haven's CDN answers `Cache-Control: max-age=14400`, so a
 *                 re-pick inside four hours is a memory-cache hit; and this loader keeps the
 *                 generated PMREM per id for the life of the scene, so switching back and forth
 *                 in the Graphics section costs nothing at all after the first of each.
 *   NEVER BUNDLED — no import, no data URI (`bundleaudit` would see it).
 *
 * ── FAILURE IS A PAINTED ROOM, NOT A BLACK SCENE ───────────────────────────────────────────
 * A blocked CDN, an offline desktop build, a corporate proxy that rewrites `.hdr` to HTML: all
 * of it ends at the same place, a surround that needs no network, plus one event-log line. A 3D
 * view that goes black because a decoration failed to download would be a far worse bug than
 * the one it is reporting.
 *
 * ⚠️ IT IS THE ENTRY'S OWN `hdri.fallback` NOW, NOT `'room'` — a school hall falls back to the
 * painted school gym, a monochrome studio to the dark cyclorama. `'room'` was the flattest
 * surround on the list and, since the venue geometry landed, it also disagreed with the room the
 * scene was still BUILDING around the field: `renderScene` sizes the venue off the environment
 * row, so the old path put a hall's walls, ceiling and bleachers around a field lit by three's
 * generic box. See `graphics/environments.ts`'s `fallback`.
 *
 * ⚠️ AND A FAILURE IS REMEMBERED, WHICH IT WAS NOT. Only successes were cached, so every scene
 * build and every graphics-settings change re-issued a request that had already failed — in the
 * Discord Activity, where the CSP refuses the host outright, that was once per scene for the life
 * of the embed. `failedHdri` below is module-scope on purpose (see it).
 *
 * The CSP case does not even reach here any more: `environmentDefFor` resolves an unfetchable
 * entry to its stand-in BEFORE a loader is built, so the embed takes the ordinary painted path
 * with no request at all. What is left for this file is the TRANSIENT failure.
 */

/** what a background looks like when the environment is a fetched HDRI: blurred enough to
 * read as a surround rather than as a picture somebody hung behind the field, and dimmed so the
 * field — whose own colours are FIXED (§4.5: the HUD's on-field contrast pairs depend on it) —
 * stays the brightest thing on screen. */
const BG_BLUR = 0.4;
const BG_INTENSITY = 0.5;

// ────────────────────────────────────────────────────────── the painted domes (2026-09-21) ──
//
// Eight of the eleven environments are PAINTED rather than fetched — see
// `graphics/environments.ts`'s header for why. The recipe is one equirectangular canvas per id:
// a vertical gradient, then (where the `look` asks for them) a lamp disc, a truss ring, a
// silhouette band and a star field. That canvas goes through the SAME `PMREMGenerator` the HDRI
// path uses, and the mip chain it produces is both `scene.environment` and `scene.background`.
//
// ⚠️ **ONE TEXTURE FOR BOTH, AND THROUGH THE PMREM EVEN WHEN THE LIGHTING IS OFF.** A raw
// `CanvasTexture` assigned to `scene.background` is a plain 2D map to three's background pass and
// `backgroundBlurriness` does nothing to it; the PMREM output carries `CubeUVReflectionMapping`,
// which is the branch that reads the blurriness uniform. It is also what keeps a picked
// environment looking the same whether the IBL row is on or off — only the light-gathering
// changes, never the picture behind the field.

/**
 * ⚠️ **THE ENVIRONMENT MAP IS SAMPLED IN THREE'S OWN Y-UP FRAME AND THIS SCENE IS Z-UP.**
 *
 * Every camera in `scene/` sets `up = (0,0,1)` and every position in this directory is field
 * inches with z up — which is a choice about the SCENE GRAPH, and an environment map does not
 * live in the scene graph. `textureCubeUV` is handed a world direction and three's convention for
 * an equirectangular map is +y = the zenith, so an unrotated map lies on its SIDE here: its
 * ceiling points at the rear wall and its floor at the audience. Nothing looked obviously wrong
 * while the only maps were a photographed hall and a white studio (both near-symmetric about
 * their own vertical), and it is glaring the moment a dome has a horizon in it.
 *
 * ⚠️ AND THE SIGN IS `+π/2`, WHICH IS NOT THE ONE THE ARITHMETIC ALONE GIVES. Rotating a world
 * direction by −π/2 about X is what maps world +z onto the map's +y, and that is what was tried
 * first — it painted the sunset dome UPSIDE DOWN (orange at the zenith, night blue underfoot),
 * measured. `WebGLRenderer` negates all three Euler components before building the matrix it
 * hands the shader ("accommodate left-handed frame"), so the rotation a scene ASKS for and the
 * one the sampler applies are inverses of each other. Written out rather than left as a
 * mysterious `+`: the next person to derive this on paper will get `-` too.
 */
const MAP_ROT = new THREE.Euler(Math.PI / 2, 0, 0);

/**
 * WHAT PAINTS A DOME AND BUILDS THE ROOM'S LIGHT (`renderEnvMaps.ts`): a chunk of its own, because Low
 * and Medium in the practice room, their default, draw with neither. The scene and the preview fetch
 * it before their first frame when the settings want it (`wantsEnvMaps`).
 *
 * ⚠️ AN OPTIONAL CHUNK (`loadOptionalChunk`). Without it the surround is the plain room and no map
 * lights the scene; the next `apply` asks again.
 */
let MAPS: typeof import('./renderEnvMaps') | null = null;
export async function loadEnvMaps(): Promise<void> {
  MAPS ??= await loadOptionalChunk('renderEnvMaps', () => import('./renderEnvMaps')).catch(() => null);
}

/** do these settings draw with a generated map: a painted dome, or any light from the environment? */
export function wantsEnvMaps(s: { environment: EnvironmentId; envLighting: boolean }): boolean {
  return s.envLighting || !!environmentDefFor(s.environment).look;
}

/** THE LIGHT-GATHERING `.hdr` OF AN ENTRY, AND ITS PAINTED STAND-IN — a fetched HDRI's (Poly
 * Haven, cross-origin). Null for a generated entry. */
function lightSource(def: EnvironmentDef): { url: string; fallback: EnvironmentId } | null {
  if (def.hdri) return { url: def.hdri.url, fallback: def.hdri.fallback };
  return null;
}

/**
 * THE LIGHT RIG, APPLIED — the one place an environment's `rig` reaches the renderer.
 *
 * Called from `renderScene.ts`'s `applyQuality` on every settings change, beside the rest of
 * §4.4's rows. `ibl` picks which of the two hemisphere intensities the rig carries: with the
 * environment map off, the hemisphere is most of the ambient term there is and has to carry more.
 *
 * ⚠️ THE BUILDER PREVIEW IS NOT TOUCHED BY ANY OF THIS. It lights from `renderCore.ts`'s shared
 * constants, which are what `BASE_RIG` copies, so a robot in the garage and the same robot on the
 * field still agree — a preview whose lighting followed the match's ENVIRONMENT would show a
 * different-coloured chassis depending on a setting that has nothing to do with the build.
 */
export function applyEnvironmentRig(
  renderer: THREE.WebGLRenderer,
  hemi: THREE.HemisphereLight,
  sun: THREE.DirectionalLight,
  def: EnvironmentDef,
  ibl: boolean,
): void {
  const r = def.rig;
  hemi.color.setHex(r.hemiSky);
  hemi.groundColor.setHex(r.hemiGround);
  hemi.intensity = ibl ? r.hemiIbl : r.hemiNoIbl;
  sun.position.set(r.sun[0], r.sun[1], r.sun[2]);
  sun.color.setHex(r.sunColor);
  sun.intensity = r.sunIntensity;
  renderer.toneMappingExposure = r.exposure;
}

export interface BbEnvironment {
  /**
   * Apply `id` to `scene`, replacing whatever is there. Resolves when the map is live; on a
   * failure it resolves having applied that entry's painted `fallback` and called `onEvent`.
   *
   * `lighting` is §4.4's `envLighting` row. FALSE means the map does not light anything —
   * `scene.environment` stays null — but a PROCEDURAL dome is still painted as the background,
   * because it costs no download and the row is about the lighting, not about the picture. An
   * HDRI with the lighting off is the one case that falls back to the room: fetching 1.7 MB for a
   * backdrop is not a trade this setting is offering, which is what it has always said.
   */
  apply(id: EnvironmentId, onEvent?: (line: string) => void, lighting?: boolean): Promise<void>;
  /** the id currently applied — what the background restore logic checks. */
  readonly current: EnvironmentId;
  /** true while a fetch is in flight, for the picker's own busy state. */
  readonly loading: boolean;
  /** re-read the themed backdrop colour (the theme changed) — a no-op while an HDRI is the
   * background, because that one is not themed and must not be overwritten by a colour. */
  refreshBackdrop(hex: number): void;
  dispose(): void;
}

export function createEnvironment(renderer: THREE.WebGLRenderer, scene: THREE.Scene, backdropHex: number): BbEnvironment {
  const pmrem = new THREE.PMREMGenerator(renderer);

  /** generated maps, per id, for the life of this scene. A PMREM is renderer-bound, so this
   * cache cannot be module-scope: two scenes (the gallery mounts several) would hand each
   * other's GL context a texture it has never seen. */
  const cache = new Map<EnvironmentId, THREE.Texture>();
  const backdrop = new THREE.Color(backdropHex);
  let current: EnvironmentId = 'room';
  let loading = false;
  // see `MAP_ROT` — this scene is z-up and an environment map is not
  scene.backgroundRotation.copy(MAP_ROT);
  scene.environmentRotation.copy(MAP_ROT);
  /** bumped on every `apply`, so a slow HDRI that lands after the player has picked something
   * else is dropped instead of replacing the newer choice. */
  let epoch = 0;
  let disposed = false;

  const roomTexture = (): THREE.Texture | null => {
    const hit = cache.get('room');
    if (hit || !MAPS) return hit ?? null;
    const room = MAPS.roomScene();
    const tex = pmrem.fromScene(room, 0.04).texture;
    // `RoomEnvironment` is a throwaway scene of ~12 boxes; the PMREM has already consumed it
    room.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        for (const mat of mats) mat.dispose();
      }
    });
    cache.set('room', tex);
    return tex;
  };

  /** the room is the environment AND the themed letterbox behind the field. */
  const applyRoom = (lighting = true): void => {
    scene.environment = lighting ? roomTexture() : null;
    scene.background = backdrop;
    scene.backgroundBlurriness = 0;
    scene.backgroundIntensity = 1;
    current = 'room';
  };

  /**
   * A PAINTED DOME, through the same PMREM the HDRI path uses. Cached per id for the life of the
   * scene exactly as an HDRI's is — the canvas, the `CanvasTexture` and the equirect source are
   * all thrown away the moment the mip chain exists, so what is held is one small cube-UV
   * texture per environment the player has actually looked at.
   */
  const skyTexture = (def: EnvironmentDef): THREE.Texture | null => {
    const hit = cache.get(def.id);
    if (hit || !MAPS) return hit ?? null;
    const src = new THREE.CanvasTexture(MAPS.paintSky(def.look!));
    src.mapping = THREE.EquirectangularReflectionMapping;
    src.colorSpace = THREE.SRGBColorSpace;
    const tex = pmrem.fromEquirectangular(src).texture;
    src.dispose();
    cache.set(def.id, tex);
    return tex;
  };

  /** a painted environment: the dome is the surround always, and the light-gathering map only
   * when §4.4's `envLighting` row is on. */
  const applySky = (def: EnvironmentDef, lighting: boolean): void => {
    const tex = skyTexture(def);
    if (!tex) return applyRoom(false);
    scene.environment = lighting ? tex : null;
    scene.background = tex;
    scene.backgroundBlurriness = def.look!.blur;
    scene.backgroundIntensity = def.look!.intensity;
    current = def.id;
  };

  /** the painted stand-in for a fetched entry we cannot have — see `EnvironmentDef.hdri.fallback`.
   * A stand-in is required to be a PAINTED entry, and
   * the `look` guard is the belt to that brace: a mistyped id resolves through `environmentDef` to
   * the room, which still needs no network. */
  const applyFallback = (fallback: EnvironmentId, lighting: boolean): EnvironmentDef => {
    const alt = environmentDef(fallback);
    if (alt.look) applySky(alt, lighting);
    else applyRoom(lighting);
    return alt;
  };

  const applyHdri = (id: EnvironmentId, tex: THREE.Texture): void => {
    scene.environment = tex;
    // THE HDRI IS ALSO THE SURROUND. On the CAD-GLB field path there is no procedural room
    // behind the walls at all (see `renderScene.ts`'s note on `readBackdropColor`), so the
    // background IS most of the picture — leaving it a flat themed colour while the lighting
    // came from a hall would read as a compositing mistake rather than as a setting.
    scene.background = tex;
    scene.backgroundBlurriness = BG_BLUR;
    scene.backgroundIntensity = BG_INTENSITY;
    current = id;
  };

  // ⚠️ NOTHING IS GENERATED HERE. Both owners call `apply` straight after construction, and on
  // Low and Medium that call has the lighting OFF — so a room PMREM built here (69 ms of shader
  // compile and cube render, measured on entering Configure ▸ Robot, 2026-09-26) was thrown away
  // unused, once per scene. The room's letterbox is the state until then.
  applyRoom(false);

  return {
    get current(): EnvironmentId {
      return current;
    },
    get loading(): boolean {
      return loading;
    },
    async apply(id: EnvironmentId, onEvent?: (line: string) => void, lighting = true): Promise<void> {
      if (disposed) return;
      const mine = ++epoch;
      // ⚠️ THE RESOLVED ROW, the same one `renderScene.applyQuality` lights and builds the venue
      // from. On a client whose CSP forbids the HDRI host this is already the painted stand-in,
      // so the fetch below is never even reached there — see `graphics/environments.ts`.
      const def = environmentDefFor(id);
      if (!MAPS && (lighting || def.look)) {
        loading = true;
        await loadEnvMaps();
        if (disposed || mine !== epoch) return;
      }
      if (def.look) {
        loading = false;
        applySky(def, lighting);
        return;
      }
      const source = lightSource(def);
      if (!source) {
        loading = false;
        applyRoom(lighting);
        return;
      }
      // AN HDRI WITH THE LIGHTING OFF IS NOT FETCHED — see `BbEnvironment.apply`. The room is the
      // honest fallback: it is the other environment that needs no network.
      if (!lighting) {
        loading = false;
        applyRoom(false);
        return;
      }
      const cached = cache.get(id);
      if (cached) {
        loading = false;
        applyHdri(id, cached);
        return;
      }
      // ALREADY TRIED, ALREADY REFUSED. Without this the retry ran on every scene build and every
      // graphics-settings change, because only a SUCCESS was ever cached — see `failedHdri`.
      if (!MAPS || MAPS.hdriRefused(id)) {
        loading = false;
        applyFallback(source.fallback, lighting);
        return;
      }
      loading = true;
      // the room lights the scene while the HDRI downloads, as it always did — and the
      // equirectangular shader compiles now, during the fetch, so the swap costs no hitch on the
      // frame it lands on (it used to be compiled at construction, for every scene)
      if (!scene.environment) applyRoom(true);
      pmrem.compileEquirectangularShader();
      try {
        const src = await MAPS.fetchHdri(id, source.url);
        if (disposed || mine !== epoch) {
          src.dispose();
          return;
        }
        src.mapping = THREE.EquirectangularReflectionMapping;
        const tex = pmrem.fromEquirectangular(src).texture;
        // the equirectangular SOURCE is a 1k float texture and is not needed once the mip
        // chain exists — keeping it would hold ~8 MB of GPU memory per environment for nothing
        src.dispose();
        cache.set(id, tex);
        applyHdri(id, tex);
      } catch (err) {
        // the COUNT is recorded at the fetch above, even if a newer pick has landed — that
        // record is about the URL, not about which environment is on screen right now.
        if (disposed || mine !== epoch) return;
        const alt = applyFallback(source.fallback, lighting);
        onEvent?.(`Couldn’t load the ${def.name} environment. Using ${alt.name} instead.`);
        // eslint-disable-next-line no-console
        console.warn(`BIOBUZZ 3D: HDRI environment failed to load; using ${alt.id} instead.`, err);
      } finally {
        if (mine === epoch) loading = false;
      }
    },
    refreshBackdrop(hexColor: number): void {
      backdrop.setHex(hexColor);
      // only the room path paints the background with a colour; an HDRI or a painted dome is a
      // texture and `scene.background` already points at it
      if (current === 'room') scene.background = backdrop;
    },
    dispose(): void {
      disposed = true;
      epoch++;
      scene.environment = null;
      scene.background = null;
      for (const tex of cache.values()) tex.dispose();
      cache.clear();
      pmrem.dispose();
    },
  };
}
