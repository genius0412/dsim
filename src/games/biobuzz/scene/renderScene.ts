import * as THREE from 'three';
import type { GameScene, GameSceneFactory, RobotPreviewFactory, SceneCamera, SceneFrame, SceneOptions, SceneXR } from '../../module';
import type { World } from '../../../types';
import { BB_HALF_X } from '../config';
import {
  CAMERA_PREFS,
  getCameraPref,
  getDriverHeightIn,
  getFreeCamNav,
  resolveSceneCamera,
  fallBackTo2d,
  setCameraPref,
  subscribeCameraPref,
  subscribeDriverHeightIn,
  subscribeFreeCamNav,
  type CameraPref,
} from '../graphics/store';
import { freeCamGesture, subscribeFreeCamReset, type FreeCamNav } from '../graphics/freeCam';
import {
  GFX_PRESETS,
  effectivePixelRatio,
  contextLossTier,
  frameIntervalMs,
  GFX_PRESET_LABEL,
  getGraphics,
  msaaSamples,
  setGraphicsTier,
  shadowBlurRadius,
  shadowBlurSamples,
  shadowMapSize,
  subscribeGraphics,
  wantsPost,
  wantsSurfaces,
  type GraphicsSettings,
  type GraphicsTier,
} from '../graphics/settings';
import {
  applyFirstGuess,
  contextLossTrial,
  createQualityGovernor,
  probeAdapter,
  type EffectsState,
  type QualityGovernor,
} from '../graphics/auto';
import type { GpuTimer } from './renderGpuTimer';
import { installViewKey, viewActionOf } from '../graphics/viewKey';
import { buildBiobuzzField, updateBiobuzzField, type BbFieldHandles } from './renderField';
import { resolveGlbUrl, setClearPanelCap } from './renderFieldGlb';
import { buildBiobuzzElements, setElementDetail, setElementShadows, updateBiobuzzElements, type BbElements, loadElementGeometries } from './renderElements';
import { bbWantsKit, bbLoadKit, bbWheelDetail, buildBiobuzzRobots, updateBiobuzzRobots, type BbRobots } from './renderRobots';
import { lateSettled } from './renderLate';
import { canSplit, createSplitPass, type BbSplitPass } from './renderSplitPass';
import type { BbReticle } from './renderReticle';
import { applyVenueLayers, bbVenueDetail, buildBiobuzzVenue, syncVenueRigLayer, venueCameraRoom } from './renderVenue';
import { createCameras, setCameraTuning, setDriverHeightIn, type BbCameras } from './renderCameras';
import { applyEnvironmentRig, createEnvironment, loadEnvMaps, wantsEnvMaps, type BbEnvironment } from './renderEnvironment';
import { environmentDefFor, type EnvironmentDef } from '../graphics/environments';
import { bbModelDetail, venueAssetUrl, venueBlocked } from '../graphics/venueFiles';
import { createStats, type BbStats } from './renderStats';
import { loadOptionalChunk } from '../../../optionalChunks';
import { subscribeWinter, winterOn } from '../../../winter';
/**
 * `renderXR.ts` is its own LAZY chunk (`xr` in `scripts/bundleaudit.mjs`), fetched by
 * `createBiobuzzScene` only on a browser that can open an immersive session: the scene chunk is
 * within a few KB of its ceiling, and VR is drawn by nobody else. Type-only here.
 */
type XrRigClass = typeof import('./renderXR').BbXR;
type XrRig = InstanceType<XrRigClass>;
import {
  SceneUnsupportedError,
  createSceneLights,
  createSceneRenderer,
  watchContextLoss,
  disposeObject3D,
  gpuProbe,
  releaseRenderer,
  readBackdropColor,
} from './renderCore';

/**
 * THE CHUNK'S TWO ENTRY POINTS, BOTH REACHED THROUGH THIS ONE MODULE SPECIFIER.
 *
 * `src/games/biobuzz/index.ts` fills two module slots — `scene` (the match view, below) and
 * `previewScene` (the robot-builder turntable, `renderPreview.ts`) — and BOTH of them write
 * `import('./scene/renderScene')`. That is deliberate: one dynamic specifier is ONE Rollup
 * chunk, so `bundleaudit`'s `scene` route stays one measurable file. Two specifiers would make
 * three.js a hoisted shared chunk with a facade either side, and a facade carries none of the
 * marker strings that route says `scene` by — both would land in `other` and fail the audit for
 * a reason that has nothing to do with size. `loadRobotPreview` fetches the second slot's own small
 * chunk from inside this one, which it shares everything else with.
 *
 * `SceneUnsupportedError` is re-exported for a plainer reason: it used to be DECLARED here, and
 * a host catching it imports it from here.
 */
export { SceneUnsupportedError } from './renderCore';
/** the turntable (`renderPreview.ts`) is a chunk of its own: a match never fetches it. Its failure is a
 *  screen the player opened failing, so it is not an optional chunk */
export const loadRobotPreview = (): Promise<RobotPreviewFactory> => import('./renderPreview').then((m) => m.createRobotPreviewScene);

/**
 * THE POST-PROCESSING CHUNK'S TYPE, NAMED WITHOUT AN IMPORT STATEMENT. `renderPost.ts` (AO and
 * bloom, Extreme's two effects) is reached ONLY through the `import('./renderPost')` in
 * `syncPost`, so a player who never turns either on never downloads it. A static import (even
 * `import type`, which a later edit could quietly turn into a value import) is the first step to
 * a second importer, and a second importer is what hoists three.js out of this chunk.
 */
type PostModule = typeof import('./renderPost');
type BbPost = ReturnType<PostModule['createPost']>;
/** THE PHYSICAL-MATERIALS CHUNK'S TYPE, the same way and for the same reason as `PostModule`:
 * `renderSurfaces.ts` is reached only through `syncSurfaces`'s `import('./renderSurfaces')` (and
 * the builder preview's own), fetched the first time the `materials` row is `physical`. */
type SurfacesModule = typeof import('./renderSurfaces');
type BbSurfaces = ReturnType<SurfacesModule['createSurfaces']>;

/**
 * DOES THIS SCENE DRAW PHYSICAL MATERIALS? The row (`wantsSurfaces`), AND image-based lighting:
 * a metal's whole look is its reflection, and with `envLighting` off there is no environment map
 * for it to reflect, so a physical aluminium plate would render near black on a Custom that turned
 * the lighting off. The chunk is not fetched in that case either.
 */
function surfacesOn(s: GraphicsSettings): boolean {
  return wantsSurfaces(s) && s.envLighting;
}

/**
 * ⚠️ `SceneQuality` / `QUALITY` ARE GONE. They were a module CONSTANT at "Medium", with a header
 * saying the Day 3 Graphics section would replace the literal. It has: the sixteen settings of
 * `docs/biobuzz/plan-3d.md` §4.4 live in `graphics/settings.ts`, per device, and this file
 * SUBSCRIBES to them. Everything below that used to read `QUALITY.shadows` now reads
 * `this.settings`, and `applyQuality` is the one place a change lands.
 *
 * The rule the whole section is built on: **a setting is applied LIVE, without rebuilding the
 * scene**, and the two that genuinely cannot be are named as such in the UI rather than
 * silently deferred (mesh detail, which is a different GLB, and anti-aliasing's OWN reason for
 * existing here — see `syncTarget`).
 */

/** `castShadow`/`receiveShadow` on the static field, set ONCE after the meshes exist — not
 * per-object at construction, because a GLB-backed field builder (plan-3d.md §8) returns the
 * same `BbFieldHandles` shape but should not have to know this scene's shadow policy itself.
 * The ELEMENTS' own flags are `setElementShadows`'s (they are a settings row of their own) and
 * robots set theirs in `buildRobotGroup`. */
function applyShadowFlags(field: BbFieldHandles): void {
  field.floor.receiveShadow = true;
  field.walls.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  for (const a of ['red', 'blue'] as const) {
    field.hives[a].traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
  }
  for (const f of field.flowers) {
    f.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
  }
}

/**
 * BIOBUZZ 3D SCENE — the lazily loaded renderer chunk (Day 1, `docs/biobuzz/plan-3d.md` §2.3,
 * §2.5, §4). This is the ONE file `three` is imported by that the rest of the game reaches: the
 * seam is `src/games/biobuzz/index.ts`'s `scene: () => import('./scene/renderScene').then(m =>
 * m.createBiobuzzScene)`, a dynamic `import()` so Vite emits everything under `scene/` as its
 * own chunk, never touched by a player who stays on the 2D view.
 *
 * COORDINATES, EVERYWHERE IN THIS DIRECTORY: field INCHES, z UP — x right, y up-field
 * (audience-away), z up. No axis conversion happens anywhere in `scene/`; every camera's `up`
 * is `(0,0,1)` (`renderCameras.ts`). This mirrors the field frame the rest of BIOBUZZ already
 * uses (`config.ts`'s header: "origin at the centre, +x = audience right, +y = away from the
 * audience"), so a position read straight off `World` needs no transform to become a Three.js
 * position.
 */


/** free cam drag-zoom: wheel-delta units per pixel of drag. The whole 20–420 in dolly range is
 * ~2,500 wheel units, so ~630 px of drag crosses it. */
const FREE_ZOOM_DRAG_PX = 4;

/** the corner minimap's chunk, asked for once a page */
let MINIMAP: typeof import('./renderMinimap') | null = null;
let minimapLoading: Promise<void> | null = null;
function loadMinimap(): Promise<void> {
  return (minimapLoading ??= loadOptionalChunk('renderMinimap', () => import('./renderMinimap')).then(
    (m) => {
      MINIMAP = m;
    },
    () => undefined,
  ));
}

/**
 * THE SHOT PATH AND THE REACH COLLAR (`renderReticle.ts`), a chunk of its own: `effects: 'minimal'`,
 * Low's row, never draws them. Fetched before a first frame that does. An optional chunk
 * (`loadOptionalChunk`): without it nothing is drawn there, and the next settings change asks again.
 */
let RETICLE: typeof import('./renderReticle') | null = null;
async function loadReticle(): Promise<void> {
  RETICLE ??= await loadOptionalChunk('renderReticle', () => import('./renderReticle')).catch(() => null);
}

/**
 * THE WINTER DECOR (`renderWinter.ts`), a chunk of its own: fetched only while it shows (`winterOn`,
 * December and January unless the player turned it off), so nobody else downloads or draws any of it.
 * An optional chunk: without it the field simply has no decor.
 */
let WINTER: typeof import('./renderWinter') | null = null;
async function loadWinter(): Promise<typeof import('./renderWinter') | null> {
  WINTER ??= await loadOptionalChunk('renderWinter', () => import('./renderWinter')).catch(() => null);
  return WINTER;
}
/** does a live scene draw it? Never where there is no page (the smoke lanes): a check must not
 * depend on the date it runs on */
const winterShows = (): boolean => typeof document !== 'undefined' && winterOn();

class BiobuzzScene implements GameScene {
  /** A GETTER, not a field. The canvas is stable for the life of the scene today, but the
   * contract's `readonly element` is satisfied either way and the host (`game.ts`) reads it at
   * mount and teardown — keeping it a getter is what would let a future renderer rebuild swap
   * the canvas without breaking that contract. */
  get element(): HTMLCanvasElement {
    return this.canvas;
  }
  /** `GameScene.camera` — the camera the last frame RESOLVED to, which is what the 2D overlay
   * pass above this canvas has to know (`SceneOverlayView`). The same value `project` projects
   * through, so a read-out and a label can never disagree about which shot they are on. */
  get camera(): SceneCamera {
    return this.lastCamera;
  }
  /** WEBXR: present only when the browser can open an `immersive-vr` session (`renderXR.ts`). */
  get xr(): SceneXR | undefined {
    return this.xrRig ?? undefined;
  }
  private readonly xrRig: XrRig | null;
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly cameras: BbCameras;
  private readonly field: BbFieldHandles;
  private readonly elements: BbElements;
  private readonly robots: BbRobots;
  /** the shot path and the reach collar, once `syncReticle` has them */
  private reticle: BbReticle | null = null;
  /** does the device's `effects` setting want the shot path at all (see `applyQuality`)? */
  private reticleOn = true;
  /** `GameScene.hideShotPath` */
  hideShotPath = false;
  private readonly env: BbEnvironment;
  private readonly stats: BbStats;
  private readonly governor: QualityGovernor;
  /** GPU time per frame where the browser offers it (`renderGpuTimer.ts`). Created the first
   * frame the governor asks for GPU time (`wantsGpu`: the Ultra baseline, the Extreme trial, an
   * Auto Extreme), so Low to High, a hand pick and a fixed-tier scene never create one. */
  private gpuTimer: GpuTimer | null = null;
  /** hands the timer's results to the governor; created once, so `poll` allocates nothing. */
  private readonly gpuSink = (ms: number): void => this.governor.gpuSample(ms);
  /** the WebGL renderer string, the key Auto's Extreme verdict is stored under. */
  private readonly gpuName: string;
  /** how many times the page has been hidden, for the governor's stall rule (`GovernorOptions.hides`) */
  private pageHides = 0;
  private readonly hemi: THREE.HemisphereLight;
  private readonly sun: THREE.DirectionalLight;
  private readonly host: HTMLElement;
  private readonly onQualityEvent?: (line: string) => void;
  /** the world and the element geometry the sun's map was last drawn with (a still frame of the
   * same world reuses the map) */
  private shadowCasters = '';
  private shadowWorld: World | null = null;
  /** the host's say over when a late room goes in (`SceneOptions.onLateSwap`; the menu stage) */
  private readonly onLateSwap?: (commit: () => void) => void;
  /** a FIXED tier (exports run at High regardless of the device) — when set, the settings store
   * is not read and not subscribed to at all. */
  private readonly fixedTier: GraphicsTier | null;
  /** may this scene's frame times step the player's stored tier? Not for a fixed tier, and not for
   * the menu stage (`SceneOptions.tunesTier`). */
  private readonly tunesTier: boolean;
  /** false for a scene nobody is driving (an export, a still, a thumbnail) — see
   *  `resolvedCamera` and `graphics/store.ts`'s `resolveSceneCamera`. */
  private readonly interactive: boolean;

  // ── graphics state ────────────────────────────────────────────────────────────────────────
  private settings: GraphicsSettings;
  private tier: GraphicsTier;
  /** the scene's HDR render target: multisampled for MSAA, 0-sample when only the post chain
   * needs one, or null when neither does (which renders straight to the canvas and costs no
   * blit at all). */
  private target: THREE.WebGLRenderTarget | null = null;
  /** HOW A MULTISAMPLED TARGET IS DRAWN: opaque tone-mapped per sample, then the clear panels in HDR
   * (`renderSplitPass.ts`), so the resolve averages display light. Built once; it owns nothing big. */
  private readonly split: BbSplitPass = createSplitPass();
  /**
   * THE POST CHAIN (`renderPost.ts`, AO + bloom), or null until its chunk has arrived and while
   * no setting wants it. `postLoad` is the fetch in flight, so a burst of settings changes starts
   * one download. `postFailed` is sticky for the life of the scene: a chunk that would not load
   * or a pass that threw is not retried every frame, and the picture carries on without post.
   */
  private post: BbPost | null = null;
  private postLoad: Promise<void> | null = null;
  private postFailed = false;
  /** set first thing in `dispose`, so a post chunk that lands after teardown allocates nothing */
  private disposed = false;
  /**
   * The materials tagged `userData.bloomBase` (the venue's lamp fittings, and nothing on a robot:
   * a robot part never glows), collected by `tuneMaterials`. While bloom is on their emissive is
   * raised for THIS scene's pass and put back straight after it: the venue is rebuilt per scene,
   * but a value left raised would still leak into the next frame's minimap and any other pass.
   */
  private glowMats: THREE.MeshStandardMaterial[] = [];
  private readonly blitScene = new THREE.Scene();
  private readonly blitCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly blitMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private frameInterval = 0;
  private lastDraw = 0;
  /** has a frame been drawn yet? Until then a change of decor goes straight in (`syncWinter`) */
  private drawn = false;
  /**
   * THE ROBOT GROUPS material tuning last saw, BY IDENTITY. Robots are built lazily per spec, so
   * anisotropy, reflections and the physical twins have to be re-applied when one appears or is
   * REBUILT — and a rebuild (a spec change, a wheel-tier change) keeps the child COUNT, which is
   * what this used to compare, so a rebuilt robot's new materials were never tuned. Four
   * reference compares a frame, still no traverse.
   */
  private robotKids: THREE.Object3D[] = [];

  /**
   * THE PHYSICAL-MATERIALS CHUNK (`renderSurfaces.ts`), the same lifecycle as `post`: null until
   * it has arrived and while the row does not want it, `surfacesLoad` the fetch in flight,
   * `surfacesFailed` sticky for the scene's life (a chunk that would not load or code that threw
   * is not retried every frame; the scene carries on in standard materials).
   */
  private surfaces: BbSurfaces | null = null;
  private surfacesLoad: Promise<void> | null = null;
  private surfacesFailed = false;
  /** the room changed since the probe was captured: the environment resolved (a late HDRI too),
   * the venue was rebuilt, or the mode came on. Consumed by `render`, before its scene pass. */
  private probeDirty = true;

  /** THE VENUE (`renderVenue.ts`) — real geometry around the field, rebuilt only when the
   * environment or the detail level actually changes. `venueKey` is what makes `applyQuality`
   * idempotent for it: that method runs on every settings change and rebuilding a room because
   * somebody moved the FOV slider would throw away and re-upload a dozen buffers per frame of
   * the drag. */
  private venue: THREE.Group | null = null;
  private venueKey = '';
  /** the environment's light-gathering map in flight (settled either way) — what `assetsSettled`
   * waits on, so an export does not start on the room's ambient and cut to the HDRI a second in */
  private envLoading: Promise<void> = Promise.resolve();
  /** a MODELED venue's file in flight (settled either way, `renderModelVenue.ts`), for the same
   * reason: an export must not start in the procedural room and cut to the model a second in */
  private modelLoading: Promise<void> = Promise.resolve();
  /** whether the live venue is the modeled one (its room box is then the probe's) */
  private modelLive = false;
  /** a modeled venue wanted and neither in nor failed yet: the decor waits for it (`syncWinter`) */
  private modelPending = false;

  /** THE WINTER DECOR's group, and the decor last ASKED for ('' is none): see `syncWinter` */
  private winter: THREE.Group | null = null;
  private winterKey = '';
  /** the decor's chunk and shaders in flight, for `assetsSettled` */
  private winterLoading: Promise<void> = Promise.resolve();

  private cssW = 1;
  private cssH = 1;
  private hostDpr = 1;

  private cameraPref: CameraPref = getCameraPref();
  private readonly teardown: (() => void)[] = [];
  private lastW = 1;
  private lastH = 1;
  private readonly projScratch = new THREE.Vector3();
  private lastCamera: SceneCamera = 'driver';
  /** the viewAngle the LAST frame carried — what a free-cam reset (double-click, the HUD chip)
   * frames against, since neither trigger has a `SceneFrame` of its own to read one from. */
  private lastViewAngle = 0;
  /** `null` while no drag is in flight; otherwise which gesture the pointer that went down is
   * driving — orbit's own left-drag, or one of free cam's three. WHICH button/modifier means
   * which is `freeNav.preset`'s call (`graphics/freeCam.ts`'s `freeCamGesture`). */
  private dragMode: 'orbit' | 'free-orbit' | 'free-pan' | 'free-zoom' | null = null;
  /** the free camera's mouse layout + wheel direction, per device (`graphics/store.ts`). */
  private freeNav: FreeCamNav = getFreeCamNav();
  private dragX = 0;
  private dragY = 0;

  constructor(canvas: HTMLCanvasElement, field: BbFieldHandles, host: HTMLElement, opts: SceneOptions, gpuName: string, Xr: XrRigClass | null = null) {
    this.canvas = canvas;
    this.gpuName = gpuName;
    this.host = host;
    this.onQualityEvent = opts.onQualityEvent;
    this.onLateSwap = opts.onLateSwap;
    this.fixedTier = (opts.quality as GraphicsTier | undefined) ?? null;
    this.interactive = opts.interactive !== false;
    const gfx = getGraphics();
    this.tier = this.fixedTier ?? gfx.tier;
    this.settings = this.fixedTier ? { ...GFX_PRESETS[this.fixedTier] } : gfx.settings;
    this.tunesTier = !this.fixedTier && opts.tunesTier !== false;

    /**
     * ⚠️ `antialias: false`, ALWAYS, AND THAT IS WHAT MAKES THE AA SETTING LIVE.
     *
     * The context's `antialias` attribute is fixed for the life of the context and WebGL gives
     * no way to ask the default framebuffer for a PARTICULAR sample count — you get "some" MSAA
     * or none. An implementation built on it could offer neither §4.4's "MSAA 2x" nor a change
     * without recreating the canvas. So the scene renders into a multisampled render target of
     * its own (`syncTarget`) and blits, which makes the sample count a number this scene owns
     * and can change between two frames.
     */
    // `antialias: false` HERE, ALWAYS — the reason is the paragraph above, and the target that
    // replaces it is `syncTarget` below. Tone mapping, the output colour space and the shadow
    // filter come with the shared factory (`renderCore.ts`), which the builder preview builds
    // its renderer from too — so the same robot cannot come out two different colours in the
    // two places this game draws it.
    // XR renders straight into the headset's framebuffer (no MSAA target to resolve through), so a
    // scene that can go immersive has three ask the HEADSET for MSAA — and still not the page, whose
    // flat view keeps drawing through its own target (`BbXR.context`)
    this.renderer = createSceneRenderer(canvas, { antialias: false, alpha: false, context: Xr?.context(canvas) });
    this.xrRig = Xr ? new Xr(this.renderer, this.scene) : null;
    /**
     * THE SUN'S SHADOW MAP IS DRAWN ONCE PER FRAME, not once per `renderer.render`. With
     * `autoUpdate` on, every call that sees the shadow-casting sun redraws the whole VSM map: the
     * scene pass, the PiP minimap's pass, and AO's G-buffer pass would each pay for it again, for
     * a map that cannot differ between them (a directional light's shadow does not depend on the
     * view camera). `render` raises `needsUpdate` once per DRAWN frame, just before the scene
     * pass, which consumes it; `applyQuality` still raises it on a settings change.
     */
    this.renderer.shadowMap.autoUpdate = false;
    /**
     * A LOST CONTEXT TAKES THE SAME EXIT AS AN UNSUPPORTED ONE — `fallBackTo2d()` plus an
     * event-log line, exactly what the factory below does for a failed WebGL2 probe or a
     * software renderer. One host path, because a player cannot tell the three apart and
     * neither answer is "keep looking at this canvas": see `watchContextLoss` for why a lost
     * context is otherwise INVISIBLE (no throw, no error — the calls just stop doing anything).
     *
     * The scene is not disposed from in here. The host owns the mount, `dispose` is its call to
     * make when it swaps the view, and disposing a scene from inside its own canvas's event
     * handler would free the renderer under the frame that is running.
     */
    this.teardown.push(
      watchContextLoss(canvas, () => {
        /**
         * EXTREME-CLASS SETTINGS DO NOT GET TO LOSE THE CONTEXT TWICE. A GPU that cannot hold
         * them (the post chain's targets, a 4096 shadow map, a supersampled 12.4 MP target) loses
         * the context, the player reloads, the stored settings are unchanged, and it is lost
         * again: a loop that ends in 2D every time. `contextLossTier` says which column to drop
         * to, asked of the SETTINGS. A fixed-tier scene (export, gallery) never touches the
         * device preset.
         */
        let lowered: GraphicsTier | null = null;
        if (!this.fixedTier) {
          try {
            const g = getGraphics();
            // what the scene was drawing: the renderer keeps its size in JS, so this reads on a dead context
            const buf = this.renderer.getDrawingBufferSize(new THREE.Vector2());
            lowered = contextLossTier(g, buf.x * buf.y);
            // an Auto device that lost the context ON Extreme also stores a FAILED verdict, so
            // the next match does not trial its way back into the same loss
            if (lowered) setGraphicsTier(lowered, g.preset === 'auto', contextLossTrial(g, this.gpuName, this.extremeMp()));
          } catch {
            /* a settings listener failing on a dead context must not stop the fallback below */
          }
        }
        fallBackTo2d();
        this.onQualityEvent?.('Lost the graphics context. Showing the 2D view.');
        if (lowered) this.onQualityEvent?.(`Graphics set to ${GFX_PRESET_LABEL[lowered]}, so the 3D view fits the GPU next time.`);
      }),
    );

    // HEMISPHERE FILL — a lighter, less blue-shifted ground term (`0x4b525c`, up from a near-navy
    // `0x404048`) so light bounced off the (dark) tile floor still lifts the underside of the
    // robots and the hive trays instead of leaving them silhouetted. Its INTENSITY is a function
    // of the environment-lighting setting (`applyQuality`): with the IBL off it is most of the
    // ambient term there is and has to carry more.
    const lights = createSceneLights();
    this.hemi = lights.hemi;
    this.sun = lights.sun;
    this.sun.position.set(60, -80, 140);
    // the shadow camera is an orthographic frustum sized to cover the field plus the hive's
    // height — a frustum sized to the whole 260-in room would waste most of its depth/texel
    // budget on backdrop that never casts anything.
    {
      const cam = this.sun.shadow.camera;
      const half = BB_HALF_X + 20;
      cam.left = -half;
      cam.right = half;
      cam.top = half;
      cam.bottom = -half;
      cam.near = 1;
      cam.far = 260;
      cam.updateProjectionMatrix();
      // BIAS and NORMAL-BIAS are `createSceneLights`' (`renderCore.ts`), shared with the builder
      // preview — that file carries the note on why the two have to be tuned as a pair.
    }
    this.scene.add(this.hemi, this.sun);

    this.field = field;
    this.scene.add(this.field.group);
    this.elements = buildBiobuzzElements(this.settings.elementDetail);
    this.scene.add(this.elements.group);
    this.robots = buildBiobuzzRobots();
    this.scene.add(this.robots.group);
    applyShadowFlags(this.field);

    // IMAGE-BASED LIGHTING (plan-3d.md §4.5) — the procedural `RoomEnvironment` PMREM, or one of
    // the two CC0 HDRIs, owned by `renderEnvironment.ts`. It is what makes a metal turret ring or
    // a glossy chassis read as a physical material instead of a flat-shaded polygon: a
    // `MeshStandardMaterial` with no environment has nothing to reflect.
    this.env = createEnvironment(this.renderer, this.scene, readBackdropColor());

    this.blitMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      // `depthTest`/`depthWrite` off: it is a full-screen copy, there is nothing to sort against.
      // `toneMapped` is left TRUE on purpose — the scene renders into a linear half-float target
      // with tone mapping SKIPPED (three applies it only when the destination is the canvas), so
      // this copy is where ACES and the sRGB conversion actually happen, on the full HDR range.
      new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false }),
    );
    this.blitMesh.frustumCulled = false;
    this.blitScene.add(this.blitMesh);


    this.cameras = createCameras();
    // the frame-time overlay is a driver's readout: a scene nobody drives (the menu stage) shows none
    this.stats = createStats(host, this.interactive ? this.settings.perfOverlay : 'off');
    // the clock this scene's own frame loop already reads — `graphics/auto.ts` takes it as a
    // parameter rather than reading one itself (see its note on the determinism guard). A
    // FIXED-TIER scene (the replay export, the gallery) measures without deciding: a warm-up
    // timed on an export drawn at High must not step the player's own stored tier. Nor does the
    // menu stage (`tunesTier: false`): it draws at the player's settings but only on demand, so its
    // frame times say nothing about a match. `effects` is
    // what the Extreme trial waits for before it measures anything (`effectsState`), `hides` tells
    // a hidden tab from a slow frame, and `pixels` is the size a trial's verdict is stored for.
    this.governor = createQualityGovernor(() => performance.now(), this.onQualityEvent, this.tunesTier, {
      gpu: this.gpuName,
      effects: () => this.effectsState(),
      hides: () => this.pageHides,
      pixels: () => this.extremeMp(),
    });
    if (typeof document !== 'undefined') {
      const onVisibility = (): void => {
        if (document.visibilityState === 'hidden') this.pageHides++;
      };
      document.addEventListener('visibilitychange', onVisibility);
      this.teardown.push(() => document.removeEventListener('visibilitychange', onVisibility));
    }

    this.applyQuality();
    this.bindTheme();
    this.bindPrefs();
    if (this.interactive) {
      this.bindPointer();
      this.bindKeys();
      this.teardown.push(installViewKey());
      // the HUD's "Reset view" chip (`GameView.tsx`) lives outside this scene entirely, so it
      // reaches the free camera through the same signal the double-click gesture below uses.
      this.teardown.push(subscribeFreeCamReset(() => this.cameras.freeReset(this.lastViewAngle)));
    }
  }

  // ───────────────────────────────────────────────────────── the settings, applied live (Day 3) ──

  /**
   * Push `this.settings` into the renderer, the lights, the meshes and the cameras. Called at
   * construction and on every change from the settings store; idempotent, and cheap enough
   * (a few property writes plus at most one scene traverse) that nothing here diffs.
   *
   * Every row of §4.4's table is handled here or named as an exception:
   *   render scale + budget → `syncSize`      max frame rate → `frameInterval`
   *   anti-aliasing         → `syncTarget`    shadows        → below
   *   element shadows       → `setElementShadows`
   *   element detail        → `setElementDetail` (fetches `elements.glb` behind the spheres)
   *   ambient occlusion + bloom → `syncPost`: the lazy post chunk (`renderPost.ts`), fetched
   *                           the first time `wantsPost` is true and freed when it turns false;
   *                           bloom also raises the tagged emissives (`glowMats`) in `render`
   *   materials             → `syncSurfaces`: the lazy surfaces chunk (`renderSurfaces.ts`),
   *                           physical twins swapped onto the meshes and a room probe; the probe
   *                           uniforms are raised around the scene pass in `render`
   *   anisotropy            → `tuneMaterials` reflections    → `tuneMaterials` (and, for the
   *                           physical twins, the surfaces' `setReflections`, which is the one
   *                           that actually reaches the shader — see `renderSurfaceKit.ts`)
   *   mesh detail           → the ONE setting that needs a rebuild: it selects which GLB
   *                           `buildBiobuzzField` loads, and the field is built before the scene
   *                           exists. It takes effect on the next 3D view; the UI says that.
   *   environment + env lighting → `renderEnvironment.ts`
   *   effects               → reticle + rolling spin
   *   FOV + camera motion   → `setCameraTuning`
   *   PiP minimap + overlay → read per frame by `render`
   */
  private applyQuality(): void {
    const s = this.settings;
    this.frameInterval = frameIntervalMs(s.maxFps);

    // ── shadows ────────────────────────────────────────────────────────────────────────────
    const on = s.shadows !== 'off';
    this.renderer.shadowMap.enabled = on;
    this.sun.castShadow = on;
    if (on) {
      const size = shadowMapSize(s.shadows);
      if (this.sun.shadow.mapSize.x !== size) {
        this.sun.shadow.mapSize.set(size, size);
        // A SHADOW MAP IS ALLOCATED ONCE, AT ITS FIRST SIZE. Changing `mapSize` on a light whose
        // map already exists does nothing at all until the old render target is thrown away —
        // this is the line that makes "low ⇄ high" a live change rather than a stored setting
        // that only applies after a reload.
        this.sun.shadow.map?.dispose();
        this.sun.shadow.map = null;
      }
      this.sun.shadow.radius = shadowBlurRadius(s.shadows);
      this.sun.shadow.blurSamples = shadowBlurSamples(s.shadows);
    }
    this.renderer.shadowMap.needsUpdate = true;
    setElementShadows(this.elements, s.elementShadows);
    // the CAD-detail row: live, and its own asset load is fire-and-forget behind the spheres
    setElementDetail(this.elements, s.elementDetail);

    // THE DRIVE WHEELS' own tessellation. Not applied in place — the geometry is baked when a
    // robot group is built — so `buildBiobuzzRobots`'s `sync` folds it into its rebuild key and
    // the four robots re-generate on the next frame. See `bbWheelDetail` for why it reads BOTH
    // `meshDetail` and the preset column rather than asking for a seventeenth dial.
    this.robots.wheelDetail = bbWheelDetail(s, this.tier);

    // ── effects ────────────────────────────────────────────────────────────────────────────
    this.elements.rollingSpin = s.effects !== 'minimal';
    // the same row's other half, and the one the §4.4 table has always promised ("minimal — …
    // no wheel rotation") with nothing behind it until the wheels became real parts that could
    // be seen to turn
    this.robots.wheelSpin = s.effects !== 'minimal';
    // ⚠️ A FLAG, NOT `group.visible`. `updateBiobuzzReticle` writes `visible` every frame, so a
    // value set here was overwritten on the next one and `minimal` never actually turned the shot
    // path off.
    this.reticleOn = s.effects !== 'minimal';
    this.syncReticle();

    // ── environment and its lighting ───────────────────────────────────────────────────────
    //
    // ONE CALL FOR BOTH ROWS (2026-09-21). It used to branch here: with `envLighting` off the
    // scene forced `'room'` and nulled `scene.environment`, because the only two environments
    // that were not the room were 1.7 MB HDRIs and fetching one for a BACKDROP is not a trade
    // that setting offers. Eight PAINTED domes later that reasoning only covers the two fetched
    // ones — a painted surround costs no network at all — so `env.apply` takes the row as an
    // argument and owns the distinction: a painted environment still paints, an HDRI still falls
    // back to the room, and `scene.environment` is set only when the lighting is on. The effect
    // is that Low and Medium, where §4.4 has `envLighting` off, have a background picker at all.
    //
    // THE LIGHT RIG comes with the environment (`graphics/environments.ts`'s `rig`): the hemi
    // pair, the sun's direction/colour/intensity and the exposure, so a gym is lit like a gym.
    // `renderCore.ts`'s `SCENE_*` constants are still the DEFAULT rig's values — `BASE_RIG`
    // copies them and the RENDER lane asserts the copy — and the builder preview still lights
    // from them directly, which is what keeps a robot the same colour in both places.
    //
    // ⚠️ `environmentDefFor`, NOT `environmentDef` — the RESOLVED row, which is the declared one
    // everywhere except a client that cannot fetch an HDRI at all (the Discord Activity's CSP).
    // The rig, the venue below and `env.apply` must all read the SAME row or the picture is a
    // school hall lit like a cardboard box; that is exactly what the embed was rendering while
    // the loader silently substituted the practice room under a hall's geometry.
    const def = environmentDefFor(s.environment);
    applyEnvironmentRig(this.renderer, this.hemi, this.sun, def, s.envLighting);
    // the ROOM PROBE (physical materials) is captured from the environment that is actually live,
    // so a resolve — the painted dome at once, an HDRI a second or two later — re-arms it. A flag
    // and nothing else: in standard materials nothing reads it.
    this.envLoading = this.env.apply(s.environment, this.onQualityEvent, s.envLighting).then(() => {
      this.probeDirty = true;
    });

    // ── the venue ──────────────────────────────────────────────────────────────────────────
    //
    // THE SURROUND IS GEOMETRY NOW, not only a background texture (`renderVenue.ts` carries the
    // three measurements that decided it). It is a pure function of the environment and of the
    // detail level, so it is keyed and rebuilt only when one of those two moves — everything
    // else in this method is a property write, and a room rebuilt on an FOV drag would not be.
    // It is added BEFORE `tuneMaterials` so the ground's own texture gets the anisotropy row,
    // which is the most grazing-angle surface in the scene once a driver camera is on it.
    const detail = bbVenueDetail(s, this.tier);
    // a MODELED venue (`renderModelVenue.ts`) from High up: the procedural one stands while it
    // loads, stays on Low/Medium, and stays if the file cannot load
    const model = def.model && bbModelDetail(s, this.tier) ? def.model : null;
    const key = `${def.id}:${detail}:${model ? 'model' : ''}`;
    if (key !== this.venueKey) {
      this.modelPending = model !== null;
      // the decor stood against the old room's walls
      if (this.winterKey) this.putWinter(null, '');
      this.swapVenue(buildBiobuzzVenue(def.venue, detail), def);
      this.venueKey = key;
      if (model) this.loadModel(def, key);
    }
    this.syncWinter();
    // the orbit and free cameras stay inside a modeled room from the moment it is picked (not when
    // it lands, which would jump a zoomed-out camera in), and stop in front of a procedural venue's
    // seating banks, where it has any
    this.cameras.setRoom(model ? model.cameraRoom : venueCameraRoom(def.venue, detail));

    // before `tuneMaterials`, so twins swapped in here get the anisotropy row like any material
    this.syncSurfaces();
    this.tuneMaterials();
    setCameraTuning(s.hfov, s.cameraMotion);
    this.stats.setMode(this.interactive ? s.perfOverlay : 'off');
    this.syncPost();
    this.syncTarget();
    this.syncSize();
  }

  /** link the first frame's programs off the main thread (`createBiobuzzScene` awaits it, capped) */
  warmShaders(): Promise<unknown> {
    return this.compileAsDrawn(this.scene, this.split.lateObjects());
  }

  /**
   * LINK `root`'s PROGRAMS AS THE FRAME WILL DRAW THEM, off the main thread. `late` are its drawables
   * the split's late call draws again (`renderSplitPass.ts`); `root` other than the scene is compiled
   * lit by the scene, for a room about to go in.
   *
   * ⚠️ THE PROGRAMS A FRAME USES DEPEND ON WHAT IS BOUND (three keys them on tone mapping and the
   * output colour space). Compiled against the canvas, a multisampled column linked variants it
   * never draws with and compiled its real ones on the first frame anyway. So: the opaque half
   * as the split draws it (tone-mapped into the target), then its late half (the clear panels in
   * linear HDR, and the decode). The modeled room's warm-up compiled against the canvas until
   * 2026-11-04, so the first frame with the room in linked every one of its programs on the main
   * thread (`npm run firstload`).
   */
  private compileAsDrawn(root: THREE.Object3D, late: readonly THREE.Object3D[]): Promise<unknown> {
    const camera = this.cameras.active;
    const target = this.target;
    const into = root === this.scene ? null : this.scene;
    if (!target || !canSplit(this.renderer, target)) {
      this.renderer.setRenderTarget(target);
      return this.renderer.compileAsync(root, camera, into).catch(() => undefined);
    }
    const flag = target as unknown as { isXRRenderTarget: boolean };
    this.renderer.setRenderTarget(target);
    flag.isXRRenderTarget = true;
    const opaque = this.renderer.compileAsync(root, camera, into);
    flag.isXRRenderTarget = false;
    // three compiles every material under the object it is handed, whatever the layers, so the
    // late half is handed its own objects (lit and environment-mapped by the scene)
    const lates = late.map((o) => this.renderer.compileAsync(o, camera, this.scene));
    this.renderer.setRenderTarget(null);
    return Promise.all([opaque, ...lates]).catch(() => undefined);
  }

  /** PUT `next` IN AS THE VENUE: the old one's twins reverted, the old one freed, `next`'s twins
   * applied, the probe re-armed. */
  private swapVenue(next: THREE.Group, def: EnvironmentDef): void {
    if (this.venue) {
      // the BASES back on their meshes first, so the walk below frees them and not the twins
      const old = this.venue;
      this.withSurfaces('could not be removed', (sf) => sf.revertVenue(old));
      this.scene.remove(old);
      disposeObject3D(old);
      freeModelTextures(old);
    }
    this.venue = next;
    this.modelLive = next.userData.modelVenue === true;
    this.withSurfaces('could not be applied', (sf) => sf.applyVenue(next, def));
    this.probeDirty = true;
    /* ⚠️ THE TWO TOP-DOWN CAMERAS ARE LEFT OUT ON PURPOSE. Everything the venue hangs
       over the field — the lighting grid, the ceiling fittings — sits on
       `VENUE_OVERHEAD_LAYER`, and enabling it here for the side-on cameras only is what
       keeps a 5×5 beam grid from being drawn as a giant cross across the overhead shot
       and the PiP. Re-applied on every rebuild because the cameras outlive the venue. The VR
       camera stands at a driver station, side-on like the driver camera. */
    applyVenueLayers([this.cameras.driver, this.cameras.chase, this.cameras.orbit, this.cameras.free, ...(this.xrRig ? [this.xrRig.camera] : [])]);
    this.scene.add(next);
    // a venue that lands late (a modeled room) brings transparent objects of its own
    this.split.collect(this.scene, [this.sun, this.hemi]);
  }

  /**
   * FETCH a modeled venue and swap it in when it lands, if the scene still wants that same venue
   * (`key`). Fire-and-forget like `env.apply`; a failure keeps the procedural venue standing, says
   * so once, and is remembered (`venueBlocked`) so a scene build does not ask again. The upload and
   * the shader link happen before the swap, so the frame the room appears on does not hitch.
   */
  private loadModel(def: EnvironmentDef, key: string): void {
    const model = def.model!;
    const aniso = Math.min(this.settings.anisotropy, this.renderer.capabilities.getMaxAnisotropy());
    const stale = (): boolean => this.disposed || this.venueKey !== key;
    this.modelLoading = import('./renderModelVenue')
      .then(async (m) => {
        if (venueBlocked(venueAssetUrl(model.file), Date.now())) {
          if (!stale()) this.keepBuiltRoom();
          return;
        }
        const room = await m.loadModelVenue(model, this.renderer, aniso);
        if (stale()) {
          disposeObject3D(room);
          freeModelTextures(room);
          return;
        }
        try {
          for (const t of m.modelTexturesOf(room)) this.renderer.initTexture(t);
          await this.compileAsDrawn(room, transparentDrawables(room));
        } catch {
          /* the first draw pays instead */
        }
        // the await is a window in which the player can have picked another venue or left
        if (stale()) {
          disposeObject3D(room);
          freeModelTextures(room);
          return;
        }
        // the decor for this room goes in with it, in the same frame (and the same crossfade)
        const wanted = this.winterWanted(true);
        const decor = await this.compiledWinter(wanted, true);
        const settle = (): void => {
          this.modelPending = false;
          // no decor: none wanted, or the setting changed while it linked. `syncWinter` settles which
          this.putWinter(decor, decor ? wanted : '');
          this.syncWinter();
        };
        this.lateSwap(room, def, stale, settle, () => {
          if (decor) freeWinter(decor);
        });
      })
      .catch((err: unknown) => {
        if (stale()) return;
        this.keepBuiltRoom();
        console.warn(`BIOBUZZ 3D: the ${def.name} model failed to load; keeping the generated room.`, err);
        this.onQualityEvent?.(`Couldn’t load the ${def.name} model. Showing a generated room instead.`);
      });
  }

  /**
   * PUT A LATE ROOM IN, when the host says (`SceneOptions.onLateSwap`), or at once with no host
   * gate. The room is uploaded and linked already; a host that waits (the menu stage crossfades a
   * room that lands after it is shown) keeps the procedural one standing until it commits. Stale by
   * then (another venue picked, the scene disposed): the room is freed instead.
   */
  private lateSwap(room: THREE.Group, def: EnvironmentDef, stale: () => boolean, after?: () => void, dropped?: () => void): void {
    let done = false;
    const commit = (): void => {
      if (done) return;
      done = true;
      if (stale()) {
        disposeObject3D(room);
        freeModelTextures(room);
        dropped?.();
        return;
      }
      this.swapVenue(room, def);
      after?.();
      this.renderer.shadowMap.needsUpdate = true;
      if (room.userData.modelVenue === true && typeof performance !== 'undefined') performance.mark?.('dsim:venue-model');
    };
    this.gate(commit);
  }

  /** the modeled room is not coming: the generated one stays, and takes the decor made for it */
  private keepBuiltRoom(): void {
    this.modelPending = false;
    this.syncWinter();
  }

  /** run `commit` when the host says a late change of the room may show (`SceneOptions.onLateSwap`) */
  private gate(commit: () => void): void {
    if (!this.onLateSwap) return commit();
    try {
      this.onLateSwap(commit);
    } catch {
      commit();
    }
  }

  /**
   * WHAT DECOR SHOULD STAND NOW, as a key: '' for none. It is built for the venue that is live (a
   * modeled room and its generated stand-in have different walls), at the tier's level. A FIXED-TIER
   * scene draws none: a replay's video is the same file in March as in December, and a gallery still
   * does not depend on the date.
   */
  private winterWanted(model: boolean): string {
    if (this.fixedTier || !winterShows()) return '';
    const level = this.settings.meshDetail === 'low' || this.tier === 'low' ? 'low' : this.tier === 'medium' ? 'medium' : 'high';
    const motion = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    return `${this.venueKey}|${level}|${model ? 'model' : 'built'}|${motion ? 'snowfall' : ''}`;
  }

  private buildWinter(key: string): THREE.Group | null {
    if (!key || !WINTER) return null;
    const [, level, room, motion] = key.split('|');
    const def = environmentDefFor(this.settings.environment);
    return WINTER.buildWinterDecor(def, {
      level: level as 'low' | 'medium' | 'high',
      model: room === 'model',
      stands: bbVenueDetail(this.settings, this.tier) === 'high',
      motion: motion !== '',
    });
  }

  /** fetch, build and link the decor for `key`, so the frame it appears on does not hitch. Null for
   * none, for a chunk that did not load, or when the answer has changed since */
  private async compiledWinter(key: string, model: boolean): Promise<THREE.Group | null> {
    if (!key || !(await loadWinter()) || this.disposed || this.winterWanted(model) !== key) return null;
    try {
      const group = this.buildWinter(key);
      if (group) await this.compileAsDrawn(group, transparentDrawables(group));
      return group;
    } catch (err) {
      console.warn('BIOBUZZ 3D: the winter decor failed to build; carrying on without it.', err);
      return null;
    }
  }

  /** put `next` in as the decor and free what stood there */
  private putWinter(next: THREE.Group | null, key: string): void {
    if (this.winter) {
      this.scene.remove(this.winter);
      freeWinter(this.winter);
    }
    this.winter = next;
    this.winterKey = key;
    if (next) this.scene.add(next);
    this.tuneMaterials();
  }

  /**
   * THE DECOR FOLLOWS THE SETTING, THE ROOM AND THE TIER, live. In the constructor its chunk has
   * already ridden along with the field (`createBiobuzzScene`), so it is in the first frame. While a
   * modeled room loads there is none: it goes in with the room (`loadModel`). Any later change is
   * built and linked first, then handed to the host like a late room, so the menu stage crossfades it.
   */
  private syncWinter(): void {
    if (this.modelPending) return;
    const key = this.winterWanted(this.modelLive);
    if (key === this.winterKey) return;
    if (!this.drawn && (WINTER || !key)) return this.putWinter(this.buildWinter(key), key);
    this.winterKey = key;
    this.winterLoading = this.compiledWinter(key, this.modelLive).then((group) => {
      this.gate(() => {
        // the last thing asked for wins
        if (!this.disposed && this.winterKey === key) this.putWinter(group, key);
        else if (group) freeWinter(group);
      });
    });
  }

  /** the pieces that stand near the field drop out for an eye past them, as `syncVenueRigLayer` leaves
   * out the rig; and the falling snow takes the world's clock and the size of a pixel */
  private updateWinter(world: World, alpha: number, camera: THREE.Camera): void {
    const w = this.winter;
    if (!w) return;
    WINTER?.syncWinterNear(w, camera.position);
    const tick = w.userData.tick as ((t: number, px: number) => void) | undefined;
    tick?.((world.tick + alpha) / 60, (camera.projectionMatrix.elements[5] * this.renderer.domElement.height) / 2);
  }

  private gpuTimerAsked = false;
  /** fetch and make the GPU timer, once. A lazy chunk: only Auto on Ultra or Extreme ever reads it, and
   * without it the governor judges by late frames alone, as in a browser that has no timer. */
  private loadGpuTimer(): void {
    if (this.gpuTimerAsked) return;
    this.gpuTimerAsked = true;
    void loadOptionalChunk('renderGpuTimer', () => import('./renderGpuTimer')).then(
      (m) => {
        if (!this.disposed) this.gpuTimer = m.createGpuTimer(this.renderer.getContext() as WebGL2RenderingContext);
      },
      () => undefined,
    );
  }

  /** build the shot path's meshes when `effects` first wants them, fetching their chunk if it is not in */
  private syncReticle(): void {
    if (!this.reticleOn || this.reticle || this.disposed) return;
    if (!RETICLE) {
      void loadReticle().then(() => RETICLE && this.syncReticle());
      return;
    }
    this.reticle = RETICLE.buildBiobuzzReticle();
    this.scene.add(this.reticle.group);
    this.split.collect(this.scene, [this.sun, this.hemi]);
  }

  /**
   * AO AND BLOOM: fetch the post chunk the first time a setting wants it, free it the moment none
   * does. Fire-and-forget, like `env.apply` and `setElementDetail`: frames keep drawing without
   * post until the chunk lands, then `syncTarget`/`syncSize` give it a target at the right size.
   *
   * It asks `wantsPost(settings)`, never the tier, so a Custom preset branched from High with AO
   * turned on gets AO. Dropping out (Extreme to Ultra, Reset to Auto) disposes the chain, which
   * hands back a G-buffer, a ping target and five bloom mips of VRAM at once.
   */
  private syncPost(): void {
    if (!wantsPost(this.settings)) {
      if (this.post) {
        this.post.dispose();
        this.post = null;
      }
      return;
    }
    if (this.post || this.postLoad || this.postFailed) return;
    this.postLoad = import('./renderPost')
      .then((m) => {
        this.postLoad = null;
        if (this.disposed || this.post || !wantsPost(this.settings)) return;
        this.post = m.createPost(this.scene);
        this.syncTarget();
        this.syncSize();
      })
      .catch((err: unknown) => {
        this.postLoad = null;
        if (this.disposed) return;
        this.dropPost('could not be loaded', err);
      });
  }

  /** the post chain failed (the chunk fetch, or a pass threw): stop asking, say so once, and
   * carry on with the plain picture. Never thrown onward: a throw out of `render` drops the
   * player to 2D (`game.ts`), a far worse answer to "no bloom" than no bloom. */
  private dropPost(what: string, err: unknown): void {
    if (this.postFailed) return;
    this.postFailed = true;
    try {
      this.post?.dispose();
    } catch {
      /* already failing; the flag above is what matters */
    }
    this.post = null;
    console.warn(`[renderScene] post-processing ${what}`, err);
    this.onQualityEvent?.('Ambient occlusion and bloom are unavailable here. Showing the scene without them.');
    // the target goes back to what anti-aliasing alone wants, but AFTER this frame: from inside
    // `render` the scene has just been drawn into it and the blit still has to read it
    queueMicrotask(() => {
      if (!this.disposed) this.syncTarget();
    });
  }

  /**
   * PHYSICAL MATERIALS: fetch the surfaces chunk the first time the row wants it, put everything
   * back and free it the moment it does not. The same shape as `syncPost`, and asked of the
   * SETTINGS (`surfacesOn`), never the tier, so a Custom branched from High can have it.
   *
   * Everything it does is a swap onto cached twins (`renderSurfaces.ts`'s contract), so turning
   * it off is a revert, not a rebuild, and the standard picture comes back exactly.
   */
  private syncSurfaces(): void {
    if (!surfacesOn(this.settings)) {
      if (this.surfaces) {
        const sf = this.surfaces;
        this.surfaces = null;
        try {
          this.revertSurfaces(sf);
          sf.dispose();
        } catch (err) {
          this.dropSurfaces('could not be removed', err);
        }
        this.renderer.shadowMap.needsUpdate = true;
      }
      return;
    }
    if (this.surfaces) {
      const sf = this.surfaces;
      this.withSurfaces('could not be applied', () => {
        sf.setReflections(this.settings.reflections);
        sf.setAnisotropy(Math.min(this.settings.anisotropy, this.renderer.capabilities.getMaxAnisotropy()));
        // robots receive shadows on `max` only (`renderSurfaceRobots.ts`); the walk applies it
        sf.setRobotShadows(this.settings.shadows === 'max');
        sf.applyRobots(this.robots.group);
      });
      return;
    }
    if (this.surfacesLoad || this.surfacesFailed) return;
    this.surfacesLoad = import('./renderSurfaces')
      .then((m) => {
        this.surfacesLoad = null;
        if (this.disposed || this.surfaces || this.surfacesFailed || !surfacesOn(this.settings)) return;
        try {
          const sf = m.createSurfaces({ probe: true });
          this.surfaces = sf;
          sf.setReflections(this.settings.reflections);
          sf.setAnisotropy(Math.min(this.settings.anisotropy, this.renderer.capabilities.getMaxAnisotropy()));
          sf.setRobotShadows(this.settings.shadows === 'max');
          sf.applyField(this.field);
          sf.applyRobots(this.robots.group);
          if (this.venue) sf.applyVenue(this.venue, environmentDefFor(this.settings.environment));
          sf.applyElements(this.elements.group);
        } catch (err) {
          this.dropSurfaces('could not be applied', err);
          return;
        }
        this.probeDirty = true;
        this.renderer.shadowMap.needsUpdate = true;
        // the twins' maps get the anisotropy row, and the robot snapshot is re-taken
        this.tuneMaterials();
      })
      .catch((err: unknown) => {
        this.surfacesLoad = null;
        if (this.disposed) return;
        this.dropSurfaces('could not be loaded', err);
      });
  }

  /** every applier's revert, in one place — the order does not matter, each is its own subtree */
  private revertSurfaces(sf: BbSurfaces): void {
    sf.revertField(this.field);
    sf.revertRobots(this.robots.group);
    if (this.venue) sf.revertVenue(this.venue);
    sf.revertElements(this.elements.group);
    sf.lower();
  }

  /** run `fn` against the live surfaces, if any; a throw drops the mode (`dropSurfaces`) and never
   * leaves this method. */
  private withSurfaces(what: string, fn: (sf: BbSurfaces) => void): void {
    const sf = this.surfaces;
    if (!sf) return;
    try {
      fn(sf);
    } catch (err) {
      this.dropSurfaces(what, err);
    }
  }

  /** the surfaces code failed: put the standard materials back (best effort), stop asking for the
   * scene's life, say so once. Never thrown onward — the same bargain as `dropPost`. */
  private dropSurfaces(what: string, err: unknown): void {
    if (this.surfacesFailed) return;
    this.surfacesFailed = true;
    const sf = this.surfaces;
    this.surfaces = null;
    if (sf) {
      try {
        this.revertSurfaces(sf);
        sf.dispose();
      } catch {
        /* already failing; the flag above is what matters */
      }
    }
    this.renderer.shadowMap.needsUpdate = true;
    console.warn(`[renderScene] physical materials ${what}`, err);
    this.onQualityEvent?.('Physical materials are unavailable here. Showing the standard materials.');
  }

  /**
   * IS THIS SCENE DRAWING EVERYTHING ITS SETTINGS ASK FOR? `ready`: the post chunk and the
   * surfaces chunk each loaded, and the room probe captured when the physical materials are on.
   * `failed`: one of them would not load or threw, which is final for the scene's life. Auto's
   * Extreme trial measures nothing until `ready`, and abandons on `failed` with nothing stored:
   * Extreme without its AO or its physical twins is a cheaper picture than the one being judged.
   */
  private effectsState(): EffectsState {
    const s = this.settings;
    const post = wantsPost(s);
    const surf = surfacesOn(s);
    if ((post && this.postFailed) || (surf && this.surfacesFailed)) return 'failed';
    if ((post && !this.post) || (surf && !this.surfaces)) return 'loading';
    return this.surfaces && this.probeDirty ? 'loading' : 'ready';
  }

  /** the megapixels the EXTREME column draws at this canvas's size, whatever is on screen now:
   * the size an Extreme verdict is stored for and weighed against (`TRIAL_SIZE_SLACK`). */
  private extremeMp(): number {
    const pr = effectivePixelRatio(GFX_PRESETS.extreme, 'extreme', this.cssW, this.cssH, this.hostDpr);
    return (Math.max(1, Math.round(this.cssW * pr)) * Math.max(1, Math.round(this.cssH * pr))) / 1e6;
  }

  /** everything the room probe must NOT see: the field's structure (all of the field group but
   * its floor), the robots, the elements and the reticle. See `renderSurfaceProbe.ts`. */
  private probeHidden(): THREE.Object3D[] {
    const out = this.field.group.children.filter((c) => c !== this.field.floor);
    out.push(this.robots.group, this.elements.group, ...(this.reticle ? [this.reticle.group] : []), ...(this.winter ? [this.winter] : []));
    return out;
  }

  /**
   * ANISOTROPY and REFLECTIONS, the two rows that live on the MATERIALS.
   *
   * Anisotropic filtering is a per-TEXTURE sampler setting: it is what keeps the tile seams and
   * the tape lines from turning to mush where the floor runs away from a driver-station camera,
   * which is the single most grazing-angle surface in this scene and therefore the one the
   * setting was put in the table for. Clamped to the GPU's own maximum — asking for 16 on a part
   * that offers 2 is silently ignored by WebGL and would leave the UI claiming something untrue.
   *
   * Reflections are `envMapIntensity` on the METAL-ish materials only. A diffuse plastic chassis
   * gets its environment contribution from the same map and turning that off would just make the
   * scene darker, which is the `envLighting` row's job; what a player switching "reflections"
   * off wants back is the specular sheen on the frame rails and the turret ring.
   */
  private tuneMaterials(): void {
    const max = this.renderer.capabilities.getMaxAnisotropy();
    const aniso = Math.min(this.settings.anisotropy, max);
    const refl = this.settings.reflections ? 1 : 0;
    const glow = new Set<THREE.MeshStandardMaterial>();
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const std = m as THREE.MeshStandardMaterial;
        if (std.map && std.map.anisotropy !== aniso) {
          std.map.anisotropy = aniso;
          std.map.needsUpdate = true;
        }
        if (typeof std.metalness === 'number' && std.metalness >= 0.3) std.envMapIntensity = refl;
        if (typeof std.userData.bloomBase === 'number') glow.add(std);
      }
    });
    this.glowMats = [...glow];
    this.robotKids = [...this.robots.group.children];
    // the same walk's moment: every material the split pass mutes or draws late is in place now
    this.split.collect(this.scene, [this.sun, this.hemi]);
  }

  /** has any robot group appeared, gone or been REBUILT since `tuneMaterials` last ran? */
  private robotsChanged(): boolean {
    const kids = this.robots.group.children;
    if (kids.length !== this.robotKids.length) return true;
    for (let i = 0; i < kids.length; i++) if (kids[i] !== this.robotKids[i]) return true;
    return false;
  }

  /**
   * create/resize/destroy the scene target for the current AA setting, and for the post chain,
   * which needs the scene in a texture even with anti-aliasing off (a 0-sample target, then).
   * Sized from the CURRENT pixel ratio, which may be about to change: `syncSize` runs after it
   * and is the one that sizes the post chain.
   */
  private syncTarget(): void {
    const samples = msaaSamples(this.settings.aa);
    const forPost = wantsPost(this.settings) && !this.postFailed;
    if (samples === 0 && !forPost) {
      if (this.target) {
        this.target.dispose();
        this.target = null;
        this.blitMesh.material.map = null;
      }
      return;
    }
    const w = Math.max(1, Math.round(this.cssW * this.renderer.getPixelRatio()));
    const h = Math.max(1, Math.round(this.cssH * this.renderer.getPixelRatio()));
    if (this.target && this.target.samples === samples) {
      this.target.setSize(w, h);
      return;
    }
    this.target?.dispose();
    this.target = new THREE.WebGLRenderTarget(w, h, {
      samples,
      // HALF FLOAT so the scene keeps its HDR range until the blit tone-maps it. An 8-bit target
      // would clip every highlight ACES exists to roll off, and the whole point of the filmic
      // curve is what happens ABOVE 1.0.
      type: THREE.HalfFloatType,
      depthBuffer: true,
      stencilBuffer: false,
      // nothing reads the resolved depth (AO draws its own, bloom copies colour), and the split pass
      // resolves twice a frame: a depth resolve each time was 0.18 ms at 3840 × 2160 on an RTX 4070
      // Ti SUPER. The multisampled depth itself is kept, which the split's late half tests against.
      resolveDepthBuffer: false,
    });
    // the working colour space: three skips the output conversion when the destination is a
    // render target, so what lands here is linear and the blit converts it
    this.target.texture.colorSpace = THREE.LinearSRGBColorSpace;
    this.blitMesh.material.map = this.target.texture;
    this.blitMesh.material.needsUpdate = true;
  }

  /** the backbuffer size for the current render scale and the tier's pixel budget. */
  private syncSize(): void {
    const pr = effectivePixelRatio(this.settings, this.tier, this.cssW, this.cssH, this.hostDpr);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(this.cssW, this.cssH, false);
    const w = Math.max(1, Math.round(this.cssW * pr));
    const h = Math.max(1, Math.round(this.cssH * pr));
    if (this.target) this.target.setSize(w, h);
    this.post?.setSize(w, h);
  }

  // ─────────────────────────────────────────────────────────────────── live inputs (Day 2) ──

  /** THE THEME. `applyTheme` stamps `data-theme` on `<html>`, so one `MutationObserver` on that
   * one attribute is the whole subscription — and it catches an OS-driven change too, which
   * `theme.ts` resolves in JS before stamping (CSS never sees `system`). */
  private bindTheme(): void {
    if (typeof MutationObserver !== 'function' || typeof document === 'undefined') return;
    const obs = new MutationObserver(() => this.env.refreshBackdrop(readBackdropColor()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    this.teardown.push(() => obs.disconnect());
  }

  private bindPrefs(): void {
    this.teardown.push(
      subscribeCameraPref((pref) => {
        this.cameraPref = pref;
      }),
    );
    // "YOUR HEIGHT" (owner, 2026-09-21) — module-scope state on `renderCameras.ts`, the same
    // shape `setCameraTuning` already uses for FOV/motion, so it is set once from storage here
    // and kept live for every scene that mounts (the gallery's several scenes included).
    setDriverHeightIn(getDriverHeightIn());
    this.teardown.push(subscribeDriverHeightIn(setDriverHeightIn));
    // the free camera's layout reaches the CAMERAS as well as this file: the buttons are decided
    // here (a DOM event), the direction senses and sensitivities inside `freeOrbit`/`freePan`/
    // `freeDolly`, so both have to see the same object.
    this.cameras.setFreeNav(this.freeNav);
    this.teardown.push(
      subscribeFreeCamNav((nav) => {
        this.freeNav = nav;
        this.cameras.setFreeNav(nav);
      }),
    );
    // A FIXED-TIER SCENE DOES NOT SUBSCRIBE. A replay export runs at High by contract (§4.7), and
    // a player who opened the Graphics section in another tab mid-encode must not change the
    // resolution of a video that is halfway written.
    if (this.fixedTier) return;
    this.teardown.push(subscribeWinter(() => this.syncWinter()));
    this.teardown.push(
      subscribeGraphics((state) => {
        this.settings = state.settings;
        this.tier = state.tier;
        this.applyQuality();
      }),
    );
  }

  /**
   * ORBIT + FREE CAM INPUT — drag to swing the turntable or orbit/pan the free camera, wheel to
   * zoom/dolly, double-click to reset the free camera. MOUSE ONLY throughout (`e.pointerType`),
   * and every branch is gated on `this.lastCamera`, the RESOLVED camera the last frame actually
   * rendered: a touch drag over the field is the driving control on a phone, a wheel that
   * swallowed the page's scroll on every other camera would be a regression, and a listener that
   * acted before the free camera was ever selected would fight the start-position editor and
   * every ordinary canvas click (owner spec: "must be inert ... unless the 3D view is showing
   * AND the camera is 'free'").
   *
   * These listeners go on `this.host` (`.game-viewport`), the SAME element orbit has always used
   * — the 2D overlay canvas sits above the WebGL one and is what actually receives the pointer
   * (`docs/area/biobuzz.md`'s BIOBUZZ 3D section), but it is a CHILD of `host`, so the pointer
   * events bubble up to exactly this listener regardless of which canvas was hit.
   */
  private bindPointer(): void {
    const host = this.host;
    const onMove = (e: PointerEvent): void => {
      if (!this.dragMode) return;
      const dx = e.clientX - this.dragX;
      const dy = e.clientY - this.dragY;
      this.dragX = e.clientX;
      this.dragY = e.clientY;
      if (this.dragMode === 'orbit') this.cameras.orbitDrag(dx, dy);
      else if (this.dragMode === 'free-orbit') this.cameras.freeOrbit(dx, dy);
      else if (this.dragMode === 'free-pan') this.cameras.freePan(dx, dy);
      // drag-zoom: pulling DOWN zooms in, the way the CAD packages that have it do. One pixel of
      // drag is worth `FREE_ZOOM_DRAG_PX` of wheel delta, so a full-height drag spans the range.
      // The device's zoom DIRECTION and sensitivity are applied inside `freeDolly`, along with
      // "zoom to cursor" — a drag-zoom zooms toward where the drag started, same as the wheel.
      else this.cameras.freeDolly(-dy * FREE_ZOOM_DRAG_PX, this.ndcOf(e));
    };
    const endDrag = (e: PointerEvent): void => {
      if (this.dragMode) {
        try {
          host.releasePointerCapture(e.pointerId);
        } catch {
          /* capture was never taken, or the pointer is already gone — nothing to release */
        }
      }
      this.dragMode = null;
    };
    const onDown = (e: PointerEvent): void => {
      if (e.pointerType !== 'mouse') return;
      if (this.lastCamera === 'orbit' && e.button === 0) {
        this.dragMode = 'orbit';
      } else if (this.lastCamera === 'free') {
        // ⌘ IS CTRL HERE. A Mac has no ctrl-drag to spare (it is a right-click at the OS level),
        // so `metaKey` folds into the same flag and every "Ctrl+…" mapping works on both.
        const g = freeCamGesture(this.freeNav, e.button, { shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, alt: e.altKey });
        if (!g) return;
        this.dragMode = g === 'orbit' ? 'free-orbit' : g === 'pan' ? 'free-pan' : 'free-zoom';
      } else {
        return;
      }
      this.dragX = e.clientX;
      this.dragY = e.clientY;
      try {
        host.setPointerCapture(e.pointerId);
      } catch {
        /* an element that cannot capture still gets the window-level move/up below */
      }
    };
    const onWheel = (e: WheelEvent): void => {
      if (this.lastCamera === 'orbit') {
        e.preventDefault();
        this.cameras.orbitZoom(e.deltaY);
      } else if (this.lastCamera === 'free') {
        e.preventDefault();
        this.cameras.freeDolly(e.deltaY, this.ndcOf(e));
      }
    };
    // A MIDDLE PRESS STARTS THE BROWSER'S AUTOSCROLL (the four-way arrow cursor) on Windows, and
    // that swallows every move after it — so a middle-drag gesture has to cancel the press's
    // default. It is the legacy `mousedown` that carries that default, not `pointerdown`.
    const onMouseDown = (e: MouseEvent): void => {
      if (this.lastCamera === 'free' && e.button === 1) e.preventDefault();
    };
    // right-drag panning the free camera must not pop a context menu on release — but ONLY
    // while the free camera is active, so an ordinary right-click elsewhere on the page (or on
    // any other camera) is untouched.
    const onContextMenu = (e: MouseEvent): void => {
      if (this.lastCamera === 'free') e.preventDefault();
    };
    const onDblClick = (): void => {
      if (this.lastCamera !== 'free') return;
      this.cameras.freeReset(this.lastViewAngle);
    };
    host.addEventListener('pointerdown', onDown);
    host.addEventListener('mousedown', onMouseDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    // `passive: false` or `preventDefault()` is ignored and the page scrolls/zooms under it
    host.addEventListener('wheel', onWheel, { passive: false });
    host.addEventListener('contextmenu', onContextMenu);
    host.addEventListener('dblclick', onDblClick);
    this.teardown.push(() => {
      host.removeEventListener('pointerdown', onDown);
      host.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
      host.removeEventListener('wheel', onWheel);
      host.removeEventListener('contextmenu', onContextMenu);
      host.removeEventListener('dblclick', onDblClick);
    });
  }

  /**
   * A MOUSE EVENT → CLIP SPACE on the rendered canvas, for "zoom to cursor" (`freeDolly`'s
   * second argument). The INVERSE of `project`'s last two lines, and against the same rect:
   * `projectionMatrix` already carries `setViewOffset`, so NDC taken over the whole canvas is
   * what the camera's own unprojection expects with the HUD up.
   *
   * Reads the live `getBoundingClientRect()` rather than `cssW`/`cssH`: those are the canvas's
   * SIZE, and a `clientX` is measured from the viewport, so the canvas's own offset is needed
   * too. It is one uncached layout read per wheel notch, which is exactly the rate a wheel
   * arrives at.
   */
  private ndcOf(e: { clientX: number; clientY: number }): { x: number; y: number } | undefined {
    const el = this.canvas;
    if (typeof el.getBoundingClientRect !== 'function') return undefined;
    const r = el.getBoundingClientRect();
    if (!(r.width > 0) || !(r.height > 0)) return undefined;
    return { x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -(((e.clientY - r.top) / r.height) * 2 - 1) };
  }

  /**
   * THE CAMERA KEYS (plan §4.3: `i`/`o` eye height, plus `c` for the camera itself).
   *
   * ⚠️ `t` IS NO LONGER ONE OF THEM. It lives in `graphics/viewKey.ts` now, installed above and
   * reference-counted, because a listener owned by the scene can only ever go 3D → 2D: the scene
   * is torn down the moment the view becomes 2D and there is then nothing left listening to take
   * it back. That was this file's own note on Day 2 and it is what Day 3 fixed.
   *
   * The rest stay here, on `window`, because they act on this scene's cameras. Their KEYS are
   * bindings (`VIEW_ACTIONS`), with rows in Controls: they were hard-coded, and `c` fired the
   * camera AND Place POLLEN on one press (owner, 2026-09-24). The camera's default is L now.
   */
  private bindKeys(): void {
    if (typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent): void => {
      // the player's binds, read through the one reader (`graphics/viewKey.ts`), which also
      // ignores a modifier and typing in a chat box, a team-name field or a rebind capture
      switch (viewActionOf(e)) {
        case 'cameraCycle': {
          const i = CAMERA_PREFS.indexOf(this.cameraPref);
          setCameraPref(CAMERA_PREFS[(i + 1) % CAMERA_PREFS.length]);
          break;
        }
        case 'eyeUp':
          this.cameras.nudgeEye(1);
          break;
        case 'eyeDown':
          this.cameras.nudgeEye(-1);
          break;
        default:
          return;
      }
    };
    window.addEventListener('keydown', onKey);
    this.teardown.push(() => window.removeEventListener('keydown', onKey));
  }

  /** the camera actually rendered this frame: the device preference WINS over the one the host
   * asked for on an INTERACTIVE scene (`'auto'`, the default, is "whatever the host asked
   * for") — but an export or a still is fully host-controlled. See `resolveSceneCamera`. */
  private resolvedCamera(hostPick: SceneCamera): SceneCamera {
    return resolveSceneCamera(this.interactive, hostPick, this.cameraPref);
  }

  render(world: World, frame: SceneFrame): void {
    // WEBXR (`renderXR.ts`): the headset paces its own frames, so no frame cap and no GPU timer;
    // the meshes are posed as below, and then one pass goes into its framebuffer from the rig
    const xr = this.xrRig?.presenting ? this.xrRig : null;
    const t0 = performance.now();
    // ── the frame cap (§4.4 row 2) ─────────────────────────────────────────────────────────
    // A SKIPPED FRAME RETURNS BEFORE ANY WORK, including the mesh updates: they are the other
    // half of the cost, and a cap that still posed 56 instances and every robot would save the
    // GPU and not the CPU. The world is read fresh on the next frame that does draw, so nothing
    // goes stale — this is a render cap, not a simulation one.
    if (!xr && this.frameInterval > 0 && t0 - this.lastDraw < this.frameInterval) return;
    this.lastDraw = t0;
    // GPU times of frames drawn a few frames ago (`renderGpuTimer.ts`), before this one's query.
    // This frame is timed only while the governor reads GPU time; the timer is made the first
    // frame it does, once.
    const timeGpu = this.governor.wantsGpu;
    if (timeGpu && !this.gpuTimer) this.loadGpuTimer();
    this.gpuTimer?.poll(this.gpuSink);

    updateBiobuzzField(this.field, world);
    updateBiobuzzElements(this.elements, world);
    updateBiobuzzRobots(this.robots, world);
    if (this.reticle) RETICLE!.updateBiobuzzReticle(this.reticle, world, frame.localRobotId, this.reticleOn, this.hideShotPath);
    // a modeled venue's LED wall over our field shows this match (`renderModelVenue.ts`,
    // `liveScreenTick`); it redraws a few times a second, not every frame
    (this.venue?.userData.tick as ((w: World, now: number) => void) | undefined)?.(world, t0);
    // a robot appeared, left or was rebuilt: its materials are new and have never been tuned (or
    // swapped onto their physical twins — idempotent, so the whole group is simply walked again)
    const robotsRebuilt = this.robotsChanged();
    if (robotsRebuilt) {
      this.withSurfaces('could not be applied', (sf) => sf.applyRobots(this.robots.group));
      this.tuneMaterials();
    }
    if (xr) {
      xr.update(world, frame.localRobotId, frame.localStartCat);
      // no MSAA target or blit, no minimap, no governor — and NO setRenderTarget(null): three
      // binds the headset's framebuffer at the start of each XR frame, and null would send the
      // frame to the hidden page canvas (a black headset — measured on Vision Pro 2026-10-11:
      // 761 frames drawn, nothing seen)
      this.updateWinter(world, frame.alpha, xr.camera);
      this.renderer.render(this.scene, xr.camera);
      return;
    }

    this.lastW = Math.max(1, frame.width);
    this.lastH = Math.max(1, frame.height);
    this.lastViewAngle = frame.viewAngle;
    this.lastCamera = this.resolvedCamera(frame.camera);
    const camera = this.cameras.update(frame, world, this.lastCamera);
    // an eye above a procedural venue's overhead rig leaves it out, as the top-down shots do
    syncVenueRigLayer(camera, this.venue);
    this.updateWinter(world, frame.alpha, camera);
    this.drawn = true;

    // THE FRAME'S GPU WORK starts here: the probe, the scene pass, post, the blit and the minimap
    if (timeGpu) this.gpuTimer?.begin();

    // THE ROOM PROBE, when the room changed — before the target is bound and outside both the
    // bloom window and the surface raise below, so the lamps are at their own power and the twins
    // drawn into the capture reflect the dome. Six small renders and one filter, never per frame.
    if (this.surfaces && this.probeDirty) {
      this.probeDirty = false;
      const hidden = this.probeHidden();
      const def = environmentDefFor(this.settings.environment);
      this.withSurfaces('failed while capturing reflections', (sf) => {
        sf.recapture(this.renderer, this.scene, hidden, def, this.modelLive ? def.model?.cameraRoom : undefined);
      });
    }

    // THE SCENE PASS, into the MSAA target when anti-aliasing is on and straight to the canvas
    // when it is off (which costs no blit at all — that is the whole reason `off` is a real
    // setting here rather than a 1-sample target). With AO or bloom on there is always a target.
    // A MULTISAMPLED target is drawn in two halves (`renderSplitPass.ts`): its resolve must
    // average tone-mapped samples, or every dark-on-bright edge keeps a hard step. Not where three
    // renders it to the texture directly (`canSplit`: mobile GPUs), which keeps nothing to decode.
    this.renderer.setRenderTarget(this.target);
    // the sun's map, once for this frame (see `shadowMap.autoUpdate` in the constructor). A STILL
    // frame (`SceneFrame.still`: the menu stage, whose field never moves) keeps the last map: the
    // sun is fixed, so the map depends only on the casters, and redrawing it was a quarter of a
    // stage frame's CPU on High. A rebuilt robot, a settings change (`applyQuality`) and a late
    // room (`lateSwap`) still raise it.
    // The elements' CAD can land after the first frame (`setElementDetail`), so their geometry is
    // part of what the map was drawn from.
    const casters = `${this.elements.pollen.geometry.id}:${this.elements.nectar.geometry.id}`;
    if (!frame.still || world !== this.shadowWorld || robotsRebuilt || casters !== this.shadowCasters) this.renderer.shadowMap.needsUpdate = true;
    this.shadowCasters = casters;
    this.shadowWorld = world;
    const post = this.post !== null && wantsPost(this.settings) ? this.post : null;
    const glow = post !== null && this.settings.bloom ? post.emissiveGain : 1;
    if (post !== null && glow !== 1) {
      this.setGlow(glow);
      // and the clear panels stop feeding it: see `setClearPanelCap`
      setClearPanelCap(post.panelCap / Math.max(0.05, this.renderer.toneMappingExposure));
    }
    // THE PHYSICAL TWINS' SHARED UNIFORMS (the probe, the reflections scale), raised for THIS pass
    // alone: the twins are shared with the builder preview, which is another GL context, and the
    // minimap and AO passes below read them at rest. Lowered in the same `finally` as the glow.
    const surf = this.surfaces;
    if (surf) this.withSurfaces('failed while drawing', (sf) => sf.raise(this.scene));
    let calls = 0;
    let tris = 0;
    try {
      if (this.target && canSplit(this.renderer, this.target)) {
        ({ calls, triangles: tris } = this.split.render(this.renderer, this.scene, camera, this.target));
      } else {
        this.renderer.render(this.scene, camera);
        // THE SCENE'S OWN COUNTS, READ HERE — `info.render` is reset at the START of every
        // `render()` call, and more follow (the post passes, the blit, the minimap), so a read taken
        // after them reports the blit's two triangles.
        calls = this.renderer.info.render.calls;
        tris = this.renderer.info.render.triangles;
      }
    } finally {
      // ALWAYS put them back: the panel cap is shared with every other scene, and a throw here
      // tears this one down (game.ts) with it and the lamps still raised
      if (glow !== 1) {
        this.setGlow(1);
        setClearPanelCap(null);
      }
      surf?.lower();
    }
    if (this.target) {
      let image: THREE.WebGLRenderTarget = this.target;
      if (post) {
        try {
          image = post.render(this.renderer, this.target, camera, { ao: this.settings.ao !== 'off', bloom: this.settings.bloom });
        } catch (err) {
          this.dropPost('failed while drawing', err);
        }
      }
      this.blitMesh.material.map = image.texture;
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.blitScene, this.blitCamera);
    }
    // explicitly, whatever the passes above left bound: `renderMinimap` draws to the canvas and
    // never binds it itself
    this.renderer.setRenderTarget(null);

    if (this.settings.minimap) this.renderMinimap(frame);
    this.gpuTimer?.end();

    /**
     * WHAT THE GOVERNOR IS FED, AND WHY IT IS NOT THE FRAME PERIOD.
     *
     * The obvious measurement — the wall-clock gap between two `render` calls — is the DISPLAY's
     * period on any machine that is keeping up, because rAF is vsync-locked. On a 60 Hz panel
     * that is 16.67 ms with jitter, so its p95 would sit just OVER §4.6's 16.7 ms threshold on
     * every healthy machine in the world and Auto would walk everybody down to Low.
     *
     * What §4.6 is actually asking is "does a frame COST more than a 60 Hz budget", so that is
     * what is measured: this function's own span. It is CPU submit time, which under-reports a
     * purely GPU-bound frame — but only for one frame, because the driver's own backpressure
     * stalls the NEXT frame's submission inside this same span. A machine that cannot draw the
     * scene shows it here within a frame or two, which is all a two-second warm-up needs.
     *
     * The governor also takes the frame's PERIOD from this (`now() - cost` is when it began),
     * but only as a count of LATE frames against the display's own period, never as a p95, and
     * the GPU's own time from `gpuTimer`. Those two are what Auto's Extreme trial and the
     * Extreme guard judge by: Extreme's cost is GPU fill, and the backpressure above does not
     * reliably surface a GPU-bound frame in this span.
     */
    const cost = performance.now() - t0;
    this.governor.sample(cost);
    this.stats.frame(cost, this.governor.p95Ms, calls, tris);
  }

  /** the tagged emissives at `gain` × their own base (`glowMats`). A uniform write per material
   * and no program change, so raising and restoring it around one pass costs nothing. Both this
   * and the panel cap are put back straight after the scene pass: the minimap, the builder
   * preview and every other scene share these materials and have no bloom. */
  private setGlow(gain: number): void {
    for (const m of this.glowMats) m.emissiveIntensity = (m.userData.bloomBase as number) * gain;
  }

  /** the corner minimap (`renderMinimap.ts`), a lazy chunk: the row is off on every preset */
  private renderMinimap(frame: SceneFrame): void {
    if (!MINIMAP) {
      void loadMinimap();
      return;
    }
    const top = this.modelLive ? (environmentDefFor(this.settings.environment).model?.cameraRoom.max[2] ?? Infinity) : Infinity;
    MINIMAP.drawMinimap(this.renderer, this.scene, Math.min(this.lastW, this.lastH), top, frame.viewAngle);
    this.renderer.setViewport(0, 0, this.cssW, this.cssH);
  }

  /** `GameScene.assetsSettled`: every imported robot in `world` (its chunk, and its mesh parsed or known absent),
   * the environment's light-gathering map, a modeled venue's file and (High up) the robots' build
   * kit, loaded or failed */
  assetsSettled(world: World): Promise<void> {
    return Promise.all([lateSettled(world.robots.map((r) => r.spec)), this.envLoading, this.modelLoading, this.winterLoading, bbWantsKit(this.settings, this.tier) ? bbLoadKit() : undefined]).then(() => undefined);
  }

  /**
   * FIELD POINT → CSS PIXELS on the overlay canvas, through the camera this scene last
   * rendered (`GameScene.project`, `games/module.ts` — read its contract first).
   *
   * Projects manually rather than through `Vector3.project()` so a point BEHIND the camera can
   * be rejected: the perspective divide flips the sign of x and y behind the eye, so a robot
   * two feet behind a driver's shoulder projects to a perfectly plausible on-screen position,
   * mirrored. Camera space is checked first (`z > 0` is behind, three.js cameras look down
   * their own −z), then the projection matrix — WHICH ALREADY CARRIES `setViewOffset`, so the
   * NDC that comes out maps to the WHOLE canvas, exactly the pixels the overlay draws in.
   */
  project(x: number, y: number, z: number, out: { x: number; y: number; visible: boolean }): void {
    const cam = this.cameras.active;
    const v = this.projScratch.set(x, y, z);
    v.applyMatrix4(cam.matrixWorldInverse);
    if (v.z > -1e-3) {
      out.visible = false;
      return;
    }
    v.applyMatrix4((cam as THREE.PerspectiveCamera).projectionMatrix);
    out.x = (v.x * 0.5 + 0.5) * this.lastW;
    out.y = (-v.y * 0.5 + 0.5) * this.lastH;
    out.visible = v.x >= -1 && v.x <= 1 && v.y >= -1 && v.y <= 1 && v.z <= 1;
  }

  resize(width: number, height: number, dpr: number): void {
    this.cssW = Math.max(1, width);
    this.cssH = Math.max(1, height);
    // the DEVICE ratio is capped at 2 before the settings see it: past 2× the difference is
    // below the resolving power of the panel and the cost is quadratic. The render-scale
    // setting can still push past it deliberately (§4.4 offers up to 200 %), which is the
    // difference between "the browser said 3" and "the player asked for it".
    this.hostDpr = Math.min(dpr, 2);
    // three refuses a canvas resize while the headset is presenting; the next resize after exit catches up
    if (this.xrRig?.presenting) return;
    this.syncSize();
  }

  dispose(): void {
    this.disposed = true;
    this.xrRig?.exit();
    for (const off of this.teardown) off();
    this.teardown.length = 0;
    this.governor.dispose();
    this.gpuTimer?.dispose();
    this.stats.dispose();
    this.reticle?.dispose();
    this.env.dispose();
    this.post?.dispose();
    this.post = null;
    // the BASES back on every mesh before the blanket walk below, so it frees them; the twins are
    // the surfaces' own to free (they ignore `dispose()` — see `renderSurfaceKit.ts`)
    if (this.surfaces) {
      const sf = this.surfaces;
      this.surfaces = null;
      try {
        this.revertSurfaces(sf);
        sf.dispose();
      } catch {
        /* teardown carries on: a leak beats a scene that cannot be disposed */
      }
    }
    if (this.venue) freeModelTextures(this.venue);
    if (this.winter) freeWinter(this.winter);
    this.target?.dispose();
    this.blitMesh.geometry.dispose();
    this.blitMesh.material.dispose();
    /**
     * ⚠️ **THE ROBOTS COME OUT OF THE SCENE BEFORE THE BLANKET WALK, AND ARE FREED THEIR OWN
     * WAY.** `disposeObject3D` frees every geometry and material it touches, and
     * `renderRobots.ts` SHARES most of a robot's geometry and material between robots, between
     * scenes and with the builder's preview (`SHARED_GEO` / `SHARED_MAT`, and that file's header
     * says exactly this). Walking them from here frees the frame geometry, the roller texture
     * and every solid material out from under a preview that is still mounted and under the next
     * 3D view the player opens — three re-uploads and recompiles whatever it can, so the symptom
     * is a frame hitch and a warning, not a crash, which is how it survives review.
     * `renderPreview.ts`'s own `dispose` has always done it this way.
     *
     * Only the robots need this. The field builds its meshes per scene (its caches are local to
     * the build function), and the elements, the reticle and the blit mesh are this scene's own.
     */
    this.scene.remove(this.robots.group);
    this.robots.dispose();
    this.split.dispose();
    disposeObject3D(this.scene);
    releaseRenderer(this.renderer);
    this.element.parentElement?.removeChild(this.element);
  }
}

/**
 * AUTO, RUN ONCE PER PAGE (plan §4.6).
 *
 * The probe creates a real WebGL2 context and the WebGPU adapter query is a permission-shaped
 * async call, so neither belongs on the path of every scene the gallery mounts. The result is
 * cached here for the life of the document; the WARM-UP, which is the half that actually
 * measures anything, runs per scene inside the governor.
 */
let detected = false;
// `gpuProbe()` (the once-per-document WebGL2 probe) is `renderCore.ts`'s now: the builder
// preview needs the same answer, and a second probe would cost a real WebGL context.

function detectOnce(onEvent?: (line: string) => void): void {
  if (detected) return;
  detected = true;
  const probe = gpuProbe();
  applyFirstGuess(probe, '', onEvent);
  // the WebGPU adapter is a SECOND opinion and arrives late; it refines the guess only while
  // the warm-up has not yet had its say
  void probeAdapter().then((adapter) => {
    if (adapter) applyFirstGuess(probe, adapter, onEvent);
  });
}

/**
 * Builds a `GameScene` inside `host`. Creates its own `<canvas>` (per the seam contract) and
 * appends it. Requires WebGL2 — probed before anything else touches the canvas — so the caller
 * can fall back to the 2D view on a software renderer or an old browser without this module
 * having thrown mid-construction.
 *
 * ⚠️ A SOFTWARE RENDERER IS REFUSED HERE, AND THE TAB FALLS BACK TO 2D BEFORE THE THROW
 * (plan §4.6: "a software renderer string or a failed WebGL2 probe selects the 2D view
 * with an event-log line; the 3D view stays one click away for retry"). The fallback is what
 * makes it stick for this tab (never in storage: see `fallBackTo2d`). The host's own catch only
 * logs, so without it the scene would be retried on every remount and the player would sit in front of a canvas that never
 * appears. Nothing is disabled: the Graphics section's 3D button is still one click away, which
 * is the retry §4.6 asks for.
 *
 * ASYNC (the CAD switch-over, §8): `buildBiobuzzField` awaits the GLB (or falls back to the
 * constants field on any failure, logging its own warning) BEFORE the `BiobuzzScene` is
 * constructed, so the scene never exists half-built.
 */
/** can this browser open an `immersive-vr` session? (`renderXR.ts`; asked before its chunk is fetched) */
async function xrSupported(): Promise<boolean> {
  const xr = (navigator as Navigator & { xr?: XRSystem }).xr;
  if (!xr || !window.isSecureContext) return false;
  return xr.isSessionSupported('immersive-vr').catch(() => false);
}

export const createBiobuzzScene: GameSceneFactory = async (host: HTMLElement, options?: SceneOptions): Promise<GameScene> => {
  const opts = options ?? {};
  if (!opts.quality) detectOnce(opts.onQualityEvent);

  const probe = gpuProbe();
  if (!probe.webgl2) {
    fallBackTo2d();
    opts.onQualityEvent?.('This browser has no WebGL2. Showing the 2D view.');
    throw new SceneUnsupportedError('WebGL2 unavailable');
  }
  if (probe.software) {
    fallBackTo2d();
    opts.onQualityEvent?.(`No GPU acceleration here (${probe.renderer || 'software renderer'}). Showing the 2D view.`);
    throw new SceneUnsupportedError(`software renderer: ${probe.renderer}`);
  }

  const canvas = document.createElement('canvas');
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  const quality = opts.quality ? GFX_PRESETS[opts.quality as GraphicsTier] : getGraphics().settings;
  // a live scene's modeled room starts loading now, beside the field (`prefetchVenue`)
  if (!opts.quality) prefetchVenue(quality, getGraphics().tier);
  // THE ELEMENT CAD RIDES ALONG WITH THE FIELD'S OWN AWAIT, and is allowed to fail. 22 KB
  // against `field.glb`'s 754 adds nothing measurable to a load that is already happening, and
  // it is what makes the REPLAY EXPORT (a fixed-High scene, §4.7) draw perforated balls on its
  // very first frame instead of spheres for however long a fetch takes. A live scene does not
  // depend on it: `buildBiobuzzElements` starts on spheres and swaps whenever the promise
  // lands, so this await is an optimisation and the `catch` is the whole error path.
  //
  // THE POST CHUNK rides along the same way, for a live scene whose settings want it: an Extreme
  // scene's first frames then already have AO and bloom instead of popping them in a moment
  // later. Allowed to fail for the same reason: `syncPost` asks again (from the module cache when
  // this one landed) and owns the error path. A fixed-tier scene never wants it. The PHYSICAL
  // MATERIALS chunk rides along on the same terms, so an Extreme match's first frame is already in
  // measured finishes rather than switching a moment in.
  const [field] = await Promise.all([
    buildBiobuzzField(quality.meshDetail),
    quality.elementDetail === 'cad' ? loadElementGeometries().catch(() => null) : null,
    !opts.quality && wantsPost(quality) ? import('./renderPost').catch(() => null) : null,
    !opts.quality && surfacesOn(quality) ? import('./renderSurfaces').catch(() => null) : null,
    quality.effects !== 'minimal' ? loadReticle() : null,
    quality.minimap ? loadMinimap() : null,
    // the winter decor, so it is in the first frame instead of appearing after it
    !opts.quality && winterShows() ? loadWinter() : null,
    // the light of the first frame, so its shaders are compiled with it
    wantsEnvMaps(quality) ? loadEnvMaps() : null,
  ]);
  // only the live game view can go immersive: a non-interactive host (the menu stage, the replay
  // export) never asks, so it never pays for the probe
  // (and the VR chunk is fetched only where a headset can be opened; a failed fetch is a scene
  // without VR, `loadOptionalChunk` keeping it from reloading the page)
  const Xr =
    opts.interactive !== false && (await xrSupported())
      ? await loadOptionalChunk('renderXR', () => import('./renderXR')).then((m) => m.BbXR, () => null)
      : null;
  host.appendChild(canvas);
  // `host` is handed on: the orbit camera's pointer listeners live on it (see the class's own
  // note — the 2D overlay canvas is above this one and would otherwise swallow every press).
  const made = new BiobuzzScene(canvas, field, host, opts, probe.renderer, Xr);
  // THE FIRST FRAME'S SHADERS LINK BEFORE THE FACTORY RESOLVES. The canvas is blank until it does
  // anyway, and a first `render()` would otherwise compile every program synchronously and block on
  // the link (the freeze on the first 3D scene). Capped: a driver with no
  // `KHR_parallel_shader_compile` resolves `compileAsync` at once, and one that stalls must not hold
  // the scene hostage. Any camera will do: compile reads materials, lights and the scene's fog.
  await Promise.race([made.warmShaders(), new Promise<void>((r) => setTimeout(r, 1000))]);
  return made;
};

/**
 * WARM EVERYTHING A 3D BIOBUZZ SCENE WILL ASK FOR, while the player is on some other screen
 * (`preloadRoomView` → `GameModule.warmScene`; same chunk, same specifier as `scene`). The effects
 * chunks its settings want, the kit chunk if its robots would be High, and the field's file and a
 * modeled venue's, fetched at low priority so they only fill the cache (the real load then reads
 * them; `vercel.json` serves `/venues` immutable, each URL versioned by `venueAssetUrl`, and
 * `/models` revalidates). A generated venue fetches nothing. Idempotent per URL, every failure ignored: the
 * scene's own load is the error path. Only where a match is a click away (`preloadRoomView`).
 */
const warmed = new Set<string>();
/**
 * one low-priority fetch per URL a page, into the HTTP cache the real load then reads. ⚠️ THE BODY IS
 * READ (and dropped as it streams): a response nobody reads stops downloading once its pipe is full,
 * and holds the cache entry the real load then waits on.
 */
function warmFetch(url: string): void {
  if (warmed.has(url)) return;
  warmed.add(url);
  void fetch(url, { priority: 'low' } as RequestInit)
    .then((r) => r.body?.pipeTo(new WritableStream()))
    .catch(() => {});
}
export function warmBiobuzz3d(settings: GraphicsSettings = getGraphics().settings): void {
  const tier = getGraphics().tier;
  if (wantsPost(settings)) void import('./renderPost').catch(() => {});
  if (surfacesOn(settings)) void import('./renderSurfaces').catch(() => {});
  if (bbWantsKit(settings, tier)) void bbLoadKit();
  if (wantsEnvMaps(settings)) void loadEnvMaps();
  if (settings.effects !== 'minimal') void loadReticle();
  if (winterShows()) void loadWinter();
  warmFetch(resolveGlbUrl('models/biobuzz', settings.meshDetail));
  prefetchVenue(settings, tier);
}

/**
 * THE ROOM STARTS LOADING WITH THE FIELD (2026-11-04). A modeled venue was fetched only once the
 * scene was built, i.e. after the field's file had been fetched and parsed, so on a cold load it
 * swapped in 0.3 s (a fast desktop) to 1.7 s (CPU ×6) after the menu stage showed the field
 * (owner: "the background scene shows up even later"). Its file and its loader's chunk now start
 * beside the field's (`createBiobuzzScene`); `loadModel` then reads both from cache.
 */
function prefetchVenue(settings: GraphicsSettings, tier: GraphicsTier): void {
  // Data Saver: a speculative fetch of a multi-MB room the player may never be shown is the
  // wrong default (the room still loads when the scene actually needs it)
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
  const def = environmentDefFor(settings.environment);
  const file = def.model?.file;
  if (!file || !bbModelDetail(settings, tier)) return;
  warmFetch(venueAssetUrl(file));
  if (def.model) void import('./renderModelVenue').catch(() => {});
}

/** the drawables under `root` the split's late call draws again (any transparent material), as
 * `renderSplitPass.ts`'s `collect` picks them */
function transparentDrawables(root: THREE.Object3D): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  root.traverse((o) => {
    const d = o as THREE.Mesh & { isLine?: boolean; isPoints?: boolean; isSprite?: boolean };
    if (!(d.isMesh || d.isLine || d.isPoints || d.isSprite) || !d.material) return;
    const list = Array.isArray(d.material) ? d.material : [d.material];
    if (list.some((m) => m.transparent)) out.push(d);
  });
  return out;
}

/** the winter decor's buffers: `disposeObject3D` leaves an instanced mesh's own matrices on the GPU */
function freeWinter(group: THREE.Object3D): void {
  disposeObject3D(group);
  group.traverse((o) => {
    if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
  });
}

/** a modeled venue's textures: `disposeObject3D` frees only `map`, and a glTF material fills up to
 * a dozen slots (`renderModelVenue.ts` lists them on the group as it prepares it) */
function freeModelTextures(group: THREE.Object3D): void {
  const texs = group.userData.textures as THREE.Texture[] | undefined;
  if (!texs) return;
  for (const t of texs) t.dispose();
  group.userData.textures = [];
}
