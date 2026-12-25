/**
 * RENDER lane — the 3D scene chunk's import-boundary rules (Day 1, `docs/biobuzz/plan-3d.md`
 * §2.3, §2.5, §9). Pure SOURCE checks, no DOM and no `three` import here: this lane proves the
 * CHUNK BOUNDARY is honoured by reading files as text, the same style as `scripts/smoke.ts`'s
 * own SOURCE GUARD block (~line 14474) — a grep, deliberately, because "don't write this" can
 * only be checked by reading the source, not by running it.
 *
 * Kept fast on purpose (a handful of `readFileSync` calls over a few dozen files): this lane
 * never boots physics or steps a world.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { PLATE_FONT_KEYS } from '../../src/cosmetics';
import { PLATE_FONTS, plateFontOf } from '../../src/plateFonts';
import { PLATE_FONT_METRICS, plateInkOf, plateTextLayout } from '../../src/plateLayout';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { moduleFor } from '../../src/games';
import { hiveCellTarget } from '../../src/games/biobuzz/elements';
import { bbAimHeading, bbTurretSolution } from '../../src/games/biobuzz/robot';
import { bbAimTarget, bbCellSideOf, bbPretendHive, bbTurretShotEnters } from '../../src/games/biobuzz/play';
import {
  BB3_CHASSIS_TOP_Z,
  BB3_NECTAR_TURRET_R,
  BB3_NECTAR_TURRET_TOP_Z,
  BB3_TURRET_R,
  BB3_TURRET_TOP_Z,
  BB_AIM_TOL,
  BB_CELL_OPEN,
  BB_HIVE_OPEN_Z,
  BB_HOOD_DEFAULT_DEG,
} from '../../src/games/biobuzz/config';
// -- LANE A (FIELD RENDER) imports, kept in their own block beside lane B's --------------
import {
  BB3_WALL_H,
  BB_GARDEN,
  BB_HALF_X,
  BB_HALF_Y,
  BB_LZ,
  BB_NECTAR_R,
  BB_TAPE,
  BB_TAPE_W,
  BB_TILE_SEAMS,
  BB_VIEW_MARGIN,
} from '../../src/games/biobuzz/config';
// THE FIELD MAT'S SURFACE (2026-09-21) — `scene/renderTiles.ts` is deliberately almost all pure
// functions over numbers, so the seam the owner asked for is MEASURED here rather than grepped.
import {
  BB_TILE_TOOTH,
  bbTileDetail,
  TILE_JOINT,
  TILE_JOINT_SHADE,
  TILE_JOINT_SHADE_W,
  TILE_JOINT_W,
  TILE_MAT,
  TILE_TEX_SIZE,
  TILE_VOID,
  tileFlankGeometry,
  tileJunctions,
  tileOutline,
  tileSeamLean,
  tileSeamPaths,
  tileSeamPolyline,
  tileTone,
} from '../../src/games/biobuzz/scene/renderTiles';
import { drawBiobuzzField, snapTapeGroup } from '../../src/games/biobuzz/drawField';
// the CAD loader's own DOM-free exports — the AprilTag bitmap, the ID table the manual sets, and
// the creased-normal pass. Importing a `scene/` module here is fine: this is a script, not the
// bundle, and the chunk-boundary checks above read the SOURCE rather than the module graph.
import {
  CREASE_ANGLE_DEG,
  TAG_CELL_IN,
  TAG_IDS as BB_TAG_IDS,
  TAG_SIZE_IN,
  apriltag36h11Cells,
  clearPanelAlphaAt,
  clearPanelLightIndependent,
  clearPanelPresence,
  clearPanelSheenGain,
  clearPanelVeilAt,
  computeCreasedNormals,
  sheetFacingBalance,
  CLEAR_SHEETS_ARE_SINGLE_SIDED,
  assembleFieldGroups,
  hiveFrameComponents,
  HIVE_FRAME_NODES,
  weldedComponents,
  shellWindingStats,
  analyseMeshShells,
} from '../../src/games/biobuzz/scene/renderFieldGlb';
import { cadCaptureTheta, fieldColliders3d } from '../../src/games/biobuzz/sim3d/fieldColliders';
import { COLORS as SHARED_COLORS } from '../../src/config';
import {
  BB_BOX_DEPTH,
  BB_BOX_H,
  BB_BOX_LEN,
  BB_BOX_SLOTS,
  BB_BOX_T,
  bbNectarBoxRect,
  bbNectarBoxSlot,
} from '../../src/games/biobuzz/nectarBox';
// ── LANE B (ROBOT RENDER) imports — the 3D robot model's own checks, kept in their own block so
// they are easy to see and easy to move. ───────────────────────────────────────────────────────
import type { RobotSpec, RobotState } from '../../src/types';
import { bbFlowerInReach, bbFootprint, bbMouths, bbPlacePointLocal, bbRobotSolids } from '../../src/games/biobuzz/robot';
import { chassis3dShapes } from '../../src/games/biobuzz/sim3d/bodies';
import {
  BB_END_BAR_INSET,
  BB_END_BAR_H,
  BB_FRONT_ARROW_T,
  BB_FRONT_INK,
  BB_REAR_INK,
  bbBoxTubeGlyph,
  bbChassisKeepOuts,
  bbEndBarSegments,
  bbFrontMarks,
  type BbKeepOut,
} from '../../src/games/biobuzz/parts';
import { coerceBiobuzzSpec } from '../../src/games/biobuzz/coerce';
import { BB_FLOWER_PLATE_OUTLINE, BB_PRESETS } from '../../src/games/biobuzz/config';
import { cadFlowerRings } from '../../src/games/biobuzz/sim3d/fieldColliders';
import { BB_STARTER_BOTS } from '../../src/games/biobuzz/presets';
import { BB_SCORE_MODES } from '../../src/games/biobuzz/mounts';
import { BB_TOP_CAP_Z, bbTopCapBand, bbTopCapSegments } from '../../src/games/biobuzz/scene/renderRobots';
import { BB_INTAKE_KINDS, bbIntakeKindOf, bbLiftOf } from '../../src/games/biobuzz/mechs';
import { drawBiobuzzIntakeReach } from '../../src/games/biobuzz/drawRobot';
import {
  BB_BOX_TUBE_ARM_T,
  BB_BOX_TUBE_ARM_W,
  BB_BOX_TUBE_BASE_BELOW,
  BB_BOX_TUBE_CLAW_REACH,
  BB_BOX_TUBE_EXTEND_S,
  BB_BOX_TUBE_FLOWER_GAP,
  BB_BOX_TUBE_JAW_H,
  BB_BOX_TUBE_JAW_L,
  BB_BOX_TUBE_PALM_BACK,
  BB_BOX_TUBE_RETRACT_F,
  BB_BOX_TUBE_SECTIONS,
  BB_BOX_TUBE_TIP_CLEAR,
  BB_BOX_TUBE_WALL,
  BB_BOX_TUBE_WRIST_E,
  BB_BOX_TUBE_WRIST_H,
  BB_BOX_TUBE_WRIST_HALF,
  BB_BOX_TUBE_WRIST_TOP,
  BB_BOX_TUBE_YOKE_OUT,
  BB_BOX_TUBE_CLAW_HALF,
  BB_BOX_TUBE_Z,
  bbBoxTubeJoints,
  bbBoxTubePhases,
  bbBoxTubePose,
  bbLiftPlaceLocal,
  bbMechEnvelopes,
  bbTowerBoxRobot,
  BB_BRACE_PROUD,
  BB_DECK_Z,
  BB_FLOWERS,
  BB_FLOWER_D,
  BB_FLOWER_FOOT,
  BB_FLOWER_OPEN_R,
  BB_FLOWER_OUTER_MAX,
  BB_FLOWER_OUTER_MIN,
  BB_FLOWER_TOP_Z,
  bbFlowerOuterR,
  FLOWER_MOUTH,
  FLOWER_RING_Z,
  BB_PLACE_TOL,
  BB_FEED_WALL_T,
  BB_FLYWHEEL_CLEAR,
  BB_FLYWHEEL_D_MM,
  BB_FLYWHEEL_R,
  bbHead,
  BB_HOOD_ARM_T,
  BB_HOOD_SIDE_CLEAR,
  BB_HOOD_T,
  BB_HOOD_WRAP,
  BB_INTAKE_THROAT_FRAC,
  BB_LAUNCH_Z0,
  BB_MOTOR_MOUNT_RIM,
  BB_RAMP_ANGLE,
  BB_RAMP_DEPLOY_S,
  BB_RAMP_DECK_Z,
  BB_RAMP_WEDGE_THICK,
  BB_RAMP_FLOOR_Z,
  BB_RAMP_IN,
  BB_RAMP_L,
  BB_RAMP_OUT,
  BB_RAMP_PIVOT_BACK,
  BB_RAMP_PIVOT_Z,
  BB_RAMP_TIP_Z,
  BB_SHOOTER_PLATE_T,
  BB_SIDE_PLATE_BOTTOM_Z,
  BB_SIDE_PLATE_FRONT_X,
  BB_SIDE_PLATE_TOP_Z,
  BB_FLOWER_RETRIEVE_Z,
  BB_SIDE_ROLLER_BOSS_R,
  BB_SIDE_ROLLER_HUB_R,
  BB_SIDE_ROLLER_OUT,
  BB_SIDE_ROLLER_PROTRUDE,
  BB_SIDE_ROLLER_R,
  BB_SIDE_ROLLER_REACH,
  bbSideRollerY,
  bbSideRollerYokeY,
  BB_MIN_LENGTH,
  BB_MAX_LENGTH,
  BB_MIN_WIDTH,
  BB_MAX_WIDTH,
  BB_TURRET_AXLE_Z,
  BB_TURRET_BRACE_R,
  BB_TURRET_BRACES,
  BB_TURRET_MOTOR_R,
  BB_TURRET_PITCH_MAX,
  BB_DEG,
  BB_TURRET_PITCH_MIN,
  BB_TURRET_PITCH_REST,
  BB_TURRET_PLATE_TOP_Z,
  BB3_HEIGHT_DEFAULT,
  BB3_HEIGHT_MAX,
  BB3_HEIGHT_MIN,
  BB3_MOUTH_SLOT_Z,
  BB3_STOW_MAX,
} from '../../src/games/biobuzz/config';
// ⚠️ THE ONE PLACE IN THIS LANE THAT REACHES INTO `scene/`, AND THE ONLY SCRIPT THAT IMPORTS
// `three`. The chunk-boundary rules this file enforces are about `src/`; a Node smoke script is
// not bundled, and `buildTurret` touches no DOM. It is here because five passes of shooter
// geometry were signed off by a lane that could only grep the source — see its own header, and
// the SHOOTER block below.
import {
  BB_INTAKE_ARM_INSET,
  BB_SIGN_DIGIT_H,
  BB_SIGN_H,
  BB_SIGN_TEX_H,
  BB_SIGN_TEX_W,
  BB_SIGN_MARGIN,
  BB_SIGN_MIN_H,
  BB_SIGN_MIN_W,
  BB_SIGN_W,
  BB_WHEEL_PARTS,
  BB_XDRIVE_INSET_X,
  BB_XDRIVE_INSET_Y,
  bbRobotSignOrientation,
  bbRobotSignText,
  bbWheelDetail,
  buildBoxTube,
  buildDriveWheel,
  buildEndPlates,
  buildFrame,
  buildFrontMarks,
  buildIntake,
  buildRobotGroup,
  buildSwervePod,
  buildTurret,
  buildWheels,
  disposeRobotGroup,
  endWheelSpanY,
  poseBoxTubeRig,
  wheelKindOf,
} from '../../src/games/biobuzz/scene/renderRobots';
import { wheelRollSpeed } from '../../src/games/biobuzz/scene/renderWheelRoll';
// ── the High chassis (gfx/robot-detail, 2026-10-10): its own exports, in a block of their own ──
import {
  BB_CAP_SCREW_H,
  BB_PLATE_BAND,
  BB_PLATE_HOLE_MAX_R,
  BB_PLATE_HOLE_MIN_D,
  BB_PLATE_MIN_CUT,
  BB_PLATE_WEB,
  BB_SIDE_PLATE_CUT_H,
  BB_SIGN_LAND_HALF,
  bbCapFasteners,
  bbFrameCacheStats,
  bbSidePlateCut,
  bbSidePlateHoleLoops,
} from '../../src/games/biobuzz/scene/renderRobots';
// ── the bay under the deck (gfx/robot-detail Stage 2, 2026-10-11), a block of its own. Its chunk
// registers itself with `renderRobots.ts` as it loads (`bbRegisterBay`), so importing it here is
// what puts the bay on every High robot this lane builds ──
import { BB_DRIVE_MOTOR, bbInnerHalfWidth, bbPanLength, buildFixedShooter as bayBuildFixedShooter } from '../../src/games/biobuzz/scene/renderRobots';
import {
  BB_BAY_CEILING,
  BB_BAY_FLOOR,
  BB_HUB_PORT_STRIP,
  BAY_LINER_T,
  BAY_WIRE_CLEAR,
  BAY_WIRE_GAP,
  BAY_WIRE_OWN,
  BAY_WIRE_PORT_FREE,
  BAY_WIRE_R,
  bbBayHit,
  bbBayLayout,
  bbBayShapes,
  bbBayShown,
  bbInnerPlateLands,
  bbUnderDeckObstacles,
  type BbBayShape,
} from '../../src/games/biobuzz/scene/renderBay';
import { applyRobotSurfaces, revertRobotSurfaces } from '../../src/games/biobuzz/scene/renderSurfaceRobots';
import { ROBOT_FAMILY_FINISH as BAY_FAMILY_FINISH } from '../../src/games/biobuzz/graphics/finishes';
// ── the robot-detail review fixes (gfx/robot-detail, 2026-10-11), a block of their own ──
import { BB_CAP_SCREW_R, intakeArmKeepOuts } from '../../src/games/biobuzz/scene/renderRobots';
import { bbDeckWindows, poseHeld } from '../../src/games/biobuzz/scene/renderKit';
import { bbShotWheel, poseHood } from '../../src/games/biobuzz/scene/renderRobots';
import { bbRampEdgeOf } from '../../src/games/biobuzz/mechs';
import { bbFixedPitch } from '../../src/games/biobuzz/robot';
import { SANDBOX_SHOTS } from '../../src/sim/sandbox';
import { bbBayLayoutKey } from '../../src/games/biobuzz/scene/renderBay';
import { loadOptionalChunk, optionalChunkFailed } from '../../src/optionalChunks';
// ── the High mechanisms (gfx/robot-detail, 2026-10-10), a block of their own ──
import { turretRadius as bbTurretRadiusForDetail } from '../../src/games/biobuzz/mounts';
import { BB_TURRET_RING_H as BB_RING_H_FOR_DETAIL } from '../../src/games/biobuzz/config';
import { lengthLimits } from '../../src/sim/drivetrain';
import { BB_MOUNT_POSITIONS, bbMouthFrame, turretLocal, type BbMountPos } from '../../src/games/biobuzz/mounts';
import { bbFixedAxisLocal, bbFixedFacing, bbFixedHood, bbFixedLocal, bbMuzzleLocal } from '../../src/games/biobuzz/robot';
import { BB_FIXED_HOOD_MAX_DEG, BB_FIXED_HOOD_MIN_DEG } from '../../src/games/biobuzz/config';
import { INTAKE_RAIL_T } from '../../src/config';
import { BB_DEFAULT_SPEC } from '../../src/games/biobuzz/coerce';
import { bbCoerceSpec } from '../../src/games/biobuzz/robotConfig';
import { bbCoerce } from './harness';
import { bbSpecKey } from '../../src/games/biobuzz/specKey';
import { SHOT, SHOT_ARC_MAX, shotArc, solveShotPath } from '../../src/games/biobuzz/shotPath';
import { drawBiobuzzShotPath } from '../../src/games/biobuzz/drawShot';
import { CAMERA_PREFS, fallBackTo2d, getCameraPref, getViewPref, resolveSceneCamera, setViewPref } from '../../src/games/biobuzz/graphics/store';
import { VIEW_KEY } from '../../src/storageKeys';
import {
  bindFreeCamCustom,
  clampFreeCam,
  defaultFreeCam,
  dollyFreeCam,
  dollyFreeCamToward,
  coerceFreeCamNav,
  freeCamBindLabel,
  freeCamNavFor,
  freeCamOrbitDelta,
  freeCamPanGain,
  freeCamWheelDir,
  freeCamWheelSign,
  FREE_CAM_NAV_DEFAULT,
  FREE_CAM_PRESET_HINT,
  FREE_CAM_PRESET_LABEL,
  FREE_CAM_PRESET_WHEEL,
  FREE_CAM_PRESETS,
  freeCamGesture,
  freeCamPose,
  orbitFreeCam,
  panFreeCam,
  FREE_CAM_DIST_MAX,
  FREE_CAM_DIST_MIN,
  FREE_CAM_PITCH_MAX,
  FREE_CAM_PITCH_MIN,
  type FreeCamBind,
  type FreeCamGesture,
  type FreeCamPreset,
  type FreeCamState,
} from '../../src/games/biobuzz/graphics/freeCam';
import {
  coerceDriverHeightIn,
  driverEyeAim,
  driverShotWindow,
  fieldViewPoints,
  fitDriverShot,
  driverEyePoint,
  shotHolds,
  shotProject,
  HIVE_MOUTH_POINTS,
  HIVE_VIEW_POINTS,
  SHOT_MARGIN,
  SHOT_PITCH_MAX,
  SHOT_PITCH_MIN,
  DRIVER_HEIGHT_MAX_IN,
  DRIVER_HEIGHT_MIN_IN,
  EYE_VERTEX_OFFSET_IN,
  ROLE_ALONG_WALL_FRACTION,
  STAND_BACK_IN,
  type DriverRole,
} from '../../src/games/biobuzz/graphics/driverEye';
import { ALLIANCE_AREA, HIVE, WALL_H } from '../../src/games/biobuzz/fieldDims.gen';
import { hFovFromV, vFovForScreen, vFovFromH, HUMAN_BINOCULAR_HFOV_DEG } from '../../src/games/biobuzz/graphics/fov';
// the wheel block below needs the preset COLUMNS (to assert the tier mapping) and the sim's own
// wheel diameter (to assert the drawn mecanum IS the wheel the drive model is derived from)
import { GFX_PRESETS } from '../../src/games/biobuzz/graphics/settings';
import { GFX_MOVED_DEFAULTS, GFX_STATE_REV, RETIRED_ENVIRONMENTS } from '../../src/games/biobuzz/graphics/settings';
import { ACES_IN, ACES_OUT, acesFilmic, acesFilmicInverse, canSplit, createSplitPass, DECODE_FRAG, LATE_LAYER } from '../../src/games/biobuzz/scene/renderSplitPass';
import { aaFingerprint } from '../aa-probe/fingerprint';
import * as C from '../../src/config';
import { bbRoleLabel } from '../../src/games/biobuzz/config';
import { createCameras, setCameraTuning, setDriverHeightIn } from '../../src/games/biobuzz/scene/renderCameras';
import type { SceneFrame } from '../../src/games/module';
import { viewAngleOf } from '../../src/sim/field';
import {
  GFX_AUTO_MAX_TIER,
  GFX_AUTO_STEP_MAX_TIER,
  GFX_NOT_OFFERED,
  GFX_PIXEL_BUDGET,
  GFX_PRESETS,
  GFX_PRESETS_ALL,
  GFX_TIERS,
  getGraphics,
  resetGraphicsToAuto,
  setGraphicsPreset,
  setGraphicsTier,
  coerceGraphicsSettings,
  coerceGraphicsState,
  coerceMaxFps,
  contextLossTier,
  effectivePixelRatio,
  fpsFromSliderPos,
  frameIntervalMs,
  GFX_FPS_MAX,
  GFX_FPS_MIN,
  GFX_FPS_SLIDER_MAX,
  GFX_FPS_SLIDER_NO_CAP,
  GFX_FPS_STEPS,
  isCustomFps,
  matchesPreset,
  MAX_FPS_UNLIMITED,
  MAX_FPS_VSYNC,
  msaaSamples,
  shadowBlurRadius,
  shadowBlurSamples,
  shadowMapSize,
  sliderPosFromFps,
  wantsPost,
  wantsSurfaces,
  type GraphicsTier,
} from '../../src/games/biobuzz/graphics/settings';
import {
  SLIP_MS,
  SLIP_WINDOW_MS,
  STALL_MS,
  WARMUP_DOWN_MS,
  WARMUP_MS,
  WARMUP_UP_MS,
  createQualityGovernor,
  firstGuess,
  p95,
  stepTier,
  type GpuProbe,
} from '../../src/games/biobuzz/graphics/auto';
// -- AUTO'S EXTREME TRIAL (2026-10-10), in its own import block ---------------------------
import {
  BASELINE_MS,
  EXTREME_COST_FACTOR,
  GUARD_GPU_MS,
  GUARD_LATE_MAX,
  GUARD_WINDOW_MS,
  ENTRY_PERIOD_MS,
  PACE_FLOOR_MAX_MS,
  TRIAL_ENTRY_GPU_MS,
  TRIAL_GPU_MS,
  TRIAL_LATE_MAX,
  TRIAL_MIN_FPS,
  TRIAL_MS,
  TRIAL_READY_TIMEOUT_MS,
  TRIAL_SETTLE_MS,
  TRIAL_SIZE_SLACK,
  applyFirstGuess,
  contextLossTrial,
  lateThreshold,
  verdictStands,
  type EffectsState,
  type QualityGovernor,
} from '../../src/games/biobuzz/graphics/auto';
import { coerceExtremeTrial, extremeTrialFor, setGraphicsSetting, type ExtremeTrial, type GraphicsState } from '../../src/games/biobuzz/graphics/settings';
import { GPU_TIMER_SLOTS, createGpuTimer } from '../../src/games/biobuzz/scene/renderGpuTimer';
import {
  BASE_RIG,
  BB_ENVIRONMENTS,
  BB_ENVIRONMENT_IDS,
  canFetchHdri,
  environmentDef,
  environmentDefFor,
  hdriEnvironments,
  pickableEnvironments,
  type VenueSpec,
} from '../../src/games/biobuzz/graphics/environments';
import { bbVenueDetail, buildBiobuzzVenue, groundMottle } from '../../src/games/biobuzz/scene/renderVenue';
import { ENVIRONMENT_IDS, type EnvironmentId } from '../../src/games/biobuzz/graphics/settings';
import { drawBiobuzzFlowerReadout } from '../../src/games/biobuzz/drawFlowerReadout';
import { BIOBUZZ_MODULE } from '../../src/games/biobuzz';
import type { SceneOverlayView } from '../../src/games/module';
import { THIRD_PARTY } from '../../src/contributors';
// -- the retired photographed venues (2026-11-04) and the venue sight lines (2026-11-01) -----------
import { CC_BY_4, creditedEnvironments, environmentCredit, isGeneratedModel, venueFileBytes } from '../../src/games/biobuzz/graphics/environments';
import { neighbourFields } from '../venue-models/grb/generate';
import { BB_HIVE_TILT_DEG as NEIGHBOUR_STOP_DEG } from '../../src/games/biobuzz/config';
// -- the modeled venues (2026-11-04) ----------------------------------------------------------------
import { VENUE_MAX_TRIES, bbModelDetail, noteVenueFailure, venueAssetUrl, venueBlocked } from '../../src/games/biobuzz/graphics/venueFiles';
import { growClearBox, inVenueBox, insetCameraRoom, obstacleTris, triTouchesBox, trisInBox, type VenueBox, type VenueTris } from '../../src/games/biobuzz/graphics/venueRoom';
import { countMissing, modelTexturesOf, prepareModelVenue } from '../../src/games/biobuzz/scene/renderModelVenue';
import { POSES as MENU_POSES } from '../../src/ui/menuStagePoses';
import { VENUE_OVERHEAD_LAYER } from '../../src/games/biobuzz/scene/renderVenue';
import type { EnvironmentDef } from '../../src/games/biobuzz/graphics/environments';
import {
  MAST_AT,
  RIG_CLEAR_IN,
  STANDS_MARGIN_IN,
  applyVenueLayers,
  syncVenueRigLayer,
  venueCameraRoom,
} from '../../src/games/biobuzz/scene/renderVenue';
import type { CameraRoom } from '../../src/games/biobuzz/scene/renderCameras';
import { BB_HIVE_X as SIGHT_HIVE_X } from '../../src/games/biobuzz/config';
import { ORBIT_RADIUS_MAX as CAM_ORBIT_RADIUS_MAX, createCameras as createSweepCameras } from '../../src/games/biobuzz/scene/renderCameras';
import { Renderer } from '../../src/render/renderer';
import type { RobotSpec, World } from '../../src/types';
import { mkWorld, type Check } from './harness';
// COSMETICS (Day 4, `docs/cosmetics-plan.md`) — the 2D halo/decal helpers are DOM-free, so they
// are checked directly against a stub context, same as the tape probe above.
import { drawDecal, drawRobot as drawDecodeRobot, ROBOT_TRIM } from '../../src/render/drawRobot';
import { drawChainRobot } from '../../src/games/chain/drawRobot';
import { createChainWorld } from '../../src/games/chain/spawn';
import { createBiobuzzWorld } from '../../src/games/biobuzz/spawn';
// -- THE TURRET AT ITS CHASSIS'S MOMENT (2026-11-04): the draw between ticks and the turret clock
import { biobuzzStep as biobuzzStepForDraw } from '../../src/games/biobuzz/step';
import { DEFAULT_ASSISTS as DEFAULT_ASSISTS_FOR_DRAW } from '../../src/sim/spawn';
import { captureTick, drawAtAlpha, newTickPoses } from '../../src/games/biobuzz/tickDraw';
import { lerpTurret, turretPoseOf, withTurret } from '../../src/net/turretDraw';
import { drawBiobuzzRobot } from '../../src/games/biobuzz/drawRobot';
import { createWorld as createDecodeWorld } from '../../src/sim/spawn';
// -- THE PERFORATED CAD SCORING ELEMENTS (2026-09-21), in their own import block --------
import { BB_POLLEN_R } from '../../src/games/biobuzz/config';
import { buildBiobuzzElements, setElementDetail, updateBiobuzzElements } from '../../src/games/biobuzz/scene/renderElements';
import { ELEMENT_RADIUS_TOL_IN } from '../../src/games/biobuzz/scene/renderElementsGlb';
// -- PHYSICAL MATERIALS (Extreme, 2026-09-27), in their own import block ----------------
import { FINISHES, ROBOT_FAMILY_FINISH, VENUE_FLOOR_FINISH, finishF0, type DetailKind, type FinishId } from '../../src/games/biobuzz/graphics/finishes';
import { detailData, detailTexture } from '../../src/games/biobuzz/scene/renderSurfaceKit';
import { probeBoxFor, probeGains } from '../../src/games/biobuzz/scene/renderSurfaceProbe';
import { floorEdit } from '../../src/games/biobuzz/scene/renderSurfaceField'; // the tile joint (2026-10-10)
// -- IMPORTED ROBOTS (robot import, rendering lane), in their own import block ----------------
import { buildBiobuzzRobots, updateBiobuzzRobots } from '../../src/games/biobuzz/scene/renderRobots';
import {
  IMPORTED_MESH_TEMPLATE_CAP,
  cloneImportedMesh,
  importedMeshKey,
  importedMeshesSettled,
  importedMeshSlots,
  installImportedMeshForTests,
  onImportedMeshChange,
} from '../../src/games/biobuzz/scene/renderImported';
import { IMPORTED_MESH_TO_ROBOT, registerImportedAssets } from '../../src/render/importedAssets';
import { coerceImported, importedWheels, polyBounds, polyPointDepth } from '../../src/sim/imported';
import { coerceSpec } from '../../src/sim/spawn';
import { buildBoxesGlb, IMPORT_FIXTURE_BOXES, IMPORT_FIXTURE_HEIGHT, IMPORT_FIXTURE_HULL } from './fixtures/importGlb';
import { bbDumpZ, bbDumperFrame, bbImportLaunchLine, bbImportTurretAxleZ } from '../../src/games/biobuzz/importMech';
import { bbLauncherOf as bbLauncherOfMech } from '../../src/games/biobuzz/mechs';
import { BB_LAUNCH_LINE_FRAC as BB_LINE_FRAC } from '../../src/games/biobuzz/config';
import { EDGE_PERP as BB_EDGE_PERP, edgeGeom as bbEdgeGeom } from '../../src/games/biobuzz/mounts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const BIOBUZZ_DIR = join(root, 'src', 'games', 'biobuzz');
const SCENE_DIR = join(BIOBUZZ_DIR, 'scene');

/** every `.ts`/`.tsx` file under `dir`, recursively, as paths relative to the repo root. */
/**
 * THE SHIPPED FIELD ASSET, DECODED ONCE AT MODULE LOAD — GL-free, in Node, through the very
 * loader the app uses. It is a TOP-LEVEL await because a lane function is synchronous and
 * `GLTFLoader.parse` is not: `EXT_meshopt_compression` is required by this file, so the decoder's
 * wasm has to come up before a single triangle exists. ~1 s, once, and it is what lets the
 * back-face check below measure the REAL geometry instead of a belief about it.
 */
async function parseShippedGlb(file: string): Promise<THREE.Group | null> {
  try {
    const here = dirname(fileURLToPath(import.meta.url));
    const buf = readFileSync(join(here, '..', '..', 'public', 'models', 'biobuzz', file));
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    return await new Promise<THREE.Group | null>((resolve) => {
      loader.parse(ab, '', (g) => resolve(g.scene), () => resolve(null));
    });
  } catch {
    return null;
  }
}
const FIELD_GLB_SCENE: THREE.Object3D | null = await parseShippedGlb('field.glb');
/** the LOW LOD too — the hive's mis-filed parts have to be found on BOTH, and it is the one the
 *  `assembleFieldGroups` check can run end to end, because only the HIGH path wants a canvas. */
const FIELD_LOW_GLB_SCENE: THREE.Group | null = await parseShippedGlb('field-low.glb');

/** ⚠️ ONE FRESH PARSE PER BLOCK THAT CALLS `assembleFieldGroups`. It mutates its argument in
 *  place — resolved PBR materials over the glTF's `<finish>#<hex>` names, repaired index buffers,
 *  replaced geometries — so a second call on the same object reads its own output back through
 *  `parseMaterialName`, which rejects it and repaints the field grey. These four feed the
 *  WHOLE-FIELD WINDING REPAIR blocks at the end of `renderChecks`. */
const WIND_RAW_HIGH: THREE.Group | null = await parseShippedGlb('field.glb');
const WIND_FIX_HIGH: THREE.Group | null = await parseShippedGlb('field.glb');
const WIND_PRISTINE_HIGH: THREE.Group | null = await parseShippedGlb('field.glb');
const WIND_CLEAR_HIGH: THREE.Group | null = await parseShippedGlb('field.glb');
const WIND_FIX_LOW: THREE.Group | null = await parseShippedGlb('field-low.glb');

/** and the SCORING ELEMENTS. `elements.glb` is a separate asset from a separate pipeline
 * (`scripts/field-cad/elements.mjs`) but the same pinned STEP, so it decodes the same way. */
const ELEMENTS_GLB_SCENE: THREE.Group | null = await parseShippedGlb('elements.glb');

/**
 * AN IMPORTED ROBOT'S MESH, THROUGH THE REAL PATH — once, at module load, for the same reason the
 * field is: the lane function is synchronous and the parse is not. A synthetic GLB
 * (`fixtures/importGlb.ts`) is LENT to the asset seam the way the editor lends a draft, and
 * `importedMeshKey` — the rebuild key's mesh half — is read at each step. `importedRobotChecks`
 * asserts on what was seen.
 */
const IMPORT_PROBE_ID = '1a2b3c4d5e6f7a8b';
async function importedMeshProbe(): Promise<{ keys: string[]; told: number; spec: RobotSpec }> {
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 20; i++) await new Promise<void>((r) => setTimeout(r, 0));
  };
  const spec = coerceSpec(
    {
      ...BB_DEFAULT_SPEC,
      imported: { v: 1, id: IMPORT_PROBE_ID, hull: IMPORT_FIXTURE_HULL, heightIn: IMPORT_FIXTURE_HEIGHT },
    },
    BB_DEFAULT_SPEC,
    'biobuzz',
  );
  let told = 0;
  const off = onImportedMeshChange((id) => {
    if (id === IMPORT_PROBE_ID) told++;
  });
  const keys: string[] = [importedMeshKey(spec)];
  await settle();
  keys.push(importedMeshKey(spec)); // nothing on this device: still the placeholder
  registerImportedAssets(IMPORT_PROBE_ID, { mesh: new Blob([buildBoxesGlb(IMPORT_FIXTURE_BOXES)], { type: 'model/gltf-binary' }) });
  keys.push(importedMeshKey(spec)); // a mesh lent: a NEW slot, loading
  await settle();
  keys.push(importedMeshKey(spec)); // parsed
  off();
  return { keys, told, spec };
}
const IMPORT_PROBE = await importedMeshProbe();

/**
 * `importedMeshesSettled` — what the replay export awaits before its first frame (it draws every
 * frame in one synchronous burst, so a parse in flight would leave the file on the placeholder).
 * Read at module load for the same reason as the probe above: the await is the thing tested.
 */
async function importedSettleProbe(): Promise<{ afterMesh: string; afterNone: string; immediate: boolean }> {
  const mk = (id: string): RobotSpec =>
    coerceSpec({ ...BB_DEFAULT_SPEC, imported: { v: 1, id, hull: IMPORT_FIXTURE_HULL, heightIn: IMPORT_FIXTURE_HEIGHT } }, BB_DEFAULT_SPEC, 'biobuzz');
  const withMesh = mk('1a2b3c4d5e6f7a8c');
  const without = mk('1a2b3c4d5e6f7a8d');
  registerImportedAssets('1a2b3c4d5e6f7a8c', { mesh: new Blob([buildBoxesGlb(IMPORT_FIXTURE_BOXES)], { type: 'model/gltf-binary' }) });
  // NO earlier ask: the settle call itself must start the loads
  await importedMeshesSettled([withMesh, without, BB_DEFAULT_SPEC]);
  const afterMesh = importedMeshKey(withMesh);
  const afterNone = importedMeshKey(without);
  // a settled slot answers at once
  let immediate = false;
  void importedMeshesSettled([withMesh]).then(() => (immediate = true));
  await new Promise<void>((r) => setTimeout(r, 0)); // one turn: no load, no parse
  return { afterMesh, afterNone, immediate };
}
const IMPORT_SETTLE = await importedSettleProbe();

function walkTs(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      out.push(...walkTs(p));
      continue;
    }
    if (e.name.endsWith('.ts') || e.name.endsWith('.tsx')) out.push(p);
  }
  return out;
}

/** `p`, relative to the repo root, forward-slashed regardless of platform — a Windows
 * checkout must not turn a path-prefix assertion into a false negative. */
function relPosix(p: string): string {
  return relative(root, p).split('\\').join('/');
}

/** strip line and block comments the crude way `smoke.ts`'s own guard does — good enough for a
 * grep whose false positives would only be inside a comment describing the very string. */
function codeLines(path: string): string[] {
  return readFileSync(path, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.replace(/\/\/.*$/, '').replace(/^\s*\*.*$/, ''));
}

export function renderChecks(check: Check): void {
  const allFiles = walkTs(BIOBUZZ_DIR);
  const sceneFiles = allFiles.filter((p) => p.startsWith(SCENE_DIR + '\\') || p.startsWith(SCENE_DIR + '/'));

  check('scene/ actually has files (else every check below is vacuous)', sceneFiles.length > 0, String(sceneFiles.length));

  // ---- IMMERSIVE VR (`renderXR.ts`, merged 2026-11-02) -------------------------------------
  {
    const xr = readFileSync(join(SCENE_DIR, 'renderXR.ts'), 'utf8');
    const sc = readFileSync(join(SCENE_DIR, 'renderScene.ts'), 'utf8');
    const css = readFileSync(join(root, 'src', 'ui', 'styles.css'), 'utf8');
    // the MATCH score, as the flat HUD shows it: `bbScoreWorld` leaves out the fouls and a RED's void
    check(
      'VR: the scoreboard draws the MATCH score (fouls in, a voided alliance 0), not the points on the field',
      /m\.scores\.red\.total/.test(xr) && /m\.scores\.blue\.total/.test(xr) && !/import[^;]*\bbbScoreWorld\b/.test(xr),
    );
    // three draws each eye with layer 1 (left) or 2 (right) and takes the other one off
    check('VR: the venue overhead layer is not one of three’s eye layers (1 left, 2 right)', VENUE_OVERHEAD_LAYER > 2, String(VENUE_OVERHEAD_LAYER));
    check('VR: ...and the headset camera is given it, like the other side-on cameras', /applyVenueLayers\(\[[^\]]*this\.xrRig \? \[this\.xrRig\.camera\]/.test(sc));
    // the headset's MSAA without the page's: the flat view draws through its own target
    check(
      'VR: an XR-capable browser builds the page context WITHOUT default-framebuffer MSAA and reports it to three’s XR manager',
      /createSceneRenderer\(canvas, \{ antialias: false, alpha: false, context: Xr\?\.context\(canvas\) \}\)/.test(sc) &&
        /static context\([\s\S]{0,200}antialias: false,[\s\S]{0,400}gl\.getContextAttributes = \(\) => \{[\s\S]{0,120}antialias: true/.test(xr),
    );
    check(
      'VR: only an interactive scene probes for a headset (not the menu stage, not the replay export), and only then fetches the VR chunk',
      /opts\.interactive !== false && \(await xrSupported\(\)\)\s*\? await loadOptionalChunk\('renderXR', \(\) => import\('\.\/renderXR'\)\)/.test(sc),
    );
    // its own lazy chunk (`xr` in bundleaudit.mjs): a browser that cannot open a session never loads it
    const xrImporters = sceneFiles.filter((f) => /^import (?!type)[^;]*from '\.\/renderXR'/m.test(readFileSync(f, 'utf8')));
    check('VR: renderXR.ts is a LAZY chunk (no static import of it anywhere in scene/)', xrImporters.length === 0, xrImporters.map(relPosix).join(', '));
    // the bottom centre is the score bar's clock
    const btn = /\.game-xr-enter \{[^}]*\}/.exec(css)?.[0] ?? '';
    check('VR: the Enter VR button sits at the top, clear of the score bar', /\btop:/.test(btn) && !/\bbottom:/.test(btn), btn.replace(/\s+/g, ' '));
  }

  // ---- every file under scene/ is named render*.ts ---------------------------------------
  const badNames = sceneFiles.filter((p) => !/^render[^/\\]*\.ts$/.test(relative(SCENE_DIR, p)));
  check(
    'every file under src/games/biobuzz/scene/ is named render*.ts',
    badNames.length === 0,
    badNames.map(relPosix).join(', '),
  );

  // ---- `three` (bare OR a subpath) appears ONLY under scene/, anywhere in src/ -----------
  /**
   * ⚠️ TWO HOLES, BOTH OF WHICH LET A THREE.JS IMPORT INTO THE MAIN CHUNK UNSEEN.
   *
   * It matched the BARE specifier only, so `import { GLTFLoader } from 'three/examples/jsm/...'`
   * — which is how three's loaders and controls are actually reached, and which pulls three
   * itself in as a dependency — read as not an import of three at all. And it scanned only
   * `src/games/biobuzz/**`, so the same line in `src/ui/`, `src/render/` or `src/lib/` was
   * outside the scan entirely; those are ordinary MAIN-chunk files, which is the worst place for
   * it and the only place this check exists to protect. The sim3d boundary scan three blocks
   * below has always walked all of `src/` — this is the same statement about the other chunk.
   */
  const threeRx = /from\s+['"]three(\/[^'"]*)?['"]|import\(\s*['"]three(\/[^'"]*)?['"]\s*\)/;
  /**
   * TWO LAZY ZONES may import three.js (`docs/robot-import-plan.md` §4): this game's `scene/` and
   * the robot importer's `src/robotImport/engine/`. Each is reached only by a dynamic `import()`
   * — the scene's below, the engine's in the block after this one.
   */
  const ENGINE_DIR = join(root, 'src', 'robotImport', 'engine');
  const inDir = (p: string, dir: string): boolean => p.startsWith(dir + sep) || p.startsWith(dir + '/');
  const isSceneFile = (p: string): boolean => inDir(p, SCENE_DIR);
  const threeOutside: string[] = [];
  const threeInside: string[] = [];
  const threeInEngine: string[] = [];
  for (const p of walkTs(join(root, 'src'))) {
    codeLines(p).forEach((line, i) => {
      if (!threeRx.test(line)) return;
      (isSceneFile(p) ? threeInside : inDir(p, ENGINE_DIR) ? threeInEngine : threeOutside).push(`${relPosix(p)}:${i + 1}`);
    });
  }
  check('every scene/ render file that uses three.js actually imports it (else the next check is vacuous)', threeInside.length > 0);
  check('the robot importer engine imports three.js too (else its boundary checks are vacuous)', threeInEngine.length > 0);
  check(
    "'three' (bare or a subpath) is imported ONLY under scene/ and src/robotImport/engine/, across all of src/",
    threeOutside.length === 0,
    threeOutside.join(', '),
  );

  // ---- the importer engine is reached ONLY through engineLoader.ts's one dynamic import ----
  /**
   * Same two rules the scene keeps, for the same reason: a STATIC import of anything under
   * `src/robotImport/engine/` from outside it would pull three.js and the loaders into whatever
   * chunk that file lives in (the main chunk, for the editor), and a SECOND dynamic specifier would
   * split the engine into facades `bundleaudit` cannot route to `importer`. Type-only imports are
   * erased by the compiler and are fine.
   */
  {
    const importRx = /(?:^|[^\w.])(?:import|export)\s+(type\s+)?[^'"]*?from\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;
    const staticEngine: string[] = [];
    const dynamicEngine: string[] = [];
    for (const p of walkTs(join(root, 'src'))) {
      if (inDir(p, ENGINE_DIR)) continue;
      const src = codeLines(p).join('\n');
      for (const m of src.matchAll(importRx)) {
        const spec = m[2] ?? m[3];
        if (!spec || !spec.startsWith('.')) continue;
        const target = join(dirname(p), spec);
        if (!inDir(target, ENGINE_DIR) && target !== ENGINE_DIR) continue;
        const line = src.slice(0, m.index).split('\n').length;
        if (m[3]) dynamicEngine.push(`${relPosix(p)}:${line} ${spec}`);
        else if (!m[1]) staticEngine.push(`${relPosix(p)}:${line}`);
      }
    }
    check('nothing outside src/robotImport/engine/ imports it STATICALLY', staticEngine.length === 0, staticEngine.join(', '));
    check(
      "every dynamic import of the engine is engineLoader.ts's one './engine/importerEngine'",
      dynamicEngine.length > 0 &&
        dynamicEngine.every((l) => l.startsWith('src/robotImport/engineLoader.ts:') && l.endsWith(' ./engine/importerEngine')),
      dynamicEngine.join(', '),
    );
  }

  // ---- nothing outside index.ts imports from ./scene, and index.ts only dynamically ------
  const sceneImportRx = /from\s+['"](\.\/)?scene(\/[^'"]*)?['"]|import\(\s*['"]\.\/scene[^'"]*['"]\s*\)/;
  const staticSceneImports: string[] = [];
  const dynamicSceneImports: string[] = [];
  for (const p of allFiles) {
    if (sceneFiles.includes(p)) continue; // files inside scene/ importing each other are fine
    codeLines(p).forEach((line, i) => {
      if (!sceneImportRx.test(line)) return;
      const loc = `${relPosix(p)}:${i + 1}`;
      if (/import\(/.test(line)) dynamicSceneImports.push(loc);
      else staticSceneImports.push(loc);
    });
  }
  check(
    'nothing outside scene/ imports it STATICALLY',
    staticSceneImports.length === 0,
    staticSceneImports.join(', '),
  );
  // ⚠️ TWO SLOTS, ONE SPECIFIER. `index.ts` fills `scene` (the match view) and `previewScene`
  // (the robot-builder turntable, `docs/roadmap.md` item 1), and BOTH write
  // `import('./scene/renderScene')` — the preview factory is re-exported from there rather than
  // imported by its own path. That is not tidiness: one dynamic specifier is ONE Rollup chunk, and
  // two would hoist three.js into a shared chunk with a thin facade either side. A facade carries
  // none of the marker strings `scripts/bundleaudit.mjs` routes the `scene` budget by, so both
  // would land in `other` and fail that audit for a reason with nothing to do with size. So the
  // rule is: every dynamic scene import is in `index.ts`, and they all name the same module.
  check(
    'every dynamic import(\'./scene/...\') is in index.ts',
    dynamicSceneImports.length > 0 && dynamicSceneImports.every((l) => l.startsWith('src/games/biobuzz/index.ts:')),
    dynamicSceneImports.join(', '),
  );
  {
    const indexSrc = readFileSync(join(BIOBUZZ_DIR, 'index.ts'), 'utf8');
    const specifiers = new Set(
      [...indexSrc.matchAll(/import\(\s*['\"](\.\/scene\/[^'\"]*)['\"]\s*\)/g)].map((m) => m[1]),
    );
    check(
      'and they all name ONE module, so the chunk stays one measurable file',
      specifiers.size === 1 && specifiers.has('./scene/renderScene'),
      [...specifiers].join(', '),
    );
    // the idle warm (`preloadRoomView` → `warmScene`) rides the same chunk, never a fourth one
    check(
      'warmScene is filled from the SAME ./scene/renderScene chunk',
      /warmScene:\s*\(\)\s*=>\s*import\(\s*['"]\.\/scene\/renderScene['"]\s*\)/.test(indexSrc),
      'warmScene missing or on another specifier',
    );
  }

  // ---- THE 3D PHYSICS IMPORT BOUNDARY — the other half of the same rule ------------------
  //
  // `three` is kept out of the main chunk by the checks above. THIS is the same statement about
  // `sim3d/`, and it is here because it shipped broken: `step.ts` imported `step3d` directly and
  // `scene/renderField.ts` imported two helpers out of `hive3d.ts`/`bodies.ts`, so the whole 3D
  // implementation — bodies, the CAD collider set, derive, the gameplay passes, the predictors,
  // ~225 KB of source — was statically reachable from the entry and landed in the MAIN chunk,
  // which every player of every game downloads to play a 2D match. `npm run bundleaudit` is what
  // MEASURES that (it reads a real build); this is what NAMES the file, in `npm test`, before a
  // build is run at all.
  //
  // THE RULE: only the LIGHT seam may be imported from outside `sim3d/`.
  //   engine.ts  — the loader (`initPhysics3d`/`physics3dReady`/`rapier3d`/`physics3dImpl`)
  //   tilt.ts    — `hiveTiltAngle`/`hiveTrayRefTheta`, pure JSON, for a 3D VIEW of a 2D match
  //   step3d.ts  — the one-line gate `step.ts` dispatches through
  // `scene/` gets ONE extra: `fieldColliders.ts`, the CAD geometry the GLB loader reads. That is
  // a real shared dependency of two LAZY chunks (the scene and the physics implementation), so it
  // costs the main chunk nothing — see `scripts/bundleaudit.mjs`, which routes it.
  {
    const SIM3D_DIR = join(BIOBUZZ_DIR, 'sim3d');
    const inDir = (p: string, dir: string): boolean => p.startsWith(dir + sep) || p.startsWith(dir + '/');
    const LIGHT = new Set(['engine', 'tilt', 'step3d']);
    const SCENE_EXTRA = new Set(['fieldColliders']);
    const srcFiles = walkTs(join(root, 'src'));
    const heavyImports: string[] = [];
    let lightImports = 0;
    for (const p of srcFiles) {
      if (inDir(p, SIM3D_DIR)) continue; // sim3d/ importing itself is the whole point of sim3d/
      const inScene = inDir(p, SCENE_DIR);
      codeLines(p).forEach((line, i) => {
        for (const m of line.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]*sim3d\/[A-Za-z0-9_.]+)['"]/g)) {
          const name = m[1].slice(m[1].lastIndexOf('sim3d/') + 'sim3d/'.length);
          if (LIGHT.has(name) || (inScene && SCENE_EXTRA.has(name))) {
            lightImports++;
            continue;
          }
          heavyImports.push(`${relPosix(p)}:${i + 1} (sim3d/${name})`);
        }
      });
    }
    check('the import-boundary scan sees sim3d imports at all (else the next check is vacuous)', lightImports > 0, String(lightImports));
    check(
      'nothing under src/ outside sim3d/ imports a HEAVY sim3d module (engine, tilt, step3d only)',
      heavyImports.length === 0,
      heavyImports.join(', '),
    );

    // and the seam is only light because its OWN imports are: a `from './bodies'` added to any of
    // the three would put the implementation straight back where it was, and pass the check above.
    const seamLeaks: string[] = [];
    for (const name of LIGHT) {
      codeLines(join(SIM3D_DIR, `${name}.ts`)).forEach((line, i) => {
        for (const m of line.matchAll(/from\s*['"]\.\/([A-Za-z0-9_.]+)['"]/g)) {
          if (!LIGHT.has(m[1])) seamLeaks.push(`sim3d/${name}.ts:${i + 1} -> ./${m[1]}`);
        }
      });
    }
    check('the LIGHT seam itself statically imports no other sim3d module', seamLeaks.length === 0, seamLeaks.join(', '));

    // the barrel: reached ONLY by the loader, and only through `import()`.
    const implRefs: string[] = [];
    let allDynamicInLoader = true;
    for (const p of srcFiles) {
      codeLines(p).forEach((line, i) => {
        if (!/(?:from|import)\s*\(?\s*['"](?:[^'"]*sim3d\/impl|\.\/impl)['"]/.test(line)) return;
        const loc = `${relPosix(p)}:${i + 1}`;
        implRefs.push(loc);
        if (!/import\s*\(/.test(line) || !loc.startsWith('src/games/biobuzz/sim3d/engine.ts:')) allDynamicInLoader = false;
      });
    }
    check(
      "sim3d/impl.ts is reached ONLY by engine.ts, and only through import()",
      implRefs.length > 0 && allDynamicInLoader,
      implRefs.join(', '),
    );

    // …and every heavy module is IN the barrel, so a new one cannot be orphaned outside the
    // lazy chunk (or, worse, pulled in by whoever happens to import it first).
    const starred = new Set(
      [...readFileSync(join(SIM3D_DIR, 'impl.ts'), 'utf8').matchAll(/export \* from '\.\/([A-Za-z0-9_.]+)'/g)].map((m) => m[1]),
    );
    const missing = readdirSync(SIM3D_DIR)
      .filter((f) => f.endsWith('.ts'))
      .map((f) => f.slice(0, -3))
      .filter((n) => !LIGHT.has(n) && n !== 'impl' && n !== 'fieldColliders.gen' && !starred.has(n));
    check('sim3d/impl.ts re-exports every heavy sim3d module (a new one has to join the barrel)', missing.length === 0, missing.join(', '));
  }

  // ---- BOTH RENDERERS DRAW THE CAD'S OWN TAPE AND THE CAD'S OWN TILE SEAMS ----------------
  //
  // A SOURCE check, because the failure it guards is a renderer drawing something that is not on
  // the field, and no headless run of the sim can see a canvas. Two specific regressions, both of
  // which shipped:
  //
  //  - TAPE AS AN OUTLINE OF THE ZONE. `strokeRect(BB_LZ[a], ...)` / `strokeRectTex(...)` paints
  //    all FOUR edges of a zone rectangle, including the one that is a perimeter WALL and carries
  //    no tape on the real field, and it turns the GARDEN's solid 2-in band into a 1-in outline
  //    of a 2-in rectangle. `BB_TAPE` is the CAD's own 16 measured strips; both renderers draw it.
  //  - THE 24-IN TILE GRID. `C.TILE` is 24, which is DECODE's and Chain Reaction's nominal tile.
  //    A real FTC soft tile is 23.528 on centre (`BB_TILE_PITCH`), so a grid stepped by 24 drifts
  //    almost half an inch per tile away from the tape, the flowers and the GLB. Both renderers
  //    draw `BB_TILE_SEAMS`, the seven measured seam lines.
  {
    const renderers = ['src/games/biobuzz/drawField.ts', 'src/games/biobuzz/scene/renderField.ts'];
    for (const rel of renderers) {
      const src = readFileSync(join(root, rel), 'utf8');
      check(`${rel} draws the CAD tape strips (BB_TAPE), not an outline of a zone rectangle`, src.includes('BB_TAPE.loadingZone') && src.includes('BB_TAPE.garden'), rel);
      check(`${rel} draws the CAD tile seams (BB_TILE_SEAMS)`, src.includes('BB_TILE_SEAMS'), rel);
      const code = codeLines(join(root, rel)).map((l, i) => ({ l, i })).filter((r) => /\bC\.TILE\b/.test(r.l));
      check(
        `${rel} does NOT step a grid by the shared C.TILE (24in is not this field's tile)`,
        code.length === 0,
        code.map((r) => `${rel}:${r.i + 1}`).join(', '),
      );
      // ...and it does not reach for DECODE's tape width either. `C.TAPE_W` and `BB_TAPE_W` are
      // both 1 in by coincidence -- one is DECODE's field, one is the BIOBUZZ CAD's -- and a
      // BIOBUZZ width with two homes is a width that can drift in one of them (owner, 2026-09-19:
      // "tape mark widths are inconsistent").
      const tapeW = codeLines(join(root, rel)).map((l, i) => ({ l, i })).filter((r) => /\bC\.TAPE_W\b/.test(r.l));
      check(
        `${rel} does NOT read the shared C.TAPE_W (this field's width is BB_TAPE_W, from the CAD)`,
        tapeW.length === 0,
        tapeW.map((r) => `${rel}:${r.i + 1}`).join(', '),
      );
    }

    // THE TWO RENDERERS DRAW THE SAME LIST OF MARKS. Derived from the source rather than stated,
    // so a group added to one and not the other fails here instead of in a screenshot.
    const groupsOf = (rel: string): string =>
      [...new Set([...codeLines(join(root, rel)).join('\n').matchAll(/BB_TAPE\.([A-Za-z]+)/g)].map((m) => m[1]))]
        .sort()
        .join(',');
    const twoD = groupsOf('src/games/biobuzz/drawField.ts');
    const threeD = groupsOf('src/games/biobuzz/scene/renderField.ts');
    check('the 2D and 3D renderers draw the SAME tape groups', twoD === threeD, `2D=${twoD} 3D=${threeD}`);
    check(
      'and that list is the field guide\'s: the LOADING ZONES, the GARDENS, and the corner supplement',
      twoD === 'garden,gardenSupplement,loadingZone',
      twoD,
    );
  }

  // ---- ONE TAPE WIDTH, AND IT IS THE CAD'S --------------------------------------------------
  //
  // Event Field Guide V1.0 §8.1 (p13): the field may be taped with EITHER 1 in or 2 in ProGaff,
  // "the outside perimeter of each zone should be consistent with the specifications, but the tape
  // width may vary". §8.3's figure draws the LOADING ZONE both ways; §8.4's draws the GARDEN as
  // [2] 1-in pieces OR [1] 2-in piece. The CAD ships the 1-in build -- `tape.widthsIn` is a
  // ONE-element list -- so that is the build the sim draws, and `BB_TAPE_W` is the one name for it.
  //
  // This is the data half of the owner's "tape mark widths are inconsistent": every rectangle a
  // renderer fills has to BE that width, not merely come from the same file.
  {
    for (const group of ['loadingZone', 'garden', 'allianceArea'] as const) {
      for (const a of ['red', 'blue'] as const) {
        const strips = BB_TAPE[group][a];
        const wrong = strips.filter((s) => Math.abs(Math.min(s.x1 - s.x0, s.y1 - s.y0) - BB_TAPE_W) > 1e-6);
        check(
          `${group}/${a}: every strip is exactly BB_TAPE_W across`,
          strips.length > 0 && wrong.length === 0,
          `${strips.length} strips, ${wrong.length} off ${BB_TAPE_W}in`,
        );
      }
    }
    // the GARDEN's "approximately 2 in." (§8.4) is TWO of them laid side by side with no mat
    // between -- the band is solid, which is the difference between a band and an outline.
    for (const a of ['red', 'blue'] as const) {
      const band = BB_TAPE.garden[a];
      const lo = Math.min(...band.map((s) => s.y0));
      const hi = Math.max(...band.map((s) => s.y1));
      const edges = [...band.map((s) => s.y0), ...band.map((s) => s.y1)].sort((p, q) => p - q);
      check(`garden/${a}: the band is exactly 2 x BB_TAPE_W deep`, Math.abs(hi - lo - 2 * BB_TAPE_W) < 1e-6, `${(hi - lo).toFixed(3)}in`);
      check(`garden/${a}: ...and the two tapes TOUCH, so the band is solid`, band.length === 2 && Math.abs(edges[1] - edges[2]) < 1e-6, edges.join(','));
    }
  }

  // ---- NO CENTRE CROSS: THE FIELD HAS NO MARKING AT THE ORIGIN ------------------------------
  //
  // Owner, 2026-09-19: "centre cross tape mark does not exist, I think. Check manual." It does
  // not. Event Field Guide V1.0 §8 "Tape Placement" installs exactly three things -- §8.3 LOADING
  // ZONES, §8.4 GARDENS, §8.5 ALLIANCE AREAS -- and manual Fig 9-2 (p65) shows no marking at the
  // centre. It could not have one: guide §9.1 has you REMOVE the four centre tiles for the
  // frame's under-tile strips, so the origin is bare tile under the HIVE structure.
  //
  // Both renderers drew a white cross 8 in across at tape width there, for the gallery's benefit.
  // The 2D half is checked by RUNNING it (the calls are the behaviour, the same way the shot path
  // is checked below): every tape-coloured rectangle has to be one of the CAD's strips, and the
  // only WHITE line inside the perimeter has to be the perimeter itself.
  {
    interface Rect { x: number; y: number; w: number; h: number; fill: string }
    interface Seg { x0: number; y0: number; x1: number; y1: number; stroke: string }
    const rects: Rect[] = [];
    const segs: Seg[] = [];
    let fillStyle = '';
    let strokeStyle = '';
    let tx = 0;
    let ty = 0;
    let scale = 1;
    let rotated = false;
    const stack: [number, number, number, boolean][] = [];
    let cur: [number, number] | null = null;
    const pending: Seg[] = [];
    const ctx = {
      save() { stack.push([tx, ty, scale, rotated]); },
      restore() { const p = stack.pop(); if (p) { [tx, ty, scale, rotated] = p; } },
      translate(x: number, y: number) { tx += scale * x; ty += scale * y; },
      scale(sx: number) { scale *= sx; },
      rotate() { rotated = true; },
      transform() { rotated = true; },
      setTransform() { rotated = true; },
      getTransform() { return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; },
      fillRect(x: number, y: number, w: number, h: number) {
        if (!rotated) rects.push({ x: tx + scale * x, y: ty + scale * y, w: scale * w, h: scale * h, fill: fillStyle });
      },
      strokeRect() {},
      beginPath() { cur = null; pending.length = 0; },
      moveTo(x: number, y: number) { cur = [tx + scale * x, ty + scale * y]; },
      lineTo(x: number, y: number) {
        const p: [number, number] = [tx + scale * x, ty + scale * y];
        if (cur && !rotated) pending.push({ x0: cur[0], y0: cur[1], x1: p[0], y1: p[1], stroke: strokeStyle });
        cur = p;
      },
      stroke() { for (const s of pending) segs.push({ ...s, stroke: strokeStyle }); pending.length = 0; },
      closePath() { cur = null; },
      fill() { pending.length = 0; },
      clip() {}, rect() {}, arc() {}, arcTo() {}, ellipse() {}, setLineDash() {}, drawImage() {},
      fillText() {}, strokeText() {}, measureText() { return { width: 0 }; },
      set fillStyle(v: string) { fillStyle = v; },
      get fillStyle() { return fillStyle; },
      set strokeStyle(v: string) { strokeStyle = v; },
      get strokeStyle() { return strokeStyle; },
      set lineWidth(_v: number) {}, set lineCap(_v: string) {}, set lineJoin(_v: string) {},
      set font(_v: string) {}, set textAlign(_v: string) {}, set textBaseline(_v: string) {},
      set globalAlpha(_v: number) {},
    } as unknown as CanvasRenderingContext2D;

    drawBiobuzzField(ctx, mkWorld('solo', 7), { x: 0, y: 1 });

    // the two gaffer colours this renderer uses -- read off the source rather than re-typed, so a
    // palette edit cannot make this check blind instead of red.
    const drawSrcTape = readFileSync(join(root, 'src/games/biobuzz/drawField.ts'), 'utf8');
    const gaffer = [...drawSrcTape.matchAll(/TAPE_GAFFER[^=]*=\s*\{[^}]*\}/g)]
      .flatMap((m) => [...m[0].matchAll(/'(#[0-9a-fA-F]{6})'/g)].map((c) => c[1].toLowerCase()));
    const blueTape = /const ALLIANCE_BLUE = '(#[0-9a-fA-F]{6})'/.exec(drawSrcTape)?.[1].toLowerCase();
    if (blueTape) gaffer.push(blueTape);
    check('the 2D renderer names two gaffer colours', new Set(gaffer).size === 2, gaffer.join(','));

    const expected = (['loadingZone', 'garden', 'gardenSupplement'] as const).flatMap((g) =>
      (['red', 'blue'] as const).flatMap((a) => BB_TAPE[g][a].map((s) => `${s.x0.toFixed(3)},${s.y0.toFixed(3)},${(s.x1 - s.x0).toFixed(3)},${(s.y1 - s.y0).toFixed(3)}`)),
    );
    const painted = rects
      .filter((r) => gaffer.includes(String(r.fill).toLowerCase()))
      .map((r) => `${r.x.toFixed(3)},${r.y.toFixed(3)},${r.w.toFixed(3)},${r.h.toFixed(3)}`);
    check(
      'the 2D field paints exactly the CAD strips it claims, and nothing else in a tape colour',
      painted.length === expected.length && [...painted].sort().join('|') === [...expected].sort().join('|'),
      `${painted.length} painted vs ${expected.length} expected`,
    );

    // ══ EVERY TAPE ON SCREEN IS ONE WIDTH, IN PIXELS ═════════════════════════════════════════
    // Owner, 2026-09-19, the FIFTH report of "tape widths look inconsistent" — and the data was
    // never wrong (the check above; every strip is 1.000 in). The map draws at 2–6 device px per
    // inch, so a 1-in strip is ~3.1 px and where its edges fall inside a pixel decided whether it
    // came out as three solid columns or two solid and two half-lit. `snapTapeGroup` gives every
    // strip of a zone the same whole-pixel width on a real canvas. Swept over scales, sub-pixel
    // offsets, both y senses and both axis-aligned rotations: one width, the LOADING ZONE's U
    // closed with no pixel painted twice and none missed, the GARDEN band exactly two widths.
    {
      let cases = 0;
      let badWidth = 0;
      let badJoin = 0;
      let badBand = 0;
      for (let sc = 1.3; sc < 9; sc += 0.137) {
        for (let off = 0; off < 1; off += 0.23) {
          for (const flip of [1, -1]) {
            for (const quarter of [false, true]) {
              const m = quarter
                ? { a: 0, b: sc, c: -sc * flip, d: 0, e: 400.3 + off, f: 300.7 + off * 2 }
                : { a: sc, b: 0, c: 0, d: -sc * flip, e: 400.3 + off, f: 300.7 + off * 2 };
              const w = Math.max(1, Math.round(sc * BB_TAPE_W));
              for (const a of ['red', 'blue'] as const) {
                cases++;
                const lz = snapTapeGroup(m, BB_TAPE.loadingZone[a]);
                if (!lz || lz.some(([, , ww, hh]) => Math.min(ww, hh) !== w)) badWidth++;
                if (lz) {
                  const x0 = Math.min(...lz.map((r) => r[0]));
                  const y0 = Math.min(...lz.map((r) => r[1]));
                  const W = Math.max(...lz.map((r) => r[0] + r[2])) - x0;
                  const H = Math.max(...lz.map((r) => r[1] + r[3])) - y0;
                  const grid = new Uint8Array(W * H);
                  for (const [x, y, ww, hh] of lz) {
                    for (let j = y; j < y + hh; j++) for (let i = x; i < x + ww; i++) grid[(j - y0) * W + (i - x0)]++;
                  }
                  // a closed U of thickness w on three sides of a W×H box covers exactly this many
                  // pixels once each: the two full-depth strips plus the span between them
                  const depth = lz.map((r) => Math.max(r[2], r[3])).sort((p, q) => p - q);
                  const want = 2 * w * depth[0] + w * (depth[2] - 0) ;
                  let painted = 0;
                  let twice = 0;
                  for (const v of grid) {
                    if (v) painted++;
                    if (v > 1) twice++;
                  }
                  const area = lz.reduce((acc, r) => acc + r[2] * r[3], 0);
                  const spans = Math.max(W, H) === depth[2] + 2 * w; // the inner strip reaches both depth strips exactly
                  if (twice !== 0 || painted !== area || !spans || !(want > 0)) badJoin++;
                }
                const garden = [...BB_TAPE.garden[a], ...BB_TAPE.gardenSupplement[a]];
                const band = {
                  x0: Math.min(...garden.map((r) => r.x0)),
                  y0: Math.min(...garden.map((r) => r.y0)),
                  x1: Math.max(...garden.map((r) => r.x1)),
                  y1: Math.max(...garden.map((r) => r.y1)),
                };
                const gd = snapTapeGroup(m, [band]);
                if (!gd || Math.min(gd[0][2], gd[0][3]) !== 2 * w) badBand++;
              }
            }
          }
        }
      }
      check('tape: every LOADING ZONE strip is the same whole-pixel width at every scale and offset', badWidth === 0, `${badWidth} of ${cases}`);
      check('tape: the LOADING ZONE’s U closes exactly — no pixel twice, none missed, the inner strip meets both', badJoin === 0, `${badJoin} of ${cases}`);
      check('tape: the GARDEN band is exactly two tape widths (Fig 9-3: two 1-in tapes side by side)', badBand === 0, `${badBand} of ${cases}`);
      check(
        'tape: a rotated view is left to the rasteriser (there is no pixel grid to snap to)',
        snapTapeGroup({ a: 0.7, b: 0.7, c: -0.7, d: 0.7, e: 0, f: 0 }, BB_TAPE.loadingZone.red) === null,
      );
      const garden = [...BB_TAPE.garden.red, ...BB_TAPE.gardenSupplement.red];
      const bandArea =
        (Math.max(...garden.map((r) => r.x1)) - Math.min(...garden.map((r) => r.x0))) *
        (Math.max(...garden.map((r) => r.y1)) - Math.min(...garden.map((r) => r.y0)));
      const sum = garden.reduce((acc, r) => acc + (r.x1 - r.x0) * (r.y1 - r.y0), 0);
      check('tape: the GARDEN’s two strips and its corner patch TILE their band (so it may be drawn as one)', Math.abs(bandArea - sum) < 1e-6, `${bandArea.toFixed(4)} vs ${sum.toFixed(4)}`);
      const drawSrc2 = readFileSync(join(root, 'src/games/biobuzz/drawField.ts'), 'utf8');
      check(
        'tape: the 2D map paints each zone through the snapped group, never strip by strip',
        drawSrc2.includes('fillTapeGroup(ctx, BB_TAPE.loadingZone[a], TAPE_GAFFER[a]);') &&
          drawSrc2.includes('fillTapeGroup(ctx, garden, TAPE_GAFFER[a], [bandOf(garden)]);') &&
          !/for \(const strip of BB_TAPE\.\w+\[a\]\) fillStrip\(/.test(drawSrc2),
      );
    }
    // every painted mark is BB_TAPE_W across -- the same statement as the data check above, but
    // made against what actually reached the canvas.
    const tapeRects = rects.filter((r) => gaffer.includes(String(r.fill).toLowerCase()));
    const offWidth = tapeRects.filter((r) => Math.abs(Math.min(Math.abs(r.w), Math.abs(r.h)) - BB_TAPE_W) > 1e-6);
    check(
      'every painted STRIP is exactly one tape wide',
      tapeRects.length > 0 && offWidth.length === 2,
      `${tapeRects.length} marks, ${offWidth.length} not one tape across`,
    );
    // the two exceptions are the garden corner PATCHES, and they are the band's own 2 x depth by a
    // length shorter than a tape -- a bridge to the wall, not a marking with a width of its own.
    check(
      '...and the two that are not are the garden corner patches: 2 x deep, under a tape long',
      offWidth.length === 2 &&
        offWidth.every(
          (r) => Math.abs(Math.max(Math.abs(r.w), Math.abs(r.h)) - 2 * BB_TAPE_W) < 1e-6 && Math.min(Math.abs(r.w), Math.abs(r.h)) < BB_TAPE_W,
        ),
      offWidth.map((r) => `${r.w.toFixed(3)}x${r.h.toFixed(3)}`).join(' '),
    );

    // THE CENTRE CROSS ITSELF: no white line anywhere inside the perimeter. The cross was two
    // 8-in white segments through the origin; the perimeter, the only other white line on this
    // canvas, sits ON the wall.
    const inside = segs.filter(
      (s) =>
        String(s.stroke).toLowerCase() === SHARED_COLORS.white.toLowerCase() &&
        Math.max(Math.abs(s.x0), Math.abs(s.x1)) < BB_HALF_X - 1e-6 &&
        Math.max(Math.abs(s.y0), Math.abs(s.y1)) < BB_HALF_Y - 1e-6,
    );
    check(
      'the 2D field draws NO white line inside the perimeter (there is no centre mark on this field)',
      inside.length === 0,
      inside.map((s) => `(${s.x0.toFixed(1)},${s.y0.toFixed(1)})->(${s.x1.toFixed(1)},${s.y1.toFixed(1)})`).join(' '),
    );
    check('...and the probe was not vacuous -- the renderer did stroke and fill', segs.length > 0 && rects.length > 0, `${segs.length} segs, ${rects.length} rects`);

    // the 3D half is a source check, because the floor texture needs a DOM canvas.
    const floorSrc = readFileSync(join(root, 'src/games/biobuzz/scene/renderField.ts'), 'utf8');
    const at = floorSrc.indexOf('function buildFloorTexture(');
    const body = at < 0 ? '' : floorSrc.slice(at, floorSrc.indexOf('function buildFloor(', at));
    const originAnchored = /toTex\(0,\s*0\)/.test(body.replace(/\/\/.*$/gm, ''));
    check(
      'the 3D floor texture paints the seam grid and the tape, and nothing at the origin',
      body.length > 0 && !originAnchored,
      body.length === 0 ? 'buildFloorTexture not found' : originAnchored ? 'toTex(0, 0) is back' : `${body.length} chars scanned`,
    );

    // ═══ THE MAT READS AS THIRTY-SIX SOFT TILES (owner, 2026-09-21: "For higher graphics
    //     settings, have proper texture and the proper pattern of the field tile (where two
    //     tiles meet)"; 2026-09-28: "Borders between field tiles are not accurate to real life.
    //     Also, there should be nothing in graphics that mesh and create weird visual
    //     effects") ═══════════════════════════════════════════════════════════════════════════
    //
    // `scene/renderTiles.ts` carries the measurement: the part is `am-2499`, 36 of them in three
    // variants, and the interlock is a DOVETAIL — traced off the B-rep top face of one tile and
    // off all 36 placed tiles, and matching AndyMark's product photo. The numbers pinned below
    // are the STEP's own (edge endpoints of `am-2499-Center`'s top face, and each variant's
    // top-face area), so a drawing that drifts from the part fails here, not in a screenshot.

    // (1) THE JOINTS. `BB_TILE_SEAMS` used to be the tiles' bbox MINIMA — for an interior tile
    //     the tips of its tabs, half an interlock off the joint — which is also where the
    //     "unevenly spaced 23.176 … 23.986" came from. The joints are evenly spaced.
    check('the tile grid is 6 cells per axis over the CAD seam lines', BB_TILE_SEAMS.length === 7, `${BB_TILE_SEAMS.length} lines`);
    {
      const joints = BB_TILE_SEAMS.slice(1, 6);
      const gaps = joints.slice(1).map((j, i) => j - joints[i]);
      check('the five tile joints are EVENLY spaced at the CAD\'s 23.502 in (bbox 24.3125 less one 0.810 interlock)',
        gaps.every((g) => Math.abs(g - 23.502) < 1e-3), gaps.map((g) => g.toFixed(3)).join(' '));
      check('...and centred: the middle joint is the field centreline', Math.abs(joints[2]) < 1e-9, `${joints[2]}`);
      const total = BB_TILE_SEAMS[6] - BB_TILE_SEAMS[0];
      check('...and the six cells still close on the CAD tile footprint, 141.17 in', Math.abs(total - 141.1696) < 0.01, `${total.toFixed(4)}`);
      const J = tileJunctions();
      check('the interlock is laid out between the joints plus one VIRTUAL junction 0.079 in inside each wall',
        J.length === 7 && Math.abs(BB_TILE_SEAMS[0] - J[0] + 0.079) < 1e-3 && Math.abs(J[6] - BB_TILE_SEAMS[6] + 0.079) < 1e-3,
        J.map((v) => v.toFixed(3)).join(' '));
    }

    // (2) THE SEAM IS THE STEP'S DOVETAIL. `am-2499-Center`'s bottom edge in its own frame (x along
    //     from the bbox corner, z in from the tab tips), read off the B-rep: flat ends, fillet-to-
    //     flank tangent points, the middle cut, the far junction. In a run's frame that is
    //     s = x − 0.405 and w = z − 0.405 (w the offset across the joint, times the run's lean).
    {
      const CAD_EDGE: readonly [number, number][] = [
        [0.81, 0.81], [1.527, 0.81], [1.632, 0.619], [1.36, 0.192], [1.465, 0], [2.712, 0], [2.817, 0.192],
        [2.544, 0.619], [2.649, 0.81], [3.896, 0.81], [10.941, 0], [11.751, 0], [12.561, 0.81], [13.372, 0.81],
        [13.204, 0.192], [13.31, 0], [22.785, 0], [23.502, 0], [23.907, 0.405],
      ];
      const J = tileJunctions();
      const pts = tileSeamPolyline(0, J[2], J[3], 'x', 32);
      const L = J[3] - J[2];
      const dist = (x: number, y: number): number => {
        let d = Infinity;
        for (let i = 1; i < pts.length; i++) {
          const [ax, ay] = pts[i - 1];
          const [bx, by] = pts[i];
          const dx = bx - ax;
          const dy = by - ay;
          const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
          d = Math.min(d, Math.hypot(x - ax - t * dx, y - ay - t * dy));
        }
        return d;
      };
      const sigma = tileSeamLean('x');
      const off = CAD_EDGE.map(([x, z]) => dist(sigma * (z - 0.405), J[2] + x - 0.405));
      check('a seam run passes through every measured vertex of the STEP\'s tile edge (within 0.003 in)',
        off.every((d) => d < 0.003), `worst ${Math.max(...off).toFixed(4)} in over ${off.length}`);
      check('...and it starts and ends on the junctions it runs between',
        Math.abs(pts[0][1] - J[2]) < 1e-9 && Math.abs(pts[pts.length - 1][1] - J[3]) < 1e-9 && pts[0][0] === 0 && pts[pts.length - 1][0] === 0);
      check('...and never strays past the tab tips', pts.every(([x]) => Math.abs(x) <= BB_TILE_TOOTH.amplitude + 1e-9));
      // THE DOVETAIL: a tab head is wider than its neck, so the path runs BACK along the joint at
      // every flank. A square castellation — what this was before — never does.
      let back = 0;
      for (let i = 1; i < pts.length; i++) if (pts[i][1] < pts[i - 1][1] - 1e-9) back++;
      const { lean, e } = tileFlankGeometry();
      check('...and it runs BACK along the joint at the flanks (a dovetail, not a square castellation)', back >= 18 && e > 0, `${back} backward segments, e=${e.toFixed(4)}`);
      check('...and the flank leans 32.6° off square, from the four measured numbers alone',
        Math.abs((lean * 180) / Math.PI - 32.6) < 0.2, `${((lean * 180) / Math.PI).toFixed(2)}°`);
      // TEN TAB HEADS A SIDE: the flats at each level, counted.
      const A = BB_TILE_TOOTH.amplitude;
      const flats = { hi: 0, lo: 0 };
      for (let i = 1; i < pts.length; i++) {
        if (Math.abs(pts[i][0] - pts[i - 1][0]) < 1e-9 && Math.abs(Math.abs(pts[i][0]) - A) < 1e-9 && pts[i][1] > pts[i - 1][1]) {
          if (pts[i][0] > 0) flats.hi++;
          else flats.lo++;
        }
      }
      check('ten flats each side of the joint on every tile edge', flats.hi === BB_TILE_TOOTH.perEdge && flats.lo === BB_TILE_TOOTH.perEdge, `${flats.hi}/${flats.lo}`);
      // POINT-SYMMETRIC about the middle of the edge — how one moulding mates with its own copy
      const mapped = pts.map(([x, y]) => `${(-x).toFixed(6)},${(J[2] + J[3] - y).toFixed(6)}`).sort().join(' ');
      const own = pts.map(([x, y]) => `${x.toFixed(6)},${y.toFixed(6)}`).sort().join(' ');
      check('...and point-symmetric about the edge\'s midpoint', mapped === own);
      check('...with the 45° flip exactly there', dist(0, J[2] + L / 2) < 1e-9 && dist(-A * sigma, J[2] + L / 2 - A) < 1e-9 && dist(A * sigma, J[2] + L / 2 + A) < 1e-9);
      // EVERY JUNCTION IS AN X: the joint along x and the joint along y each cross it on a 45° cut,
      // leaning opposite ways
      const v = tileSeamPolyline(J[3], J[2], J[3], 'x')[1];
      const h = tileSeamPolyline(J[2], J[3], J[4], 'y')[1];
      check('every junction is an X of two 45° cuts, one per joint',
        Math.abs(v[0] - J[3] - A) < 1e-9 && Math.abs(v[1] - J[2] - A) < 1e-9 && Math.abs(h[0] - J[3] - A) < 1e-9 && Math.abs(h[1] - J[2] + A) < 1e-9,
        `${v} / ${h}`);
    }

    // (3) THE 36 TILES. Each is its own polygon (`tileOutline`), clipped to the tiled span — and
    //     that clip IS the CAD's straight cut, which leaves the sockets along the wall as notches.
    //     Pinned: each variant's top-face area off the STEP (350,705 / 353,529 / 356,353 mm²).
    {
      type P = [number, number];
      const lo = BB_TILE_SEAMS[0];
      const hi = BB_TILE_SEAMS[6];
      const clipTo = (poly: P[], inside: (p: P) => boolean, cut: (a: P, b: P) => P): P[] => {
        const out: P[] = [];
        for (let i = 0; i < poly.length; i++) {
          const a = poly[i];
          const b = poly[(i + 1) % poly.length];
          if (inside(b)) {
            if (!inside(a)) out.push(cut(a, b));
            out.push(b);
          } else if (inside(a)) out.push(cut(a, b));
        }
        return out;
      };
      const atX = (a: P, b: P, x: number): P => [x, a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])];
      const atY = (a: P, b: P, y: number): P => [a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]), y];
      const clip = (p: P[]): P[] => {
        let q = clipTo(p, (v) => v[0] >= lo, (a, b) => atX(a, b, lo));
        q = clipTo(q, (v) => v[0] <= hi, (a, b) => atX(a, b, hi));
        q = clipTo(q, (v) => v[1] >= lo, (a, b) => atY(a, b, lo));
        return clipTo(q, (v) => v[1] <= hi, (a, b) => atY(a, b, hi));
      };
      const area = (p: P[]): number => p.reduce((s, a, i) => s + a[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * a[1], 0) / 2;
      const MM2 = 25.4 * 25.4;
      const CAD_AREA = { center: 356353 / MM2, side: 353529 / MM2, corner: 350705 / MM2 };
      let worst = 0;
      let total = 0;
      for (let iy = 0; iy < 6; iy++) {
        for (let ix = 0; ix < 6; ix++) {
          const outer = (ix === 0 || ix === 5 ? 1 : 0) + (iy === 0 || iy === 5 ? 1 : 0);
          const want = [CAD_AREA.center, CAD_AREA.side, CAD_AREA.corner][outer];
          const a = area(clip(tileOutline(ix, iy, 32)));
          total += a;
          worst = Math.max(worst, Math.abs(a - want));
        }
      }
      check('every one of the 36 tile polygons has its CAD part\'s area (Center, Side, Corner), within 0.02 in²',
        worst < 0.02, `worst ${worst.toFixed(4)} in²`);
      const cad = 16 * CAD_AREA.center + 16 * CAD_AREA.side + 4 * CAD_AREA.corner;
      check('...and together they are the CAD\'s 36 (so no two overlap), short of the span by the wall notches',
        Math.abs(total - cad) < 0.2 && (hi - lo) ** 2 - total > 140, `${total.toFixed(2)} of ${cad.toFixed(2)} in², ${((hi - lo) ** 2 - total).toFixed(1)} in² of notch`);
      check('...and the tiles run the same way round: a tile\'s outline is its neighbour\'s shifted by a joint pitch',
        JSON.stringify(tileOutline(2, 2).map(([x, y]) => [+(x + 23.502).toFixed(6), +y.toFixed(6)])) ===
          JSON.stringify(tileOutline(3, 2).map(([x, y]) => [+x.toFixed(6), +y.toFixed(6)])));
    }

    // (4) THE PERIMETER, AND THE FLAT TIER. `tileSeamPaths` is the stroke list the Low column
    //     paints and the interior runs this lane measures.
    {
      const tiled = tileSeamPaths('tiles');
      const flat = tileSeamPaths('flat');
      check('the five interior joints per axis are dovetailed, one run per cell',
        tiled.filter((p) => p.interior).length === 2 * 5 * 6, `${tiled.filter((p) => p.interior).length}`);
      check('...and the outer runs are carried on to the wall along their junction cut',
        tiled.filter((p) => p.interior).every((p) => p.points.every(([x, y]) => Math.max(Math.abs(x), Math.abs(y)) <= BB_TILE_SEAMS[6] + 1e-9)) &&
          tiled.some((p) => p.interior && p.points.some(([x, y]) => Math.abs(Math.max(Math.abs(x), Math.abs(y)) - BB_TILE_SEAMS[6]) < 1e-9)));
      // THE LOW COLUMN PAYS NOTHING. `flat` is the straight 14-line grid, and it is the whole of
      // what a Low device draws.
      check('the flat tier is the fourteen straight grid lines',
        flat.length === 14 && flat.every((p) => p.points.length === 2 && !p.interior), `${flat.length}`);
    }

    // (5) THE TIER LADDER — `meshDetail` alone, the one value `createBiobuzzScene` hands
    //     `buildBiobuzzField` (the field is built before the scene object exists, so there is no
    //     `tier` to read there), and already resolved against the fixed tier an EXPORT runs at.
    check('Low gets the flat mat and everything else gets the tiles', bbTileDetail('low') === 'flat' && bbTileDetail('high') === 'tiles');
    check('...and Low keeps the 1024-texel canvas, with 2048 only where the teeth need it',
      TILE_TEX_SIZE.flat === 1024 && TILE_TEX_SIZE.tiles === 2048);

    // (6) NO DOUBLE-MULTIPLY, AND NO GRAIN. `MeshStandardMaterial` multiplies `color` by `map`, so
    //     a tone passed as both comes out squared and near black. And the floor carries NO relief
    //     map: the old grain was a 256² noise normal+roughness pair repeated 24 times across the
    //     field — four identical copies per tile — and it read as a mottle that tiled.
    {
      const fat = floorSrc.indexOf('function buildFloor(');
      const fbody = fat < 0 ? '' : floorSrc.slice(fat, floorSrc.indexOf('function wallMaterial(', fat));
      const fcode = fbody.replace(/\/\/.*$/gm, '');
      check('the floor material takes a map and NO colour',
        /new THREE\.MeshStandardMaterial\(\{ map: buildFloorTexture\(withTape, detail\) \}\)/.test(fbody) && !/color:/.test(fcode),
        `${fbody.length} chars`);
      check('...and no normal or roughness map (a repeating relief map is a pattern that tiles)',
        !/normalMap|roughnessMap/.test(fcode));
      const tileSrc = readFileSync(join(root, 'src/games/biobuzz/scene/renderTiles.ts'), 'utf8');
      check('...and renderTiles.ts builds no texture at all (it imports no three)', !/from 'three'/.test(tileSrc));
    }

    // (7) THE 3D MAT IS A REAL TILE GREY, and how far it may go is MEASURED rather than
    //     chosen. A field tile is grey EVA foam (AndyMark am-2499, spec "Gray"), not the
    //     near-black the 2D board paints; the 2D `COLORS.mat`/`COLORS.tile` were deliberately
    //     NOT touched. The joint is DARKER than any tile, so it can only widen a ratio.
    {
      const lin = (v: number): number => (v / 255 <= 0.03928 ? v / 255 / 12.92 : Math.pow((v / 255 + 0.055) / 1.055, 2.4));
      const chan = (h: string): number[] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
      const lum = (h: string): number => { const c = chan(h); return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]); };
      const ratio = (a: string, b: string): number => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
      const neutral = (h: string): boolean => { const c = chan(h); return c[0] === c[1] && c[1] === c[2]; };
      check('the 3D mat is NEUTRAL grey — the CAD\'s own tile hue, not DECODE\'s blue mat', neutral(TILE_MAT), TILE_MAT);
      check('...and LIGHTER than the 2D token, which is the point of it', lum(TILE_MAT) > lum(SHARED_COLORS.mat), `${TILE_MAT} vs ${SHARED_COLORS.mat}`);
      /**
       * ⚠️ **ON-FIELD TEXT IS THE CEILING** (owner, 2026-09-21: lighten the mat, strengthen the
       * label stroke). `LABEL_STROKE` is OPAQUE (`render/renderer.ts`), so a glyph reads against
       * its own halo; what binds instead is canvas TEXT drawn over the field,
       * `--ds-on-field-dim`. MEASURED, #585858 put it at 3.77 and was backed out for it.
       */
      const ON_FIELD_DIM = '#b9beb8';
      check(
        '⚠️ the mat stays dark enough for canvas ON-FIELD TEXT to clear AA (this is the real ceiling)',
        ratio(ON_FIELD_DIM, TILE_MAT) >= 4.5,
        `mat ${ratio(ON_FIELD_DIM, TILE_MAT).toFixed(2)}`,
      );
      check(
        '⚠️ the driver label clears AA against its OWN STROKE — the pair that does not move with the field',
        ratio('#f87171', '#14161a') >= 4.5 && ratio('#60a5fa', '#14161a') >= 4.5,
        `red ${ratio('#f87171', '#14161a').toFixed(2)} blue ${ratio('#60a5fa', '#14161a').toFixed(2)}`,
      );
      check(
        '⚠️ ...and that stroke is OPAQUE, which is the whole reason the pair holds',
        /const LABEL_STROKE = 'rgb\(/.test(readFileSync(join(root, 'src/render/renderer.ts'), 'utf8')),
        'an alpha stroke lets the ground through the halo, and the ceiling comes back',
      );
      // THE PER-TILE TONE NEVER GOES UP. `TILE_MAT` is the measured ceiling (see above).
      const tones = [] as string[];
      for (let iy = 0; iy < 6; iy++) for (let ix = 0; ix < 6; ix++) tones.push(tileTone(ix, iy));
      /* HOW MANY DISTINCT TONES 8-BIT sRGB HAS IN THE JITTER'S RANGE IS A FUNCTION OF THE BASE,
         so it is DERIVED rather than written down. */
      const base = chan(TILE_MAT)[0];
      const want = new Set(Array.from({ length: 64 }, (_, k) => Math.round(base * (1 - (k / 63) * 0.08)))).size;
      const got = new Set(tones).size;
      check('the 36 tiles take very nearly every tone 8-bit sRGB has in the jitter range',
        got >= want - 1 && got <= want, `${got} distinct, ${want} available at base ${base}`);
      const neighbours = tones.filter((t, i) => i % 6 > 0 && t !== tones[i - 1]).length;
      check('...and the tones are scattered, not laid in blocks', neighbours >= 15, `${neighbours} of 30 adjacent pairs differ`);
      check('...and not one of them is lighter than the mat itself', tones.every((t) => lum(t) <= lum(TILE_MAT) + 1e-12));
      const darkest = Math.min(...tones.map(lum));
      check('the joint, its shade and the wall notches are NEUTRAL and darker than the darkest tile — no light lip',
        [TILE_JOINT, TILE_JOINT_SHADE, TILE_VOID].every((c) => neutral(c) && lum(c) < darkest),
        [TILE_JOINT, TILE_JOINT_SHADE, TILE_VOID].join(' '));
      // DETERMINISM: the same field on every machine and in every exported frame.
      const again = [] as string[];
      for (let iy = 0; iy < 6; iy++) for (let ix = 0; ix < 6; ix++) again.push(tileTone(ix, iy));
      check('the mat is deterministic — two builds paint the same 36 tones', again.join() === tones.join());
      const p1 = JSON.stringify(tileSeamPaths('tiles'));
      check('...and the same seams', p1 === JSON.stringify(tileSeamPaths('tiles')));
    }
    tileSeamContrastChecks(check);
  }

  // ---- the seam itself: GameModule.scene is a function ------------------------------------
  const mod = moduleFor('biobuzz');
  check('biobuzz fills the GameModule.scene slot, and it is a function', typeof mod.scene === 'function');
  check('decode does NOT fill it (no 3D renderer)', moduleFor('decode').scene === undefined);
  check('chain does NOT fill it (no 3D renderer)', moduleFor('chain').scene === undefined);

  // ══ DAY 2 ═══════════════════════════════════════════════════════════════════════════════

  // ---- THE SHOT PATH (Lane C, owner playtest feedback 2026-09-18 items 5 + 6) -------------
  //
  // ⚠️ THIS BLOCK REPLACES THE DAY 2 "RETICLE'S BALLISTICS" CHECKS, and the seven that went are
  // not a coverage loss — they pinned a LANDING RING that no longer exists, and the integrator
  // they were guarding against drift is gone too. `scene/renderLanding.ts` carried a COPY of
  // `play.ts`'s `bbFlightEnters` loop (a boolean cannot be asked for a position), and its own
  // header said the copy would drift; `bbFlightEnters` now records its arc into a caller-owned
  // buffer, so there is ONE loop and `src/games/biobuzz/shotPath.ts` is the only predictor. What
  // is worth checking therefore changed shape: not "where does the ring go" but "is the verdict
  // right, and does the drawn path end where the element does".
  //
  // THE CONTRACT: a path is produced ONLY for a shot that goes in. Out of range, aimed away,
  // barrel short of the arc, cell mid-swing ⇒ `false`, and BOTH renderers then draw nothing.
  {
    const cell = hiveCellTarget('blue', 'north');

    /** a blue turret parked at `(x, y)` with its turret and pitch already ON the solution — i.e.
     * a robot that is lined up and ready, which is the only state a path is ever drawn in.
     *
     * ⚠️ A CELL OPENS ALONG ±y, so a shot has to ARRIVE along y (`hiveAccepts` refuses anything
     * not travelling inboard). Parking the fixture out along +x from the north cell instead was
     * the first version of these checks and every shot correctly reported NOT MADE. */
    const aimed = (x: number, y: number): World => {
      const w = mkWorld('practice', 11);
      const r = w.robots[0];
      r.pos.x = x;
      r.pos.y = y;
      r.heading = 0.4;
      w.biobuzz!.hives.blue.up = 'north';
      w.biobuzz!.hives.blue.tipping = 0;
      const sol = bbTurretSolution(r, bbAimTarget(w, r), 0)!;
      r.turretHeading = sol.yaw;
      r.bbTurretPitch = sol.pitch;
      r.hopper.push('yellow');
      return w;
    };

    // 40 in OUT along +y from the north cell, so the arc comes back down the way the cell opens
    const w = aimed(cell.pos.x, cell.pos.y + 40);
    const made = solveShotPath(w, w.robots[0]);
    check(
      'shot path: a lined-up turret in range reports MADE, with a drawable path',
      made && SHOT.made && SHOT.points >= 2 && SHOT.points <= SHOT_ARC_MAX,
      `made=${made} points=${SHOT.points} of ${SHOT_ARC_MAX}`,
    );
    // the LAST point is where the element is accepted — inside the cell's opening footprint, at
    // opening height. This is what ties the drawn line to `hiveAccepts` rather than to a radius
    // the renderer invented.
    const k = (SHOT.points - 1) * 3;
    const endDx = Math.abs(shotArc[k] - cell.pos.x);
    const endDy = Math.abs(shotArc[k + 1] - cell.pos.y);
    const endZ = shotArc[k + 2];
    check(
      'shot path: it ENDS inside the CELL’s opening footprint, at opening height',
      endDx <= BB_CELL_OPEN.w / 2 && endDy <= BB_CELL_OPEN.d / 2 && endZ >= BB_HIVE_OPEN_Z[0],
      `end (${shotArc[k].toFixed(2)}, ${shotArc[k + 1].toFixed(2)}, ${endZ.toFixed(2)}) vs cell (${cell.pos.x.toFixed(2)}, ${cell.pos.y.toFixed(2)}, ${BB_HIVE_OPEN_Z[0]})`,
    );
    check(
      'shot path: the FIRST point is one tick out of the muzzle, not at the target',
      Math.hypot(shotArc[0] - w.robots[0].pos.x, shotArc[1] - w.robots[0].pos.y) < 12,
      `${shotArc[0].toFixed(2)}, ${shotArc[1].toFixed(2)}`,
    );

    // A TURRET STILL SLEWING IS NOT A SHOT. Swing the barrel 40° off its solution and the path has
    // to vanish — this is item 5, and it is the half that is easy to get wrong, because the arc
    // still integrates perfectly well, it just does not arrive.
    const w2 = aimed(cell.pos.x, cell.pos.y + 40);
    w2.robots[0].turretHeading += 0.7;
    check(
      'shot path: a turret 40° off its solution reports NOT MADE (nothing is drawn)',
      !solveShotPath(w2, w2.robots[0]) && !SHOT.made && SHOT.points === 0,
      `points=${SHOT.points}`,
    );

    // ⚠️ THE HOOD A ROBOT SPAWNS WITH, AND THE BUILDER PREVIEW SHOWS, (`BB_TURRET_PITCH_REST`) IS ONE THE
    // AIM SOLVE ACTUALLY PRODUCES. It was the level pose — the tallest the hood has, and one no
    // HIVE shot reaches — so the builder preview drew a hood the sim never raises that far
    // (owner, 2026-09-24). Swept over the field on a DOUBLE turret, both exits.
    {
      const twin = { scoreMode: 'twinturret', bbMech: { launcher: { kind: 'twinturret', mount: 'left', mount2: 'right', hoodDeg: 75 }, lift: null } } as unknown as Partial<RobotSpec>;
      let lo = Infinity;
      let hi = -Infinity;
      for (let x = -60; x <= 60; x += 12) {
        for (let y = -60; y <= 60; y += 12) {
          for (const h of [0, 2.4]) {
            const wt = mkWorld('practice', 11, twin);
            const rt = wt.robots[0];
            rt.pos.x = x;
            rt.pos.y = y;
            rt.heading = h;
            for (const which of [0, 1] as const) {
              const s = bbTurretSolution(rt, bbAimTarget(wt, rt), which);
              if (!s) continue;
              lo = Math.min(lo, s.pitch);
              hi = Math.max(hi, s.pitch);
            }
          }
        }
      }
      check(
        'turret: the spawn/preview hood pose is inside the elevation band the HIVE aim solve produces',
        BB_TURRET_PITCH_REST >= lo && BB_TURRET_PITCH_REST <= hi && lo > BB_TURRET_PITCH_MIN,
        `show ${(BB_TURRET_PITCH_REST / BB_DEG).toFixed(1)}° vs solved ${(lo / BB_DEG).toFixed(1)}°…${(hi / BB_DEG).toFixed(1)}°`,
      );
    }

    // ⚠️ THE PATH'S VERDICT IS THE FIRE GATE'S, POSE FOR POSE (owner ruling, 2026-09-19: the path
    // is drawn "in the case that we can make the shot assuming that the hive is completely up on
    // the side that we are aiming for"). Stage 5b's gate asks `bbTurretShotEnters` of
    // `bbPretendHive(hive, bbCellSideOf(target))`; so does the path, and this re-asks it by hand
    // over a spread of poses — the far corner included, which used to read NOT MADE only because
    // the REAL hive had the nearer cell down.
    {
      let disagree = 0;
      let mades = 0;
      const poses: [number, number][] = [[-60, -60], [-60, 60], [60, -60], [60, 60], [0, -50], [0, 50], [-40, 0], [40, 0], [cell.pos.x, cell.pos.y + 40], [cell.pos.x, 5]];
      for (const [px, py] of poses) {
        const wp = aimed(px, py);
        const rp = wp.robots[0];
        const tp = bbAimTarget(wp, rp);
        const solp = bbTurretSolution(rp, tp, 0);
        const gate =
          !!solp && solp.reachable && bbTurretShotEnters(bbPretendHive(wp.biobuzz!.hives[rp.alliance], bbCellSideOf(tp)), rp, 0, solp.speed, 1 / 60);
        const path = solveShotPath(wp, rp);
        if (path) mades++;
        if (path !== gate) disagree++;
      }
      check('shot path: over a spread of poses the path is drawn EXACTLY when the fire gate would release', disagree === 0 && mades > 0 && mades < poses.length, `${disagree} disagreements, ${mades}/${poses.length} made`);
    }

    // AND THE CLOSED SIDE: parked between the two cells, the nearer one is the one facing away.
    const w3b = aimed(cell.pos.x, 5);
    check(
      'shot path: from between the cells (the nearer one faces away) reports NOT MADE',
      !solveShotPath(w3b, w3b.robots[0]) && !SHOT.made,
    );

    // THE AIMED CELL IS ASSUMED FULLY UP (owner ruling, 2026-09-19). Flip it DOWN and the path is
    // still drawn: what the path promises is the SHOT, not the tray's timing, and a driver lining
    // up on the cell that is about to come up is exactly who needs it. This check used to assert
    // the opposite ("the REAL hive is read").
    const w4 = aimed(cell.pos.x, cell.pos.y + 40);
    w4.biobuzz!.hives.blue.up = 'south';
    check(
      'shot path: the same shot at a cell that is DOWN is still MADE (the aimed cell is assumed up)',
      solveShotPath(w4, w4.robots[0]) && SHOT.made && SHOT.points >= 2,
      `points=${SHOT.points}`,
    );

    // ⚠️ **A SHOT THAT CANNOT BE TAKEN IS AS UN-MADE AS ONE THAT FALLS SHORT** (owner,
    // 2026-09-19: "the dotted lines still appear when the shot is not able to be made").
    // `bbCanFire` is the non-ballistic half of the gate and these are its three clauses.
    {
      const wEmpty = aimed(cell.pos.x, cell.pos.y + 40);
      wEmpty.robots[0].hopper.length = 0;
      check(
        'shot path: an EMPTY hopper reports NOT MADE (there is no shot to promise)',
        !solveShotPath(wEmpty, wEmpty.robots[0]) && !SHOT.made && SHOT.points === 0,
        `points=${SHOT.points}`,
      );
      const wPre = aimed(cell.pos.x, cell.pos.y + 40);
      wPre.match = { ...wPre.match, phase: 'pre' };
      check(
        'shot path: outside a LIVE phase reports NOT MADE (nothing fires in `pre`)',
        !solveShotPath(wPre, wPre.robots[0]) && !SHOT.made,
        `phase=${wPre.match.phase}`,
      );
      const wPassive = aimed(cell.pos.x, cell.pos.y + 40);
      wPassive.robots[0].passive = true;
      check('shot path: a PASSIVE practice dummy reports NOT MADE', !solveShotPath(wPassive, wPassive.robots[0]) && !SHOT.made);
      // A SWINGING HIVE DOES NOT DARKEN THE PATH EITHER — same ruling. For one afternoon this
      // refused outright (`hive.tipping > 0`), because a mid-swing cell was the whole residual of
      // "a path was drawn and the shot did not score" (28 of 28 in 3D). The owner's rule is that
      // the path answers for the shot with the aimed side assumed up; whether the tray is there
      // when the element arrives is the driver's call, off the HUD's cell state.
      const wTip = aimed(cell.pos.x, cell.pos.y + 40);
      wTip.biobuzz!.hives.blue.tipping = 1.5;
      check(
        'shot path: a cell MID-SWING is still MADE (the aimed cell is assumed up and settled)',
        solveShotPath(wTip, wTip.robots[0]) && SHOT.made && SHOT.points >= 2,
        `tipping=${wTip.biobuzz!.hives.blue.tipping}`,
      );
    }

    // ---- THE OTHER MECHANISM: A DUMPER ---------------------------------------------------
    //
    // `solveShotPath` has two arms and everything above exercises one of them. A dumper does not
    // slew: it throws its WHOLE hopper on converging arcs and it turns the CHASSIS to aim, so its
    // "still lining up" case is a heading outside `BB_AIM_TOL` rather than a barrel off its
    // solution, and its verdict is EVERY throw landing rather than one. Same three questions as
    // the turret — made, where the drawn arc ends, where it starts — plus that gate.
    {
      /** a blue DUMPER at `(x, y)` with the chassis already ON `bbAimHeading` and three elements
       * loaded: a dumper that is lined up and ready, the only state a path is drawn in. The arc
       * drawn for a dump is the MIDDLE throw of the spread. */
      const dumper = (x: number, y: number): World => {
        const w = mkWorld('practice', 11, {
          scoreMode: 'dumper',
          shooterMount: 'back',
          bbMech: { launcher: { kind: 'dumper', mount: 'back', hoodDeg: BB_HOOD_DEFAULT_DEG }, lift: null },
        });
        const r = w.robots[0];
        r.pos.x = x;
        r.pos.y = y;
        w.biobuzz!.hives.blue.up = 'north';
        w.biobuzz!.hives.blue.tipping = 0;
        r.hopper.push('yellow', 'yellow', 'yellow');
        // a dumper's aim IS its heading — `bbTurretSolution` returns nothing for one
        r.heading = bbAimHeading(r, bbAimTarget(w, r))!;
        return w;
      };

      // 30 in out along +y, inside a dumper's much shorter reach (the turret fixture's 40 is past
      // it — a lob is not a flywheel)
      const wd = dumper(cell.pos.x, cell.pos.y + 30);
      const dMade = solveShotPath(wd, wd.robots[0]);
      check(
        'shot path: a lined-up DUMPER in range reports MADE, with a drawable path',
        dMade && SHOT.made && SHOT.points >= 2 && SHOT.points <= SHOT_ARC_MAX,
        `made=${dMade} points=${SHOT.points} of ${SHOT_ARC_MAX}`,
      );
      const dk = (SHOT.points - 1) * 3;
      check(
        'shot path (dumper): it ENDS inside the CELL’s opening footprint, at opening height',
        Math.abs(shotArc[dk] - cell.pos.x) <= BB_CELL_OPEN.w / 2 &&
          Math.abs(shotArc[dk + 1] - cell.pos.y) <= BB_CELL_OPEN.d / 2 &&
          shotArc[dk + 2] >= BB_HIVE_OPEN_Z[0],
        `end (${shotArc[dk].toFixed(2)}, ${shotArc[dk + 1].toFixed(2)}, ${shotArc[dk + 2].toFixed(2)}) vs cell (${cell.pos.x.toFixed(2)}, ${cell.pos.y.toFixed(2)}, ${BB_HIVE_OPEN_Z[0]})`,
      );
      check(
        'shot path (dumper): the FIRST point is one tick off the LIP, not at the target',
        Math.hypot(shotArc[0] - wd.robots[0].pos.x, shotArc[1] - wd.robots[0].pos.y) < 12,
        `${shotArc[0].toFixed(2)}, ${shotArc[1].toFixed(2)}`,
      );

      // THE HEADING GATE — the dumper's own "still lining up". Stage 5b will not fire a dumper
      // whose chassis is outside `BB_AIM_TOL` of its aim heading, so a path promised for one
      // would be a promise about a shot that does not happen. 0.7 rad is well outside 0.14.
      const wd2 = dumper(cell.pos.x, cell.pos.y + 30);
      wd2.robots[0].heading += 0.7;
      check(
        'shot path: a DUMPER turned off its aim heading reports NOT MADE (nothing is drawn)',
        !solveShotPath(wd2, wd2.robots[0]) && !SHOT.made && SHOT.points === 0 && 0.7 > BB_AIM_TOL,
        `points=${SHOT.points}, tol=${BB_AIM_TOL}`,
      );

      // the same ruling as the turret — the aimed cell is assumed up — and the one negative that
      // is about RANGE: the far corner is a dump that cannot arrive at all.
      const wd3 = dumper(cell.pos.x, cell.pos.y + 30);
      wd3.biobuzz!.hives.blue.up = 'south';
      check(
        'shot path (dumper): the same dump at a cell that is DOWN is still MADE (assumed up)',
        solveShotPath(wd3, wd3.robots[0]) && SHOT.made,
      );
      const wd4 = dumper(-60, -60);
      check('shot path (dumper): from the far corner, out of a lob’s reach, reports NOT MADE', !solveShotPath(wd4, wd4.robots[0]) && !SHOT.made);
    }

    // and the buffer is never grown by a solve — the 3D line wraps it ONCE
    check(
      'shot path: the arc buffer is exactly SHOT_ARC_MAX points and is never reallocated',
      shotArc.length === SHOT_ARC_MAX * 3,
      `${shotArc.length} floats`,
    );

    // ---- WHAT EACH RENDERER ACTUALLY DRAWS (items 5 + 6) ---------------------------------
    //
    // The verdict is checked above; this is the other half of the owner's two rules — NOTHING for
    // a shot that is not made, and a DOTTED line with no end marker for one that is. The 2D half
    // is exercised through a stub context (the calls ARE the behaviour); the 3D half is a source
    // check, because a `three` import is not allowed in this lane.
    interface Op { op: string; arg?: unknown }
    const stubCtx = (ops: Op[]): CanvasRenderingContext2D => {
      const rec = (op: string) => (arg?: unknown) => { ops.push({ op, arg }); };
      return {
        save: rec('save'),
        restore: rec('restore'),
        beginPath: rec('beginPath'),
        moveTo: rec('moveTo'),
        lineTo: rec('lineTo'),
        setLineDash: rec('setLineDash'),
        stroke: rec('stroke'),
        fill: rec('fill'),
        arc: rec('arc'),
      } as unknown as CanvasRenderingContext2D;
    };
    const up = { x: 0, y: 1 };

    const madeOps: Op[] = [];
    const wm = aimed(cell.pos.x, cell.pos.y + 40);
    drawBiobuzzShotPath(stubCtx(madeOps), wm, up, 0);
    const dash = madeOps.find((o) => o.op === 'setLineDash');
    check(
      'shot path (2D): a MADE shot strokes a DOTTED polyline',
      madeOps.filter((o) => o.op === 'lineTo').length >= 1 &&
        madeOps.some((o) => o.op === 'stroke') &&
        Array.isArray(dash?.arg) &&
        (dash!.arg as number[]).length === 2 &&
        (dash!.arg as number[])[0] > 0,
      `lineTo=${madeOps.filter((o) => o.op === 'lineTo').length} dash=${JSON.stringify(dash?.arg)}`,
    );
    check(
      'shot path (2D): ...and NO end marker — the renderer draws no arc and fills nothing',
      !madeOps.some((o) => o.op === 'arc' || o.op === 'fill'),
      madeOps.map((o) => o.op).join(','),
    );

    const missOps: Op[] = [];
    const wn = aimed(cell.pos.x, cell.pos.y + 40);
    wn.robots[0].turretHeading += 0.7;
    drawBiobuzzShotPath(stubCtx(missOps), wn, up, 0);
    check(
      'shot path (2D): a shot that is NOT made draws nothing at all',
      missOps.length === 0,
      missOps.map((o) => o.op).join(','),
    );

    const spectatorOps: Op[] = [];
    drawBiobuzzShotPath(stubCtx(spectatorOps), wm, up, undefined);
    check('shot path (2D): a spectator (no local robot) draws nothing', spectatorOps.length === 0);

    // comments stripped: both greps below are for words this file's own header NAMES in order to
    // explain why they are absent
    const reticleSrc = codeLines(join(SCENE_DIR, 'renderReticle.ts')).join('\n');
    check(
      'shot path (3D): the path is a LineDashedMaterial — dotted, the same pattern the 2D map uses',
      reticleSrc.includes('LineDashedMaterial') && reticleSrc.includes('SHOT_DASH') && reticleSrc.includes('SHOT_GAP'),
    );
    check(
      'shot path (3D): the landing RING is gone, mesh and geometry both (not merely hidden)',
      !/RingGeometry|CircleGeometry/.test(reticleSrc) && !/\bring\b/i.test(reticleSrc),
    );
    check(
      'shot path (3D): the line wraps shotPath.ts’s own buffer — no per-frame allocation',
      reticleSrc.includes('new THREE.BufferAttribute(shotArc, 3)') && reticleSrc.includes('setDrawRange'),
    );
    check(
      'shot path (3D): ...and it never calls computeLineDistances(), which reallocates every frame',
      !reticleSrc.includes('computeLineDistances'),
    );
  }

  // ---- THE 3D TURRET'S YAW AND ELEVATION ARE SEPARATE NODES ------------------------------
  //
  // ⚠️ THIS SHIPPED, AND IT IS WHAT "THE SHOOTER IS NOT AIMING" LOOKED LIKE (owner playtest
  // feedback 2026-09-18, item 4). The sync set BOTH `rotation.z` (yaw) and `rotation.y`
  // (elevation) on ONE node. A `THREE.Euler`'s default order is `XYZ`, which composes as
  // `Rx·Ry·Rz`, so the elevation was applied about the UN-YAWED y axis: at a turret yaw of 160°
  // off the chassis and the 80° elevation `bbSolveShot` actually asks for at hive range, the
  // barrel came out pointing 67.7° BELOW horizontal and 44.5° off in azimuth — through the deck,
  // while the sim's own turret was dead on target. Measured, both orders, in `three` itself.
  //
  // The fix is structural rather than an Euler-order flag: yaw on `bb-turret-head`, elevation on
  // `bb-turret-pitch` UNDER it, which composes in the only order a real turret can.
  {
    const robotsSrc = readFileSync(join(SCENE_DIR, 'renderRobots.ts'), 'utf8');
    check(
      'renderRobots.ts aims the 3D turret through SEPARATE yaw and elevation nodes',
      robotsSrc.includes('turretHeads') && robotsSrc.includes('turretPitches'),
      'a single node composes yaw and pitch in the wrong order — see this block’s comment',
    );
  }

  // ---- the four cameras, the preference, and the projection hook --------------------------
  {
    const moduleSrc = readFileSync(join(root, 'src', 'games', 'module.ts'), 'utf8');
    check(
      "SceneCamera carries all five cameras ('driver' | 'overhead' | 'chase' | 'orbit' | 'free')",
      /export type SceneCamera[^;]*'driver'[^;]*'overhead'[^;]*'chase'[^;]*'orbit'[^;]*'free'/s.test(moduleSrc),
    );
    check(
      'GameScene declares the optional project() hook (the 3D overlay’s only way to place a label)',
      /project\?\(x: number, y: number, z: number, out:/.test(moduleSrc),
    );

    const sceneSrc = readFileSync(join(SCENE_DIR, 'renderScene.ts'), 'utf8');
    check('renderScene.ts IMPLEMENTS project()', /\n {2}project\(x: number, y: number, z: number, out:/.test(sceneSrc));
    check(
      'renderScene.ts resolves the DEVICE camera preference over the frame’s camera',
      sceneSrc.includes('resolvedCamera') && sceneSrc.includes('getCameraPref'),
    );
    check(
      'renderScene.ts re-reads the backdrop on a theme change (not once at creation)',
      sceneSrc.includes("attributeFilter: ['data-theme']") && sceneSrc.includes('readBackdropColor()'),
    );

    // the 2D overlay pass must ASK the scene where a point is — the whole point of the hook
    const rendererSrc = readFileSync(join(root, 'src', 'render', 'renderer.ts'), 'utf8');
    check('Renderer takes a scene (setScene) and projects the overlay through it', typeof Renderer.prototype.setScene === 'function' && rendererSrc.includes('scene.project'));
    // the name label sits just over the robot's OWN top, not a flat 30 in over its base (owner,
    // 2026-09-25: "WAY too high" — a 14-in build had its name a whole robot-height above it)
    check(
      '3D name labels anchor on the robot’s current height (bbHeightNow), not a fixed height',
      /bbHeightNow\(world, r\.spec\) \+ LABEL_CLEARANCE/.test(rendererSrc) && !/LABEL_Z = 30/.test(rendererSrc),
    );

    check(
      'the camera preference defaults to auto (no localStorage in Node ⇒ never throws)',
      getCameraPref() === 'auto',
    );
    // THE VIEW DEFAULTS TO 3D (owner, 2026-09-23), for devices that had stored '2d' too: the key
    // moved to `.v2`, so a stored `decodesim.view` no longer counts. A stored `.v2` pick still wins.
    {
      const g = globalThis as { localStorage?: unknown };
      const had = Object.prototype.hasOwnProperty.call(g, 'localStorage');
      const prev = g.localStorage;
      const mem = new Map<string, string>();
      g.localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
      try {
        check('the view preference defaults to 3D with nothing stored', getViewPref() === '3d');
        mem.set('decodesim.view', '2d');
        check('a 2D pick under the old view key is ignored (everyone starts on 3D once)', VIEW_KEY !== 'decodesim.view' && getViewPref() === '3d');
        mem.set(VIEW_KEY, '2d');
        check('a 2D pick under the current view key is kept', getViewPref() === '2d');
      } finally {
        if (had) g.localStorage = prev;
        else delete g.localStorage;
      }
      check('the view preference is 3D when storage is unavailable', getViewPref() === '3d');
    }
    check(
      'every non-auto camera preference is a real SceneCamera',
      CAMERA_PREFS[0] === 'auto' &&
        CAMERA_PREFS.slice(1).every((p) => moduleSrc.includes(`'${p}'`)) &&
        CAMERA_PREFS.length === 6,
      CAMERA_PREFS.join('|'),
    );
    /**
     * A NON-INTERACTIVE SCENE IS FULLY HOST-CONTROLLED (owner report: picking Chase in the
     * replay download menu exported Driver instead). `resolveSceneCamera` is what
     * `resolvedCamera` above delegates to — an INTERACTIVE scene (the live match, a Graphics
     * preview) still defers to the device's own camera preference except when it is `'auto'`,
     * but an export or a still (`interactive: false` — `ReplayView`'s `startCapture`,
     * `Gallery.tsx`'s stills) ignores the stored preference entirely and renders exactly the
     * camera its host asked for, whatever a player last cycled to while driving.
     */
    check(
      'resolveSceneCamera: an interactive scene defers to the device pref, except auto',
      resolveSceneCamera(true, 'chase', 'driver') === 'driver' &&
        resolveSceneCamera(true, 'chase', 'auto') === 'chase' &&
        resolveSceneCamera(true, 'orbit', 'orbit') === 'orbit',
    );
    check(
      'resolveSceneCamera: a non-interactive scene (an export, a still) ignores the device pref',
      resolveSceneCamera(false, 'chase', 'driver') === 'chase' &&
        resolveSceneCamera(false, 'orbit', 'chase') === 'orbit' &&
        resolveSceneCamera(false, 'driver', 'orbit') === 'driver' &&
        // even 'auto' does not fall through to anything but the host's own pick here
        resolveSceneCamera(false, 'overhead', 'auto') === 'overhead',
    );
  }

  // ---- the HUD scrim's class is spelled the same in BOTH files ---------------------------
  //
  // A SOURCE check because the class name is the entire contract between `GameView.tsx` and
  // `styles.css`, and renaming it in one file leaves the other silently doing nothing — the HUD
  // would simply go back to its 2D styling over a lit 3D field, which looks like a design choice
  // rather than a break.
  {
    const css = readFileSync(join(root, 'src', 'ui', 'styles.css'), 'utf8');
    const view = readFileSync(join(root, 'src', 'ui', 'GameView.tsx'), 'utf8');
    check('styles.css scrims the HUD bands in the 3D view (.game-root.view-3d [data-hud-band])', css.includes('.game-root.view-3d [data-hud-band]'));
    check('GameView puts `view-3d` on .game-root when a scene canvas is live', view.includes("'game-root view-3d'"));
  }

  graphicsChecks(check, allFiles);
  hudBandChecks(check);
  environmentAndReadoutChecks(check);
  cosmeticsChecks(check);
  drawnHeightChecks(check);
  endPlateChecks(check);
  robotOverlapChecks(check);
  robotDetailChecks(check);
  robotMechanismDetailChecks(check);
  robotBayChecks(check);
  robotReviewFixChecks(check);
  robotKitChecks(check);
  sandboxHeadChecks(check);
  frontBackChecks(check);
  hoodPlateChecks(check);
  freeCamChecks(check);
  driverEyeChecks(check);
  turretDrawChecks(check);
  importedRobotChecks(check);
  fixedShooterChecks(check);
  retiredVenueChecks(check);
  modelVenueChecks(check);
  venueSightChecks(check);
  hidpiBudgetChecks(check);
  displayResolveChecks(check);
}

/**
 * THE FIXED SHOOTER IN 3D (`buildFixedShooter`): the turret's own head on a riser, square to its
 * edge, at the build's hood angle — so its drawn lip (`bb-turret-exit`, the node the hood
 * builder marks it with) must BE the sim's release (`bbFixedLocal`), on every edge and at both ends
 * of the hood's travel. One muzzle, two drawings: the turret's rule, for the head that does not turn.
 */
function fixedShooterChecks(check: Check): void {
  let worst = 0;
  let where = '';
  let nodes = 0;
  for (const mount of ['front', 'back', 'left', 'right'] as const) {
    for (const hoodDeg of [BB_FIXED_HOOD_MIN_DEG, 77, BB_FIXED_HOOD_MAX_DEG]) {
      const spec = coerceSpec(
        { ...BB_DEFAULT_SPEC, scoreMode: 'dumper', shooterMount: mount, bbMech: { launcher: { kind: 'fixed', mount, hoodDeg }, lift: null, intake: { kind: 'sweeper' } } },
        BB_DEFAULT_SPEC,
        'biobuzz',
      );
      const g = buildRobotGroup(spec, 1, 'blue', 'high');
      g.updateMatrixWorld(true);
      const shooter = g.getObjectByName('bb-fixed-shooter');
      const exit = shooter?.getObjectByName('bb-turret-exit');
      if (shooter) nodes++;
      if (!exit) {
        worst = Infinity;
        where = `${mount}@${hoodDeg}: no lip node`;
        continue;
      }
      const p = new THREE.Vector3();
      exit.getWorldPosition(p);
      const sim = bbFixedLocal(spec);
      const err = Math.hypot(p.x - sim.x, p.y - sim.y, p.z - sim.z);
      if (err > worst) {
        worst = err;
        where = `${mount}@${hoodDeg}: drawn (${p.x.toFixed(4)}, ${p.y.toFixed(4)}, ${p.z.toFixed(4)}) vs sim (${sim.x.toFixed(4)}, ${sim.y.toFixed(4)}, ${sim.z.toFixed(4)})`;
      }
      disposeRobotGroup(g);
    }
  }
  check('fixed shooter 3D: every edge and hood angle builds one fixed head', nodes === 12, `${nodes}/12`);
  check('fixed shooter 3D: its drawn lip IS the sim’s release (`bbFixedLocal`), on every edge, at both ends of the hood’s travel', worst < 1e-6, `worst ${worst} ${where}`);

  // AN IMPORT's fixed launcher: the placed point is the LIP, so the head's axis stands the muzzle's
  // setback in front of it along the facing (`bbFixedAxisLocal`). The 2D sprite used to put the
  // axis ON the placed point, a setback away from where the 3D head and the sim release are.
  {
    const imp = coerceImported({
      v: 1, id: '00000000000000fb', heightIn: 14,
      hull: [{ x: -8, y: -7 }, { x: 8, y: -7 }, { x: 8, y: 7 }, { x: -8, y: 7 }],
      mech: { shooter: { x: 2, y: -3, z: 11 }, shooterYawDeg: 30 },
    })!;
    const spec = coerceSpec(
      { ...BB_DEFAULT_SPEC, scoreMode: 'dumper', shooterMount: 'front', bbMech: { launcher: { kind: 'fixed', mount: 'front', hoodDeg: 70 }, lift: null, intake: { kind: 'sweeper' } }, imported: imp },
      BB_DEFAULT_SPEC,
      'biobuzz',
    );
    const axis = bbFixedAxisLocal(spec);
    const rel = bbFixedLocal(spec);
    const face = bbFixedFacing(spec);
    const back = bbMuzzleLocal(bbFixedHood(spec), 0).back;
    check(
      'fixed shooter (import): release = axis − facing · setback, and the release is the placed lip',
      Math.abs(axis.x - Math.cos(face) * back - rel.x) < 1e-9 && Math.abs(axis.y - Math.sin(face) * back - rel.y) < 1e-9 &&
        rel.x === 2 && rel.y === -3 && Math.abs(back) > 0.1,
      JSON.stringify({ axis, rel, back }),
    );
    const g = buildRobotGroup(spec, 1, 'blue', 'high');
    g.updateMatrixWorld(true);
    const exit = g.getObjectByName('bb-fixed-shooter')?.getObjectByName('bb-turret-exit');
    const p = new THREE.Vector3();
    exit?.getWorldPosition(p);
    disposeRobotGroup(g);
    check('fixed shooter 3D (import): the drawn lip is the placed release', !!exit && Math.hypot(p.x - rel.x, p.y - rel.y, p.z - rel.z) < 1e-6, exit ? `${p.x.toFixed(4)}, ${p.y.toFixed(4)}, ${p.z.toFixed(4)}` : 'no lip node');
    const world = createBiobuzzWorld('free', 5, [{ id: 0, alliance: 'red', spec, assists: {} as never, startIndex: 0 }]);
    const r = world.robots[0];
    r.pos = { x: 0, y: 0 };
    r.heading = 0;
    const moves: number[][] = [];
    const sink: unknown = new Proxy(function () {}, { get: () => sink, apply: () => sink });
    const ctx = new Proxy({}, {
      get: (_t, k) => (k === 'translate' ? (x: number, y: number) => { moves.push([x, y]); } : sink),
      set: () => true,
    }) as unknown as CanvasRenderingContext2D;
    drawBiobuzzRobot(ctx, r, false, [], { x: 0, y: 1 }, world);
    check(
      'fixed shooter 2D (import): the head is drawn on `bbFixedAxisLocal`, so its lip is the placed release too',
      moves.some(([x, y]) => Math.abs(x - axis.x) < 1e-9 && Math.abs(y - axis.y) < 1e-9) && !moves.some(([x, y]) => x === 2 && y === -3),
      JSON.stringify({ axis, moves: moves.slice(-4) }),
    );
  }
}

/**
 * IMPORTED ROBOTS IN 3D (`docs/robot-import-plan.md` §1; `scene/renderImported.ts`). Built by the
 * ONE generator, keyed by the ONE key plus the device's mesh state, and freed without touching
 * what a parsed mesh template shares. The asset seam's own cache rules are in the shared smoke.
 */
function importedRobotChecks(check: Check): void {
  const hadDoc = 'document' in globalThis;
  const stubCtx = new Proxy({}, { get: () => () => ({ addColorStop(): void {}, width: 10 }) });
  if (!hadDoc) (globalThis as { document?: unknown }).document = { createElement: () => ({ width: 0, height: 0, getContext: () => stubCtx, style: {} }) };
  try {
    const desc = (id: string, extra: Record<string, unknown> = {}) =>
      coerceImported({ v: 1, id, hull: IMPORT_FIXTURE_HULL, heightIn: IMPORT_FIXTURE_HEIGHT, ...extra })!;
    const mk = (id: string, extra: Record<string, unknown> = {}, descExtra: Record<string, unknown> = {}): RobotSpec =>
      coerceSpec({ ...BB_DEFAULT_SPEC, ...extra, imported: desc(id, descExtra) }, BB_DEFAULT_SPEC, 'biobuzz');
    const turretTube = { bbMech: { launcher: { kind: 'turret', mount: 'center', hoodDeg: 45 }, lift: { kind: 'vslide', mount: 'back' }, intake: { kind: 'sweeper' } } };
    const meshesOf = (g: THREE.Object3D): THREE.Mesh[] => {
      const out: THREE.Mesh[] = [];
      g.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh);
      });
      return out;
    };
    const insideHull = (hull: { x: number; y: number }[], g: THREE.Object3D): number => {
      // the WORST depth (most negative = furthest outside) over every vertex, robot frame
      g.updateMatrixWorld(true);
      let worst = Infinity;
      const v = new THREE.Vector3();
      for (const m of meshesOf(g)) {
        const pos = m.geometry.getAttribute('position');
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
          worst = Math.min(worst, polyPointDepth(hull, { x: v.x, y: v.y }));
        }
      }
      return worst;
    };

    // ── THE PLACEHOLDER (no mesh on this device) ──────────────────────────────────────────
    const a = mk('a0a0a0a0a0a0a0a0', turretTube);
    const imp = a.imported!;
    check('imported 3D: the mesh half of the key is EMPTY for a standard robot', importedMeshKey(BB_DEFAULT_SPEC) === '');
    check(
      'imported 3D: importedMeshesSettled (the replay export’s wait) starts the loads itself and resolves only once the mesh is PARSED, or known absent; a settled one answers at once',
      IMPORT_SETTLE.afterMesh.endsWith(':mesh') && IMPORT_SETTLE.afterNone.endsWith(':hull') && IMPORT_SETTLE.immediate,
      JSON.stringify(IMPORT_SETTLE),
    );
    check('imported 3D: an import without a mesh keys as the placeholder', importedMeshKey(a).endsWith(':hull'), importedMeshKey(a));
    const g = buildRobotGroup(a, 1, 'red', 'high');
    g.updateMatrixWorld(true);
    const hullMesh = g.getObjectByName('robot:1:hull:0') as THREE.Mesh | undefined;
    const tower = g.getObjectByName('robot:1:tower:0') as THREE.Mesh | undefined;
    const hb = polyBounds(imp.hull);
    const box = hullMesh ? new THREE.Box3().setFromObject(hullMesh) : null;
    check('imported 3D placeholder: the hull prism spans the hull\'s box, solid from 0.5 in to the deck',
      !!box && Math.abs(box.min.x - hb.minX) < 1e-6 && Math.abs(box.max.x - hb.maxX) < 1e-6 && Math.abs(box.min.y - hb.minY) < 1e-6 &&
        Math.abs(box.max.y - hb.maxY) < 1e-6 && Math.abs(box.min.z - 0.5) < 1e-6 && Math.abs(box.max.z - BB_DECK_Z) < 1e-6,
      box ? `${box.min.toArray()} → ${box.max.toArray()}` : 'missing');
    const tb = tower ? new THREE.Box3().setFromObject(tower) : null;
    check('imported 3D placeholder: ABOVE the deck it is an open tower to heightIn, not a brick',
      !!tb && Math.abs(tb.max.z - imp.heightIn) < 1e-6 && Math.abs(tb.min.z - BB_DECK_Z) < 1e-6 && tower!.geometry.getAttribute('position').count < 2000,
      tb ? `${tb.min.z} → ${tb.max.z}` : 'missing');
    check('imported 3D placeholder: the prism and the tower never leave the hull',
      !!hullMesh && !!tower && insideHull(imp.hull, hullMesh) > -1e-6 && insideHull(imp.hull, tower) > -1e-6);
    const wheels = importedWheels(imp);
    const wheelNodes = [0, 1, 2, 3].map((i) => g.getObjectByName(`robot:wheel:${i}`));
    check('imported 3D placeholder: four wheels, at importedWheels (FL, FR, BL, BR)',
      wheelNodes.every((w, i) => !!w && Math.hypot(w.position.x - wheels[i].x, w.position.y - wheels[i].y) < 1e-9));
    const signs = ['left', 'right'].map((s) => g.getObjectByName(`robot:1:sign:${s}`));
    check('imported 3D placeholder: both ROBOT SIGNS stand on the hull\'s flanks, just outside it (R401)',
      signs.every((s) => !!s && polyPointDepth(imp.hull, { x: s.position.x, y: s.position.y }) < 0 && polyPointDepth(imp.hull, { x: s.position.x, y: s.position.y }) > -0.1) &&
        signs[0]!.position.y > 0 && signs[1]!.position.y < 0);
    check('imported 3D placeholder: the generator\'s own mechanisms are on it, with the standard sync handles',
      (g.userData.turretHeads as unknown[]).length === 1 && (g.userData.intakeRollers as unknown[]).length > 0 && !!g.userData.tube && !g.getObjectByName('robot:1:mesh'));
    check('imported 3D placeholder: the front bar and the deck arrow are there',
      !!g.getObjectByName('robot:1:frontbar') && !!g.getObjectByName('robot:1:arrow'));
    const untagged = meshesOf(g).filter((m) => !m.userData.bbFamily).map((m) => m.name || '(anon)');
    check('imported 3D placeholder: every part carries a family tag (the physical twins apply to it)', untagged.length === 0, untagged.join(', '));
    const glow = meshesOf(g).filter((m) => (Array.isArray(m.material) ? m.material : [m.material]).some((mt) => {
      const e = (mt as THREE.MeshStandardMaterial).emissive;
      return !!e && e.r + e.g + e.b > 0;
    }));
    check('imported 3D placeholder: no part glows', glow.length === 0, glow.map((m) => m.name).join(', '));
    // BANDS: each band is its own prism to the deck, and its own open tower above it
    const b = mk('b0b0b0b0b0b0b0b0', {}, {
      heightIn: 16,
      bands: [
        { z0: 0, z1: 5, hull: IMPORT_FIXTURE_HULL },
        { z0: 5, z1: 16, hull: [{ x: -7, y: -2 }, { x: -3, y: -2 }, { x: -3, y: 2 }, { x: -7, y: 2 }] },
      ],
    });
    const gb = buildRobotGroup(b, 1, 'red', 'high');
    const t1 = gb.getObjectByName('robot:1:tower:1') as THREE.Mesh | undefined;
    const t1b = t1 ? new THREE.Box3().setFromObject(t1) : null;
    check('imported 3D placeholder: a BAND above the deck is an open tower over that band\'s own hull, to its own top',
      !!t1b && t1b.min.x >= -7 - 1e-6 && t1b.max.x <= -3 + 1e-6 && t1b.max.y <= 2 + 1e-6 && Math.abs(t1b.max.z - 16) < 1e-6 && Math.abs(t1b.min.z - 5) < 1e-6 &&
        !!gb.getObjectByName('robot:1:hull:0'),
      t1b ? `${t1b.min.toArray()} → ${t1b.max.toArray()}` : 'missing');
    // THE KEY: the descriptor is in bbSpecKey; the mesh state is not
    check('imported 3D: bbSpecKey moves when the hull moves inside the same bounding box (the descriptor is geometry)',
      bbSpecKey(mk('c0c0c0c0c0c0c0c0')) !== bbSpecKey(mk('c0c0c0c0c0c0c0c0', {}, { wheels: [{ x: 4, y: 5 }, { x: 4, y: -5 }, { x: -5, y: 5 }, { x: -5, y: -5 }] })));
    check('imported 3D: bbSpecKey does NOT carry the device\'s mesh state', !bbSpecKey(a).includes(':hull') && !bbSpecKey(a).includes(':mesh'));

    // ── THE MESH (the async probe at module load drove the real GLTFLoader path) ─────────────
    const keys = IMPORT_PROBE.keys;
    check('imported 3D mesh: the key reads placeholder until a mesh is lent, then MESH once the parse lands — and the preview was told',
      keys[0].endsWith(':hull') && keys[1].endsWith(':hull') && keys[2].endsWith(':hull') && keys[3].endsWith(':mesh') && keys[1] !== keys[2] && IMPORT_PROBE.told >= 1,
      keys.join(' · '));
    const probeSpec = { ...IMPORT_PROBE.spec, ...turretTube } as RobotSpec;
    const pspec = coerceSpec(probeSpec, BB_DEFAULT_SPEC, 'biobuzz');
    const gm = buildRobotGroup(pspec, 1, 'blue', 'high');
    gm.updateMatrixWorld(true);
    const meshNode = gm.getObjectByName('robot:1:mesh');
    check('imported 3D mesh: the group wears the MESH and none of the placeholder (no prism, tower, wheels, intake, tube)',
      !!meshNode && !gm.getObjectByName('robot:1:hull:0') && !gm.getObjectByName('robot:1:tower:0') && !gm.getObjectByName('robot:wheel:0') &&
        !gm.userData.intakeRollers && !gm.userData.tube);
    check('imported 3D mesh: its root carries the stored-frame matrix (glTF metres → robot inches)',
      !!meshNode && meshNode.matrix.toArray().every((v, i) => Math.abs(v - IMPORTED_MESH_TO_ROBOT[i]) < 1e-12) && meshNode.matrixAutoUpdate === false);
    const mb = meshNode ? new THREE.Box3().setFromObject(meshNode) : null;
    check('imported 3D mesh: the fixture lands where it was modelled (robot inches, +x front, +z up)',
      !!mb && Math.abs(mb.min.x + 7.8) < 1e-4 && Math.abs(mb.max.x - 9.8) < 1e-4 && Math.abs(mb.min.y + 7.8) < 1e-4 && Math.abs(mb.max.y - 7.8) < 1e-4 &&
        Math.abs(mb.min.z) < 1e-4 && Math.abs(mb.max.z - 14) < 1e-4,
      mb ? `${mb.min.toArray().map((v) => v.toFixed(3))} → ${mb.max.toArray().map((v) => v.toFixed(3))}` : 'missing');
    const meshParts = meshNode ? meshesOf(meshNode) : [];
    const led = meshParts.find((m) => m.name === 'led' || m.parent?.name === 'led');
    const ledMat = led ? (led.material as THREE.MeshStandardMaterial) : null;
    check('imported 3D mesh: a part the file asked to GLOW is drawn dark (robot parts never glow)', !!ledMat && ledMat.emissive.r + ledMat.emissive.g + ledMat.emissive.b === 0);
    check('imported 3D mesh: its meshes carry NO family tag, so the physical-materials swap leaves them alone',
      meshParts.length >= IMPORT_FIXTURE_BOXES.length && meshParts.every((m) => !m.userData.bbFamily));
    check('imported 3D mesh: a turret it cannot aim gets the AIM SIGHT on the standard sync handles, plus both signs',
      (gm.userData.turretHeads as THREE.Object3D[]).length === 1 && (gm.userData.turretHeads as THREE.Object3D[])[0].name === 'bb-turret-head' &&
        (gm.userData.turretPitches as THREE.Object3D[]).length === 1 && !!gm.getObjectByName('robot:1:sign:left') && !!gm.getObjectByName('robot:1:sign:right'));
    // DISPOSAL: the per-robot parts go, the template's shared resources do not
    const templateGeo = meshParts[0]?.geometry;
    let templateFreed = false;
    templateGeo?.addEventListener('dispose', () => (templateFreed = true));
    const signMat = (gm.getObjectByName('robot:1:sign:left') as THREE.Mesh | undefined)?.material as THREE.Material | undefined;
    let signFreed = false;
    signMat?.addEventListener('dispose', () => (signFreed = true));
    const users = (): number => importedMeshSlots().filter(([k, s]) => k.startsWith(IMPORT_PROBE_ID) && s === 'ready').reduce((n, [, , u]) => n + u, 0);
    const before = users();
    disposeRobotGroup(gm);
    const after = users();
    disposeRobotGroup(gm);
    check('imported 3D mesh: disposing the group frees its own parts, NOT the template it cloned, and hands the reference back (idempotent)',
      !!templateGeo && !templateFreed && signFreed && before === after + 1 && users() === after && after >= 0, `users ${before} → ${after} → ${users()}`);
    // the placeholder's own prism IS the robot's, and goes with it
    let prismFreed = false;
    hullMesh?.geometry.addEventListener('dispose', () => (prismFreed = true));
    disposeRobotGroup(g);
    check('imported 3D placeholder: disposing it frees its own prism', prismFreed);

    // ── THE MATCH: `sync` swaps the placeholder for the mesh on the frame after it lands ──────
    const c = mk('d0d0d0d0d0d0d0d0', turretTube);
    const world = createBiobuzzWorld('free', 5, [{ id: 0, alliance: 'red', spec: c, assists: {} as never, startIndex: 0 }]);
    const robots = buildBiobuzzRobots();
    updateBiobuzzRobots(robots, world);
    const first = robots.group.getObjectByName('robot:0');
    const firstPrism = first?.getObjectByName('robot:0:hull:0') as THREE.Mesh | undefined;
    let swappedOut = false;
    firstPrism?.geometry.addEventListener('dispose', () => (swappedOut = true));
    updateBiobuzzRobots(robots, world);
    const steady = robots.group.getObjectByName('robot:0') === first;
    installImportedMeshForTests(world.robots[0].spec, new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.3), new THREE.MeshStandardMaterial()));
    updateBiobuzzRobots(robots, world);
    const second = robots.group.getObjectByName('robot:0');
    check('imported 3D match: sync builds the placeholder, keeps it while nothing changes, and swaps to the mesh the frame after it lands (freeing the old group)',
      !!firstPrism && steady && !!second && second !== first && !!second.getObjectByName('robot:0:mesh') && swappedOut);
    robots.dispose();
    // THE TEMPLATE CAP: unworn templates past the cap are freed, least recently used first
    const freed: boolean[] = [];
    for (let i = 0; i < IMPORTED_MESH_TEMPLATE_CAP + 3; i++) {
      const geo = new THREE.BoxGeometry(1, 1, 1);
      const k = freed.length;
      freed.push(false);
      geo.addEventListener('dispose', () => (freed[k] = true));
      installImportedMeshForTests(mk(`e0e0e0e0e0e0e0${String(10 + i)}`), new THREE.Mesh(geo, new THREE.MeshStandardMaterial()));
      importedMeshKey(mk(`e0e0e0e0e0e0e0${String(10 + i)}`));
    }
    importedMeshKey(mk('e0e0e0e0e0e0e0ff')); // one more slot: the cap is enforced when a slot is made
    check(`imported 3D: at most ${IMPORTED_MESH_TEMPLATE_CAP} unworn templates stay resident, and the evicted ones are freed`,
      importedMeshSlots().length <= IMPORTED_MESH_TEMPLATE_CAP + 1 && freed[0] && !freed[freed.length - 1],
      `${importedMeshSlots().length} slots, freed ${freed.map((f) => (f ? 1 : 0)).join('')}`);
    // A SLOT IS ONE DESCRIPTOR. The robot edited on another device arrives as the SAME id with another
    // hull; this device's library still holds the old model, and a slot keyed by id alone wore it on
    // the new hull. Its own slot loads through `importedMeshBlob(id, imp)` (which refuses a stale copy).
    {
      const oldSpec = mk('d1d1d1d1d1d1d1d1');
      installImportedMeshForTests(oldSpec, new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial()));
      const newSpec = { ...oldSpec, imported: { ...oldSpec.imported!, heightIn: oldSpec.imported!.heightIn - 1 } };
      const kOld = importedMeshKey(oldSpec);
      const kNew = importedMeshKey(newSpec);
      check('imported 3D: a mesh slot answers for one DESCRIPTOR: the same id with another hull does not wear the mesh parsed for the old one',
        kOld.endsWith(':mesh') && kNew.endsWith(':hull') && kOld.split('#')[0] === kNew.split('#')[0] && cloneImportedMesh(newSpec) === null,
        `${kOld} / ${kNew}`);
    }

    // ── THE MECHANISMS SIT WHERE THE SIM PUTS THEM (lane 2's accessors) ─────────────────────
    // a PLACED import: an off-centre mouth, two placed heads at their own heights, a placed base
    const placed = (id: string, bbMech: Record<string, unknown>, intakeMount = 'front') =>
      mk(id, { bbMech, intakeMount }, {
        mech: {
          intakes: [{ edge: 'front', from: -2, to: 5 }],
          shooter: { x: -3, y: 2.5, z: 11 },
          shooter2: { x: -3, y: -3, z: 13 },
          place: { x: -2, y: -1, z: 6 },
        },
      });
    {
      const ps = placed('f0f0f0f0f0f0f0f0', { launcher: { kind: 'twinturret', mount: 'left', mount2: 'right', hoodDeg: 45 }, lift: { kind: 'vslide', mount: 'back' }, intake: { kind: 'sweeper' } });
      const gp = buildRobotGroup(ps, 1, 'red', 'high');
      gp.updateMatrixWorld(true);
      const m0 = bbMouths(ps)[0];
      const f0 = bbMouthFrame(m0, ps.length / 2, ps.width / 2);
      const intakeNode = gp.getObjectByName('robot:intake:front');
      check('imported 3D placeholder: the intake is built on the sim\'s mouth (`bbMouths` + its face — off-centre, on the hull)',
        !!intakeNode && Math.abs(intakeNode.position.x - f0.ox) < 1e-9 && Math.abs(intakeNode.position.y - f0.oy) < 1e-9 && Math.abs(f0.oy) > 0.5 &&
          Math.abs(f0.rail - (m0.face! - m0.x0)) < 1e-9,
        JSON.stringify({ at: intakeNode?.position.toArray(), f0 }));
      const launcher = bbLauncherOfMech(ps, 45);
      const turrets: THREE.Object3D[] = [];
      gp.traverse((o) => {
        if (o.name === 'bb-turret') turrets.push(o);
      });
      let worst = 0;
      const wp = new THREE.Vector3();
      [launcher.mount, launcher.mount2!].forEach((mount, which) => {
        const w = which as 0 | 1;
        const t = turrets[which];
        const at = turretLocal(ps, mount);
        const axleZ = bbImportTurretAxleZ(ps, w);
        const mz = bbMuzzleLocal(BB_TURRET_PITCH_REST, w, axleZ);
        const exit = t?.getObjectByName('bb-turret-exit');
        if (!t || !exit) {
          worst = Infinity;
          return;
        }
        exit.getWorldPosition(wp);
        // heading 0, head yaw 0: the muzzle is `back` BEHIND the axis along +x
        worst = Math.max(worst, Math.abs(t.position.x - at.x), Math.abs(t.position.y - at.y), Math.abs(wp.x - (at.x - mz.back)), Math.abs(wp.y - at.y), Math.abs(wp.z - mz.z));
      });
      check('imported 3D placeholder: each turret stands at its placed head, and its drawn lip IS the sim\'s muzzle at that head\'s placed height',
        turrets.length === 2 && worst < 1e-4, `worst ${worst}`);
      // the MESH's aim sight: the hub on the sim's muzzle, at rest and elevated
      installImportedMeshForTests(ps, new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshStandardMaterial()));
      const gm2 = buildRobotGroup(ps, 1, 'red', 'high');
      const hubs: THREE.Object3D[] = [];
      gm2.traverse((o) => {
        if (o.name === 'bb-import-aim-hub') hubs.push(o);
      });
      let sightWorst = 0;
      for (const p of [BB_TURRET_PITCH_REST, 0.9]) {
        for (const pitch of gm2.userData.turretPitches as THREE.Object3D[]) pitch.rotation.y = -p;
        gm2.updateMatrixWorld(true);
        [launcher.mount, launcher.mount2!].forEach((mount, which) => {
          const w = which as 0 | 1;
          const at = turretLocal(ps, mount);
          const mz = bbMuzzleLocal(p, w, bbImportTurretAxleZ(ps, w));
          hubs[which]?.getWorldPosition(wp);
          sightWorst = Math.max(sightWorst, hubs[which] ? Math.hypot(wp.x - (at.x - mz.back), wp.y - at.y, wp.z - mz.z) : Infinity);
        });
      }
      check('imported 3D mesh: the aim sight\'s hub IS the sim\'s muzzle (`bbMuzzleLocal` at the placed axle), at rest and elevated, for both heads',
        hubs.length === 2 && sightWorst < 1e-4, `worst ${sightWorst}`);
      disposeRobotGroup(gm2);
      disposeRobotGroup(gp);
      // the DUMPER on the sim's release line, at its lip height
      const pd = placed('f1f1f1f1f1f1f1f1', { launcher: { kind: 'dumper', mount: 'front', hoodDeg: 45 }, lift: null, intake: { kind: 'sweeper' } }, 'back');
      const gd = buildRobotGroup(pd, 1, 'red', 'high');
      gd.updateMatrixWorld(true);
      const dumper = gd.getObjectByName('robot:dumper');
      const arm = gd.getObjectByName('bb-dump-arm');
      const line = bbImportLaunchLine(pd, 'front', bbEdgeGeom(pd, 'front').span * BB_LINE_FRAC);
      const df = bbDumperFrame(pd, 'front');
      check('imported 3D placeholder: the dumper is built on the sim\'s release line, its shaft at the sim\'s lip height less the tray\'s own drop',
        !!dumper && !!arm && Math.abs(dumper.position.y - BB_EDGE_PERP.front.y * df.lateral) < 1e-9 && Math.abs(df.lateral - line.origin.y) < 1e-9 &&
          Math.abs(arm.position.z - (bbDumpZ(pd) - 2.3)) < 1e-9 && Math.abs(bbDumpZ(pd) - 11) < 1e-9,
        JSON.stringify({ y: dumper?.position.y, line, z: arm?.position.z }));
      disposeRobotGroup(gd);
    }

    // ── THE PREVIEW keys and re-keys the same way (source checks: it has no DOM here) ────────
    const previewSrc = readFileSync(join(SCENE_DIR, 'renderPreview.ts'), 'utf8');
    check('imported 3D preview: setSpec keys on bbSpecKey + alliance + the mesh state, and re-keys itself when a mesh lands',
      previewSrc.includes('${bbSpecKey(next)}|${nextAlliance}|${importedMeshKey(next)}') && /onImportedMeshChange\(/.test(previewSrc));
  } finally {
    if (!hadDoc) delete (globalThis as { document?: unknown }).document;
  }
}

/**
 * WHICH END IS THE FRONT (owner, 2026-09-22: "somehow make it clearer fundamentally which side is
 * front and which is back in game. This is especially confusing in a symmetric robot in 3D").
 *
 * `bbFrontMarks`' header (`parts.ts`) is the design; this proves the two renderers actually draw
 * it and draw the SAME thing. The case the report is about is the one this sweeps: a `frontback`
 * sweeper with a `center` turret is mirror-symmetric, so nothing else on the robot says which way
 * it points.
 *
 * ⚠️ IT ASSERTS THE MARKS ARE NOT COLLIDERS, the same way `endPlateChecks` does: they sit inside
 * the chassis box in x/y and only stand above the deck, so neither solve grows for them.
 *
 * ⚠️ AND IT ASSERTS THERE IS NO AMBER ANYWHERE ON THE ROBOT (owner, 2026-09-22: "what is this ugly
 * ass yellow and black beams rendered in 3D? It is awful and does not fit FTC"). The rear's
 * hazard stripes are gone; this is the check that keeps them gone, in both renderers and in the
 * shared geometry, rather than trusting that nobody re-adds a "clearer" version of them.
 */
function frontBackChecks(check: Check): void {
  const ID = 5;
  const SYMMETRIC = { intakeMount: 'frontback', drivetrain: 'mecanum' } as const;
  const ALLIANCE_INKS = ['#ef4444', '#3b82f6', '#007be1'];

  check(
    'front/back: the marks are neither alliance colour — "red end" must not compete with "red team"',
    !ALLIANCE_INKS.includes(BB_FRONT_INK.toLowerCase()) && !ALLIANCE_INKS.includes(BB_REAR_INK.toLowerCase()),
    `${BB_FRONT_INK} / ${BB_REAR_INK}`,
  );
  // NO HAZARD STRIPES, in either renderer or in the geometry they share. `#f59e0b` is the exact
  // amber that shipped for four hours; the wider net catches a differently-spelled retry.
  {
    const srcs: [string, string][] = [
      ['parts.ts', readFileSync(join(BIOBUZZ_DIR, 'parts.ts'), 'utf8')],
      ['drawRobot.ts', readFileSync(join(BIOBUZZ_DIR, 'drawRobot.ts'), 'utf8')],
      ['scene/renderRobots.ts', readFileSync(join(SCENE_DIR, 'renderRobots.ts'), 'utf8')],
      ['scene/renderBay.ts', readFileSync(join(SCENE_DIR, 'renderBay.ts'), 'utf8')],
    ];
    for (const [name, src] of srcs) {
      const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      // AMBER by what it IS, not by one literal: a hot red channel, a middling green and almost
      // no blue. Spelling the family out catches a retry at a different hex; matching `#f5...`
      // would have caught plain white too.
      const hits = [...code.matchAll(/#[0-9a-f]{6}\b/gi)]
        .map((m) => m[0])
        .filter((hex) => {
          const n = parseInt(hex.slice(1), 16);
          const [rr, gg, bb2] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
          return rr >= 0xc8 && gg >= 0x50 && gg <= 0xc8 && bb2 <= 0x60;
        });
      check(
        `front/back: ${name} names no amber/hazard colour — the rear is structure, not a warning label`,
        hits.length === 0 && !/BB_HAZARD|:hazard/i.test(code),
        hits.join(', ') || 'clean',
      );
    }
  }

  // ---- 3D: the nodes exist, they are on the ends they name, and they grow nothing -----------
  for (const [L, W] of [[13.5, 13.5], [18, 18], [17.5, 13.5]] as const) {
    for (const mount of ['front', 'back', 'side', 'frontback'] as const) {
      const spec: RobotSpec = { ...BB_DEFAULT_SPEC, ...SYMMETRIC, intakeMount: mount, length: L, width: W };
      const tag = `${L}x${W}/${mount}`;
      const nodes = buildFrontMarks(spec, ID);
      for (const n of nodes) n.updateMatrixWorld(true);
      const names = nodes.map((n) => n.name).sort();
      check(
        `front/back 3D ${tag}: exactly the three mark nodes exist — no legacy nose box, no hazard ribs`,
        JSON.stringify(names) ===
          JSON.stringify([`robot:${ID}:front:arrow`, `robot:${ID}:front:bar`, `robot:${ID}:rear:bar`]),
        names.join(','),
      );

      const boxOf = (name: string) => {
        const n = nodes.find((x) => x.name === `robot:${ID}:${name}`);
        return n ? new THREE.Box3().setFromObject(n) : null;
      };
      const front = boxOf('front:bar');
      const rear = boxOf('rear:bar');
      const arrow = boxOf('front:arrow');
      if (!front || !rear || !arrow) continue;

      const hl = L / 2;
      check(
        `front/back 3D ${tag}: the light bar is at +x and flush with the front rail`,
        front.min.x > 0 && Math.abs(front.max.x - hl) < 1e-6,
        `x[${front.min.x.toFixed(3)}, ${front.max.x.toFixed(3)}] vs hl ${hl}`,
      );
      check(
        `front/back 3D ${tag}: the rear rail is at −x and flush with the rear rail`,
        rear.max.x < 0 && Math.abs(rear.min.x + hl) < 1e-6,
        `x[${rear.min.x.toFixed(3)}, ${rear.max.x.toFixed(3)}]`,
      );
      // FULL WIDTH is the property that survives occlusion — a mark narrow enough to hide behind
      // a turret is the nose box this replaced. A side mouth's arm roots stand 0.15 in over each
      // end of both bars (the diagonal is high there, 2026-10-11), so there each bar stops 0.26 short
      for (const [name, b] of [['light bar', front], ['rear rail', rear]] as const) {
        check(
          `front/back 3D ${tag}: the ${name} spans most of the chassis width`,
          b.max.y - b.min.y >= W - 2 * BB_END_BAR_INSET - (mount === 'side' ? 0.6 : 0) - 1e-6,
          `${(b.max.y - b.min.y).toFixed(2)} in of ${W}`,
        );
      }
      check(
        `front/back 3D ${tag}: the deck arrow POINTS FORWARD — apex ahead of its own base`,
        arrow.max.x > arrow.min.x && Math.abs(arrow.max.x - (bbFrontMarks(spec).arrow?.apex ?? NaN)) < 1e-6,
        `x[${arrow.min.x.toFixed(3)}, ${arrow.max.x.toFixed(3)}]`,
      );
      // NOT A COLLIDER — inside the frame box both solves already treat as solid, and above the
      // deck. Same ruling as the end plates.
      const frame3d = chassis3dShapes(spec, BB3_HEIGHT_DEFAULT)[0];
      for (const n of nodes) {
        const b = new THREE.Box3().setFromObject(n);
        check(
          `front/back 3D ${tag}: ${n.name} stays inside the chassis compound's own frame box`,
          b.min.x >= -frame3d.hx - 1e-6 && b.max.x <= frame3d.hx + 1e-6 &&
            b.min.y >= -frame3d.hy - 1e-6 && b.max.y <= frame3d.hy + 1e-6 &&
            b.min.z >= BB_DECK_Z - 1e-6 && b.max.z <= BB3_HEIGHT_DEFAULT + 1e-6,
          `x[${b.min.x.toFixed(2)},${b.max.x.toFixed(2)}] y[${b.min.y.toFixed(2)},${b.max.y.toFixed(2)}] z[${b.min.z.toFixed(2)},${b.max.z.toFixed(2)}]`,
        );
      }
    }
  }
  check(
    'front/back 3D: NOTHING on a robot is emissive — the front bar is matte white, a robot part never glows (owner, 2026-09-27)',
    ['renderRobots.ts', 'renderBay.ts', 'renderKit.ts'].every((f) => !/emissive/.test(readFileSync(join(SCENE_DIR, f), 'utf8').replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, ''))),
  );
  check(
    'front/back 3D: the 0.7-in nose box is GONE (it is what the report was about)',
    !/robot:\$\{id\}:nose/.test(readFileSync(join(SCENE_DIR, 'renderRobots.ts'), 'utf8')),
  );

  // ---- 2D: the sprite hits a recording context with the same three marks --------------------
  //
  // A permissive recording ctx, the `strokesOf` technique one block down: every call is a no-op,
  // and what is kept is the `fillStyle` in force at each `fillRect`, plus the path the one filled
  // TRIANGLE is built from.
  {
    type Rect = { style: string; x: number; y: number; w: number; h: number };
    const record = (draw: (c: CanvasRenderingContext2D) => void): { rects: Rect[]; tris: { style: string; pts: number[][] }[] } => {
      const rects: Rect[] = [];
      const tris: { style: string; pts: number[][] }[] = [];
      let style = '';
      let pts: number[][] = [];
      const sink: unknown = new Proxy(function () {}, { get: () => sink, apply: () => sink });
      const ctx = new Proxy(
        {},
        {
          get: (_t, k) => {
            if (k === 'fillStyle') return style;
            if (k === 'fillRect') return (x: number, y: number, w: number, h: number) => { rects.push({ style: String(style).toLowerCase(), x, y, w, h }); };
            if (k === 'beginPath') return () => { pts = []; };
            if (k === 'moveTo' || k === 'lineTo') return (x: number, y: number) => { pts.push([x, y]); };
            if (k === 'fill') return () => { if (pts.length === 3) tris.push({ style: String(style).toLowerCase(), pts: pts.slice() }); };
            return sink;
          },
          set: (_t, k, v) => {
            if (k === 'fillStyle') style = v;
            return true;
          },
        },
      ) as unknown as CanvasRenderingContext2D;
      draw(ctx);
      return { rects, tris };
    };

    for (const mount of ['front', 'back', 'side', 'frontback'] as const) {
      const world = createBiobuzzWorld('free', 5, [
        { id: 0, alliance: 'red', spec: { ...BB_DEFAULT_SPEC, ...SYMMETRIC, intakeMount: mount } as RobotSpec, assists: {} as never, startIndex: 0 },
      ]);
      const r = world.robots[0];
      const m = bbFrontMarks(r.spec);
      const { rects, tris } = record((c) => drawBiobuzzRobot(c, r, false, [], { x: 0, y: 1 }, world));
      const ink = BB_FRONT_INK.toLowerCase();

      const bar = rects.find((q) => q.style === ink && Math.abs(q.x - m.front.x0) < 1e-6 && Math.abs(q.w - (m.front.x1 - m.front.x0)) < 1e-6);
      check(`front/back 2D ${mount}: the light bar is filled at the FRONT rail, full width`, !!bar && bar.x > 0 && Math.abs(bar.h - m.front.halfY * 2) < 1e-6, bar ? `x ${bar.x.toFixed(2)} w ${bar.w.toFixed(2)} h ${bar.h.toFixed(2)}` : 'no such rect');

      check(
        `front/back 2D ${mount}: a plain rail at the REAR, in the chassis' own dark and with no stripes`,
        rects.some((q) => q.style === BB_REAR_INK.toLowerCase() && Math.abs(q.x + r.spec.length / 2) < 1e-6) &&
          rects.filter((q) => q.style === BB_REAR_INK.toLowerCase()).length === 1,
        `${rects.filter((q) => q.style === BB_REAR_INK.toLowerCase()).length} rear fills`,
      );

      const arrow = tris.find((t) => t.style === ink);
      check(
        `front/back 2D ${mount}: the deck arrow is filled, and its apex points at the light bar`,
        !!arrow && !!m.arrow && Math.abs(arrow.pts[0][0] - m.arrow.apex) < 1e-6 && Math.abs(arrow.pts[0][1] - m.arrow.cy) < 1e-9 &&
          arrow.pts[1][0] < arrow.pts[0][0] && arrow.pts[2][0] < arrow.pts[0][0],
        arrow ? `apex ${arrow.pts[0][0].toFixed(2)} base ${arrow.pts[1][0].toFixed(2)}` : 'no filled triangle in the front ink',
      );
      check(
        `front/back 2D ${mount}: no mark is filled in an alliance colour, and nothing is filled amber`,
        !rects.some((q) => ALLIANCE_INKS.includes(q.style)) && !tris.some((t) => ALLIANCE_INKS.includes(t.style)) &&
          !rects.some((q) => /^#f[0-9a-f]{2}[0-9a-f]{3}$/.test(q.style) && q.style !== BB_FRONT_INK.toLowerCase()),
      );
    }
  }
}

/**
 * THE DRAWN HEIGHT PROFILE (owner, 2026-09-21, the sixth invisible-corner report) — the
 * agreement between what `renderRobots.ts` BUILDS and the numbers `sim3d/` extrudes its chassis
 * compound to (`BB3_CHASSIS_TOP_Z`, `BB3_TURRET_R`, `BB3_TURRET_TOP_Z`, `config.ts`).
 *
 * ⚠️ **IT HAS TO BE A CHECK AND NOT AN IMPORT.** `sim3d/` may not import `scene/` (the lazy-chunk
 * boundary this lane enforces a few hundred lines up), so the physics side carries its own copy
 * of the drawn robot's heights — the same bargain `BB_RAMP_ARM_INSET` makes for the ramp rails'
 * inboard offset. What makes the copy safe is this: the meshes are BUILT here and measured off
 * their own vertices, so a picture that grows taller than the collider fails immediately.
 *
 * `buildFrame`/`buildIntake`/`buildTurret` are DOM-free and are called directly, the same bargain
 * `cosmeticsChecks` makes; `buildRobotGroup` needs a canvas and is not called here. The DUMPER's
 * own envelope (`BB3_DUMPER_*`) is not reachable — `buildDumper` is not exported — and is pinned
 * by `scratch/mechenv.ts`'s measurement instead, which reproduces every one of its numbers from
 * `mounts.ts` to 0.01 in.
 */
function drawnHeightChecks(check: Check): void {
  /**
   * ⚠️ **THE RAMP'S OWN PARTS ARE SKIPPED, AND THAT IS NOT A CONVENIENCE.** A FOLDED ramp stands
   * its rails and blade up round the barrel to 11.39 in — drawn hardware that the collider gives
   * nothing at all, because a folded ramp is not solid to anything (`chassis3dReachShapes`
   * returns an empty list until `rampReady`). That predates the height profile and is the
   * harmless direction (drawn outside the collider); what this function bounds is the LOW BODY,
   * and the ramp's SETTLED shapes are the reach hardware's own business.
   */
  const RAMP_PART = /^robot:ramp:/;
  const zMax = (nodes: THREE.Object3D[]): number => {
    let z = -Infinity;
    const v = new THREE.Vector3();
    for (const n of nodes) {
      if (RAMP_PART.test(n.name)) continue;
      n.updateWorldMatrix(true, true);
      n.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!(m as { isMesh?: boolean }).isMesh) return;
        if (RAMP_PART.test(o.name) || RAMP_PART.test(o.parent?.name ?? '')) return;
        const pos = m.geometry.getAttribute('position');
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos as THREE.BufferAttribute, i).applyMatrix4(m.matrixWorld);
          if (v.z > z) z = v.z;
        }
      });
    }
    return z;
  };

  // ---- the LOW BODY: the frame and the intake assembly both sit under `BB3_CHASSIS_TOP_Z` ----
  {
    let worst = -Infinity;
    let where = '';
    for (const mount of ['front', 'back', 'side', 'frontback'] as const)
      for (const kind of ['sweeper', 'siderollers', 'ramp'] as const) {
        const spec = bbCoerce({
          ...BB_DEFAULT_SPEC,
          intakeMount: mount,
          bbMech: { launcher: { kind: 'turret', mount: 'center', hoodDeg: BB_HOOD_DEFAULT_DEG }, lift: null, intake: { kind } },
        });
        const z = Math.max(zMax(buildFrame(spec)), zMax(buildIntake(spec).nodes));
        if (z > worst) {
          worst = z;
          where = `${kind}@${mount}`;
        }
      }
    check(
      `drawn height: the frame and every intake archetype stay under BB3_CHASSIS_TOP_Z (${BB3_CHASSIS_TOP_Z}) — the height the 3D low body is built to`,
      worst <= BB3_CHASSIS_TOP_Z && worst > BB3_CHASSIS_TOP_Z - 0.2,
      `tallest drawn chassis part ${worst.toFixed(3)} in (${where})`,
    );
  }

  // ---- the TURRET: its drawn top and the radius it sweeps about its own ring -----------------
  //
  // ⚠️ A RADIUS, NOT A BOX, because the head YAWS and the collider is built once — the disc it
  // sweeps is its drawn geometry (`bbMechEnvelopes`' own header). Neither figure scales with the
  // chassis: the head is built from `BB_FLYWHEEL_R` and the hood constants.
  {
    const worst: Record<0 | 1, { z: number; r: number }> = { 0: { z: -Infinity, r: 0 }, 1: { z: -Infinity, r: 0 } };
    const v = new THREE.Vector3();
    for (const mount of BB_MOUNT_POSITIONS)
      for (const which of [0, 1] as const)
        for (const [l, w] of [[13.5, 14.5], [15, 17], [17, 18]] as const) {
          const spec = bbCoerce({ ...BB_DEFAULT_SPEC, length: l, width: w });
          const head = buildTurret(spec, mount, which);
          head.updateWorldMatrix(true, true);
          const c = turretLocal(spec, mount);
          head.traverse((o) => {
            const m = o as THREE.Mesh;
            if (!(m as { isMesh?: boolean }).isMesh) return;
            const pos = m.geometry.getAttribute('position');
            for (let i = 0; i < pos.count; i++) {
              v.fromBufferAttribute(pos as THREE.BufferAttribute, i).applyMatrix4(m.matrixWorld);
              worst[which].z = Math.max(worst[which].z, v.z);
              worst[which].r = Math.max(worst[which].r, Math.hypot(v.x - c.x, v.y - c.y));
            }
          });
        }
    for (const [which, label, rc, zc] of [
      [0, 'POLLEN', BB3_TURRET_R, BB3_TURRET_TOP_Z],
      [1, 'NECTAR', BB3_NECTAR_TURRET_R, BB3_NECTAR_TURRET_TOP_Z],
    ] as const) {
      const got = worst[which];
      check(
        `drawn height: the ${label} turret head fits its own collider cylinder (r ${rc}, top ${zc}) at every mount and chassis size`,
        got.z <= zc && got.r <= rc && got.z > zc - 0.2 && got.r > rc - 0.2,
        `drawn top ${got.z.toFixed(3)} r ${got.r.toFixed(3)}`,
      );
    }
  }
}

/**
 * COSMETICS (Day 4, `docs/cosmetics-plan.md` §3.4) — accent/decal/plate render identically in
 * both the 2D sprites and this scene. `buildIntake`/`buildTurret`/`buildSwervePod` are DOM-free
 * (no canvas texture on the paths this touches), so they are exercised directly, the same
 * bargain the rest of Lane B makes; `buildRobotGroup` itself needs a DOM canvas (the sign/decal
 * textures) and stays untested here, same as before this feature existed. Every new `accent`
 * parameter defaults to a no-op (the part's own base colour), so a call with no argument is the
 * REGRESSION check: the exact pixel a build had before cosmetics landed.
 */
function cosmeticsChecks(check: Check): void {
  // `RobotSpec.accent`/`decal`/`plate` are landing on a parallel lane; build fixtures
  // structurally rather than waiting on the type (`CLAUDE.md`'s note on this file's scope).
  const withCosm = (extra: { accent?: string; decal?: string; plate?: string }): RobotSpec =>
    ({ ...BB_DEFAULT_SPEC, ...extra }) as unknown as RobotSpec;

  // ---- bbSpecKey: the rebuild key moves on every axis, and is unchanged for none of them -----
  {
    const base = bbSpecKey(BB_DEFAULT_SPEC);
    check('bbSpecKey is unchanged for a spec with none of the three cosmetics set (no regression)', bbSpecKey(BB_DEFAULT_SPEC) === base);
    check('bbSpecKey changes when accent changes', bbSpecKey(withCosm({ accent: 'red' })) !== base);
    check('bbSpecKey changes when decal changes', bbSpecKey(withCosm({ decal: 'stripe' })) !== base);
    check('bbSpecKey changes when plate changes', bbSpecKey(withCosm({ plate: 'bold' })) !== base);
    // the plate FONT is painted into the sign at build time, so it must rebuild too — and a build
    // that never picked one (or picked the default) keeps the key it always had
    check(
      'bbSpecKey changes when the plate font changes, and the default font is the key a build always had',
      bbSpecKey({ ...BB_DEFAULT_SPEC, plateFont: 'mono' } as RobotSpec) !== base && bbSpecKey({ ...BB_DEFAULT_SPEC, plateFont: 'standard' } as RobotSpec) === base,
    );
  }

  // ---- buildIntake: the roller hub tints with the accent; a default (no argument) call is a
  // byte-for-byte no-op against the SWEEPER colour every build had before cosmetics -------------
  {
    const hubHex = (accent?: string): string | undefined => {
      const built = accent === undefined ? buildIntake(BB_DEFAULT_SPEC) : buildIntake(BB_DEFAULT_SPEC, accent);
      let roll: THREE.Object3D | undefined;
      for (const n of built.nodes) n.traverse((o) => { if (o.name.startsWith('robot:sweeper:')) roll = o; });
      const mesh = roll?.children.find((c) => c instanceof THREE.Mesh) as THREE.Mesh | undefined;
      return (mesh?.material as THREE.MeshStandardMaterial | undefined)?.color.getHexString();
    };
    const bare = hubHex();
    check('buildIntake with no accent argument keeps the roller hub at bare SWEEPER (no regression)', bare === '12161c', String(bare));
    const tinted = hubHex('#ff0000');
    check('buildIntake WITH an accent tints the roller hub away from bare SWEEPER', tinted !== undefined && tinted !== '12161c', String(tinted));
  }

  // ---- buildTurret: THE FLYWHEEL IS BLACK, AND NO ACCENT REACHES IT ---------------------------
  //
  // ⚠️ THIS PAIR SAID THE OPPOSITE FOR ONE DAY. The 2026-09-20 cosmetics pass tinted the tyre and
  // these checks asserted the tint; the owner reversed it on 2026-09-21 ("keep the flywheel
  // black"), so `buildTurret` has no `accent` parameter at all any more — a dead one would be the
  // next pass's temptation to re-wire it. What is left is the fact, measured off the material the
  // mesh actually carries, under three different accents rather than one.
  {
    const flywheelHex = (): string | undefined => {
      const t = buildTurret(BB_DEFAULT_SPEC, 'center');
      let mesh: THREE.Mesh | undefined;
      t.traverse((o) => {
        if (o.name === 'bb-turret-flywheel') mesh = o as THREE.Mesh;
      });
      return (mesh?.material as THREE.MeshStandardMaterial | undefined)?.color.getHexString();
    };
    check('buildTurret keeps the flywheel at bare SWEEPER black', flywheelHex() === '12161c', String(flywheelHex()));
    check(
      'buildTurret takes NO accent argument — the cosmetic cannot reach the flywheel from anywhere',
      // (2026-10-10: a trailing `detail` level joined `which`; the signature still has no accent)
      /export function buildTurret\(\s*spec: RobotSpec,\s*mountPos: BbMountPos,\s*which: 0 \| 1 = 0,(?:\s*\/\*\*[^*]*\*\/)?\s*detail: BbWheelDetail = 'high',\s*\): THREE\.Group/.test(
        readFileSync(join(root, 'src', 'games', 'biobuzz', 'scene', 'renderRobots.ts'), 'utf8'),
      ),
    );
    const robotsSrc = readFileSync(join(root, 'src', 'games', 'biobuzz', 'scene', 'renderRobots.ts'), 'utf8');
    check(
      '...and the wheel mesh is built on a FLAT SWEEPER, not a tint3d of it',
      // (the optional third argument is High's segment count, 2026-10-10)
      /wheelGeometry\(BB_FLYWHEEL_R, fwW(?:, roundSeg\([^)]*\))?\), solidMat\(SWEEPER, 0\.45, 0\.2\)/.test(robotsSrc),
    );
    // the 2D sprites make the same promise, in both games — one `drawRoller` call each, and the
    // accent is not what they hand it
    for (const [game, file] of [
      ['biobuzz', join(root, 'src', 'games', 'biobuzz', 'drawRobot.ts')],
      ['chain', join(root, 'src', 'games', 'chain', 'drawRobot.ts')],
    ] as const) {
      const src = readFileSync(file, 'utf8');
      check(
        `${game}'s 2D turret draws its flywheel on RUBBER_HI, never the cosmetic accent`,
        src.includes('drawRoller(ctx, 0, gap / 2 - 0.35, 1.5, live, RUBBER_HI, 1.2)') ||
          src.includes('drawRoller(ctx, 0, gap / 2 - 0.35, 1.5, loaded, RUBBER_HI, 1.2)'),
      );
    }
  }

  // ---- buildSwervePod: the tyre tints with the accent; default is the same no-op -------------
  {
    // ⚠️ `bb-pod-wheel` IS A GROUP NOW (2026-09-21): the pod carries a real goBILDA 72 mm Hogback
    // — a crowned rubber band on a plastic core, two meshes — so the RUBBER one inside it is what
    // the accent tints, and the core is steel and must not be.
    const tyreHex = (accent?: string): string | undefined => {
      const pod = accent === undefined ? buildSwervePod() : buildSwervePod(accent);
      let mesh: THREE.Mesh | undefined;
      pod.traverse((o) => {
        if (o.name === 'bb-wheel-tread') mesh = o as THREE.Mesh;
      });
      return (mesh?.material as THREE.MeshStandardMaterial | undefined)?.color.getHexString();
    };
    const bare = tyreHex();
    check('buildSwervePod with no accent argument builds (a bare TREAD tyre) -- no regression', bare !== undefined, String(bare));
    const tinted = tyreHex('#22c55e');
    check('buildSwervePod WITH an accent tints the tyre away from the bare build', tinted !== undefined && tinted !== bare, String(tinted));
  }

  // ---- 2D: the halo ring and the decal path, against a stub context (the tape probe's own
  // technique above) -- proves a default-cosmetic sprite issues the halo and no decal path -----
  {
    let strokeStyle = '';
    let strokeCount = 0;
    let fillCount = 0;
    const ctx = {
      save() {},
      restore() {},
      beginPath() {},
      closePath() {},
      clip() {},
      rect() {},
      moveTo() {},
      lineTo() {},
      arc() {},
      arcTo() {},
      fillRect() {
        fillCount++;
      },
      strokeRect() {},
      fill() {
        fillCount++;
      },
      stroke() {
        strokeCount++;
      },
      set strokeStyle(v: string) {
        strokeStyle = v;
      },
      get strokeStyle() {
        return strokeStyle;
      },
      set fillStyle(_v: string) {},
      set lineWidth(_v: number) {},
    } as unknown as CanvasRenderingContext2D;

    fillCount = 0;
    drawDecal(ctx, 8, 6, 'none', '#ff0000');
    check('a default-cosmetic sprite (decal "none") issues NO decal drawing', fillCount === 0, String(fillCount));

    fillCount = 0;
    drawDecal(ctx, 8, 6, 'stripe', '#ff0000');
    check('a "stripe" decal issues at least one fill', fillCount > 0, String(fillCount));

    fillCount = 0;
    drawDecal(ctx, 8, 6, 'star', '#ff0000');
    check('a "star" decal issues at least one fill (the earned key draws too, not just the shipped tier ones)', fillCount > 0, String(fillCount));

    void strokeCount;
    void strokeStyle;
  }

  // ---- star decal: PARAMETRIC in the footprint, sized off the SMALLER half-dimension ---------
  // (`docs/cosmetics-plan.md` §4's named risk — a decal must scale to any legal chassis).
  // Traces the actual vertices `drawDecal`'s `'star'` case emits on two very different
  // footprints: a near-square one and a long, narrow one this sim's legal chassis range
  // actually spans. A per-axis scale (hl one way, hw the other — fine for `chevron`, an
  // arrow with no rotational symmetry to protect) would squash a 5-fold-symmetric star into
  // an ellipse on the narrow chassis; sizing off `Math.min(hl, hw)` is what a REAL star, not
  // a lookalike, requires.
  {
    const trace = (hl: number, hw: number): { xs: number[]; ys: number[] } => {
      const xs: number[] = [];
      const ys: number[] = [];
      const ctx = {
        save() {}, restore() {}, beginPath() {}, closePath() {}, clip() {}, rect() {},
        moveTo(x: number, y: number) { xs.push(x); ys.push(y); },
        lineTo(x: number, y: number) { xs.push(x); ys.push(y); },
        arc() {}, arcTo() {}, fillRect() {}, strokeRect() {}, fill() {}, stroke() {},
        set strokeStyle(_v: string) {}, get strokeStyle() { return ''; },
        set fillStyle(_v: string) {}, set lineWidth(_v: number) {},
      } as unknown as CanvasRenderingContext2D;
      drawDecal(ctx, hl, hw, 'star', '#ff0000');
      return { xs, ys };
    };
    // `starPoints` alternates outer/inner starting on an outer vertex, and `drawDecal` traces
    // it in that order untouched — so the recorded points do too: even index = outer, odd = inner.
    const radii = (t: { xs: number[]; ys: number[] }) => t.xs.map((x, i) => Math.hypot(x, t.ys[i]));
    const outerRadii = (t: { xs: number[]; ys: number[] }) => radii(t).filter((_, i) => i % 2 === 0);
    const spread = (ns: number[]) => Math.max(...ns) - Math.min(...ns);

    const square = trace(8, 8); // hl === hw: min-dimension and either dimension agree
    const narrow = trace(20, 3); // a long, narrow chassis: hw is the binding dimension

    check(
      'star decal: outer radius is 0.8× the SMALLER half-dimension, on both a square and a long/narrow footprint',
      Math.abs(Math.max(...outerRadii(square)) - 8 * 0.8) < 0.01 && Math.abs(Math.max(...outerRadii(narrow)) - 3 * 0.8) < 0.01,
      `square r=${Math.max(...outerRadii(square)).toFixed(3)} (want ${(8 * 0.8).toFixed(3)}), narrow r=${Math.max(...outerRadii(narrow)).toFixed(3)} (want ${(3 * 0.8).toFixed(3)})`,
    );
    check(
      'star decal: two very different footprints scale PROPORTIONALLY (not the same absolute size)',
      Math.abs(Math.max(...outerRadii(square)) - Math.max(...outerRadii(narrow))) > 1,
      `square r=${Math.max(...outerRadii(square)).toFixed(3)}, narrow r=${Math.max(...outerRadii(narrow)).toFixed(3)}`,
    );
    // A per-axis (x one scale, y another) distortion would spread the five OUTER vertices'
    // radii apart from each other, because they sit at five different angles (0/72/144/216/288)
    // and an anisotropic scale moves each by a different amount. `Math.hypot` on each recorded
    // vertex, on the LONG/NARROW footprint where a bug would show up worst, is what a bounding-
    // box aspect ratio can't tell you: a regular 5-point star's bbox is legitimately not square
    // (~0.951 pointing on-axis, arithmetic in the header of `starPoints`) even when the star
    // itself is perfectly regular, which is what tripped this check up on the first pass.
    check(
      'star decal: all five OUTER vertices sit at the SAME radius on the long/narrow footprint — a real star, not an ellipse',
      spread(outerRadii(narrow)) < 1e-9,
      `outer radii spread=${spread(outerRadii(narrow)).toExponential(2)}`,
    );
  }

  // ---- the OTHER two draw sites must handle "star" too — a silent fallthrough (nothing drawn,
  // nothing thrown) is exactly how this would ship broken, so these are read off the SOURCE:
  // `getDecalTexture` needs a DOM canvas this DOM-free lane deliberately does not stub (see this
  // function's own comment above `buildRobotGroup`), and `decalShape` returns a React element
  // this lane has no renderer for — grepping the switch body is what the sign/plate checks in
  // this file already do for the same reason (`buildDumper`, `buildTurret`'s no-accent contract).
  {
    const robotsSrc = readFileSync(join(root, 'src', 'games', 'biobuzz', 'scene', 'renderRobots.ts'), 'utf8');
    const from = robotsSrc.indexOf('function getDecalTexture(');
    const to = robotsSrc.indexOf('\nconst PLATE_SILVER', from);
    const body = from > 0 ? robotsSrc.slice(from, to > from ? to : undefined) : '';
    check(
      '3D decal texture: getDecalTexture HANDLES "star" (a real case, not a silent fallthrough)',
      from > 0 && to > from && /case 'star':/.test(body) && /starPoints\(/.test(body) && /ctx\.fill\(\)/.test(body),
      `${body.length} chars scanned`,
    );
    check(
      '3D decal texture: the star case sizes off Math.min(hw, hh) — this canvas’s own isotropic half-extents — matching the 2D 0.8× radius exactly',
      /Math\.min\(hw,\s*hh\)\s*\*\s*0\.8/.test(body),
    );

    const menuSrc = readFileSync(join(root, 'src', 'ui', 'Menu.tsx'), 'utf8');
    const mFrom = menuSrc.indexOf('function decalShape(');
    const mTo = menuSrc.indexOf('\nfunction plateShape(', mFrom);
    const mBody = mFrom > 0 ? menuSrc.slice(mFrom, mTo > mFrom ? mTo : undefined) : '';
    check(
      'builder swatch: decalShape HANDLES "star" (else the swatch silently renders nothing, and nobody notices)',
      mFrom > 0 && mTo > mFrom && /case 'star':/.test(mBody) && /starPoints\(/.test(mBody) && /<path/.test(mBody),
      `${mBody.length} chars scanned`,
    );
  }

  // ---- NO SPRITE STROKES IN AN ALLIANCE COLOUR (owner, 2026-09-21: "Remove the red/blue alliance
  // outline") — all three games, both alliances, intake on and off. A permissive recording ctx:
  // every call is a no-op, and the `strokeStyle` in force at each stroke is what is kept.
  {
    const strokesOf = (draw: (ctx: CanvasRenderingContext2D) => void): string[] => {
      const seen: string[] = [];
      let style = '';
      const sink: unknown = new Proxy(function () {}, { get: () => sink, apply: () => sink });
      const ctx = new Proxy(
        {},
        {
          get: (_t, k) => {
            if (k === 'strokeStyle') return style;
            if (k === 'stroke' || k === 'strokeRect') return () => { seen.push(String(style).toLowerCase()); };
            return sink;
          },
          set: (_t, k, v) => {
            if (k === 'strokeStyle') style = v;
            return true;
          },
        },
      ) as unknown as CanvasRenderingContext2D;
      draw(ctx);
      return seen;
    };
    const ALLIANCE = ['#ef4444', '#3b82f6', '#007be1'];
    const seat = (a: 'red' | 'blue') => ({ id: 0, alliance: a, spec: {} as RobotSpec, assists: {} as never, startIndex: 0 });
    for (const a of ['red', 'blue'] as const) {
      const worlds = {
        decode: createDecodeWorld('free', 5, [seat(a)]),
        chain: createChainWorld('free', 5, [seat(a)]),
        biobuzz: createBiobuzzWorld('free', 5, [seat(a)]),
      };
      const draws = {
        decode: (c: CanvasRenderingContext2D, on: boolean) => drawDecodeRobot(c, worlds.decode.robots[0], on, []),
        chain: (c: CanvasRenderingContext2D, on: boolean) => drawChainRobot(c, worlds.chain.robots[0], on, [], { x: 0, y: 1 }, worlds.chain),
        biobuzz: (c: CanvasRenderingContext2D, on: boolean) => drawBiobuzzRobot(c, worlds.biobuzz.robots[0], on, [], { x: 0, y: 1 }, worlds.biobuzz),
      };
      for (const game of ['decode', 'chain', 'biobuzz'] as const) {
        const strokes = [...strokesOf((c) => draws[game](c, false)), ...strokesOf((c) => draws[game](c, true))];
        const bad = strokes.filter((st) => ALLIANCE.includes(st));
        check(
          `2D (${game}, ${a}): the sprite strokes NOTHING in an alliance colour, and its edge is the neutral trim`,
          strokes.length > 0 && bad.length === 0 && strokes.includes(ROBOT_TRIM),
          `${strokes.length} strokes, ${bad.length} alliance-coloured, trim used ${strokes.filter((st) => st === ROBOT_TRIM).length}×`,
        );
      }
    }
  }
}

/**
 * END PLATES (owner, 2026-09-20: "cover up the back of the chassis with a full back plate, and
 * cover up the front with two small plates just to hide the wheels"). `buildEndPlates`'s own
 * header in `renderRobots.ts` carries the geometry; this proves the RESULT — the right nodes
 * exist and only those, every plate's bbox stays inside the chassis footprint BOTH solves already
 * treat as solid (the 3D compound's frame box and the 2D artifact solve's chassis rect — NEITHER
 * grows for these, per the owner's "they should be part of the collider... prove it instead"
 * ruling), a corner plate actually covers the wheel or pod it exists to hide, and nothing crosses
 * the mouth's own throat below the slot an element rolls in under.
 */
/**
 * ⚠️ **NO PART OF A BUILT ROBOT IS DRAWN THROUGH ANOTHER, AND NO TWO FACES IN DIFFERENT FINISHES
 * SHARE A PLANE** (owner, 2026-09-28: "The robot itself has a lot of overlapping parts").
 *
 * (1) THE CHASSIS DRESSING GIVES WAY, over every launcher on every mount × every Box Tube cell: no
 *     end-bar piece, deck arrow or top-cap piece overlaps a mechanism's footprint in plan AND in
 *     height (`bbChassisKeepOuts`). Before, a front- or back-row turret ran through the end bar on
 *     1,080 of 2,381 builds, an edge ring cut the top cap on 1,297, and a centre ring sat on the
 *     arrow on 1,190.
 * (2) NO Z-FIGHTING on built robots: two triangles facing the same way within 0.025 in of one plane
 *     (the depth buffer's resolution at the orbit camera's 620-in reach, near plane 1 in),
 *     overlapping by more than 0.02 in² in plan, may not differ in material, finish family or
 *     shading normal. The Box Tube's slide blocks and wrist, its pivot axle, the side-roller axle and
 *     the end plates against the deck all did, and flickered.
 * (3) A RESTING TURRET HEAD stays out of the intakes, the Box Tube and the other turret wherever a
 *     pose allows it (`restTurretHeads`), and a build with nothing in the way still faces forward.
 */
function robotOverlapChecks(check: Check): void {
  // ── (1) ────────────────────────────────────────────────────────────────────────────────────
  {
    const base = BB_DEFAULT_SPEC;
    const specs: RobotSpec[] = [];
    for (const kind of BB_SCORE_MODES) {
      for (const mount of BB_MOUNT_POSITIONS) {
        for (const lift of [null, ...BB_MOUNT_POSITIONS.filter((m) => m !== 'center')]) {
          specs.push(coerceBiobuzzSpec({
            ...base,
            bbMech: { launcher: { kind, mount, hoodDeg: 45 }, lift: lift ? { kind: 'vslide', mount: lift } : null, intake: { kind: 'sweeper' } },
          } as RobotSpec));
        }
      }
    }
    for (const w of [11, 18]) specs.push(coerceBiobuzzSpec({ ...base, length: w, width: w, bbMech: { launcher: { kind: 'turret', mount: 'front', hoodDeg: 45 }, lift: null, intake: { kind: 'sweeper' } } } as RobotSpec));
    const hitRect = (k: BbKeepOut, x0: number, x1: number, y0: number, y1: number): boolean =>
      k.r !== undefined
        ? Math.hypot(Math.max(x0 - k.cx, 0, k.cx - x1), Math.max(y0 - k.cy, 0, k.cy - y1)) < k.r - 1e-6
        : k.cx + k.hx! > x0 + 1e-6 && k.cx - k.hx! < x1 - 1e-6 && k.cy + k.hy! > y0 + 1e-6 && k.cy - k.hy! < y1 - 1e-6;
    const inside = (k: BbKeepOut, x: number, y: number): boolean =>
      k.r !== undefined ? Math.hypot(x - k.cx, y - k.cy) < k.r - 1e-6 : Math.abs(x - k.cx) < k.hx! - 1e-6 && Math.abs(y - k.cy) < k.hy! - 1e-6;
    let bars = 0, arrows = 0, caps = 0, cut = 0, low = 0, moved = 0, dropped = 0;
    for (const spec of specs) {
      const keep = bbChassisKeepOuts(spec);
      const m = bbFrontMarks(spec);
      for (const bar of [m.front, m.rear]) {
        const pieces = bbEndBarSegments(bar);
        if (pieces.length > 1 || pieces.some((p) => p.y1 - p.y0 < bar.halfY * 2 - 1e-6)) cut++;
        if (pieces.some((p) => p.h < BB_END_BAR_H)) low++;
        for (const p of pieces) for (const k of keep) if (k.z0 < BB_DECK_Z + p.h && k.z1 > BB_DECK_Z && hitRect(k, bar.x0, bar.x1, p.y0, p.y1)) bars++;
      }
      if (!m.arrow) dropped++;
      else {
        if (m.arrow.apex - m.arrow.base < 2.8 - 1e-6 || m.arrow.cy !== 0) moved++;
        const top = BB_DECK_Z + 0.02 + BB_FRONT_ARROW_T;
        const a = m.arrow;
        // the triangle, sampled: 21 columns from base to apex, each 21 points across its width there
        for (let i = 0; i <= 20; i++) {
          const x = a.base + ((a.apex - a.base) * i) / 20;
          const w = a.half * (1 - i / 20);
          for (let j = 0; j <= 20; j++) {
            const y = a.cy + w * ((2 * j) / 20 - 1);
            for (const k of keep) if (k.z0 < top && inside(k, x, y)) arrows++;
          }
        }
      }
      const segs = bbTopCapSegments(spec);
      ([1, -1] as const).forEach((sy, i) => {
        const [y0, y1] = bbTopCapBand(spec, sy);
        for (const s of segs[i]) for (const k of keep) if (k.z0 < BB_TOP_CAP_Z[1] && k.z1 > BB_TOP_CAP_Z[0] && hitRect(k, s.a0, s.a1, y0, y1)) caps++;
      });
    }
    check(`overlap/dressing: no end-bar piece stands in a mechanism, over ${specs.length} builds`, bars === 0, `${bars} hits`);
    check('overlap/dressing: ...and the bars really did give way (cut, or run low under a turret head)', cut > 100 && low > 50, `${cut} bars cut, ${low} run low`);
    check('overlap/dressing: no deck arrow sits under a mechanism', arrows === 0, `${arrows} sample points inside`);
    check('overlap/dressing: ...and the arrow really did move, shrink or go', moved + dropped > 30, `${moved} moved or shrunk, ${dropped} dropped`);
    check('overlap/dressing: no top-cap piece cuts through a mechanism', caps === 0, `${caps} hits`);
    // the default build keeps its arrow ON the centreline, clear of the centre turret's ring
    const def = bbFrontMarks(coerceBiobuzzSpec(base));
    check('overlap/dressing: the default build keeps a centred arrow', !!def.arrow && def.arrow.cy === 0, JSON.stringify(def.arrow));
    // a narrow chassis with a front turret keeps a light bar across the front (run low), not none
    const narrow = bbFrontMarks(specs[specs.length - 2]);
    check('overlap/dressing: an 11-in chassis with a front turret still has a light bar at the front',
      bbEndBarSegments(narrow.front).length > 0, JSON.stringify(narrow.front.pieces));
  }

  // ── (2) ────────────────────────────────────────────────────────────────────────────────────
  const hadDoc = 'document' in globalThis;
  const stubCtx = new Proxy({}, { get: () => () => ({ addColorStop(): void {}, width: 10 }) });
  if (!hadDoc) (globalThis as { document?: unknown }).document = { createElement: () => ({ width: 0, height: 0, getContext: () => stubCtx, style: {} }) };
  try {
    const mk = (extra: Record<string, unknown>): RobotSpec => coerceBiobuzzSpec({ ...BB_DEFAULT_SPEC, ...extra } as RobotSpec);
    const builds: [string, RobotSpec][] = [
      ...[...BB_PRESETS, ...BB_STARTER_BOTS].map((s): [string, RobotSpec] => [s.name, coerceBiobuzzSpec(s as RobotSpec)]),
      ['tube@back', mk({ bbMech: { launcher: { kind: 'turret', mount: 'center', hoodDeg: 45 }, lift: { kind: 'vslide', mount: 'back' }, intake: { kind: 'sweeper' } } })],
      ['siderollers+twin', mk({ intakeMount: 'frontback', bbMech: { launcher: { kind: 'twinturret', mount: 'left', mount2: 'right', hoodDeg: 45 }, lift: null, intake: { kind: 'siderollers' } } })],
      ['swerve+side+tube', mk({ drivetrain: 'swerve', intakeMount: 'side', bbMech: { launcher: { kind: 'turret', mount: 'front', hoodDeg: 45 }, lift: { kind: 'vslide', mount: 'backright' }, intake: { kind: 'siderollers' } } })],
      ['ramp+dumper', mk({ bbMech: { launcher: { kind: 'dumper', mount: 'back', hoodDeg: 45 }, lift: { kind: 'vslide', mount: 'left' }, intake: { kind: 'ramp' } } })],
      // the High chassis' cut side plates at the size extremes, on the drivetrains the presets
      // above do not already cover at that size (2026-10-10)
      ['tank 13.5x14.5', mk({ drivetrain: 'tank', length: 13.5, width: 14.5 })],
      ['butterfly 13.5x14.5', mk({ drivetrain: 'butterfly', length: 13.5, width: 14.5 })],
      ['xdrive 18x18', mk({ drivetrain: 'xdrive', length: 18, width: 18 })],
      ...(['flat', 'topspin', 'deflector'] as const).flatMap((shot): [string, RobotSpec][] =>
        (['twinturret', 'fixed'] as const).map((kind) => [`${shot} ${kind}`, mk({ sandbox: { shot }, bbMech: { launcher: { kind, mount: kind === 'fixed' ? 'front' : 'left', mount2: 'right', hoodDeg: 60 }, lift: null, intake: { kind: 'sweeper' } } })])),
      ['swerve 18x18 dumper', mk({ drivetrain: 'swerve', length: 18, width: 18, bbMech: { launcher: { kind: 'dumper', mount: 'back', hoodDeg: 45 }, lift: null, intake: { kind: 'sweeper' } } })],
    ];
    // ...and on LOW, for the drivetrains with an inner plate: the two tones are on every tier, and
    // an aluminium inner plate run up through the deck fought its top face there (2026-10-10)
    const lowBuilds = new Set(['Pollinator low', 'tank low', 'butterfly low']);
    builds.push(['Pollinator low', mk({})], ['tank low', mk({ drivetrain: 'tank' })], ['butterfly low', mk({ drivetrain: 'butterfly' })]);
    type Tri = { p: THREE.Vector3[]; n: THREE.Vector3; d: number; key: string; sn: THREE.Vector3; name: string };
    const fights: string[] = [];
    let triCount = 0;
    for (const [label, spec] of builds) {
      const g = buildRobotGroup(spec, 1, 'red', lowBuilds.has(label) ? 'low' : 'high');
      g.updateMatrixWorld(true);
      const tris: Tri[] = [];
      g.traverse((o) => {
        const m = o as THREE.Mesh;
        // the held elements are posed by the match (instances of a unit sphere): nothing to measure
        if (!m.isMesh || m.name === 'bb-kit:held') return;
        const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
        if (mat.transparent && mat.opacity < 0.05) return;
        let fam = '';
        for (let q: THREE.Object3D | null = m; q; q = q.parent) if (q.userData.bbFamily) { fam = q.userData.bbFamily as string; break; }
        const pos = m.geometry.getAttribute('position');
        const nor = m.geometry.getAttribute('normal');
        // the kit's merged parts carry their finish as a vertex colour (`renderKit.ts`)
        const col = mat.vertexColors ? m.geometry.getAttribute('color') : null;
        const idx = m.geometry.getIndex();
        const nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld);
        const n = idx ? idx.count : pos.count;
        for (let t = 0; t + 2 < n; t += 3) {
          const ids = [0, 1, 2].map((k) => (idx ? idx.getX(t + k) : t + k));
          const p = ids.map((i) => new THREE.Vector3().fromBufferAttribute(pos as THREE.BufferAttribute, i).applyMatrix4(m.matrixWorld));
          const fn = new THREE.Vector3().subVectors(p[1], p[0]).cross(new THREE.Vector3().subVectors(p[2], p[0]));
          if (fn.length() < 1e-5) continue;
          fn.normalize();
          const sn = new THREE.Vector3();
          if (nor) for (const i of ids) sn.add(new THREE.Vector3().fromBufferAttribute(nor as THREE.BufferAttribute, i).applyMatrix3(nm).normalize());
          else sn.copy(fn);
          sn.normalize();
          tris.push({ p, n: fn, d: fn.dot(p[0]), key: `${mat.uuid}|${fam}${col ? `|${ids[0] < col.count ? [col.getX(ids[0]), col.getY(ids[0]), col.getZ(ids[0])].map((c) => c.toFixed(3)).join() : ''}` : ''}`, sn, name: m.name || m.parent?.name || '?' });
        }
      });
      triCount += tris.length;
      // bucket by (quantised) normal, then sweep by plane offset
      const buckets = new Map<string, Tri[]>();
      for (const t of tris) {
        const k = `${Math.round(t.n.x * 40)},${Math.round(t.n.y * 40)},${Math.round(t.n.z * 40)}`;
        (buckets.get(k) ?? buckets.set(k, []).get(k)!).push(t);
      }
      const area2 = (A: Tri, B: Tri): number => {
        const u = Math.abs(A.n.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
        u.sub(A.n.clone().multiplyScalar(u.dot(A.n))).normalize();
        const v = new THREE.Vector3().crossVectors(A.n, u);
        const pr = (q: THREE.Vector3): [number, number] => [q.dot(u), q.dot(v)];
        const ar = (q: [number, number][]): number => q.reduce((s, a, i) => s + a[0] * q[(i + 1) % q.length][1] - q[(i + 1) % q.length][0] * a[1], 0) / 2;
        let poly = A.p.map(pr);
        let clip = B.p.map(pr);
        if (ar(poly) < 0) poly = poly.reverse();
        if (ar(clip) < 0) clip = clip.reverse();
        for (let i = 0; i < 3 && poly.length; i++) {
          const a = clip[i], b = clip[(i + 1) % 3];
          const side = (q: [number, number]): number => (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]);
          const next: [number, number][] = [];
          for (let k = 0; k < poly.length; k++) {
            const P = poly[k], Q = poly[(k + 1) % poly.length];
            const sp = side(P), sq = side(Q);
            if (sp >= 0) next.push(P);
            if ((sp >= 0) !== (sq >= 0)) { const f = sp / (sp - sq); next.push([P[0] + (Q[0] - P[0]) * f, P[1] + (Q[1] - P[1]) * f]); }
          }
          poly = next;
        }
        return poly.length >= 3 ? Math.abs(ar(poly)) : 0;
      };
      for (const list of buckets.values()) {
        list.sort((a, b) => a.d - b.d);
        for (let i = 0; i < list.length; i++) {
          for (let j = i + 1; j < list.length && list[j].d - list[i].d < 0.025; j++) {
            const A = list[i], B = list[j];
            if (A.n.dot(B.n) < 0.9998) continue;
            if (A.key === B.key && A.sn.dot(B.sn) > 0.9995) continue;
            const ov = area2(A, B);
            if (ov > 0.02) fights.push(`${label}: ${A.name} × ${B.name} ${ov.toFixed(3)} in²`);
          }
        }
      }
      disposeRobotGroup(g);
    }
    const uniq = [...new Set(fights.map((f) => f.replace(/ \d+\.\d+ in²$/, '')))];
    check(`overlap/z-fight: no two faces of a built robot share a plane in different finishes (${builds.length} builds, ${triCount} triangles)`,
      uniq.length === 0, uniq.slice(0, 6).join('; '));
    check('overlap/z-fight: ...and the probe saw real geometry (else the check is vacuous)', triCount > 50_000, String(triCount));

    // ── (3) ──────────────────────────────────────────────────────────────────────────────────
    // THE TURRETS' REST POSE: every head vertex, against the mesh boxes of the intakes, the Box
    // Tube and the other turret — measured here off the vertices, not the grid `restTurretHeads`
    // samples. Built facing forward, a head was inside one of them on 876 of 1,947 turreted builds.
    const headIn = (g: THREE.Group): number => {
      g.updateMatrixWorld(true);
      let n = 0;
      const v = new THREE.Vector3();
      for (const h of g.userData.turretHeads as THREE.Group[]) {
        const boxes: THREE.Box3[] = [];
        for (const c of g.children) {
          if (c === h.parent || !(c.name === 'bb-turret' || c.name.endsWith(':tube') || c.name.startsWith('robot:intake:'))) continue;
          c.traverse((o) => { if ((o as THREE.Mesh).isMesh) boxes.push(new THREE.Box3().setFromObject(o).expandByScalar(-0.02)); });
        }
        h.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh) return;
          const pos = m.geometry.getAttribute('position');
          for (let i = 0; i < pos.count; i++) if (boxes.some((b) => b.containsPoint(v.fromBufferAttribute(pos as THREE.BufferAttribute, i).applyMatrix4(m.matrixWorld)))) n++;
        });
      }
      return n;
    };
    let rest = 0, ahead = 0, turreted = 0, parallel = 0;
    for (const kind of ['turret', 'twinturret'] as const)
      for (const mount of BB_MOUNT_POSITIONS)
        for (const im of ['front', 'back', 'side', 'frontback'] as const)
          for (const lift of [null, ...BB_MOUNT_POSITIONS.filter((m) => m !== 'center')]) {
            const g = buildRobotGroup(mk({ intakeMount: im, bbMech: { launcher: { kind, mount, hoodDeg: 45 }, lift: lift ? { kind: 'vslide', mount: lift } : null, intake: { kind: 'sweeper' } } }), 1, 'red', 'high');
            const heads = g.userData.turretHeads as THREE.Group[];
            turreted++;
            if (heads.length > 1 && heads[0].rotation.z === heads[1].rotation.z) parallel++;
            if (headIn(g)) rest++;
            for (const h of heads) h.rotation.z = 0;
            if (headIn(g)) ahead++;
            disposeRobotGroup(g);
          }
    check(`overlap/turret rest: a resting head stands in another assembly on at most 1 in 20 builds (${turreted} built)`, rest * 20 <= turreted, `${rest} at rest`);
    check('overlap/turret rest: ...where facing forward it stood in one on over a third', ahead * 3 > turreted && rest * 8 < ahead, `${rest} at rest vs ${ahead} forward`);
    check('overlap/turret rest: a double turret keeps its heads parallel whenever that is clear (most builds)', parallel * 4 > turreted, `${parallel} parallel`);
    const def = buildRobotGroup(coerceBiobuzzSpec(BB_DEFAULT_SPEC), 1, 'red', 'high');
    check('overlap/turret rest: the default build still rests facing forward',
      (def.userData.turretHeads as THREE.Group[]).every((h) => h.rotation.z === 0), String((def.userData.turretHeads as THREE.Group[]).map((h) => h.rotation.z)));
    disposeRobotGroup(def);
  } finally {
    if (!hadDoc) delete (globalThis as { document?: unknown }).document;
  }
}

/**
 * ⚠️ **THE HIGH CHASSIS: FORM AND FINISH, AND LOW IS TODAY'S ROBOT** (owner, 2026-10-10: "Make the
 * robots more high quality"). `renderRobots.ts`'s `ROBOT_LOD` lets the detail level (`low` on Low
 * and Medium, `high` on High, Ultra, Extreme and the fixed-High exports) break every chassis edge,
 * cut the outer side plates round the wheels and screw the top caps down. Pinned here:
 *  (1) LOW IS NOT HEAVIER — per build, Low's triangles, meshes and shadow casters are exactly the
 *      2026-10-09 counts (be3dc944), and no Low chassis part has a chamfer's corner facet;
 *  (2) THE BUDGET — High stays within +17,000 triangles, +10 meshes and +3 casters of its own
 *      2026-10-09 count, and the screws cast nothing;
 *  (3) THE OUTLINE — every chassis part's bounding box is the same on both levels, inside the
 *      frame and under the low body;
 *  (4) THE SIDE PLATE — every window is centred on a wheel `buildWheels` puts there, nothing cuts
 *      the sign land, webs ≥ 0.4, no cut under 0.45, over every drivetrain and size;
 *  (5) THE SCREWS — on a top-cap piece (clear of every other part: `robotReviewFixChecks`);
 *  (6) THE CACHE — bounded over builder-style rebuilds, and a live group's buffers are never freed.
 */
function robotDetailChecks(check: Check): void {
  const hadDoc = 'document' in globalThis;
  const stubCtx = new Proxy({}, { get: () => () => ({ addColorStop(): void {}, width: 10 }) });
  if (!hadDoc) (globalThis as { document?: unknown }).document = { createElement: () => ({ width: 0, height: 0, getContext: () => stubCtx, style: {} }) };
  try {
    const mk = (extra: Record<string, unknown>): RobotSpec => coerceBiobuzzSpec({ ...BB_DEFAULT_SPEC, ...extra } as RobotSpec);
    // the bay (`robot:<id>:bay:*`, 2026-10-11) is counted apart: it has a budget of its own below
    const count = (g: THREE.Object3D): { tris: number; meshes: number; casters: number; bay: { tris: number; meshes: number; casters: number } } => {
      let tris = 0;
      let meshes = 0;
      let casters = 0;
      const bay = { tris: 0, meshes: 0, casters: 0 };
      g.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const n = (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3;
        if (/:bay:/.test(m.name)) {
          bay.meshes++;
          if (m.castShadow) bay.casters++;
          bay.tris += n;
          return;
        }
        meshes++;
        if (m.castShadow) casters++;
        tris += n;
      });
      bay.tris = Math.round(bay.tris);
      return { tris: Math.round(tris), meshes, casters, bay };
    };
    // ── (1) + (2): the counts measured at be3dc944, before any of this existed — [low, high], each
    // [triangles, meshes, casters]. LOW RE-PINNED 2026-11-04, when the outer side plate's round cuts
    // went to every tier (the owner ruled one pocketing for all of them): 9 builds got CHEAPER
    // (−56 to −264 triangles: the cut plate stops under the deck, and its circles replace the even
    // row) and the two 18-in ones +16. Meshes and casters did not move. The High column stays the
    // be3dc944 measure the budget below is counted from.
    type Row = [string, RobotSpec, [number, number, number], [number, number, number]];
    const AT: Record<string, [[number, number, number], [number, number, number]]> = {
      Pollinator: [[10672, 39, 37], [22416, 39, 37]],
      Forager: [[5256, 39, 37], [20216, 39, 37]],
      Skimmer: [[17480, 53, 51], [28080, 53, 51]],
      Sniper: [[10588, 63, 61], [17284, 63, 61]],
      StarterBot: [[8552, 43, 41], [18464, 43, 41]],
    };
    const PINNED: Row[] = [
      ...[...BB_PRESETS, ...BB_STARTER_BOTS].map((s): Row => [s.name, coerceBiobuzzSpec(s as RobotSpec), ...(AT[s.name] ?? [[0, 0, 0], [0, 0, 0]])]),
      ['tank+fixed+siderollers', mk({ drivetrain: 'tank', bbMech: { launcher: { kind: 'fixed', mount: 'back', hoodDeg: 45 }, lift: null, intake: { kind: 'siderollers' } } }), [9264, 55, 53], [19176, 55, 53]],
      ['mec+turret+tube', mk({ bbMech: { launcher: { kind: 'turret', mount: 'center', hoodDeg: 45 }, lift: { kind: 'vslide', mount: 'back' }, intake: { kind: 'sweeper' } } }), [11492, 51, 49], [23236, 51, 49]],
      ['ramp+dumper+tube', mk({ bbMech: { launcher: { kind: 'dumper', mount: 'back', hoodDeg: 45 }, lift: { kind: 'vslide', mount: 'left' }, intake: { kind: 'ramp' } } }), [5440, 44, 42], [17184, 44, 42]],
      ['13.5x14.5 tank', mk({ length: 13.5, width: 14.5, drivetrain: 'tank' }), [9096, 43, 41], [18800, 43, 41]],
      ['18x18 xdrive', mk({ length: 18, width: 18, drivetrain: 'xdrive' }), [11400, 39, 37], [21928, 39, 37]],
      ['18x18 butterfly', mk({ length: 18, width: 18, drivetrain: 'butterfly' }), [11688, 47, 45], [29792, 47, 45]],
    ];
    check('robot/lod: the pinned table covers every preset and starter bot (else a new one went unmeasured)', PINNED.every((p) => p[2][0] > 0), PINNED.filter((p) => !p[2][0]).map((p) => p[0]).join(', '));
    // the chassis meshes, by name: what the High chassis changes
    const CHASSIS = /^robot:(frame:(skin|rails)|\d+:(endplate|front:bar|front:arrow|rear:bar))/;
    const corners = (g: THREE.Object3D): number => {
      let n = 0;
      const a = new THREE.Vector3();
      const b = new THREE.Vector3();
      const c = new THREE.Vector3();
      g.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !CHASSIS.test(m.name)) return;
        const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute;
        const idx = m.geometry.index;
        const cnt = idx ? idx.count : pos.count;
        for (let t = 0; t < cnt; t += 3) {
          a.fromBufferAttribute(pos, idx ? idx.getX(t) : t);
          b.fromBufferAttribute(pos, idx ? idx.getX(t + 1) : t + 1);
          c.fromBufferAttribute(pos, idx ? idx.getX(t + 2) : t + 2);
          const nn = b.clone().sub(a).cross(c.clone().sub(a));
          if (nn.lengthSq() < 1e-12) continue;
          nn.normalize();
          // a chamfered box's corner facet (or a bevelled extrusion's) leans on all three axes
          if (Math.abs(nn.x) > 0.3 && Math.abs(nn.y) > 0.3 && Math.abs(nn.z) > 0.3) n++;
        }
      });
      return n;
    };
    const boxes = (g: THREE.Object3D): Map<string, THREE.Box3> => {
      g.updateMatrixWorld(true);
      const out = new Map<string, THREE.Box3>();
      g.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && CHASSIS.test(o.name)) out.set(o.name, new THREE.Box3().setFromObject(o));
      });
      return out;
    };
    const lowBad: string[] = [];
    const highBad: string[] = [];
    const outline: string[] = [];
    const outside: string[] = [];
    const lines: string[] = [];
    let lowCorners = 0;
    let highCorners = 0;
    let worst = 0;
    let screwsCast = 0;
    let screwMeshes = 0;
    const bayBad: string[] = [];
    const bayLines: string[] = [];
    for (const [name, spec, lo, hi] of PINNED) {
      const gl = buildRobotGroup(spec, 1, 'red', 'low');
      const gh = buildRobotGroup(spec, 1, 'red', 'high');
      const cl = count(gl);
      const ch = count(gh);
      if (cl.tris !== lo[0] || cl.meshes !== lo[1] || cl.casters !== lo[2] || cl.bay.meshes) lowBad.push(`${name} ${cl.tris}/${cl.meshes}/${cl.casters} vs ${lo.join('/')}, ${cl.bay.meshes} bay meshes`);
      if (ch.bay.tris > 4000 || ch.bay.meshes > 7 || ch.bay.casters) bayBad.push(`${name} ${ch.bay.tris}/${ch.bay.meshes}/${ch.bay.casters}`);
      bayLines.push(`${name} ${ch.bay.tris}/${ch.bay.meshes}`);
      if (ch.tris > hi[0] + 17_000 || ch.meshes > hi[1] + 10 || ch.casters > hi[2] + 3) highBad.push(`${name} ${ch.tris}/${ch.meshes}/${ch.casters} vs ${hi.join('/')}`);
      worst = Math.max(worst, ch.tris - hi[0]);
      lines.push(`${name} +${ch.tris - hi[0]} tris +${ch.meshes - hi[1]} meshes`);
      lowCorners += corners(gl);
      highCorners += corners(gh);
      const bl = boxes(gl);
      const bh = boxes(gh);
      for (const [n, b] of bh) {
        const l = bl.get(n);
        // the same box — except the structure, whose inner plates stop under the deck on High
        // (`buildFrame`): there the High box sits inside the Low one
        const same = !!l && l.min.distanceTo(b.min) <= 1e-4 && l.max.distanceTo(b.max) <= 1e-4;
        const inside = !!l && l.clone().expandByScalar(1e-4).containsBox(b);
        if (n === 'robot:frame:rails' ? !inside : !same) outline.push(`${name}: ${n}`);
        // the end bars stand above the low body by design (the 2026-09-22 ruling); nothing else does
        const top = /bar|arrow/.test(n) ? BB_DECK_Z + BB_END_BAR_H : BB3_CHASSIS_TOP_Z;
        const hl = spec.length / 2;
        const hw = spec.width / 2;
        if (b.min.x < -hl - 1e-6 || b.max.x > hl + 1e-6 || b.min.y < -hw - 1e-6 || b.max.y > hw + 1e-6 || b.min.z < -1e-6 || b.max.z > top + 1e-6) outside.push(`${name}: ${n}`);
      }
      if (bl.size !== bh.size) outline.push(`${name}: ${bl.size} chassis meshes on Low, ${bh.size} on High`);
      gh.traverse((o) => {
        if (o.name !== 'robot:1:fasteners') return;
        screwMeshes++;
        if ((o as THREE.Mesh).castShadow) screwsCast++;
        const b = new THREE.Box3().setFromObject(o);
        if (b.min.x < -spec.length / 2 || b.max.x > spec.length / 2 || b.min.y < -spec.width / 2 || b.max.y > spec.width / 2 || b.max.z > BB3_CHASSIS_TOP_Z) outside.push(`${name}: screws`);
      });
      if (gl.getObjectByName('robot:1:fasteners')) outline.push(`${name}: screws on Low`);
      disposeRobotGroup(gl);
      disposeRobotGroup(gh);
    }
    check(`robot/lod: Low's cost is pinned — triangles, meshes and casters are the measured counts (re-pinned 2026-11-04) on all ${PINNED.length} builds`, lowBad.length === 0, lowBad.join('; '));
    check('robot/lod: ...and no Low chassis part has a broken edge (no facet leaning on all three axes)', lowCorners === 0, `${lowCorners} on Low, ${highCorners} on High`);
    check('robot/lod: ...while the High chassis does (else the checks around this one test nothing)', highCorners > 100, String(highCorners));
    check(`robot/budget: High stays within +17,000 triangles, +10 meshes, +3 casters per robot outside the bay (7,000, 2 and 1 before the kit) (worst +${worst})`, highBad.length === 0, highBad.join('; ') || lines.join(', '));
    check(
      'robot/budget: the bay (Stage 2, 2026-10-11) is at most 4,000 triangles and 7 meshes per robot, and none of it casts a shadow',
      bayBad.length === 0 && bayLines.length === PINNED.length,
      bayBad.join('; ') || bayLines.join(', '),
    );
    check('robot/budget: the cap screws are one mesh per robot and cast no shadow (a 0.3-in head is under a texel)', screwMeshes === PINNED.length && screwsCast === 0, `${screwMeshes} meshes, ${screwsCast} casting`);
    check('robot/footprint: every chassis part has the same bounding box on both levels (the structure inside it), and Low has no screws — a break only removes material', outline.length === 0, outline.slice(0, 6).join('; '));
    check('robot/footprint: ...inside the frame and under the low body (the end bars to their own ruled height)', outside.length === 0, outside.slice(0, 6).join('; '));

    // ── (4) THE SIDE PLATE — round cuts only, the same on every tier (2026-11-04) ─────────────
    {
      const bad: string[] = [];
      let windows = 0;
      let holes = 0;
      let builds = 0;
      let defaultWindows = 0;
      const EPS = 1e-6;
      type Circ = { u: number; v: number; r: number };
      const gap = (a: Circ, b: Circ): number => Math.hypot(a.u - b.u, a.v - b.v) - a.r - b.r;
      for (const dt of ['mecanum', 'tank', 'swerve', 'xdrive', 'butterfly'] as const) {
        for (const L of [13.5, 15, 16.5, 18]) {
          for (const W of [14.5, 16, 18]) {
            const spec = mk({ drivetrain: dt, length: L, width: W });
            const tag = `${dt} ${spec.length}x${spec.width}`;
            builds++;
            const hl = spec.length / 2;
            const cut = bbSidePlateCut(spec);
            if (dt === 'mecanum' && spec.length === 15) defaultWindows = cut.windows.length;
            windows += cut.windows.length;
            holes += cut.holes.length;
            if (Math.abs(cut.h - BB_SIDE_PLATE_CUT_H) > EPS) bad.push(`${tag}: plate height ${cut.h}`);
            // centred on a real wheel: the built drivetrain's own nodes, at its own radius
            const wh = buildWheels(spec);
            const axles: { x: number; r: number }[] =
              dt === 'swerve' ? wh.pods.map((p, i) => ({ x: p.position.x, r: wh.spin[i].r })) : wh.spin.map((w) => ({ x: w.node.position.x, r: w.r }));
            for (const w of cut.windows) {
              if (!axles.some((a) => Math.abs(a.x - w.u) < EPS && Math.abs(a.r - w.v) < EPS)) bad.push(`${tag}: window at u ${w.u.toFixed(3)} v ${w.v.toFixed(3)} is on no wheel`);
              if (w.r < BB_PLATE_MIN_CUT - EPS) bad.push(`${tag}: window r ${w.r}`);
              if (Math.abs(w.u) - w.r < BB_SIGN_LAND_HALF - EPS) bad.push(`${tag}: a window cuts the sign land`);
              if (Math.abs(w.u) + w.r > hl - BB_PLATE_WEB + EPS || w.v - w.r < 0.35 - EPS || w.v + w.r > cut.h - BB_PLATE_BAND + EPS) bad.push(`${tag}: a window past an edge band`);
            }
            for (const p of cut.holes) {
              if (2 * p.r < BB_PLATE_HOLE_MIN_D - EPS || p.r > BB_PLATE_HOLE_MAX_R + EPS) bad.push(`${tag}: hole ${(2 * p.r).toFixed(2)} across`);
              if (Math.abs(p.u) - p.r < BB_SIGN_LAND_HALF - EPS) bad.push(`${tag}: a hole cuts the sign land`);
              if (Math.abs(p.u) + p.r > hl - BB_PLATE_BAND + EPS || p.v - p.r < BB_PLATE_BAND - EPS || p.v + p.r > cut.h - BB_PLATE_BAND + EPS) bad.push(`${tag}: a hole in a solid band`);
            }
            const all: Circ[] = [...cut.windows, ...cut.holes];
            all.forEach((a, i) =>
              all.slice(i + 1).forEach((b) => {
                if (gap(a, b) < BB_PLATE_WEB - EPS) bad.push(`${tag}: two cuts closer than a web`);
              }),
            );
            if (cut.holes.filter((p) => p.u > 0).length > 4) bad.push(`${tag}: ${cut.holes.length} holes`);
            // ONE ROW: every lightening hole on one centre line, so no layout can stack into a grid
            if (new Set(cut.holes.map((p) => p.v.toFixed(6))).size > 1) bad.push(`${tag}: lightening holes on more than one row`);
            // mirror-symmetric, like every drivetrain's wheels
            const key = (q: number[]): string => q.map((v) => v.toFixed(6)).join(',');
            const hk = new Set(cut.holes.map((p) => key([p.u, p.v, p.r])));
            if (!cut.holes.every((p) => hk.has(key([-p.u, p.v, p.r])))) bad.push(`${tag}: the holes are not mirrored`);
          }
        }
      }
      check(
        `robot/sideplate: every window on a wheel, the sign land solid, webs ≥ ${BB_PLATE_WEB}, no cut under ${BB_PLATE_MIN_CUT} (${builds} builds, ${windows} windows, ${holes} holes)`,
        bad.length === 0,
        [...new Set(bad)].slice(0, 6).join('; '),
      );
      check('robot/sideplate: ...and the default 15-in mecanum has its two bearing windows', defaultWindows === 2 && windows > 60 && holes > 60, `${defaultWindows} on the default; ${windows} windows, ${holes} holes`);
      // every plate stops at the deck's underside, so no square plate corner stands through a
      // broken deck edge
      check(
        "robot/sideplate: the plate's top is the deck's underside",
        Math.abs(BB_SIDE_PLATE_CUT_H - (BB_DECK_Z - 0.26)) < 1e-9 && bbSidePlateCut(mk({})).h === BB_SIDE_PLATE_CUT_H,
        String(BB_SIDE_PLATE_CUT_H),
      );

      /**
       * ⚠️ NO TIER BUILDS A GRID (owner, 2026-11-04: "The drivetrain plate pocketing is different for
       * different graphics settings. Just default to the circular pocketing only. The grid one is
       * unrealistic and looks weird."). High used to cut ROUNDED-RECTANGLE pockets stacked two high
       * while Low cut an even row of holes. Held two ways, at every graphics tier through the
       * detail level it resolves to: (a) every cut the shape is given is a circle, and the SAME
       * circles on every tier; (b) the BUILT outer face — every vertex of the skin on the plate's
       * outer plane, away from the outline, lies on one of those circles (a pocket's corners
       * would not).
       */
      const tierBad: string[] = [];
      let faceVerts = 0;
      const refFits = new Map<string, string>();
      const fit = (loop: [number, number][]): Circ => {
        const cu = loop.reduce((s, q) => s + q[0], 0) / loop.length;
        const cv = loop.reduce((s, q) => s + q[1], 0) / loop.length;
        return { u: cu, v: cv, r: loop.reduce((s, q) => s + Math.hypot(q[0] - cu, q[1] - cv), 0) / loop.length };
      };
      const specs = [mk({}), mk({ length: 18, width: 18 }), mk({ drivetrain: 'swerve', length: 16.5 }), mk({ drivetrain: 'butterfly', length: 18 }), mk({ drivetrain: 'xdrive', length: 13.5 })];
      for (const tier of GFX_TIERS) {
        const detail = bbWheelDetail(GFX_PRESETS[tier], tier);
        for (const spec of specs) {
          const tag = `${tier} ${spec.drivetrain} ${spec.length}`;
          const loops = bbSidePlateHoleLoops(spec, detail);
          const circles = loops.map(fit);
          loops.forEach((loop, i) => {
            const c = circles[i];
            if (loop.length < 8 || loop.some((q) => Math.abs(Math.hypot(q[0] - c.u, q[1] - c.v) - c.r) > 1e-6)) tierBad.push(`${tag}: cut ${i} is not a circle`);
          });
          const sig = circles.map((c) => [c.u, c.v, c.r].map((v) => v.toFixed(3)).join(':')).join(',');
          const ref = refFits.get(`${spec.drivetrain}|${spec.length}`);
          if (ref === undefined) refFits.set(`${spec.drivetrain}|${spec.length}`, sig);
          else if (ref !== sig) tierBad.push(`${tag}: a different set of cuts from another tier`);
          // (b) the built face
          const g = buildRobotGroup(spec, 1, 'red', detail);
          g.updateMatrixWorld(true);
          const skin = g.getObjectByName('robot:frame:skin') as THREE.Mesh | undefined;
          if (!skin) {
            tierBad.push(`${tag}: no skin mesh`);
            disposeRobotGroup(g);
            continue;
          }
          const pos = skin.geometry.getAttribute('position') as THREE.BufferAttribute;
          const hl = spec.length / 2;
          const hw = spec.width / 2;
          const h = BB_SIDE_PLATE_CUT_H;
          const vtx = new THREE.Vector3();
          for (let i = 0; i < pos.count; i++) {
            vtx.fromBufferAttribute(pos, i).applyMatrix4(skin.matrixWorld);
            if (Math.abs(Math.abs(vtx.y) - hw) > 1e-4) continue;
            const u = vtx.x;
            const v = vtx.z;
            // the outline and its rounded corners, which every plate has
            if (Math.abs(u) > hl - 0.05 || v < 0.05 || v > h - 0.05) continue;
            if (Math.abs(u) > hl - 0.65 && (v < 0.65 || v > h - 0.2)) continue;
            faceVerts++;
            // on a cut's edge: the face loop sits a break (≤ 0.03) outside the cut on a broken edge
            if (!circles.some((c) => Math.abs(Math.hypot(u - c.u, v - c.v) - c.r) < 0.06)) {
              tierBad.push(`${tag}: a face vertex at u ${u.toFixed(2)} v ${v.toFixed(2)} on no round cut`);
              break;
            }
          }
          disposeRobotGroup(g);
        }
      }
      check(
        `robot/sideplate: NO TIER BUILDS A GRID — every cut is a circle, the same circles on all ${GFX_TIERS.length} tiers, and the built face has no corner off them (${faceVerts} face vertices)`,
        tierBad.length === 0 && faceVerts > 200,
        [...new Set(tierBad)].slice(0, 6).join('; '),
      );
    }

    // ── (5) THE SCREWS ──────────────────────────────────────────────────────────────────────
    {
      const specs: RobotSpec[] = [];
      for (const kind of BB_SCORE_MODES)
        for (const mount of BB_MOUNT_POSITIONS)
          for (const lift of [null, ...BB_MOUNT_POSITIONS.filter((m) => m !== 'center')])
            specs.push(mk({ bbMech: { launcher: { kind, mount, hoodDeg: 45 }, lift: lift ? { kind: 'vslide', mount: lift } : null, intake: { kind: 'sweeper' } } }));
      for (const w of [11, 18]) specs.push(mk({ length: w, width: w }));
      let screws = 0;
      let off = 0;
      for (const spec of specs) {
        const segs = bbTopCapSegments(spec);
        for (const p of bbCapFasteners(spec)) {
          screws++;
          const sy = p.y > 0 ? 1 : -1;
          const [y0, y1] = bbTopCapBand(spec, sy);
          if (p.y < y0 || p.y > y1 || !segs[sy > 0 ? 0 : 1].some((g) => p.x >= g.a0 + 0.4 - 1e-6 && p.x <= g.a1 - 0.4 + 1e-6)) off++;
        }
      }
      check(`robot/fasteners: every cap screw sits on a top-cap piece, 0.4 in from its ends (${specs.length} builds, ${screws} screws)`, off === 0 && screws > specs.length * 4, `${off} off a cap`);
      // whether a head stands in another part is tested on the BUILT triangles, over every intake
      // kind and mount, in `robotReviewFixChecks`: tested here against the keep-outs that placed
      // them, it passed while 419 of 600 random High builds had a head inside an intake arm
    }

    // ── (6) THE CACHE ───────────────────────────────────────────────────────────────────────
    {
      const live = buildRobotGroup(mk({}), 1, 'red', 'high');
      let freed = 0;
      const seen = new Set<THREE.BufferGeometry>();
      live.traverse((o) => {
        const g = (o as THREE.Mesh).geometry;
        if (g && !seen.has(g)) {
          seen.add(g);
          g.addEventListener('dispose', () => freed++);
        }
      });
      const before = bbFrameCacheStats();
      const dts = ['mecanum', 'tank', 'swerve', 'xdrive', 'butterfly'] as const;
      const launchers = [
        { kind: 'turret', mount: 'center' },
        { kind: 'turret', mount: 'front' },
        { kind: 'dumper', mount: 'back' },
        { kind: 'fixed', mount: 'back' },
      ] as const;
      for (let i = 0; i < 60; i++) {
        // a builder session: length and width drags, mechanism and drivetrain picks
        const spec = mk({
          length: 13.5 + ((i * 7) % 46) / 10,
          width: 14.5 + ((i * 3) % 36) / 10,
          drivetrain: dts[i % 5],
          bbMech: { launcher: { ...launchers[i % 4], hoodDeg: 45 }, lift: i % 3 ? null : { kind: 'vslide', mount: 'back' }, intake: { kind: i % 2 ? 'sweeper' : 'siderollers' } },
        });
        disposeRobotGroup(buildRobotGroup(spec, 1, 'red', i % 4 ? 'high' : 'low'));
      }
      const after = bbFrameCacheStats();
      check(
        'robot/cache: 60 builder-style rebuilds leave at most 96 unheld entries in the merge cache (it was unbounded: 200 rebuilds added 789 entries, 10.1 MB of positions at High, 25.5 MB with the High chassis)',
        after.entries - after.held <= 96,
        `${before.entries} → ${after.entries} entries (${after.held} held), ${(before.bytes / 1e6).toFixed(2)} → ${(after.bytes / 1e6).toFixed(2)} MB`,
      );
      check('robot/cache: ...and not one buffer a live group still uses was freed', freed === 0, `${freed} freed`);
      // the same layout shares one buffer; a different layout never does
      const a = buildRobotGroup(mk({}), 2, 'red', 'high');
      const b = buildRobotGroup(mk({}), 3, 'blue', 'high');
      const c = buildRobotGroup(mk({ length: 16 }), 4, 'red', 'high');
      const d = buildRobotGroup(mk({ drivetrain: 'tank' }), 5, 'red', 'high');
      const e = buildRobotGroup(mk({}), 6, 'red', 'low');
      const skin = (g: THREE.Group): THREE.BufferGeometry => (g.getObjectByName('robot:frame:skin') as THREE.Mesh).geometry;
      check(
        'robot/cache: two robots on one build share the High chassis buffer; a longer one, another drivetrain or the Low level does not',
        skin(a) === skin(b) && skin(a) === skin(live) && skin(a) !== skin(c) && skin(a) !== skin(d) && skin(a) !== skin(e),
      );
      for (const g of [a, b, c, d, e, live]) disposeRobotGroup(g);
    }

    // ── SOURCE: the preview is still the one generator, at the device's own level ─────────────
    {
      const pv = readFileSync(join(root, 'src', 'games', 'biobuzz', 'scene', 'renderPreview.ts'), 'utf8');
      check(
        "robot/preview: the builder preview builds with `buildRobotGroup` at the device's own level, so it shows the High chassis on High",
        pv.includes('group = buildRobotGroup(spec, 1, alliance, builtWheelDetail);'),
      );
    }
  } finally {
    if (!hadDoc) delete (globalThis as { document?: unknown }).document;
  }
}

/**
 * ⚠️ **THE MECHANISMS ON HIGH** (2026-10-10, the same `ROBOT_LOD` level as the chassis). High breaks
 * the edges of the turret plate, the shooter side plates, the hood, the feed throat, the fixed
 * shooter's riser, the Box Tube's base plates and the swerve pods' fork and top plates; turns the
 * turret ring as a lathe with broken top edges and smooth normals round its rim; and gives the
 * round parts (flywheel, its hub and spacers, the braces, motor, shafts, pulleys, the pods' ring,
 * kingpin and pulleys, the dumper's shaft) more steps round. Pinned here:
 *  (1) THE OUTLINE — every mechanism part's box on High is Low's to within 0.06: grown by at most
 *      the true radius a 14-gon fell short of, or cut by at most a break where the extreme was a
 *      corner (a rotated box's — the intake arm's diagonal loses 0.012);
 *  (2) THE SIDE PLATE — High draws the profile's corners only, and the outline is the same convex
 *      polygon (equal area) at under a tenth of Low's triangles;
 *  (3) THE RING — its wall normals point straight out (smooth round the rim) and its top edges
 *      are broken, while Low's extrusion has the same 48 points round the rim;
 *  (4) THE KEYS — built High first, a Low head still gets Low's buffers.
 */
/**
 * ⚠️ **THE BAY: WHAT AN OPEN END SHOWS UNDER THE DECK** (2026-10-11, owner: "Make the robots more high
 * quality"; Stage 2 of the robot plan). On High a build carries its drive motors (goBILDA 5203),
 * a REV Control Hub with an Expansion Hub on it and the REV slim battery (`bbBayLayout`), and the
 * shooter's motor is a 5203 profile in the can's own envelope. Pinned here:
 *  (1) THE LAYOUT, pure numbers over 540 builds: every item inside the frame, under the deck and on
 *      or over the pan; no item inside an obstacle under the deck (`bbUnderDeckObstacles`); two
 *      assemblies ≥ 0.05 apart; placement rates per drivetrain;
 *  (2) THE MESHES, built, on 12 robots: no other part's triangle reaches into a bay item (its box
 *      shrunk 0.02), every bay vertex is inside its own item, none of it casts, every mesh is
 *      tagged and enclosed;
 *  (3) THE PLATE: a motor's face and a mount's standoffs land on solid inner plate (High's plate
 *      leaves its lightening holes out there — `bbInnerPlateLands`);
 *  (4) THE SHOOTER'S MOTOR keeps its box to 1e-6 on every head;
 *  (5) THE PHYSICAL TWIN of a bay part is occluded from the room, and a part sharing its base
 *      material elsewhere is not.
 */
function robotBayChecks(check: Check): void {
  const hadDoc = 'document' in globalThis;
  const stubCtx = new Proxy({}, { get: () => () => ({ addColorStop(): void {}, width: 10 }) });
  if (!hadDoc) (globalThis as { document?: unknown }).document = { createElement: () => ({ width: 0, height: 0, getContext: () => stubCtx, style: {} }) };
  try {
    const mk = (extra: Record<string, unknown>): RobotSpec => coerceBiobuzzSpec({ ...BB_DEFAULT_SPEC, ...extra } as RobotSpec);
    const extents = (s: BbBayShape): [number, number] => {
      if (s.r !== undefined) return [s.r, s.r];
      const c = Math.abs(Math.cos(s.a));
      const n = Math.abs(Math.sin(s.a));
      return [s.hx * c + s.hy * n, s.hx * n + s.hy * c];
    };
    type P3 = [number, number, number];
    /** a point's distance to a shape, written here rather than borrowed from the router */
    const shapeDist = (s: BbBayShape, q: readonly number[]): number => {
      const dx = q[0] - s.cx;
      const dy = q[1] - s.cy;
      const dz = Math.max(0, s.z0 - q[2], q[2] - s.z1);
      if (s.r !== undefined) return Math.hypot(Math.max(0, Math.hypot(dx, dy) - s.r), dz);
      const lx = dx * Math.cos(-s.a) - dy * Math.sin(-s.a);
      const ly = dx * Math.sin(-s.a) + dy * Math.cos(-s.a);
      return Math.hypot(Math.max(0, Math.abs(lx) - s.hx), Math.max(0, Math.abs(ly) - s.hy), dz);
    };
    /** the closest two segments come (clamped closest points, the textbook form; scalar, it runs
     *  ~1.4 M times in the sweep) */
    const segDist = (p1: readonly number[], q1: readonly number[], p2: readonly number[], q2: readonly number[]): number => {
      const d1x = q1[0] - p1[0], d1y = q1[1] - p1[1], d1z = q1[2] - p1[2];
      const d2x = q2[0] - p2[0], d2y = q2[1] - p2[1], d2z = q2[2] - p2[2];
      const rx = p1[0] - p2[0], ry = p1[1] - p2[1], rz = p1[2] - p2[2];
      const a = d1x * d1x + d1y * d1y + d1z * d1z;
      const e = d2x * d2x + d2y * d2y + d2z * d2z;
      const f = d2x * rx + d2y * ry + d2z * rz;
      const c = d1x * rx + d1y * ry + d1z * rz;
      const b = d1x * d2x + d1y * d2y + d1z * d2z;
      const den = a * e - b * b;
      let sc = den > 1e-12 ? Math.min(1, Math.max(0, (b * f - c * e) / den)) : 0;
      let tc = e > 1e-12 ? (b * sc + f) / e : 0;
      if (tc < 0) {
        tc = 0;
        sc = a > 1e-12 ? Math.min(1, Math.max(0, -c / a)) : 0;
      } else if (tc > 1) {
        tc = 1;
        sc = a > 1e-12 ? Math.min(1, Math.max(0, (b - c) / a)) : 0;
      }
      return Math.hypot(rx + d1x * sc - d2x * tc, ry + d1y * sc - d2y * tc, rz + d1z * sc - d2z * tc);
    };
    /** points along a polyline at most `step` apart */
    const dense = (pts: readonly P3[], step: number): P3[] => {
      const out: P3[] = [pts[0]];
      for (let i = 1; i < pts.length; i++) {
        const n = Math.max(1, Math.ceil(Math.hypot(...[0, 1, 2].map((k) => pts[i][k] - pts[i - 1][k])) / step));
        for (let j = 1; j <= n; j++) out.push([0, 1, 2].map((k) => pts[i - 1][k] + ((pts[i][k] - pts[i - 1][k]) * j) / n) as P3);
      }
      return out;
    };

    // ── (1) THE LAYOUT ──────────────────────────────────────────────────────────────────────
    {
      const bad: string[] = [];
      const rate: Record<string, { n: number; motors: number; hubs: number; stack: number; battery: number; wired: number }> = {};
      const leadBad: string[] = [];
      let leadCount = 0;
      let builds = 0;
      let shown = 0;
      for (const dt of ['mecanum', 'tank', 'swerve', 'xdrive', 'butterfly'] as const) {
        for (const L of [13.5, 15, 16.5, 18]) {
          for (const W of [14.5, 16, 18]) {
            for (const im of ['front', 'side', 'frontback'] as const) {
              for (const kind of ['sweeper', 'siderollers', 'ramp'] as const) {
                const spec = mk({ drivetrain: dt, length: L, width: W, intakeMount: im, bbMech: { launcher: { kind: 'turret', mount: 'center', hoodDeg: 45 }, lift: null, intake: { kind } } });
                const tag = `${dt} ${spec.length}x${spec.width} ${im} ${kind}`;
                builds++;
                if (bbBayShown(spec)) shown++;
                const lay = bbBayLayout(spec);
                const r = (rate[dt] ??= { n: 0, motors: 0, hubs: 0, stack: 0, battery: 0, wired: 0 });
                r.n++;
                if (lay.motors.length) r.motors++;
                if (lay.hubs.length) r.hubs++;
                if (lay.hubs.length > 1) r.stack++;
                if (lay.battery) r.battery++;
                if (lay.motors.length !== 0 && lay.motors.length !== 4) bad.push(`${tag}: ${lay.motors.length} motors`);
                const hl = spec.length / 2;
                const hw = spec.width / 2;
                const shapes = bbBayShapes(spec, lay);
                const obstacles = bbUnderDeckObstacles(spec);
                for (const { what, s } of shapes) {
                  const [ex, ey] = extents(s);
                  if (Math.abs(s.cx) + ex > hl - 0.22 + 1e-6 || Math.abs(s.cy) + ey > hw - 0.22 + 1e-6 || s.z0 < BB_BAY_FLOOR - 1e-6 || s.z1 > BB_BAY_CEILING + 1e-6) bad.push(`${tag}: ${what} outside the bay`);
                  for (const o of obstacles) if (bbBayHit(s, o, -1e-6)) bad.push(`${tag}: ${what} inside ${o.what}`);
                }
                shapes.forEach((a, i) =>
                  shapes.slice(i + 1).forEach((b) => {
                    if (a.what !== b.what && bbBayHit(a.s, b.s, 0.05)) bad.push(`${tag}: ${a.what} within 0.05 of ${b.what}`);
                  }),
                );
                // THE LEADS: all or none; each from inside its motor's encoder cover to inside a
                // port strip, off the pan, clear of every part (its own motor where it leaves the
                // cover and the hub inside its port excepted) and of every other lead
                if (lay.wires.length && lay.wires.length !== lay.motors.length) leadBad.push(`${tag}: ${lay.wires.length} of ${lay.motors.length} leads`);
                if (lay.motors.length && lay.wires.length === lay.motors.length) r.wired++;
                const parts = [...shapes, ...obstacles.filter((o) => o.what !== 'pan').map((s) => ({ what: s.what ?? '', s }))].map((p) => {
                  const [ex, ey] = extents(p.s);
                  return { ...p, x0: p.s.cx - ex, x1: p.s.cx + ex, y0: p.s.cy - ey, y1: p.s.cy + ey };
                });
                const T = BAY_WIRE_R + BAY_WIRE_CLEAR - 1e-6;
                lay.wires.forEach((w, i) => {
                  leadCount++;
                  const m = lay.motors[w.motor];
                  const start = w.pts[0];
                  const end = w.pts[w.pts.length - 1];
                  // the start: inside the cover, its ring too
                  const t = (start[0] - m.x) * m.ux + (start[1] - m.y) * m.uy;
                  const off = Math.hypot(start[0] - m.x - t * m.ux, start[1] - m.y - t * m.uy, start[2] - m.z);
                  if (t < BB_DRIVE_MOTOR.len - BB_DRIVE_MOTOR.encL + BAY_WIRE_R || t > BB_DRIVE_MOTOR.len - BAY_WIRE_R || Math.hypot(off, BAY_WIRE_R) > BB_DRIVE_MOTOR.encR) leadBad.push(`${tag}: lead ${w.motor} starts outside its cover`);
                  // the end: inside a port strip on the Control Hub's long side
                  const hub = lay.hubs[0];
                  const along = hub.hx > hub.hy;
                  const hS = along ? hub.hy : hub.hx;
                  const hL = along ? hub.hx : hub.hy;
                  const n = along ? end[1] - hub.cy : end[0] - hub.cx;
                  const u = along ? end[0] - hub.cx : end[1] - hub.cy;
                  const P = BB_HUB_PORT_STRIP;
                  const zs = hub.z0 + hub.h - P.drop;
                  if (Math.abs(n) < hS + P.proud - P.t + 1e-6 || Math.abs(n) > hS + P.proud - 1e-6 || Math.abs(u) > hL - P.inset - BAY_WIRE_R || Math.abs(end[2] - zs) > P.h / 2 - BAY_WIRE_R) leadBad.push(`${tag}: lead ${w.motor} ends outside a port`);
                  // only the parts near this lead at all, then every 0.02 in along it
                  const lo = [0, 1, 2].map((k) => Math.min(...w.pts.map((q) => q[k])) - T);
                  const hi = [0, 1, 2].map((k) => Math.max(...w.pts.map((q) => q[k])) + T);
                  const near = parts.filter((p) => p.x1 >= lo[0] && p.x0 <= hi[0] && p.y1 >= lo[1] && p.y0 <= hi[1] && p.s.z1 >= lo[2] && p.s.z0 <= hi[2]);
                  for (const q of dense(w.pts, 0.02)) {
                    if (q[2] - BAY_WIRE_R < BB_BAY_FLOOR - 1e-6) leadBad.push(`${tag}: lead ${w.motor} into the pan`);
                    const nearStart = Math.hypot(q[0] - start[0], q[1] - start[1]) < BAY_WIRE_OWN;
                    const nearEnd = Math.hypot(q[0] - end[0], q[1] - end[1], q[2] - end[2]) < BAY_WIRE_PORT_FREE;
                    for (const p of near) {
                      if (q[0] < p.x0 - T || q[0] > p.x1 + T || q[1] < p.y0 - T || q[1] > p.y1 + T || q[2] < p.s.z0 - T || q[2] > p.s.z1 + T) continue;
                      if ((nearStart && p.what === `motor${w.motor}`) || (nearEnd && p.what === 'hubs')) continue;
                      if (shapeDist(p.s, q) < T) leadBad.push(`${tag}: lead ${w.motor} within ${T.toFixed(2)} of ${p.what}`);
                    }
                  }
                  for (const o of lay.wires.slice(i + 1)) {
                    let d = Infinity;
                    for (let a = 1; a < w.pts.length; a++) for (let b = 1; b < o.pts.length; b++) d = Math.min(d, segDist(w.pts[a - 1], w.pts[a], o.pts[b - 1], o.pts[b]));
                    if (d < 2 * BAY_WIRE_R + BAY_WIRE_GAP - 1e-3) leadBad.push(`${tag}: leads ${w.motor} and ${o.motor} ${d.toFixed(3)} apart`);
                  }
                });
              }
            }
          }
        }
      }
      const all = Object.values(rate).reduce((t, r) => ({ n: t.n + r.n, hubs: t.hubs + r.hubs, battery: t.battery + r.battery }), { n: 0, hubs: 0, battery: 0 });
      const lines = Object.entries(rate).map(([dt, r]) => `${dt}: motors ${r.motors}/${r.n}, hubs ${r.hubs} (stacked ${r.stack}), battery ${r.battery}`).join('; ');
      check(
        `robot/bay: every item inside the frame, under the deck and over the pan, inside no obstacle, two assemblies ≥ 0.05 apart (${builds} builds, ${shown} with a bay to see)`,
        bad.length === 0 && shown > builds / 2,
        [...new Set(bad)].slice(0, 6).join('; ') || lines,
      );
      check(
        'robot/bay: the drive motors on every mecanum, tank, butterfly and swerve build, and on every X-drive 15 in long or more (shorter, the four meet in the middle and none is drawn)',
        ['mecanum', 'tank', 'butterfly', 'swerve'].every((dt) => rate[dt].motors === rate[dt].n) && rate.xdrive.motors * 3 >= rate.xdrive.n * 2 - 1e-9,
        lines,
      );
      check('robot/bay: a Control Hub on ≥ 95 % of builds and a battery on ≥ 90 %', all.hubs >= all.n * 0.95 && all.battery >= all.n * 0.9, `${all.hubs}/${all.n} hubs, ${all.battery}/${all.n} batteries`);
      const wiredLine = Object.entries(rate).map(([dt, r]) => `${dt} ${r.wired}/${r.motors}`).join(', ');
      check(
        `robot/bay leads: all or none, each from inside its motor's cover to inside a port, off the pan, ${BAY_WIRE_CLEAR} clear of every part and ${BAY_WIRE_GAP} of every other lead (${leadCount} leads)`,
        leadBad.length === 0 && leadCount > 1000,
        [...new Set(leadBad)].slice(0, 6).join('; ') || wiredLine,
      );
      check(
        'robot/bay leads: every driven mecanum, tank, butterfly and swerve build is wired, and ≥ 85 % of the driven X-drives (on the narrowest, one side of the hub is free)',
        ['mecanum', 'tank', 'butterfly', 'swerve'].every((dt) => rate[dt].wired === rate[dt].motors) && rate.xdrive.wired >= rate.xdrive.motors * 0.85,
        wiredLine,
      );
      // the X-drive ruling, measured: 15 in long fits, 14 does not
      check(
        'robot/bay: an X-drive 15 x 16 (the Skimmer) carries its four motors; a 14 x 16 carries none',
        bbBayLayout(mk({ drivetrain: 'xdrive', length: 15, width: 16 })).motors.length === 4 && bbBayLayout(mk({ drivetrain: 'xdrive', length: 14, width: 16 })).motors.length === 0,
      );
      check(
        'robot/bay: a chassis under 14.73 in wide staggers its motors onto belt drives; 15 in wide does not',
        bbBayLayout(mk({ width: 14.5 })).belts.length === 4 && bbBayLayout(mk({ width: 15 })).belts.length === 0,
      );
      check(
        'robot/bay: every build shows its bay, through the deck windows (a side intake on a channel drivetrain too)',
        (['mecanum', 'tank', 'swerve', 'xdrive', 'butterfly'] as const).every((drivetrain) => (['front', 'side'] as const).every((intakeMount) => bbBayShown(mk({ drivetrain, intakeMount })) && bbDeckWindows(mk({ drivetrain, intakeMount })).length > 0)),
      );
    }

    // ── (2) THE MESHES, BUILT ───────────────────────────────────────────────────────────────
    {
      const builds: [string, RobotSpec][] = [
        ...[...BB_PRESETS, ...BB_STARTER_BOTS.slice(0, 1)].map((s): [string, RobotSpec] => [s.name, coerceBiobuzzSpec(s as RobotSpec)]),
        ['tank 13.5x14.5', mk({ drivetrain: 'tank', length: 13.5, width: 14.5 })],
        ['xdrive 18x18', mk({ drivetrain: 'xdrive', length: 18, width: 18 })],
        ['xdrive 15x15', mk({ drivetrain: 'xdrive', length: 15, width: 15 })],
        ['butterfly 18x18', mk({ drivetrain: 'butterfly', length: 18, width: 18 })],
        ['mecanum 15x14.5 frontback', mk({ width: 14.5, intakeMount: 'frontback' })],
        ['swerve 18x15 side', mk({ drivetrain: 'swerve', length: 18, width: 15, intakeMount: 'side', bbMech: { launcher: { kind: 'fixed', mount: 'back', hoodDeg: 45 }, lift: null, intake: { kind: 'siderollers' } } })],
        ['tank ramp + tube', mk({ drivetrain: 'tank', bbMech: { launcher: { kind: 'dumper', mount: 'back', hoodDeg: 45 }, lift: { kind: 'vslide', mount: 'left' }, intake: { kind: 'ramp' } } })],
      ];
      type V3 = [number, number, number];
      const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
      const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      /** does a triangle (in the box's own centred frame) cross a box of half-extents `h`? (SAT, 13 axes) */
      const triBox = (v: V3[], h: V3): boolean => {
        const e = [sub(v[1], v[0]), sub(v[2], v[1]), sub(v[0], v[2])];
        const axes: V3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1], cross(e[0], e[1])];
        for (const f of e) for (const u of [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[]) axes.push(cross(u, f));
        for (const a of axes) {
          if (dot(a, a) < 1e-14) continue;
          const p = v.map((q) => dot(a, q));
          const r = h[0] * Math.abs(a[0]) + h[1] * Math.abs(a[1]) + h[2] * Math.abs(a[2]);
          if (Math.min(...p) > r || Math.max(...p) < -r) return false;
        }
        return true;
      };
      /** a point into a shape's centred frame */
      const local = (s: BbBayShape, q: V3): V3 => {
        const c = Math.cos(s.a);
        const n = Math.sin(s.a);
        const dx = q[0] - s.cx;
        const dy = q[1] - s.cy;
        return [dx * c + dy * n, -dx * n + dy * c, q[2] - (s.z0 + s.z1) / 2];
      };
      const half = (s: BbBayShape, grow: number): V3 => [s.hx + grow, s.hy + grow, (s.z1 - s.z0) / 2 + grow];
      const intrude: string[] = [];
      const stray: string[] = [];
      const flags: string[] = [];
      let bayMeshes = 0;
      let triTests = 0;
      let leadVerts = 0;
      let leadTests = 0;
      for (const [label, spec] of builds) {
        const g = buildRobotGroup(spec, 1, 'red', 'high');
        g.updateMatrixWorld(true);
        const lay = bbBayLayout(spec);
        const shapes = bbBayShapes(spec, lay);
        const meshes: THREE.Mesh[] = [];
        g.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
        });
        const bay = meshes.filter((m) => /:bay:/.test(m.name));
        bayMeshes += bay.length;
        if (bbBayShown(spec) && lay.motors.length && bay.length < 4) flags.push(`${label}: ${bay.length} bay meshes`);
        for (const m of bay) {
          if (m.castShadow) flags.push(`${label}: ${m.name} casts`);
          if (!m.userData.bbFamily || !(m.userData.bbFamily in BAY_FAMILY_FINISH)) flags.push(`${label}: ${m.name} untagged`);
          if (m.userData.bbEnclosed !== true) flags.push(`${label}: ${m.name} not enclosed`);
          const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute;
          const v = new THREE.Vector3();
          for (let i = 0; i < pos.count; i++) {
            v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
            const q: V3 = [v.x, v.y, v.z];
            // inside its own item (the port strips stand 0.05 proud of the case) — or on an
            // X-drive motor's output shaft, which runs out of its face into the wheel's bore
            const inItem = shapes.some(({ s }) => {
              const p = local(s, q);
              const h = half(s, 0.06);
              // (a label and a strap lie up to 0.1 over their case)
              return Math.abs(p[0]) <= h[0] && Math.abs(p[1]) <= h[1] && Math.abs(p[2]) <= h[2] + 0.05;
            });
            const onShaft = lay.motors.some((mo) => {
              if (!mo.shaft) return false;
              const t = (q[0] - mo.x) * mo.ux + (q[1] - mo.y) * mo.uy;
              const rx = q[0] - mo.x - t * mo.ux;
              const ry = q[1] - mo.y - t * mo.uy;
              return t >= -BB_DRIVE_MOTOR.shaftL - 0.01 && t <= 0.01 && Math.hypot(rx, ry, q[2] - mo.z) <= BB_DRIVE_MOTOR.shaftR + 0.01;
            });
            // ...or on a lead: within its radius of the lead's centreline
            const onLead = !inItem && !onShaft && m.name.endsWith(':bay:hub') && lay.wires.some((w) => w.pts.some((p, i) => i > 0 && segDist(q, q, w.pts[i - 1], p) <= BAY_WIRE_R + 1e-3));
            if (onLead) leadVerts++;
            // ...or on the pan's liner, flat on the belly pan
            const onPan = m.name.endsWith(':bay:hub') && Math.abs(v.z - BB_BAY_FLOOR - BAY_LINER_T) < 1e-3 && Math.abs(v.x) <= bbPanLength(spec) / 2 && Math.abs(v.y) <= spec.width / 2;
            if (!inItem && !onShaft && !onLead && !onPan) {
              stray.push(`${label}: ${m.name} vertex (${q.map((c) => c.toFixed(2)).join(', ')})`);
              break;
            }
          }
        }
        // every OTHER part's triangles, against every bay item shrunk 0.02 (a face touching a
        // motor's face or a standoff's end is a mount, not an overlap)
        const boxes = shapes.map(({ what, s }) => {
          const [ex, ey] = extents(s);
          return { what, s, x0: s.cx - ex, x1: s.cx + ex, y0: s.cy - ey, y1: s.cy + ey };
        });
        // ...and against every lead, piece by piece: each straight piece of its centreline as a box
        // of its own length and the lead's radius less 0.01, turned onto the piece
        const pieces = lay.wires.flatMap((w) =>
          w.pts.slice(1).map((b, i) => {
            const a = w.pts[i];
            const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
            const d: V3 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len, (b[2] - a[2]) / len];
            const ref: V3 = Math.abs(d[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1];
            const c1 = cross(d, ref);
            const l1 = Math.hypot(...c1);
            const e1: V3 = [c1[0] / l1, c1[1] / l1, c1[2] / l1];
            const e2 = cross(d, e1);
            const R = BAY_WIRE_R;
            return {
              what: `lead ${w.motor}`,
              c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2] as V3,
              axes: [d, e1, e2],
              h: [len / 2, R - 0.01, R - 0.01] as V3,
              // what is tested: everything within 0.1 of the lead (the pan under it among them)
              lo: [0, 1, 2].map((k) => Math.min(a[k], b[k]) - R - 0.1),
              hi: [0, 1, 2].map((k) => Math.max(a[k], b[k]) + R + 0.1),
            };
          }),
        );
        for (const m of meshes) {
          if (/:bay:/.test(m.name) || m.name === 'bb-kit:held') continue;
          const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute;
          const idx = m.geometry.getIndex();
          const n = idx ? idx.count : pos.count;
          const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
          for (let t = 0; t + 2 < n; t += 3) {
            for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(pos, idx ? idx.getX(t + k) : t + k).applyMatrix4(m.matrixWorld);
            const lo = [Math.min(v[0].x, v[1].x, v[2].x), Math.min(v[0].y, v[1].y, v[2].y), Math.min(v[0].z, v[1].z, v[2].z)];
            const hi = [Math.max(v[0].x, v[1].x, v[2].x), Math.max(v[0].y, v[1].y, v[2].y), Math.max(v[0].z, v[1].z, v[2].z)];
            for (const b of boxes) {
              if (hi[0] < b.x0 || lo[0] > b.x1 || hi[1] < b.y0 || lo[1] > b.y1 || hi[2] < b.s.z0 || lo[2] > b.s.z1) continue;
              triTests++;
              const tri = v.map((p) => local(b.s, [p.x, p.y, p.z]));
              if (triBox(tri, half(b.s, -0.02))) {
                intrude.push(`${label}: ${m.name || m.parent?.name || '?'} into ${b.what}`);
                break;
              }
            }
            for (const pc of pieces) {
              if (hi[0] < pc.lo[0] || lo[0] > pc.hi[0] || hi[1] < pc.lo[1] || lo[1] > pc.hi[1] || hi[2] < pc.lo[2] || lo[2] > pc.hi[2]) continue;
              leadTests++;
              const tri = v.map((p): V3 => {
                const r: V3 = [p.x - pc.c[0], p.y - pc.c[1], p.z - pc.c[2]];
                return [dot(r, pc.axes[0]), dot(r, pc.axes[1]), dot(r, pc.axes[2])];
              });
              if (triBox(tri, pc.h)) {
                intrude.push(`${label}: ${m.name || m.parent?.name || '?'} into ${pc.what}`);
                break;
              }
            }
          }
        }
        disposeRobotGroup(g);
      }
      const side = buildRobotGroup(mk({ intakeMount: 'side' }), 1, 'red', 'high');
      let sideBay = 0;
      side.traverse((o) => {
        if (/:bay:/.test(o.name)) sideBay++;
      });
      disposeRobotGroup(side);
      check(
        `robot/bay mesh: no other part reaches into a bay item or a lead (${builds.length} built robots, ${bayMeshes} bay meshes, ${triTests} close triangles tested, ${leadTests} against leads)`,
        intrude.length === 0 && triTests > 1000 && leadTests > 1000,
        [...new Set(intrude)].slice(0, 6).join('; ') || `${triTests} / ${leadTests}`,
      );
      check(
        `robot/bay mesh: ...every bay vertex is inside its own item, on an X-drive motor's shaft, on the pan's liner, or within a lead's radius of its centreline (${leadVerts} lead vertices)`,
        stray.length === 0 && leadVerts > 1000,
        stray.slice(0, 4).join('; ') || String(leadVerts),
      );
      check('robot/bay mesh: ...every bay mesh is tagged, enclosed and casts nothing, and a side-intake mecanum builds its bay', flags.length === 0 && sideBay >= 4 && bayMeshes >= builds.length * 4, flags.slice(0, 4).join('; ') || `${sideBay} on the side build`);
    }

    // ── (3) THE PLATE UNDER A MOTOR ─────────────────────────────────────────────────────────
    {
      const bad: string[] = [];
      let samples = 0;
      let dropped = 0;
      for (const [label, spec] of [
        ['mecanum 15x17', mk({})],
        ['mecanum 18x18', mk({ length: 18, width: 18 })],
        ['tank 13.5x14.5', mk({ drivetrain: 'tank', length: 13.5, width: 14.5 })],
        ['butterfly 16.5x16', mk({ drivetrain: 'butterfly', length: 16.5, width: 16 })],
      ] as [string, RobotSpec][]) {
        const lay = bbBayLayout(spec);
        const innerHW = bbInnerHalfWidth(spec);
        const frames = { low: buildFrame(spec, 'low'), high: buildFrame(spec, 'high') };
        const faces = (objs: THREE.Object3D[], sy: number): [number, number][][] => {
          const out: [number, number][][] = [];
          for (const o of objs) {
            const m = o as THREE.Mesh;
            if (m.name !== 'robot:frame:rails') continue;
            const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute;
            const idx = m.geometry.getIndex();
            const n = idx ? idx.count : pos.count;
            const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
            for (let t = 0; t + 2 < n; t += 3) {
              for (let k = 0; k < 3; k++) p[k].fromBufferAttribute(pos, idx ? idx.getX(t + k) : t + k);
              const nn = new THREE.Vector3().subVectors(p[1], p[0]).cross(new THREE.Vector3().subVectors(p[2], p[0]));
              if (nn.lengthSq() < 1e-12) continue;
              nn.normalize();
              // the inner plate's INBOARD face: in the plane |y| = innerHW, facing the bay
              if (nn.y * sy > -0.99 || p.some((q) => Math.abs(q.y - sy * innerHW) > 1e-3)) continue;
              out.push(p.map((q) => [q.x, q.z] as [number, number]));
            }
          }
          return out;
        };
        const covered = (tris: [number, number][][], x: number, z: number): boolean =>
          tris.some(([a, b, c]) => {
            const s1 = (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]);
            const s2 = (c[0] - b[0]) * (z - b[1]) - (c[1] - b[1]) * (x - b[0]);
            const s3 = (a[0] - c[0]) * (z - c[1]) - (a[1] - c[1]) * (x - c[0]);
            return (s1 >= -1e-9 && s2 >= -1e-9 && s3 >= -1e-9) || (s1 <= 1e-9 && s2 <= 1e-9 && s3 <= 1e-9);
          });
        for (const sy of [1, -1] as const) {
          const hiTris = faces(frames.high, sy);
          const loTris = faces(frames.low, sy);
          const points: [number, number][] = [];
          for (const m of lay.motors) {
            if (Math.abs(m.y - sy * innerHW) > 1e-6) continue;
            // the face disc, in rings
            for (const rr of [0.2, 0.45, 0.7]) for (let a = 0; a < 8; a++) points.push([m.x + rr * Math.cos((a * Math.PI) / 4), m.z + rr * Math.sin((a * Math.PI) / 4)]);
          }
          for (const b of lay.belts) {
            if (b.sy !== sy) continue;
            for (const x of [b.x0, b.x1]) for (const dz of [0.68, -0.68]) points.push([x, b.z + dz]);
          }
          for (const [x, z] of points) {
            samples++;
            if (!covered(hiTris, x, z)) bad.push(`${label} ${sy > 0 ? 'left' : 'right'}: (${x.toFixed(2)}, ${z.toFixed(2)}) over a hole`);
            if (!covered(loTris, x, z)) dropped++;
          }
        }
      }
      check(
        `robot/bay plate: every drive motor's face and every mount standoff lands on solid inner plate on High (${samples} points)`,
        bad.length === 0 && samples > 100,
        bad.slice(0, 4).join('; '),
      );
      check("robot/bay plate: ...where Low's evenly spaced lightening holes would have put some of them over a hole", dropped > 0, `${dropped} of ${samples}`);
      check(
        'robot/bay plate: the lands are the motors\' faces and the mounts, and a swerve or X-drive has none (no inner plate)',
        bbInnerPlateLands(mk({})).length === 4 && bbInnerPlateLands(mk({ width: 14.5 })).length === 4 && bbInnerPlateLands(mk({ drivetrain: 'swerve' })).length === 0 && bbInnerPlateLands(mk({ drivetrain: 'xdrive' })).length === 0,
      );
    }

    // ── (4) THE SHOOTER'S MOTOR KEEPS ITS ENVELOPE ──────────────────────────────────────────
    {
      const bad: string[] = [];
      let profiled = 0;
      const motorOf = (g: THREE.Object3D): { box: THREE.Box3; tris: number }[] => {
        g.updateMatrixWorld(true);
        const out: { box: THREE.Box3; tris: number }[] = [];
        g.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh || m.name !== 'bb-turret-motor') return;
          out.push({ box: new THREE.Box3().setFromObject(m), tris: (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3 });
        });
        return out;
      };
      const spec = mk({});
      for (const [label, make] of [
        ['POLLEN turret', (d: 'low' | 'high') => buildTurret(spec, 'center', 0, d)],
        ['NECTAR turret', (d: 'low' | 'high') => buildTurret(spec, 'left', 1, d)],
        ['fixed shooter', (d: 'low' | 'high') => bayBuildFixedShooter(mk({ bbMech: { launcher: { kind: 'fixed', mount: 'back', hoodDeg: 45 }, lift: null, intake: { kind: 'sweeper' } } }), undefined, d)],
      ] as [string, (d: 'low' | 'high') => THREE.Group][]) {
        const lo = motorOf(make('low'));
        const hi = motorOf(make('high'));
        if (lo.length !== 1 || hi.length !== 1) {
          bad.push(`${label}: ${lo.length}/${hi.length} motors`);
          continue;
        }
        if (lo[0].box.min.distanceTo(hi[0].box.min) > 1e-6 || lo[0].box.max.distanceTo(hi[0].box.max) > 1e-6) bad.push(`${label}: box moved`);
        if (hi[0].tris !== lo[0].tris) profiled++;
      }
      check("robot/bay: the shooter's motor is a 5203 profile on High in the can's own box, to 1e-6, on both turret heads and the fixed shooter", bad.length === 0 && profiled === 3, bad.join('; ') || `${profiled} profiled`);
    }

    // ── (6) THE BAY IS ITS OWN LAZY CHUNK ────────────────────────────────────────────────────
    // `renderRobots.ts` reaches `renderBay.ts` only through `import()` (`bbLoadBay`), and no other
    // scene file imports it statically: one static import and Rollup folds the bay back into the
    // scene chunk, whose 250 KB ceiling it was moved out of. Importing it registers its hooks.
    {
      const staticImporters = readdirSync(SCENE_DIR)
        .filter((f) => f.endsWith('.ts') && f !== 'renderBay.ts')
        .filter((f) => /from\s+'\.\/renderBay'/.test(readFileSync(join(SCENE_DIR, f), 'utf8')));
      const robotsSrc = readFileSync(join(SCENE_DIR, 'renderRobots.ts'), 'utf8');
      check(
        "robot/bay chunk: no scene file imports renderBay.ts statically, and renderRobots.ts loads it with import()",
        staticImporters.length === 0 && robotsSrc.includes("import('./renderBay')"),
        staticImporters.join(', '),
      );
    }

    // ── (5) THE PHYSICAL TWIN UNDER THE DECK ───────────────────────────────────────────────
    {
      const g = buildRobotGroup(mk({}), 1, 'red', 'high');
      applyRobotSurfaces(g);
      const bayAo: number[] = [];
      let screwAo = -1;
      g.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const mat = m.material as THREE.MeshPhysicalMaterial;
        if (/:bay:/.test(m.name)) bayAo.push(mat.aoMap ? mat.aoMapIntensity : 0);
        if (/:fasteners$/.test(m.name)) screwAo = mat.aoMap ? mat.aoMapIntensity : 0;
      });
      revertRobotSurfaces(g);
      disposeRobotGroup(g);
      check(
        'robot/bay: in physical mode a bay part is occluded from the room (an aoMap at 0.5 on its twin) and the cap screws that share the gearbox\'s base material are not',
        bayAo.length >= 4 && bayAo.every((a) => a === 0.5) && screwAo === 0,
        `${bayAo.join(', ')} / screws ${screwAo}`,
      );
    }
  } finally {
    if (!hadDoc) delete (globalThis as { document?: unknown }).document;
  }
}

/**
 * ⚠️ **THE HIGH ROBOT KIT** (`renderKit.ts`; owner, 2026-12-25: "The robots all look really bland
 * right now ... I still need the lower graphics people to not be affected"). Pinned here:
 *  (1) every kit part is on the High build that calls for it, and NOTHING of the kit is on Low: no
 *      kit mesh, no clear panel, no mixed-colour material, no instanced mesh;
 *  (2) the kit stays in the robot: the High robot's box is Low's to within 0.35 in;
 *  (3) a deck window is over the bay, inside the frame, and clear of all that stands on the deck;
 *  (4) the alliance strip and the accent reach their parts, and the clear panels write no depth;
 *  (5) a held element is drawn from `r.hopper`, in its own colour and size, and is gone with it.
 */
function robotKitChecks(check: Check): void {
  const hadDoc = 'document' in globalThis;
  const stubCtx = new Proxy({}, { get: () => () => ({ addColorStop(): void {}, width: 10 }) });
  if (!hadDoc) (globalThis as { document?: unknown }).document = { createElement: () => ({ width: 0, height: 0, getContext: () => stubCtx, style: {} }) };
  try {
    const mk = (extra: Record<string, unknown>): RobotSpec => coerceBiobuzzSpec({ ...BB_DEFAULT_SPEC, ...extra } as RobotSpec);
    const mech = (kind: string, mount: string, intake = 'sweeper', lift: string | null = null): Record<string, unknown> => ({
      bbMech: { launcher: { kind, mount, hoodDeg: 45, ...(kind === 'twinturret' ? { mount2: 'right' } : {}) }, lift: lift ? { kind: 'vslide', mount: lift } : null, intake: { kind: intake } },
    });
    const HELD = 'bb-kit:held';
    const builds: [string, RobotSpec, string[]][] = [
      ['turret', mk(mech('turret', 'center')), ['bb-kit:head', HELD]],
      ['twin turret', mk(mech('twinturret', 'left')), ['bb-kit:head', HELD]],
      ['fixed, tank, side rollers', mk({ drivetrain: 'tank', ...mech('fixed', 'back', 'siderollers') }), ['bb-kit:head', HELD]],
      ['dumper, butterfly, ramp', mk({ drivetrain: 'butterfly', ...mech('dumper', 'back', 'ramp') }), ['bb-kit:walls', HELD]],
      ['turret + tube, swerve', mk({ drivetrain: 'swerve', ...mech('turret', 'center', 'sweeper', 'back') }), ['bb-kit:head', 'robot:1:kit:tube', HELD]],
      ['turret, X-drive, side intake', mk({ drivetrain: 'xdrive', intakeMount: 'side', ...mech('turret', 'center') }), ['bb-kit:head', HELD]],
    ];
    const missing: string[] = [];
    const onLow: string[] = [];
    const big: string[] = [];
    const panels: string[] = [];
    const meshesOf = (g: THREE.Object3D): THREE.Mesh[] => {
      const out: THREE.Mesh[] = [];
      g.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh);
      });
      return out;
    };
    const boxOf = (g: THREE.Object3D): THREE.Box3 => {
      g.updateMatrixWorld(true);
      const b = new THREE.Box3();
      for (const m of meshesOf(g)) if (m.name !== HELD) b.expandByObject(m, true);
      return b;
    };
    for (const [label, spec, want] of builds) {
      const gl = buildRobotGroup(spec, 1, 'red', 'low');
      const gh = buildRobotGroup(spec, 1, 'red', 'high');
      const names = new Set(meshesOf(gh).map((m) => m.name));
      for (const n of ['robot:1:kit:panel', 'robot:1:kit:rails', 'robot:1:kit:fit', ...want]) if (!names.has(n)) missing.push(`${label}: ${n}`);
      for (const m of meshesOf(gl)) {
        const mat = m.material as THREE.MeshStandardMaterial;
        if (/\bkit:/.test(m.name) || m.userData.bbFamily === 'poly' || mat.userData.bbShared || (m as THREE.InstancedMesh).isInstancedMesh) onLow.push(`${label}: ${m.name}`);
      }
      const bl = boxOf(gl).expandByScalar(0.35);
      const bh = boxOf(gh);
      if (!bl.containsBox(bh)) big.push(`${label}: ${bh.min.toArray().map((v) => v.toFixed(2))}…${bh.max.toArray().map((v) => v.toFixed(2))}`);
      const panel = gh.getObjectByName('robot:1:kit:panel') as THREE.Mesh | undefined;
      const pm = panel?.material as THREE.MeshStandardMaterial | undefined;
      if (!pm || !pm.transparent || pm.depthWrite || pm.opacity > 0.3 || panel!.castShadow) panels.push(label);
      disposeRobotGroup(gl);
      disposeRobotGroup(gh);
    }
    check(`robot/kit: every High build has its clear panels, rails and fittings (loom, camera, switch), and its own launcher's and lift's kit (${builds.length} builds)`, missing.length === 0, missing.join('; '));
    check('robot/kit: ...and NOTHING of the kit is on Low (no kit mesh, clear panel, shared kit material or instanced mesh)', onLow.length === 0, onLow.slice(0, 6).join('; '));
    check('robot/kit: the High robot is no bigger than the Low one (to 0.35 in, every vertex)', big.length === 0, big.join('; '));
    check('robot/kit: a clear panel is transparent, writes no depth and casts nothing', panels.length === 0, panels.join('; '));

    // ── (3) THE WINDOWS ─────────────────────────────────────────────────────────────────────
    {
      const bad: string[] = [];
      let windows = 0;
      let swept = 0;
      let none = 0;
      for (const drivetrain of ['mecanum', 'tank', 'swerve', 'xdrive', 'butterfly'] as const)
        for (const [length, width] of [[13.5, 14.5], [15, 16], [18, 18]] as const)
          for (const kind of BB_SCORE_MODES)
            for (const mount of BB_MOUNT_POSITIONS)
              for (const lift of [null, 'left', 'back'] as const) {
                const spec = mk({ drivetrain, length, width, ...mech(kind, mount, 'sweeper', lift) });
                const label = `${drivetrain} ${spec.length}x${spec.width} ${kind}@${mount} ${lift ?? ''}`;
                swept++;
                const wins = bbDeckWindows(spec);
                if (!wins.length) none++;
                // the dumper's posts and a shooter's riser stand ON the deck; so does a tube's mast
                const keep = bbChassisKeepOuts(spec).filter((k) => k.z0 <= BB_DECK_Z + 0.05 && k.z1 >= BB_BAY_CEILING);
                for (const w of wins) {
                  windows++;
                  const area = w.reduce((t, [x, y], i) => t + x * w[(i + 1) % w.length][1] - w[(i + 1) % w.length][0] * y, 0) / 2;
                  if (area < 0.5) bad.push(`${label}: a window of ${area.toFixed(2)} sq in (or wound clockwise)`);
                  for (const [x, y] of w) {
                    if (Math.abs(x) > spec.length / 2 - 0.5 || Math.abs(y) > spec.width / 2 - 0.5) bad.push(`${label}: a window at the frame's edge`);
                    // a fixed shooter's keep-out is the disc round its square riser
                    const hit = keep.find((k) => (k.r !== undefined ? Math.hypot(x - k.cx, y - k.cy) < (kind === 'fixed' ? k.r * 0.7 : k.r) : Math.abs(x - k.cx) < k.hx! && Math.abs(y - k.cy) < k.hy!));
                    if (hit) bad.push(`${label}: a window under what stands at ${hit.cx.toFixed(1)}, ${hit.cy.toFixed(1)}`);
                  }
                }
              }
      check(`robot/kit windows: inside the frame, wound CCW, and clear of every mechanism on the deck (${windows} windows on ${swept} builds, ${none} builds with none)`, bad.length === 0 && windows > swept * 2 && none * 20 <= swept, [...new Set(bad)].slice(0, 5).join('; '));
    }

    // ── (4) + (5) ────────────────────────────────────────────────────────────────────────────
    {
      const spec = mk({ ...mech('turret', 'center'), accent: 'red' });
      const red = buildRobotGroup(spec, 1, 'red', 'high');
      const blue = buildRobotGroup(spec, 1, 'blue', 'high');
      const strip = (g: THREE.Object3D, k: 0 | 2): number => {
        const c = (g.getObjectByName('bb-kit:head') as THREE.Mesh).geometry.getAttribute('color');
        let n = 0;
        for (let i = 0; i < c.count; i++) if (c.getComponent(i, k) > 0.95 && c.getComponent(i, k === 0 ? 2 : 0) < 0.1) n++;
        return n;
      };
      check('robot/kit: the shooter\'s strip is the alliance colour, red on red and blue on blue', strip(red, 0) > 50 && strip(red, 2) === 0 && strip(blue, 2) > 50 && strip(blue, 0) === 0, `${strip(red, 0)} ${strip(red, 2)} ${strip(blue, 2)} ${strip(blue, 0)}`);
      const ring = (red.getObjectByName('bb-turret-ring') as THREE.Mesh).material as THREE.MeshStandardMaterial;
      check('robot/kit: the turret\'s ring gear wears the accent', ring.color.r > 0.4 && ring.color.r > 3 * ring.color.b, ring.color.getHexString());

      const held = red.getObjectByName(HELD) as THREE.InstancedMesh;
      const empty = !held.visible;
      poseHeld(red, ['red', 'yellow']);
      const m = new THREE.Matrix4();
      held.getMatrixAt(0, m);
      const c = new THREE.Color();
      held.getColorAt(0, c);
      const pollen = held.visible && held.count === 1 && Math.abs(m.getMaxScaleOnAxis() - BB_POLLEN_R) < 1e-6 && c.r > c.b;
      poseHeld(red, []);
      check('robot/kit held: a turret shows the next element to leave at its own size, and nothing when empty', empty && pollen && !held.visible);
      const d = buildRobotGroup(mk(mech('dumper', 'back')), 1, 'red', 'high');
      const load = d.getObjectByName(HELD) as THREE.InstancedMesh;
      poseHeld(d, ['yellow', 'yellow', 'red']);
      check('robot/kit held: a dumper shows its whole load', load.visible && load.count === 3, String(load.count));
      for (const g of [red, blue, d]) disposeRobotGroup(g);
    }
  } finally {
    if (!hadDoc) delete (globalThis as { document?: unknown }).document;
  }
}

/**
 * THE SANDBOX LAUNCHER HEADS, THE LIVE FIXED HOOD AND THE ONE RAMP (2026-12-25).
 *  (1) `spec.sandbox.shot` builds a different machine on the same head: its exit is
 *      `bbMuzzleLocal`'s at every hood angle, a deflector's plate stands at (90° + θ) / 2 on the line
 *      that turns the feed's axis into the exit ray, a topspin wheel is over the element with the
 *      guide under it, flat wheels are one each side. Structure on both tiers, hardware on High only.
 *  (2) a fixed shooter's hood follows `bbFixedPitch` in a match and rests at its build angle elsewhere.
 *  (3) a two-mouthed ramp build has ONE ramp (`bbRampOnEdge`); the other mouth is a plain roller.
 */
function sandboxHeadChecks(check: Check): void {
  const hadDoc = 'document' in globalThis;
  const stubCtx = new Proxy({}, { get: () => () => ({ addColorStop(): void {}, width: 10 }) });
  if (!hadDoc) (globalThis as { document?: unknown }).document = { createElement: () => ({ width: 0, height: 0, getContext: () => stubCtx, style: {} }) };
  try {
    const mk = (extra: Record<string, unknown>): RobotSpec => coerceBiobuzzSpec({ ...BB_DEFAULT_SPEC, ...extra } as RobotSpec);
    const mech = (kind: string, intake = 'sweeper'): Record<string, unknown> => ({ bbMech: { launcher: { kind, mount: kind === 'fixed' ? 'front' : kind === 'turret' ? 'center' : 'left', mount2: 'right', hoodDeg: 60 }, lift: null, intake: { kind: intake } } });
    const DEG = Math.PI / 180;
    const meshesOf = (g: THREE.Object3D): THREE.Mesh[] => {
      const out: THREE.Mesh[] = [];
      g.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh);
      });
      return out;
    };
    const trisOf = (g: THREE.Object3D): number => meshesOf(g).reduce((n, m) => n + (m.geometry.getIndex()?.count ?? m.geometry.getAttribute('position').count) / 3, 0);

    // ── (1) ────────────────────────────────────────────────────────────────────────────────────
    const exits: string[] = [];
    const plates: string[] = [];
    const wheels: string[] = [];
    const kit: string[] = [];
    const size: string[] = [];
    const shared: string[] = [];
    const cost: string[] = [];
    let heads = 0;
    for (const detail of ['low', 'high'] as const)
      for (const kind of ['turret', 'twinturret', 'fixed']) {
        const armGeo = new Map<THREE.BufferGeometry, string>();
        let standard = 0;
        for (const shot of SANDBOX_SHOTS) {
          const label = `${shot} ${kind} ${detail}`;
          const g = buildRobotGroup(mk({ sandbox: { shot }, ...mech(kind) }), 1, 'red', detail);
          if (shot === 'backspin') standard = trisOf(g);
          else if (detail === 'low' && trisOf(g) > standard) cost.push(`${label}: ${trisOf(g)} > ${standard}`);
          if (meshesOf(g).some((m) => m.name === 'bb-kit:shot') !== (detail === 'high' && shot !== 'backspin')) kit.push(label);
          let which: 0 | 1 = 0;
          for (const root of g.children.filter((o) => o.name === 'bb-turret' || o.name === 'bb-fixed-shooter')) {
            heads++;
            const H = bbHead(which);
            const head = root.userData.head as THREE.Object3D;
            const axle = root.userData.axle as THREE.Object3D;
            const pitch = axle.children.find((o) => o.name === 'bb-turret-pitch' || o.name === 'bb-fixed-pitch')!;
            for (const m of meshesOf(axle)) {
              const was = armGeo.get(m.geometry);
              if (/side-plate$|bb-shot|deflector|flywheel$/.test(m.name) && was && was !== shot && !(m.name === 'bb-turret-flywheel' && shot === 'deflector')) shared.push(`${label}: ${m.name} is ${was}'s`);
              if (!was) armGeo.set(m.geometry, shot);
            }
            for (const deg of [20, 30, 45, 60, 80]) {
              const th = deg * DEG;
              poseHood(pitch, th);
              g.updateMatrixWorld(true);
              const exit = head.worldToLocal(axle.getObjectByName('bb-turret-exit')!.getWorldPosition(new THREE.Vector3()));
              const want = bbMuzzleLocal(th, which);
              if (Math.hypot(exit.x + want.back, exit.y, exit.z + BB_DECK_Z - want.z) > 1e-3) exits.push(`${label} at ${deg}°: ${exit.toArray().map((v) => v.toFixed(3))}`);
              if (shot === 'deflector') {
                const plate = axle.getObjectByName('bb-deflector')!;
                const along = new THREE.Vector3(1, 0, 0).applyEuler(plate.rotation);
                const angle = Math.atan2(along.z, along.x) / DEG;
                if (Math.abs(angle - (90 + deg) / 2) > 1e-6) plates.push(`${label}: ${angle.toFixed(2)}° at ${deg}°`);
                // where the feed's axis meets the exit ray, an element touches the plate's face
                const t = (-H.pathR + H.pathR * Math.sin(th)) / Math.cos(th);
                const turn = new THREE.Vector3(-H.pathR, 0, H.pathR * Math.cos(th) + t * Math.sin(th));
                const off = turn.sub(plate.position).dot(new THREE.Vector3(along.z, 0, -along.x)) + 0.08 - H.elemR;
                if (deg >= 30 && Math.abs(off) > 0.2 * (H.elemR / 1.4)) plates.push(`${label}: the face is ${off.toFixed(2)} in off at ${deg}°`);
              }
              if (deg >= 45) {
                // the envelope the sim gives a head, with half an inch for the ears and wheels over it
                const b = new THREE.Box3();
                for (const m of meshesOf(axle)) b.expandByObject(m, true);
                const top = BB_TURRET_AXLE_Z + H.hoodR + 0.28;
                if (b.max.z > top + 0.5) size.push(`${label} at ${deg}°: top ${b.max.z.toFixed(2)} over ${top.toFixed(2)}`);
              }
            }
            if (shot === 'topspin' || shot === 'flat') {
              const w = bbShotWheel(H, shot);
              const tyres = pitch.children.filter((o) => o.name === 'bb-turret-flywheel');
              const guide = pitch.getObjectByName('bb-shot-guide');
              if (shot === 'topspin' && (tyres.length !== 1 || w.z - BB_FLYWHEEL_R < H.pathR || Math.abs(tyres[0].position.z - w.z) > 1e-9 || !guide)) wheels.push(label);
              if (shot === 'flat' && (tyres.length !== 2 || Math.abs(tyres[0].position.y + tyres[1].position.y) > 1e-9 || Math.abs(tyres[0].position.z - H.pathR) > 1e-9 || Math.abs(tyres[0].position.y) < H.elemR)) wheels.push(label);
              if (axle.children.some((o) => o.name === 'bb-turret-flywheel')) wheels.push(`${label}: a wheel under the element too`);
            }
            which = 1;
          }
          disposeRobotGroup(g);
        }
      }
    check(`robot/sandbox heads: the exit is bbMuzzleLocal's on every style, mount and hood angle (${heads} heads)`, exits.length === 0 && heads === 32, exits.slice(0, 4).join('; '));
    check('robot/sandbox heads: a deflector plate stands at (90° + θ) / 2, on the line that turns the feed into the exit', plates.length === 0, plates.slice(0, 4).join('; '));
    check('robot/sandbox heads: topspin has its wheel over the element and a guide under it, flat has one each side', wheels.length === 0, wheels.join('; '));
    check('robot/sandbox heads: no style draws another one\'s cached parts', shared.length === 0, [...new Set(shared)].slice(0, 4).join('; '));
    check('robot/sandbox heads: from 45° up a head stays within half an inch of a standard one\'s height', size.length === 0, size.slice(0, 4).join('; '));
    check('robot/sandbox heads: the moving hardware is High\'s and only a sandbox style\'s', kit.length === 0, kit.join('; '));
    check('robot/sandbox heads: on Low every style costs no more triangles than the standard head', cost.length === 0, cost.join('; '));
    {
      const plain = buildRobotGroup(mk(mech('turret')), 1, 'red', 'high');
      const back = buildRobotGroup(mk({ sandbox: { shot: 'backspin' }, ...mech('turret') }), 1, 'red', 'high');
      const a = meshesOf(plain.getObjectByName('bb-turret')!).map((m) => m.geometry.uuid).join();
      const b = meshesOf(back.getObjectByName('bb-turret')!).map((m) => m.geometry.uuid).join();
      check('robot/sandbox heads: a backspin head IS the standard one, part for part', a === b);
      disposeRobotGroup(plain);
      disposeRobotGroup(back);
    }

    // ── (2) ────────────────────────────────────────────────────────────────────────────────────
    {
      const spec = mk(mech('fixed'));
      const robots = buildBiobuzzRobots();
      const w = createBiobuzzWorld('free', 5, [{ id: 0, alliance: 'red', spec, assists: {} as never, startIndex: 0 }]);
      const r = w.robots[0];
      const seen: number[] = [];
      for (const p of [r.bbTurretPitch, 0.9, 1.2]) {
        r.bbTurretPitch = p;
        updateBiobuzzRobots(robots, w);
        const node = robots.group.getObjectByName('bb-fixed-pitch')!;
        seen.push(Math.abs(-node.rotation.y - bbFixedPitch(r)));
      }
      const moved = Math.abs(bbFixedPitch(r) - bbFixedHood(spec)) > 0.01;
      const still = buildRobotGroup(spec, 1, 'red', 'low');
      const rest = -still.getObjectByName('bb-fixed-pitch')!.rotation.y;
      check('robot/fixed: the hood is drawn where bbFixedPitch has it, and a preview rests at the build angle', moved && Math.max(...seen) < 1e-9 && Math.abs(rest - bbFixedHood(spec)) < 1e-9, `${seen} ${rest}`);
      disposeRobotGroup(still);
    }

    // a replay export records from its first frame, so `assetsSettled` waits for the kit's chunk
    {
      const src = readFileSync(join(process.cwd(), 'src/games/biobuzz/scene/renderScene.ts'), 'utf8');
      check('robot/kit: assetsSettled waits for the build kit where the tier draws it', /assetsSettled\(world: World\)[^}]*bbWantsBay\(this\.settings, this\.tier\) \? bbLoadBay\(\)/.test(src));
    }

    // ── (3) ────────────────────────────────────────────────────────────────────────────────────
    {
      const bad: string[] = [];
      for (const detail of ['low', 'high'] as const)
        for (const edge of ['front', 'back'] as const) {
          const base = mk({ intakeMount: 'frontback', ...mech('turret', 'ramp') });
          const spec = mk({ ...base, bbMech: { ...base.bbMech, intake: { ...base.bbMech!.intake, rampEdge: edge } } });
          const g = buildRobotGroup(spec, 1, 'red', detail);
          const ramps: string[] = [];
          g.traverse((o) => {
            if (/^robot:ramp:(front|back|left|right)$/.test(o.name)) ramps.push(o.name);
          });
          if (bbRampEdgeOf(spec) !== edge || ramps.join() !== `robot:ramp:${edge}`) bad.push(`${edge} ${detail}: ${bbRampEdgeOf(spec)} [${ramps}]`);
          const width = (e: string): number => {
            const o = g.getObjectByName(`robot:sweeper:${e}`)!;
            g.updateMatrixWorld(true);
            const s = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
            return Math.max(s.x, s.y);
          };
          if (!(width(edge === 'front' ? 'back' : 'front') > width(edge) + 0.3)) bad.push(`${edge} ${detail}: the plain roller is not full width`);
          disposeRobotGroup(g);
        }
      check('robot/ramp: a front-and-back ramp build has one ramp, on its own edge, and a full-width roller on the other', bad.length === 0, bad.join('; '));
    }
  } finally {
    if (!hadDoc) delete (globalThis as { document?: unknown }).document;
  }
}

/**
 * ⚠️ **THE ROBOT-DETAIL REVIEW (2026-10-11)** — three faults the checks above could not see:
 *  (1) THE INTAKE ARM'S DIAGONAL IS HIGH AT THE ROOT, and `intakeArmKeepOuts` modelled it low there.
 *      The top cap ran on through the arm on every build with an intake (Low too), an arm root stood
 *      in an end bar's end on 114 of 400 random builds, and the High cap screws stood in the arm on
 *      419 of 600. `robot/fasteners` passed throughout: it tested screws against the same keep-outs
 *      that placed them, and the arms were not in it. So these test the BUILT triangles: every intake
 *      triangle against every cap piece, screw head and end bar, every screw head against every other
 *      mesh, and every arm vertex inside the frame against its own keep-out, over intake kind × mount
 *      × size × drivetrain, on both levels.
 *  (2) THE BAY LAYOUT IS KEYED ON THE GEOMETRY (`bbBayLayoutKey`): a colour change is a cache hit,
 *      and nothing outside the key moves an obstacle.
 *  (3) THE BAY IS AN OPTIONAL CHUNK (`optionalChunks.ts`): `main.tsx` leaves its failure, and only its
 *      own, to its loader instead of reloading the page.
 */
function robotReviewFixChecks(check: Check): void {
  const hadDoc = 'document' in globalThis;
  const stubCtx = new Proxy({}, { get: () => () => ({ addColorStop(): void {}, width: 10 }) });
  if (!hadDoc) (globalThis as { document?: unknown }).document = { createElement: () => ({ width: 0, height: 0, getContext: () => stubCtx, style: {} }) };
  try {
    const mk = (extra: Record<string, unknown>): RobotSpec => coerceBiobuzzSpec({ ...BB_DEFAULT_SPEC, ...extra } as RobotSpec);
    type V3 = [number, number, number];
    const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const lo = (t: V3[], k: number): number => Math.min(t[0][k], t[1][k], t[2][k]);
    const hi = (t: V3[], k: number): number => Math.max(t[0][k], t[1][k], t[2][k]);
    /** a triangle against an axis-aligned box (centre `c`, half-sizes `h`): separating axes */
    const triBox = (t: V3[], c: V3, h: V3): boolean => {
      for (let k = 0; k < 3; k++) if (lo(t, k) > c[k] + h[k] || hi(t, k) < c[k] - h[k]) return false;
      const v = t.map((q) => sub(q, c));
      const e = [sub(v[1], v[0]), sub(v[2], v[1]), sub(v[0], v[2])];
      const axes: V3[] = [cross(e[0], e[1])];
      for (const f of e) for (const u of [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[]) axes.push(cross(u, f));
      for (const a of axes) {
        if (dot(a, a) < 1e-14) continue;
        const p = v.map((q) => dot(a, q));
        const r = h[0] * Math.abs(a[0]) + h[1] * Math.abs(a[1]) + h[2] * Math.abs(a[2]);
        if (Math.min(...p) > r || Math.max(...p) < -r) return false;
      }
      return true;
    };
    /** two triangles that overlap by more than 0.005 on every separating axis */
    const triTri = (A: V3[], B: V3[]): boolean => {
      for (let k = 0; k < 3; k++) if (lo(A, k) > hi(B, k) || lo(B, k) > hi(A, k)) return false;
      const eA = [sub(A[1], A[0]), sub(A[2], A[1]), sub(A[0], A[2])];
      const eB = [sub(B[1], B[0]), sub(B[2], B[1]), sub(B[0], B[2])];
      const axes: V3[] = [cross(eA[0], eA[1]), cross(eB[0], eB[1])];
      for (const a of eA) for (const b of eB) axes.push(cross(a, b));
      for (const ax of axes) {
        const l = Math.sqrt(dot(ax, ax));
        if (l < 1e-9) continue;
        const pa = A.map((q) => dot(ax, q) / l);
        const pb = B.map((q) => dot(ax, q) / l);
        if (Math.min(...pa) >= Math.max(...pb) - 0.005 || Math.min(...pb) >= Math.max(...pa) - 0.005) return false;
      }
      return true;
    };
    const trisOf = (m: THREE.Mesh): V3[][] => {
      const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute;
      const idx = m.geometry.getIndex();
      const n = idx ? idx.count : pos.count;
      const v = new THREE.Vector3();
      const out: V3[][] = [];
      for (let t = 0; t + 2 < n; t += 3) {
        const tri: V3[] = [];
        for (let k = 0; k < 3; k++) {
          v.fromBufferAttribute(pos, idx ? idx.getX(t + k) : t + k).applyMatrix4(m.matrixWorld);
          tri.push([v.x, v.y, v.z]);
        }
        out.push(tri);
      }
      return out;
    };
    const inIntake = (o: THREE.Object3D): boolean => {
      for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p.name.startsWith('robot:intake:')) return true;
      return false;
    };

    // ── (1) THE ARMS AGAINST THE DRESSING, ON THE BUILT TRIANGLES ────────────────────────────
    {
      const DT = ['mecanum', 'tank', 'swerve', 'xdrive', 'butterfly'] as const;
      const SIZES: [number, number][] = [[11, 11], [13.5, 14.5], [15, 15], [18, 14.5], [18, 18]];
      const LAUNCHERS = [
        { kind: 'turret', mount: 'front', hoodDeg: 45 },
        { kind: 'twinturret', mount: 'frontleft', mount2: 'backright', hoodDeg: 45 },
        { kind: 'dumper', mount: 'back', hoodDeg: 45 },
        { kind: 'fixed', mount: 'left', hoodDeg: 45 },
        { kind: 'turret', mount: 'center', hoodDeg: 45 },
      ];
      const LIFTS = [null, { kind: 'vslide', mount: 'back' }, { kind: 'vslide', mount: 'frontright' }];
      const S = 0.01; // a face that only touches is not a hit
      let builds = 0;
      let screws = 0;
      let armVerts = 0;
      const capHits: string[] = [];
      const barHits: string[] = [];
      const screwHits: string[] = [];
      const armOut: string[] = [];
      let i = 0;
      for (const [L, W] of SIZES)
        for (const im of ['front', 'back', 'side', 'frontback'] as const)
          for (const kind of BB_INTAKE_KINDS) {
            i++;
            const spec = mk({ drivetrain: DT[i % DT.length], length: L, width: W, intakeMount: im, bbMech: { launcher: LAUNCHERS[i % LAUNCHERS.length], lift: LIFTS[i % LIFTS.length], intake: { kind } } });
            for (const detail of ['low', 'high'] as const) {
              const label = `${detail} ${spec.drivetrain} ${spec.length}x${spec.width} ${im} ${kind}`;
              const g = buildRobotGroup(spec, 1, 'red', detail);
              g.updateMatrixWorld(true);
              builds++;
              const intakeTris: V3[][] = [];
              const barTris: V3[][] = [];
              const others: { name: string; tris: V3[][] }[] = [];
              g.traverse((o) => {
                const m = o as THREE.Mesh;
                if (!m.isMesh) return;
                const tris = trisOf(m);
                if (inIntake(m)) {
                  intakeTris.push(...tris);
                  // an ARM: an unnamed aluminium child of the mouth's own group (`buildIntake`)
                  if (!m.name && m.userData.bbFamily === 'alu' && /^robot:intake:(front|back|left|right)$/.test(m.parent?.name ?? '')) {
                    const keep = intakeArmKeepOuts(spec);
                    for (const t of tris)
                      for (const q of t) {
                        if (Math.abs(q[0]) > spec.length / 2 - 1e-6 || Math.abs(q[1]) > spec.width / 2 - 1e-6) continue;
                        armVerts++;
                        const inside = keep.some((k) => Math.abs(q[0] - k.cx) <= k.hx! + 0.02 && Math.abs(q[1] - k.cy) <= k.hy! + 0.02 && q[2] >= k.z0 - 0.02 && q[2] <= k.z1 + 0.02);
                        if (!inside && armOut.length < 4) armOut.push(`${label}: (${q.map((c) => c.toFixed(2)).join(', ')})`);
                      }
                  }
                }
                if (/:(front|rear):bar$/.test(m.name)) barTris.push(...tris);
                if (!/:fasteners$/.test(m.name)) others.push({ name: m.name || m.parent?.name || '?', tris });
              });
              // every intake triangle against every top-cap piece
              const segs = bbTopCapSegments(spec);
              for (const sy of [1, -1] as const) {
                const [y0, y1] = bbTopCapBand(spec, sy);
                for (const sg of segs[sy > 0 ? 0 : 1]) {
                  const c: V3 = [(sg.a0 + sg.a1) / 2, (y0 + y1) / 2, (BB_TOP_CAP_Z[0] + BB_TOP_CAP_Z[1]) / 2];
                  const h: V3 = [(sg.a1 - sg.a0) / 2 - S, (y1 - y0) / 2 - S, (BB_TOP_CAP_Z[1] - BB_TOP_CAP_Z[0]) / 2 - S];
                  if (intakeTris.some((t) => triBox(t, c, h))) capHits.push(`${label}: cap ${sy > 0 ? 'L' : 'R'} ${sg.a0.toFixed(2)}..${sg.a1.toFixed(2)}`);
                }
              }
              // ...and every end bar
              if (barTris.some((b) => intakeTris.some((t) => triTri(b, t)))) barHits.push(label);
              // every screw head (High) against every other mesh the robot has, the cap it sits on
              // included: the head's box starts a hair over the cap's top face
              if (detail === 'high') {
                for (const p of bbCapFasteners(spec)) {
                  screws++;
                  const c: V3 = [p.x, p.y, BB_TOP_CAP_Z[1] + BB_CAP_SCREW_H / 2 + S / 2];
                  const h: V3 = [BB_CAP_SCREW_R * 0.9, BB_CAP_SCREW_R * 0.9, BB_CAP_SCREW_H / 2 - S / 2];
                  const hit = others.find((o) => o.tris.some((t) => triBox(t, c, h)));
                  if (hit && screwHits.length < 6) screwHits.push(`${label}: ${hit.name} at (${p.x.toFixed(2)}, ${p.y.toFixed(2)})`);
                  else if (hit) screwHits.push('');
                }
              }
              disposeRobotGroup(g);
            }
          }
      check(
        `robot/arms: no intake triangle stands in a top-cap piece, on Low or High (${builds} builds over intake kind × mount × size × drivetrain; it was every build with an intake)`,
        capHits.length === 0 && builds >= 100,
        capHits.slice(0, 4).join('; '),
      );
      check('robot/arms: ...nor in an end bar (an arm root stood in one on 114 of 400 random builds)', barHits.length === 0, barHits.slice(0, 4).join('; '));
      check(
        `robot/arms: every arm vertex inside the frame is inside its own keep-out (${armVerts} vertices), so the caps, bars and bay give way to the arm that is drawn`,
        armOut.length === 0 && armVerts > 1000,
        armOut.join('; '),
      );
      check(
        `robot/fasteners: no cap screw head stands in any other part of the built robot (${screws} screws; 419 of 600 random High builds had one in an intake arm)`,
        screwHits.length === 0 && screws > 300,
        screwHits.filter(Boolean).join('; '),
      );
    }

    // ── (2) THE BAY LAYOUT'S KEY IS THE GEOMETRY ─────────────────────────────────────────────
    {
      const base = mk({});
      const a = bbBayLayout(base);
      const recoloured = mk({ chassisColor: 'white', teamNumber: 12345 });
      // every launcher and lift: two builds with one key must have the same obstacles under the deck
      // (the coercer may change a size to fit a lift, which is then a different key, rightly)
      const sig = (s: RobotSpec): string => JSON.stringify(bbUnderDeckObstacles(s));
      const byKey = new Map<string, string>();
      let swept = 0;
      const moved: string[] = [];
      for (const dt of ['mecanum', 'xdrive'] as const)
        for (const im of ['front', 'side'] as const)
          for (const kind of BB_SCORE_MODES)
            for (const mount of BB_MOUNT_POSITIONS)
              for (const lift of [null, 'back', 'left', 'frontright'] as const) {
                const s = mk({ drivetrain: dt, intakeMount: im, bbMech: { launcher: { kind, mount, hoodDeg: 45 }, lift: lift ? { kind: 'vslide', mount: lift } : null, intake: { kind: 'sweeper' } } });
                swept++;
                const key = bbBayLayoutKey(s);
                const got = sig(s);
                const want = byKey.get(key);
                if (want === undefined) byKey.set(key, got);
                else if (want !== got) moved.push(`${key}: ${kind}@${mount} lift ${lift} moved an obstacle`);
              }
      check(
        `robot/bay key: a colour or team number reuses the cached layout, and no launcher or lift outside the key moves an obstacle under the deck (${swept} builds, ${byKey.size} keys)`,
        bbSpecKey(recoloured) !== bbSpecKey(base) && bbBayLayout(recoloured) === a && moved.length === 0 && byKey.size >= 4,
        moved.slice(0, 4).join('; '),
      );
      check(
        'robot/bay key: ...while the size, drivetrain, mount and intake kind are in it',
        new Set([base, mk({ length: 16 }), mk({ width: 16 }), mk({ drivetrain: 'tank' }), mk({ intakeMount: 'back' }), mk({ bbMech: { ...base.bbMech, intake: { kind: 'ramp' } } })].map(bbBayLayoutKey)).size === 6,
      );
      check(
        'robot/bay plate: a channel drivetrain has its motor lands whatever the intake mount; a swerve and an X-drive have none',
        (['mecanum', 'tank', 'butterfly'] as const).every((drivetrain) => (['front', 'side'] as const).every((intakeMount) => bbInnerPlateLands(mk({ drivetrain, intakeMount })).length > 0)) &&
          (['swerve', 'xdrive'] as const).every((drivetrain) => bbInnerPlateLands(mk({ drivetrain })).length === 0),
      );
    }

    // ── (3) THE BAY IS AN OPTIONAL CHUNK ─────────────────────────────────────────────────────
    {
      const chromium = new TypeError('Failed to fetch dynamically imported module: https://playdsim.com/assets/renderBay-CXTSjxJQ.js');
      const other = new TypeError('Failed to fetch dynamically imported module: https://playdsim.com/assets/GraphicsSection-Ab12Cd34.js');
      const safari = new TypeError('Importing a module script failed.');
      const idle = !optionalChunkFailed(chromium) && !optionalChunkFailed(safari);
      let release: () => void = () => undefined;
      const pending = loadOptionalChunk('renderBay', () => new Promise<void>((r) => (release = r)));
      const during = [optionalChunkFailed(chromium), optionalChunkFailed(other), optionalChunkFailed(safari)];
      release();
      void pending;
      check(
        "robot/bay chunk: while the bay loads, its own failure (the file named, or no file named as Safari says it) is left to its loader; another chunk's still reloads; with nothing in flight every failure reloads",
        idle && during[0] && !during[1] && during[2],
        JSON.stringify({ idle, during }),
      );
      const robotsSrc = readFileSync(join(SCENE_DIR, 'renderRobots.ts'), 'utf8');
      const mainSrc = readFileSync(join(root, 'src', 'main.tsx'), 'utf8');
      const listener = mainSrc.slice(mainSrc.indexOf("addEventListener('vite:preloadError'"));
      check(
        "robot/bay chunk: `bbLoadBay` loads it as an optional chunk, and `main.tsx`'s reload asks `optionalChunkFailed` before anything else",
        robotsSrc.includes("loadOptionalChunk('renderBay', () => import('./renderBay'))") && /^addEventListener\('vite:preloadError', \(e\) => \{\s*(\/\/[^\n]*\n\s*)?if \(optionalChunkFailed\(e\.payload\)\) return;/.test(listener),
      );
    }

    // ── (4) THE FRAME'S ALUMINIUM UNDER THE DECK IS ENCLOSED TOO ─────────────────────────────
    {
      const g = buildRobotGroup(mk({}), 1, 'red', 'high');
      applyRobotSurfaces(g);
      let rails = -1;
      let skin = -1;
      g.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const mat = m.material as THREE.MeshPhysicalMaterial;
        if (m.name === 'robot:frame:rails') rails = mat.aoMap ? mat.aoMapIntensity : 0;
        if (m.name === 'robot:frame:skin') skin = mat.aoMap ? mat.aoMapIntensity : 0;
      });
      revertRobotSurfaces(g);
      disposeRobotGroup(g);
      check(
        "robot/bay: in physical mode the inner plates and cross members (under the deck on every tier) are occluded from the room like the bay; the skin (deck, outer plates, caps) is not",
        rails === 0.5 && skin === 0,
        `rails ${rails}, skin ${skin}`,
      );
    }
  } finally {
    if (!hadDoc) delete (globalThis as { document?: unknown }).document;
  }
}

function robotMechanismDetailChecks(check: Check): void {
  const hadDoc = 'document' in globalThis;
  const stubCtx = new Proxy({}, { get: () => () => ({ addColorStop(): void {}, width: 10 }) });
  if (!hadDoc) (globalThis as { document?: unknown }).document = { createElement: () => ({ width: 0, height: 0, getContext: () => stubCtx, style: {} }) };
  try {
    const mk = (extra: Record<string, unknown>): RobotSpec => coerceBiobuzzSpec({ ...BB_DEFAULT_SPEC, ...extra } as RobotSpec);
    const mech = (launcher: Record<string, unknown>, lift: Record<string, unknown> | null, intake = 'sweeper'): Record<string, unknown> => ({
      bbMech: { launcher: { hoodDeg: 45, ...launcher }, lift, intake: { kind: intake } },
    });
    // ── (1) THE OUTLINE ─────────────────────────────────────────────────────────────────────
    {
      const builds: [string, RobotSpec][] = [
        ['centre turret + tube', mk(mech({ kind: 'turret', mount: 'center' }, { kind: 'vslide', mount: 'back' }))],
        ['twin turret, swerve', mk({ drivetrain: 'swerve', ...mech({ kind: 'twinturret', mount: 'left', mount2: 'right' }, null) })],
        ['fixed, tank, side rollers', mk({ drivetrain: 'tank', ...mech({ kind: 'fixed', mount: 'back' }, null, 'siderollers') })],
        ['dumper + tube, ramp', mk(mech({ kind: 'dumper', mount: 'back' }, { kind: 'vslide', mount: 'left' }, 'ramp'))],
        ['fixed + tube, swerve 18x18', mk({ drivetrain: 'swerve', length: 18, width: 18, ...mech({ kind: 'fixed', mount: 'front' }, { kind: 'vslide', mount: 'backright' }) })],
      ];
      // a wheel's own tessellation is `WHEEL_LOD`'s business, and the screws and the bay exist on
      // High only
      const skip = (o: THREE.Object3D): boolean => {
        for (let q: THREE.Object3D | null = o; q; q = q.parent) if (/^(bb-wheel|bb-pod-wheel|robot:wheel)/.test(q.name) || /:fasteners$/.test(q.name) || /:bay:|\bkit:/.test(q.name)) return true;
        return false;
      };
      const DUMPER_REMODEL = /^\((robot:dumper|bb-dump-arm)\)$/;
      const parts = (g: THREE.Group): { name: string; box: THREE.Box3; tris: number }[] => {
        g.updateMatrixWorld(true);
        const out: { name: string; box: THREE.Box3; tris: number }[] = [];
        g.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh || skip(m)) return;
          const n = m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count;
          out.push({ name: m.name || `(${m.parent?.name ?? ''})`, box: new THREE.Box3().setFromObject(m), tris: n / 3 });
        });
        return out;
      };
      const fmt = (b: THREE.Box3): string => `${b.min.toArray().map((v) => v.toFixed(3))}…${b.max.toArray().map((v) => v.toFixed(3))}`;
      const bad: string[] = [];
      let compared = 0;
      let changed = 0;
      let shrunk = 0;
      for (const [label, spec] of builds) {
        const gl = buildRobotGroup(spec, 1, 'red', 'low');
        const gh = buildRobotGroup(spec, 1, 'red', 'high');
        const pl = parts(gl);
        const ph = parts(gh);
        if (pl.length !== ph.length) bad.push(`${label}: ${pl.length} parts on Low, ${ph.length} on High`);
        else
          pl.forEach((l, i) => {
            const h = ph[i];
            compared++;
            if (h.tris !== l.tris) changed++;
            if (h.name !== l.name) bad.push(`${label}: part ${i} is ${l.name} on Low, ${h.name} on High`);
            // the dumper's tray and posts are remodelled on High: `robotKitChecks` holds their box
            else if (DUMPER_REMODEL.test(l.name)) shrunk++;
            else if (!l.box.clone().expandByScalar(0.05).containsBox(h.box) || !h.box.clone().expandByScalar(0.06).containsBox(l.box))
              bad.push(`${label}: ${h.name} ${fmt(h.box)} vs Low ${fmt(l.box)}`);
            else if (!h.box.clone().expandByScalar(1e-4).containsBox(l.box)) shrunk++;
          });
        disposeRobotGroup(gl);
        disposeRobotGroup(gh);
      }
      check(
        `robot/mechanisms: every mechanism part's box on High is Low's to within 0.05 out and 0.06 in (${builds.length} builds, ${compared} parts, ${changed} re-tessellated)`,
        bad.length === 0 && changed > 30,
        bad.slice(0, 5).join('; ') || `${changed} changed, ${shrunk} with a box a break cut into`,
      );
    }

    // ── (2) + (3) + (4): ONE HEAD OF EACH KIND, BUILT HIGH FIRST ────────────────────────────
    {
      type P2 = [number, number];
      const hull = (pts: P2[]): number => {
        const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        const cross = (o: P2, a: P2, b: P2): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
        const half = (list: P2[]): P2[] => {
          const out: P2[] = [];
          for (const q of list) {
            while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], q) <= 0) out.pop();
            out.push(q);
          }
          return out.slice(0, -1);
        };
        const h = [...half(p), ...half([...p].reverse())];
        let a = 0;
        for (let i = 0; i < h.length; i++) a += h[i][0] * h[(i + 1) % h.length][1] - h[(i + 1) % h.length][0] * h[i][1];
        return Math.abs(a) / 2;
      };
      const named = (g: THREE.Object3D, n: string): THREE.Mesh => {
        let found: THREE.Mesh | null = null;
        g.traverse((o) => {
          if (!found && o.name === n && (o as THREE.Mesh).isMesh) found = o as THREE.Mesh;
        });
        if (!found) throw new Error(`no ${n}`);
        return found;
      };
      const verts = (m: THREE.Mesh): THREE.Vector3[] => {
        const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute;
        const out: THREE.Vector3[] = [];
        for (let i = 0; i < pos.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(pos, i));
        return out;
      };
      const tris = (m: THREE.Mesh): number => (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3;
      const spec = mk({});
      for (const which of [0, 1] as const) {
        const hi = buildTurret(spec, 'center', which, 'high');
        const lo = buildTurret(spec, 'center', which, 'low');
        const tag = which ? 'NECTAR head' : 'POLLEN head';
        // (2) the same profile, from its corners alone. The plate lies in its own x–z plane.
        const sh = named(hi, 'bb-turret-side-plate');
        const sl = named(lo, 'bb-turret-side-plate');
        const ah = hull(verts(sh).map((v): P2 => [v.x, v.z]));
        const al = hull(verts(sl).map((v): P2 => [v.x, v.z]));
        check(
          `robot/head: the ${tag}'s High side plate is Low's profile from its corners alone — area ${ah.toFixed(4)} vs ${al.toFixed(4)} sq in, ${tris(sh)} triangles against ${tris(sl)}`,
          Math.abs(ah - al) <= 1e-5 * al && tris(sh) * 10 < tris(sl),
        );
        // (3) the ring: radial normals on its outer wall, a broken top edge, and Low's 48 points
        const ringR = bbTurretRadiusForDetail(spec);
        const rh = named(hi, 'bb-turret-ring');
        const rl = named(lo, 'bb-turret-ring');
        const nrm = rh.geometry.getAttribute('normal') as THREE.BufferAttribute;
        let wall = 0;
        let bent = 0;
        let chamferTop = false;
        verts(rh).forEach((v, i) => {
          const r = Math.hypot(v.x, v.y);
          if (Math.abs(r - ringR) < 1e-4 && Math.abs(nrm.getZ(i)) < 1e-6) {
            wall++;
            if ((nrm.getX(i) * v.x + nrm.getY(i) * v.y) / r < 0.9999) bent++;
          }
          if (Math.abs(v.z - BB_RING_H_FOR_DETAIL) < 1e-4 && Math.abs(r - (ringR - 0.03)) < 1e-4) chamferTop = true;
        });
        const lowAngles = new Set(
          verts(rl)
            .filter((v) => Math.abs(Math.hypot(v.x, v.y) - ringR) < 1e-4)
            .map((v) => Math.round((((((Math.atan2(v.y, v.x) * 180) / Math.PI) % 360) + 360) % 360) * 10) % 3600),
        );
        check(
          `robot/head: the ${tag}'s High ring is smooth round its rim (${wall} wall normals, all radial) with its top edge broken; Low's has ${lowAngles.size} points round`,
          wall > 0 && bent === 0 && chamferTop && lowAngles.size === 48,
          `${bent} not radial, chamfer ${chamferTop}`,
        );
        // (4) the level is in every key: built High first, Low still has Low's tessellation
        const fwSeg = (g: THREE.Object3D): number => (named(g, 'bb-turret-flywheel').geometry as THREE.CylinderGeometry).parameters.radialSegments;
        check(
          `robot/head: built High first, the ${tag} on Low still gets Low's buffers (the level is in every key)`,
          fwSeg(lo) === 14 && fwSeg(hi) === 36 && rl.geometry !== rh.geometry && sl.geometry !== sh.geometry && tris(sl) > 1000,
          `flywheel ${fwSeg(lo)}/${fwSeg(hi)} steps, side plate ${tris(sl)}/${tris(sh)} triangles`,
        );
        disposeRobotGroup(hi);
        disposeRobotGroup(lo);
      }
    }
  } finally {
    if (!hadDoc) delete (globalThis as { document?: unknown }).document;
  }
}

function endPlateChecks(check: Check): void {
  const MOUNTS = ['front', 'back', 'side', 'frontback'] as const;
  const DRIVETRAINS = ['mecanum', 'swerve', 'tank'] as const;
  const ID = 7;

  for (const mount of MOUNTS) {
    for (const dt of DRIVETRAINS) {
      const spec: RobotSpec = { ...BB_DEFAULT_SPEC, intakeMount: mount, drivetrain: dt };
      const tag = `${mount}/${dt}`;
      const nodes = buildEndPlates(spec, ID);
      for (const n of nodes) n.updateMatrixWorld(true);

      // ---- exactly the expected nodes, and only those --------------------------------------
      const names = nodes.map((n) => n.name).sort();
      const expected = (
        mount === 'side'
          ? [`robot:${ID}:endplate:back`, `robot:${ID}:endplate:front`]
          : mount === 'frontback'
            ? [`robot:${ID}:endplate:back:l`, `robot:${ID}:endplate:back:r`, `robot:${ID}:endplate:front:l`, `robot:${ID}:endplate:front:r`]
            : mount === 'front'
              ? [`robot:${ID}:endplate:back`, `robot:${ID}:endplate:front:l`, `robot:${ID}:endplate:front:r`]
              : [`robot:${ID}:endplate:back:l`, `robot:${ID}:endplate:back:r`, `robot:${ID}:endplate:front`]
      ).sort();
      check(`endplate/${tag}: exactly the expected plate nodes exist, and only those`, JSON.stringify(names) === JSON.stringify(expected), names.join(','));

      // ---- containment: NOT a collider (owner ruling) — every plate must sit inside the boxes
      // the chassis compound and the 2D solve already treat as solid, never grow them ------------
      const hl = spec.length / 2;
      const frame3d = chassis3dShapes(spec, BB3_HEIGHT_DEFAULT)[0]; // {cx:0,cy:0,hx:hl,hy:hw,...}
      const chassis2d = bbRobotSolids({ spec } as unknown as RobotState, []).chassis;
      for (const n of nodes) {
        const box = new THREE.Box3().setFromObject(n);
        const in3d =
          box.min.x >= -frame3d.hx - 1e-6 && box.max.x <= frame3d.hx + 1e-6 &&
          box.min.y >= -frame3d.hy - 1e-6 && box.max.y <= frame3d.hy + 1e-6 &&
          box.min.z >= -1e-6 && box.max.z <= BB3_HEIGHT_DEFAULT + 1e-6;
        check(
          `endplate/${tag}: ${n.name} sits inside the 3D chassis compound's own frame box (no collider of its own needed)`,
          in3d,
          `x[${box.min.x.toFixed(3)},${box.max.x.toFixed(3)}] y[${box.min.y.toFixed(3)},${box.max.y.toFixed(3)}] z[${box.min.z.toFixed(3)},${box.max.z.toFixed(3)}] vs hx=${frame3d.hx} hy=${frame3d.hy}`,
        );
        const in2d =
          box.min.x >= chassis2d.cx - chassis2d.hx - 1e-6 && box.max.x <= chassis2d.cx + chassis2d.hx + 1e-6 &&
          box.min.y >= chassis2d.cy - chassis2d.hy - 1e-6 && box.max.y <= chassis2d.cy + chassis2d.hy + 1e-6;
        check(`endplate/${tag}: ${n.name} sits inside bbRobotSolids' 2D chassis rect in x/y`, in2d);

        const outward = n.name.includes(':front') ? box.max.x : box.min.x;
        const target = n.name.includes(':front') ? hl : -hl;
        check(`endplate/${tag}: ${n.name}'s outer face is flush with the chassis end, never past it`, Math.abs(outward - target) < 1e-6, `${outward.toFixed(6)} vs ${target}`);
      }
    }
  }

  // ---- a corner plate actually covers the wheel/pod `buildWheels` puts at that corner --------
  //
  // ⚠️ **EVERY DRIVETRAIN IS BUILT FOR REAL IN THIS LANE NOW**, and the paragraph that used to be
  // here — "tank is built for real, mecanum is not, because the roller stripe texture calls
  // `document.createElement`" — is obsolete in the best way. The stripe texture is gone (owner,
  // 2026-09-21); a wheel is merged `LatheGeometry`/`ExtrudeGeometry`/`BoxGeometry` and needs no
  // DOM at all, so `buildWheels` can be CALLED for mecanum, X-drive and butterfly here instead of
  // having its placement line grepped as a stand-in. The two source checks below shrink to the one
  // claim a measurement cannot make: that both halves still come off ONE expression.
  {
    const robotsCode = readFileSync(join(root, 'src', 'games', 'biobuzz', 'scene', 'renderRobots.ts'), 'utf8');
    check(
      'endplate-cover/source: every non-xdrive wheel shares ONE placement line (no per-drivetrain branch)',
      (robotsCode.match(/wheel\.position\.set\(x, sy \* wheelY, part\.r\);/g) ?? []).length === 1,
    );
    check(
      'endplate-cover/source: endWheelSpanY’s swerve centre AND half are the pod’s own inset',
      robotsCode.includes('pod.position.set(sx * (hl - BB_POD_INSET), sy * (hw - BB_POD_INSET), 0);') &&
        robotsCode.includes('return { center: s * (hw - BB_POD_INSET), half: BB_POD_INSET };'),
    );
  }

  for (const mount of ['front', 'frontback'] as const) {
    // TANK, real wheels
    {
      const spec: RobotSpec = { ...BB_DEFAULT_SPEC, intakeMount: mount, drivetrain: 'tank' };
      const hl = spec.length / 2;
      const wheels = buildWheels(spec);
      for (const w of wheels.nodes) w.updateMatrixWorld(true);
      const plates = buildEndPlates(spec, ID).filter((p) => p.name.startsWith(`robot:${ID}:endplate:front`));
      for (const p of plates) p.updateMatrixWorld(true);

      const frontWheels = wheels.nodes.filter((n) => n.position.x > hl * 0.3);
      check(`endplate-cover/${mount}/tank: the front axle actually has wheels to hide (else this check is vacuous)`, frontWheels.length > 0, String(frontWheels.length));

      for (const w of frontWheels) {
        const wBox = new THREE.Box3().setFromObject(w);
        const side = w.position.y >= 0 ? 'l' : 'r';
        const plate = plates.find((p) => p.name.endsWith(`:${side}`));
        check(`endplate-cover/${mount}/tank: a "${side}" corner plate exists for this wheel`, !!plate);
        if (!plate) continue;
        const pBox = new THREE.Box3().setFromObject(plate);
        const lo = Math.min(wBox.min.y, wBox.max.y);
        const hi = Math.max(wBox.min.y, wBox.max.y);
        check(
          `endplate-cover/${mount}/tank: the "${side}" plate's y-span covers the wheel's own lateral extent`,
          pBox.min.y <= lo + 1e-6 && pBox.max.y >= hi - 1e-6,
          `plate y[${pBox.min.y.toFixed(3)},${pBox.max.y.toFixed(3)}] wheel y[${lo.toFixed(3)},${hi.toFixed(3)}]`,
        );
      }
    }

    // SWERVE, a real pod positioned at the same spot `buildWheels` puts one
    {
      const spec: RobotSpec = { ...BB_DEFAULT_SPEC, intakeMount: mount, drivetrain: 'swerve' };
      const plates = buildEndPlates(spec, ID).filter((p) => p.name.startsWith(`robot:${ID}:endplate:front`));
      for (const p of plates) p.updateMatrixWorld(true);

      for (const s of [1, -1] as const) {
        const side = s === 1 ? 'l' : 'r';
        const { center } = endWheelSpanY(spec, s);
        const pod = buildSwervePod();
        pod.position.set(0, center, 0);
        pod.updateMatrixWorld(true);
        const podBox = new THREE.Box3().setFromObject(pod);

        const plate = plates.find((p) => p.name.endsWith(`:${side}`));
        check(`endplate-cover/${mount}/swerve: a "${side}" corner plate exists for this pod`, !!plate);
        if (!plate) continue;
        const pBox = new THREE.Box3().setFromObject(plate);
        check(
          `endplate-cover/${mount}/swerve: the "${side}" plate's y-span covers the ACTUAL built pod's bbox`,
          pBox.min.y <= podBox.min.y + 1e-6 && pBox.max.y >= podBox.max.y - 1e-6,
          `plate y[${pBox.min.y.toFixed(3)},${pBox.max.y.toFixed(3)}] pod y[${podBox.min.y.toFixed(3)},${podBox.max.y.toFixed(3)}]`,
        );
      }
    }
  }

  // ---- A CORNER PLATE HIDES THE WHOLE WHEEL: floor to plate height, on every build. The first
  // cut raised it above `BB3_MOUTH_SLOT_Z` where the pod sits inside the mouth's throat band (the
  // default Sniper: frontback/swerve) and left a 1-in sliver with the wheels in view. The plate
  // stands on the FRAME face — the pocket's back wall, solid collider at every height already —
  // so it closes nothing an element can use.
  {
    const spec: RobotSpec = { ...BB_DEFAULT_SPEC, intakeMount: 'frontback', drivetrain: 'swerve' };
    const plates = buildEndPlates(spec, ID);
    for (const p of plates) p.updateMatrixWorld(true);
    check('endplate-height: the default Sniper build has its four corner plates (else the check below is vacuous)', plates.length === 4, String(plates.length));
    for (const p of plates) {
      const box = new THREE.Box3().setFromObject(p);
      check(`endplate-height: ${p.name} runs from the floor up (hides the wheel, not just the top of it)`, box.min.z <= 1e-6, `plate z bottom ${box.min.z.toFixed(3)}`);
    }
  }
}

/**
 * THE HOOD IS INSIDE THE PLATES, AND A SIDE PLATE IS ONE PIECE (owner, 2026-09-21).
 *
 * Two sentences: "the shooter's hood meshes with the shooter's parallel plates. It should be
 * inside, with a very slight gap", and "the shooter's parallel plate should not be split in a half
 * (there shouldn't be a hole for the hood)".
 *
 * ⚠️ **NEITHER WAS EVER TRUE OF THE GEOMETRY, AND THAT IS EXACTLY WHY THEY GO IN A CHECK.**
 * Measured on the built group before the change: the arc sat 0.150 clear of each plate's inner
 * face and the arms 0.060, a triangle-AABB sweep of every moving mesh against every fixed one over
 * 41 elevations found only the arms' own pivot boss on the SHAFT it is journalled on, and the side
 * plate was already one extrusion of one outline — 1 component, 0 boundary loops, χ=2. What was
 * wrong was that 0.060 is invisible: an arm that close to a plate READS as part of it, and the
 * arm's lightening bore then reads as a hole in the plate. So the clearance is one named constant
 * now (`BB_HOOD_SIDE_CLEAR`, 0.08), it is the same on both sides at every elevation, and the
 * plate's topology is pinned rather than left to nobody cutting a slot in it later.
 *
 * The interpenetration test is triangle-AABB, which is CONSERVATIVE: an axis-aligned box contains
 * its triangle, so zero box overlaps is a proof of zero interpenetration (the converse does not
 * hold, which is why the two documented contacts are exempted by NAME and not by a tolerance).
 */
function hoodPlateChecks(check: Check): void {
  const DEG = Math.PI / 180;
  // the four the owner's report names, in the order the release table in `config.ts` lists them
  const PITCHES: readonly [string, number][] = [
    ['min', BB_TURRET_PITCH_MIN],
    // the pose a built robot SHOWS before anything aims it (`BB_TURRET_PITCH_REST`) — was the level pose
    ['default', BB_TURRET_PITCH_REST],
    ['57.6°', 57.6 * DEG],
    ['80° cap', BB_TURRET_PITCH_MAX],
  ];
  // every launcher this builder can make a HOOD for: the single turret's head, and the double's
  // two. The MOUNT is a rigid translation of the whole group (`group.position`), so it cannot
  // change a hood-to-plate relationship — it is swept anyway, cheaply, so that stays a measurement.
  const HEADS: readonly [string, 0 | 1, BbMountPos][] = [
    ['single turret', 0, 'center'],
    ['double turret head 0', 0, 'left'],
    ['double turret head 1', 1, 'right'],
  ];

  for (const [label, which, mount] of HEADS) {
    const H = bbHead(which);
    const turret = buildTurret({ ...BB_DEFAULT_SPEC }, mount, which);
    const root3 = new THREE.Group();
    root3.add(turret);
    const axleNode = turret.userData.axle as THREE.Group;
    const pitchNode = turret.userData.pitch as THREE.Group;
    const exitNode = pitchNode.getObjectByName('bb-turret-exit') as THREE.Object3D;
    const axleInv = new THREE.Matrix4();
    const pose = (p: number): void => {
      pitchNode.rotation.y = -p;
      root3.updateMatrixWorld(true);
      axleInv.copy(axleNode.matrixWorld).invert();
    };
    const meshes: THREE.Mesh[] = [];
    turret.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
    });
    const moving = new Set<THREE.Mesh>();
    pitchNode.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) moving.add(o as THREE.Mesh);
    });
    /** every triangle of `m` as an AABB, in the AXLE frame. */
    const triBoxes = (m: THREE.Mesh): THREE.Box3[] => {
      const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute;
      const idx = m.geometry.getIndex();
      const n = idx ? idx.count : pos.count;
      const out: THREE.Box3[] = [];
      for (let i = 0; i < n; i += 3) {
        const pts = [0, 1, 2].map((k) =>
          new THREE.Vector3()
            .fromBufferAttribute(pos, idx ? idx.getX(i + k) : i + k)
            .applyMatrix4(m.matrixWorld)
            .applyMatrix4(axleInv),
        );
        out.push(new THREE.Box3().setFromPoints(pts));
      }
      return out;
    };
    const lateral = (ms: THREE.Mesh[]): { lo: number; hi: number } => {
      let lo = Infinity;
      let hi = -Infinity;
      for (const m of ms) {
        const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) {
          const y = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).applyMatrix4(axleInv).y;
          lo = Math.min(lo, y);
          hi = Math.max(hi, y);
        }
      }
      return { lo, hi };
    };

    const inner = H.plateGap / 2; // a side plate's INNER face, both sides
    const want = inner - BB_HOOD_SIDE_CLEAR; // …and where the hood's widest part must stop
    const hoodMeshes = meshes.filter((m) => moving.has(m));
    for (const [tag, p] of PITCHES) {
      pose(p);
      const { lo, hi } = lateral(hoodMeshes);
      check(
        `hood-inside/${label} @${tag}: the whole hood stops BB_HOOD_SIDE_CLEAR short of both plate faces`,
        Math.abs(hi - want) < 1e-6 && Math.abs(lo + want) < 1e-6,
        `hood y [${lo.toFixed(6)}, ${hi.toFixed(6)}] vs ±${want.toFixed(6)}; plate faces ±${inner.toFixed(3)}, clear ${BB_HOOD_SIDE_CLEAR}`,
      );
      check(
        `hood-inside/${label} @${tag}: ...strictly inside them, with the gap the owner asked for on EACH side`,
        inner - hi >= BB_HOOD_SIDE_CLEAR - 1e-6 && inner + lo >= BB_HOOD_SIDE_CLEAR - 1e-6 && BB_HOOD_SIDE_CLEAR >= 0.06 && BB_HOOD_SIDE_CLEAR <= 0.1,
        `left ${(inner + lo).toFixed(6)}, right ${(inner - hi).toFixed(6)} (it shipped at 0.060, which reads as touching)`,
      );
      // AND THE RELEASE DID NOT MOVE. Narrowing the hood may not touch `bbMuzzleLocal`: the sim
      // fires from it, so a picture change that moved it would be the sixth round of the same bug.
      const w = new THREE.Vector3();
      exitNode.getWorldPosition(w);
      const mz = bbMuzzleLocal(p, which);
      const local = turretLocal(BB_DEFAULT_SPEC, mount);
      check(
        `hood-inside/${label} @${tag}: ...and the drawn lip is still exactly bbMuzzleLocal(pitch)`,
        Math.hypot(w.x - local.x + mz.back, w.y - local.y, w.z - mz.z) < 1e-9,
        `drawn (${(w.x - local.x).toFixed(6)}, ${w.z.toFixed(6)}) vs sim (${(-mz.back).toFixed(6)}, ${mz.z.toFixed(6)})`,
      );
    }

    // ── ZERO INTERPENETRATION, MOVING × FIXED, OVER THE WHOLE ENVELOPE ──────────────────────
    // Two exemptions, by NAME, and each is a pair a BOX test cannot adjudicate rather than one
    // nobody looked at:
    //  · the SHAFT — the arms' pivot boss is journalled on it, and a boss and its shaft share an
    //    axis by definition;
    //  · the TURRET PLATE — the NECTAR hood's tail dips 0.14 in BELOW it at full elevation, which
    //    is legal because it goes through the FEED SLOT. The slot is a hole, so the plate's
    //    triangles around it have boxes that reach into open air, and a box test reads that as
    //    contact (measured: 81 pairs, POLLEN 0). The vertex statement below is what replaces it,
    //    and it is stricter than a box: every moving vertex is above the plate or inside the slot.
    {
      let hits = 0;
      let worst = '';
      let throughPlate = 0;
      let where = '';
      const N = 41;
      const plateTop = BB_TURRET_PLATE_TOP_Z - BB_TURRET_AXLE_Z; // the plate's top face, axle frame
      for (let i = 0; i < N; i++) {
        const p = BB_TURRET_PITCH_MIN + ((BB_TURRET_PITCH_MAX - BB_TURRET_PITCH_MIN) * i) / (N - 1);
        pose(p);
        const mv = hoodMeshes.map((m) => ({ m, t: triBoxes(m) }));
        for (const f of meshes) {
          if (moving.has(f) || f.name === 'bb-turret-shaft' || f.name === 'bb-turret-plate') continue;
          const ft = triBoxes(f);
          for (const { m, t } of mv) {
            for (const a of t) {
              for (const b of ft) {
                if (!a.intersectsBox(b)) continue;
                hits++;
                if (!worst) worst = `${m.name} × ${f.name} @${((p * 180) / Math.PI).toFixed(0)}°`;
              }
            }
          }
        }
        // …and the plate, per VERTEX, in its own frame: below its top face only through the slot
        for (const m of hoodMeshes) {
          const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute;
          for (let k = 0; k < pos.count; k++) {
            const v = new THREE.Vector3().fromBufferAttribute(pos, k).applyMatrix4(m.matrixWorld).applyMatrix4(axleInv);
            if (v.z >= plateTop - 1e-6) continue;
            const inSlot =
              v.x >= H.slotBackX - H.axleX - 1e-6 && v.x <= H.slotFrontX - H.axleX + 1e-6 && Math.abs(v.y) <= H.slotHalfW + 1e-6;
            if (inSlot) continue;
            throughPlate++;
            if (!where) where = `${m.name} (${v.x.toFixed(3)}, ${v.y.toFixed(3)}, ${v.z.toFixed(3)}) @${((p * 180) / Math.PI).toFixed(0)}°`;
          }
        }
      }
      check(
        `hood-inside/${label}: nothing on the pitch node touches anything fixed, at any of ${N} elevations`,
        hits === 0,
        hits === 0 ? 'triangle-AABB is conservative, so this is a proof and not a sample' : `${hits} overlapping triangle boxes — first ${worst}`,
      );
      check(
        `hood-inside/${label}: ...and where it passes the turret plate it passes through the FEED SLOT, nowhere else`,
        throughPlate === 0,
        where || `slot x [${H.slotBackX.toFixed(2)}, ${H.slotFrontX.toFixed(2)}] ±${H.slotHalfW.toFixed(2)} (the NECTAR tail is the only part that ever goes below)`,
      );
    }

    // ── A SIDE PLATE IS ONE CONTINUOUS SOLID ────────────────────────────────────────────────
    // An extrusion of ONE outline with no holes is a closed genus-0 surface: one component, no
    // boundary edge anywhere, χ = V − E + F = 2. A slot or a hood-shaped hole would make it
    // genus 1 (χ = 0) and a split would make it two components; either shows here, and neither can
    // be argued away. The bosses this plate is allowed are BLIND — it carries the shaft through a
    // bearing, not through a cut — so the count it is held to is zero boundary loops.
    for (const plate of meshes.filter((m) => m.name === 'bb-turret-side-plate')) {
      const pos = plate.geometry.getAttribute('position') as THREE.BufferAttribute;
      const idx = plate.geometry.getIndex();
      const n = idx ? idx.count : pos.count;
      const ids = new Map<string, number>();
      const vid = (j: number): number => {
        const v = new THREE.Vector3().fromBufferAttribute(pos, j);
        const k = `${v.x.toFixed(5)},${v.y.toFixed(5)},${v.z.toFixed(5)}`;
        let id = ids.get(k);
        if (id === undefined) {
          id = ids.size;
          ids.set(k, id);
        }
        return id;
      };
      const faces: [number, number, number][] = [];
      for (let i = 0; i < n; i += 3) {
        const a = vid(idx ? idx.getX(i) : i);
        const b = vid(idx ? idx.getX(i + 1) : i + 1);
        const c = vid(idx ? idx.getX(i + 2) : i + 2);
        if (a !== b && b !== c && a !== c) faces.push([a, b, c]); // welding makes some degenerate
      }
      const edges = new Map<string, number>();
      const ek = (a: number, b: number): string => (a < b ? `${a}|${b}` : `${b}|${a}`);
      const parent = new Map<number, number>();
      const find = (x: number): number => {
        let r = x;
        while ((parent.get(r) ?? r) !== r) r = parent.get(r) as number;
        return r;
      };
      for (let i = 0; i < ids.size; i++) parent.set(i, i);
      // ⚠️ each union reads its roots AFTER the one before it (2026-10-10). Reading `c`'s root
      // first and joining `a`'s to `b`'s after could leave it stale — when `a` and `c` already
      // shared a root — and the second union then closed a cycle that `find` never left: the lane
      // hung here on the High side plate (a bevelled extrusion of the profile's corners).
      const union = (x: number, y: number): void => {
        const rx = find(x);
        const ry = find(y);
        if (rx !== ry) parent.set(rx, ry);
      };
      for (const [a, b, c] of faces) {
        for (const [q, s] of [[a, b], [b, c], [c, a]] as const) edges.set(ek(q, s), (edges.get(ek(q, s)) ?? 0) + 1);
        union(a, b);
        union(b, c);
      }
      const comps = new Set([...parent.keys()].map(find)).size;
      const boundary = [...edges.values()].filter((c) => c === 1).length;
      const chi = ids.size - edges.size + faces.length;
      check(
        `hood-inside/${label}: the side plate is ONE piece with no slot and no hole for the hood`,
        comps === 1 && boundary === 0 && chi === 2,
        `${comps} component(s), ${boundary} boundary edge(s), χ=${chi} → genus ${(2 - chi) / 2} (a slot reads χ=0, a split reads 2 components)`,
      );
    }

    // ── …AND IT IS THE *ONLY* PLATE ON ITS SIDE, FROM THE MOTOR MOUNT TO THE MUZZLE ─────────
    //
    // ⚠️ **OWNER, 2026-09-21, SECOND CORRECTION ON THIS MECHANISM: "The parallel plates of the
    // shooter has a split. The plate in the back that mounts the motor and the plate that retains
    // the flywheel should be the same plate."** The χ test above only ever saw ONE mesh at a time,
    // so it said "one piece" about a part that was one of TWO per side: the plate stopped at the
    // hood's radius (−3.917 in the axle frame, POLLEN) and a 1.47 × 0.22-in EAR carried the motor
    // from 0.63 in further back, in the plate's own plane, with the feed wall's perpendicular face
    // in the gap. A per-mesh check cannot see that. These are about the SET of meshes.
    {
      pose(BB_TURRET_PITCH_MIN);
      const plates = meshes.filter((m) => m.name === 'bb-turret-side-plate');
      const axleV = (m: THREE.Mesh): THREE.Vector3[] => {
        const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute;
        const out: THREE.Vector3[] = [];
        for (let i = 0; i < pos.count; i++)
          out.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).applyMatrix4(axleInv));
        return out;
      };
      const boxes = plates.map((m) => new THREE.Box3().setFromPoints(axleV(m)));
      // each plate is PLANAR — its whole length lies in one |y| band, one plate thickness wide —
      // and the two are mirror images, which is what makes them one part and its reflection
      const bands = boxes.map((b) => [Math.min(Math.abs(b.min.y), Math.abs(b.max.y)), Math.max(Math.abs(b.min.y), Math.abs(b.max.y))]);
      check(
        `hood-inside/${label}: exactly TWO side plates, one per side, mirror images at one |y| each`,
        plates.length === 2 &&
          boxes.every((b, i) => Math.abs(bands[i][1] - bands[i][0] - BB_SHOOTER_PLATE_T) < 1e-6 && b.min.y * b.max.y > 0) &&
          boxes[0].min.y * boxes[1].min.y < 0 &&
          Math.abs(bands[0][0] - bands[1][0]) < 1e-6 &&
          Math.abs(bands[0][1] - bands[1][1]) < 1e-6 &&
          Math.abs(boxes[0].min.x - boxes[1].min.x) < 1e-6 &&
          Math.abs(boxes[0].max.x - boxes[1].max.x) < 1e-6 &&
          Math.abs(boxes[0].min.z - boxes[1].min.z) < 1e-6 &&
          Math.abs(boxes[0].max.z - boxes[1].max.z) < 1e-6,
        `${plates.length} plate(s); y ${boxes.map((b) => `[${b.min.y.toFixed(3)}, ${b.max.y.toFixed(3)}]`).join(' ')} (one thickness ${BB_SHOOTER_PLATE_T} each), x [${boxes[0].min.x.toFixed(3)}, ${boxes[0].max.x.toFixed(3)}], z [${boxes[0].min.z.toFixed(3)}, ${boxes[0].max.z.toFixed(3)}]`,
      );
      // ONE PLATE SPANS THE WHOLE MACHINE: the motor's mounting station at the back, the flywheel
      // axle it journals in the middle, and the front standoffs at the nose. Measured off the
      // drawn mesh's own x-extent, not off the constants it was built from.
      const braceFront = Math.max(...BB_TURRET_BRACES.map((s) => Math.cos(s.th) * s.r + BB_TURRET_BRACE_R));
      const motorAxis = -H.motorR;
      check(
        `hood-inside/${label}: ...and each one reaches from the motor's mount past the axle to the exit standoffs`,
        boxes.every((b) => b.min.x <= motorAxis - BB_TURRET_MOTOR_R - 1e-6 && b.max.x >= braceFront - 1e-6 && b.min.x < 0 && b.max.x > 0),
        `plate x [${boxes[0].min.x.toFixed(3)}, ${boxes[0].max.x.toFixed(3)}] vs motor axis ${motorAxis.toFixed(3)} (can rear ${(motorAxis - BB_TURRET_MOTOR_R).toFixed(3)}), axle 0.000, front standoff ${braceFront.toFixed(3)}`,
      );
      // NOTHING ELSE MAY LIE IN A SIDE PLATE'S OWN PLANE. That is exactly what the ears were, and
      // it is the difference between a cross member and a second plate: a member SPANS the
      // channel (its y interval crosses the centreline); anything that does not must keep clear of
      // both plate bands. Two parts are in that class and both clear it — the hood's CHEEK
      // inboard by `BB_HOOD_SIDE_CLEAR`, and the belt outboard by 0.21 in (`BB_BELT_CLEAR` less
      // half the pulley's own width) — where an ear read 0.000 on both sides of the band.
      {
        const band = [H.plateGap / 2, H.plateGap / 2 + BB_SHOOTER_PLATE_T] as const;
        let intruder = '';
        let nearest = Infinity;
        for (const m of meshes) {
          if (m.name === 'bb-turret-side-plate') continue;
          const ys = axleV(m).map((v) => v.y);
          const lo = Math.min(...ys);
          const hi = Math.max(...ys);
          if (lo < 0 && hi > 0) continue; // a cross member: it spans the channel
          const a = Math.min(Math.abs(lo), Math.abs(hi));
          const b = Math.max(Math.abs(lo), Math.abs(hi));
          if (b > band[0] && a < band[1]) intruder = `${m.name} at |y| [${a.toFixed(3)}, ${b.toFixed(3)}] inside the plate's own [${band[0].toFixed(3)}, ${band[1].toFixed(3)}]`;
          else nearest = Math.min(nearest, a >= band[1] ? a - band[1] : band[0] - b);
        }
        check(
          `hood-inside/${label}: ...and NOTHING else lies in a plate's plane — no second "rear plate", only members that cross the channel`,
          intruder === '',
          intruder || `nearest part that does not span the channel clears the plate band by ${nearest.toFixed(3)} in (the ears read 0.000 — they were the plate's own plane)`,
        );
      }
    }

    // ── AND THE FLYWHEEL IS BLACK, WHATEVER THE SPEC SAYS ───────────────────────────────────
    // Three accents, because one accent that happens to be near-black would pass by accident.
    for (const accent of ['magenta', 'red', 'white'] as const) {
      const t = buildTurret({ ...BB_DEFAULT_SPEC, accent }, mount, which);
      let hex: string | undefined;
      t.traverse((o) => {
        if (o.name === 'bb-turret-flywheel') hex = ((o as THREE.Mesh).material as THREE.MeshStandardMaterial).color.getHexString();
      });
      check(`hood-inside/${label}: the flywheel is base black under accent "${accent}"`, hex === '12161c', String(hex));
    }
  }

  // ── A DUMPER HAS NO HOOD AT ALL, WHICH IS WHY ITS RELEASE IS FLAT ─────────────────────────
  // `buildDumper` is not exported and `buildRobotGroup` needs a DOM canvas for the sign, so this
  // is the one thing here read off the SOURCE rather than the mesh: the dumper branch builds
  // `bb-dump-arm` and names no turret part. `bbMuzzleZ`'s own leak guard (ROBOT lane) is the other
  // half — a dumper's release stays `BB_LAUNCH_Z0` at every pitch.
  {
    const src = readFileSync(join(root, 'src', 'games', 'biobuzz', 'scene', 'renderRobots.ts'), 'utf8');
    const from = src.indexOf('function buildDumper(');
    const to = src.indexOf('\nexport function buildRobotGroup(', from);
    const body = src.slice(from, to > from ? to : undefined);
    check(
      'a DUMPER builds no hood and no shooter side plates — nothing for a hood to mesh with',
      from > 0 && to > from && !/bb-turret-|hood/i.test(body) && body.includes("arm.name = 'bb-dump-arm'"),
      `${body.length} chars of buildDumper scanned`,
    );
  }
}

/**
 * FREE CAM (owner, 2026-09-21) — `graphics/freeCam.ts`'s pure state math, checked with no GPU
 * and no scene: the clamps, the reset framing, and the closed-form pose every frame derives from
 * a `FreeCamState`. The SMOOTHING is not here — it lives in `scene/renderCameras.ts` (a
 * `render*`-named file), because it needs `Math.pow`, which this lane's `graphics/` cannot use
 * (see `freeCam.ts`'s own header). `graphicsChecks` above already asserts the whole `graphics/`
 * directory imports neither `three` nor `scene/`; this function pins that rule against this one
 * file too, by name, since the owner spec calls it out specifically.
 */
function freeCamChecks(check: Check): void {
  // ---- clamps hold under extreme input ------------------------------------------------------
  {
    const base: FreeCamState = { yaw: 0, pitch: 0, dist: 100, target: [0, 0] };

    const orbited = orbitFreeCam(base, 1e9, 1e9);
    check(
      'freeCam/clamp: an extreme orbit still clamps pitch into its own envelope',
      orbited.pitch >= FREE_CAM_PITCH_MIN - 1e-9 && orbited.pitch <= FREE_CAM_PITCH_MAX + 1e-9,
      String(orbited.pitch),
    );
    check('freeCam/clamp: an extreme orbit leaves yaw finite (unbounded, but never NaN/Infinity)', Number.isFinite(orbited.yaw), String(orbited.yaw));
    const orbitedNeg = orbitFreeCam(base, -1e9, -1e9);
    check(
      'freeCam/clamp: an extreme NEGATIVE orbit still clamps pitch',
      orbitedNeg.pitch >= FREE_CAM_PITCH_MIN - 1e-9 && orbitedNeg.pitch <= FREE_CAM_PITCH_MAX + 1e-9,
      String(orbitedNeg.pitch),
    );

    // `dollyFreeCam` takes an already-computed multiplicative FACTOR (the caller,
    // `renderCameras.ts`, is what turns a wheel `deltaY` into one — see that file's own note on
    // why the exponential lives there and not here), so an "extreme dolly" is an extreme factor.
    const dolliedIn = dollyFreeCam(base, 1e-9);
    check('freeCam/clamp: an extreme dolly IN never reaches, let alone crosses, the target', dolliedIn.dist >= FREE_CAM_DIST_MIN - 1e-9, String(dolliedIn.dist));
    const dolliedOut = dollyFreeCam(base, 1e9);
    check('freeCam/clamp: an extreme dolly OUT stays at or under the ceiling', dolliedOut.dist <= FREE_CAM_DIST_MAX + 1e-9, String(dolliedOut.dist));
    // and the sentinel path (an overflowed/underflowed factor, which a genuinely pathological
    // `deltaY` could produce) clamps the same way rather than propagating a non-finite distance.
    const dolliedInf = dollyFreeCam(base, Infinity);
    check('freeCam/clamp: a dolly factor of +Infinity clamps to the ceiling, not NaN', dolliedInf.dist === FREE_CAM_DIST_MAX, String(dolliedInf.dist));
    const dolliedZero = dollyFreeCam(base, 0);
    check('freeCam/clamp: a dolly factor of 0 clamps to the floor, not 0', dolliedZero.dist === FREE_CAM_DIST_MIN, String(dolliedZero.dist));

    const panned = panFreeCam(base, 1e9, 1e9);
    check(
      'freeCam/clamp: an extreme pan stays inside the field bounds + margin, x',
      Math.abs(panned.target[0]) <= BB_HALF_X + BB_VIEW_MARGIN + 1e-6,
      String(panned.target[0]),
    );
    check(
      'freeCam/clamp: an extreme pan stays inside the field bounds + margin, y',
      Math.abs(panned.target[1]) <= BB_HALF_Y + BB_VIEW_MARGIN + 1e-6,
      String(panned.target[1]),
    );
    const pannedNeg = panFreeCam(base, -1e9, -1e9);
    check(
      'freeCam/clamp: an extreme pan the OTHER way also stays inside bounds',
      Math.abs(pannedNeg.target[0]) <= BB_HALF_X + BB_VIEW_MARGIN + 1e-6 && Math.abs(pannedNeg.target[1]) <= BB_HALF_Y + BB_VIEW_MARGIN + 1e-6,
    );

    // a real UI event can never hand this module a NaN or an Infinity (a `deltaY`/`clientX`
    // delta is always a real number), but the clamp is the first thing a fuzzer would reach for,
    // and a clamp that lets one non-finite field slip through the whole state is not a clamp.
    const garbage = clampFreeCam({ yaw: NaN, pitch: NaN, dist: NaN, target: [NaN, Infinity] });
    check(
      'freeCam/clamp: NaN/Infinity input clamps to finite, in-range values throughout',
      [garbage.yaw, garbage.pitch, garbage.dist, ...garbage.target].every((v) => Number.isFinite(v)),
      JSON.stringify(garbage),
    );
  }

  // ---- reset equals the default, for BOTH alliances, and is deterministic ------------------
  {
    for (const alliance of ['red', 'blue'] as const) {
      const viewAngle = viewAngleOf(alliance);
      const a = defaultFreeCam(viewAngle);
      const b = defaultFreeCam(viewAngle);
      check(
        `freeCam/reset: ${alliance}'s default framing is deterministic (same viewAngle in, same state out)`,
        a.yaw === b.yaw && a.pitch === b.pitch && a.dist === b.dist && a.target[0] === b.target[0] && a.target[1] === b.target[1],
      );
      check(`freeCam/reset: ${alliance}'s default is already inside every clamp`, JSON.stringify(a) === JSON.stringify(clampFreeCam(a)));
      check(`freeCam/reset: ${alliance}'s default looks at the field centre`, a.target[0] === 0 && a.target[1] === 0);
    }
    const red = defaultFreeCam(viewAngleOf('red'));
    const blue = defaultFreeCam(viewAngleOf('blue'));
    check("freeCam/reset: red and blue reset to DIFFERENT framings (each faces its own wall)", red.yaw !== blue.yaw, `${red.yaw} vs ${blue.yaw}`);
    // `yaw` is the azimuth FROM the target TO the eye, so two alliances standing on opposite
    // walls put the two eyes on exactly opposite sides of the field — π apart.
    const wrapped = Math.atan2(Math.sin(red.yaw - blue.yaw), Math.cos(red.yaw - blue.yaw));
    check('freeCam/reset: red and blue reset to OPPOSITE azimuths (π apart)', Math.abs(Math.abs(wrapped) - Math.PI) < 1e-9, String(wrapped));
  }

  // ---- the pose looks AT the target from the stated distance/angles, tolerance 1e-6 --------
  {
    const cases: FreeCamState[] = [
      { yaw: 0, pitch: FREE_CAM_PITCH_MIN, dist: FREE_CAM_DIST_MIN, target: [0, 0] },
      { yaw: Math.PI / 3, pitch: (45 * Math.PI) / 180, dist: 200, target: [30, -40] },
      { yaw: -2.7, pitch: FREE_CAM_PITCH_MAX, dist: FREE_CAM_DIST_MAX, target: [-BB_HALF_X, BB_HALF_Y] },
      defaultFreeCam(viewAngleOf('red')),
      defaultFreeCam(viewAngleOf('blue')),
    ];
    for (const s of cases) {
      const pose = freeCamPose(s);
      const [ex, ey, ez] = pose.eye;
      const [tx, ty, tz] = pose.target;
      check("freeCam/pose: the target is the state's own target, on the floor", tx === s.target[0] && ty === s.target[1] && tz === 0);
      const dx = ex - tx;
      const dy = ey - ty;
      const dz = ez - tz;
      const dist = Math.hypot(dx, dy, dz);
      check('freeCam/pose: the eye sits exactly `dist` from the target', Math.abs(dist - s.dist) < 1e-6, `${dist} vs ${s.dist}`);
      const pitch = Math.atan2(dz, Math.hypot(dx, dy));
      check("freeCam/pose: the eye's elevation IS the state's pitch", Math.abs(pitch - s.pitch) < 1e-6, `${pitch} vs ${s.pitch}`);
      const yaw = Math.atan2(dy, dx);
      const yawDiff = Math.abs(Math.atan2(Math.sin(yaw - s.yaw), Math.cos(yaw - s.yaw)));
      check("freeCam/pose: the eye's azimuth IS the state's yaw", yawDiff < 1e-6, `${yaw} vs ${s.yaw}`);
    }
  }

  // ---- mouse layouts (owner, 2026-09-21: middle-drag pans; CAD presets) ----------------------
  {
    // THE GROUND FOLLOWS THE CURSOR. Eye on the -x side looking +x (yaw = PI): screen-right is
    // -y, so a drag RIGHT must move the look-at point to +y, and a drag DOWN must move it +x.
    const grab: FreeCamState = { yaw: Math.PI, pitch: 0.6, dist: 100, target: [0, 0] };
    const right = panFreeCam(grab, 100, 0).target;
    const down = panFreeCam(grab, 0, 100).target;
    check('freeCam/pan: dragging right slides the field right (the look-at point moves screen-left)', right[1] > 1 && Math.abs(right[0]) < 1e-6, String(right));
    check('freeCam/pan: dragging down slides the field toward the viewer (the look-at point moves away)', down[0] > 1 && Math.abs(down[1]) < 1e-6, String(down));
    // THE FULL MAPPING TABLE, one row per preset — every chord that IS a gesture, and the
    // no-modifier/other-modifier cases that must be nothing at all. Written out rather than
    // derived from the same table the code reads, which would assert nothing.
    type Row = [button: number, mods: string, want: FreeCamGesture | null];
    const M = (s: string) => ({ shift: s.includes('S'), ctrl: s.includes('C'), alt: s.includes('A') });
    const TABLE: Record<Exclude<FreeCamPreset, 'custom'>, readonly Row[]> = {
      // DSIM is ONSHAPE plus left-drag orbit and shift+left pan (owner: "DSIM default should
      // also be very close to how the onshape one works").
      dsim: [
        [2, '', 'orbit'],
        [0, '', 'orbit'],
        [1, '', 'pan'],
        [2, 'C', 'pan'],
        [0, 'S', 'pan'],
        [2, 'S', null],
        [1, 'C', null],
        [0, 'C', null],
      ],
      // help.onshape.com, "View Navigation and the View Cube": 3D rotate = "Right-mouse-button
      // click, then drag"; 2D pan = "Ctrl + Right-mouse-button click, then drag / Middle-mouse-
      // button click, then drag". Left is SELECT and stays unbound.
      onshape: [
        [2, '', 'orbit'],
        [1, '', 'pan'],
        [2, 'C', 'pan'],
        [0, '', null],
        [0, 'S', null],
        [1, 'S', null],
        [2, 'S', null],
      ],
      // SOLIDWORKS: middle drag rotates (help.solidworks.com, "Middle Mouse Button Functions");
      // Ctrl+middle pans and Shift+middle zooms (Autodesk's own SolidWorks mouse preset).
      solidworks: [
        [1, '', 'orbit'],
        [1, 'C', 'pan'],
        [1, 'S', 'zoom'],
        [0, '', null],
        [2, '', null],
        [1, 'SC', null],
      ],
      // Fusion preferences reference: "Zoom: Roll the middle mouse button or Ctrl + Shift +
      // middle mouse button. Pan: Middle mouse button. Orbit: Shift + middle mouse button."
      fusion: [
        [1, '', 'pan'],
        [1, 'S', 'orbit'],
        [1, 'SC', 'zoom'],
        [1, 'C', null],
        [0, '', null],
        [2, '', null],
      ],
      // Blender's own default keymap: `view3d.rotate` MIDDLEMOUSE, `view3d.move` shift+MIDDLE,
      // `view3d.zoom` ctrl+MIDDLE.
      blender: [
        [1, '', 'orbit'],
        [1, 'S', 'pan'],
        [1, 'C', 'zoom'],
        [1, 'SC', null],
        [0, '', null],
        [2, '', null],
      ],
    };
    for (const preset of Object.keys(TABLE) as (keyof typeof TABLE)[]) {
      const nav = freeCamNavFor(preset);
      for (const [button, mods, want] of TABLE[preset]) {
        const got = freeCamGesture(nav, button, M(mods));
        check(`freeCam/nav: ${preset} — button ${button}${mods ? ` +${mods}` : ''} is ${want ?? 'nothing'}`, got === want, String(got));
      }
      // ALT IS IGNORED BY A PRESET, so Onshape's own `Alt + right-drag` constrained rotate lands
      // on a plain orbit here rather than on nothing at all.
      for (const [button, mods, want] of TABLE[preset]) {
        check(`freeCam/nav: ${preset} — alt does not change button ${button}${mods ? ` +${mods}` : ''}`, freeCamGesture(nav, button, M(`${mods}A`)) === want);
      }
    }
    // a layout nobody can aim with is the failure that matters: every preset must reach BOTH
    // orbit and pan from some button + modifier, and must ignore the back/forward buttons.
    const combos = ['', 'S', 'C', 'SC'].map(M);
    for (const preset of FREE_CAM_PRESETS) {
      const nav = freeCamNavFor(preset);
      const reach = new Set<string | null>();
      for (const b of [0, 1, 2]) for (const m of combos) reach.add(freeCamGesture(nav, b, m));
      check(`freeCam/nav: ${preset} can both orbit and pan`, reach.has('orbit') && reach.has('pan'), [...reach].join(','));
      check(`freeCam/nav: ${preset} ignores mouse buttons 3 and 4`, freeCamGesture(nav, 3, M('')) === null && freeCamGesture(nav, 4, M('')) === null);
      check(`freeCam/nav: ${preset} has a label and a hint`, FREE_CAM_PRESET_LABEL[preset].length > 0 && FREE_CAM_PRESET_HINT[preset].length > 10);
    }
    // the scene must ASK the table rather than hardcode buttons, and must cancel the middle
    // press's autoscroll or a middle-drag dies after its first pixel on Windows.
    const scene = readFileSync(join(BIOBUZZ_DIR, 'scene', 'renderScene.ts'), 'utf8');
    check('freeCam/nav: renderScene routes the press through freeCamGesture', scene.includes('freeCamGesture(this.freeNav, e.button'));
    check('freeCam/nav: renderScene folds ⌘ into ctrl and passes alt through', scene.includes('e.ctrlKey || e.metaKey, alt: e.altKey'));
    check("freeCam/nav: renderScene cancels a middle press's autoscroll while the free camera is up", scene.includes("addEventListener('mousedown', onMouseDown)") && scene.includes('e.button === 1) e.preventDefault()'));
  }

  // ---- THE DIRECTION SENSES, pinned with explicit geometry ----------------------------------
  //
  // ⚠️ This block is the owner's 2026-09-21 report ("Onshape orbit is right drag but it is
  // reversed"). Yesterday's `freeOrbit` added `+dx·rate` to `yaw`, and d(eye)/d(yaw) is exactly
  // the camera's screen-RIGHT vector — so the EYE followed the cursor and the field went the
  // other way. Every CAD package drags the MODEL. The geometry below is stated in full so that a
  // future change cannot satisfy it by accident.
  {
    const nav = freeCamNavFor('onshape');
    // Eye on the −x side looking +x: yaw = π puts the eye at (−dist, 0), so screen-right is −y
    // and screen-left is +y.
    const s: FreeCamState = { yaw: Math.PI, pitch: 0.5, dist: 150, target: [0, 0] };
    const dragRight = freeCamOrbitDelta(nav, 100, 0, 0.006, 0.004);
    const afterRight = orbitFreeCam(s, dragRight.dYaw, dragRight.dPitch);
    const eyeRight = freeCamPose(afterRight).eye;
    check(
      'freeCam/sense: an orbit drag to the RIGHT swings the FIELD right — the eye goes screen-LEFT (+y here)',
      dragRight.dYaw < 0 && eyeRight[1] > 1,
      `dYaw ${dragRight.dYaw}, eye ${eyeRight}`,
    );
    const dragLeft = freeCamOrbitDelta(nav, -100, 0, 0.006, 0.004);
    const eyeLeft = freeCamPose(orbitFreeCam(s, dragLeft.dYaw, dragLeft.dPitch)).eye;
    check('freeCam/sense: and a drag to the LEFT is the mirror of it (the eye goes to −y)', eyeLeft[1] < -1, String(eyeLeft));
    // DOWN tips the field's top toward the viewer, i.e. the eye RISES. (Grab the front of a ball,
    // pull down, and its top rolls toward you.) This axis was already right and is NOT flipped.
    const dragDown = freeCamOrbitDelta(nav, 0, 100, 0.006, 0.004);
    const downPose = freeCamPose(orbitFreeCam(s, dragDown.dYaw, dragDown.dPitch));
    check(
      'freeCam/sense: an orbit drag DOWN raises the eye (the field tips its top toward the viewer)',
      dragDown.dPitch > 0 && downPose.eye[2] > freeCamPose(s).eye[2],
      `dPitch ${dragDown.dPitch}`,
    );
    const dragUp = freeCamOrbitDelta(nav, 0, -100, 0.006, 0.004);
    check('freeCam/sense: an orbit drag UP lowers the eye', freeCamPose(orbitFreeCam(s, dragUp.dYaw, dragUp.dPitch)).eye[2] < freeCamPose(s).eye[2]);
    // THE SPECTATOR ORBIT CAMERA IS THE HOUSE REFERENCE and has always gone this way: `orbitDrag`
    // does `orbitYaw -= dx · ORBIT_DRAG_YAW`, in the same yaw convention. Free cam disagreeing
    // with it was the bug, so the two are pinned to the same sign here.
    const cams = readFileSync(join(BIOBUZZ_DIR, 'scene', 'renderCameras.ts'), 'utf8');
    check('freeCam/sense: the spectator orbit still subtracts dx from its yaw (the sense free cam now matches)', /orbitYaw\s*-=\s*dx\s*\*\s*ORBIT_DRAG_YAW/.test(cams));
    check('freeCam/sense: free cam takes its orbit delta from the pure module, not from a sign written at the call site', cams.includes('freeCamOrbitDelta(freeNav, dx, dy'));

    // the INVERSIONS are the player putting either axis back, and each one moves only its own.
    const invX = { ...nav, invertOrbitX: true };
    const invY = { ...nav, invertOrbitY: true };
    const base = freeCamOrbitDelta(nav, 100, 100, 0.006, 0.004);
    const x = freeCamOrbitDelta(invX, 100, 100, 0.006, 0.004);
    const y = freeCamOrbitDelta(invY, 100, 100, 0.006, 0.004);
    check('freeCam/sense: invert orbit left/right flips ONLY the yaw', x.dYaw === -base.dYaw && x.dPitch === base.dPitch);
    check('freeCam/sense: invert orbit up/down flips ONLY the pitch', y.dPitch === -base.dPitch && y.dYaw === base.dYaw);
    // and the sensitivity is a plain multiplier on both
    const fast = freeCamOrbitDelta({ ...nav, orbitSpeed: 2 }, 100, 100, 0.006, 0.004);
    check('freeCam/sense: orbit sensitivity scales both axes', Math.abs(fast.dYaw - base.dYaw * 2) < 1e-12 && Math.abs(fast.dPitch - base.dPitch * 2) < 1e-12);
    // PAN: the gain is the sensitivity, negated when inverted, and inverting it really does send
    // the ground the other way.
    check('freeCam/sense: invert pan negates the gain', freeCamPanGain({ ...nav, invertPan: true }) === -1 && freeCamPanGain(nav) === 1);
    const pannedInv = panFreeCam(s, 100, 0, freeCamPanGain({ ...nav, invertPan: true })).target;
    check('freeCam/sense: an inverted pan dragged right moves the look-at point the other way', pannedInv[1] < -1, String(pannedInv));
    const pannedFast = panFreeCam(s, 100, 0, 2).target;
    const pannedSlow = panFreeCam(s, 100, 0, 1).target;
    check('freeCam/sense: pan sensitivity scales the travel', Math.abs(pannedFast[1] - pannedSlow[1] * 2) < 1e-9);
  }

  // ---- the wheel: per-preset default, and the override ---------------------------------------
  {
    // The two packages that PUBLISH a default agree with ours: Onshape's own navigation table
    // says "Scroll wheel up: Zoom in", and Blender's default keymap binds `WHEELINMOUSE` to
    // `view3d.zoom` with `delta 1`. The other two publish the buttons and not the wheel — see
    // `docs/biobuzz/free-cam-presets.md`.
    for (const preset of FREE_CAM_PRESETS) {
      const nav = freeCamNavFor(preset);
      check(`freeCam/wheel: ${preset} defaults to its own published direction`, freeCamWheelDir(nav) === FREE_CAM_PRESET_WHEEL[preset], freeCamWheelDir(nav));
      check(`freeCam/wheel: ${preset} — "preset default" is not a third behaviour`, nav.wheel === 'preset' && (freeCamWheelDir(nav) === 'in' || freeCamWheelDir(nav) === 'out'));
    }
    const onshape = freeCamNavFor('onshape');
    check('freeCam/wheel: onshape — forward zooms IN, as its table says', freeCamWheelDir(onshape) === 'in' && freeCamWheelSign(onshape) === 1);
    check('freeCam/wheel: the override beats the preset in both directions', freeCamWheelSign({ ...onshape, wheel: 'out' }) === -1 && freeCamWheelSign({ ...onshape, wheel: 'in' }) === 1);
    // END TO END, with `renderCameras.ts`'s own formula spelled out here: a FORWARD push is a
    // NEGATIVE `deltaY`, and on the default it must shorten the distance.
    const s: FreeCamState = { yaw: 1, pitch: 0.5, dist: 200, target: [0, 0] };
    const forward = (nav: typeof onshape): number => dollyFreeCam(s, Math.exp(-100 * freeCamWheelSign(nav) * 1 * 0.0012)).dist;
    check('freeCam/wheel: a forward push zooms IN on the default', forward(onshape) < s.dist, String(forward(onshape)));
    check('freeCam/wheel: a forward push zooms OUT once the player inverts it', forward({ ...onshape, wheel: 'out' }) > s.dist);
    const slow = dollyFreeCam(s, Math.exp(-100 * 1 * 0.5 * 0.0012)).dist;
    const fastD = dollyFreeCam(s, Math.exp(-100 * 1 * 2 * 0.0012)).dist;
    check('freeCam/wheel: zoom sensitivity moves the same notch further', fastD < slow && slow < s.dist, `${fastD} < ${slow} < ${s.dist}`);
    const cams = readFileSync(join(BIOBUZZ_DIR, 'scene', 'renderCameras.ts'), 'utf8');
    check('freeCam/wheel: the camera applies the sign and the sensitivity, not the listener', cams.includes('freeCamWheelSign(freeNav) * freeNav.zoomSpeed * FREE_DOLLY_RATE'));
  }

  // ---- zoom to cursor keeps the point under the cursor exactly where it is --------------------
  {
    // The invariant that MAKES it true, checked rather than eyeballed: scaling the camera about
    // the floor point `P` leaves every direction from the eye to `P` unchanged (the eye only
    // slides along the line through `P`) and leaves the view direction unchanged — so `P` keeps
    // its screen position whatever the projection is.
    const s: FreeCamState = { yaw: 2.1, pitch: 0.5, dist: 200, target: [10, -20] };
    const P: [number, number, number] = [35, 12, 0];
    for (const f of [0.8, 1.25]) {
      const n = dollyFreeCamToward(s, f, P[0], P[1]);
      check(`freeCam/cursor: f=${f} — the dolly itself is unchanged (dist × f), and no clamp bit`, Math.abs(n.dist - s.dist * f) < 1e-9, String(n.dist));
      check(`freeCam/cursor: f=${f} — yaw and pitch are untouched`, n.yaw === s.yaw && n.pitch === s.pitch);
      const e0 = freeCamPose(s).eye;
      const e1 = freeCamPose(n).eye;
      const ok = [0, 1, 2].every((i) => Math.abs(e1[i] - P[i] - (e0[i] - P[i]) * f) < 1e-9);
      check(`freeCam/cursor: f=${f} — the eye moves exactly along the line through the cursor point`, ok, `${e0} -> ${e1}`);
      const t1 = freeCamPose(n).target;
      const tOk = [0, 1, 2].every((i) => Math.abs(t1[i] - P[i] - (freeCamPose(s).target[i] - P[i]) * f) < 1e-9);
      check(`freeCam/cursor: f=${f} — and so does the look-at point, so the view direction is identical`, tOk, String(t1));
    }
    // zooming toward the point you are ALREADY looking at is the ordinary dolly, to the bit.
    const same = dollyFreeCamToward(s, 0.8, s.target[0], s.target[1]);
    check('freeCam/cursor: with the cursor on the look-at point it IS the plain dolly', JSON.stringify(same) === JSON.stringify(dollyFreeCam(s, 0.8)));
    // a non-finite cursor point (an unprojection that degenerated) falls back rather than
    // poisoning the target
    check('freeCam/cursor: a non-finite cursor point falls back to the plain dolly', JSON.stringify(dollyFreeCamToward(s, 0.8, NaN, 0)) === JSON.stringify(dollyFreeCam(s, 0.8)));
    check('freeCam/cursor: it is OFF by default — only Blender documents the behaviour, as one you enable', FREE_CAM_NAV_DEFAULT.zoomToCursor === false);
    const scene = readFileSync(join(BIOBUZZ_DIR, 'scene', 'renderScene.ts'), 'utf8');
    check('freeCam/cursor: the wheel listener hands the camera the cursor in clip space', scene.includes('this.cameras.freeDolly(e.deltaY, this.ndcOf(e))'));
    const cams = readFileSync(join(BIOBUZZ_DIR, 'scene', 'renderCameras.ts'), 'utf8');
    check('freeCam/cursor: the camera only consults it when the device asked for it', cams.includes('freeNav.zoomToCursor && ndc ? floorUnder('));
  }

  // ---- the CUSTOM layout: capture, steal, and what an unbound gesture does --------------------
  {
    const b = (button: 0 | 1 | 2, shift = false, ctrl = false, alt = false): FreeCamBind => ({ button, shift, ctrl, alt });
    const nav = freeCamNavFor('custom');
    check('freeCam/custom: an untouched custom layout is already usable (orbit, pan and zoom all bound)', !!nav.custom.orbit && !!nav.custom.pan && !!nav.custom.zoom);
    check('freeCam/custom: and it is Onshape-shaped — right orbits, middle pans', freeCamGesture(nav, 2, { shift: false, ctrl: false, alt: false }) === 'orbit' && freeCamGesture(nav, 1, { shift: false, ctrl: false, alt: false }) === 'pan');
    // STEALING, the key binder's own policy: the chord moves, the loser goes UNBOUND.
    const stolen = bindFreeCamCustom(nav.custom, 'pan', b(2));
    check('freeCam/custom: binding pan to a chord orbit held STEALS it', stolen.pan?.button === 2 && stolen.orbit === null);
    const navStolen = { ...nav, custom: stolen };
    check('freeCam/custom: and the stolen-from gesture then answers to nothing', freeCamGesture(navStolen, 2, { shift: false, ctrl: false, alt: false }) === 'pan');
    check('freeCam/custom: an unbound gesture is simply unreachable, never a fallback to a preset', ![0, 1, 2].some((btn) => freeCamGesture(navStolen, btn, { shift: false, ctrl: false, alt: false }) === 'orbit'));
    // a DIFFERENT chord on the same button does not steal — the modifiers are part of it.
    const kept = bindFreeCamCustom(nav.custom, 'zoom', b(2, true));
    check('freeCam/custom: shift+right does not steal plain right', kept.orbit?.button === 2 && kept.zoom?.shift === true);
    // ALT IS EXACT in a custom layout (it is ignored only by the PRESETS), or two of the
    // player's own bindings would be indistinguishable.
    const withAlt = { ...nav, custom: bindFreeCamCustom(nav.custom, 'zoom', b(0, false, false, true)) };
    check('freeCam/custom: alt+left is a gesture, and plain left is not', freeCamGesture(withAlt, 0, { shift: false, ctrl: false, alt: true }) === 'zoom' && freeCamGesture(withAlt, 0, { shift: false, ctrl: false, alt: false }) === null);
    check('freeCam/custom: the keycap label spells the whole chord', freeCamBindLabel(b(1, true, true, true)) === 'Ctrl+Shift+Alt+Middle' && freeCamBindLabel(null) === 'Unbound');
    const ui = readFileSync(join(root, 'src', 'ui', 'GraphicsSection.tsx'), 'utf8');
    check('freeCam/custom: the capture effect depends on `capture` alone, with the nav in a ref', ui.includes('navRef.current') && /\}, \[capture\]\);/.test(ui));
    check('freeCam/custom: Escape cancels a capture rather than binding anything', ui.includes("if (e.key === 'Escape')"));
  }

  // ---- ONE key, coerced field by field, and an older blob still loads -------------------------
  {
    const d = FREE_CAM_NAV_DEFAULT;
    check('freeCam/store: an absent or corrupt blob is the default, whole', JSON.stringify(coerceFreeCamNav(null)) === JSON.stringify(d) && JSON.stringify(coerceFreeCamNav('nope')) === JSON.stringify(d) && JSON.stringify(coerceFreeCamNav({})) === JSON.stringify(d));
    check('freeCam/store: an unknown preset falls back to dsim, which is the one that must exist', coerceFreeCamNav({ preset: 'catia' }).preset === 'dsim');
    // ⚠️ THE FIRST SHIPPED SHAPE was `{ preset, invertZoom }`. A device that stored `invertZoom:
    // true` asked for "forward zooms out" and must still get it.
    const old = coerceFreeCamNav({ preset: 'onshape', invertZoom: true });
    check('freeCam/store: an OLD blob keeps its preset and its inverted wheel', old.preset === 'onshape' && old.wheel === 'out' && freeCamWheelSign(old) === -1);
    const oldPlain = coerceFreeCamNav({ preset: 'blender', invertZoom: false });
    check('freeCam/store: an old blob that never inverted follows its preset', oldPlain.wheel === 'preset' && freeCamWheelDir(oldPlain) === FREE_CAM_PRESET_WHEEL.blender);
    check('freeCam/store: every new field defaults on an old blob', old.smoothing === true && old.zoomToCursor === false && old.orbitSpeed === 1 && old.custom.orbit?.button === 2);
    // per-field degradation, not per-blob
    const mixed = coerceFreeCamNav({ preset: 'fusion', wheel: 'sideways', orbitSpeed: 'fast', panSpeed: 99, zoomSpeed: -3, smoothing: 0, invertPan: 1, custom: { orbit: { button: 7 }, zoom: null } });
    check('freeCam/store: a bad wheel value degrades to the preset default alone', mixed.preset === 'fusion' && mixed.wheel === 'preset');
    check('freeCam/store: a non-numeric speed is 1 and an out-of-range one clamps', mixed.orbitSpeed === 1 && mixed.panSpeed === 4 && mixed.zoomSpeed === 0.25);
    check('freeCam/store: only a literal false turns smoothing off, and only a literal true inverts', mixed.smoothing === true && mixed.invertPan === false);
    check('freeCam/store: an illegal custom button is UNBOUND, and an explicit null stays null', mixed.custom.orbit === null && mixed.custom.zoom === null);
    check('freeCam/store: a custom entry the blob never mentioned keeps its default', mixed.custom.pan?.button === 1);
    check('freeCam/store: a full round trip is byte-identical', JSON.stringify(coerceFreeCamNav(JSON.parse(JSON.stringify(mixed)))) === JSON.stringify(mixed));
    // ONE key, so the whole thing survives or falls over together
    const keys = readFileSync(join(root, 'src', 'storageKeys.ts'), 'utf8');
    check('freeCam/store: it is still ONE storage key', (keys.match(/FREE_CAM_NAV_KEY/g) ?? []).length >= 1);
  }

  // ---- graphics/ still imports neither three nor scene/, pinned for this file by name -------
  {
    const src = readFileSync(join(BIOBUZZ_DIR, 'graphics', 'freeCam.ts'), 'utf8');
    check('freeCam/source: graphics/freeCam.ts does not import three', !/from\s+['"]three['"]/.test(src));
    check('freeCam/source: graphics/freeCam.ts does not import scene/', !/from\s+['"]\.\.\/scene\//.test(src));
  }
}

/**
 * DRIVER EYE (owner, 2026-09-21) — "Your height": the height-accurate BIOBUZZ 3D driver camera.
 * `graphics/driverEye.ts` is pure math (eye point, aim, clamps); this checks that math directly,
 * then wires `scene/renderCameras.ts`'s actual `createCameras()` against it for the two
 * behaviours that live in that file rather than in the pure module — falling all the way back
 * to the legacy fit when the setting is unset, and landing EXACTLY on `driverEyePoint`'s answer
 * when it is set.
 */
function driverEyeChecks(check: Check): void {
  const frameFor = (overrides: Partial<SceneFrame> = {}): SceneFrame => ({
    alpha: 0,
    viewAngle: viewAngleOf('blue'),
    camera: 'driver',
    width: 1600,
    height: 900,
    dpr: 1,
    ...overrides,
  });

  // ---- coerceDriverHeightIn: field-by-field, like every other stored setting -----------------
  {
    check('driverEye/coerce: null is the explicit "unset", passed through', coerceDriverHeightIn(null, 70) === null);
    check('driverEye/coerce: a value in range round-trips (to 0.1 in)', coerceDriverHeightIn(68.25, null) === 68.3);
    check(
      'driverEye/coerce: below the floor clamps UP to it, never falls back',
      coerceDriverHeightIn(DRIVER_HEIGHT_MIN_IN - 20, 70) === DRIVER_HEIGHT_MIN_IN,
    );
    check(
      'driverEye/coerce: above the ceiling clamps DOWN to it, never falls back',
      coerceDriverHeightIn(DRIVER_HEIGHT_MAX_IN + 20, 70) === DRIVER_HEIGHT_MAX_IN,
    );
    check('driverEye/coerce: NaN/junk falls back to what was already stored, not to null', coerceDriverHeightIn(Number.NaN, 70) === 70);
    check('driverEye/coerce: a non-number falls back the same way', coerceDriverHeightIn('5 ft 8 in', 70) === 70);
  }

  // ---- driverEyePoint: red/blue are point mirrors of each other through the field centre -----
  // (TOP mirrors to BOTTOM, not to TOP — see driverEye.ts's own header on why: point-mirroring
  // flips the y sign the role already encodes, and `bbRoleLabel` already resolves TOP/BOTTOM so
  // that the label means the same world-y sign on either alliance's own wall.)
  {
    const h = 70;
    const redTop = driverEyePoint('red', 'TOP', h);
    const blueBottom = driverEyePoint('blue', 'BOTTOM', h);
    const redBottom = driverEyePoint('red', 'BOTTOM', h);
    const blueTop = driverEyePoint('blue', 'TOP', h);
    check(
      "driverEye/mirror: red TOP is blue BOTTOM's point mirror through the field centre",
      Math.abs(redTop.x + blueBottom.x) < 1e-9 && Math.abs(redTop.y + blueBottom.y) < 1e-9 && redTop.z === blueBottom.z,
      `${JSON.stringify(redTop)} vs -${JSON.stringify(blueBottom)}`,
    );
    check(
      "driverEye/mirror: red BOTTOM is blue TOP's point mirror through the field centre",
      Math.abs(redBottom.x + blueTop.x) < 1e-9 && Math.abs(redBottom.y + blueTop.y) < 1e-9 && redBottom.z === blueTop.z,
      `${JSON.stringify(redBottom)} vs -${JSON.stringify(blueTop)}`,
    );
  }

  // ---- TOP vs BOTTOM differ by exactly the stated along-wall offset and NOTHING else ----------
  {
    for (const alliance of ['red', 'blue'] as const) {
      const h = 65;
      const top = driverEyePoint(alliance, 'TOP', h);
      const bottom = driverEyePoint(alliance, 'BOTTOM', h);
      const area = ALLIANCE_AREA[alliance];
      const expectedOffset = 2 * ROLE_ALONG_WALL_FRACTION * (area.y1 - area.y0);
      check(`driverEye/role: ${alliance} TOP and BOTTOM sit at the same x (the same wall)`, top.x === bottom.x, `${top.x} vs ${bottom.x}`);
      check(`driverEye/role: ${alliance} TOP and BOTTOM sit at the same eye height`, top.z === bottom.z);
      check(
        `driverEye/role: ${alliance} TOP/BOTTOM differ along the wall by exactly a quarter each way`,
        Math.abs(top.y - bottom.y - expectedOffset) < 1e-9,
        `${top.y - bottom.y} vs ${expectedOffset}`,
      );
    }
  }

  // ---- eye z tracks the height setting, less the vertex offset --------------------------------
  {
    for (const h of [DRIVER_HEIGHT_MIN_IN, 60, 70.4, DRIVER_HEIGHT_MAX_IN]) {
      const p = driverEyePoint('blue', 'TOP', h);
      check(`driverEye/z: eye height at ${h} in tracks height − ${EYE_VERTEX_OFFSET_IN}`, Math.abs(p.z - (h - EYE_VERTEX_OFFSET_IN)) < 1e-9, String(p.z));
    }
  }

  // ---- the point is inside the alliance area rect and outside the field -----------------------
  {
    for (const alliance of ['red', 'blue'] as const) {
      for (const role of ['TOP', 'BOTTOM'] as const) {
        const p = driverEyePoint(alliance, role, 66);
        const area = ALLIANCE_AREA[alliance];
        const inArea = p.x >= Math.min(area.x0, area.x1) - 1e-9 && p.x <= Math.max(area.x0, area.x1) + 1e-9 && p.y >= area.y0 - 1e-9 && p.y <= area.y1 + 1e-9;
        check(`driverEye/area: ${alliance} ${role} sits inside its own ALLIANCE_AREA rect`, inArea, JSON.stringify(p));
        check(`driverEye/area: ${alliance} ${role} sits outside the field`, Math.abs(p.x) > BB_HALF_X, String(p.x));
      }
      // and it is `STAND_BACK_IN` past the area's own field-side edge, not merely "outside".
      const p = driverEyePoint(alliance, 'TOP', 66);
      const area = ALLIANCE_AREA[alliance];
      const fieldSideX = Math.abs(area.x0) < Math.abs(area.x1) ? area.x0 : area.x1;
      check(`driverEye/area: ${alliance} stands STAND_BACK_IN behind its own wall`, Math.abs(Math.abs(p.x - fieldSideX) - STAND_BACK_IN) < 1e-9, String(p.x - fieldSideX));
    }
  }

  // ---- driverEyeAim: yaw/pitch point at field centre with no robot, and blend toward one ------
  {
    const eye = { x: -90, y: 0, z: 60 };
    const noRobot = driverEyeAim(eye, null);
    check('driverEye/aim: with no robot, yaw points toward field centre (+x from a red-side eye)', Math.abs(noRobot.yaw) < 1e-9, String(noRobot.yaw));
    const withRobot = driverEyeAim(eye, { x: 0, y: 40, z: 0 });
    check('driverEye/aim: a robot off to one side pulls the yaw off zero, toward it', withRobot.yaw > 1e-6, String(withRobot.yaw));
    check('driverEye/aim: yaw stays finite and pitch stays finite for an ordinary eye/robot pair', Number.isFinite(withRobot.yaw) && Number.isFinite(withRobot.pitch));
  }

  // ---- THE DRIVER SHOT (owner, 2026-11-04: "too wide and too far back ... There HAS to be a solution
  //      that shows both the field and the hive contents"). The rulings it keeps: the close edge in
  //      frame (2026-09-18), the hive fully visible and the whole field at all times, and a view that
  //      follows the robot (2026-09-24). A standing driver facing straight across, a solved pitch and
  //      a SHIFTED window the size of the player's lens; the eye steps back only as far as it needs.
  {
    const pts = fieldViewPoints(BB_HALF_X, BB_HALF_Y, WALL_H);
    const all = [...pts, ...HIVE_MOUTH_POINTS];
    const lensFor = (hfov: number, aspect: number): number => (vFovForScreen(hfov, aspect) * Math.PI) / 180;
    const stationOf = (alliance: 'red' | 'blue', role: DriverRole | null, h: number) => {
      if (role) {
        const at = driverEyePoint(alliance, role, h);
        return { at, fwd: { x: -Math.sign(at.x), y: 0 } };
      }
      const sx = alliance === 'red' ? -1 : 1;
      return { at: { x: sx * (BB_HALF_X + STAND_BACK_IN), y: 0, z: h - EYE_VERTEX_OFFSET_IN }, fwd: { x: -sx, y: 0 } };
    };
    let cases = 0;
    let lost = 0;
    let followed = 0;
    let notStraightBack = 0;
    let notMinimal = 0;
    const lostAt: string[] = [];
    for (const alliance of ['red', 'blue'] as const) {
      for (const role of ['TOP', 'BOTTOM', null] as const) {
        for (const h of [DRIVER_HEIGHT_MIN_IN, 68, DRIVER_HEIGHT_MAX_IN]) {
          for (const aspect of [16 / 9, 16 / 10, 21 / 9, 4 / 3, 390 / 844, 844 / 390]) {
            for (const hfov of [60, 100, 120]) {
              const { at, fwd } = stationOf(alliance, role, h);
              const shot = fitDriverShot(at, fwd, pts, aspect, lensFor(hfov, aspect));
              if (!(shot.eye.z === at.z && shot.eye.y === at.y && Math.abs(shot.eye.x) >= Math.abs(at.x) && shot.extraBack >= 0)) notStraightBack++;
              // ...and no further back than it needs: an inch nearer does not hold the field
              if (shot.extraBack > 1) {
                const nearer = { x: at.x - fwd.x * (shot.extraBack - 1), y: at.y, z: at.z };
                if (!(fitDriverShot(nearer, fwd, pts, aspect, lensFor(hfov, aspect)).extraBack > 0.5)) notMinimal++;
              }
              const centred = driverShotWindow(shot, null);
              for (let gx = -60; gx <= 60; gx += 30) {
                for (let gy = -60; gy <= 60; gy += 30) {
                  const win = driverShotWindow(shot, { x: gx, y: gy, z: 0 });
                  cases++;
                  if (!shotHolds(shot, win, all, SHOT_MARGIN - 1e-9)) {
                    lost++;
                    if (lostAt.length < 4) lostAt.push(`${alliance} ${role ?? 'centre'} h${h} a${aspect.toFixed(2)} fov${hfov} (${gx},${gy})`);
                  }
                  if (Math.abs(win.cu - centred.cu) + Math.abs(win.cv - centred.cv) > 1e-4) followed++;
                }
              }
            }
          }
        }
      }
    }
    check(
      '⚠️ driverShot/field: the WHOLE FIELD and every HIVE OPENING are in frame wherever the robot is — every station, height, screen and lens',
      lost === 0,
      `${lost}/${cases} frames lost a point${lostAt.length ? ': ' + lostAt.join(', ') : ''}`,
    );
    check('driverShot/field: ...and it is not a fixed view: the window slides toward the robot in most of those frames', followed > cases / 2, `${followed}/${cases} followed`);
    check("driverShot/eye: the eye keeps the player's own height and place along the wall, and only steps straight back from it", notStraightBack === 0, `${notStraightBack} stations moved otherwise`);
    check('⚠️ driverShot/eye: ...and no further back than the frame needs (an inch nearer, it no longer holds the field)', notMinimal === 0, `${notMinimal} shots stood further back than needed`);

    // ⚠️ CLOSER: the regression this exists for. The view it replaced stood 89 in behind the wall
    // at 16:9 and the default 100° lens (a 68-in player); the field filled a tenth of the screen.
    const f169 = fitDriverShot(driverEyePoint('red', 'TOP', 68), { x: 1, y: 0 }, pts, 16 / 9, lensFor(100, 16 / 9));
    const behind = STAND_BACK_IN + f169.extraBack;
    check('⚠️ driverShot/closer: at 16:9 and the default 100° lens the eye stands at most 45 in behind the wall (the old view: 89)', behind <= 45, `${behind.toFixed(1)} in`);
    // the window IS the player's lens: its size on the image plane is 2·tan(half-angle) for this screen
    check(
      'driverShot/lens: the window is the size of the player lens for this screen, never wider',
      Math.abs(f169.h - 2 * Math.tan(lensFor(100, 16 / 9) / 2)) < 1e-9 && Math.abs(f169.w - f169.h * (16 / 9)) < 1e-9,
      `${f169.w.toFixed(4)} × ${f169.h.toFixed(4)}`,
    );
    check(
      'driverShot/pitch: a standing person looks down 5–45° at the field',
      f169.pitch >= SHOT_PITCH_MIN - 1e-9 && f169.pitch <= SHOT_PITCH_MAX + 1e-9,
      `${((f169.pitch * 180) / Math.PI).toFixed(1)}°`,
    );
    // facing straight across the field, the near wall reads LEVEL: both near floor corners project
    // at the same height on the screen whatever the station's place along the wall
    const nearL = shotProject(f169, { x: -BB_HALF_X, y: -BB_HALF_Y, z: 0 });
    const nearR = shotProject(f169, { x: -BB_HALF_X, y: BB_HALF_Y, z: 0 });
    check('driverShot/level: the near wall is level on screen from a TOP/BOTTOM station', !!nearL && !!nearR && Math.abs(nearL.v - nearR.v) < 1e-9, `${nearL?.v} vs ${nearR?.v}`);
    // the openings sit inside the hive box the shot is solved against — so they are held too
    const boxX = Math.max(...HIVE_VIEW_POINTS.map((q) => Math.abs(q.x)));
    const boxY = Math.max(...HIVE_VIEW_POINTS.map((q) => Math.abs(q.y)));
    const boxZ = Math.max(...HIVE_VIEW_POINTS.map((q) => q.z));
    const inBox = HIVE_MOUTH_POINTS.every((p) => Math.abs(p.x) <= boxX + 1e-9 && Math.abs(p.y) <= boxY + 1e-9 && p.z >= 0 && p.z <= boxZ + 1e-9);
    const mouthZ = HIVE_MOUTH_POINTS.map((p) => p.z);
    check(
      'driverShot/hive: the 16 opening corners run the CAD up-cell window (OPEN_Z) and sit inside the hive box the shot frames',
      inBox && Math.abs(Math.min(...mouthZ) - HIVE.OPEN_Z[0]) < 0.05 && Math.abs(Math.max(...mouthZ) - HIVE.OPEN_Z[1]) < 0.05 && HIVE_MOUTH_POINTS.length === 16,
      `z ${Math.min(...mouthZ).toFixed(2)}..${Math.max(...mouthZ).toFixed(2)} vs ${HIVE.OPEN_Z.join('..')}`,
    );

    // ⚠️ CONTINUITY — the 2026-09-24 choppiness report. Drive the robot off its own wall in half-inch
    // steps and across the field: no step may slide the window more than a hair.
    let worst = 0;
    for (const alliance of ['red', 'blue'] as const) {
      const g = fitDriverShot(driverEyePoint(alliance, 'TOP', 68), { x: alliance === 'red' ? 1 : -1, y: 0 }, pts, 16 / 9, lensFor(100, 16 / 9));
      const sx = alliance === 'red' ? 1 : -1;
      for (const y of [-40, 0, 40]) {
        let prev = driverShotWindow(g, { x: -sx * 62, y, z: 0 });
        for (let d = 0.5; d <= 124; d += 0.5) {
          const cur = driverShotWindow(g, { x: -sx * 62 + sx * d, y, z: 0 });
          worst = Math.max(worst, Math.abs(cur.cu - prev.cu) / g.w, Math.abs(cur.cv - prev.cv) / g.h);
          prev = cur;
        }
      }
    }
    check('⚠️ driverShot/follow: the window is CONTINUOUS — a half-inch of robot travel slides it under 0.3 % of the screen', worst < 0.003, `worst ${(worst * 100).toFixed(3)} % per half inch`);
  }

  // ---- graphics/ still imports neither three nor scene/ ---------------------------------------
  {
    const src = readFileSync(join(BIOBUZZ_DIR, 'graphics', 'driverEye.ts'), 'utf8');
    check('driverEye/source: graphics/driverEye.ts does not import three', !/from\s+['"]three['"]/.test(src));
    check('driverEye/source: graphics/driverEye.ts does not import scene/', !/from\s+['"]\.\.\/scene\//.test(src));
  }

  // ---- A HOST-PLACED CAMERA (`SceneFrame.pose`, the menu stage): exactly there, whatever was asked ----
  {
    const cams = createCameras();
    const world = mkWorld('practice', 1);
    const pose = { eye: [-120, -150, 90] as const, target: [10, 20, 0] as const, fovDeg: 31 };
    const cam = cams.update(frameFor({ camera: 'driver', pose }), world, 'driver') as THREE.PerspectiveCamera;
    const dir = new THREE.Vector3();
    cam.getWorldDirection(dir);
    const want = new THREE.Vector3(130, 170, -90).normalize();
    check(
      'menu stage: a SceneFrame.pose renders from its eye toward its target with its FOV, over the asked camera',
      cam === cams.active && cam.position.distanceTo(new THREE.Vector3(-120, -150, 90)) < 1e-6 && dir.distanceTo(want) < 1e-6 && cam.fov === 31,
      `${cam.position.toArray()} ${dir.toArray()} fov ${cam.fov}`,
    );
    cams.update(frameFor({ camera: 'driver' }), world, 'driver');
    check('menu stage: the next frame without a pose is back on the asked camera', cams.active === cams.driver);
  }

  // ---- WIRING: scene/renderCameras.ts's actual driver camera --------------------------------
  {
    const cams = createCameras();
    // a real BIOBUZZ world (`harness.ts`'s own fixture) rather than a hand-built stub — its one
    // robot is id 0, blue, and this block only ever moves its `pos`/`z`.
    const world = mkWorld('practice', 1);
    const robot = world.robots[0];
    robot.pos = { x: 20, y: 30 };

    // no height set ⇒ the driver pose is unaffected by role data being present or absent at all
    setDriverHeightIn(null);
    cams.update(frameFor({ localRobotId: undefined, localStartCat: undefined }), world, 'driver');
    const posUnset = cams.driver.position.clone();
    cams.update(frameFor({ localRobotId: robot.id, localStartCat: 'close' }), world, 'driver');
    const posUnsetWithRobot = cams.driver.position.clone();
    check(
      'driverEye/wiring: with no height set, the driver pose is byte-identical whether a local robot/role is present or not (the legacy pose)',
      posUnset.equals(posUnsetWithRobot),
      `${posUnset.toArray()} vs ${posUnsetWithRobot.toArray()}`,
    );
    check('driverEye/wiring: with no height set, the driver camera actually moved to a real pose (else the check above is vacuous)', posUnset.length() > 1);

    // height set + a resolvable TOP/BOTTOM role ⇒ the camera lands EXACTLY on driverEyePoint's
    // own answer, and nowhere near the un-set (fit-based) pose.
    setDriverHeightIn(68);
    robot.pos = { x: 10, y: -5 };
    cams.update(frameFor({ localRobotId: robot.id, localStartCat: 'close' }), world, 'driver');
    const role = bbRoleLabel('close', robot.alliance);
    check('driverEye/wiring: bbRoleLabel resolves close+blue to TOP (sanity for the expectation below)', role === 'TOP', role);
    const expected = driverEyePoint(robot.alliance, role as DriverRole, 68);
    const got = cams.driver.position;
    check(
      "driverEye/wiring: with a height set, the driver camera stands at the player's own height and role, straight back from their wall",
      Math.abs(got.y - expected.y) < 1e-6 && Math.abs(got.z - expected.z) < 1e-6 && Math.abs(got.x) >= Math.abs(expected.x) - 1e-6,
      `${got.toArray()} vs ${JSON.stringify(expected)}`,
    );
    check('driverEye/wiring: the height-accurate pose is NOT the legacy pose (the fallback did not silently win)', !got.equals(posUnset));

    // an UNRESOLVABLE role (no locked start category) falls back to the legacy pose too.
    setDriverHeightIn(68);
    cams.update(frameFor({ localRobotId: robot.id, localStartCat: undefined }), world, 'driver');
    check(
      "driverEye/wiring: height set but no locked role ⇒ falls back to the legacy pose (bbRoleLabel(undefined) is '-')",
      cams.driver.position.equals(posUnset),
      String(cams.driver.position.toArray()),
    );

    // the lens is the player's FOV setting (horizontal), as the size of a SHIFTED window: the
    // projection's own width on the image plane is 2·tan(45°) at 90°, wherever the window sits
    setCameraTuning(90, 'full');
    cams.update(frameFor({ localRobotId: robot.id, localStartCat: 'close' }), world, 'driver');
    cams.driver.updateMatrixWorld();
    const pe = cams.driver.projectionMatrix.elements;
    check(
      'driverEye/wiring: the driver camera takes its lens from the FOV setting, for this screen (a 90° window, shifted)',
      Math.abs(2 / pe[0] - 2 * Math.tan(Math.PI / 4)) < 1e-6 && Math.abs(pe[0] / pe[5] - 900 / 1600) < 1e-6 && Math.abs(pe[8]) + Math.abs(pe[9]) > 1e-3,
      `width ${(2 / pe[0]).toFixed(4)} shift ${pe[8].toFixed(3)},${pe[9].toFixed(3)}`,
    );

    // ⚠️ THROUGH THE REAL CAMERA, ON EVERY SCREEN SHAPE: the field (floor and the wall a player sees)
    // and every HIVE OPENING land inside the HUD's safe rect, both alliances, both start sides, the
    // unset view and three heights, with and without a score bar. And the eye stands inside the
    // championship hall's clear box (`grb`'s `cameraRoom`), which nothing of the hall may enter.
    setCameraTuning(100, 'full');
    const grb = BB_ENVIRONMENTS.find((e) => e.id === 'grb')?.model?.cameraRoom;
    const framed = [...fieldViewPoints(BB_HALF_X, BB_HALF_Y, WALL_H), ...HIVE_MOUTH_POINTS];
    let shots = 0;
    let missed = 0;
    let outside = 0;
    const missedAt: string[] = [];
    const v = new THREE.Vector3();
    for (const [w, h] of [[1600, 900], [1440, 900], [2100, 900], [1024, 768], [390, 844], [844, 390]] as const) {
      for (const top of [0, Math.round(h * 0.08)]) {
        for (const height of [null, 48, 68, 84]) {
          setDriverHeightIn(height);
          for (const al of ['red', 'blue'] as const) {
            robot.alliance = al;
            for (const cat of ['close', 'far'] as const) {
              const ins = { top, right: 0, bottom: 0, left: 0 };
              const camF = cams.update(frameFor({ viewAngle: viewAngleOf(al), width: w, height: h, localRobotId: robot.id, localStartCat: cat, insets: ins }), world, 'driver') as THREE.PerspectiveCamera;
              camF.updateMatrixWorld();
              shots++;
              let bad = 0;
              for (const p of framed) {
                v.set(p.x, p.y, p.z).project(camF);
                const px = ((v.x + 1) / 2) * w;
                const py = ((1 - v.y) / 2) * h;
                if (!(v.z < 1 && px >= -0.5 && px <= w + 0.5 && py >= top - 0.5 && py <= h + 0.5)) bad++;
              }
              if (bad > 0) {
                missed++;
                if (missedAt.length < 4) missedAt.push(`${w}×${h} top${top} ${height ?? 'unset'} ${al} ${cat}: ${bad}`);
              }
              const e = camF.position;
              if (!grb || !(e.x >= grb.min[0] && e.x <= grb.max[0] && e.y >= grb.min[1] && e.y <= grb.max[1] && e.z >= grb.min[2] && e.z <= grb.max[2])) outside++;
            }
          }
        }
      }
    }
    robot.alliance = 'blue';
    check(
      '⚠️ driverEye/screens: the field and every hive opening are inside the safe rect through the real driver camera — 16:9, 16:10, 21:9, 4:3, both phones',
      missed === 0 && shots === 6 * 2 * 4 * 4,
      `${missed}/${shots} shots lost a point${missedAt.length ? ': ' + missedAt.join(', ') : ''}`,
    );
    check('⚠️ driverEye/venue: every one of those driver eyes stands inside the GRB hall’s clear box', !!grb && outside === 0, `${outside}/${shots} outside`);

    // A PORTRAIT SCREEN TAKES THE SLIDER ACROSS ITS HEIGHT (2026-11-04): held across the short
    // side, 100° made the chase camera 138° tall at 390 × 844 and the orbit 123°.
    setDriverHeightIn(null);
    setCameraTuning(100, 'full');
    const portrait = { width: 390, height: 844, insets: undefined };
    cams.update(frameFor({ camera: 'chase', localRobotId: robot.id, ...portrait }), world, 'chase');
    const chaseTall = cams.chase.fov;
    cams.update(frameFor({ camera: 'orbit', ...portrait }), world, 'orbit');
    const orbitTall = cams.orbit.fov;
    cams.update(frameFor({ camera: 'chase', localRobotId: robot.id, width: 1600, height: 900 }), world, 'chase');
    const chaseWide = cams.chase.fov;
    check(
      'fov: on a portrait screen the slider spans the height (chase 100°, orbit 85°), not the width',
      cams.chase.aspect > 1 && Math.abs(chaseTall - 100) < 1e-6 && Math.abs(orbitTall - 85) < 1e-6,
      `chase ${chaseTall.toFixed(1)} orbit ${orbitTall.toFixed(1)}`,
    );
    check('fov: ...and a landscape screen still takes it across the width, unchanged', Math.abs(chaseWide - vFovFromH(100, cams.chase.aspect)) < 1e-6, chaseWide.toFixed(2));
    check('fov: vFovForScreen is vFovFromH from a square up, and the slider itself below it', vFovForScreen(100, 16 / 9) === vFovFromH(100, 16 / 9) && Math.abs(vFovForScreen(100, 0.5) - 100) < 1e-6 && vFovForScreen(90, 1) === vFovFromH(90, 1), String(vFovForScreen(100, 0.5)));

    // clean up module-scope state so no other lane in this same process observes it.
    setCameraTuning(null, 'full');
    setDriverHeightIn(null);
  }
}

/**
 * THE TURRET IS DRAWN AT ITS CHASSIS'S MOMENT (owner, 2026-11-04: "Driving in the chase POV, I
 * noticed that the turret is either jittery or it looks like it has motion blur").
 *
 * Solo: the 3D view drew the last tick at every frame of a high-refresh screen while the chase
 * camera eased every frame, and the turret, which holds a world bearing while the chassis turns
 * under it, slid with the camera while its chassis stepped (`tickDraw.ts`). Networked: the chassis
 * and the turret came from different clocks (`net/turretDraw.ts`). The measurement runs the real
 * chase camera over a real 3D world driving and turning with aim assist, at 144 Hz.
 */
function turretDrawChecks(check: Check): void {
  const SIM_DT_ = 1 / 60;
  const drive = (w: World, tick: number): void => {
    const phase = Math.floor(tick / 60) % 4;
    const c = {
      driveX: 0,
      driveY: phase === 1 || phase === 3 ? 0.35 : 0,
      rotate: phase === 0 ? 0.5 : phase === 1 ? 0.3 : phase === 2 ? -0.5 : -0.3,
      leftDrive: 0,
      rightDrive: 0,
      intake: false,
      fire: false,
    };
    biobuzzStepForDraw(w, SIM_DT_, new Map([[0, c]]));
  };
  const mk = (): World =>
    createBiobuzzWorld('free', 7, [{ id: 0, alliance: 'red', spec: { ...BB_DEFAULT_SPEC }, assists: { ...DEFAULT_ASSISTS_FOR_DRAW, fieldCentric: false }, startIndex: 0 }], undefined, '3d');
  const wrapA = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

  // ---- the draw between two ticks: every field, the short way round, and nothing it should not touch
  {
    const w = mk();
    for (let i = 0; i < 70; i++) drive(w, i);
    const tp = newTickPoses();
    captureTick(tp, w);
    const r = w.robots[0];
    const before = { x: r.pos.x, h: r.heading, t: r.turretHeading, p: r.bbTurretPitch ?? 0 };
    drive(w, 70);
    const d = drawAtAlpha(tp, w, 0.25).robots[0];
    const lerpA = (a: number, b: number, k: number): number => a + wrapA(b - a) * k;
    check(
      'turret draw: between two ticks the chassis is drawn alpha of the way (pose and heading)',
      Math.abs(d.pos.x - (before.x + (r.pos.x - before.x) * 0.25)) < 1e-9 && Math.abs(wrapA(d.heading - lerpA(before.h, r.heading, 0.25))) < 1e-9,
      `${d.pos.x} ${d.heading}`,
    );
    check(
      '⚠️ turret draw: ...and the TURRET from the same moment, so its angle on the chassis is the lerp of the two ticks’ (yaw and hood)',
      Math.abs(wrapA(d.turretHeading - d.heading - lerpA(before.t - before.h, r.turretHeading - r.heading, 0.25))) < 1e-9 &&
        Math.abs((d.bbTurretPitch ?? 0) - (before.p + ((r.bbTurretPitch ?? 0) - before.p) * 0.25)) < 1e-9,
      `rel ${(d.turretHeading - d.heading).toFixed(5)}`,
    );
    check('turret draw: the chassis did turn between those ticks (else the two checks above are vacuous)', Math.abs(wrapA(r.heading - before.h)) > 1e-3);
    check('turret draw: alpha 1 draws the newest tick itself', drawAtAlpha(tp, w, 1) === w);
    check('turret draw: a world that was not captured is drawn as it is', drawAtAlpha(newTickPoses(), w, 0.5) === w);
    // a robot PLACED (a reset, a tutorial step) is drawn where it is, never swept across the field
    captureTick(tp, w);
    drive(w, 71);
    w.robots[0].pos = { x: w.robots[0].pos.x + 60, y: w.robots[0].pos.y };
    check('turret draw: a robot that jumped 60 in in a tick is drawn where it is', drawAtAlpha(tp, w, 0.5).robots[0].pos.x === w.robots[0].pos.x);
    // a CARRIED element is placed by its carrier: never lerped into or out of a hopper
    captureTick(tp, w);
    const ball = w.balls.find((b) => b.state.kind === 'ground');
    drive(w, 72);
    if (ball) {
      ball.state = { kind: 'held', robot: 0 } as typeof ball.state;
      ball.pos = { x: ball.pos.x + 3, y: ball.pos.y };
    }
    const drawnBall = ball ? drawAtAlpha(tp, w, 0.5).balls.find((b) => b.id === ball.id) : undefined;
    check('turret draw: an element taken into a hopper between the ticks is drawn where it is, not lerped', !!ball && drawnBall?.pos.x === ball.pos.x);
  }

  // ---- the networked half's pieces (`game.ts` cannot be imported here; its wiring is pinned below)
  {
    const r = mk().robots[0];
    r.heading = 1;
    r.turretHeading = 2.5;
    const turned = withTurret(r, turretPoseOf(r), 0.3);
    check('turret draw: a chassis offset turns the turret with it (its angle on the chassis is kept)', Math.abs(turned.turretHeading - 2.8) < 1e-12);
    const across = lerpTurret({ yaw: 3.1, pitch: 0.2 }, { yaw: -3.1, pitch: 0.4 }, 0.5);
    check('turret draw: the yaw lerps the short way across ±π, the hood straight', Math.abs(Math.abs(across.yaw) - Math.PI) < 1e-9 && Math.abs((across.pitch ?? 0) - 0.3) < 1e-12, `${across.yaw} ${across.pitch}`);
    const single = withTurret({ ...r, bbTurret2Heading: undefined }, { yaw: 1, yaw2: 2 });
    check('turret draw: a build with one turret does not gain a second', single.bbTurret2Heading === undefined);
  }
  {
    const g = readFileSync(join(root, 'src', 'game.ts'), 'utf8');
    check(
      'turret draw: solo under a 3D view draws the frame’s moment (drawAtAlpha on frame.alpha), capturing the tick before each step',
      /this\.scene\s*\?\s*drawAtAlpha\(this\.tickPoses, this\.world, clamp\(this\.acc \/ C\.SIM_DT, 0, 1\)\)/.test(g) &&
        /if \(this\.scene\) captureTick\(this\.tickPoses, this\.world\);\s*this\.mod\.step\(this\.world, C\.SIM_DT, commands\);/.test(g),
    );
    check(
      '⚠️ turret draw: a REMOTE robot’s turret is lerped between the same two snapshots as its chassis, and turns with a contact blend',
      /turret: turretPoseOf\(r\)/.test(g) && /const turret = lerpTurret\(p\.turret, q\.turret, a\);/.test(g) && /withTurret\(r, turret, b\.heading - interp\.heading\)/.test(g) && /\.\.\.withTurret\(r, turret\),/.test(g),
    );
    check(
      '⚠️ turret draw: the LOCAL robot’s turret is on the interpolation clock under Light/Balanced, and carries its own eased correction otherwise',
      /if \(this\.usesPredictor\(\)\) \{[\s\S]{0,200}localTurret = lerpTurret\(p\.turret, q\.turret, a\);/.test(g) &&
        /this\.turretSmooth\.yaw \*= k;/.test(g) && /yaw: wrapPi\(preT - post\.turretHeading\)/.test(g),
    );
  }

  // ---- MEASURED: the chase camera at 144 Hz, the turret muzzle against its chassis on screen ----
  {
    const realNow = performance.now.bind(performance);
    let now = 1000;
    (performance as { now: () => number }).now = () => now;
    try {
      const run = (mode: 'tick' | 'alpha'): number[] => {
        const w = mk();
        const cams = createCameras();
        const tp = newTickPoses();
        const tl = turretLocal(w.robots[0].spec);
        let acc = 0;
        let ticks = 0;
        const rel: THREE.Vector2[] = [];
        const v = new THREE.Vector3();
        for (let f = 0; f < 144 * 6; f++) {
          now += 1000 / 144;
          acc += 1 / 144;
          while (acc >= SIM_DT_) {
            captureTick(tp, w);
            drive(w, ticks++);
            acc -= SIM_DT_;
          }
          const drawn = mode === 'alpha' ? drawAtAlpha(tp, w, acc / SIM_DT_) : w;
          const r = drawn.robots[0];
          const cam = cams.update({ alpha: acc / SIM_DT_, viewAngle: 0, camera: 'chase', localRobotId: 0, width: 1920, height: 1080, dpr: 1 }, drawn, 'chase') as THREE.PerspectiveCamera;
          cam.updateMatrixWorld();
          const at = (lx: number, ly: number, z: number, yaw: number | null): THREE.Vector2 => {
            const c = Math.cos(r.heading);
            const s = Math.sin(r.heading);
            v.set(r.pos.x + lx * c - ly * s, r.pos.y + lx * s + ly * c, (r.z ?? 0) + z);
            if (yaw !== null) v.add(new THREE.Vector3(Math.cos(yaw) * 8, Math.sin(yaw) * 8, 0));
            v.project(cam);
            return new THREE.Vector2(((v.x + 1) / 2) * 1920, ((1 - v.y) / 2) * 1080);
          };
          if (f > 144) rel.push(at(tl.x, tl.y, 14, r.turretHeading).sub(at(8, 8, 6, null)));
        }
        const d = rel.slice(1).map((p, i) => p.clone().sub(rel[i]));
        return d.slice(1).map((x, i) => x.clone().sub(d[i]).length()).sort((a, b) => a - b);
      };
      const q = (xs: number[], f: number): number => xs[Math.min(xs.length - 1, Math.floor(xs.length * f))];
      const tick = run('tick');
      const alpha = run('alpha');
      check(
        '⚠️ turret draw: through the chase camera at 144 Hz the turret no longer jumps against its chassis (muzzle-to-chassis jerk p95 under 1 px/frame² at 1920×1080)',
        q(alpha, 0.95) < 1,
        `p50 ${q(alpha, 0.5).toFixed(2)} p95 ${q(alpha, 0.95).toFixed(2)} px/frame²`,
      );
      check(
        'turret draw: ...where drawing the tick as it stands still does (the baseline this fixes stays far off)',
        q(tick, 0.5) > 2,
        `p50 ${q(tick, 0.5).toFixed(2)} p95 ${q(tick, 0.95).toFixed(2)} px/frame²`,
      );
    } finally {
      (performance as { now: () => number }).now = realNow;
    }
  }
}

/**
 * THE GRAPHICS SETTINGS (Day 3, `docs/biobuzz/plan-3d.md` §4.4-§4.7).
 *
 * All of it is either PURE (the preset table, the pixel budget, Auto's policy, the HDRI
 * catalogue) or a SOURCE assertion, for the same reason the rest of this lane is: a settings
 * model that decides what a GPU is asked to do can be checked without a GPU, and the parts that
 * cannot be (does a shadow map actually reallocate) are what the manual pass is for.
 */
function graphicsChecks(check: Check, allFiles: string[]): void {
  const GRAPHICS_DIR = join(BIOBUZZ_DIR, 'graphics');
  const graphicsFiles = allFiles.filter((p) => p.startsWith(GRAPHICS_DIR + '\\') || p.startsWith(GRAPHICS_DIR + '/'));

  // ---- the settings MODEL never reaches for a renderer ------------------------------------
  //
  // `graphics/` is imported by `src/ui/GraphicsSection.tsx` and by `src/contributors.ts`, both
  // of which are ordinary main-bundle screens. One `import * as THREE` in here would put the
  // whole renderer in the bundle a DECODE player downloads - the exact regression the scene
  // boundary above exists to prevent, one directory over.
  check('graphics/ has files (else every check below is vacuous)', graphicsFiles.length > 0, String(graphicsFiles.length));
  const threeInGraphics = graphicsFiles.filter((f) => /from\s+['"]three['"]/.test(readFileSync(f, 'utf8')));
  check('nothing under graphics/ imports three.js', threeInGraphics.length === 0, threeInGraphics.map(relPosix).join(', '));
  const sceneFromGraphics = graphicsFiles.filter((f) => /from\s+['"]\.\.\/scene\//.test(readFileSync(f, 'utf8')));
  check('nothing under graphics/ imports scene/', sceneFromGraphics.length === 0, sceneFromGraphics.map(relPosix).join(', '));

  // ---- the settings table, the load-bearing cells ----------------------------------------
  //
  // Not every cell - a table transcribed twice is a table that disagrees with itself twice as
  // often. These are the ones a preset would be WRONG without: the four that define what each
  // tier is for, plus the two the plan hedges (see `GFX_NOT_OFFERED`).
  check('Low renders at 75 % and caps at 60 fps', GFX_PRESETS.low.renderScale === 75 && GFX_PRESETS.low.maxFps === 60);
  check('Low has no shadows at all', GFX_PRESETS.low.shadows === 'off' && GFX_PRESETS.low.elementShadows === 'none');
  check('Medium is the first tier with the high-detail mesh', GFX_PRESETS.medium.meshDetail === 'high' && GFX_PRESETS.low.meshDetail === 'low');
  check(
    'High is the first tier with an HDRI, env lighting and reflections',
    GFX_PRESETS.high.environment !== 'room' &&
      GFX_PRESETS.high.envLighting &&
      GFX_PRESETS.high.reflections &&
      GFX_PRESETS.medium.environment === 'room' &&
      !GFX_PRESETS.medium.envLighting,
  );
  check(
    'Ultra is soft shadows, 16x filtering and the full effects set',
    GFX_PRESETS.ultra.shadows === 'soft' && GFX_PRESETS.ultra.anisotropy === 16 && GFX_PRESETS.ultra.effects === 'full',
  );
  /**
   * ⚠️ **THE PiP MINIMAP IS OFF ON EVERY PRESET (owner, 2026-09-21).** It used to be ON at Low
   * and Medium, on the reasoning that the machines with the hardest-to-read 3D shot are the
   * ones that want a top-down aid. Two things were wrong with that: it is a SECOND FULL PASS
   * over the scene, which is the cost those machines can least afford, and it covers a corner
   * of the very field it is meant to help with. It stays one click away in Graphics.
   */
  check(
    'the PiP minimap is OFF on every preset — it is a second pass, and it covers the field',
    GFX_TIERS.every((t) => GFX_PRESETS[t].minimap === false),
    GFX_TIERS.map((t) => `${t}=${GFX_PRESETS[t].minimap}`).join(' '),
  );
  // A COUPLING CHECK, not a fixed list: GFX_NOT_OFFERED is a claim about every OTHER row in the
  // table (\u00a74.4 minus this one list), so it is checked against the table rather than transcribed
  // a second time. AO moved off the list when Extreme started implementing it (2026-09-27); SMAA
  // is still refused, and still no `aa` value equal to it.
  check(
    'GFX_NOT_OFFERED names a row iff no column enables it (SMAA still refused, AO no longer \u2014 Extreme turns it on)',
    GFX_NOT_OFFERED.some((n) => n.label === 'SMAA') &&
      !GFX_NOT_OFFERED.some((n) => n.label === 'Ambient occlusion') &&
      GFX_TIERS.every((t) => (GFX_PRESETS[t].aa as string) !== 'smaa'),
    GFX_NOT_OFFERED.map((n) => n.label).join(', '),
  );
  check(
    'only Extreme turns ambient occlusion and physical materials on, and NO column turns bloom on (owner: realism over glow)',
    GFX_TIERS.filter((t) => t !== 'extreme').every((t) => GFX_PRESETS[t].ao === 'off' && GFX_PRESETS[t].materials === 'standard') &&
      GFX_TIERS.every((t) => GFX_PRESETS[t].bloom === false) &&
      GFX_PRESETS.extreme.ao === 'ssao' &&
      GFX_PRESETS.extreme.materials === 'physical',
  );
  check(
    'every preset is exactly itself (matchesPreset is the `custom` test and must not misfire)',
    GFX_TIERS.every((t) => matchesPreset(GFX_PRESETS[t], t)) && !matchesPreset({ ...GFX_PRESETS.high, shadows: 'off' }, 'high'),
  );
  // A TOGGLE MUST LAND ON CUSTOM, NEVER ON A NEIGHBOUR. If two columns differed in only one
  // setting, flipping it would silently rename the tier (and re-budget it) instead of falling to
  // `custom`, which is exactly the failure mode `GFX_PRESETS_ALL` was written to catch one level
  // up (a preset the picker cannot even NAME) \u2014 this is the same argument about the table's rows.
  {
    const keys = Object.keys(GFX_PRESETS.low) as (keyof typeof GFX_PRESETS.low)[];
    const diffs = (a: GraphicsTier, b: GraphicsTier): number => keys.filter((k) => GFX_PRESETS[a][k] !== GFX_PRESETS[b][k]).length;
    const thin: string[] = [];
    for (let i = 0; i < GFX_TIERS.length; i++) {
      for (let j = i + 1; j < GFX_TIERS.length; j++) {
        const d = diffs(GFX_TIERS[i], GFX_TIERS[j]);
        if (d < 2) thin.push(`${GFX_TIERS[i]}/${GFX_TIERS[j]}: ${d}`);
      }
    }
    check('every pair of tier columns differs in at least two settings', thin.length === 0, thin.join(', '));
  }
  check(
    'Extreme differs from Ultra in renderScale, shadows, ao and materials',
    GFX_PRESETS.extreme.renderScale !== GFX_PRESETS.ultra.renderScale &&
      GFX_PRESETS.extreme.shadows !== GFX_PRESETS.ultra.shadows &&
      GFX_PRESETS.extreme.ao !== GFX_PRESETS.ultra.ao &&
      GFX_PRESETS.extreme.materials !== GFX_PRESETS.ultra.materials,
  );
  check(
    'wantsPost is false for every column except Extreme, and true for Extreme',
    GFX_TIERS.filter((t) => t !== 'extreme').every((t) => !wantsPost(GFX_PRESETS[t])) && wantsPost(GFX_PRESETS.extreme),
  );
  check(
    'wantsPost reads the SETTINGS, never the tier: a Custom branched from High with AO or bloom on still wants the chunk',
    wantsPost({ ...GFX_PRESETS.high, ao: 'ssao' }) && wantsPost({ ...GFX_PRESETS.high, bloom: true }),
  );
  {
    // A LOST CONTEXT drops Extreme-class SETTINGS, not the Extreme LABEL (review, 2026-09-27)
    const st = (preset: GraphicsTier | 'custom' | 'auto', tier: GraphicsTier, over: Partial<typeof GFX_PRESETS.high> = {}) => ({
      preset,
      tier,
      settings: { ...GFX_PRESETS[tier], ...over },
    });
    check('context loss: Extreme drops to Ultra', contextLossTier(st('extreme', 'extreme')) === 'ultra');
    check(
      'context loss: a Custom branched from Ultra with AO and Max shadows on drops to Ultra (its own column, without them)',
      contextLossTier(st('custom', 'ultra', { ao: 'ssao', shadows: 'max' })) === 'ultra',
    );
    check(
      'context loss: a Custom branched from High with bloom on drops to High, never UP to Ultra',
      contextLossTier(st('custom', 'high', { bloom: true })) === 'high',
    );
    check(
      'context loss: a Custom branched from Extreme with every heavy setting turned back off keeps the player’s settings',
      contextLossTier(st('custom', 'extreme', { renderScale: 100, ao: 'off', bloom: false, shadows: 'soft', hfov: 110, maxFps: 144 })) === null,
    );
    check(
      'context loss: every column below Extreme is left alone',
      GFX_TIERS.filter((t) => t !== 'extreme').every((t) => contextLossTier(st(t, t)) === null),
    );
  }
  // GFX_PRESETS_ALL ROUND TRIP. A literal preset list type-checks with a tier missing from it \u2014
  // see the type's own note \u2014 so a stored Extreme reading back as `auto` is exactly the bug this
  // catches, for every tier the table has, not just the newest one.
  for (const t of GFX_TIERS) {
    const out = coerceGraphicsState({ preset: t, tier: t, settings: GFX_PRESETS[t] });
    check(
      `coerceGraphicsState: a stored '${t}' reads back as '${t}', not 'auto'`,
      out.preset === t && out.tier === t,
      `${out.preset}/${out.tier}`,
    );
  }
  check(
    'GFX_PRESETS_ALL is auto, every tier, then custom \u2014 the exact set the picker and the coercer both trust',
    GFX_PRESETS_ALL.length === GFX_TIERS.length + 2 && GFX_PRESETS_ALL[0] === 'auto' && GFX_PRESETS_ALL[GFX_PRESETS_ALL.length - 1] === 'custom',
    GFX_PRESETS_ALL.join(', '),
  );

  // ---- the pixel budget actually binds ---------------------------------------------------
  //
  // The whole point of the budget is the case the render-scale slider cannot reach on its own:
  // a big window on a HiDPI panel. At 2560x1440 CSS with a 2x device ratio and the slider at
  // 200 %, the naive answer is a 4x ratio - 59 megapixels a frame. Low's budget is 0.6.
  {
    const r = effectivePixelRatio({ ...GFX_PRESETS.low, renderScale: 200 }, 'low', 2560, 1440, 2);
    const px = 2560 * 1440 * r * r;
    check('the tier pixel budget caps a 200 % scale on a HiDPI panel', px <= GFX_PIXEL_BUDGET.low * 1.001, `${(px / 1e6).toFixed(2)} MP`);
    const ultra = effectivePixelRatio({ ...GFX_PRESETS.ultra }, 'ultra', 1280, 720, 1);
    check('a small window at 100 % is NOT capped (the budget is a ceiling, not a target)', Math.abs(ultra - 1) < 1e-9, String(ultra));
    check(
      'the budgets are the spec table\u2019s own five numbers',
      GFX_PIXEL_BUDGET.low === 0.6e6 &&
        GFX_PIXEL_BUDGET.medium === 1.2e6 &&
        GFX_PIXEL_BUDGET.high === 3.7e6 &&
        GFX_PIXEL_BUDGET.ultra === 8.3e6 &&
        GFX_PIXEL_BUDGET.extreme === 12.4e6,
    );
    check('Extreme\u2019s budget sits above Ultra\u2019s (it is the tier meant to ask for more, not just look different)', GFX_PIXEL_BUDGET.extreme > GFX_PIXEL_BUDGET.ultra);
    check('Extreme renders at 150 %', GFX_PRESETS.extreme.renderScale === 150);
    const extreme1080 = effectivePixelRatio(GFX_PRESETS.extreme, 'extreme', 1920, 1080, 1);
    check('a 1920\u00d71080 dpr-1 window at Extreme actually supersamples, past 1x', extreme1080 > 1, extreme1080.toFixed(3));
    const extremeR4k = effectivePixelRatio(GFX_PRESETS.extreme, 'extreme', 3840, 2160, 2);
    const px4k = 3840 * 2160 * extremeR4k * extremeR4k;
    check(
      'a 3840\u00d72160 dpr-2 window at Extreme is capped at the budget, not left at 3x',
      px4k <= GFX_PIXEL_BUDGET.extreme * 1.001,
      `${(px4k / 1e6).toFixed(2)} MP`,
    );
  }

  // ---- a frame cap that halves the frame rate is the classic way to make things worse -----
  check(
    'the 60 fps cap leaves slack for a 16.67 ms vsync (else every other frame is dropped)',
    frameIntervalMs(60) < 1000 / 60 && frameIntervalMs(60) > 15.5,
    frameIntervalMs(60).toFixed(2),
  );
  check('display means no cap at all', frameIntervalMs(0) === 0);

  // ---- the two sentinels, and the rate you type -------------------------------------------
  //
  // `maxFps` stopped being a union of literals when the owner asked for a typed rate
  // (2026-09-19), which makes it the one field in this settings object whose value arrives
  // from a TEXT BOX. Everything below is a shape the box can produce.
  {
    // Unlimited and VSync are the SAME instruction to the draw loop — skip nothing. The
    // difference is entirely whether the Electron shell was launched with
    // `disable-frame-rate-limit`, which nothing in this process can see or change.
    check(
      'both sentinels mean no cap at all in the loop (VSync and Unlimited)',
      frameIntervalMs(MAX_FPS_VSYNC) === 0 && frameIntervalMs(MAX_FPS_UNLIMITED) === 0,
    );
    check('the two sentinels cannot collide with a real rate', MAX_FPS_VSYNC === 0 && MAX_FPS_UNLIMITED === -1 && GFX_FPS_MIN > 0);
    check(
      'a typed rate keeps the same 0.5 ms of slack as a tile',
      Math.abs(frameIntervalMs(165) - (1000 / 165 - 0.5)) < 1e-12 && frameIntervalMs(165) > 0,
      frameIntervalMs(165).toFixed(3),
    );
  }
  {
    // A preset shipping Unlimited would turn vsync off on a machine nobody asked, and (on the
    // desktop) leave it off until somebody found this row again.
    check('no preset ships Unlimited', GFX_TIERS.every((t) => GFX_PRESETS[t].maxFps !== MAX_FPS_UNLIMITED));
    check(
      'every preset ships a value the picker can show as selected (a tile or a sentinel)',
      GFX_TIERS.every((t) => {
        const f = GFX_PRESETS[t].maxFps;
        return f === MAX_FPS_VSYNC || f === MAX_FPS_UNLIMITED || GFX_FPS_STEPS.includes(f);
      }),
    );
    check('the tiles are inside the typed range, so the two controls agree', GFX_FPS_STEPS.every((f) => f >= GFX_FPS_MIN && f <= GFX_FPS_MAX));
    check(
      'isCustomFps is exactly "a positive rate that is not a tile"',
      !isCustomFps(MAX_FPS_VSYNC) && !isCustomFps(MAX_FPS_UNLIMITED) && !isCustomFps(144) && isCustomFps(165),
    );
  }
  {
    // COERCION. The sentinels are matched exactly and first, so no clamp can ever produce one.
    const base = GFX_PRESETS.high.maxFps;
    check('coercion accepts both sentinels unchanged', coerceMaxFps(MAX_FPS_VSYNC, base) === MAX_FPS_VSYNC && coerceMaxFps(MAX_FPS_UNLIMITED, base) === MAX_FPS_UNLIMITED);
    check('a custom rate round-trips', coerceMaxFps(165, base) === 165);
    check(
      'out of range CLAMPS to the bound rather than reverting',
      coerceMaxFps(5, base) === GFX_FPS_MIN && coerceMaxFps(9999, base) === GFX_FPS_MAX,
      `${coerceMaxFps(5, base)}/${coerceMaxFps(9999, base)}`,
    );
    const junk: unknown[] = [NaN, Infinity, -Infinity, '60', 59.5, null, undefined, {}, true, -5];
    check('junk falls back to the base, every shape of it', junk.every((v) => coerceMaxFps(v, base) === base), String(junk.length));
    // -5 is in that list on purpose: an integer below zero that is not the sentinel is not a
    // cap under the floor, it is a corrupt value, and clamping it up to 24 would hand the
    // player a working cap they never chose.
    check('a negative that is not the sentinel does not clamp up into a real cap', coerceMaxFps(-5, base) === base);
  }
  {
    // the whole-object coercer routes through it, and an old stored blob still loads
    const out = coerceGraphicsSettings({ maxFps: 165 }, GFX_PRESETS.medium);
    check('the settings coercer takes a custom rate', out.maxFps === 165);
    check('a stored blob from the fixed-ladder build still loads', coerceGraphicsSettings({ maxFps: 240 }, GFX_PRESETS.medium).maxFps === 240);
    check('a stored blob with junk in it keeps the base rate', coerceGraphicsSettings({ maxFps: 'fast' }, GFX_PRESETS.low).maxFps === GFX_PRESETS.low.maxFps);
  }
  // ---- the slider, since the tile row is gone (owner ruling 2026-09-19) -------------------
  {
    check(
      'the slider round-trips every numeric stop, both directions',
      Array.from({ length: GFX_FPS_SLIDER_MAX - GFX_FPS_MIN + 1 }, (_, i) => GFX_FPS_MIN + i).every(
        (fps) => fpsFromSliderPos(sliderPosFromFps(fps), true, false) === fps,
      ),
    );
    check(
      'a typed rate past the slider ceiling still shows pinned at the top numeric stop, not off the track',
      sliderPosFromFps(GFX_FPS_MAX) === GFX_FPS_SLIDER_MAX && sliderPosFromFps(500) === GFX_FPS_SLIDER_MAX,
    );
    check('either sentinel draws the puck at the one no-cap stop', sliderPosFromFps(MAX_FPS_VSYNC) === GFX_FPS_SLIDER_NO_CAP && sliderPosFromFps(MAX_FPS_UNLIMITED) === GFX_FPS_SLIDER_NO_CAP);
    check(
      'the web can never drag its way to Unlimited — the no-cap stop is always VSync there, whatever it was asked to prefer',
      fpsFromSliderPos(GFX_FPS_SLIDER_NO_CAP, false, false) === MAX_FPS_VSYNC && fpsFromSliderPos(GFX_FPS_SLIDER_NO_CAP, false, true) === MAX_FPS_VSYNC,
    );
    check(
      'the desktop reaches Unlimited only by asking for it, and reaches VSync by not',
      fpsFromSliderPos(GFX_FPS_SLIDER_NO_CAP, true, true) === MAX_FPS_UNLIMITED && fpsFromSliderPos(GFX_FPS_SLIDER_NO_CAP, true, false) === MAX_FPS_VSYNC,
    );
    check(
      'a position below the no-cap stop never yields a sentinel, on either platform',
      [true, false].every(
        (isDesktop) => fpsFromSliderPos(GFX_FPS_SLIDER_MAX, isDesktop, true) !== MAX_FPS_VSYNC && fpsFromSliderPos(GFX_FPS_SLIDER_MAX, isDesktop, true) !== MAX_FPS_UNLIMITED,
      ),
    );
    check('the slider ceiling sits inside the typed range, so a drag and a typed value can agree', GFX_FPS_SLIDER_MAX >= GFX_FPS_MIN && GFX_FPS_SLIDER_MAX < GFX_FPS_MAX);
  }
  check('MSAA maps to a real sample count, and off means no render target', msaaSamples('off') === 0 && msaaSamples('msaa2') === 2 && msaaSamples('msaa4') === 4);
  check(
    'soft shadows reuse the high map size (they are a wider blur, not a fourth resolution)',
    shadowMapSize('soft') === shadowMapSize('high') && shadowMapSize('low') === 1024,
  );
  check(
    'max is its own 4096 map — twice soft/high’s texels per inch, not a fifth resolution shared with either',
    shadowMapSize('max') === 4096 && shadowMapSize('soft') === 2048 && shadowMapSize('high') === 2048 && shadowMapSize('low') === 1024,
  );
  check(
    'max blurs wider and with twice the taps — 8 elsewhere would band at a 4096 map’s finer texel',
    shadowBlurRadius('max') > shadowBlurRadius('soft') &&
      shadowBlurSamples('max') === 16 &&
      shadowBlurSamples('soft') === 8 &&
      shadowBlurSamples('high') === 8 &&
      shadowBlurSamples('low') === 8,
  );

  // ---- coercion: a stored blob from another build keeps what it can ------------------------
  {
    const stored = { shadows: 'off', aa: 'smaa', renderScale: 9999, hfov: 12, nonsense: true };
    const out = coerceGraphicsSettings(stored, GFX_PRESETS.high);
    check('coercion keeps a value it understands', out.shadows === 'off');
    check('coercion drops a value it does not (an `aa` from a build that offered SMAA)', out.aa === GFX_PRESETS.high.aa);
    check('coercion clamps rather than resets (render scale, FOV)', out.renderScale === 200 && out.hfov === 60, `${out.renderScale}/${out.hfov}`);
    check('a stored {shadows: "max"} survives coercion — Extreme’s own value, not folded into soft', coerceGraphicsSettings({ shadows: 'max' }, GFX_PRESETS.high).shadows === 'max');
    check(
      'bloom round-trips as a boolean, both ways',
      coerceGraphicsSettings({ bloom: true }, GFX_PRESETS.low).bloom === true && coerceGraphicsSettings({ bloom: false }, GFX_PRESETS.extreme).bloom === false,
    );
    check('junk in bloom falls back to the base column, same as any other boolean row', coerceGraphicsSettings({ bloom: 'yes' }, GFX_PRESETS.high).bloom === GFX_PRESETS.high.bloom);
    check(
      'materials round-trips, and a blob from before the row existed reads its base column',
      coerceGraphicsSettings({ materials: 'physical' }, GFX_PRESETS.low).materials === 'physical' &&
        coerceGraphicsSettings({}, GFX_PRESETS.extreme).materials === 'physical' &&
        coerceGraphicsSettings({ materials: 'pbr' }, GFX_PRESETS.high).materials === 'standard',
    );
    check(
      'wantsSurfaces reads the SETTINGS: a Custom branched from High with physical materials wants the chunk, Extreme does, Ultra does not',
      wantsSurfaces({ ...GFX_PRESETS.high, materials: 'physical' }) && wantsSurfaces(GFX_PRESETS.extreme) && !wantsSurfaces(GFX_PRESETS.ultra),
    );
    // THE FOV SLIDER WENT HORIZONTAL (owner, 2026-09-24: "keep human fov in mind"). A blob from
    // before carries a VERTICAL `fov`: the old default becomes the new one (an untouched preset
    // still reads as that preset), anything else is what it showed across a 16:9 screen, and
    // nothing lands past what two human eyes see.
    const legacy = (fov: number): number => coerceGraphicsSettings({ fov }, GFX_PRESETS.high).hfov;
    check(
      'fov: a stored VERTICAL 70 (the old default) becomes the new default, and a stored 60 what it showed on 16:9',
      legacy(70) === GFX_PRESETS.high.hfov && legacy(60) === Math.round(hFovFromV(60, 16 / 9)),
      `70 -> ${legacy(70)}, 60 -> ${legacy(60)}`,
    );
    check(
      'fov: ...and a stored vertical 90 (121° across on 16:9) is held to the human binocular 120',
      legacy(90) === HUMAN_BINOCULAR_HFOV_DEG && HUMAN_BINOCULAR_HFOV_DEG === 120,
      String(legacy(90)),
    );
    check(
      'fov: vertical and horizontal convert both ways (100° across a 16:9 screen is ~67.6° tall)',
      Math.abs(vFovFromH(100, 16 / 9) - 67.67) < 0.05 && Math.abs(hFovFromV(vFovFromH(100, 16 / 9), 16 / 9) - 100) < 1e-6,
      vFovFromH(100, 16 / 9).toFixed(3),
    );
    check('coercion of nothing at all is the base preset', matchesPreset(coerceGraphicsSettings(undefined, GFX_PRESETS.medium), 'medium'));
  }

  // ---- the first guess, and the two steps -------------------------------------------------
  {
    const base: GpuProbe = { renderer: '', vendor: '', adapter: '', memoryGb: 16, cores: 12, dpr: 1, webgl2: true, software: false };
    check('a software renderer is Low whatever else it says', firstGuess({ ...base, renderer: 'Google SwiftShader', software: true }) === 'low');
    check('no WebGL2 is Low', firstGuess({ ...base, webgl2: false }) === 'low');
    check('a discrete GPU with memory and cores behind it starts at Ultra', firstGuess({ ...base, renderer: 'NVIDIA GeForce RTX 4070' }) === 'ultra');
    check('the same GPU on a thin machine starts at High', firstGuess({ ...base, renderer: 'NVIDIA GeForce RTX 4070', memoryGb: 4, cores: 4 }) === 'high');
    check(
      'an integrated GPU is Medium, and Low once it is pushing a HiDPI panel',
      firstGuess({ ...base, renderer: 'Intel(R) UHD Graphics 620' }) === 'medium' &&
        firstGuess({ ...base, renderer: 'Intel(R) UHD Graphics 620', dpr: 2 }) === 'low',
    );
    check(
      'an unrecognised string is not a guess, it is Medium/High by the machine around it',
      firstGuess({ ...base, renderer: '', cores: 2, memoryGb: 2 }) === 'medium' && firstGuess(base) === 'high',
    );
    check(
      'stepping clamps at both ends, and an explicit ceiling stops an up-step without walking a hand pick down',
      stepTier('low', -1) === 'low' &&
        stepTier('extreme', 1) === 'extreme' &&
        stepTier('high', -1) === 'medium' &&
        stepTier('ultra', 1, GFX_AUTO_STEP_MAX_TIER) === 'ultra' &&
        stepTier('extreme', 1, GFX_AUTO_STEP_MAX_TIER) === 'extreme' &&
        stepTier('extreme', -1) === 'ultra',
    );
    // THE FIRST GUESS NEVER SAYS EXTREME (`GFX_AUTO_STEP_MAX_TIER`'s own note; since 2026-10-10
    // Auto reaches Extreme only through a measured trial). Every probe above, plus the top of the
    // market: `deviceMemory` caps at 8 in the real API, so nothing in `firstGuess`'s inputs can
    // tell a monster machine apart from a merely fast discrete GPU.
    {
      const monster: GpuProbe = { ...base, renderer: 'NVIDIA GeForce RTX 4090', memoryGb: 8, cores: 32, dpr: 1 };
      const probes: GpuProbe[] = [
        { ...base, renderer: 'Google SwiftShader', software: true },
        { ...base, webgl2: false },
        { ...base, renderer: 'NVIDIA GeForce RTX 4070' },
        { ...base, renderer: 'NVIDIA GeForce RTX 4070', memoryGb: 4, cores: 4 },
        { ...base, renderer: 'Intel(R) UHD Graphics 620' },
        { ...base, renderer: 'Intel(R) UHD Graphics 620', dpr: 2 },
        { ...base, renderer: '', cores: 2, memoryGb: 2 },
        base,
        monster,
      ];
      const offenders = probes.filter((p) => firstGuess(p) === 'extreme');
      check(
        'firstGuess never returns extreme, across every probe in this file and a monster machine',
        offenders.length === 0,
        String(offenders.length),
      );
    }
  }

  // ---- p95 is nearest-rank, and does not reorder the caller's buffer ----------------------
  {
    const samples = [5, 5, 5, 5, 5, 5, 5, 5, 5, 40];
    const copy = [...samples];
    check('p95 of ten samples is the worst one', p95(samples) === 40, String(p95(samples)));
    check('p95 does not mutate its input', samples.every((v, i) => v === copy[i]));
    check('p95 of nothing is 0, not NaN', p95([]) === 0);
    check('the three warm-up/slip thresholds are the spec\u2019s three numbers', WARMUP_DOWN_MS === 16.7 && WARMUP_UP_MS === 6 && SLIP_MS === 25);
  }

  // ---- THE GOVERNOR, on an injected clock -------------------------------------------------
  //
  // This is the one piece of the graphics lane with real BEHAVIOUR in it, and it is also the
  // one piece that cannot be watched in a browser an agent drives: `requestAnimationFrame` only
  // fires when something forces a paint, so a scripted session never produces the steady stream
  // of frames a two-second warm-up is measuring. The clock is a parameter for exactly this
  // reason (see `createQualityGovernor`'s own note), so the policy is driven here instead:
  // frames in, preset changes out.
  //
  // ⚠️ THESE CHECKS WRITE THE SHARED SETTINGS STORE, which is module state for the process.
  // Every block restores it, and the last line of the section resets it outright.
  {
    /** feed `frames` samples of `ms` each, one per `stepMs` of simulated wall clock. */
    const drive = (gov: { sample(ms: number): void }, clock: { t: number }, frames: number, ms: number, stepMs = 16): void => {
      for (let i = 0; i < frames; i++) {
        clock.t += stepMs;
        gov.sample(ms);
      }
    };

    // a slow machine on Auto steps DOWN once the warm-up window closes
    {
      setGraphicsTier('high', true);
      const clock = { t: 0 };
      const gov = createQualityGovernor(() => clock.t);
      drive(gov, clock, 200, 30);
      check('warm-up: over the 60 Hz budget steps the preset DOWN one', getGraphics().tier === 'medium', getGraphics().tier);
      check('warm-up: and it is still Auto afterwards (a measurement is not a choice)', getGraphics().preset === 'auto');
    }

    // a fast machine steps UP
    {
      setGraphicsTier('medium', true);
      const clock = { t: 0 };
      const gov = createQualityGovernor(() => clock.t);
      drive(gov, clock, 200, 3);
      check('warm-up: comfortably inside the budget steps the preset UP one', getGraphics().tier === 'high', getGraphics().tier);
    }

    // THE WARM-UP STEP NEVER CLIMBS INTO EXTREME, even off frames that would otherwise step up:
    // the only way past Ultra is the measured trial, which starts with a baseline (block below)
    {
      setGraphicsTier('ultra', true);
      const clock = { t: 0 };
      const gov = createQualityGovernor(() => clock.t);
      drive(gov, clock, 200, 3); // 3 ms frames: comfortably inside WARMUP_UP_MS
      check(
        'warm-up: an Auto device already at Ultra with 3 ms frames stays at Ultra (the step stops there; a baseline follows)',
        getGraphics().tier === 'ultra' && getGraphics().preset === 'auto' && gov.phase === 'baseline',
        `${getGraphics().tier} ${gov.phase}`,
      );
      gov.dispose();
    }

    // a HAND-PICKED preset is not moved by detection
    {
      setGraphicsTier('ultra', false);
      const clock = { t: 0 };
      const gov = createQualityGovernor(() => clock.t);
      drive(gov, clock, 200, 40);
      check('warm-up: a hand-picked preset is left alone', getGraphics().tier === 'ultra' && getGraphics().preset === 'ultra');
    }

    // a HAND-PICKED EXTREME is left alone by the warm-up too, good frames or bad
    {
      setGraphicsTier('extreme', false);
      const clock = { t: 0 };
      const gov = createQualityGovernor(() => clock.t);
      drive(gov, clock, 200, 40);
      check(
        'warm-up: a hand-picked Extreme is left alone',
        getGraphics().tier === 'extreme' && getGraphics().preset === 'extreme',
      );
    }

    // AUTO, PICKED WHILE ON EXTREME WITH NO STORED PASS, DROPS TO ULTRA — `setGraphicsPreset('auto')`
    // clamps rather than leaving "Auto" on an Extreme no trial measured (a PASS keeps it: below).
    {
      setGraphicsTier('extreme', false);
      setGraphicsPreset('auto');
      check(
        "setGraphicsPreset('auto') while on Extreme leaves the tier at Ultra, not Extreme",
        getGraphics().tier === 'ultra' && getGraphics().preset === 'auto',
        `${getGraphics().preset}/${getGraphics().tier}`,
      );
    }

    // a warm-up with almost no frames in it decides nothing
    {
      setGraphicsTier('high', true);
      const clock = { t: 0 };
      const gov = createQualityGovernor(() => clock.t);
      drive(gov, clock, 8, 90, 300);
      check('warm-up: too few frames to be a measurement decides nothing', getGraphics().tier === 'high');
    }

    // THE SLIP RULE: sustained, once, with a line
    {
      setGraphicsTier('ultra', true);
      const clock = { t: 0 };
      const lines: string[] = [];
      const gov = createQualityGovernor(() => clock.t, (l) => lines.push(l));
      drive(gov, clock, 200, 8); // a clean warm-up first (8 ms is inside the up threshold)
      const afterWarmup = getGraphics().tier;
      drive(gov, clock, 60, 40); // ~1 s of 40 ms frames: over the threshold, not yet sustained
      const midSlip = getGraphics().tier;
      drive(gov, clock, 250, 40); // past SLIP_WINDOW_MS
      check('slip: a second of bad frames is not enough (that is a hiccup, not a machine)', midSlip === afterWarmup, `${afterWarmup} -> ${midSlip}`);
      check('slip: a sustained one lowers the preset', getGraphics().tier === stepTier(afterWarmup, -1), getGraphics().tier);
      const once = getGraphics().tier;
      drive(gov, clock, 600, 60);
      check('slip: and it fires ONCE, however bad it gets after', getGraphics().tier === once, getGraphics().tier);
      check('slip: it writes exactly one line, and the line says what happened', lines.filter((l) => /lowered/i.test(l)).length === 1, lines.join(' | '));
    }

    // THE SLIP RULE ON A HAND-PICKED EXTREME: it still lowers (§4.6's own exception — a
    // measurement overrides a choice), but it lands on a NAMED Ultra, never back on Auto.
    {
      setGraphicsTier('extreme', false);
      const clock = { t: 0 };
      const lines: string[] = [];
      const gov = createQualityGovernor(() => clock.t, (l) => lines.push(l));
      drive(gov, clock, 200, 8); // clear the warm-up window; a hand pick is untouched either way
      check('slip: a hand-picked Extreme survives a clean warm-up unchanged', getGraphics().tier === 'extreme' && getGraphics().preset === 'extreme');
      drive(gov, clock, 250, 40); // past SLIP_WINDOW_MS of bad frames
      check(
        'slip: a hand-picked Extreme slips once to a NAMED Ultra, not to Auto',
        getGraphics().tier === 'ultra' && getGraphics().preset === 'ultra',
        `${getGraphics().preset}/${getGraphics().tier}`,
      );
      check('slip: ...and says so', lines.some((l) => /lowered to ultra/i.test(l)), lines.join(' | '));
    }

    // A GOVERNOR WITH decide=false MEASURES BUT NEVER WRITES — the replay export and the
    // gallery's fixed-High scenes (`renderScene.ts` passes `!this.fixedTier`).
    {
      setGraphicsTier('high', true); // Auto, so a decide=true governor fed these frames WOULD move it
      const clock = { t: 0 };
      const gov = createQualityGovernor(() => clock.t, undefined, false);
      drive(gov, clock, 625, 40); // 10 s of frames well over the slip threshold
      check(
        'decide=false: the preset is untouched after a 2 s warm-up AND ~8 s of 40 ms frames past it',
        getGraphics().tier === 'high' && getGraphics().preset === 'auto',
        `${getGraphics().preset}/${getGraphics().tier}`,
      );
      check('decide=false: it still reports a p95 for the overlay', gov.p95Ms > 0, String(gov.p95Ms));
    }

    // A BACKGROUNDED TAB IS NOT A SLOW MACHINE (the stall guard)
    {
      setGraphicsTier('ultra', true);
      const clock = { t: 0 };
      const lines: string[] = [];
      const gov = createQualityGovernor(() => clock.t, (l) => lines.push(l));
      drive(gov, clock, 200, 8);
      const before = getGraphics().tier;
      // ten "frames" a second apart, each measuring the whole second away - what an alt-tabbed
      // or paint-gated tab hands the governor
      drive(gov, clock, 10, 1000, 1000);
      check('stall: a tab that was not being drawn does not lower anything', getGraphics().tier === before, `${before} -> ${getGraphics().tier}`);
      check('stall: and it writes no line either', lines.filter((l) => /lowered/i.test(l)).length === 0, lines.join(' | '));
      check('stall: the guard sits well past any frame a human would sit through', STALL_MS >= 250 && STALL_MS < SLIP_WINDOW_MS, String(STALL_MS));
    }

    check('the warm-up window is the spec\u2019s two seconds', WARMUP_MS === 2000);
    resetGraphicsToAuto();
  }

  // ══ AUTO'S EXTREME TRIAL (owner, 2026-10-10: "Extreme should be able to be picked by auto") ══
  //
  // Auto reaches Extreme only by drawing it and measuring it (`graphics/auto.ts`). Everything
  // here is the POLICY on a fake clock with fake samples, the same way the governor block above
  // is driven: frames in, preset changes and stored verdicts out. The GPU timer helper is driven
  // against a fake WebGL context at the end.
  //
  // ⚠️ WRITES THE SHARED SETTINGS STORE, like the block above. Every case starts from
  // `resetGraphicsToAuto()` and the block ends on it.
  {
    const P60 = 1000 / 60;
    interface Frames {
      cpu: number;
      period?: number;
      /** GPU ms per frame, or omitted for a browser that cannot time the GPU */
      gpu?: number;
      /** every `lateEvery`th frame takes `latePeriod` instead (a missed vsync) */
      lateEvery?: number;
      latePeriod?: number;
      /** the page was hidden before each of these frames (`GovernorOptions.hides`) */
      hidden?: boolean;
    }
    /** the fake clock, and the page-hide count the governors built here read */
    interface Clock {
      t: number;
      hides: number;
    }
    /** feed `ms` worth of frames; the period is the clock step, so `now() - cpu` is each frame's start. */
    const feed = (gov: QualityGovernor, clock: Clock | { t: number }, ms: number, f: Frames): void => {
      const end = clock.t + ms;
      let i = 0;
      while (clock.t < end) {
        i++;
        const late = f.lateEvery !== undefined && i % f.lateEvery === 0;
        clock.t += late ? (f.latePeriod ?? 2 * P60) : (f.period ?? P60);
        if (f.hidden && 'hides' in clock) clock.hides++;
        gov.sample(f.cpu);
        if (f.gpu !== undefined) gov.gpuSample(f.gpu);
      }
    };
    const GOOD: Frames = { cpu: 3, gpu: 3 };
    /** what the fake scene reports: chunks ready (`v`), a chunk that failed, and the canvas size in
     * Extreme megapixels (omitted: the scene cannot say). */
    interface Fx {
      v: boolean;
      failed?: boolean;
      mp?: number;
    }
    const effectsOf = (fx: Fx): (() => EffectsState) => () => (fx.failed ? 'failed' : fx.v ? 'ready' : 'loading');
    /** a fresh Auto device on `tier`, a governor keyed to `gpu`, and its event lines. */
    const start = (tier: GraphicsTier, gpu = 'GPU-A', ready: Fx = { v: true }, decide = true) => {
      resetGraphicsToAuto();
      setGraphicsTier(tier, true);
      const clock: Clock = { t: 0, hides: 0 };
      const lines: string[] = [];
      const gov = createQualityGovernor(() => clock.t, (l) => lines.push(l), decide, {
        gpu,
        effects: effectsOf(ready),
        hides: () => clock.hides,
        pixels: () => ready.mp ?? NaN,
      });
      return { gov, clock, lines, ready };
    };
    /** a governor on whatever the store holds now (a stored verdict, a hand pick), on its own clock */
    const govOn = (gpu = 'GPU-A', fx: Fx = { v: true }) => {
      const clock: Clock = { t: 0, hides: 0 };
      const lines: string[] = [];
      const gov = createQualityGovernor(() => clock.t, (l) => lines.push(l), true, {
        gpu,
        effects: effectsOf(fx),
        hides: () => clock.hides,
        pixels: () => fx.mp ?? NaN,
      });
      return { gov, clock, lines };
    };
    /** warm-up and baseline on Ultra with headroom: the trial has started when this returns. */
    const toTrial = (gpu = 'GPU-A', ready: Fx = { v: true }, base: Frames = GOOD) => {
      const s = start('ultra', gpu, ready);
      feed(s.gov, s.clock, WARMUP_MS + 20, base);
      feed(s.gov, s.clock, BASELINE_MS + 20, base);
      return s;
    };
    /** through the settle and one full measurement window. */
    const measure = (s: { gov: QualityGovernor; clock: { t: number } }, f: Frames): void => {
      feed(s.gov, s.clock, TRIAL_SETTLE_MS + TRIAL_MS + 300, f);
    };
    const g = () => getGraphics();
    const state = () => `${g().preset}/${g().tier} ${JSON.stringify(g().extremeTrial ?? null)}`;

    check('auto/trial: Auto may sit on Extreme now, and its first guess and warm-up step still stop at Ultra', GFX_AUTO_MAX_TIER === 'extreme' && GFX_AUTO_STEP_MAX_TIER === 'ultra');
    // DELIBERATE PINS: these tie docs/area/biobuzz.md's numbers to the code's. The behaviour each
    // one drives is checked by the cases below.
    check(
      'auto/trial: the numbers the doc quotes — 3 s window, 14 ms GPU, 5 % late, 50 fps on-time pace, an 18 ms entry period, entry GPU = 14 ms ÷ the 3× Extreme factor',
      TRIAL_MS === 3000 && TRIAL_GPU_MS === 14 && TRIAL_LATE_MAX === 0.05 && TRIAL_MIN_FPS === 50 && ENTRY_PERIOD_MS === 18 && EXTREME_COST_FACTOR === 3 && Math.abs(TRIAL_ENTRY_GPU_MS - 14 / 3) < 1e-9,
    );
    check('auto/guard: the guard’s numbers: 20 ms GPU p95 or 25 % late frames, sustained 3 s; a cap is taken for 25 fps at the slowest', GUARD_GPU_MS === 20 && GUARD_LATE_MAX === 0.25 && GUARD_WINDOW_MS === 3000 && PACE_FLOOR_MAX_MS === 40);
    {
      // THE LATE LINE, PANEL BY PANEL: half a vsync past the vsyncs a 60 fps frame takes there. The
      // old max(1.5 × period, 18 ms) put it at 18 ms on 144 and 165 Hz, which made a 55 fps frame
      // late there and nowhere else.
      const panels: [hz: number, line: number][] = [[60, 25], [75, 33.33], [100, 25], [120, 20.83], [144, 24.31], [165, 21.21], [240, 18.75]];
      const got = panels.map(([hz]) => lateThreshold(1000 / hz));
      check(
        'auto/late: the late line is 25 / 33.3 / 25 / 20.8 / 24.3 / 21.2 / 18.75 ms on 60 / 75 / 100 / 120 / 144 / 165 / 240 Hz',
        panels.every(([, line], i) => Math.abs(got[i] - line) < 0.01),
        got.map((v) => v.toFixed(2)).join(' '),
      );
      // a 60 Hz panel measures 16.6 to 16.8 ms; without the slack 16.6 would read as two vsyncs a frame
      check('auto/late: a 60 Hz panel measured at 16.6 or 16.8 ms still draws its line at one missed vsync', Math.abs(lateThreshold(16.6) - 24.9) < 0.01 && Math.abs(lateThreshold(16.8) - 25.2) < 0.01, `${lateThreshold(16.6)} ${lateThreshold(16.8)}`);
      // a GPU that holds 60 fps draws no late frame on any panel: its slowest frame is ceil(16.7 / P) vsyncs
      const ok = panels.every(([hz]) => {
        const p = 1000 / hz;
        return Math.ceil(P60 / p - 1e-9) * p < lateThreshold(p) && (Math.ceil(P60 / p - 1e-9) + 1) * p > lateThreshold(p);
      });
      check('auto/late: on every panel a 60 fps frame is on time and one more vsync is late', ok);
    }

    // ── entry, waiting for the chunks, and a PASS on a timed GPU ─────────────────────────────
    {
      const ready = { v: false };
      const s = start('ultra', 'GPU-A', ready);
      feed(s.gov, s.clock, WARMUP_MS + 20, GOOD);
      check('auto/trial: a warm-up that lands on Ultra runs a BASELINE first, still on Ultra', s.gov.phase === 'baseline' && g().tier === 'ultra', `${s.gov.phase} ${state()}`);
      feed(s.gov, s.clock, BASELINE_MS + 20, GOOD);
      check(
        'auto/trial: a baseline with headroom starts the trial — Auto, on Extreme, with a line',
        s.gov.phase === 'trial-load' && g().preset === 'auto' && g().tier === 'extreme' && s.lines.some((l) => /trying Extreme/.test(l)),
        `${s.gov.phase} ${state()} | ${s.lines.join(' | ')}`,
      );
      // the chunks have not arrived: ten seconds of terrible frames must decide NOTHING
      feed(s.gov, s.clock, 10000, { cpu: 40, gpu: 40, period: 50 });
      check('auto/trial: nothing is measured until the scene reports Extreme ready', s.gov.phase === 'trial-load' && g().tier === 'extreme' && !g().extremeTrial, `${s.gov.phase} ${state()}`);
      ready.v = true;
      feed(s.gov, s.clock, 100, { cpu: 40, gpu: 40, period: 50 });
      check('auto/trial: ready, then a settle (the first frames compile Extreme’s programs)', s.gov.phase === 'trial-settle', s.gov.phase);
      feed(s.gov, s.clock, TRIAL_SETTLE_MS, { cpu: 5, gpu: 9 });
      check('auto/trial: after the settle, the measured window', s.gov.phase === 'trial', s.gov.phase);
      feed(s.gov, s.clock, TRIAL_MS + 100, { cpu: 5, gpu: 9 });
      const v = g().extremeTrial;
      check(
        'auto/trial: PASS (9 ms GPU p95, no late frames, 5 ms CPU) keeps Extreme under Auto and stores a PASS for this GPU with the measured period',
        s.gov.phase === 'watch' && g().preset === 'auto' && g().tier === 'extreme' && v?.gpu === 'GPU-A' && v.pass === true && Math.abs((v.periodMs ?? 0) - P60) < 0.01,
        state(),
      );
      check('auto/trial: ...and the PASS line names the GPU time', s.lines.some((l) => /Extreme \(auto, 9\.0 ms GPU p95, 0% of frames late\)/.test(l)), s.lines.join(' | '));
      // the PASS is a measurement and survives the blob round trip
      const round = coerceGraphicsState(JSON.parse(JSON.stringify(g())));
      check(
        'auto/trial: the stored PASS survives a JSON round trip through the coercer',
        round.preset === 'auto' && round.tier === 'extreme' && round.extremeTrial?.pass === true && round.extremeTrial.gpu === 'GPU-A',
        JSON.stringify(round.extremeTrial ?? null),
      );
    }

    // ── the three ways to FAIL ──────────────────────────────────────────────────────────────
    {
      const s = toTrial();
      measure(s, { cpu: 5, gpu: 18 });
      check(
        'auto/trial: FAIL by GPU (18 ms p95 > 14) goes back to Ultra, still Auto, and stores a FAIL',
        g().preset === 'auto' && g().tier === 'ultra' && g().extremeTrial?.pass === false && g().extremeTrial?.gpu === 'GPU-A',
        state(),
      );
      check('auto/trial: ...with a line naming the measurement', s.lines.some((l) => /Ultra \(auto\)\. On Extreme: 18\.0 ms GPU p95\./.test(l)), s.lines.join(' | '));
    }
    {
      // NO TIMER (Firefox, Safari): one frame in ten misses its vsync, 10 % > 5 %
      const s = toTrial('GPU-A', { v: true }, { cpu: 3 });
      measure(s, { cpu: 5, lateEvery: 10 });
      check('auto/trial: FAIL by late frames on a browser with no GPU timer (10 % > 5 %)', g().tier === 'ultra' && g().extremeTrial?.pass === false, state());
      check('auto/trial: ...and the line says late frames', s.lines.some((l) => /On Extreme: (9|10|11)% of frames late\./.test(l)), s.lines.join(' | '));
    }
    {
      // NO TIMER, and a healthy Extreme: one miss in fifty is 2 %
      const s = toTrial('GPU-A', { v: true }, { cpu: 3 });
      measure(s, { cpu: 5, lateEvery: 50 });
      check('auto/trial: PASS with no GPU timer at all (2 % late), and the line says no GPU time it does not have', g().tier === 'extreme' && g().extremeTrial?.pass === true && s.lines.some((l) => /Extreme \(auto, [1-3]% of frames late\)/.test(l)), `${state()} | ${s.lines.join(' | ')}`);
    }
    {
      const s = toTrial();
      measure(s, { cpu: 20, gpu: 9 });
      check('auto/trial: FAIL by CPU (20 ms p95 > 16.7) even with a fast GPU', g().tier === 'ultra' && g().extremeTrial?.pass === false && s.lines.some((l) => /20\.0 ms CPU p95/.test(l)), `${state()} | ${s.lines.join(' | ')}`);
    }

    // ── entry conditions: no headroom, no trial, nothing stored ──────────────────────────────
    {
      const s = start('ultra');
      feed(s.gov, s.clock, WARMUP_MS + 20, GOOD);
      feed(s.gov, s.clock, BASELINE_MS + 20, { cpu: 7, gpu: 3 });
      check('auto/entry: a baseline CPU p95 at 7 ms (not under the 6 ms up-step) does not trial', s.gov.phase === 'watch' && g().tier === 'ultra' && !g().extremeTrial, `${s.gov.phase} ${state()}`);
    }
    {
      const s = start('ultra');
      feed(s.gov, s.clock, WARMUP_MS + 20, GOOD);
      feed(s.gov, s.clock, BASELINE_MS + 20, { cpu: 3, gpu: 6 });
      check('auto/entry: a timed Ultra GPU p95 of 6 ms (× 3 > 14) does not trial', s.gov.phase === 'watch' && g().tier === 'ultra' && !g().extremeTrial, `${s.gov.phase} ${state()}`);
    }
    {
      const s = start('ultra');
      feed(s.gov, s.clock, WARMUP_MS + 20, GOOD);
      feed(s.gov, s.clock, BASELINE_MS + 20, { cpu: 3, period: 20 });
      check('auto/entry: an Ultra that does not itself hold ~56 fps (20 ms median period) does not trial', s.gov.phase === 'watch' && g().tier === 'ultra' && !g().extremeTrial, `${s.gov.phase} ${state()}`);
    }
    {
      // the up-step path: a fast High steps to Ultra, and the baseline is measured ON Ultra
      const s = start('high');
      feed(s.gov, s.clock, WARMUP_MS + 20, GOOD);
      const afterWarm = `${g().tier}/${s.gov.phase}`;
      feed(s.gov, s.clock, BASELINE_MS + 20, GOOD);
      check('auto/entry: a warm-up that STEPS UP to Ultra baselines Ultra, then trials', afterWarm === 'ultra/baseline' && g().tier === 'extreme' && s.gov.phase.startsWith('trial'), `${afterWarm} → ${g().tier}/${s.gov.phase}`);
      s.gov.dispose();
    }
    {
      // a warm-up p95 inflated by startup compiles (10 ms: no up-step) still gets its baseline
      const s = start('ultra');
      feed(s.gov, s.clock, WARMUP_MS + 20, { cpu: 10, gpu: 3 });
      check('auto/entry: a warm-up on Ultra between 6 and 16.7 ms still runs a fresh baseline', s.gov.phase === 'baseline', s.gov.phase);
      feed(s.gov, s.clock, BASELINE_MS + 20, GOOD);
      check('auto/entry: ...which is what decides (here: a trial)', s.gov.phase.startsWith('trial') && g().tier === 'extreme', `${s.gov.phase} ${state()}`);
      s.gov.dispose();
    }
    {
      const s = start('high');
      feed(s.gov, s.clock, WARMUP_MS + 20, { cpu: 10, gpu: 3 });
      feed(s.gov, s.clock, 8000, GOOD);
      check('auto/entry: a warm-up that ends below Ultra never baselines or trials', s.gov.phase === 'watch' && g().tier === 'high', `${s.gov.phase} ${state()}`);
    }

    // ── a stored verdict: no re-trial after a FAIL, a new GPU re-trials, a PASS starts there ──
    {
      resetGraphicsToAuto();
      setGraphicsTier('ultra', true, { gpu: 'GPU-A', pass: false, periodMs: P60 });
      const clock = { t: 0 };
      const gov = createQualityGovernor(() => clock.t, undefined, true, { gpu: 'GPU-A' });
      feed(gov, clock, 12000, GOOD);
      check('auto/verdict: a device that FAILED on this GPU does not trial again (12 s of perfect frames)', gov.phase === 'watch' && g().tier === 'ultra' && g().extremeTrial?.pass === false, `${gov.phase} ${state()}`);
      const other = createQualityGovernor(() => clock.t, undefined, true, { gpu: 'GPU-B' });
      feed(other, clock, WARMUP_MS + 20, GOOD);
      check('auto/verdict: ...but a verdict measured on ANOTHER GPU is not this one’s: it baselines', other.phase === 'baseline', other.phase);
      other.dispose();
    }
    {
      resetGraphicsToAuto();
      setGraphicsTier('medium', true, { gpu: 'GPU-A', pass: true, periodMs: P60 });
      const probe: GpuProbe = { renderer: 'GPU-A', vendor: '', adapter: '', memoryGb: 2, cores: 2, dpr: 1, webgl2: true, software: false };
      const tier = applyFirstGuess(probe, '');
      check('auto/verdict: a stored PASS on this GPU starts the device on Extreme (first guess or not)', tier === 'extreme' && g().tier === 'extreme' && g().preset === 'auto', state());
      const clock = { t: 0 };
      const gov = createQualityGovernor(() => clock.t, undefined, true, { gpu: 'GPU-A' });
      feed(gov, clock, WARMUP_MS + 20, { cpu: 12, gpu: 9 });
      check('auto/verdict: ...and its warm-up does not step it (no trial, no step: the guard watches)', gov.phase === 'watch' && g().tier === 'extreme', `${gov.phase} ${state()}`);
      setGraphicsTier('medium', true, { gpu: 'GPU-A', pass: true });
      const otherTier = applyFirstGuess({ ...probe, renderer: 'GPU-B' }, '');
      check('auto/verdict: a PASS stored for another GPU is a first guess like any other', otherTier !== 'extreme' && g().tier === otherTier, state());
    }
    {
      // the warm-up lands on Ultra with a PASS already stored (Auto picked again mid-session)
      resetGraphicsToAuto();
      setGraphicsTier('ultra', true, { gpu: 'GPU-A', pass: true, periodMs: P60 });
      const clock = { t: 0 };
      const gov = createQualityGovernor(() => clock.t, undefined, true, { gpu: 'GPU-A' });
      feed(gov, clock, WARMUP_MS + 20, GOOD);
      check('auto/verdict: a warm-up that lands on Ultra with a PASS stored goes to Extreme without a second trial', g().tier === 'extreme' && gov.phase === 'watch', `${gov.phase} ${state()}`);
    }

    // ── coercion: junk, an old blob, a half-finished trial ───────────────────────────────────
    {
      const base = { preset: 'auto', tier: 'ultra', settings: GFX_PRESETS.ultra };
      const junk: unknown[] = [null, 'x', 5, [], { gpu: 5, pass: true }, { gpu: 'a', pass: 'yes' }, { gpu: 'x'.repeat(300), pass: true }, { pass: true }];
      const kept = junk.filter((j) => coerceGraphicsState({ ...base, extremeTrial: j }).extremeTrial !== undefined);
      check('auto/coerce: a malformed verdict is dropped, never half-read', kept.length === 0, JSON.stringify(kept));
      const odd = coerceGraphicsState({ ...base, extremeTrial: { gpu: 'a', pass: true, periodMs: 1e9 } }).extremeTrial;
      check('auto/coerce: a junk period is dropped and the verdict kept', odd?.pass === true && odd.periodMs === undefined, JSON.stringify(odd ?? null));
      const old = coerceGraphicsState(base);
      check('auto/coerce: an old blob (no verdict) reads back with no `extremeTrial` key at all', !('extremeTrial' in old) && old.preset === 'auto' && old.tier === 'ultra', JSON.stringify(Object.keys(old)));
      const mid = coerceGraphicsState({ preset: 'auto', tier: 'extreme', settings: GFX_PRESETS.extreme });
      check('auto/coerce: Auto on Extreme with no PASS (a tab closed mid-trial) reads back as Auto on Ultra', mid.preset === 'auto' && mid.tier === 'ultra' && matchesPreset(mid.settings, 'ultra'), `${mid.preset}/${mid.tier}`);
      const passed = coerceGraphicsState({ preset: 'auto', tier: 'extreme', settings: GFX_PRESETS.extreme, extremeTrial: { gpu: 'a', pass: true } });
      check('auto/coerce: ...and with a PASS it stays on Extreme', passed.tier === 'extreme' && passed.preset === 'auto');
      const s = coerceGraphicsState({ ...base, extremeTrial: { gpu: 'a', pass: true } });
      check('auto/coerce: a verdict answers for its own GPU only', extremeTrialFor(s, 'a')?.pass === true && extremeTrialFor(s, 'b') === undefined);
      check('auto/coerce: an old build that reads the blob ignores the field (the three it reads are unchanged)', coerceGraphicsState({ ...base, extremeTrial: { gpu: 'a', pass: true } }).settings.shadows === GFX_PRESETS.ultra.shadows);
      check('auto/coerce: the field’s own coercer takes a well-formed verdict as is', JSON.stringify(coerceExtremeTrial({ gpu: 'a', pass: false, periodMs: 6.9 })) === '{"gpu":"a","pass":false,"periodMs":6.9}');
    }

    // ── picking Auto: a stored PASS keeps Extreme, and a foreign one is caught at the next frame ─
    {
      resetGraphicsToAuto();
      setGraphicsTier('extreme', false, { gpu: 'GPU-A', pass: true, periodMs: P60 });
      setGraphicsPreset('auto');
      check("auto/pick: setGraphicsPreset('auto') on Extreme with a stored PASS keeps Extreme", g().preset === 'auto' && g().tier === 'extreme', state());
      const clock = { t: 0 };
      const lines: string[] = [];
      const gov = createQualityGovernor(() => clock.t, (l) => lines.push(l), true, { gpu: 'GPU-B' });
      feed(gov, clock, WARMUP_MS + 600, GOOD);
      check('auto/pick: ...but a governor on ANOTHER GPU drops it to Ultra at its first check', g().preset === 'auto' && g().tier === 'ultra', `${state()} | ${lines.join(' | ')}`);
      resetGraphicsToAuto();
      check('auto/pick: Reset to Auto clears the verdict (how a failed device gets another trial)', g().extremeTrial === undefined);
    }

    // ── the Extreme guard ───────────────────────────────────────────────────────────────────
    {
      // AUTO, from a stored PASS: GPU p95 25 ms sustained
      resetGraphicsToAuto();
      setGraphicsTier('extreme', true, { gpu: 'GPU-A', pass: true, periodMs: P60 });
      const clock = { t: 0 };
      const lines: string[] = [];
      const gov = createQualityGovernor(() => clock.t, (l) => lines.push(l), true, { gpu: 'GPU-A' });
      feed(gov, clock, WARMUP_MS + 20, { cpu: 4, gpu: 9 });
      feed(gov, clock, 2000, { cpu: 4, gpu: 25 });
      const mid = g().tier;
      feed(gov, clock, 3000, { cpu: 4, gpu: 25 });
      check('auto/guard: two seconds of 25 ms GPU frames are not yet sustained', mid === 'extreme', mid);
      check(
        'auto/guard: three seconds of them lower an Auto Extreme to Ultra, still Auto, and store a FAIL',
        g().preset === 'auto' && g().tier === 'ultra' && g().extremeTrial?.pass === false && g().extremeTrial?.gpu === 'GPU-A',
        state(),
      );
      check('auto/guard: ...with one line that names the GPU time', lines.filter((l) => /lowered to Ultra: 25\.0 ms GPU p95 on Extreme/.test(l)).length === 1, lines.join(' | '));
      const once = g().tier;
      feed(gov, clock, 6000, { cpu: 40, gpu: 40 });
      check('auto/guard: once per scene, shared with the CPU slip', g().tier === once, g().tier);
    }
    {
      // NO TIMER: a third of the frames late
      resetGraphicsToAuto();
      setGraphicsTier('extreme', true, { gpu: 'GPU-A', pass: true, periodMs: P60 });
      const clock = { t: 0 };
      const gov = createQualityGovernor(() => clock.t, undefined, true, { gpu: 'GPU-A' });
      feed(gov, clock, WARMUP_MS + 20, { cpu: 4 });
      feed(gov, clock, 4500, { cpu: 4, lateEvery: 3 });
      check('auto/guard: a third of the frames late, sustained, lowers it with no GPU timer at all', g().tier === 'ultra' && g().extremeTrial?.pass === false, state());
    }
    {
      // A SESSION PAINTED AT 30 FPS (Chrome's energy saver, Safari's low power mode, the capture
      // harness): every frame is 33 ms against a stored 60 Hz PASS, and none of them is evidence
      for (const hand of [false, true]) {
        resetGraphicsToAuto();
        setGraphicsTier('extreme', !hand, hand ? undefined : { gpu: 'GPU-A', pass: true, periodMs: P60 });
        const clock = { t: 0 };
        const gov = createQualityGovernor(() => clock.t, undefined, true, { gpu: 'GPU-A' });
        feed(gov, clock, 12000, { cpu: 4, period: 2 * P60 });
        check(
          `auto/guard: a session capped at 30 fps does not lower ${hand ? 'a hand-picked' : 'an Auto'} Extreme, or store a FAIL (the guard reads the pace it is drawn at)`,
          g().tier === 'extreme' && g().preset === (hand ? 'extreme' : 'auto') && g().extremeTrial?.pass !== false,
          state(),
        );
      }
      // ...while an Extreme the GPU holds at ~40 fps on a 60 Hz panel (16.7 / 33.3 alternating)
      // still shows half its frames late against the panel's own 16.7
      resetGraphicsToAuto();
      setGraphicsTier('extreme', true, { gpu: 'GPU-A', pass: true, periodMs: P60 });
      const clock = { t: 0 };
      const gov = createQualityGovernor(() => clock.t, undefined, true, { gpu: 'GPU-A' });
      feed(gov, clock, WARMUP_MS + 20, { cpu: 4 });
      feed(gov, clock, 4500, { cpu: 4, lateEvery: 2 });
      check('auto/guard: ...but an Extreme alternating 16.7 / 33.3 ms (half its vsyncs missed) is still lowered', g().tier === 'ultra' && g().extremeTrial?.pass === false, state());
    }
    {
      // a HICCUP is not sustained: 1.5 s of bad frames, then good ones
      resetGraphicsToAuto();
      setGraphicsTier('extreme', true, { gpu: 'GPU-A', pass: true, periodMs: P60 });
      const clock = { t: 0 };
      const gov = createQualityGovernor(() => clock.t, undefined, true, { gpu: 'GPU-A' });
      feed(gov, clock, WARMUP_MS + 20, { cpu: 4, gpu: 9 });
      feed(gov, clock, 1500, { cpu: 4, gpu: 30, lateEvery: 2 });
      feed(gov, clock, 8000, { cpu: 4, gpu: 9 });
      check('auto/guard: a second and a half of bad frames between good ones lowers nothing', g().tier === 'extreme', state());
    }
    {
      // the STALL guard holds for the Extreme guard too, for a page that was HIDDEN between frames
      resetGraphicsToAuto();
      setGraphicsTier('extreme', true, { gpu: 'GPU-A', pass: true, periodMs: P60 });
      const { gov, clock } = govOn();
      feed(gov, clock, WARMUP_MS + 20, { cpu: 4, gpu: 9 });
      feed(gov, clock, 12000, { cpu: 4, period: 1000, hidden: true });
      check('auto/guard: a tab that was not being drawn (hidden, one frame a second) is not evidence', g().tier === 'extreme', state());
    }
    {
      // ...but on a page that stayed VISIBLE, a frame a second on an Auto Extreme IS Extreme. Before
      // the review (2026-10-10) every such frame was thrown away as a stall, and an Extreme drawn
      // at 2 fps from a stored PASS was never lowered, in any scene.
      for (const period of [650, 1000]) {
        resetGraphicsToAuto();
        setGraphicsTier('extreme', true, { gpu: 'GPU-A', pass: true, periodMs: P60 });
        const { gov, clock, lines } = govOn();
        feed(gov, clock, WARMUP_MS + 20, { cpu: 4 });
        feed(gov, clock, 6000, { cpu: 4, period });
        check(
          `auto/guard: an Auto Extreme drawn at ${(1000 / period).toFixed(1)} fps on a visible page is lowered to Ultra inside 6 s and stores a FAIL`,
          g().preset === 'auto' && g().tier === 'ultra' && g().extremeTrial?.pass === false && lines.some((l) => /of frames late on Extreme/.test(l)),
          `${state()} | ${lines.join(' | ')}`,
        );
      }
      // and the same visible stalls on anything else are still the stall guard's (no slip)
      resetGraphicsToAuto();
      setGraphicsTier('high', false);
      const { gov, clock } = govOn();
      feed(gov, clock, WARMUP_MS + 20, { cpu: 4 });
      feed(gov, clock, 12000, { cpu: 40, period: 1000 });
      check('auto/guard: visible one-second frames on a hand-picked High are still not evidence (only Extreme on Auto counts them)', g().preset === 'high' && g().tier === 'high', state());
    }
    {
      // A HAND-PICKED Extreme is NOT guarded (review, 2026-10-10): 22 ms of GPU (~45 fps) and
      // 16.7 / 33.3 alternating frames both keep the player's pick and store nothing
      for (const f of [{ cpu: 8, gpu: 22 }, { cpu: 8, lateEvery: 2 }, { cpu: 8, gpu: 18, lateEvery: 2 }] as Frames[]) {
        resetGraphicsToAuto();
        setGraphicsTier('extreme', false);
        const { gov, clock } = govOn();
        feed(gov, clock, WARMUP_MS + 20, { cpu: 4, gpu: 9 });
        feed(gov, clock, 8000, f);
        check(
          `auto/guard: a hand-picked Extreme is left alone at ${f.gpu ? `${f.gpu} ms GPU` : 'no GPU timer'}${f.lateEvery ? ', half its frames late' : ''} (the guard is Auto’s)`,
          g().preset === 'extreme' && g().tier === 'extreme' && g().extremeTrial === undefined && !gov.wantsGpu,
          state(),
        );
      }
      // ...while the CPU slip still lowers a hand pick, as it always has, to a NAMED Ultra
      resetGraphicsToAuto();
      setGraphicsTier('extreme', false);
      const { gov, clock } = govOn();
      feed(gov, clock, WARMUP_MS + 20, { cpu: 4, gpu: 9 });
      feed(gov, clock, 4500, { cpu: 30, gpu: 9 });
      check('auto/guard: the 25 ms CPU slip still lowers a hand-picked Extreme to a NAMED Ultra, with no verdict', g().preset === 'ultra' && g().tier === 'ultra' && g().extremeTrial === undefined, state());
    }
    {
      // a hand-picked Extreme on a 60 Hz panel with no timer that misses one vsync in eight:
      // 12.5 % late, under the guard's 25 %
      resetGraphicsToAuto();
      setGraphicsTier('extreme', false);
      const clock = { t: 0 };
      const gov = createQualityGovernor(() => clock.t, undefined, true, { gpu: 'GPU-A' });
      feed(gov, clock, WARMUP_MS + 20, { cpu: 4 });
      feed(gov, clock, 8000, { cpu: 4, lateEvery: 8, latePeriod: 30 });
      check('auto/guard: a hand-picked Extreme that misses one vsync in eight is left alone (12.5 % < 25 %)', g().preset === 'extreme', state());
    }
    {
      // a CUSTOM branched from Extreme is the player's own tune: the guard leaves it to the CPU slip
      resetGraphicsToAuto();
      setGraphicsTier('extreme', false);
      setGraphicsSetting('hfov', 110);
      const clock = { t: 0 };
      const gov = createQualityGovernor(() => clock.t, undefined, true, { gpu: 'GPU-A' });
      feed(gov, clock, WARMUP_MS + 20, { cpu: 4, gpu: 9 });
      feed(gov, clock, 6000, { cpu: 4, gpu: 25 });
      check('auto/guard: a Custom branched from Extreme is not guarded (a GPU-bound one is the CPU slip’s, or nobody’s)', g().preset === 'custom' && g().tier === 'extreme', state());
    }

    // ── the trial and everything else that may happen during one ─────────────────────────────
    {
      // the STALL guard inside the trial window: ten one-second gaps would be 5 % late on their own
      const s = toTrial();
      feed(s.gov, s.clock, TRIAL_SETTLE_MS + 1500, { cpu: 5, gpu: 9 });
      feed(s.gov, s.clock, 10000, { cpu: 5, gpu: 9, period: 1000, hidden: true });
      measure(s, { cpu: 5, gpu: 9 });
      check('auto/trial: a tab hidden mid-trial restarts the window instead of failing it', g().tier === 'extreme' && g().extremeTrial?.pass === true, `${state()} | ${s.lines.join(' | ')}`);
    }

    // ── a SLOW Extreme always reaches a verdict (review, 2026-10-10) ─────────────────────────
    // It used to be stuck in the trial for the scene's life: a window with under 20 frames was
    // re-opened, frames over 500 ms were thrown away as stalls, and the CPU slip does not run in a
    // trial. Every case here must end within a bounded time, with nothing left on trial.
    {
      // 5 fps (200 ms frames), no GPU timer
      const s = toTrial('GPU-A', { v: true }, { cpu: 3 });
      feed(s.gov, s.clock, TRIAL_SETTLE_MS + TRIAL_MS + 400, { cpu: 5, period: 200 });
      check(
        'auto/slow: a 5 fps Extreme FAILS at the end of its 3 s window (Ultra, still Auto, a FAIL stored, the line says 5 fps)',
        s.gov.phase === 'watch' && g().preset === 'auto' && g().tier === 'ultra' && g().extremeTrial?.pass === false && s.lines.some((l) => /On Extreme: 5 fps\./.test(l)),
        `${s.gov.phase} ${state()} | ${s.lines.join(' | ')}`,
      );
    }
    {
      // 1.5 fps (650 ms frames, each one past STALL_MS) on a page that stayed visible, through the
      // settle and the window
      const s = toTrial();
      feed(s.gov, s.clock, 6000, { cpu: 5, gpu: 600, period: 650 });
      check(
        'auto/slow: 650 ms frames on a visible page are Extreme’s, not stalls: FAIL inside 6 s',
        s.gov.phase === 'watch' && g().tier === 'ultra' && g().extremeTrial?.pass === false,
        `${s.gov.phase} ${state()} | ${s.lines.join(' | ')}`,
      );
    }
    {
      // 6.25 fps with 120 ms CPU frames: a FAIL, and the CPU slip does not then lower ULTRA for the
      // trial's frames (its rolling window is cleared on the way back)
      const s = toTrial('GPU-A', { v: true }, { cpu: 3 });
      feed(s.gov, s.clock, TRIAL_SETTLE_MS + TRIAL_MS + 400, { cpu: 120, period: 160 });
      const after = `${g().tier} ${JSON.stringify(g().extremeTrial ?? null)}`;
      feed(s.gov, s.clock, 6000, { cpu: 3 });
      check(
        'auto/slow: a 120 ms CPU Extreme FAILS, and Ultra is not slipped afterwards for frames it never drew',
        after.startsWith('ultra') && g().preset === 'auto' && g().tier === 'ultra' && g().extremeTrial?.pass === false,
        `${after} → ${state()} | ${s.lines.join(' | ')}`,
      );
    }
    {
      // the chunks never arrive AND every frame is past STALL_MS: the 15 s deadline still fires
      const s = toTrial('GPU-A', { v: false });
      feed(s.gov, s.clock, TRIAL_READY_TIMEOUT_MS + 1300, { cpu: 5, period: 600 });
      check(
        'auto/slow: never-ready chunks with 600 ms frames abandon the trial at 15 s: Ultra, still Auto, nothing stored',
        s.gov.phase === 'watch' && g().preset === 'auto' && g().tier === 'ultra' && g().extremeTrial === undefined && s.lines.some((l) => /did not load/.test(l)),
        `${s.gov.phase} ${state()} | ${s.lines.join(' | ')}`,
      );
    }
    {
      // ONE main-thread hitch in the window is one late frame, not a 48 fps mean: still a PASS
      const s = toTrial();
      feed(s.gov, s.clock, TRIAL_SETTLE_MS + 1000, { cpu: 5, gpu: 9 });
      feed(s.gov, s.clock, 600, { cpu: 5, gpu: 9, period: 600 });
      measure(s, { cpu: 5, gpu: 9 });
      check('auto/slow: one 600 ms hitch inside the window still PASSES (one late frame of ~145)', g().tier === 'extreme' && g().extremeTrial?.pass === true, `${state()} | ${s.lines.join(' | ')}`);
    }

    // ── HIGH-REFRESH PANELS: the same GPU work gets the same verdict as on 60 Hz ────────────
    {
      const hz = (n: number): number => 1000 / n;
      const trialOn = (panel: number, f: Frames, base: Frames = { cpu: 3, gpu: 3, period: hz(panel) }) => {
        const s = toTrial('GPU-A', { v: true }, base);
        measure(s, f);
        return s;
      };
      // 165 Hz, 11.5 ms of GPU: two vsyncs a frame, one in eight at three (~77 fps). It FAILED with
      // 12 % late under the old 18 ms floor, and passed on 60 Hz.
      let s = trialOn(165, { cpu: 5, gpu: 11.5, period: 2 * hz(165), lateEvery: 8, latePeriod: 3 * hz(165) });
      check('auto/hz: 165 Hz, 11.5 ms GPU (~77 fps) PASSES, as on 60 Hz', g().tier === 'extreme' && g().extremeTrial?.pass === true && Math.abs((g().extremeTrial?.periodMs ?? 0) - hz(165)) < 0.05, `${state()} | ${s.lines.join(' | ')}`);
      s = trialOn(60, { cpu: 5, gpu: 11.5 });
      check('auto/hz: ...and the same work on 60 Hz PASSES', g().extremeTrial?.pass === true, state());
      // 144 Hz, 12 ms (~66 fps): two vsyncs, one in eight at three
      s = trialOn(144, { cpu: 5, gpu: 12, period: 2 * hz(144), lateEvery: 8, latePeriod: 3 * hz(144) });
      check('auto/hz: 144 Hz, 12 ms GPU (~66 fps) PASSES', g().tier === 'extreme' && g().extremeTrial?.pass === true, `${state()} | ${s.lines.join(' | ')}`);
      // 144 Hz with no timer, every other frame at four vsyncs (~43 fps): late frames FAIL it
      s = trialOn(144, { cpu: 5, period: 3 * hz(144), lateEvery: 2, latePeriod: 4 * hz(144) }, { cpu: 3, period: hz(144) });
      check('auto/hz: 144 Hz, half the frames at four vsyncs (~41 fps) FAILS on late frames', g().tier === 'ultra' && g().extremeTrial?.pass === false && s.lines.some((l) => /of frames late\.|fps\./.test(l)), `${state()} | ${s.lines.join(' | ')}`);
      // 75 Hz, no timer, every frame at two vsyncs: 37.5 fps, all of it on time by the vsync grid
      s = trialOn(75, { cpu: 5, period: 2 * hz(75) }, { cpu: 3, period: hz(75) });
      check('auto/hz: 75 Hz at a steady 37.5 fps (on time by the grid) FAILS on its pace', g().tier === 'ultra' && g().extremeTrial?.pass === false && s.lines.some((l) => /On Extreme: 3[78] fps\./.test(l)), `${state()} | ${s.lines.join(' | ')}`);
      // 75 Hz at ~60 fps: three frames at one vsync, one at two
      s = trialOn(75, { cpu: 5, period: hz(75), lateEvery: 4, latePeriod: 2 * hz(75) }, { cpu: 3, period: hz(75) });
      check('auto/hz: 75 Hz at ~60 fps (one frame in four at two vsyncs) PASSES', g().tier === 'extreme' && g().extremeTrial?.pass === true, `${state()} | ${s.lines.join(' | ')}`);
      // the guard on a 165 Hz PASS: Extreme settling at three vsyncs (55 fps) is not late there
      resetGraphicsToAuto();
      setGraphicsTier('extreme', true, { gpu: 'GPU-A', pass: true, periodMs: hz(165) });
      const o = govOn();
      feed(o.gov, o.clock, WARMUP_MS + 20, { cpu: 4, period: hz(165) });
      feed(o.gov, o.clock, 8000, { cpu: 4, period: 3 * hz(165) });
      check('auto/hz: the guard leaves a 165 Hz Extreme at a steady 55 fps alone', g().tier === 'extreme', state());
      feed(o.gov, o.clock, 5000, { cpu: 4, period: 3 * hz(165), lateEvery: 2, latePeriod: 5 * hz(165) });
      check('auto/hz: ...and lowers it when half its frames take five vsyncs (~41 fps)', g().tier === 'ultra' && g().extremeTrial?.pass === false, state());
    }

    // ── a chunk that FAILED: the column on screen is not the one the verdict would be for ─────
    {
      const fx: Fx = { v: false };
      const s = toTrial('GPU-A', fx);
      feed(s.gov, s.clock, 1000, { cpu: 5, gpu: 9 });
      fx.failed = true;
      feed(s.gov, s.clock, 100, { cpu: 5, gpu: 9 });
      check(
        'auto/failed: a chunk that fails while the trial waits ends it: Ultra, still Auto, NOTHING stored',
        s.gov.phase === 'watch' && g().preset === 'auto' && g().tier === 'ultra' && g().extremeTrial === undefined && s.lines.some((l) => /unavailable/.test(l)),
        `${s.gov.phase} ${state()} | ${s.lines.join(' | ')}`,
      );
    }
    {
      // ...and one that fails mid-window (post dropped while drawing): no PASS for a stripped Extreme
      const fx: Fx = { v: true };
      const s = toTrial('GPU-A', fx);
      feed(s.gov, s.clock, TRIAL_SETTLE_MS + 1500, { cpu: 5, gpu: 3 });
      fx.failed = true;
      feed(s.gov, s.clock, TRIAL_MS, { cpu: 5, gpu: 3 });
      check('auto/failed: a chunk that fails mid-window stores no PASS', g().tier === 'ultra' && g().extremeTrial === undefined, `${state()} | ${s.lines.join(' | ')}`);
    }

    // ── a verdict is for a SIZE (`ExtremeTrial.mp`, `TRIAL_SIZE_SLACK`) ──────────────────────
    {
      check('auto/size: the slack is 1.3×', TRIAL_SIZE_SLACK === 1.3);
      const pass: ExtremeTrial = { gpu: 'a', pass: true, mp: 4.67 };
      const fail: ExtremeTrial = { gpu: 'a', pass: false, mp: 8.3 };
      check(
        'auto/size: a PASS answers for up to 1.3× its canvas, a FAIL for down to 1 / 1.3 of it, and one with no size (or no size to compare) for any',
        verdictStands(pass, 6) && !verdictStands(pass, 6.2) && verdictStands(fail, 6.5) && !verdictStands(fail, 6.3) && verdictStands({ gpu: 'a', pass: true }, 8.3) && verdictStands(pass, undefined),
      );
      // the trial stores the size it measured, rounded
      const s = toTrial('GPU-A', { v: true, mp: 4.66556 });
      measure(s, { cpu: 5, gpu: 9 });
      check('auto/size: a trial stores the Extreme megapixels it drew (to 0.01)', g().extremeTrial?.pass === true && g().extremeTrial?.mp === 4.67, state());
      // a PASS at 4.67 MP, and the canvas has grown to 8.3 (a 1440p window): Extreme for the
      // warm-up (a first guess cannot see the canvas), then Ultra and a fresh trial
      const fx: Fx = { v: true, mp: 8.3 };
      const probe: GpuProbe = { renderer: 'GPU-A', vendor: '', adapter: '', memoryGb: 8, cores: 8, dpr: 1, webgl2: true, software: false };
      check('auto/size: the stored PASS still starts the page on Extreme', applyFirstGuess(probe, '') === 'extreme' && g().tier === 'extreme', state());
      const big = govOn('GPU-A', fx);
      feed(big.gov, big.clock, WARMUP_MS + 20, GOOD);
      check(
        'auto/size: ...and the warm-up sends a canvas past 1.3× the measured one back to Ultra and a fresh baseline, with a line',
        g().preset === 'auto' && g().tier === 'ultra' && big.gov.phase === 'baseline' && big.lines.some((l) => /Measuring Extreme again/.test(l)),
        `${big.gov.phase} ${state()} | ${big.lines.join(' | ')}`,
      );
      feed(big.gov, big.clock, BASELINE_MS + 20, GOOD);
      measure(big, { cpu: 5, gpu: 18 });
      check('auto/size: the new trial’s verdict replaces the old one, with the new size', g().extremeTrial?.pass === false && g().extremeTrial?.mp === 8.3, state());
      // a FAIL at 8.3 MP does not answer for a 4.67 MP window: that one is trialled
      const small = govOn('GPU-A', { v: true, mp: 4.67 });
      feed(small.gov, small.clock, WARMUP_MS + 20, GOOD);
      check('auto/size: a FAIL measured on a much bigger canvas does not stop a trial on a smaller one', small.gov.phase === 'baseline', small.gov.phase);
      small.gov.dispose();
      // ...but one at about the same size does
      resetGraphicsToAuto();
      setGraphicsTier('ultra', true, { gpu: 'GPU-A', pass: false, mp: 4.67 });
      const same = govOn('GPU-A', { v: true, mp: 4.2 });
      feed(same.gov, same.clock, 8000, GOOD);
      check('auto/size: a FAIL at about this size is final until Reset to Auto', same.gov.phase === 'watch' && g().tier === 'ultra', `${same.gov.phase} ${state()}`);
      // the size field is coerced like the rest
      const base = { preset: 'auto', tier: 'ultra', settings: GFX_PRESETS.ultra };
      const mps = [-1, 0, 41, 'x', NaN].map((mp) => coerceGraphicsState({ ...base, extremeTrial: { gpu: 'a', pass: true, mp } }).extremeTrial);
      check('auto/size: a junk size is dropped and the verdict kept', mps.every((v) => v?.pass === true && v.mp === undefined), JSON.stringify(mps));
      check('auto/size: a good size is kept', coerceGraphicsState({ ...base, extremeTrial: { gpu: 'a', pass: true, mp: 4.67 } }).extremeTrial?.mp === 4.67);
      // a context loss on Auto Extreme stores the size it lost the context at
      const lost = contextLossTrial({ preset: 'auto', tier: 'extreme', settings: { ...GFX_PRESETS.extreme } }, 'GPU-A', 8.3);
      check('auto/size: a context loss stores its FAIL with the size', lost?.pass === false && lost.mp === 8.3, JSON.stringify(lost ?? null));
    }

    // ── the GPU is timed only while something reads it (`wantsGpu`) ────────────────────────
    {
      const fx: Fx = { v: false };
      const s = start('ultra', 'GPU-A', fx);
      const seen: string[] = [];
      const note = (label: string): void => void seen.push(`${label}:${s.gov.wantsGpu ? 'on' : 'off'}`);
      note('warmup');
      feed(s.gov, s.clock, WARMUP_MS + 20, GOOD);
      note('baseline');
      feed(s.gov, s.clock, BASELINE_MS + 20, GOOD);
      note('trial');
      fx.v = true;
      measure(s, { cpu: 5, gpu: 18 });
      note('ultra-watch');
      check(
        'auto/gpu: timed in the baseline and the trial, not in the warm-up or on an Auto Ultra afterwards',
        seen.join(' ') === 'warmup:off baseline:on trial:on ultra-watch:off',
        seen.join(' '),
      );
      resetGraphicsToAuto();
      setGraphicsTier('extreme', true, { gpu: 'GPU-A', pass: true, periodMs: P60 });
      const x = govOn();
      feed(x.gov, x.clock, WARMUP_MS + 20, { cpu: 4, gpu: 9 });
      const onAutoX = x.gov.wantsGpu;
      feed(x.gov, x.clock, 4500, { cpu: 4, gpu: 25 });
      check('auto/gpu: timed on an Auto Extreme (the guard reads it), and not once the guard has lowered it', onAutoX && g().tier === 'ultra' && !x.gov.wantsGpu, `${onAutoX} ${state()}`);
      resetGraphicsToAuto();
      setGraphicsTier('low', false);
      const low = govOn();
      feed(low.gov, low.clock, 6000, GOOD);
      const fixed = start('ultra', 'GPU-A', { v: true }, false);
      feed(fixed.gov, fixed.clock, 6000, GOOD);
      check('auto/gpu: never timed on a hand-picked Low, or on a fixed-tier scene', !low.gov.wantsGpu && !fixed.gov.wantsGpu);
    }
    {
      // the player picks a column mid-trial: the trial is over and NOTHING is stored
      const s = toTrial();
      feed(s.gov, s.clock, 200, { cpu: 5, gpu: 9 });
      setGraphicsPreset('high');
      measure(s, { cpu: 5, gpu: 30 });
      check('auto/trial: a hand pick mid-trial ends it, keeps the pick, and stores nothing', s.gov.phase === 'watch' && g().preset === 'high' && g().extremeTrial === undefined, `${s.gov.phase} ${state()}`);
    }
    {
      // the chunks never arrive
      const s = toTrial('GPU-A', { v: false });
      feed(s.gov, s.clock, TRIAL_READY_TIMEOUT_MS + 100, { cpu: 5, gpu: 9 });
      check(
        'auto/trial: chunks that never load abandon the trial: Ultra, still Auto, nothing stored (nothing was measured)',
        s.gov.phase === 'watch' && g().preset === 'auto' && g().tier === 'ultra' && g().extremeTrial === undefined && s.lines.some((l) => /did not load/.test(l)),
        `${state()} | ${s.lines.join(' | ')}`,
      );
    }
    {
      // the scene is torn down mid-trial (the view went 2D): never leave an unmeasured Extreme
      const s = toTrial();
      feed(s.gov, s.clock, 300, { cpu: 5, gpu: 9 });
      s.gov.dispose();
      check('auto/trial: a scene disposed mid-trial puts Auto back on Ultra and stores nothing', g().preset === 'auto' && g().tier === 'ultra' && g().extremeTrial === undefined, state());
    }
    {
      // decide=false (the replay export, the gallery) never baselines, trials or writes
      const s = start('ultra', 'GPU-A', { v: true }, false);
      feed(s.gov, s.clock, 12000, GOOD);
      check('auto/trial: a decide=false governor never trials, however fast', s.gov.phase === 'watch' && g().tier === 'ultra' && g().extremeTrial === undefined, `${s.gov.phase} ${state()}`);
    }
    {
      // a hand-picked Ultra is never trialled
      resetGraphicsToAuto();
      setGraphicsTier('ultra', false);
      const clock = { t: 0 };
      const gov = createQualityGovernor(() => clock.t, undefined, true, { gpu: 'GPU-A' });
      feed(gov, clock, 12000, GOOD);
      check('auto/trial: a hand-picked Ultra is never trialled', gov.phase === 'watch' && g().preset === 'ultra' && g().tier === 'ultra', `${gov.phase} ${state()}`);
    }
    {
      // a lost context: Auto on Extreme stores a FAIL; a hand pick and a lower tier store nothing
      const autoX: GraphicsState = { preset: 'auto', tier: 'extreme', settings: { ...GFX_PRESETS.extreme }, extremeTrial: { gpu: 'GPU-A', pass: true, periodMs: 7 } };
      const v = contextLossTrial(autoX, 'GPU-A');
      check(
        'auto/context loss: Auto on Extreme leaves a FAIL for this GPU (keeping the measured period); a hand pick or a lower tier leaves the stored verdict alone',
        v?.pass === false && v.gpu === 'GPU-A' && v.periodMs === 7 &&
          contextLossTrial({ ...autoX, preset: 'extreme' }, 'GPU-A') === undefined &&
          contextLossTrial({ ...autoX, tier: 'ultra' }, 'GPU-A') === undefined,
        JSON.stringify(v ?? null),
      );
    }
    resetGraphicsToAuto();

    // ── the scene's feed, read as source ────────────────────────────────────────────────────
    {
      const sceneSrc = readFileSync(join(SCENE_DIR, 'renderScene.ts'), 'utf8');
      const body = sceneSrc.slice(sceneSrc.indexOf('  render(world: World, frame: SceneFrame): void {'));
      const at = (s: string): number => body.indexOf(s);
      const order = [
        at('const timeGpu = this.governor.wantsGpu;'),
        at('if (timeGpu && !this.gpuTimer) this.gpuTimer = createGpuTimer('),
        at('this.gpuTimer?.poll(this.gpuSink);'),
        at('if (timeGpu) this.gpuTimer?.begin();'),
        at('this.renderer.render(this.scene, camera);'),
        at('this.renderMinimap(frame);'),
        at('this.gpuTimer?.end();'),
        at('this.governor.sample(cost);'),
      ];
      check(
        'auto/scene: render() makes the timer only once the governor wants GPU time, polls old results, opens a query (only while wanted) before the scene pass and closes it after the minimap, before the governor is fed',
        order.every((v, i) => v > 0 && (i === 0 || v > order[i - 1])),
        order.join(' < '),
      );
      check(
        'auto/scene: no GPU timer is made at construction (Low to High, a hand pick and a fixed-tier scene never make one)',
        !/this\.gpuTimer = this\.fixedTier/.test(sceneSrc) &&
          (sceneSrc.match(/createGpuTimer\(/g) ?? []).length === 1 &&
          sceneSrc.includes('if (timeGpu && !this.gpuTimer) this.gpuTimer = createGpuTimer('),
      );
      check(
        'auto/scene: the governor is told the GPU, the effects state, the page hides and the Extreme canvas size',
        /gpu: this\.gpuName,\s*effects: \(\) => this\.effectsState\(\),\s*hides: \(\) => this\.pageHides,\s*pixels: \(\) => this\.extremeMp\(\),/.test(sceneSrc) &&
          /visibilityState === 'hidden'\) this\.pageHides\+\+/.test(sceneSrc),
      );
      check(
        'auto/scene: a chunk that failed reads as failed, not ready',
        /if \(\(post && this\.postFailed\) \|\| \(surf && this\.surfacesFailed\)\) return 'failed';/.test(sceneSrc),
      );
      check(
        'auto/scene: a context loss stores the Extreme verdict, with its size, through contextLossTrial',
        sceneSrc.includes("setGraphicsTier(lowered, g.preset === 'auto', contextLossTrial(g, this.gpuName, this.extremeMp()))"),
      );
      const ui = readFileSync(join(root, 'src', 'ui', 'GraphicsSection.tsx'), 'utf8').replace(/\s+/g, ' ');
      check(
        'auto/ui: the Graphics section no longer says Extreme is a hand pick only, and the Auto row shows the tier it is on',
        !/hand pick only/.test(ui) && /gfx\.preset === 'auto' \? `on \$\{GFX_PRESET_LABEL\[gfx\.tier\]\}`/.test(ui),
      );
      check(
        'auto/ui: ...and it says a failed Extreme is remembered until Reset to Auto',
        /If Extreme is too slow it stays on Ultra until you press Reset to Auto\./.test(ui),
      );
    }

    // ── the GPU timer, against a fake WebGL 2 context ───────────────────────────────────────
    {
      const AVAILABLE = 0x8867;
      const RESULT = 0x8866;
      const ext = { TIME_ELAPSED_EXT: 0x88bf, GPU_DISJOINT_EXT: 0x8fbb };
      interface FakeQ { id: number; endedAt: number; ns: number }
      const fake = (supported: boolean) => {
        const st = { frame: 0, created: 0, deleted: 0, flushes: 0, lost: false, disjoint: false, active: null as FakeQ | null, begun: 0, nsNext: 5e6 };
        const gl = {
          QUERY_RESULT_AVAILABLE: AVAILABLE,
          QUERY_RESULT: RESULT,
          getExtension: (n: string) => (supported && n === 'EXT_disjoint_timer_query_webgl2' ? ext : null),
          createQuery: (): FakeQ => ({ id: st.created++, endedAt: -1, ns: 0 }),
          deleteQuery: () => void st.deleted++,
          flush: () => void st.flushes++,
          isContextLost: () => st.lost,
          beginQuery: (_t: number, q: FakeQ) => {
            if (st.active) throw new Error('nested query');
            st.active = q;
            st.begun++;
          },
          endQuery: () => {
            if (!st.active) throw new Error('no active query');
            st.active.endedAt = st.frame;
            st.active.ns = st.nsNext;
            st.active = null;
          },
          getParameter: (p: number) => {
            if (p !== ext.GPU_DISJOINT_EXT) return null;
            const d = st.disjoint;
            st.disjoint = false; // reading the flag clears it
            return d;
          },
          // a result lands two frames after its query closed
          getQueryParameter: (q: FakeQ, p: number) => (p === AVAILABLE ? q.endedAt >= 0 && st.frame - q.endedAt >= 2 : q.ns),
        };
        return { gl: gl as unknown as WebGL2RenderingContext, st };
      };
      {
        const { gl, st } = fake(false);
        const t = createGpuTimer(gl);
        let got = 0;
        t.begin();
        t.end();
        t.poll(() => got++);
        check('gpu timer: without the extension it reports unsupported and every call is a no-op', !t.supported && got === 0 && st.created === 0 && st.begun === 0);
      }
      {
        const { gl, st } = fake(true);
        const t = createGpuTimer(gl);
        const got: number[] = [];
        const sink = (ms: number): void => void got.push(ms);
        for (let f = 0; f < 1000; f++) {
          st.frame = f;
          st.nsNext = (5 + (f % 3)) * 1e6;
          t.poll(sink);
          t.begin();
          t.end();
        }
        check(
          'gpu timer: a thousand frames reuse the same four queries (nothing created per frame), flush once each (else the query times the next frame’s wait), and hand back every result two frames late, in ms',
          t.supported && st.created === GPU_TIMER_SLOTS && GPU_TIMER_SLOTS === 4 && got.length === 998 && got[0] === 5 && got[1] === 6 && got[2] === 7 && st.flushes === 1000,
          `created ${st.created}, results ${got.length}, first ${got.slice(0, 3).join(',')}`,
        );
        // the GPU falls behind: with every slot pending, a frame is simply not timed
        const before = st.begun;
        for (let f = 1000; f < 1010; f++) {
          st.frame = 1000; // no time passes on the GPU: nothing completes
          t.poll(sink);
          t.begin();
          t.end();
        }
        check('gpu timer: with all four slots in flight it skips the frame instead of nesting or allocating', st.begun - before === 3 && st.created === GPU_TIMER_SLOTS, String(st.begun - before));
        // a disjoint event drops everything in flight
        const n0 = got.length;
        st.disjoint = true;
        st.frame = 1100;
        t.poll(sink);
        check('gpu timer: GPU_DISJOINT_EXT drops every result in flight', got.length === n0, String(got.length - n0));
        st.frame = 1101;
        t.begin();
        t.end();
        st.frame = 1103;
        t.poll(sink);
        check('gpu timer: ...and timing resumes on the next frame', got.length === n0 + 1, String(got.length - n0));
        // a lost context: no calls, no throw, nothing handed out
        st.lost = true;
        const b2 = st.begun;
        let threw = false;
        try {
          t.begin();
          t.end();
          st.frame = 1200;
          t.poll(sink);
          t.dispose();
        } catch {
          threw = true;
        }
        check('gpu timer: a lost context makes every call a quiet no-op', !threw && st.begun === b2 && got.length === n0 + 1);
      }
      {
        // the per-frame methods, read as source: no allocation syntax in begin/end/poll
        const src = readFileSync(join(SCENE_DIR, 'renderGpuTimer.ts'), 'utf8').replace(/\r\n/g, '\n');
        const body = (name: string): string => {
          const i = src.indexOf(`    ${name}(`);
          return i < 0 ? '' : src.slice(i, src.indexOf('\n    },', i));
        };
        const perFrame = ['begin', 'end', 'poll'].map(body);
        const alloc = perFrame.filter((b) => b === '' || /\bnew\s|=>|\.push\(|\.slice\(|\.map\(|\.filter\(|`|=\s*\[|=\s*\{|\(\s*\{/.test(b.slice(b.indexOf('{') + 1)));
        check('gpu timer: begin/end/poll contain no allocation (no new, closure, array or object literal, template, push/slice/map/filter)', alloc.length === 0, alloc.map((b) => b.slice(0, 40)).join(' | '));
        check('gpu timer: the file is a render* file (it may touch GL) and imports nothing', !/^import /m.test(src));
      }
    }
  }

  // ---- the environments, and that every fetched one is credited ---------------------------
  {
    check('the procedural room is first and costs nothing', BB_ENVIRONMENTS[0].id === 'room' && !BB_ENVIRONMENTS[0].hdri);
    // ONE since 2026-10-10, when the school hall became a photographed venue (retired 2026-11-04)
    check('there is exactly one cross-origin HDRI set on this build', hdriEnvironments().length === 1, String(hdriEnvironments().length));
    for (const e of hdriEnvironments()) {
      const h = e.hdri!;
      check(`${e.id}: a 1k .hdr on Poly Haven\u2019s CDN, never a bundled copy`, /^https:\/\/dl\.polyhaven\.org\/.*_1k\.hdr$/.test(h.url), h.url);
      check(
        `${e.id}: CC0, with a licence link and at least one named author`,
        h.license === 'CC0 1.0' && h.licenseUrl.startsWith('https://') && h.authors.length > 0 && h.authors.every((a) => !!a.name && !!a.role),
      );
      check(`${e.id}: the picker states what the download costs`, h.bytes > 1e6 && h.bytes < 4e6 && /MB/.test(e.note), e.note);
    }
    check('an unknown environment id falls back to the room rather than throwing', environmentDef('nope' as never).id === 'room');
    // THE CREDIT IS DERIVED, so a third HDRI cannot ship uncredited. THIRD_PARTY now also
    // carries code/font/CAD credits (Contributors page, "Third-party" section), so this
    // checks that every HDRI has ITS row rather than that the two lists are the same length.
    check(
      'every fetched environment is on the Contributors page',
      hdriEnvironments().every((e) =>
        THIRD_PARTY.some((t) => t.name === e.name && t.license === 'CC0 1.0' && t.credits.length > 0),
      ),
    );
  }

  // ---- nothing bundles an HDRI, which is the one rule stated as a byte count ---------------
  {
    const bundled = allFiles.filter((f) => !f.endsWith('environments.ts') && /\.hdr['"]/.test(readFileSync(f, 'utf8')));
    check('no source file imports or embeds an .hdr (they are fetched, never shipped)', bundled.length === 0, bundled.map(relPosix).join(', '));
  }

  // ---- the SOURCE contracts the settings depend on ----------------------------------------
  {
    const sceneSrc = readFileSync(join(SCENE_DIR, 'renderScene.ts'), 'utf8');
    check('the scene subscribes to the settings (a change applies without a rebuild)', sceneSrc.includes('subscribeGraphics'));
    check(
      'the WebGL context is created with antialias:false - MSAA is the render target\u2019s, which is what makes it live',
      /antialias:\s*false/.test(sceneSrc) && sceneSrc.includes('WebGLRenderTarget'),
    );
    check('the shadow map is DISPOSED when its size changes (else low to high does nothing)', /this\.sun\.shadow\.map\?\.dispose\(\)/.test(sceneSrc));
    check('a software renderer selects the 2D view before it throws', sceneSrc.includes('fallBackTo2d()') && sceneSrc.includes('SceneUnsupportedError'));
    // STUCK ON 2D (tester report, 2026-09-23): a lost context or a failed probe used to STORE
    // '2d', so one GPU hiccup put the device on 2D for good. The fallback is per tab now.
    check('no scene code stores 2D on a failure (the fallback is per tab)', !sceneSrc.includes("setViewPref('2d')"));
    {
      const before = getViewPref();
      fallBackTo2d();
      const during = getViewPref();
      setViewPref('3d');
      const after = getViewPref();
      check('fallBackTo2d reads 2D for this tab, and picking 3D clears it', during === '2d' && after === '3d', `${before} → ${during} → ${after}`);
    }
    // the renderer ITSELF is built by `renderCore.ts`'s shared factory now (the builder preview
    // builds one the same way), so the attribute lives there — the `antialias: false` above is
    // still this file's own call site, which is the half that is a decision rather than plumbing.
    const coreSrc = readFileSync(join(SCENE_DIR, 'renderCore.ts'), 'utf8');
    check('a failed GPU probe is not cached (a retry can succeed without a reload)', /if \(probe\.webgl2 && !probe\.software\) cachedProbe = probe/.test(coreSrc));
    check('a disposed renderer frees its WebGL context now, not at GC', /forceContextLoss\(\)/.test(coreSrc) && sceneSrc.includes('releaseRenderer(this.renderer)'));
    check(
      'powerPreference high-performance on both the probe and the renderer',
      coreSrc.includes('high-performance') && readFileSync(join(GRAPHICS_DIR, 'auto.ts'), 'utf8').includes('high-performance'),
    );
    // ONE light rig, shared. The preview is not allowed to pick its own exposure or its own fill:
    // a robot lit differently in the builder than in the match is the drift roadmap item 1 names.
    check(
      'the light rig is CONSTANTS in renderCore.ts, not literals in either scene',
      /export const SCENE_EXPOSURE/.test(coreSrc) &&
        sceneSrc.includes('createSceneLights()') &&
        // the match scene's per-environment rig (2026-09-21) replaced its two `SCENE_HEMI_*`
        // reads; the constants are still the DEFAULT rig, which `BASE_RIG` copies — asserted
        // value-for-value by the environments block below.
        sceneSrc.includes('applyEnvironmentRig(') &&
        !/new THREE\.HemisphereLight\(/.test(sceneSrc),
    );

    // ══ THE POST PIPELINE (Extreme, 2026-09-27) — AO and bloom's lazy chunk ═══════════════
    //
    // `renderPost.ts` is its own chunk on the same reasoning as `scene/` itself: a static import
    // anywhere else would hoist three's postprocessing classes into a shared chunk with no marker
    // string `bundleaudit` routes by. The rule is checked the same way the scene/sim3d boundaries
    // above are — read the source, not run it — because "only reached one way" is a property of
    // the import graph, not of any one execution.
    {
      const postSrc = readFileSync(join(SCENE_DIR, 'renderPost.ts'), 'utf8');
      const postImportRx = /from\s+['"][^'"]*renderPost['"]|import\(\s*['"][^'"]*renderPost['"]\s*\)/;
      const staticPostImports: string[] = [];
      const dynamicPostImports: string[] = [];
      for (const p of walkTs(join(root, 'src'))) {
        if (p === join(SCENE_DIR, 'renderPost.ts')) continue; // the file does not import itself
        codeLines(p).forEach((line, i) => {
          if (!postImportRx.test(line)) return;
          const loc = `${relPosix(p)}:${i + 1}`;
          if (/import\(/.test(line)) dynamicPostImports.push(loc);
          else staticPostImports.push(loc);
        });
      }
      check('nothing imports renderPost.ts STATICALLY (the post chunk must stay lazy)', staticPostImports.length === 0, staticPostImports.join(', '));
      check(
        'renderPost.ts is reached only from renderScene.ts — its dynamic import, the prefetch, and the type-only alias',
        dynamicPostImports.length >= 2 && dynamicPostImports.every((l) => l.startsWith('src/games/biobuzz/scene/renderScene.ts:')),
        dynamicPostImports.join(', '),
      );

      {
        // the per-frame raise is looked for INSIDE render(), before its scene pass: `applyQuality`
        // has always carried the same line, so a whole-file grep passed with the raise deleted
        const renderBody = sceneSrc.slice(sceneSrc.indexOf('  render(world: World, frame: SceneFrame): void {'));
        const raise = renderBody.indexOf('this.renderer.shadowMap.needsUpdate = true;');
        const scenePass = renderBody.indexOf('this.renderer.render(this.scene, camera);');
        check(
          'the sun’s shadow map is drawn once per FRAME, not once per renderer.render call (autoUpdate off, needsUpdate raised in render() before the scene pass)',
          sceneSrc.includes('this.renderer.shadowMap.autoUpdate = false;') && raise > 0 && scenePass > raise,
          `raise@${raise} scenePass@${scenePass}`,
        );
      }
      check(
        'the bloom emissive raise and the panel cap are restored in a finally (shared materials must never stay raised)',
        /try \{\s*if \(this\.target && canSplit\(this\.renderer, this\.target\)\) \{[\s\S]{0,500}?this\.renderer\.render\(this\.scene, camera\);[\s\S]{0,400}?\} finally \{[\s\S]{0,400}?this\.setGlow\(1\);\s*setClearPanelCap\(null\);/.test(sceneSrc),
      );
      check(
        'a context loss asks contextLossTier (the settings), not the Extreme label',
        sceneSrc.includes('lowered = contextLossTier(g, buf.x * buf.y);') && !sceneSrc.includes("g.tier === 'extreme'"),
      );
      check(
        'a post pass that throws puts back what the passes change (override material, hidden glass, background, autoClear)',
        postSrc.includes('gtao?.recoverFromThrow();') && postSrc.includes('scene.overrideMaterial = null;') && postSrc.includes('renderer.autoClear = autoClear;'),
      );
      check(
        'the governor decides only for a scene that tunes the tier: never a fixed tier (a replay export) nor the menu stage',
        sceneSrc.includes('createQualityGovernor(() => performance.now(), this.onQualityEvent, this.tunesTier, {') &&
          sceneSrc.includes('this.tunesTier = !this.fixedTier && opts.tunesTier !== false;'),
      );
      check(
        'a failed post chunk, or a pass that throws mid-frame, drops back to the plain picture instead of throwing onward',
        /catch \(err\) \{\s*this\.dropPost\('failed while drawing', err\);/.test(sceneSrc),
      );

      const previewSrc3 = readFileSync(join(SCENE_DIR, 'renderPreview.ts'), 'utf8');
      check(
        'the builder preview clamps its shadow map at 2048, even for Extreme’s 4096 `max`',
        previewSrc3.includes('Math.min(2048, shadowMapSize(q))'),
      );

      check(
        'the GTAO pass hides depthWrite:false meshes from its own G-buffer pass (glass and decals would otherwise occlude)',
        postSrc.includes('m.depthWrite === false || m.visible === false'),
      );
      check(
        '...and the venue’s BackSide enclosures too: from above, the DoubleSide override drew the hall ceiling over the field and the clip box threw all of AO away',
        postSrc.includes('m.side === THREE.BackSide'),
      );
      check(
        'studio softboxes are on the overhead-excluded layer, like the hall fittings and the truss (they covered the field corners from above)',
        /function buildSoftboxes[\s\S]*?m\.layers\.set\(VENUE_OVERHEAD_LAYER\);/.test(readFileSync(join(SCENE_DIR, 'renderVenue.ts'), 'utf8')),
      );
      check(
        '...and its normal material is DOUBLE-SIDED, so a single-sided open sheet does not leave a hole',
        postSrc.includes('this.normalMaterial.side = THREE.DoubleSide;'),
      );
    }

    const moduleSrc = readFileSync(join(root, 'src', 'games', 'module.ts'), 'utf8');
    check(
      'GameSceneFactory takes OPTIONAL options (additive: an existing one-argument caller is unchanged)',
      /options\?: SceneOptions/.test(moduleSrc) && /onQualityEvent\?\(line: string\)/.test(moduleSrc),
    );

    // the view key cannot live in the scene - that is the bug it was moved out to fix
    const keySrc = readFileSync(join(GRAPHICS_DIR, 'viewKey.ts'), 'utf8');
    check('the view key is outside the scene and toggles BOTH ways', keySrc.includes("=== '3d' ? '2d' : '3d'"));
    check('the scene no longer binds `t` itself (it could only ever go 3D to 2D)', !/case 't':/.test(sceneSrc));
    check('one shared listener, reference-counted (three hosts may hold it at once)', keySrc.includes('refs++') && keySrc.includes('attachedTo'));

    const replaySrc = readFileSync(join(root, 'src', 'ui', 'ReplayView.tsx'), 'utf8');
    check('the export menu picks a view and a camera', replaySrc.includes('exportView') && replaySrc.includes('exportCam') && replaySrc.includes("'chase'"));
    check('a 3D export is fixed at High and binds no input', replaySrc.includes("quality: 'high'") && replaySrc.includes('interactive: false'));
    check(
      'the 3D export composites scene, then the overlay, then both onto the frame, then the burn-in',
      replaySrc.indexOf('scene.render(shot.world, sceneFrame)') <
        replaySrc.indexOf('rend.render(overlayCtx, shot.world, null, localId, true)') &&
        replaySrc.indexOf('rend.render(overlayCtx, shot.world, null, localId, true)') < replaySrc.indexOf('drawImage(scene.element') &&
        replaySrc.indexOf('drawImage(scene.element') < replaySrc.lastIndexOf('drawReplayHud'),
    );
    // ⚠️ THE ONE THAT SHIPPED BLACK FRAMES. `Renderer.render(..., overlayOnly)` opens with a
    // `clearRect` over the whole canvas — right for the live view, where the 2D canvas is a
    // separate sheet above the WebGL one, and fatal in an export if both aim at the same canvas.
    check(
      'the overlay pass has a canvas of its own (it CLEARS, and would wipe the 3D frame)',
      /overlayCtx\s*=\s*overlay\.getContext\('2d'\)/.test(replaySrc) && replaySrc.includes("ctx.drawImage(overlay, 0, 0)"),
    );

    const configureSrc = readFileSync(join(root, 'src', 'ui', 'Configure.tsx'), 'utf8');
    check('Configure routes a Graphics section', configureSrc.includes("'graphics'") && configureSrc.includes('GraphicsSection'));
    check(
      'the Graphics section is LAZY (16 3D settings are not in a DECODE player\u2019s bundle)',
      /lazy\(\(\) => import\('\.\/GraphicsSection'\)/.test(configureSrc),
    );

    const css = readFileSync(join(root, 'src', 'ui', 'styles.css'), 'utf8');
    // THE 3D OVERLAY IS NOT A SECOND READ-OUT ANY MORE. `.bb-gfxstat` sat at `top: 48px;
    // left: 12px` \u2014 on top of the event log at `top: 52px; left: 14px` \u2014 so the scene's
    // counters now go to `src/perfStats.ts` and are printed by the ONE display, `.perf-hud`,
    // in the opposite corner. The scrim clause is still the point of the check: this card
    // floats over a lit 3D background and takes the bands' own token rather than a literal.
    check(
      'the performance read-out has a style, and takes the HUD scrim\u2019s token rather than a second literal',
      css.includes('.perf-hud') && css.includes('.game-root.view-3d .status-wrap') && !css.includes('.bb-gfxstat {'),
    );
    check(
      'the 3D scene publishes its counters instead of drawing its own corner div over the event log',
      readFileSync(join(BIOBUZZ_DIR, 'scene', 'renderStats.ts'), 'utf8').includes('publishRenderStats') &&
        !readFileSync(join(BIOBUZZ_DIR, 'scene', 'renderStats.ts'), 'utf8').includes('createElement'),
    );
    // THE GALLERY'S 3D STILLS share ONE scene across every cell. A browser caps live WebGL
    // contexts (Chrome at about 16) and this grid is 30-odd cells, so a scene per cell would
    // silently start dropping the oldest ones — the failure looks like "some cells went black",
    // which is exactly what a reviewer would report as a renderer bug.
    const gallerySrc = readFileSync(join(BIOBUZZ_DIR, 'Gallery.tsx'), 'utf8');
    check(
      'the gallery builds ONE 3D scene for the whole grid',
      /function use3dStillScene/.test(gallerySrc) && (gallerySrc.match(/f\(host, \{ quality/g) ?? []).length === 1,
      String((gallerySrc.match(/f\(host, \{ quality/g) ?? []).length),
    );
    check('and it reaches it through the module slot, never a direct scene import', gallerySrc.includes("moduleFor('biobuzz').scene"));
    check('a per-scene 3D camera is optional and defaults to orbit (the gallery/spectator shot)', /camera3d\?: /.test(readFileSync(join(BIOBUZZ_DIR, 'scenes.ts'), 'utf8')) && gallerySrc.includes("camera ?? 'orbit'"));

    // THE TOUCH LAYER's toggle: a button, not a `MobileLayout` key (that would be a field in
    // another lane's `src/types.ts` plus a settings migration, for a control pressed twice a
    // session), and only for the game that HAS a 3D view.
    const mobileSrc = readFileSync(join(root, 'src', 'ui', 'MobileControls.tsx'), 'utf8');
    check('the touch layer has a 2D/3D toggle, gated to BIOBUZZ', mobileSrc.includes('mobile-view-btn') && mobileSrc.includes("game === 'biobuzz'"));
    check('...and it is NOT a draggable layout key', !/['"]view['"]\s*:/.test(mobileSrc) && !mobileSrc.includes("L['view']"));
    check('the view key is armed for the whole match by the INPUT layer, not by the scene', readFileSync(join(root, 'src', 'input', 'input.ts'), 'utf8').includes('installViewKey()'));

    // ══ THE 3D ROBOT BUILDER (`docs/roadmap.md` item 1) ═══════════════════════════════════
    //
    // Item 1's stated risk is one sentence: "preview and match must not drift". Every check in
    // this block is that sentence turned into something a grep can refuse, because a preview that
    // has drifted looks exactly as convincing as one that has not — the whole point of the
    // feature is that a player trusts it, so nothing here can be left to a habit.
    {
      const previewSrc = readFileSync(join(SCENE_DIR, 'renderPreview.ts'), 'utf8');
      const robotsSrc = readFileSync(join(SCENE_DIR, 'renderRobots.ts'), 'utf8');
      const slotSrc = readFileSync(join(BIOBUZZ_DIR, 'Preview3D.tsx'), 'utf8');
      // COMMENTS STRIPPED for the two rules below: both of them are about what the file DOES, and
      // this file's headers quote the very strings they forbid while explaining why.
      const slotCode = codeLines(join(BIOBUZZ_DIR, 'Preview3D.tsx')).join('\n');
      const bbMod = moduleFor('biobuzz');
      const builderSrc = readFileSync(join(BIOBUZZ_DIR, 'Builder.tsx'), 'utf8');
      const menuSrc = readFileSync(join(root, 'src', 'ui', 'Menu.tsx'), 'utf8');

      // ── ONE GENERATOR ────────────────────────────────────────────────────────────────────
      check(
        'renderRobots.ts EXPORTS buildRobotGroup (else the preview cannot share it)',
        /export function buildRobotGroup\(/.test(robotsSrc),
      );
      check(
        'the preview builds its robot with buildRobotGroup — the match\u2019s own generator',
        /import \{[^}]*buildRobotGroup[^}]*\} from '\.\/renderRobots'/.test(previewSrc) &&
          // the 4th argument is the TIER's wheel tessellation (`bbWheelDetail`, 2026-09-21) — the
          // one thing a preview may pass that the match does not, and it passes the same function
          previewSrc.includes('buildRobotGroup(spec, 1, alliance, builtWheelDetail)'),
      );
      // and it draws NOTHING of its own: a `new THREE.Mesh` in here would be the second drawing
      // of a robot that this whole design exists to not have. The floor disc is the one mesh the
      // preview owns, and it is not part of the robot.
      {
        const meshes = (previewSrc.match(/new THREE\.Mesh\(/g) ?? []).length;
        check('...and it builds no robot geometry of its own (one mesh: the floor disc)', meshes === 1, String(meshes));
      }

      // ── ONE REBUILD KEY ──────────────────────────────────────────────────────────────────
      // The thumbnail cache lives in the MAIN chunk and has to key on the same identity the
      // generator rebuilds on, without loading the scene chunk to ask. Two copies is exactly how
      // a cached thumbnail ends up showing the previous build.
      check(
        'the rebuild key is bbSpecKey, in ONE place, read by the generator and the thumbnail cache',
        !/function specKey\(/.test(robotsSrc) &&
          robotsSrc.includes('bbSpecKey(r.spec)') &&
          previewSrc.includes('bbSpecKey(next)') &&
          slotSrc.includes('bbSpecKey(spec)'),
      );
      // ⚠️ AND IT KEYS ON `teamNumber`, WHICH IS NOT A SHAPE. The ROBOT SIGNS rasterise the number
      // into their texture at BUILD time (R403), so from the day the signs started printing
      // `spec.teamNumber` it became part of the built geometry's identity: without it, editing
      // only the team number leaves the old number on both plates AND in the cached thumbnail.
      // Measured as a behaviour, not grepped — two specs differing in nothing else must not
      // collide.
      {
        const keyFor = (teamNumber: number): string =>
          bbSpecKey(bbCoerceSpec({ ...BB_DEFAULT_SPEC, teamNumber } as RobotSpec));
        const a = keyFor(19745);
        const b = keyFor(12345);
        const same = keyFor(19745);
        check('the rebuild key separates two builds that differ only in team number', a !== b, `${a} vs ${b}`);
        check('...and is stable for the same team number', a === same);
      }

      // ── THE COSMETIC CHASSIS COLOUR, AND THE ALLIANCE (the gap item 1 names) ─────────────
      // 2D has always been fill = `chassisFill(chassisColor)`, alliance = the outline. 3D filled
      // the chassis with the ALLIANCE and never rendered `chassisColor` at all, so a supporter's
      // colour vanished the moment they pressed `t`. This is the fix, pinned.
      check(
        'the 3D chassis is FILLED with chassisFill(spec.chassisColor), the 2D allowlist',
        // the named import, not the whole line: `INTAKE_RAIL_T` joined it when the intake arms
        // became a truss, and pinning the line spelling made this fail for an unrelated reason
        /import \{[^}]*\bchassisFill\b[^}]*\} from '\.\.\/\.\.\/\.\.\/config';/.test(robotsSrc) &&
          robotsSrc.includes('solidMat(chassisFill(spec.chassisColor)'),
      );
      check(
        // the red/blue silhouette line is GONE, and so is the dark halo that sat under it (owner,
        // 2026-09-21, twice: "...the robot now just has a black outline. fix this"). A 3D robot
        // carries NO drawn edge line at all.
        '...and the ALLIANCE is the ROBOT SIGNS only: no edge line round the chassis, never the fill',
        !/new THREE\.LineSegments\(/.test(robotsSrc) &&
          !/outlineHalo|:outline`/.test(robotsSrc) &&
          robotsSrc.includes('getSignTexture(bbRobotSignText(spec), alliance, plateFontOf(spec).key)') &&
          !/chassisGeometry\([^)]*\), solidMat\(color/.test(robotsSrc),
      );

      // ══ THE ROBOT SIGN (§12.4 — R401, R402, R403) ════════════════════════════════════════
      //
      // Owner, 2026-09-19, items 1-3: two signs, not one; follow the real ROBOT SIGN rules; and
      // the number on the plate must be the ROBOT'S team number. The rule text is quoted in
      // `renderRobots.ts`'s own header and every number below is the manual's, not a taste call:
      //
      //   R401  minimum TWO per ROBOT, in >= 2 separate locations on opposite or adjacent
      //         surfaces; minimally 6.5 in wide and 2.5 in tall; supported by the structure.
      //   R402  a SOLID red or blue opaque rectangle >= 6.5 x 2.5 in, and visible markings other
      //         than the R403 number, fasteners, corner/fold/cutout slivers and template marks
      //         are PROHIBITED -- which is why the old white border is gone.
      //   R403  solid opaque WHITE Arabic numerals approx 2.25 in tall, >= 0.25 in of background
      //         round them, never vertically stacked (Fig 12-10 also rules mirrored text out).
      //
      // What shipped before: ONE square placard `min(3.6, length * 0.3)` on the LEFT plate only,
      // with a white stroked frame, printing the robot's SLOT INDEX (`String(id)`, 0..3). Every
      // one of the three rules was broken, and the number was not the team's.
      {
        // -- (1) TWO SIGNS, ONE PER SIDE ------------------------------------------------------
        check(
          'R401: the robot carries TWO ROBOT SIGNS, named left and right',
          robotsSrc.includes("[[1, 'left'], [-1, 'right']] as const") &&
            robotsSrc.includes('sign.name = `robot:${id}:sign:${where}`'),
        );
        check(
          '...on OPPOSITE surfaces, mirrored across the chassis centreline',
          robotsSrc.includes('sign.position.set(0, side * (spec.width / 2 + 0.05), BB_PLATE_H * 0.5)'),
        );
        check('...and the single-placard spelling is gone', !/robot:\$\{id\}:sign`/.test(robotsSrc));

        // -- (2) THE RULED DIMENSIONS ---------------------------------------------------------
        // Against the RULE's floors, which are exported beside the plate, not against a literal
        // copied out of the renderer -- the same reason the tape and plate rectangles are.
        check(`R401.B/R402: the plate is at least 6.5 in wide (${BB_SIGN_W})`, BB_SIGN_W >= BB_SIGN_MIN_W, `${BB_SIGN_W}`);
        check(`R401.C/R402: ...and at least 2.5 in tall (${BB_SIGN_H})`, BB_SIGN_H >= BB_SIGN_MIN_H, `${BB_SIGN_H}`);
        check(
          'R403.A+B: the height is EXACTLY the 2.25-in digits plus 0.25 in of background top and bottom',
          Math.abs(BB_SIGN_H - (BB_SIGN_DIGIT_H + 2 * BB_SIGN_MARGIN)) < 1e-9 && BB_SIGN_DIGIT_H === 2.25 && BB_SIGN_MARGIN === 0.25,
          `${BB_SIGN_H} = ${BB_SIGN_DIGIT_H} + 2 x ${BB_SIGN_MARGIN}`,
        );
        // the rule is an ABSOLUTE size in inches. A sign that scaled with the chassis was under
        // the legal minimum on every build in the game, and would go on being under it.
        check(
          '...and the plate does NOT scale with the chassis (the old `min(3.6, spec.length * 0.3)`)',
          !robotsSrc.includes('spec.length * 0.3') && robotsSrc.includes('new THREE.PlaneGeometry(BB_SIGN_W, BB_SIGN_H)'),
        );
        // and it FITS: the smallest chassis this builder can make is 11 x 10 in, and the side
        // plate it mounts on is `BB_PLATE_H` tall.
        {
          const minLen = Math.min(...(['sloped', 'vector', 'triangle'] as const).map((s) => lengthLimits(s).min));
          check(
            'a 6.5 x 2.75 sign fits the SMALLEST legal chassis side plate',
            BB_SIGN_W <= minLen && BB_SIGN_H <= BB_DECK_Z,
            `${BB_SIGN_W} <= ${minLen} long, ${BB_SIGN_H} <= ${BB_DECK_Z} tall`,
          );
        }

        // -- R402: NOTHING ON THE PLATE BUT THE NUMBER ----------------------------------------
        // The old 6-px white `strokeRect` is not one of R402's four permitted markings. Scoped
        // to the texture builder, because the file legitimately strokes other things.
        {
          // the painting lives in `paintSign` since 2026-11-04 (the texture builder calls it, and
          // calls it again when the plate's face lands)
          const at = robotsSrc.indexOf('function paintSign(');
          const body = at < 0 ? '' : robotsSrc.slice(at, robotsSrc.indexOf('\n}', at));
          check('R402: the sign texture strokes nothing (the white border was a prohibited marking)', body.length > 0 && !/stroke/i.test(body));
          check('R402: ...and the whole plate is the solid alliance fill', body.includes("alliance === 'blue' ? BLUE : RED") && body.includes('ctx.fillRect(0, 0, w, h)'));
          check('R403.A: ...with WHITE numerals on it', body.includes("ctx.fillStyle = '#ffffff'"));
          check('R403.C: ...on ONE line, never stacked', (body.match(/fillText\(/g) ?? []).length === 1);
          // the owner's "stretched vertically, making the numbers really thin": a five-digit number
          // was fitted with `ctx.scale(squeeze, 1)`. The layout scales one way for both axes now.
          check(
            'R403: the numerals are never condensed — the sign painter scales nothing, and centres by `plateTextLayout`, not `textBaseline = \'middle\'`',
            body.length > 0 && !/ctx\.scale\(/.test(body) && !/textBaseline = 'middle'/.test(body) && body.includes('plateTextLayout('),
          );
        }

        // -- Fig 12-10: NOT MIRRORED ----------------------------------------------------------
        // Measured on the BASIS, not grepped: a mirrored sign is a rule violation the old Euler
        // spelling (`rotation.set(PI/2, PI, 0)` plus a pre-flipped canvas) made invisible.
        for (const side of [1, -1] as const) {
          const m = new THREE.Matrix4().makeRotationFromQuaternion(bbRobotSignOrientation(side));
          const x = new THREE.Vector3().setFromMatrixColumn(m, 0);
          const y = new THREE.Vector3().setFromMatrixColumn(m, 1);
          const z = new THREE.Vector3().setFromMatrixColumn(m, 2);
          const det = new THREE.Vector3().crossVectors(x, y).dot(z);
          const tag = side > 0 ? 'left' : 'right';
          check(`Fig 12-10 (${tag}): the sign basis is a PROPER rotation, so the digits are not mirrored`, Math.abs(det - 1) < 1e-9, `det ${det.toFixed(6)}`);
          check(`R401 (${tag}): ...it faces outward`, Math.abs(z.y - side) < 1e-9 && Math.abs(z.x) < 1e-9 && Math.abs(z.z) < 1e-9, `n=(${z.x},${z.y},${z.z})`);
          check(`R403 (${tag}): ...and it is upright, so the number is not on its side`, Math.abs(y.z - 1) < 1e-9, `up=(${y.x},${y.y},${y.z})`);
        }
        check('the pre-mirrored canvas hack is gone with it', !/ctx\.scale\(-1, 1\)/.test(robotsSrc));

        // -- (3) THE NUMBER IS THE TEAM'S -----------------------------------------------------
        // It printed `String(id)`, the robot's SLOT in the match (0..3). §12.4: a ROBOT SIGN
        // "identifies a ROBOT'S team number".
        check('the sign no longer prints the robot slot index', !robotsSrc.includes('getSignTexture(id,'));
        for (const [n, want] of [[19745, '19745'], [1, '1'], [186033, '186033']] as const) {
          check(`the sign prints spec.teamNumber (${n})`, bbRobotSignText({ teamNumber: n }) === want, bbRobotSignText({ teamNumber: n }));
        }
        // and the unset case matches what the 2D team card does rather than printing a literal 0,
        // which would read as a real team number
        for (const n of [0, -3, Number.NaN] as const) {
          check(`teamNumber ${n} renders the 2D card's '-', not a digit`, bbRobotSignText({ teamNumber: n }) === '-', bbRobotSignText({ teamNumber: n }));
        }
        check(
          "...and that is the same test the 2D card makes (`teamNumber ? '#'+n : '-'`)",
          readFileSync(join(root, 'src', 'ui', 'GameView.tsx'), 'utf8').includes("{p.teamNumber ? `#${p.teamNumber}` : '-'}"),
        );

        // -- (4) THE NUMBER IS CENTRED, AT ITS FACE'S OWN PROPORTIONS (owner, 2026-11-04) -------
        // "The number inside the number plate is not vertically centered ... it looks like the
        // number is stretched vertically, making the numbers really thin." Two causes, both in the
        // old `getSignTexture`: `textBaseline = 'middle'` centred the EM BOX (the digits landed
        // high: 5 px above "788" and 31 px below it on a capture), and a five-digit number was
        // fitted with `ctx.scale(squeeze, 1)`. `plateTextLayout` is what paints now; held here on
        // the measured tables of every face, at the texture's own pixel box.
        {
          check(
            `the sign texture has the plate's own aspect, so its UVs stretch nothing (${BB_SIGN_TEX_W} x ${BB_SIGN_TEX_H} px for ${BB_SIGN_W} x ${BB_SIGN_H} in)`,
            Number.isInteger(BB_SIGN_TEX_W) &&
              Number.isInteger(BB_SIGN_TEX_H) &&
              Math.abs(BB_SIGN_TEX_W / BB_SIGN_TEX_H - BB_SIGN_W / BB_SIGN_H) < 1e-9 &&
              Math.abs(BB_SIGN_TEX_W / BB_SIGN_W - BB_SIGN_TEX_H / BB_SIGN_H) < 1e-9,
            `${(BB_SIGN_TEX_W / BB_SIGN_TEX_H).toFixed(6)} vs ${(BB_SIGN_W / BB_SIGN_H).toFixed(6)}`,
          );
          const pxIn = BB_SIGN_TEX_H / BB_SIGN_H;
          const W = BB_SIGN_TEX_W;
          const H = BB_SIGN_TEX_H;
          const digitPx = BB_SIGN_DIGIT_H * pxIn;
          const marginPx = BB_SIGN_MARGIN * pxIn;
          const off: string[] = [];
          const over: string[] = [];
          let laid = 0;
          let fiveDigitMinIn = Infinity;
          for (const key of PLATE_FONT_KEYS) {
            const face = PLATE_FONT_METRICS[key];
            for (const text of ['-', '7', '42', '788', '1234', '11111', '19745', '23511', '88888', '99999']) {
              const lay = plateTextLayout(plateInkOf(face, text), W, H, digitPx, marginPx);
              laid++;
              const cx = (lay.box.x0 + lay.box.x1) / 2;
              const cy = (lay.box.y0 + lay.box.y1) / 2;
              // ±2 % of the plate, on each axis
              if (Math.abs(cx - W / 2) > 0.02 * W || Math.abs(cy - H / 2) > 0.02 * H)
                off.push(`${key} "${text}": centre ${(((cx - W / 2) / W) * 100).toFixed(2)} %, ${(((cy - H / 2) / H) * 100).toFixed(2)} %`);
              // the margin kept on the left and right, and no numeral over the ruled height
              if (lay.box.x0 < marginPx - 1e-6 || lay.box.x1 > W - marginPx + 1e-6 || lay.size * face.cap > digitPx + 1e-6) over.push(`${key} "${text}"`);
              if (text.length === 5) fiveDigitMinIn = Math.min(fiveDigitMinIn, (lay.size * face.cap) / pxIn);
            }
          }
          check(`R403: every face's number is centred on the plate within ±2 % (${laid} layouts, ${PLATE_FONT_KEYS.length} faces)`, off.length === 0 && laid > 40, off.slice(0, 4).join('; '));
          check('R403.A+B: ...the numerals at most 2.25 in, with the 0.25-in margin clear on both sides', over.length === 0, over.slice(0, 6).join(', '));
          {
            const std = PLATE_FONT_METRICS.standard;
            const short = plateTextLayout(plateInkOf(std, '788'), W, H, digitPx, marginPx);
            const long = plateTextLayout(plateInkOf(std, '23511'), W, H, digitPx, marginPx);
            check(
              'R403.A: a short number is the full 2.25 in; a five-digit one is SMALLER at the same proportions (not condensed), and still at least 1.6 in in the default face',
              Math.abs(short.size * std.cap - digitPx) < 1e-6 && long.size < short.size && (long.size * std.cap) / pxIn >= 1.6,
              `${((short.size * std.cap) / pxIn).toFixed(2)} in / ${((long.size * std.cap) / pxIn).toFixed(2)} in`,
            );
          }
          check('...and no face drops a five-digit number under 1.2 in', fiveDigitMinIn >= 1.2, `${fiveDigitMinIn.toFixed(2)} in`);
          // optical centring: digits sit on their CAP BAND, the hyphen on its own ink
          {
            const std = PLATE_FONT_METRICS.standard;
            const lay = plateTextLayout(plateInkOf(std, '77'), W, H, digitPx, marginPx);
            const capTop = lay.baseline - lay.size * std.cap;
            check(
              '...digits centred on the cap band: the space above the cap height equals the space under the baseline',
              Math.abs(capTop - (H - lay.baseline)) < 1e-6,
              `${capTop.toFixed(3)} above, ${(H - lay.baseline).toFixed(3)} below`,
            );
          }
        }

        // -- (5) THE PLATE FONTS: self-hosted, subset, licensed, and the fallback ----------------
        {
          const dir = join(root, 'src', 'assets', 'plateFonts');
          const ofl = existsSync(join(dir, 'OFL.txt')) ? readFileSync(join(dir, 'OFL.txt'), 'utf8') : '';
          const bad: string[] = [];
          let bytes = 0;
          for (const key of PLATE_FONT_KEYS) {
            const file = join(dir, `${key}.woff2`);
            if (!existsSync(file)) {
              bad.push(`${key}: no file`);
              continue;
            }
            const buf = readFileSync(file);
            bytes += buf.length;
            if (buf.subarray(0, 4).toString('latin1') !== 'wOF2') bad.push(`${key}: not WOFF2`);
            // a subset to the eleven glyphs a sign prints: a whole face is 40-480 KB
            if (buf.length > 4096) bad.push(`${key}: ${buf.length} bytes`);
            if (!ofl.includes(`${key}.woff2: ${PLATE_FONTS[key].typeface}`)) bad.push(`${key}: not credited in OFL.txt`);
            if (!PLATE_FONTS[key].url.includes(`plateFonts/${key}.woff2`)) bad.push(`${key}: url ${PLATE_FONTS[key].url}`);
            for (const ch of '0123456789-') if (!PLATE_FONT_METRICS[key].glyphs[ch]) bad.push(`${key}: no '${ch}' measured`);
          }
          check(
            `plate fonts: ${PLATE_FONT_KEYS.length} subset WOFF2 files, self-hosted, credited under the SIL OFL, each measured for every glyph a sign prints (${bytes} bytes in all)`,
            bad.length === 0 && ofl.includes('SIL OPEN FONT LICENSE Version 1.1') && PLATE_FONT_KEYS.length >= 4 && PLATE_FONT_KEYS.length <= 6,
            bad.join('; '),
          );
          check(
            'plate fonts: an absent or unknown key prints in the default face (an older client, a spoofed spec)',
            plateFontOf({}).key === 'standard' && plateFontOf({ plateFont: 'comic-sans' }).key === 'standard' && plateFontOf({ plateFont: 'mono' }).key === 'mono',
          );
          check(
            "plate fonts: nothing fetches a face from a font CDN — the canvas reads the bundle's own files",
            !/fonts\.(googleapis|gstatic)\.com/.test(readFileSync(join(root, 'src', 'plateFonts.ts'), 'utf8')) && !/fonts\.(googleapis|gstatic)\.com/.test(robotsSrc),
          );
          // the table rides only in the scene chunk: the main chunk's registry must not import it
          check(
            'plate fonts: the glyph table and the layout stay out of the main chunk (`plateFonts.ts` does not import `plateLayout.ts`)',
            !/from '\.\/plateLayout'/.test(readFileSync(join(root, 'src', 'plateFonts.ts'), 'utf8')) &&
              !/plateLayout/.test(readFileSync(join(root, 'src', 'ui', 'Menu.tsx'), 'utf8')),
          );
          check(
            'plate fonts: a face is fetched by the sign that needs it (not at module load), and the sign repaints in place when it lands',
            robotsSrc.includes('void loadPlateFont(font).then((ok) => {') && robotsSrc.includes('tex.needsUpdate = true;') && !/^loadPlateFont\(/m.test(robotsSrc),
          );
        }
      }

      // ══ ITEM A -- "THE INTAKE SIDE PLATE IS MESHING WITH CHASSIS" ════════════════════════
      //
      // MEASURED, not guessed: `bbMouths` makes every mouth EXACTLY as wide as the chassis, at
      // every intake preset and every mount. So an arm mounted at `f.half - armT/2` puts its
      // outer face precisely ON the side plate's outer face -- and `armX0 = f.rail - 1.1` runs it
      // 1.1 in back inside the frame, so the two solids overlap for 1.1 in with co-planar outer
      // faces. That is the repo's own documented z-fight ("a co-planar line and surface flicker
      // per pixel per frame, which reads as a rendering fault"), at 1.1 in instead of a line.
      {
        let sites = 0;
        let flush = 0;
        for (const intake of ['sloped', 'vector', 'triangle'] as const) {
          for (const mount of ['front', 'back', 'left', 'right'] as const) {
            const base = BB_DEFAULT_SPEC as unknown as { bbMech: Record<string, unknown> };
            const spec = bbCoerceSpec({ ...BB_DEFAULT_SPEC, intake, bbMech: { ...base.bbMech, intakeMount: mount } } as never);
            for (const m of bbMouths(spec)) {
              const f = bbMouthFrame(m, spec.length / 2, spec.width / 2);
              const chassisHalf = m.edge === 'front' || m.edge === 'back' ? spec.width / 2 : spec.length / 2;
              sites++;
              if (Math.abs(f.half - chassisHalf) < 1e-9) flush++;
            }
          }
        }
        check('the mouth is exactly as wide as the chassis at EVERY preset and mount (the hazard)', sites > 0 && flush === sites, `${flush}/${sites}`);
        check(
          '...so the arm is set inboard of the frame line rather than sharing its outer face',
          robotsSrc.includes('arm.position.set(0, s * (f.half - BB_INTAKE_ARM_INSET - armT / 2), 0)') &&
            !robotsSrc.includes('arm.position.set(0, s * (f.half - armT / 2), 0)'),
        );
        // the inset has to CLEAR the plate, not merely be non-zero: flush against the plate's
        // inner face is still two coincident faces.
        check(
          '...by more than the outer plate is thick, so the two faces are genuinely apart',
          BB_INTAKE_ARM_INSET > 0.22,
          `${BB_INTAKE_ARM_INSET.toFixed(3)} in vs a 0.22-in plate`,
        );
        // ...and not so far that the arm stops reading as the mouth's own side
        check('...and by less than half an inch, so the mouth still reads its own width', BB_INTAKE_ARM_INSET < 0.5, `${BB_INTAKE_ARM_INSET}`);
      }

      // ══ ITEM B -- THE HOOD IS CARRIED, NOT FLOATING ══════════════════════════════════════
      //
      // Owner: "the hood is way too high up and it looks disconnected from the shooter."
      //
      // FIRST, IT IS NOT A PREVIEW ARTIFACT. A spec's hood is posed from a `RobotState` (`poseHood`) ONLY by
      // the match sync, so the preview's pitch node sits at its BUILD value of 0 -- which is
      // `BB_TURRET_PITCH_MIN`, i.e. the resting match pose. The preview and a resting match robot
      // are the same picture, so what the close-up found is real geometry.
      {
        check('the preview shows the RESTING match pose (its pitch node is never written)', BB_TURRET_PITCH_MIN === 0, `${BB_TURRET_PITCH_MIN}`);
        check(
          '...because only the match sync writes it',
          (robotsSrc.match(/poseHood\(pitches\[\d\], r\./g) ?? []).length === 2 && (robotsSrc.match(/poseHood\(fixedPitch, bbFixedPitch\(r\)\)/g) ?? []).length === 1 && !/rotation\.y|poseHood/.test(previewSrc),
        );

        // THE GEOMETRY, run rather than grepped. `sidePlateR` is not exported (it is an internal
        // profile), so this measures the BUILT parts.
        //
        // ⚠️ **AND WHAT REACHES THE HOOD IS THE HOOD'S OWN CHEEK, NOT THE FIXED PLATE.** Two
        // passes grew the fixed plate up to `hoodR` to close this gap, and the owner rejected both
        // ("the shooter parallel plates became ugly. remember that the arc does not need to be
        // big") — because a plate sized to the hood is sized to a part that swings away from it,
        // and at the 80° cap it is left standing as a bare fin. The cheeks are on the PITCH node,
        // so they close the gap at EVERY elevation instead of at one.
        const H = bbHead(0);
        const hoodInner = H.hoodR;
        // the plate's reach, sampled round the profile off the built turret
        const turret = buildTurret(BB_DEFAULT_SPEC, 'front', 0);
        turret.updateMatrixWorld(true);
        let plate: THREE.Mesh | null = null;
        let hood: THREE.Mesh | null = null;
        let cheek: THREE.Mesh | null = null;
        turret.traverse((o) => {
          if (!(o instanceof THREE.Mesh)) return;
          if (o.name === 'bb-turret-side-plate' && !plate) plate = o;
          if (o.name === 'bb-turret-hood' && !hood) hood = o;
          if (o.name === 'bb-turret-hood-cheek' && !cheek) cheek = o;
        });
        check('the turret builds a side plate, a hood and a cheek (else the next checks are vacuous)', plate !== null && hood !== null && cheek !== null);
        if (plate && hood && cheek) {
          const pBox = new THREE.Box3().setFromObject(plate);
          const hBox = new THREE.Box3().setFromObject(hood);
          const cBox = new THREE.Box3().setFromObject(cheek);
          check(
            'the CHEEK reaches the hood — the gap the owner saw is closed by the thing that moves',
            cBox.max.z >= hBox.max.z - 1e-3 && cBox.min.z <= BB_TURRET_AXLE_Z,
            `cheek z ${cBox.min.z.toFixed(3)}…${cBox.max.z.toFixed(3)} spans the axle ${BB_TURRET_AXLE_Z.toFixed(3)} to the hood top ${hBox.max.z.toFixed(3)}`,
          );
          check(
            '...and the FIXED plate went back to hugging the wheel rather than chasing the hood',
            Math.abs(pBox.max.z - (BB_TURRET_AXLE_Z + BB_SIDE_PLATE_TOP_Z)) < 1e-3,
            `plate top ${(pBox.max.z - BB_TURRET_AXLE_Z).toFixed(3)} above the axle — the cut, not hoodR ${hoodInner.toFixed(3)}`,
          );
          // THE EXIT IS STILL RELIEVED. The plate must not climb in FRONT of the lip, which is
          // what the flat top was for: forward of the axle it stays at the corridor cut.
          const forwardTop = Math.max(
            ...[0, 10, 20, 30, 45, 60, 80].map((deg) => {
              const th = (deg * Math.PI) / 180;
              // the profile's own forward branch, restated: min(hoodR, TOP/sin, FRONT/cos)
              let r = hoodInner;
              if (Math.sin(th) > 1e-9) r = Math.min(r, 0.96732 / Math.sin(th));
              if (Math.cos(th) > 1e-9) r = Math.min(r, 2.2 / Math.cos(th));
              return Math.sin(th) * r;
            }),
          );
          check(
            'forward of the axle the plate is still cut to the outgoing corridor',
            forwardTop < 1.0,
            `${forwardTop.toFixed(3)} in above the axle`,
          );
        }
        disposeRobotGroup(turret);

        // ⚠️ BOTH ATTEMPTS AT GROWING THE FIXED PLATE ARE GONE BY NAME, so neither can come back
        // as a "small" edit: the 22° relief ramp of the first, and the rear rake of the second.
        check('no BB_HOOD_RELIEF ramp is left to tune', !robotsSrc.includes('BB_HOOD_RELIEF'));
        check('...and no rear rake either — the fixed profile is the arc-and-box it always was', !robotsSrc.includes('rearRake'));
        check(
          'the hood hangs on SOLID cheeks, not on spokes — no radialBar left in the file',
          !robotsSrc.includes('radialBar') && robotsSrc.includes("cheek.name = 'bb-turret-hood-cheek'"),
        );
        // ⚠️ AND THE MUZZLE CONTRACT IS UNTOUCHED -- the SHOOTER block above proves the drawn lip
        // sits on `bbMuzzleLocal` at every pitch. These two say the constants it reads did not
        // move to get this picture.
        check('the release chain did not move for this (BB_LAUNCH_Z0)', BB_LAUNCH_Z0 === 10, `${BB_LAUNCH_Z0}`);
        check(
          '...and `BB_SIDE_PLATE_TOP_Z` is still the corridor cut it always was',
          Math.abs(BB_SIDE_PLATE_TOP_Z - (BB_FLYWHEEL_R - 0.3 - 0.15)) < 1e-9,
          `${BB_SIDE_PLATE_TOP_Z.toFixed(5)}`,
        );
        check('...and nothing outside this renderer reads it', !readFileSync(join(BIOBUZZ_DIR, 'robot.ts'), 'utf8').includes('BB_SIDE_PLATE_TOP_Z'));
      }

      // ══ ITEM C -- THE CHASSIS COLOUR HAS TO BE THERE FROM ABOVE ══════════════════════════
      //
      // Owner: "chassis color change is not noticeable enough. The top needs to change." The
      // cosmetic mesh was the four side plates -- VERTICAL surfaces, presenting a 0.22-in edge
      // from straight above and nothing else. The file header CLAIMED the deck carried the
      // colour; the code put the deck in the structural part and said so on the line.
      //
      // Measured on the built frame: the UPWARD-FACING area of the cosmetic mesh. That is the
      // invariant, not "the deck is in the skin now" -- a future rearrangement is free, as long
      // as a top-down camera still sees the colour.
      {
        const upArea = (spec: RobotSpec, cosmetic: boolean): number => {
          const parts = buildFrame(spec);
          const mesh = parts.find((p) => p.name === (cosmetic ? 'robot:frame:skin' : 'robot:frame:rails')) as THREE.Mesh | undefined;
          if (!mesh) return 0;
          const pos = mesh.geometry.getAttribute('position');
          const idx = mesh.geometry.getIndex();
          const n = idx ? idx.count : pos.count;
          const a = new THREE.Vector3();
          const b = new THREE.Vector3();
          const c = new THREE.Vector3();
          const e1 = new THREE.Vector3();
          const e2 = new THREE.Vector3();
          const nn = new THREE.Vector3();
          let area = 0;
          for (let t = 0; t < n; t += 3) {
            const ia = idx ? idx.getX(t) : t;
            const ib = idx ? idx.getX(t + 1) : t + 1;
            const ic = idx ? idx.getX(t + 2) : t + 2;
            a.fromBufferAttribute(pos, ia);
            b.fromBufferAttribute(pos, ib);
            c.fromBufferAttribute(pos, ic);
            e1.subVectors(c, b);
            e2.subVectors(a, b);
            nn.crossVectors(e1, e2);
            const len = nn.length();
            if (len <= 0) continue;
            if (nn.z / len > 0.9) area += len / 2; // faces up
          }
          return area;
        };
        for (const dt of ['mecanum', 'swerve'] as const) {
          const spec = bbCoerceSpec({ ...BB_DEFAULT_SPEC, drivetrain: dt } as never);
          const up = upArea(spec, true);
          const foot = spec.length * spec.width;
          check(
            `${dt}: the chassis colour presents real upward-facing area (it was ~0)`,
            up > 60,
            `${up.toFixed(1)} sq in of ${foot.toFixed(0)} footprint`,
          );
          check(`${dt}: ...at least a quarter of the footprint`, up / foot > 0.25, `${((up / foot) * 100).toFixed(0)} %`);
          // THE TOP PLATE COVERS THE WHOLE CHASSIS, WHEELS INCLUDED (owner, 2026-09-21). This used
          // to assert the opposite — an inset deck, under 75 % of the footprint, "not a slab" — and
          // that ruling is reversed: from above, no wheel pocket may be open.
          check(`${dt}: the top plate covers the whole chassis, wheels included`, up / foot >= 0.99, `${((up / foot) * 100).toFixed(0)} %`);
        }
        check('the deck is cosmetic now, and the header says why', robotsSrc.includes('WHAT CARRIES THE COSMETIC COLOUR, AND WHY IT CHANGED'));
        check('there is a cosmetic top cap on each side plate', /const BB_TOP_CAP_W = /.test(robotsSrc) && robotsSrc.includes('sy * (hw - BB_TOP_CAP_W / 2), BB_PLATE_H + BB_TOP_CAP_T / 2'));
        // and the ALLIANCE must not have moved into the cosmetic path -- G414 is a rules matter
        check(
          'the ALLIANCE is still the outline and the signs, never the fill',
          !/lineMat\(chassisFill/.test(robotsSrc) && !/getSignTexture\([^)]*chassisColor/.test(robotsSrc),
        );
      }

      // ── THE IMPORT BOUNDARY, FOR THE ONE COMPONENT THAT REACHES A LAZY CHUNK ─────────────
      // `Preview3D.tsx` is in the MAIN chunk (the builder is a menu screen). A static import of
      // the scene, or of `three`, would put Three.js in a DECODE player's bundle.
      check(
        'Preview3D.tsx imports no three, and no scene/ module',
        !/from\s+['\"]three['\"]/.test(slotSrc) && !/from\s+['\"]\.\/scene/.test(slotSrc),
      );
      check(
        '...and reaches the renderer ONLY through the module slot',
        slotCode.includes("moduleFor('biobuzz').previewScene") && !/\bimport\(/.test(slotCode),
      );
      // the thumbnails are DERIVED data and are never written to storage: they would be the
      // biggest thing in localStorage and would go stale, plausibly, the day the generator changed
      check('thumbnails are cached in memory only, never persisted', !slotCode.includes('localStorage'));
      // and the preview must not rewrite the app's view preference the way the MATCH scene does —
      // a menu card quietly changing what the next match renders with would be a surprise
      check('the preview scene does not touch the view preference', !previewSrc.includes('setViewPref'));

      // ── THE SLOTS, AND THE HOSTS THAT FILL THEM ──────────────────────────────────────────
      check('biobuzz fills previewScene, and it is a function', typeof bbMod.previewScene === 'function');
      check(
        'decode and chain do NOT (no 3D generator for either)',
        moduleFor('decode').previewScene === undefined && moduleFor('chain').previewScene === undefined,
      );
      check('biobuzz fills the savedThumb slot', typeof bbMod.savedThumb === 'function');
      check(
        'the builder hero opts INTO a live scene; the strategy cards do not',
        menuSrc.includes('allow3d') &&
          !readFileSync(join(root, 'src', 'ui', 'MatchStrategy.tsx'), 'utf8').includes('allow3d'),
      );
      check('Menu hands the savedThumb slot to the saved-robot card', menuSrc.includes('<SavedThumb spec={r}'));
      // A PICTURE ON EVERY SAVED ROBOT, in every game (owner, 2026-09-23): a game with no
      // savedThumb gets the hero's 2D schematic, and BIOBUZZ's slot draws its own schematic
      // whenever it has no 3D render (2D view, still rendering, or a machine that cannot)
      check(
        '...and a game with no savedThumb still gets a 2D picture on the card',
        menuSrc.includes('<span className="ds-robot-card-thumb">{preview2d(r,'),
      );
      check(
        'the BIOBUZZ thumbnail falls back to the 2D schematic, never to nothing',
        slotCode.includes("pref === '3d' && url ? <img") && slotCode.includes('<BiobuzzRobotPreview spec={spec} size={88}'),
      );
      // ENTERING THE PAGE: the thumbnail batch must not stack a second WebGL setup on the live
      // turntable's (measured ~130 of ~210 ms of long tasks), and the first build's shaders
      // compile off the main thread (`compileAsync`) before anything captures or draws
      check(
        'the thumbnail batch starts on idle and captures one per idle slice, after `ready()`',
        slotCode.includes('void idle().then(drain)') &&
          !slotCode.includes('Promise.resolve().then(drain)') &&
          slotCode.includes('await scene.ready()') &&
          slotCode.includes('await idle()'),
      );
      // and it opens no second WebGL context when the hero's turntable is up (2026-09-26): the
      // cards shoot through it, one task per card, with the hero's build put back in that task
      check(
        'the thumbnail batch draws through the live turntable when one is mounted',
        slotCode.includes('liveTurntable = sc;') &&
          slotCode.includes('const scene = shared ?? own;') &&
          slotCode.includes('scene.capture(THUMB_CAPTURE_PX, req.spec, req.alliance)') &&
          slotCode.includes('own?.dispose()'),
      );
      check(
        '...and capture(size, spec) puts the build on show back and redraws a live turntable',
        /if \(spec && shown\) api\.setSpec\(shown, shownAlliance\);\s*(\/\/.*\s*)*if \(opts\.animate !== false\) draw\(0\);/.test(previewSrc),
      );
      // and the chunk itself is fetched on idle from whatever screen comes first, not when the
      // turntable mounts — gated by preloadRoomView on a scene-bearing game and the 3D view
      {
        const app = readFileSync(join(root, 'src', 'ui', 'App.tsx'), 'utf8');
        const rv = readFileSync(join(root, 'src', 'net', 'roomView.ts'), 'utf8');
        check(
          'App warms the 3D scene chunk on idle through preloadRoomView, keyed on the game',
          /requestIdleCallback\(warm[\s\S]{0,400}\}, \[settings\.game, warmAll\]\);/.test(app) &&
            app.includes('const warm = (): void => preloadRoomView(settings.game, warmAll);'),
        );
        // ...and the FULL warm (the 3D solve, the venue's ~1–2 MB) only where a match is a click
        // away: Play and its popups. Home asks for the chunk alone, which its stage draws from anyway.
        check(
          '...the full warm (3D solve, venue files) only on Play and its popups; elsewhere, Home included, the chunk alone',
          app.includes("const warmAll = screen === 'modes' || !!POPUPS[screen];") &&
            /export function preloadRoomView\(game: GameId, assets = true\): void \{[\s\S]{0,200}if \(!assets\) \{\s*void m\.scene\(\)\.catch\(\(\) => \{\}\);\s*return;\s*\}/.test(rv),
        );
      }
      check(
        'the preview scene warms its shaders with compileAsync and draws nothing until then',
        previewSrc.includes('.compileAsync(scene, camera)') && previewSrc.includes('if (!warm ||'),
      );
      // DECODE's sprite preview builds its template world ONCE: `createWorld` runs the G304 start
      // search (~30 ms a call), and a hero plus three saved cards made it a 276 ms long task
      check(
        'the DECODE robot preview builds one template world per document, not one per picture',
        readFileSync(join(root, 'src', 'ui', 'RobotPreview.tsx'), 'utf8').includes('template ??= createWorld('),
      );
      // the name and the team are one line each and scroll rather than wrap, on the card and in
      // the pinned hero — the results roster's own marquee, not a second one
      check(
        'robot cards and the hero put the name and team through the shared Marquee',
        readFileSync(join(root, 'src', 'ui', 'RobotCard.tsx'), 'utf8').includes('<Marquee text={spec.name') &&
          menuSrc.includes('<Marquee text={spec.name') &&
          readFileSync(join(root, 'src', 'ui', 'Results.tsx'), 'utf8').includes('<Marquee text={p.name}'),
      );
      // the picture sits BESIDE the name and never replaces the build line: a thumbnail that did
      // not render used to leave a tall card with nothing on it but a name (owner, 2026-09-22)
      check(
        '...and the thumbnail is the card’s picture, not its body',
        readFileSync(join(root, 'src', 'ui', 'RobotCard.tsx'), 'utf8').includes('{thumb}') &&
          !slotCode.includes('bbSpecSheet'),
      );
      // THE HERO'S 3D FAILURE is a segment state, not a sentence in the 96px preview column —
      // the sentence widened the column until the robot's name was cut to "My Ro…"
      check(
        'a preview that cannot start marks the 3D segment (.off + title), with no visible sentence',
        slotCode.includes("failed ? ' off' : ''") && !slotCode.includes('<p className="ds-hint">'),
      );

      // ── THE HEIGHT PAIR (R102 / R105.A) ──────────────────────────────────────────────────
      check(
        'the builder has a heightIn dial over BB3_HEIGHT_MIN..MAX (the coercer\u2019s own range)',
        builderSrc.includes('heightIn: Number(e.target.value)') &&
          builderSrc.includes('min={BB3_HEIGHT_MIN}') &&
          builderSrc.includes('max={BB3_HEIGHT_MAX}'),
      );
      check(
        '...and no stow declaration: the dial stops at the 18-in cube, so nothing has to fold',
        BB3_HEIGHT_MAX <= BB3_STOW_MAX && !builderSrc.includes('stowHeightIn'),
        `BB3_HEIGHT_MAX ${BB3_HEIGHT_MAX}, BB3_STOW_MAX ${BB3_STOW_MAX}`,
      );
      // the preview's stow toggle is the SAME resolver the rule reads, expressed as a spec whose
      // height IS the stow height — which is what makes the group rebuild for free
      check(
        'the preview\u2019s stow toggle shows bbStowHeightIn, and only for a folding build',
        slotSrc.includes('bbStowHeightIn(spec)') &&
          slotSrc.includes('{ ...spec, heightIn: stowHeight }') &&
          slotSrc.includes('deployed > BB3_STOW_MAX'),
      );
    }

    // ══ LANE B — THE ROBOT MODEL (owner playtest 2026-09-18: #9 too tall, #16 the drivetrain,
    // #10 the launcher, #14 the intake reach) ═════════════════════════════════════════════════
    //
    // All four complaints were the same mistake: the COLLIDER was being drawn instead of the
    // robot. The checks below pin the four statements that stop it coming back. Three are source
    // greps (this lane has no DOM and may not import `three`); the fourth is real arithmetic over
    // the sim's own geometry, which is where the intake reach actually lives.
    {
      const robotsSrc = readFileSync(join(SCENE_DIR, 'renderRobots.ts'), 'utf8');
      const robotsCode = codeLines(join(SCENE_DIR, 'renderRobots.ts')).join('\n');

      // ── #9 / #16: A LOW DRIVETRAIN, NOT A FULL-HEIGHT SLAB ───────────────────────────────
      // ⚠️ `BB_DECK_Z`, NOT A LITERAL SCRAPED OUT OF THE RENDERER. The deck moved into
      // `config.ts` with the rest of the turret's stack (2026-09-19), and `BB_PLATE_H` is now an
      // alias for it — a regex for `= 4.6;` reads NaN and every number below it comes out NaN,
      // which is how a check quietly stops checking.
      const plateH = BB_DECK_Z;
      check(
        'the drivetrain has its own height, and it is a drivetrain height',
        plateH > 3 && plateH < 6 && plateH < BB3_HEIGHT_MIN / 2,
        String(plateH),
      );
      // the slab is gone: nothing extrudes or boxes a solid of `height` any more, and the wheels
      // no longer scale with it (they used to be `min(2.5, height * 0.25)`)
      check(
        '...and nothing builds a solid the height of the robot',
        !/chassisGeometry\(/.test(robotsCode) && !/height \* 0\.25/.test(robotsCode),
      );
      check(
        'buildWheels reads the SPEC only — a taller robot does not get bigger wheels',
        // `accent` (the cosmetic tint, `docs/cosmetics-plan.md` §3.4) is not a size term, so the
        // regex allows it without weakening what this pins.
        /function buildWheels\(spec: RobotSpec, accent: string[^)]*\): BbWheels/.test(robotsSrc),
      );
      // ⚠️ A ROBOT'S VISUAL HEIGHT IS WHATEVER ITS MECHANISMS REACH (owner, 2026-09-18). The first
      // answer to #9 carried `heightIn` as an open two-post mast, which is the same complaint in a
      // thinner shape — a goalpost standing on the deck for no apparent reason. The generator now
      // reads no height at all, and the ONE place the declared height is shown is the builder
      // turntable, as a dashed envelope that is visibly a measurement rather than a part.
      check(
        'the generator reads no height at all — it cannot draw one',
        !/heightIn/.test(robotsCode) && !/BB3_HEIGHT_DEFAULT/.test(robotsCode),
      );
      // ...AND THE VISUAL STILL FITS INSIDE THE COLLIDER. The tallest thing the generator builds
      // is the shooter's side plate, whose top is fixed by the muzzle height and the hood chain —
      // it does not vary with the chassis — so one sum covers every build, and it is checked
      // against the SHORTEST legal robot rather than against the default. (The built group is at
      // rest pitch, which is what this measures; a hood ELEVATED past level legitimately swings
      // above the frame, the same way real hardware does inside R105's expanded volume.)
      {
        // ⚠️ MEASURED OFF THE BUILT GROUP, NOT RE-DERIVED FROM SCRAPED LITERALS. The version this
        // replaces reconstructed the chain (`BB_FLYWHEEL_R` + `BB_HOOD_COMPRESSION` +
        // `BB_PLATE_R_OUT`) out of the renderer's source with three regexes, and when that chain
        // moved into `config.ts` every one of them read NaN — a check that stops checking without
        // ever going red. It also named the wrong part: the tallest thing at rest is the HOOD now,
        // not the side plate, because the plate deliberately stops below it (owner item b).
        const probe = buildTurret({ ...BB_DEFAULT_SPEC }, 'center');
        probe.updateMatrixWorld(true);
        const shooterTop = new THREE.Box3().setFromObject(probe).max.z;
        disposeRobotGroup(probe);
        check(
          'the tallest drawn part still fits inside the SHORTEST legal collider',
          Number.isFinite(shooterTop) && shooterTop <= BB3_HEIGHT_MIN,
          `${shooterTop.toFixed(2)} in vs ${BB3_HEIGHT_MIN}`,
        );
        check(
          '...and the default height leaves air above it rather than being the reason for it',
          shooterTop < BB3_HEIGHT_DEFAULT,
          `${shooterTop.toFixed(2)} in vs ${BB3_HEIGHT_DEFAULT}`,
        );
      }
      {
        const previewCode = codeLines(join(SCENE_DIR, 'renderPreview.ts')).join('\n');
        check(
          'the BUILDER shows it instead, as a dashed envelope off the same resolver the rule reads',
          previewCode.includes('bbDeployedHeightIn(spec)') &&
            previewCode.includes('LineDashedMaterial') &&
            previewCode.includes("line.name = 'bb-height-envelope'"),
        );
        check(
          '...and it is framed, removed and freed with the group rather than by a second path',
          previewCode.includes('group.add(buildHeightEnvelope(spec));'),
        );
      }

      // ── #16: TWO PARALLEL PLATES A SIDE, WHEELS BETWEEN THEM, FOOTPRINT UNCHANGED ────────
      check(
        'the OUTER plate face is the frame line, so the footprint is still length x width',
        robotsCode.includes('const outerY = hw - BB_PLATE_T / 2;') &&
          robotsCode.includes('const innerY = hw - BB_PLATE_T * 1.5 - BB_PLATE_GAP;'),
      );
      check(
        'the wheels sit in the channel BETWEEN the two plates',
        robotsCode.includes('const wheelY = spec.width / 2 - BB_PLATE_T - BB_PLATE_GAP / 2;') &&
          /const BB_PLATE_GAP = BB_WHEEL_W \+ /.test(robotsCode),
      );
      check('cross members, a belly pan and a deck — a frame, not a box', /CROSS MEMBERS/.test(robotsSrc) && /BELLY PAN/.test(robotsSrc));

      // ── THE SHOOTER: BUILT, POSED AND MEASURED — NOT GREPPED ────────────────────────────
      //
      // ⚠️ **EVERYTHING BELOW USED TO BE A STRING CHECK OVER `renderRobots.ts`, AND IT PASSED
      // FIVE TIMES ON GEOMETRY THE OWNER REJECTED.** It asserted three literals that were all
      // present, all consistent with each other, and all describing a machine with the flywheel
      // hung three inches in the air, side plates reaching over the hood, and a flap on the back.
      // A lane that greps cannot see a shape. This one BUILDS the real `buildTurret` group, poses
      // `bb-turret-pitch` through the whole elevation envelope, and measures VERTICES.
      //
      // ⚠️ AND IT MEASURES **BOTH HEADS**. Owner item (d) of 2026-09-19 is that a NECTAR shooter
      // is a different size from a POLLEN one, so every measurement here runs twice against the
      // head's own `bbHead(which)` rather than once against a single set of constants. A check
      // that only ever sees turret 0 cannot see a NECTAR head at all.
      //
      // That is why this file imports `three` — the only script in the lane that does. The
      // chunk-boundary rules at the top of this function are about `src/`; a Node smoke script is
      // not bundled, and `buildTurret` touches no DOM (the sign texture, which does, is in
      // `buildRobotGroup` and is not on this path).
      for (const which of [0, 1] as const) {
        const H = bbHead(which);
        const tag = which === 1 ? 'nectar' : 'pollen';
        const turret = buildTurret({ ...BB_DEFAULT_SPEC }, 'center', which);
        const root = new THREE.Group();
        root.add(turret);
        const axleNode = turret.userData.axle as THREE.Group;
        const pitchNode = turret.userData.pitch as THREE.Group;
        const exitNode = pitchNode.getObjectByName('bb-turret-exit');
        const axleInv = new THREE.Matrix4();
        /** put the turret at elevation `p` and refresh both frames we measure in. */
        const pose = (p: number): void => {
          pitchNode.rotation.y = -p;
          root.updateMatrixWorld(true);
          axleInv.copy(axleNode.matrixWorld).invert();
        };
        const meshes: THREE.Mesh[] = [];
        turret.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
        });
        const named = (n: string): THREE.Mesh[] => meshes.filter((m) => m.name === n);
        const scratch = new THREE.Vector3();
        /** every vertex of `m`, in the ROBOT frame — z is height off the tiles, x is measured from
         *  the turret's own ROTATION AXIS (the group is built at `turretLocal('center')`). */
        const robotVerts = (m: THREE.Mesh): THREE.Vector3[] => {
          const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute;
          const out: THREE.Vector3[] = [];
          for (let i = 0; i < pos.count; i++) out.push(scratch.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).clone());
          return out;
        };
        /** …and in the AXLE frame, which is the fixed node's own frame and the one every θ in
         *  `config.ts` is measured in. It is NOT the yaw node's any more — the axle sits `axleX`
         *  forward of the rotation axis, which is the whole of owner item (b). */
        const axleVerts = (m: THREE.Mesh): THREE.Vector3[] =>
          robotVerts(m).map((v) => v.clone().applyMatrix4(axleInv));
        /**
         * ⚠️ THE TOLERANCE EVERY MEASUREMENT BELOW IS PAID AT, AND WHY IT IS NOT 1e-9. A
         * `BufferAttribute`'s positions are FLOAT32 — that is what goes to the GPU, so it is what
         * the picture actually is — and at these radii that is ~5e-7 of absolute error. Anything
         * tighter would be a check on double arithmetic the renderer never performs. The node
         * POSITIONS (the muzzle) are doubles and are held to 1e-9; only vertex readings pay this.
         */
        const F32 = 1e-4;
        /** the elevations every sweep below samples: the whole envelope, ends included. */
        const PITCHES = 41;
        const pitchAt = (i: number): number =>
          BB_TURRET_PITCH_MIN + ((BB_TURRET_PITCH_MAX - BB_TURRET_PITCH_MIN) * i) / (PITCHES - 1);

        pose(BB_TURRET_PITCH_MIN);
        /**
         * ⚠️ **AN EXACT LIST, NOT A SUBSET.** Owner item (c) of 2026-09-19 was "there is still a
         * weird flap in the back of the shooter that does nothing" — reported for the SECOND time,
         * against a part (the feed shoe) a previous pass had added on purpose. A check that only
         * asks "is every part I expect present" cannot see a part nobody can explain, so this one
         * also asks the other way round: every mesh on the shooter is on this list, and each name
         * says what the thing is for.
         */
        const PARTS = [
          'bb-turret-ring',
          'bb-turret-plate',
          'bb-turret-side-plate',
          'bb-turret-flywheel',
          'bb-turret-flywheel-hub',
          'bb-turret-shaft',
          'bb-turret-brace',
          'bb-turret-throat',
          'bb-turret-motor',
          'bb-turret-belt',
          'bb-turret-hood',
          'bb-turret-hood-cheek',
        ] as const;
        check(
          `${tag}: the shooter is an ASSEMBLY of named parts, and every one of them was built`,
          PARTS.every((n) => named(n).length > 0) && named('bb-turret-side-plate').length === 2 && named('bb-turret-hood-cheek').length === 2,
          PARTS.map((n) => `${n}×${named(n).length}`).join(' '),
        );
        check(
          `${tag}: ...and NOTHING ELSE is on it — no part without a job (the "weird flap", twice reported)`,
          meshes.every((m) => (PARTS as readonly string[]).includes(m.name)),
          [...new Set(meshes.map((m) => m.name).filter((n) => !(PARTS as readonly string[]).includes(n)))].join(', ') || 'clean',
        );

        // ══ ONLY THE HOOD AND ITS ARMS MOVE WITH PITCH ══════════════════════════════════════
        //
        // ⚠️ **THIS IS THE OWNER RULING THE LANE NEVER HAD.** "When the hood is changing angle,
        // the flywheel should be fixed and the parallel plates should be fixed. Only the hood, a
        // central arc in the back, should be moving up and down." Before the restructure
        // `bb-turret-pitch` carried the WHOLE shooter, and nothing said otherwise because the only
        // thing ever checked was where the pivot was written down.
        //
        // A part's fingerprint is its vertex extent in the ROBOT frame. Sampled over 41 pitches:
        // everything but the hood must not move by so much as a float, and the hood must.
        {
          const MOVES = ['bb-turret-hood', 'bb-turret-hood-cheek'];
          const print = (m: THREE.Mesh): THREE.Box3 => new THREE.Box3().setFromPoints(robotVerts(m));
          pose(BB_TURRET_PITCH_MIN);
          const base = new Map<THREE.Mesh, THREE.Box3>(meshes.map((m) => [m, print(m)]));
          const drift = new Map<THREE.Mesh, number>(meshes.map((m) => [m, 0]));
          for (let i = 1; i < PITCHES; i++) {
            pose(pitchAt(i));
            for (const m of meshes) {
              const b = print(m);
              const b0 = base.get(m) as THREE.Box3;
              drift.set(m, Math.max(drift.get(m) ?? 0, b.min.distanceTo(b0.min) + b.max.distanceTo(b0.max)));
            }
          }
          const worstFixed = Math.max(...meshes.filter((m) => !MOVES.includes(m.name)).map((m) => drift.get(m) ?? 0));
          const leastMoved = Math.min(...meshes.filter((m) => MOVES.includes(m.name)).map((m) => drift.get(m) ?? 0));
          check(
            `${tag}: ONLY the hood moves with elevation — wheel, plates, braces, motor, belt and throat do not`,
            worstFixed === 0,
            `worst drift ${worstFixed.toFixed(6)} in over ${PITCHES} pitches`,
          );
          check(
            `${tag}: ...and the hood and its two cheeks DO — they are on the pitch node, so this is not vacuous`,
            leastMoved > 1,
            `least-moved hood part travels ${leastMoved.toFixed(3)} in`,
          );
          check(
            `${tag}: ...and the pitch node carries NOTHING ELSE (three meshes: the arc and its two cheeks)`,
            pitchNode.children.filter((c) => (c as THREE.Mesh).isMesh).length === 3,
            pitchNode.children.map((c) => c.name || c.type).join(', '),
          );
        }

        // ══ THE CONTRACT: THE DRAWN LIP IS THE SIM'S MUZZLE, AT EVERY ELEVATION ═════════════
        //
        // ⚠️ THE WHOLE POINT OF THE DIMENSION CHAIN LIVING IN `config.ts`. `bbMuzzleLocal` is the
        // ONE function; the sim releases from it and this node is placed by it, so the picture and
        // the physics agree by construction rather than by two people keeping two numbers in step.
        // The old arrangement agreed at ONE pitch — which is exactly what the check it replaces
        // asserted, and why five rounds of disagreement got through.
        {
          let worst = 0;
          let where = '';
          for (let i = 0; i < PITCHES; i++) {
            const p = pitchAt(i);
            pose(p);
            const w = new THREE.Vector3();
            (exitNode as THREE.Object3D).getWorldPosition(w);
            const m = bbMuzzleLocal(p, which);
            // `back` is measured along the turret's heading from the ROTATION AXIS, which at zero
            // yaw is +x, so the drawn lip's x must be exactly `−back`
            const err = Math.hypot(w.x - -m.back, w.y, w.z - m.z);
            if (err > worst) {
              worst = err;
              where = `${((p * 180) / Math.PI).toFixed(1)}° drawn (${w.x.toFixed(4)}, ${w.z.toFixed(4)}) vs sim (${(-m.back).toFixed(4)}, ${m.z.toFixed(4)})`;
            }
          }
          check(`${tag}: the DRAWN hood lip is at bbMuzzleLocal(pitch) at EVERY elevation, not just at rest`, worst < 1e-9, `worst ${worst.toExponential(2)} in — ${where}`);
          pose(BB_TURRET_PITCH_MIN);
          const rest = new THREE.Vector3();
          (exitNode as THREE.Object3D).getWorldPosition(rest);
          pose(BB_TURRET_PITCH_MAX);
          const top = new THREE.Vector3();
          (exitNode as THREE.Object3D).getWorldPosition(top);
          check(
            `${tag}: ...and it is not a constant — the lip DROPS and comes BACK toward the axis as the hood elevates`,
            rest.z - top.z > 2 && rest.x > 2 && top.x < rest.x && top.x > -F32,
            `(${rest.x.toFixed(3)}, ${rest.z.toFixed(3)}) → (${top.x.toFixed(3)}, ${top.z.toFixed(3)}) — it was a flat ${BB_LAUNCH_Z0} over the mount at every pitch, which is what a DUMPER still has`,
          );
        }

        // ══ (b) THE ELEMENT COMES UP THE ROTATION AXIS AND MEETS THE WHEEL THERE ════════════
        //
        // ⚠️ **OWNER ITEM (b), 2026-09-19: "the flywheel should come forward more so that the
        // location where the balls contact the flywheel initially as it comes up is roughly in the
        // center of the turret".** Measured off the DRAWN wheel, not off the constant: the axle's
        // own x in the robot frame, and the pinch it puts on the axis.
        {
          pose(BB_TURRET_PITCH_MIN);
          const wheelVs = named('bb-turret-flywheel').flatMap((m) => robotVerts(m));
          const axleX = (Math.min(...wheelVs.map((v) => v.x)) + Math.max(...wheelVs.map((v) => v.x))) / 2;
          check(
            `${tag}: the DRAWN flywheel's axle is pathR FORWARD of the rotation axis`,
            Math.abs(axleX - H.axleX) < F32 && Math.abs(H.axleX - H.pathR) < 1e-12 && H.axleX > 2,
            `drawn axle x ${axleX.toFixed(4)} vs pathR ${H.pathR.toFixed(4)}`,
          );
          check(
            `${tag}: ...so the element, rising on x = 0, pinches on the axis and first touches the rim below it`,
            Math.abs(H.axleX - H.pathR) < 1e-12 && (BB_FLYWHEEL_R + H.elemR) ** 2 > H.axleX ** 2,
            `first contact ${(BB_TURRET_AXLE_Z - Math.sqrt((BB_FLYWHEEL_R + H.elemR) ** 2 - H.axleX ** 2)).toFixed(3)} in off the tiles, pinch at ${BB_TURRET_AXLE_Z.toFixed(3)}`,
          );
          // ...and the plate under it is CUT THROUGH, or the feed path is a claim and not a shape
          const plateVs = robotVerts(named('bb-turret-plate')[0]);
          const holeMin = Math.min(...plateVs.filter((v) => Math.abs(v.y) < H.slotHalfW - 0.3).map((v) => Math.hypot(v.x, v.y)));
          check(
            `${tag}: the turret plate is CUT THROUGH on the axis — the feed is a hole, not a claim`,
            holeMin > 0.5 && plateVs.some((v) => Math.abs(v.x - H.slotBackX) < F32) && plateVs.some((v) => Math.abs(v.x - H.slotFrontX) < F32),
            `nearest plate material to the axis ${holeMin.toFixed(3)}, slot x [${H.slotBackX.toFixed(2)}, ${H.slotFrontX.toFixed(2)}] ±${H.slotHalfW.toFixed(2)}`,
          );
        }

        // ══ THE HOOD IS PROUD OF THE SIDE PLATES, BY CONSTRUCTION ══════════════════════════
        //
        // "The arc in the parallel plates of the shooter reaches too high. The hood extends above
        // the supporting parallel plates." The plate's outer boundary is `config.ts`'s profile —
        // FIVE FLATS: the top at the corridor cut, the front past the standoffs, the bottom on the
        // turret plate, the rear at the motor's mount station, and the undercut between the last
        // two — and the hood occupies `hoodR … +BB_HOOD_T`.
        //
        // ⚠️ AND THE FIXED PLATE IS ONE PIECE, MOTOR MOUNT TO MUZZLE (owner, 2026-09-21: "the plate
        // in the back that mounts the motor and the plate that retains the flywheel should be the
        // same plate"). The ARC at `hoodR` that used to close the rear is gone with the split it
        // caused; the plate's TOP has not moved and neither has the ratchet below it, because
        // reaching BACKWARD to the motor is a different axis from the two passes that grew this
        // plate UP to chase the hood ("the shooter parallel plates became ugly. remember that the
        // arc does not need to be big"). What reaches the hood is still the hood's own CHEEK.
        // Restated here rather than imported, the way this lane always restates the profile, so
        // the two copies have to agree.
        const TH_EXIT = Math.PI / 2;
        const UNDER = ((): { nx: number; nz: number; c: number } => {
          const px = -(H.wallR + BB_FEED_WALL_T); // the feed wall's back face, on the bottom flat
          const pz = BB_SIDE_PLATE_BOTTOM_Z;
          const dx = -H.motorR - px;
          const dz = -pz;
          const d = Math.hypot(dx, dz);
          const ca = (BB_TURRET_MOTOR_R + BB_MOTOR_MOUNT_RIM) / d;
          const sa = Math.sqrt(1 - ca * ca);
          const nx = (dx * ca + dz * sa) / d;
          const nz = (-dx * sa + dz * ca) / d;
          return { nx, nz, c: nx * px + nz * pz };
        })();
        const plateR = (th: number): number => {
          const st = Math.sin(th);
          const ct = Math.cos(th);
          let r = Infinity;
          if (st > 1e-9) r = Math.min(r, BB_SIDE_PLATE_TOP_Z / st);
          if (st < -1e-9) r = Math.min(r, BB_SIDE_PLATE_BOTTOM_Z / st);
          if (ct > 1e-9) r = Math.min(r, BB_SIDE_PLATE_FRONT_X / ct);
          if (ct < -1e-9) r = Math.min(r, H.sideRearX / ct);
          const nu = UNDER.nx * ct + UNDER.nz * st;
          if (nu < -1e-9) r = Math.min(r, UNDER.c / nu);
          return r;
        };
        {
          // ⚠️ **THE STATEMENT IS A PARTITION NOW, AND THAT IS WHAT THE LONGER PLATE MADE IT.**
          // It used to be one clause — the hood is proud of the plate at every angle in the wrap,
          // at every elevation — which a plate ending at `hoodR` satisfied everywhere. A plate
          // that reaches the motor cannot: at θ = 180° it runs out to `sideRearX`, 2.0 in past the
          // hood's own swept disc, so at high elevation the hood's tail is radially INSIDE it.
          // That is not the bug the old clause was written for; it is what a hood between two
          // plates does. So the rule is the partition the geometry actually makes, and the two
          // branches MEET EXACTLY at sin θ = BB_SIDE_PLATE_TOP_Z / hoodR (165.7° on a POLLEN
          // head): either the hood stands BB_HOOD_T proud of the plate along that ray, or its arc
          // has dropped to or below the plate's flat top, where it is carried between the plates
          // and `BB_HOOD_SIDE_CLEAR` plus the 41-elevation interpenetration sweep are what hold it
          // off. Both branches must be NON-EMPTY, or a plate swallowing the hood would pass by
          // having no angle in the first branch at all.
          let worst = Infinity;
          let worstAt = '';
          let rest = Infinity;
          let proudN = 0;
          let underN = 0;
          let neither = '';
          const NA = 24;
          for (let i = 0; i < PITCHES; i++) {
            const p = pitchAt(i);
            for (let j = 0; j <= NA; j++) {
              const th = Math.PI / 2 + p + (BB_HOOD_WRAP * j) / NA;
              const proud = H.hoodR + BB_HOOD_T - plateR(th);
              if (proud >= BB_HOOD_T - 1e-9) {
                proudN++;
                if (proud < worst) {
                  worst = proud;
                  worstAt = `p=${((p * 180) / Math.PI).toFixed(1)}° θ=${((th * 180) / Math.PI).toFixed(1)}°`;
                }
              } else if (H.hoodR * Math.sin(th) <= BB_SIDE_PLATE_TOP_Z + 1e-9) underN++;
              else if (!neither) {
                neither = `p=${((p * 180) / Math.PI).toFixed(1)}° θ=${((th * 180) / Math.PI).toFixed(1)}°: proud ${proud.toFixed(4)}, hood arc at z ${(H.hoodR * Math.sin(th)).toFixed(4)} over the cut ${BB_SIDE_PLATE_TOP_Z.toFixed(4)}`;
              }
              if (i === 0) rest = Math.min(rest, proud);
            }
          }
          check(
            `${tag}: at every elevation the hood is either PROUD of the plate or below its flat top — never covered by it`,
            neither === '' && proudN > 0 && underN > 0,
            neither || `${proudN} angles proud (worst +${worst.toFixed(4)}, ${worstAt}), ${underN} below the cut`,
          );
          // …and the two ENDS of the envelope are each entirely in one branch, which is the shape
          // of the mechanism rather than an average over it.
          let restWorst = Infinity;
          let capHighest = -Infinity;
          for (let j = 0; j <= NA; j++) {
            const off = (BB_HOOD_WRAP * j) / NA;
            restWorst = Math.min(restWorst, H.hoodR + BB_HOOD_T - plateR(Math.PI / 2 + off));
            capHighest = Math.max(capHighest, H.hoodR * Math.sin(Math.PI / 2 + BB_TURRET_PITCH_MAX + off));
          }
          check(
            `${tag}: ...AT REST the whole wrap is proud of it, and AT THE 80° CAP the whole wrap has dropped under the cut`,
            restWorst >= BB_HOOD_T - 1e-9 && capHighest <= BB_SIDE_PLATE_TOP_Z + 1e-9,
            `rest worst +${restWorst.toFixed(3)}; at the cap the hood's arc tops out at ${capHighest.toFixed(3)} against the cut ${BB_SIDE_PLATE_TOP_Z.toFixed(3)}`,
          );
          // ⚠️ AND THE FIXED PLATE IS *NOT* WHAT CLOSES THE GAP. The clause that sat here for one
          // pass was `rest <= BB_HOOD_T`, i.e. "somewhere in the wrap the fixed plate comes right
          // up under the hood" — which is what grew the plate into a fin. The hood is carried by
          // its CHEEKS (measured below, at every elevation rather than at rest); the fixed plate
          // is free to stay compact, and this says it does.
          check(
            `${tag}: ...and the fixed plate does NOT chase it — at rest it stays below the corridor cut`,
            rest > 2.5,
            `the plate is +${rest.toFixed(3)} clear of the hood through the whole wrap; a plate grown to meet it reads +${BB_HOOD_T}`,
          );
          pose(BB_TURRET_PITCH_MIN);
          // the DRAWN hood: its vertices live in exactly the band the arithmetic above assumes
          const hoodR = axleVerts(named('bb-turret-hood')[0]).map((v) => Math.hypot(v.x, v.z));
          check(
            `${tag}: ...and the DRAWN hood really does occupy hoodR … +BB_HOOD_T (the arithmetic is about this mesh)`,
            Math.min(...hoodR) > H.hoodR - 1e-6 && Math.max(...hoodR) < H.hoodR + BB_HOOD_T + 1e-6,
            `${Math.min(...hoodR).toFixed(4)} … ${Math.max(...hoodR).toFixed(4)}`,
          );
          // the DRAWN plate: no vertex outside the profile, and the profile is actually reached
          let over = 0;
          let reach = 0;
          for (const v of axleVerts(named('bb-turret-side-plate')[0])) {
            const r = Math.hypot(v.x, v.z);
            const lim = plateR(Math.atan2(v.z, v.x));
            over = Math.max(over, r - lim);
            reach = Math.max(reach, r);
          }
          // the profile's own farthest point is the REAR-TOP corner now — the motor mount's outside
          // corner — where it used to be the arc at `hoodR`. Compared against the analytic max
          // rather than a literal, so the two copies still have to agree.
          // the corner itself, not a sample of it: a convex profile's farthest point is a vertex,
          // and no ray may pass it
          const profileMax = Math.hypot(H.sideRearX, BB_SIDE_PLATE_TOP_Z);
          let sampled = 0;
          for (let i = 0; i < 36000; i++) sampled = Math.max(sampled, plateR((Math.PI * 2 * i) / 36000));
          check(
            `${tag}: ...and the DRAWN side plate IS that profile: nothing outside it, and its far corner is reached`,
            over < 1e-6 && sampled <= profileMax + 1e-9 && Math.abs(reach - profileMax) < F32,
            `worst overshoot ${over.toExponential(2)}, max r ${reach.toFixed(4)} vs the rear-top corner (${H.sideRearX.toFixed(3)}, ${BB_SIDE_PLATE_TOP_Z.toFixed(3)}) at ${profileMax.toFixed(4)}; the profile's own sampled max ${sampled.toFixed(4)}`,
          );
        }

        // ══ THE PLATE'S TOP: UNDER THE HOOD, AND CUT AWAY IN FRONT OF THE EXIT ═════════════
        // The rest pose, deliberately: that is the configuration the ruling is about and the one a
        // robot sits in between shots. At full elevation the hood has swung BACK and DOWN, so the
        // fixed plate is legitimately the taller of the two — the all-elevation statement is the
        // RADIAL one above, which holds at every pitch.
        {
          pose(BB_TURRET_PITCH_MIN);
          const plateTop = Math.max(...robotVerts(named('bb-turret-side-plate')[0]).map((v) => v.z));
          const hoodTop = Math.max(...robotVerts(named('bb-turret-hood')[0]).map((v) => v.z));
          // ⚠️ THESE HAVE NOW PINNED THE BUG IN BOTH DIRECTIONS, AND THAT IS WHY THEY READ AS
          // THEY DO. First they asserted `plateTop < hoodTop - 3` — the plate stopping 3 in short
          // of the hood everywhere, i.e. owner item (B) written down as a requirement. Then they
          // asserted the opposite, `hoodTop - plateTop < 1` — which is the plate grown into a fin,
          // the thing the owner called ugly. Neither is the rule. The rule is that the FIXED plate
          // is the compact cut and the CHEEK is what reaches the hood, so what is pinned here is
          // the plate's own top being exactly `BB_SIDE_PLATE_TOP_Z` and nothing else.
          check(
            `${tag}: the fixed plate's top IS the corridor cut, at every angle — it is not sized to the hood`,
            Math.abs(plateTop - (BB_TURRET_AXLE_Z + BB_SIDE_PLATE_TOP_Z)) < 1e-3,
            `plate top ${(plateTop - BB_TURRET_AXLE_Z).toFixed(4)} above the axle vs the cut ${BB_SIDE_PLATE_TOP_Z.toFixed(4)}; the hood is up at ${(hoodTop - BB_TURRET_AXLE_Z).toFixed(3)}`,
          );
          check(
            `${tag}: ...and the hood is the topmost part of the assembly, well above it`,
            plateTop < hoodTop - BB_HOOD_T,
            `plate ${plateTop.toFixed(3)} vs hood ${hoodTop.toFixed(3)}`,
          );
          const fwdTop = Math.max(...axleVerts(named('bb-turret-side-plate')[0]).filter((v) => v.x > 0.05).map((v) => v.z));
          check(
            `${tag}: ...while forward of the axle it is still the flat cut BB_SIDE_PLATE_TOP_Z`,
            Math.abs(fwdTop - BB_SIDE_PLATE_TOP_Z) < 1e-3,
            `${fwdTop.toFixed(4)} vs ${BB_SIDE_PLATE_TOP_Z.toFixed(4)}`,
          );
        }

        // ══ AND THE FIXED PLATE STAYS COMPACT — A RATCHET ON ITS REACH ═════════════════════
        //
        // ⚠️ **OWNER, 2026-09-19, ON THE PASS THAT FIXED THE FLOATING HOOD: "the shooter parallel
        // plates became ugly. remember that the arc does not need to be big."** Two passes grew
        // this plate to reach the hood, and the 80° pose is where both showed: the hood swings
        // down behind the wheel and leaves the plate standing as a bare fin at `hoodR`. The
        // checks above pin the plate's TOP; this pins its REACH over the whole upper hemisphere,
        // which is the number a relief ramp, a raked tail or any other clever outline would have
        // to raise. It may get smaller, never bigger.
        {
          let reach = 0;
          let reachAt = 0;
          for (let i = 0; i <= 18000; i++) {
            const th = (Math.PI * i) / 18000;
            const r = plateR(th);
            if (r > reach) {
              reach = r;
              reachAt = th;
            }
          }
          // the arc at `hoodR` legitimately closes the REAR of the plate, where it is behind the
          // wheel and below the corridor — the bound is on how high that reach gets, which is the
          // flat top's own cut plus the chord a 0.75° sample can miss it by.
          check(
            `${tag}: over the upper hemisphere the fixed plate never reaches higher than the corridor cut`,
            reach * Math.sin(reachAt) <= BB_SIDE_PLATE_TOP_Z + 1e-6,
            `highest ${(reach * Math.sin(reachAt)).toFixed(4)} at θ=${((reachAt * 180) / Math.PI).toFixed(1)}° vs the cut ${BB_SIDE_PLATE_TOP_Z.toFixed(4)} (the ramp read 3.632, the rake 3.917)`,
          );
          const NS = 36000;
          const dth = (Math.PI * 2) / NS;
          let area = 0;
          for (let i = 0; i < NS; i++) {
            const r = plateR(i * dth);
            area += ((r * r) / 2) * dth;
          }
          // ½∮r²dθ is exact for a profile single-valued about the axle, which this one is by
          // construction (five half-planes with the axle inside them — convex).
          //
          // ⚠️ **RE-BASELINED 2026-09-21, ONCE, FOR THE OWNER'S ONE-PIECE RULING**: 16.2 → 21.41
          // POLLEN, 18.4 → 23.55 NECTAR, all of it the tail that reaches the motor. The rejected
          // shapes are NOT let back in by that — they were rejected for reaching UP, and the check
          // above this one (the upper hemisphere never rises above the corridor cut, which the
          // ramp read 3.632 and the rake 3.917 against) is what holds them out, unchanged. This
          // stays a ratchet on the plate's total size at the new outline.
          const AREA_MAX = which === 1 ? 23.7 : 21.6;
          check(
            `${tag}: ...and its silhouette stays under ${AREA_MAX} sq in`,
            area <= AREA_MAX,
            `${area.toFixed(2)} sq in (the compact plate that could not reach the motor was ${which === 1 ? '18.4' : '16.2'}; the ramp ${which === 1 ? '28.80' : '22.80'}, the rake ${which === 1 ? '26.80' : '20.83'})`,
          );
        }

        // ══ THE HOOD AND ITS CHEEKS ARE ONE RIGID ASSEMBLY ON THE AXLE ═════════════════════
        //
        // ⚠️ **THIS IS WHAT REPLACED "grow the fixed plate".** The hood's arc cannot bolt to
        // anything fixed, because it elevates; what a real adjustable hood has is a pair of CHEEK
        // plates that are part of it — a pivot boss on the shooter axle and a solid sector out to
        // the hood's own outer face. Because they are on `bb-turret-pitch`, the hood is carried at
        // EVERY elevation rather than at rest, which is the failure both plate-growing passes had
        // at the 80° cap. "The arc does not need to be big" is the sector's own size rule.
        {
          pose(BB_TURRET_PITCH_MIN);
          const cheeks = named('bb-turret-hood-cheek');
          const cv = cheeks.map((m) => axleVerts(m));
          const rs = cv.flat().map((v) => Math.hypot(v.x, v.z));
          check(
            `${tag}: each cheek runs from a boss ON the axle out to the hood's own outer face`,
            cheeks.length === 2 && Math.min(...rs) <= 0.05 && Math.abs(Math.max(...rs) - (H.hoodR + BB_HOOD_T)) < F32,
            `r ${Math.min(...rs).toFixed(4)} … ${Math.max(...rs).toFixed(4)} vs the hood's outer face ${(H.hoodR + BB_HOOD_T).toFixed(4)}`,
          );
          // THE SECTOR IS NO WIDER THAN THE ARC IT CARRIES. Everything past the boss — the radius
          // at which a sector is a sector rather than a hub — must lie inside the hood's own wrap.
          const hub = 0.75;
          let span = 0;
          let spanAt = '';
          for (const v of cv.flat()) {
            const r = Math.hypot(v.x, v.z);
            if (r <= hub + F32) continue;
            const th = Math.atan2(v.z, v.x);
            const off = Math.max(TH_EXIT - th, th - (TH_EXIT + BB_HOOD_WRAP));
            if (off > span) {
              span = off;
              spanAt = `θ=${((th * 180) / Math.PI).toFixed(1)}° at r=${r.toFixed(2)}`;
            }
          }
          check(
            `${tag}: ...and the sector is no wider than the wrap it carries — "the arc does not need to be big"`,
            span <= 1e-3,
            span <= 1e-3 ? `inside [90°, ${(((TH_EXIT + BB_HOOD_WRAP) * 180) / Math.PI).toFixed(1)}°] everywhere past the boss` : `${((span * 180) / Math.PI).toFixed(2)}° outside it — ${spanAt}`,
          );
          // ONE ASSEMBLY: the cheek's inner face IS the hood's side face, so the two are flush
          // rather than two parts near each other. Lateral, because that is the only axis on
          // which they are separable at all — they share the arc in the other two.
          const hoodY = Math.max(...axleVerts(named('bb-turret-hood')[0]).map((v) => Math.abs(v.y)));
          const cheekInner = Math.min(...cv.flat().map((v) => Math.abs(v.y)));
          check(
            `${tag}: ...and hood and cheek are FLUSH across the channel — one assembly, not two parts`,
            Math.abs(cheekInner - hoodY) <= F32,
            `hood side face ±${hoodY.toFixed(4)}, cheek inner face ±${cheekInner.toFixed(4)}`,
          );
          // ⚠️ AND NOTHING FIXED IS IN THE VOLUME THE CHEEK SWEEPS. The sweep is stated rather
          // than sampled: the cheek lives in the lateral band [elemR, plateGap/2 − clear], and
          // over 0…80° it covers r ≤ hoodR + BB_HOOD_T for θ ∈ [90°, 90° + cap + wrap] (plus its
          // boss at every θ). So a fixed vertex inside ALL THREE is an interpenetration, and the
          // SHAFT is the one exemption — a pivot boss and the shaft it is journalled on share an
          // axis by definition. The band is the whole reason the cheeks are inboard: outboard,
          // the belt and the flywheel pulley own everything past ±1.98.
          const bandIn = H.elemR;
          const bandOut = H.plateGap / 2 - BB_HOOD_SIDE_CLEAR;
          const sweptTo = TH_EXIT + BB_TURRET_PITCH_MAX + BB_HOOD_WRAP;
          let intruder = '';
          let nearest = Infinity;
          for (const m of meshes) {
            if (m.name === 'bb-turret-hood' || m.name === 'bb-turret-hood-cheek' || m.name === 'bb-turret-shaft') continue;
            for (const v of axleVerts(m)) {
              const ay = Math.abs(v.y);
              if (ay < bandIn - F32 || ay > bandOut + F32) continue;
              const r = Math.hypot(v.x, v.z);
              const th = Math.atan2(v.z, v.x);
              const thn = th < -1e-9 ? th + Math.PI * 2 : th;
              if (thn < TH_EXIT - F32 || thn > sweptTo + F32) continue;
              nearest = Math.min(nearest, r - (H.hoodR + BB_HOOD_T));
              if (r <= H.hoodR + BB_HOOD_T + F32) intruder = `${m.name} at r=${r.toFixed(2)} θ=${((thn * 180) / Math.PI).toFixed(0)}° |y|=${ay.toFixed(2)}`;
            }
          }
          check(
            `${tag}: ...and nothing fixed is inside the volume a cheek sweeps over 0…80°, bar the shaft it pivots on`,
            intruder === '',
            intruder || `nearest fixed part in the cheeks' lane (±${bandIn.toFixed(2)}…${bandOut.toFixed(2)}) clears the sector by ${Number.isFinite(nearest) ? nearest.toFixed(3) : 'the whole band is empty'}`,
          );
        }

        // ══ THE FLYWHEEL IS 72 mm, IT SITS ON THE TURRET PLATE, AND THERE IS ONE OF IT ═════
        // "The flywheel can be situated much lower. It just needs to be right above the turret
        // plate." — and "a standard flywheel is 72 mm diameter". Both are measurements now, and
        // the radius is checked by converting it BACK: a decimal literal that had drifted would
        // not come out at 72. It is the SAME wheel on both heads.
        //
        // ⚠️ **AND IT IS ONE WHEEL, CENTRED** (owner, 2026-09-19: "the flywheel on the shooter
        // looks like there are two wheels stacked next to each other. there should just be one in
        // the center"). It was two 0.9-in meshes at y = ±0.7. There was no seam and no groove to
        // blame — two meshes is what two wheels look like — so this counts the meshes, puts the
        // one that is left on the centreline, and holds its width off the ELEMENT rather than off
        // a literal, since a NECTAR head grips a bigger ball with a wider tyre.
        {
          pose(BB_TURRET_PITCH_MIN);
          const wheel = named('bb-turret-flywheel');
          const vs = wheel.flatMap((m) => axleVerts(m));
          const rim = Math.max(...vs.map((v) => Math.hypot(v.x, v.z)));
          const bottom = Math.min(...wheel.flatMap((m) => robotVerts(m)).map((v) => v.z));
          const ys = vs.map((v) => v.y);
          const centre = (Math.min(...ys) + Math.max(...ys)) / 2;
          const width = Math.max(...ys) - Math.min(...ys);
          check(
            `${tag}: there is exactly ONE flywheel mesh and it is centred on the channel`,
            wheel.length === 1 && Math.abs(centre) < F32,
            `${wheel.length} wheel(s), centre y ${centre.toFixed(5)} (it was two, at ±0.700)`,
          );
          check(
            `${tag}: ...its width is half an element diameter — enough tyre to grip the ball it pinches`,
            Math.abs(width - H.elemR) < F32,
            `${width.toFixed(3)} in on an element of radius ${H.elemR}`,
          );
          check(
            `${tag}: ...and the shaft shows between the tyre and each plate, rather than the gap being filled`,
            H.plateGap / 2 - width / 2 > 0.5 && width < H.plateGap - 1.0,
            `${(H.plateGap / 2 - width / 2).toFixed(3)} in of bare shaft each side of a ${width.toFixed(2)}-in wheel in a ${H.plateGap.toFixed(2)} channel`,
          );
          check(
            `${tag}: the flywheel’s drawn radius back-converts to 72 mm`,
            Math.abs(rim * 25.4 * 2 - BB_FLYWHEEL_D_MM) < 0.5,
            `${(rim * 25.4 * 2).toFixed(2)} mm (drawn as a 14-segment wheel, so the rim reads a hair under)`,
          );
          check(
            `${tag}: ...and its lowest point is BB_FLYWHEEL_CLEAR above the turret plate, not hung in the air`,
            Math.abs(bottom - (BB_TURRET_PLATE_TOP_Z + BB_FLYWHEEL_CLEAR)) < 1e-6,
            `${bottom.toFixed(3)} vs plate top ${BB_TURRET_PLATE_TOP_Z.toFixed(3)} + ${BB_FLYWHEEL_CLEAR}`,
          );
          // ...and it is JOURNALLED: everywhere the plate's flat top does not cut across it, the
          // plate is behind the wheel's rim. An earlier band left a bare annulus between its hub
          // and its rim with the rim sitting in it — owner: "the flywheel looks like it is not
          // constrained to the plate anymore".
          let gaps = 0;
          for (let i = 0; i < 720; i++) {
            const th = (Math.PI * 2 * i) / 720;
            if (Math.sin(th) * BB_FLYWHEEL_R > BB_SIDE_PLATE_TOP_Z) continue; // the flat top, where the hood is
            if (plateR(th) < BB_FLYWHEEL_R) gaps++;
          }
          check(`${tag}: ...and the plate covers the wheel’s rim everywhere its flat top does not cut it`, gaps === 0, `${gaps} of 720 sampled angles uncovered`);
          // …which needs the plate SOLID. A bore would show as drawn material stopping at some
          // radius INSIDE the profile's own smallest value; with no bore the closest the plate
          // ever comes to the axle is the profile itself, which is its flat top at θ = 90°.
          let profileMin = Infinity;
          for (let i = 0; i < 3600; i++) profileMin = Math.min(profileMin, plateR((Math.PI * 2 * i) / 3600));
          const bore = Math.min(...axleVerts(named('bb-turret-side-plate')[0]).map((v) => Math.hypot(v.x, v.z)));
          check(`${tag}: ...which needs the plate SOLID, with no bore for the rim to show through`, bore >= profileMin - F32, `closest drawn radius ${bore.toFixed(4)} vs the profile's own minimum ${profileMin.toFixed(4)}`);
        }

        // ══ NOTHING SWEEPS BELOW THE DECK, AND NOTHING THROUGH THE TURRET PLATE ════════════
        //
        // ⚠️ THE FAILURE THIS REPLACES WAS REAL AND IT WAS INVISIBLE AT REST: with the whole head
        // on the pitch node, the side plate's rear corner went 1.10 in INSIDE the drivetrain at
        // ~44° and the feed ramp swept to 0.04 in off the tile.
        //
        // The second half is new and it is the NECTAR head's: a bigger hood dips 0.26 in below the
        // turret plate at full elevation. That is allowed only because it happens inside the FEED
        // SLOT, which is a rounded rectangle and not a bore for exactly this reason — so the rule
        // is not "nothing goes below the plate" but "nothing goes below it anywhere but through
        // the hole", and it is measured per vertex.
        {
          let lowest = Infinity;
          let who = '';
          let throughPlate = 0;
          let worstThrough = '';
          for (let i = 0; i < PITCHES; i++) {
            pose(pitchAt(i));
            for (const m of meshes) {
              if (m.name === 'bb-turret-plate' || m.name === 'bb-turret-ring') continue;
              for (const v of robotVerts(m)) {
                if (v.z < lowest) {
                  lowest = v.z;
                  who = `${m.name} @${((pitchAt(i) * 180) / Math.PI).toFixed(0)}°`;
                }
                if (v.z >= BB_TURRET_PLATE_TOP_Z - F32) continue;
                const inSlot =
                  v.x >= H.slotBackX - F32 && v.x <= H.slotFrontX + F32 && Math.abs(v.y) <= H.slotHalfW + F32;
                if (!inSlot) {
                  throughPlate++;
                  worstThrough = `${m.name} (${v.x.toFixed(3)}, ${v.y.toFixed(3)}, ${v.z.toFixed(3)}) @${((pitchAt(i) * 180) / Math.PI).toFixed(0)}°`;
                }
              }
            }
          }
          check(`${tag}: NOTHING on the turret reaches below the deck, at any elevation`, lowest >= BB_DECK_Z - F32, `lowest ${lowest.toFixed(4)} (${who}) vs deck ${BB_DECK_Z}`);
          check(
            `${tag}: ...and whatever goes below the turret plate goes through its SLOT and nowhere else`,
            throughPlate === 0,
            worstThrough || `slot x [${H.slotBackX.toFixed(2)}, ${H.slotFrontX.toFixed(2)}] ±${H.slotHalfW.toFixed(2)}`,
          );
          // …and the things that ELEVATE keep a real margin over the drivetrain, not a rounding one
          let swept = Infinity;
          for (let i = 0; i < PITCHES; i++) {
            pose(pitchAt(i));
            for (const n of ['bb-turret-hood', 'bb-turret-hood-cheek']) {
              for (const m of named(n)) for (const v of robotVerts(m)) swept = Math.min(swept, v.z);
            }
          }
          check(`${tag}: ...and the hood and its arms clear the deck by the design’s own 0.2 in margin`, swept >= BB_DECK_Z + 0.2, `hood sweep bottoms out at ${swept.toFixed(3)}`);
        }

        // ══ THE BRACES, THE MOTOR AND THE BELT ═════════════════════════════════════════════
        //
        // Sites come from `BB_TURRET_BRACES` and `BbHeadDims.motorR`, both derived in `config.ts`.
        // ⚠️ **OWNER ITEM (a) IS THE MOTOR ONE: "the motor should be on the other side of the
        // flywheel, behind the hood."** It sat at θ = −15°, forward and under the wheel. "Behind
        // the hood" is measured here as a fact about the DRAWN meshes — the can's front face is
        // behind the rear-most point the hood reaches at ANY elevation — rather than as an angular
        // window, because the hood sweeps a whole disc over the pitch envelope.
        {
          pose(BB_TURRET_PITCH_MIN);
          const braceVs = robotVerts(named('bb-turret-brace')[0]);
          const plateOuterY = H.plateGap / 2 + BB_SHOOTER_PLATE_T;
          check(
            `${tag}: the two plates are TIED together: the braces span the channel and stand proud of both outer faces`,
            BB_TURRET_BRACES.length >= 2 && Math.max(...braceVs.map((v) => v.y)) > plateOuterY && Math.min(...braceVs.map((v) => v.y)) < -plateOuterY,
            `${BB_TURRET_BRACES.length} standoffs, y ±${Math.max(...braceVs.map((v) => v.y)).toFixed(3)} vs plate face ±${plateOuterY.toFixed(3)}`,
          );
          check(
            `${tag}: ...and every one of them stands ABOVE the turret plate it is bolted over`,
            Math.min(...braceVs.map((v) => v.z)) >= BB_TURRET_PLATE_TOP_Z - 1e-9,
            `lowest ${Math.min(...braceVs.map((v) => v.z)).toFixed(4)} vs plate top ${BB_TURRET_PLATE_TOP_Z.toFixed(3)}`,
          );
          for (const site of BB_TURRET_BRACES) {
            const deg = ((site.th * 180) / Math.PI).toFixed(0);
            const inside = plateR(site.th) - (site.r + BB_TURRET_BRACE_R);
            const rim = site.r - BB_TURRET_BRACE_R - BB_FLYWHEEL_R;
            check(`${tag}: brace @${deg}°: inside the plate profile it bolts to, and clear of the wheel it sits beside`, inside > 0 && rim >= 0.2 - 1e-9 && rim <= 1.0, `inside ${inside.toFixed(3)}, off the rim ${rim.toFixed(3)}`);
          }
          const mv = robotVerts(named('bb-turret-motor')[0]);
          check(
            `${tag}: the flywheel motor's can is BETWEEN the plates, not outboard of one`,
            Math.max(...mv.map((v) => Math.abs(v.y))) <= H.plateGap / 2 + F32,
            `±${Math.max(...mv.map((v) => Math.abs(v.y))).toFixed(2)} in a ±${(H.plateGap / 2).toFixed(2)} channel`,
          );
          let hoodBack = Infinity;
          for (let i = 0; i < PITCHES; i++) {
            pose(pitchAt(i));
            for (const n of ['bb-turret-hood', 'bb-turret-hood-cheek']) {
              for (const m of named(n)) for (const v of robotVerts(m)) hoodBack = Math.min(hoodBack, v.x);
            }
          }
          pose(BB_TURRET_PITCH_MIN);
          const motorFront = Math.max(...mv.map((v) => v.x));
          check(
            `${tag}: ...and it is BEHIND THE HOOD (owner item a) — its whole can is past the hood's rear-most sweep`,
            motorFront < hoodBack - 0.2 && motorFront < 0,
            `can front ${motorFront.toFixed(3)} vs hood rear-most over the sweep ${hoodBack.toFixed(3)}`,
          );
          check(
            `${tag}: ...standing clear behind the feed wall rather than floating, and over the turret plate`,
            Math.min(...mv.map((v) => v.z)) >= BB_TURRET_PLATE_TOP_Z - F32 &&
              Math.abs(motorFront - (H.axleX - H.wallR - BB_FEED_WALL_T - 0.05)) < F32,
            `can front ${motorFront.toFixed(3)} vs wall rear face ${(H.axleX - H.wallR - BB_FEED_WALL_T).toFixed(3)}, bottom ${Math.min(...mv.map((v) => v.z)).toFixed(3)}`,
          );
          // ⚠️ **AND IT BOLTS TO A SIDE PLATE** (owner, 2026-09-21). The can's axis is lateral, so
          // its mounting FACE is a y = const plane; the ears it used to bolt to were a slab in the
          // side plate's own plane with a 0.63-in gap to the plate itself. Its face is ON the
          // plate now — the drive side's inner face, the same plate the belt runs down and the
          // flywheel is journalled in — and the plate's rear flat leaves one `BB_MOTOR_MOUNT_RIM`
          // of material all the way round the can (measured: 0.150 everywhere, both heads).
          {
            const faceY = Math.max(...mv.map((v) => v.y));
            const plateInner = H.plateGap / 2;
            let rim = Infinity;
            for (let i = 0; i < 720; i++) {
              const a = (Math.PI * 2 * i) / 720;
              const px = -H.motorR + Math.cos(a) * BB_TURRET_MOTOR_R;
              const pz = Math.sin(a) * BB_TURRET_MOTOR_R;
              // the three plate edges the can comes near: the undercut under it, the rear flat
              // behind it, the top flat over it
              rim = Math.min(rim, UNDER.nx * px + UNDER.nz * pz - UNDER.c, px - H.sideRearX, BB_SIDE_PLATE_TOP_Z - pz);
            }
            check(
              `${tag}: ...and its mounting FACE is ON the drive-side plate, inside a rim of plate all round the can`,
              Math.abs(faceY - plateInner) <= 1e-3 && Math.abs(rim - BB_MOTOR_MOUNT_RIM) < 1e-6,
              `face y ${faceY.toFixed(4)} vs the plate's inner face ${plateInner.toFixed(4)}; worst rim ${rim.toFixed(4)} vs ${BB_MOTOR_MOUNT_RIM}`,
            );
          }
          const bv = robotVerts(named('bb-turret-belt')[0]);
          check(
            `${tag}: the drive is a BELT, and it runs OUTBOARD of a side plate — the hood's shell crosses every line inside`,
            Math.min(...bv.map((v) => Math.abs(v.y))) >= H.plateGap / 2 + BB_SHOOTER_PLATE_T &&
              Math.min(...bv.map((v) => Math.abs(v.y))) > H.plateGap / 2 + BB_SHOOTER_PLATE_T + BB_BRACE_PROUD - 0.06,
            `belt inner face ${Math.min(...bv.map((v) => Math.abs(v.y))).toFixed(3)} vs plate face ${(H.plateGap / 2 + BB_SHOOTER_PLATE_T).toFixed(3)} and brace ends ${(H.plateGap / 2 + BB_SHOOTER_PLATE_T + BB_BRACE_PROUD).toFixed(3)}`,
          );
          check(
            `${tag}: ...and it reaches BOTH pulleys, so it is a drive and not a decal`,
            Math.abs(Math.min(...bv.map((v) => v.x)) - (H.axleX - H.motorR - 0.54)) < 0.1 &&
              Math.max(...bv.map((v) => v.x)) > H.axleX + 0.6,
            `belt x [${Math.min(...bv.map((v) => v.x)).toFixed(2)}, ${Math.max(...bv.map((v) => v.x)).toFixed(2)}]`,
          );
        }

        // ══ (c) THE FEED THROAT IS FIXED, AND IT IS THE REAR TIE ═══════════════════════════
        //
        // "There is still a weird flap in the back of the shooter that does nothing." — reported
        // TWICE, the second time against the FEED SHOE a previous pass had put there. What stands
        // there now is the back of the channel the element rises through: a flat vertical wall on
        // the turret plate, one hood-sweep radius plus a slide behind the rising element, spanning
        // the whole channel and both plates. Its invariance under pitch is proved by the block
        // above; what is proved here is that it is the tie, that it stands on the plate, and that
        // the hood clears it at every elevation.
        {
          pose(BB_TURRET_PITCH_MIN);
          const throat = named('bb-turret-throat')[0];
          const tv = robotVerts(throat);
          // ⚠️ IT REACHES EACH PLATE'S INNER FACE AND NO FURTHER (owner, 2026-09-21: the side plate
          // must read as ONE piece). This used to require the wall to pass THROUGH both plates and
          // stand proud of their outer faces — which drew a vertical rib across each plate, exactly
          // where the old motor ear began, so a one-piece plate still looked split.
          const plateInnerY = H.plateGap / 2;
          const wallMaxY = Math.max(...tv.map((v) => v.y));
          const wallMinY = Math.min(...tv.map((v) => v.y));
          check(
            `${tag}: the FEED THROAT ties both plates — it spans the channel to each plate's INNER face, and never shows through one`,
            Math.abs(wallMaxY - plateInnerY) < F32 && Math.abs(wallMinY + plateInnerY) < F32,
            `y ${wallMinY.toFixed(3)}…${wallMaxY.toFixed(3)} vs inner faces ±${plateInnerY.toFixed(3)}`,
          );
          check(
            `${tag}: ...and its top sits below the plates' top edge (no line along the top of a plate)`,
            Math.max(...tv.map((v) => v.z)) < BB_TURRET_AXLE_Z + BB_SIDE_PLATE_TOP_Z - 1e-3,
            `wall top ${Math.max(...tv.map((v) => v.z)).toFixed(3)} vs plate top ${(BB_TURRET_AXLE_Z + BB_SIDE_PLATE_TOP_Z).toFixed(3)}`,
          );
          check(
            `${tag}: ...and it STANDS ON the turret plate, at the back of the rising element`,
            Math.abs(Math.min(...tv.map((v) => v.z)) - BB_TURRET_PLATE_TOP_Z) < F32 &&
              Math.max(...tv.map((v) => v.x)) < -H.elemR,
            `bottom ${Math.min(...tv.map((v) => v.z)).toFixed(3)} on a plate at ${BB_TURRET_PLATE_TOP_Z}, front face ${Math.max(...tv.map((v) => v.x)).toFixed(3)} behind an element of radius ${H.elemR}`,
          );
          // the hood sweeps a DISC about the axle, so a vertical plane outside that radius clears
          // it at EVERY elevation — measured rather than reasoned about
          let hoodBack = Infinity;
          for (let i = 0; i < PITCHES; i++) {
            pose(pitchAt(i));
            for (const n of ['bb-turret-hood', 'bb-turret-hood-cheek']) {
              for (const m of named(n)) for (const v of robotVerts(m)) hoodBack = Math.min(hoodBack, v.x);
            }
          }
          pose(BB_TURRET_PITCH_MIN);
          check(
            `${tag}: ...and the hood sweeps INSIDE it, so the two never touch at any elevation`,
            Math.max(...tv.map((v) => v.x)) <= hoodBack - 0.05,
            `wall front ${Math.max(...tv.map((v) => v.x)).toFixed(3)}, hood rear-most ${hoodBack.toFixed(3)} — ${(hoodBack - Math.max(...tv.map((v) => v.x))).toFixed(3)} of slide`,
          );
          check(
            `${tag}: ...and the hood’s wrap is the SHORT one a fixed entry made possible`,
            BB_HOOD_WRAP < 0.6,
            `${((BB_HOOD_WRAP * 180) / Math.PI).toFixed(1)}° (was 60°, and a 60° hood’s mouth is 80° out of line at full elevation)`,
          );
        }

        // ══ WHERE THE CHEEKS LIVE ══════════════════════════════════════════════════════════
        //
        // The lateral strip between the element and the side plate is the only place they CAN be:
        // in the x–z PROJECTION the element fills every path from the axle to the hood, and an
        // element is a sphere, so at lateral offset `elemR` it has no cross-section left to foul.
        // It is also where the clearance is — outboard, the belt and the flywheel pulley own
        // everything past ±1.98 on the drive side.
        {
          pose(BB_TURRET_PITCH_MIN);
          const ys = named('bb-turret-hood-cheek').flatMap((m) => axleVerts(m)).map((v) => Math.abs(v.y));
          check(
            `${tag}: a cheek is inboard of the side plate by BB_HOOD_SIDE_CLEAR, and never inside the element’s own width`,
            Math.min(...ys) >= H.elemR - F32 && Math.abs(Math.max(...ys) - (H.plateGap / 2 - BB_HOOD_SIDE_CLEAR)) < F32,
            `|y| ${Math.min(...ys).toFixed(3)} … ${Math.max(...ys).toFixed(3)}; element ±${H.elemR}, plate face ${(H.plateGap / 2).toFixed(3)}`,
          );
          check(
            `${tag}: ...so they do not read as a third plate: both are inside the plates they hide between`,
            Math.max(...ys) < H.plateGap / 2,
            `${Math.max(...ys).toFixed(3)} vs ${(H.plateGap / 2).toFixed(3)}`,
          );
          const fwY = Math.max(...named('bb-turret-flywheel').flatMap((m) => axleVerts(m)).map((v) => Math.abs(v.y)));
          check(
            `${tag}: ...and they clear the flywheel they straddle`,
            Math.min(...ys) - fwY > 0.1,
            `${(Math.min(...ys) - fwY).toFixed(3)} in`,
          );
        }

        // ══ THE EXIT CORRIDOR IS UNOBSTRUCTED, AT EVERY ELEVATION ══════════════════════════
        //
        // The element leaves the lip along the hood's own tangent and flies an element-wide tube
        // out of the machine. Every member that SPANS THE CHANNEL has to stay out of it.
        //
        // ⚠️ MEASURED ON THE DRAWN MESHES, projected into the axle plane. A part whose lateral
        // extent never reaches the element (the side plates, the hood arms, the belt) cannot
        // obstruct it at all and is excluded by that test rather than by a list; the hood and the
        // wheel ARE the mechanism that throws it, so they are excluded too. `CHORD` is the sagitta
        // a 10-segment standoff loses to its own faceting — this is a clearance measurement, so it
        // is paid.
        {
          const CHORD = 0.02;
          const EXCLUDE = ['bb-turret-hood', 'bb-turret-hood-cheek', 'bb-turret-flywheel', 'bb-turret-side-plate'];
          let worst = Infinity;
          let who = '';
          for (let i = 0; i < PITCHES; i++) {
            const p = pitchAt(i);
            pose(p);
            const m = bbMuzzleLocal(p, which);
            const ox = -m.back - H.axleX; // the lip, in the AXLE frame
            const oz = m.z - BB_TURRET_AXLE_Z;
            const dx = Math.cos(p);
            const dz = Math.sin(p);
            for (const mesh of meshes) {
              if (EXCLUDE.includes(mesh.name)) continue;
              const vs = axleVerts(mesh);
              // ⚠️ THE LATERAL TEST IS ON THE PART'S y INTERVAL, NOT ON ITS NEAREST VERTEX. A
              // `CylinderGeometry` standoff has vertices at its two END CAPS and nowhere in
              // between, so "nearest vertex to the centreline" reads ±1.92 for a member that runs
              // straight through y = 0 — and the braces, the motor and the belt all dropped out of
              // this sweep unmeasured. The interval is what spans the channel.
              const ys = vs.map((v) => v.y);
              if (Math.min(...ys) >= H.elemR - F32 || Math.max(...ys) <= -H.elemR + F32) continue;
              for (const v of vs) {
                const s = (v.x - ox) * dx + (v.z - oz) * dz;
                if (s < 0 || s > 8) continue;
                const perp = Math.abs((v.x - ox) * dz - (v.z - oz) * dx) - H.elemR - CHORD;
                if (perp < worst) {
                  worst = perp;
                  who = `${mesh.name || 'slew ring'} @${((p * 180) / Math.PI).toFixed(0)}°`;
                }
              }
            }
          }
          check(`${tag}: the EXIT CORRIDOR is unobstructed at every elevation`, worst > 0, `worst clearance ${worst.toFixed(3)} in (${who})`);
          // A RATCHET. The +20° brace leaves 0.164 and it stays: the side plate's own flat top is
          // the binding part at that height and clears the corridor by 0.150 BY DEFINITION
          // (`BB_SIDE_PLATE_TOP_Z` is one element radius plus 0.15 under the corridor's centre
          // line), so nothing fixed up there can do better. What must not happen is the margin
          // shrinking, and this is what says so.
          check(
            `${tag}: ...with the margin the design measured, not less`,
            worst >= 0.15,
            `${worst.toFixed(3)} after the ${CHORD} chord pad — the binding part is the +20° brace at 0.164`,
          );
          check(
            `${tag}: ...and the plate’s flat top is the ceiling anything fixed can reach`,
            Math.abs(H.pathR - H.elemR - BB_SIDE_PLATE_TOP_Z - 0.15) < 1e-9,
            `${(H.pathR - H.elemR - BB_SIDE_PLATE_TOP_Z).toFixed(3)} in under the corridor floor`,
          );
        }
        disposeRobotGroup(turret);
      }

      // ══ THE CHAIN IS NOT DUPLICATED IN THE RENDERER ═════════════════════════════════════
      //
      // ⚠️ THE ORIGINAL SIN, ASSERTED GONE. The renderer owned `BB_FLYWHEEL_R`, `BB_HOOD_R`,
      // `BB_HOOD_PATH_R`, `BB_HOOD_WRAP` and the plate profile as local `const`s and the sim owned
      // `BB_LAUNCH_Z0`; six passes of feedback each moved one of them. A second copy of any of
      // them is the bug, so it is named.
      {
        const dupes = ['BB_FLYWHEEL_R', 'BB_HOOD_R', 'BB_HOOD_PATH_R', 'BB_HOOD_COMPRESSION', 'BB_HOOD_WRAP', 'BB_HOOD_T', 'BB_TURRET_AXLE_Z', 'BB_DECK_Z', 'BB_TURRET_BRACE_R', 'BB_SHOOTER_PLATE_T', 'BB_BRACE_PROUD']
          .filter((n) => new RegExp(`^const ${n}\\b`, 'm').test(robotsCode));
        check('renderRobots.ts declares NO second copy of a shooter dimension', dupes.length === 0, dupes.join(', '));
        check(
          '...and the retired pieces of the muzzle-pivot and feed-shoe eras are gone with them',
          !/BB_HEAD_RHO_MAX|minHeadWorldZ|plateOuterR|BB_PLATE_R_OUT|BB_PLATE_TAIL|BB_SHOOTER_MUZZLE_Z|BB_FEED_SHOE|BB_FEED_TILT/.test(robotsCode),
        );
        check(
          'the muzzle node is placed by the SIM’s own function, imported, not by a local formula',
          robotsCode.includes('bbMuzzleLocal') &&
            robotsCode.includes('const rest = bbMuzzleLocal(BB_TURRET_PITCH_MIN, which);') &&
            robotsCode.includes('exit.position.set(-rest.back - H.axleX, 0, rest.z - BB_TURRET_AXLE_Z);'),
          'the lip is read off bbMuzzleLocal at rest; the node’s own rotation carries it to every other pitch',
        );
        check(
          'the node names are still the interface the sync writes to',
          robotsCode.includes("head.name = 'bb-turret-head'") &&
            robotsCode.includes("mountHood(axle, H, which, detail, shot, 'bb-turret-pitch', 0)") &&
            /pitch\.name = name;/.test(robotsCode) &&
            robotsCode.includes("exit.name = 'bb-turret-exit'") &&
            robotsCode.includes('poseHood(pitches[0], r.bbTurretPitch ?? 0);') &&
            robotsCode.includes('  pitch.rotation.y = -p;') &&
            robotsCode.includes('heads[0].rotation.z = r.turretHeading - r.heading;'),
        );
        check(
          '...and the YAW node is on the ROTATION AXIS with the axle offset INSIDE it, which is what lets the axle orbit',
          robotsCode.includes("axle.position.set(H.axleX, 0, BB_TURRET_AXLE_Z - BB_DECK_Z);") &&
            !/head\.position\.z = BB_TURRET_AXLE_Z/.test(robotsCode) &&
            !/head\.position\.z = BB_LAUNCH_Z0/.test(robotsCode),
        );
        check(
          'a DOUBLE turret builds its NECTAR head as turret 1, so the picture and bbMuzzleLocal pick the same one',
          // the WHICH argument is the seam this pins. There USED to be a trailing `accent` here;
          // the flywheel stopped taking the cosmetic on 2026-09-21 and the parameter went with it.
          // (the trailing `detail` is the 2026-10-10 robot detail level, `ROBOT_LOD`)
          robotsCode.includes('buildTurret(spec, launcher.mount, 0, detail)') &&
            robotsCode.includes('buildTurret(spec, launcher.mount2, 1, detail)'),
        );
      }
      // ── 2026-09-19 OWNER PLAYTEST: "SWERVE IS NOT RENDERED PROPERLY AT ALL" ───────────────
      // It was one squat cylinder per corner floating at deck height with the wheel left behind
      // pointing forward — a puck, not a module, and unable to steer. A pod is a group whose
      // ORIGIN is the contact patch (the steering axis), carrying the wheel, a twin-plate fork,
      // a kingpin and a toothed slew ring.
      //
      // ⚠️ AND NOTHING ABOVE THE RING (owner follow-up, same day: "the motor for swerve does NOT
      // go on top of the swerve module"). The first pass stood a motor can on the slew ring. A
      // swerve steering motor lives on the DECK and drives the ring through the belt or gear the
      // ring is toothed for; the ring is already what says the pod is driven.
      {
        check(
          'a swerve pod is a real assembly: fork + kingpin, slew ring, belt drive',
          // (the keys are templates since 2026-10-10: High appends its edge break and segments)
          /framePart\(['`]swervePod:struct/.test(robotsCode) &&
            /framePart\(['`]swervePod:ring/.test(robotsCode) &&
            /framePart\(['`]swervePod:drive/.test(robotsCode) &&
            /TWIN FORK PLATES/.test(robotsSrc) &&
            /THE KINGPIN/.test(robotsSrc) &&
            /THE BELT DRIVE/.test(robotsSrc),
        );
        check(
          '...and NOTHING is stood on top of it',
          !robotsCode.includes("framePart('swervePod:motor'") && !/BB_POD_MOTOR_/.test(robotsCode),
        );
        check(
          '...and the floating deck-height puck is gone',
          !/BB_DECK_Z \+ 1\.1/.test(robotsCode) && !/CylinderGeometry\(1\.1, 1\.1, 2\.2, 10\)/.test(robotsCode),
        );
        // THE POD TURNS ABOUT THE CONTACT PATCH. The group sits at (x, y, 0) and the wheel is at
        // the group's own origin lifted by its radius, so `rotation.z` is a zero-scrub-radius
        // steer — put the pivot anywhere else and the wheel sweeps a circle on the floor.
        check(
          'the pod pivots about the wheel’s contact patch',
          robotsCode.includes('pod.position.set(sx * (hl - BB_POD_INSET), sy * (hw - BB_POD_INSET), 0);') &&
            robotsCode.includes('wheel.position.set(0, 0, BB_POD_WHEEL_R);'),
        );
        // ══ (2) THE WHEEL READS AS A WHEEL — BUILT AND MEASURED, NOT GREPPED ═══════════════
        //
        // ⚠️ **OWNER, 2026-09-19: "the swerve wheel has two rectangular plates blocking the wheel,
        // so it looks like it is just a rectangular cylinder as the wheel. Fix this. Remove those
        // plates or make it smaller."** The fork was a 3.2 × 3.5 rectangle either side of a 3.0-in
        // wheel, from z 0.40 up to the top plate — in side view it covered the tyre completely,
        // end to end and top to bottom, so all that was left of the wheel was a dark band under
        // the plate's lower edge.
        //
        // The rule that answers it is a SILHOUETTE rule, so it is measured on the built pod: at
        // the fork's own lateral plane, what fraction of the wheel's circle does the fork cover?
        // The fork is shorter than the wheel and stops at a boss around the axle, so the tyre's
        // whole lower half and both ends of its circle are in plain sight.
        //
        // ⚠️ A BOUNDING BOX OVER THE WHOLE STRUCT MESH MEASURES THE WRONG THING, AND DID. `podParts()`
        // merges the two fork plates, the TOP PLATE (`BB_POD_L` = 3.2 long, sitting at
        // `BB_POD_PLATE_Z` − 0.3 to `BB_POD_PLATE_Z`, i.e. z 3.60–3.90 — entirely ABOVE the wheel's
        // own crown at z 3.00) and the kingpin into one unnamed geometry, so a box around all of it
        // reported the TOP PLATE's own length as "the fork" and multiplied it by the full height down
        // to the boss, when the top plate stands over the tyre and obstructs nothing. So this instead
        // walks the struct mesh's own WORLD-SPACE TRIANGLES, keeps only the ones that reach the
        // wheel's crown or below it (the only geometry that can stand in front of the tyre at all),
        // and RASTERISES that subset onto the wheel's own x-z plane to measure the silhouette
        // directly — a fixed grid and a deterministic point-in-triangle test, no randomness.
        {
          const pod = buildSwervePod();
          pod.updateMatrixWorld(true);
          const podMeshes: THREE.Mesh[] = [];
          pod.traverse((o) => {
            if ((o as THREE.Mesh).isMesh) podMeshes.push(o as THREE.Mesh);
          });
          const box = (o: THREE.Object3D): THREE.Box3 => new THREE.Box3().setFromObject(o);
          // ⚠️ `bb-pod-wheel` IS A GROUP (the real 72 mm Hogback: tread band + core), so it is
          // looked up over every object rather than over the meshes — `setFromObject` takes
          // either. The MEASUREMENT is unchanged: this is still the tyre's own world-space box.
          const wheelBox = box(pod.getObjectByName('bb-pod-wheel') as THREE.Object3D);
          const hubBox = box(podMeshes.find((m) => m.name === 'bb-pod-hub') as THREE.Mesh);
          // `podParts()` pushes struct, then ring, then drive, in that order, and only the struct
          // reaches anywhere near the wheel (the ring sits up at the top plate and the drive's
          // pulleys sit outboard of the fork) — none of the three carries a `.name`, so the first
          // of them in traversal order is the struct. ⚠️ EVERY MESH THE WHEEL ITSELF ADDS IS
          // NAMED (`bb-wheel-tread` / `bb-wheel-core`) precisely so this stays true.
          const structMesh = podMeshes.filter((m) => !m.name)[0];
          const wheelR = (wheelBox.max.z - wheelBox.min.z) / 2;
          const crownZ = wheelBox.max.z;
          // the struct's geometry is guaranteed non-indexed (`framePart` flattens every input
          // first — see its own comment), so every run of 3 position entries is one triangle
          const pos = structMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
          const tris: [THREE.Vector3, THREE.Vector3, THREE.Vector3][] = [];
          for (let i = 0; i + 2 < pos.count; i += 3) {
            const a = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(structMesh.matrixWorld);
            const b = new THREE.Vector3().fromBufferAttribute(pos, i + 1).applyMatrix4(structMesh.matrixWorld);
            const c = new THREE.Vector3().fromBufferAttribute(pos, i + 2).applyMatrix4(structMesh.matrixWorld);
            // keep a triangle if any corner reaches the crown or below it — a straddling triangle
            // still occupies some of the space in front of the tyre
            if (a.z <= crownZ || b.z <= crownZ || c.z <= crownZ) tris.push([a, b, c]);
          }
          const belowVerts = tris.flat().filter((v) => v.z <= crownZ);
          const forkMinX = Math.min(...belowVerts.map((v) => v.x));
          const forkMaxX = Math.max(...belowVerts.map((v) => v.x));
          const forkMinZ = Math.min(...belowVerts.map((v) => v.z));
          const forkLen = forkMaxX - forkMinX;
          check(
            'a swerve POD WHEEL is a wheel: the fork is shorter than the tyre and stops at a boss, not a shroud',
            forkLen < wheelBox.max.x - wheelBox.min.x - 0.6 && forkMinZ > wheelR * 0.6,
            `fork ${forkLen.toFixed(2)} long over a ${(wheelBox.max.x - wheelBox.min.x).toFixed(2)} tyre, bottom ${forkMinZ.toFixed(2)} vs an axle at ${wheelR.toFixed(2)}`,
          );
          // project the below-crown triangles onto the x-z plane and sample a fixed grid over the
          // wheel's own bounding square; a per-triangle bounding box skips most of the point-in-
          // triangle tests, but changes no result, since it is only ever a cheap reject before it.
          const sameSide = (px: number, pz: number, ax: number, az: number, bx: number, bz: number): number =>
            (px - bx) * (az - bz) - (ax - bx) * (pz - bz);
          const inTri = (px: number, pz: number, t: [THREE.Vector3, THREE.Vector3, THREE.Vector3]): boolean => {
            const [a, b, c] = t;
            const d1 = sameSide(px, pz, a.x, a.z, b.x, b.z);
            const d2 = sameSide(px, pz, b.x, b.z, c.x, c.z);
            const d3 = sameSide(px, pz, c.x, c.z, a.x, a.z);
            const neg = d1 < 0 || d2 < 0 || d3 < 0;
            const pos2 = d1 > 0 || d2 > 0 || d3 > 0;
            return !(neg && pos2);
          };
          const candidates = tris.map((t) => ({
            t,
            minX: Math.min(t[0].x, t[1].x, t[2].x),
            maxX: Math.max(t[0].x, t[1].x, t[2].x),
            minZ: Math.min(t[0].z, t[1].z, t[2].z),
            maxZ: Math.max(t[0].z, t[1].z, t[2].z),
          }));
          const GRID = 200;
          let coveredCells = 0;
          for (let gx = 0; gx < GRID; gx++) {
            const px = wheelBox.min.x + ((wheelBox.max.x - wheelBox.min.x) * (gx + 0.5)) / GRID;
            for (let gz = 0; gz < GRID; gz++) {
              const pz = wheelBox.min.z + ((wheelBox.max.z - wheelBox.min.z) * (gz + 0.5)) / GRID;
              if (
                candidates.some(
                  (c) => px >= c.minX && px <= c.maxX && pz >= c.minZ && pz <= c.maxZ && inTri(px, pz, c.t),
                )
              )
                coveredCells++;
            }
          }
          const clearFraction = 1 - coveredCells / (GRID * GRID);
          check(
            '...so most of the tyre’s own circle is unobstructed — it was 0% of it before',
            clearFraction > 0.55,
            `${(clearFraction * 100).toFixed(0)}% of the tyre’s square left clear`,
          );
          check(
            '...and the HUB shows through the gap the boss leaves, so it reads as a hub and not a disc',
            hubBox.max.x - hubBox.min.x > 1.2 && hubBox.max.x - hubBox.min.x < wheelR * 2 - 0.6 && hubBox.max.y > wheelBox.max.y,
            `hub ${(hubBox.max.x - hubBox.min.x).toFixed(2)} across, ${(hubBox.max.y - wheelBox.max.y).toFixed(3)} proud of each tyre face`,
          );
          // ⚠️ MEASURED, NOT GREPPED (2026-09-21). This used to pin the one source line that built
          // the pod's tyre, which was the only way to say "not the mecanum material" while the
          // difference between the two wheels was a TEXTURE. The wheels are geometry now, so the
          // claim can be made against the object: a traction wheel has NO roller mesh, and the
          // part the pod carries is the one `wheelKindOf` says a swerve carries.
          check(
            '...and the pod’s wheel is plain TRACTION — it has a tread band and no rollers at all',
            !!pod.getObjectByName('bb-wheel-tread') && !pod.getObjectByName('bb-wheel-rollers'),
          );
          check(
            '...at the size `wheelKindOf` names for a swerve, which is goBILDA’s 72 mm Hogback',
            wheelKindOf('swerve') === 'podTraction' &&
              Math.abs(BB_WHEEL_PARTS.podTraction.r * 2 * 25.4 - 72) < 1e-9,
            `${(BB_WHEEL_PARTS.podTraction.r * 2 * 25.4).toFixed(2)} mm`,
          );
          disposeRobotGroup(pod);
        }
        // ⚠️ THE STEER COMES OUT OF THE SIM, AND NOTHING WAS ADDED TO THE SIM TO FEED IT.
        // `RobotState.moduleAngles` is a REQUIRED field that has existed since the shared
        // drivetrain landed — the 2D map has always read it — and the 3D view was simply
        // ignoring it. Same for `butterflyTank`. If either ever stops being declared there, the
        // picture is being fed by a field invented for it, and this fails.
        const typesSrc = readFileSync(join(root, 'src', 'types.ts'), 'utf8');
        check(
          'the pod steers off the sim’s own moduleAngles (a pre-existing, required field)',
          /^\s*moduleAngles: number\[\];$/m.test(typesSrc) &&
            robotsCode.includes('pods[i].rotation.z = r.moduleAngles[i] ?? 0'),
        );
        check(
          '...in the SAME corner order the 2D map reads it in — [FL, FR, BL, BR]',
          /FL, FR, BL, BR/.test(robotsSrc) && /moduleAngles/.test(typesSrc),
        );
        // MEASURED (SIM_VERSION 5, the swerve pod-order fix): pod i is built at corner
        // `WHEEL_CORNERS[i]`, the order the sim steers `moduleAngles` in and the traction model
        // reads it in. A pod's steer on another corner is invisible driving straight.
        {
          const built = buildWheels({ ...BB_DEFAULT_SPEC, drivetrain: 'swerve' } as RobotSpec).pods;
          check(
            '...and pod i is BUILT at WHEEL_CORNERS[i] (FL, FR, BL, BR, +x forward, +y left)',
            built.length === 4 &&
              built.every(
                (p, i) => Math.sign(p.position.x) === C.WHEEL_CORNERS[i][0] && Math.sign(p.position.y) === C.WHEEL_CORNERS[i][1],
              ),
            built.map((p) => `(${p.position.x.toFixed(2)},${p.position.y.toFixed(2)})`).join(' '),
          );
          for (const p of built) disposeRobotGroup(p);
        }
        // ══ THE POD FITS UNDER THE DECK, AND INSIDE THE FRAME AT EVERY STEER ANGLE ═══════════
        //
        // ⚠️ THE CHECK THAT WAS HERE MEASURED THE WRONG CEILING. It computed a pod top of 5.81
        // and asserted it was under `BB3_HEIGHT_MIN` (12), which it comfortably was — while the
        // slew ring stood 1.13 in ABOVE the 4.6-in deck, through the structure the pod hangs
        // from. The ceiling for a pod is the DECK PLATE'S UNDERSIDE, not the robot's legal
        // height, and the FOOTPRINT was never checked at all.
        const num = (name: string): number => Number(new RegExp(`const ${name} = ([\\d.]+);`).exec(robotsSrc)?.[1] ?? NaN);
        const deck = BB_DECK_Z;
        const ringH = num('BB_POD_RING_H');
        const podPlateZ = deck - 0.26 - ringH;
        const podTop = podPlateZ + ringH;
        check(
          'the pod top plate is derived from the deck plate, not typed',
          /const BB_POD_PLATE_Z = BB_DECK_Z - 0\.26 - BB_POD_RING_H;/.test(robotsCode),
          `${podPlateZ.toFixed(2)}`,
        );
        check(
          'THE WHOLE POD LIVES UNDER THE DECK PLATE (it used to stand 1.13 in through it)',
          Number.isFinite(podTop) && podTop <= deck - 0.26 + 1e-9,
          `${podTop.toFixed(2)} in vs the deck's underside ${(deck - 0.26).toFixed(2)}`,
        );
        // ⚠️ READ OFF THE PART TABLE, NOT OFF THE SOURCE TEXT. Since 2026-09-21 the pod's wheel IS
        // a catalogue part (`BB_WHEEL_PARTS.podTraction`, goBILDA's 72 mm Hogback) and
        // `BB_POD_WHEEL_R` is derived from it, so the `const NAME = <literal>;` scrape this block
        // uses everywhere else returns `NaN` for it. The table is exported for exactly this.
        const podWheelR = BB_WHEEL_PARTS.podTraction.r;
        check(
          '...which is only possible on a 3-in pod wheel — a 4-in one does not fit under 4.6 in',
          podWheelR * 2 + 0.3 + ringH <= deck - 0.26 + 1e-9,
          `wheel ${(podWheelR * 2).toFixed(2)} + plate + ring vs ${(deck - 0.26).toFixed(2)}`,
        );

        // THE FOOTPRINT. A pod SLEWS, so a box `L × W` rotated about its own centre has a
        // worst-case half-extent of `hypot(L, W) / 2` on either axis — that, or the slew ring's
        // flange, is the inset. Measured before this rule: +0.46 in outside the frame at rest
        // (the ring) and +0.88 at 45° of steer (the fork box), on every chassis size, because
        // the old inset was the constant wheel-channel offset.
        // the fork straddles the POD's OWN wheel now, not the mecanum channel's 48 mm — see
        // `BB_POD_WHEEL_W`, which is the line this re-derivation follows
        const podWheelW = BB_WHEEL_PARTS.podTraction.w;
        const forkT = num('BB_POD_FORK_T');
        const podDriveT = num('BB_POD_DRIVE_T');
        const podL = num('BB_POD_L');
        const podW = (podWheelW / 2 + 0.2 + forkT / 2 + podDriveT) * 2;
        const ringR = num('BB_POD_RING_R');
        const flange = num('BB_POD_RING_FLANGE');
        const inset = Math.max(Math.hypot(podL, podW) / 2, ringR + flange);
        check(
          'BB_POD_INSET is the slewing box’s own half-diagonal, re-derived here',
          /const BB_POD_INSET = Math\.max\(Math\.hypot\(BB_POD_L, BB_POD_W\) \/ 2, BB_POD_RING_R \+ BB_POD_RING_FLANGE\);/.test(robotsCode) &&
            Number.isFinite(inset),
          `${inset.toFixed(3)} in`,
        );
        for (const [L, W] of [
          [12, 12],
          [14.5, 16.5],
          [18, 18],
        ] as const) {
          const hl = L / 2;
          const hw = W / 2;
          // NOTHING the pod carries — a slewing corner, the ring's flange or the wheel itself —
          // may reach further from the pod's centre than the inset, so a pod centred at
          // `(hl − inset, hw − inset)` touches each frame face and never crosses it.
          const worst = Math.max(Math.hypot(podL, podW) / 2, ringR + flange, podWheelR);
          check(
            `swerve ${L}x${W}: every pod corner stays inside the frame at every steer angle`,
            hl - inset > 0 && hw - inset > 0 && worst <= inset + 1e-9,
            `centre ±${(hl - inset).toFixed(2)},±${(hw - inset).toFixed(2)}, worst reach ${worst.toFixed(3)} vs inset ${inset.toFixed(3)}`,
          );
          // ...and the four pods cannot overlap each other, even on the smallest legal chassis
          check(
            `swerve ${L}x${W}: the four pods clear each other`,
            2 * (hw - inset) > Math.hypot(podL, podW) && 2 * (hl - inset) > Math.hypot(podL, podW),
            `${(2 * Math.min(hl, hw) - 2 * inset).toFixed(2)} apart vs ${Math.hypot(podL, podW).toFixed(2)}`,
          );
        }
        // ...and the frame must stop drawing a channel the pod would be built through
        check(
          'buildFrame drops the inner side plate for swerve (a pod at the new inset runs through it)',
          robotsCode.includes("const dropInner = spec.drivetrain === 'swerve' || spec.drivetrain === 'xdrive';") &&
            robotsCode.includes('const plateYs = dropInner ? [outerY] : [outerY, innerY];') &&
            robotsCode.includes('for (const y of plateYs) {'),
        );

        // ══ AN X-DRIVE OMNI STAYS INSIDE THE FRAME TOO ══════════════════════════════════════
        // Owner, 2026-09-19: "selecting x drive makes the wheels stick out of the robot". A wheel
        // `2R × W` canted 45° reaches `(2R + W) / (2√2)` along BOTH axes; in the mecanum channel
        // (centre-line `plate + gap/2` = 1.17 in inside the frame) that stood 0.78 in proud of the
        // side plate on every chassis. The inset is the canted reach plus what it has to clear:
        // the side plate laterally, the cross member fore-and-aft.
        // ⚠️ THE OMNI'S OWN R AND W (2026-09-21). This used to re-derive the reach from
        // `BB_WHEEL_R`/`BB_WHEEL_W` — the mecanum — for a drivetrain that has never carried a
        // mecanum. It is goBILDA's 96 mm omni, which is both smaller in the radius and a third of
        // the width, so the reach falls 1.945 → 1.650 and every clearance below gets better.
        const omni = BB_WHEEL_PARTS.omni;
        const reach = (2 * omni.r + omni.w) / (2 * Math.SQRT2);
        const insetX = reach + num('BB_RAIL_T') + 0.15;
        const insetY = reach + num('BB_PLATE_T') + 0.15;
        check(
          'the X-drive insets are the canted OMNI’s own reach, re-derived here',
          robotsCode.includes('const BB_XDRIVE_REACH = (2 * BB_OMNI.r + BB_OMNI.w) / (2 * Math.SQRT2);') &&
            robotsCode.includes('export const BB_XDRIVE_INSET_X = BB_XDRIVE_REACH + BB_RAIL_T + BB_XDRIVE_CLEAR;') &&
            robotsCode.includes('export const BB_XDRIVE_INSET_Y = BB_XDRIVE_REACH + BB_PLATE_T + BB_XDRIVE_CLEAR;') &&
            /const BB_XDRIVE_CLEAR = 0\.15;/.test(robotsCode),
          `reach ${reach.toFixed(3)}, inset x ${insetX.toFixed(3)} / y ${insetY.toFixed(3)}`,
        );
        check(
          '...and they are the numbers the module actually exports',
          Math.abs(BB_XDRIVE_INSET_X - insetX) < 1e-9 && Math.abs(BB_XDRIVE_INSET_Y - insetY) < 1e-9,
          `${BB_XDRIVE_INSET_X.toFixed(3)} / ${BB_XDRIVE_INSET_Y.toFixed(3)}`,
        );
        check(
          '...and buildWheels places an X-drive wheel by them, not in the mecanum channel',
          robotsCode.includes('Math.max(0.5, hl - BB_XDRIVE_INSET_X)') && robotsCode.includes('Math.max(0.5, hw - BB_XDRIVE_INSET_Y)'),
        );
        for (const [L, W] of [
          [12, 12],
          [14.5, 16.5],
          [18, 18],
        ] as const) {
          const cx = L / 2 - insetX;
          const cy = W / 2 - insetY;
          check(
            `xdrive ${L}x${W}: every wheel clears the side plate and the cross member, inside the frame`,
            cx > 0.5 && cy > 0.5 && cx + reach <= L / 2 - num('BB_RAIL_T') && cy + reach <= W / 2 - num('BB_PLATE_T'),
            `centre ±${cx.toFixed(2)},±${cy.toFixed(2)}, outermost ${(cx + reach).toFixed(2)} of ${L / 2}, ${(cy + reach).toFixed(2)} of ${W / 2}`,
          );
          check(
            `xdrive ${L}x${W}: the four wheels clear each other`,
            2 * cx > 2 * reach && 2 * cy > 2 * reach,
            `${(2 * Math.min(cx, cy)).toFixed(2)} apart vs ${(2 * reach).toFixed(2)}`,
          );
        }
      }

      // ── ALL FIVE DRIVETRAINS, AND THE ONE THAT WAS ACTUALLY WRONG ────────────────────────
      // `xdrive` and `butterfly` both used to fall through to the mecanum wheel. X-DRIVE was a
      // BUG: `drawWheels` (the 2D map, shared by all three games) cants its omnis across their
      // corners so the four read as a diamond, and its header explains why that is the machine
      // this sim models — a radial X could never yaw. Drawing them pointing forward in 3D made
      // the same robot a different machine depending on which view key was pressed, so the 3D
      // cant is now THE SAME EXPRESSION. BUTTERFLY was only under-drawn, and now carries both
      // sets with `butterflyTank` deciding which is down.
      {
        const wheelsSrc = readFileSync(join(root, 'src', 'render', 'drawRobot.ts'), 'utf8');
        check(
          'the 2D map still cants its X-drive omnis across their corners',
          /px \* py >= 0 \? -Math\.PI \/ 4 : Math\.PI \/ 4/.test(wheelsSrc),
        );
        check(
          '...and the 3D view cants them by the same rule, not straight ahead',
          /x \* sy >= 0 \? -Math\.PI \/ 4 : Math\.PI \/ 4/.test(robotsCode),
        );
        check(
          'a mecanum roller and an omni roller are different PARTS, not two paintings of one',
          wheelKindOf('mecanum') === 'mecanum' &&
            wheelKindOf('xdrive') === 'omni' &&
            wheelKindOf('butterfly') === 'mecanum' &&
            Math.abs(BB_WHEEL_PARTS.mecanum.rollerAngle - Math.PI / 4) < 1e-12 &&
            Math.abs(BB_WHEEL_PARTS.omni.rollerAngle - Math.PI / 2) < 1e-12,
        );
        check(
          '...and the 2D sprite’s own X-drive got the diamond fix the other two games already had',
          // BIOBUZZ's copy of `drawWheels` drew its omnis RADIALLY (`+45°` on the main diagonal,
          // stretched to `reach * 1.15`) long after DECODE's and CR's were corrected — a wheel
          // whose force line passes through the centre of mass has no moment arm about it, so the
          // sprite was of a machine that could translate and never yaw. Found 2026-09-21.
          /px \* py >= 0 \? -Math\.PI \/ 4 : Math\.PI \/ 4, 'omni', 4\.4, 2\.2, accent/.test(
            readFileSync(join(root, 'src', 'games', 'biobuzz', 'parts.ts'), 'utf8'),
          ),
        );
        const typesSrc = readFileSync(join(root, 'src', 'types.ts'), 'utf8');
        check(
          'butterfly draws BOTH sets and drops the one the sim says is down',
          /^\s*butterflyTank: boolean;$/m.test(typesSrc) &&
            robotsCode.includes("if (dt === 'butterfly')") &&
            robotsCode.includes('r.butterflyTank ? 0 : BB_BUTTERFLY_LIFT'),
        );
        // and none of the five is left sharing another's drawing
        for (const dt of ['mecanum', 'tank', 'swerve', 'xdrive', 'butterfly'] as const) {
          check(`buildWheels branches on ${dt}`, new RegExp(`'${dt}'`).test(robotsCode), dt);
        }
      }

      // ═══════════════════════════════════════════════════════════════════════════════════════
      // THE WHEELS ARE THE REAL PARTS (owner, 2026-09-21: "Make the wheels be rendered
      // accurately. Gobilda 104mm gripforce mecanum wheel, gobilda omni wheel"; then "it makes no
      // sense for the wheel to have slant patterns" / "which is how it is right now")
      // ═══════════════════════════════════════════════════════════════════════════════════════
      //
      // Almost everything here is MEASURED off built geometry rather than grepped, because every
      // claim in the request is about a SHAPE: eleven rollers, at 45°, handed so the four form an
      // X, and nothing slanted anywhere else. A grep can see the constant `11`; it cannot see a
      // wheel whose rollers all lean the same way.
      {
        const DRIVETRAINS = ['mecanum', 'tank', 'swerve', 'xdrive', 'butterfly'] as const;
        const specFor = (dt: (typeof DRIVETRAINS)[number], extra: Record<string, unknown> = {}): RobotSpec =>
          bbCoerceSpec({ ...BB_DEFAULT_SPEC, drivetrain: dt, ...extra } as never);
        /** every world-space triangle of a subtree, as flat triples. */
        const worldVerts = (o: THREE.Object3D): THREE.Vector3[] => {
          o.updateMatrixWorld(true);
          const out: THREE.Vector3[] = [];
          o.traverse((n) => {
            const m = n as THREE.Mesh;
            if (!m.isMesh || !m.geometry) return;
            const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
            if (!pos) return;
            for (let i = 0; i < pos.count; i++) {
              out.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld));
            }
          });
          return out;
        };
        const triCount = (o: THREE.Object3D): number => {
          let n = 0;
          o.traverse((c) => {
            const m = c as THREE.Mesh;
            if (!m.isMesh || !m.geometry) return;
            const idx = m.geometry.getIndex();
            n += (idx ? idx.count : (m.geometry.getAttribute('position')?.count ?? 0)) / 3;
          });
          return Math.round(n);
        };

        // ── (1) THE CATALOGUE. Each number here is PUBLISHED by the manufacturer and cited at
        // the constant that carries it; this is the check that the model still IS that part.
        {
          check(
            'mecanum: the drawn wheel is Ø104 mm — goBILDA’s GripForce mecanum, and C.WHEEL_DIAMETER_MM',
            Math.abs(BB_WHEEL_PARTS.mecanum.r * 2 * 25.4 - 104) < 1e-9 &&
              Math.abs(BB_WHEEL_PARTS.mecanum.r * 2 - C.WHEEL_DIAMETER_MM / 25.4) < 1e-9,
            `${(BB_WHEEL_PARTS.mecanum.r * 2 * 25.4).toFixed(3)} mm vs C.WHEEL_DIAMETER_MM ${C.WHEEL_DIAMETER_MM}`,
          );
          check(
            '...with ELEVEN rollers, which is the one roller count goBILDA publishes',
            BB_WHEEL_PARTS.mecanum.rollers === 11 && BB_WHEEL_PARTS.mecanum.rows === 1,
            `${BB_WHEEL_PARTS.mecanum.rollers} × ${BB_WHEEL_PARTS.mecanum.rows} row`,
          );
          check(
            'omni: Ø96 mm — the LARGEST omni goBILDA sells, so an X-drive is honestly smaller than a mecanum',
            Math.abs(BB_WHEEL_PARTS.omni.r * 2 * 25.4 - 96) < 1e-9 && BB_WHEEL_PARTS.omni.r < BB_WHEEL_PARTS.mecanum.r,
            `${(BB_WHEEL_PARTS.omni.r * 2 * 25.4).toFixed(3)} mm`,
          );
          check(
            '...in TWO rows, which is what the published offset core (8 mm one side, 12 mm the other) means',
            BB_WHEEL_PARTS.omni.rows === 2 && BB_WHEEL_PARTS.omni.rollers > 0,
            `${BB_WHEEL_PARTS.omni.rows} rows × ${BB_WHEEL_PARTS.omni.rollers}`,
          );
          check(
            'traction: Ø96 mm and Ø72 mm Hogbacks, the two sizes the drivetrain and the pod need',
            Math.abs(BB_WHEEL_PARTS.traction.r * 2 * 25.4 - 96) < 1e-9 &&
              Math.abs(BB_WHEEL_PARTS.podTraction.r * 2 * 25.4 - 72) < 1e-9,
            `${(BB_WHEEL_PARTS.traction.r * 2 * 25.4).toFixed(1)} / ${(BB_WHEEL_PARTS.podTraction.r * 2 * 25.4).toFixed(1)} mm`,
          );
          // ⚠️ THE DERIVED WIDTH, RE-DERIVED. goBILDA publishes no mecanum width, and 48 mm is the
          // figure at which the eleven rollers' circumferential projections overlap by ~1.7×.
          // Under 1.0 the wheel has a gap between rollers and drops into it once a revolution —
          // which is the thing this constant exists to avoid, so the bound is checked, not the
          // number.
          {
            const p = BB_WHEEL_PARTS.mecanum;
            const rho = p.r - p.rollerR;
            const overlap = (p.rollerL * Math.sin(p.rollerAngle)) / ((2 * Math.PI * rho) / p.rollers);
            check(
              'mecanum: the rollers OVERLAP in azimuth (so the wheel never rolls into a gap)',
              overlap > 1.2 && overlap < 2.4,
              `${overlap.toFixed(2)}× the pitch`,
            );
            // ...and they still do not interpenetrate: two parallel 45° rollers a chord apart sit
            // `chord·cos45` apart measured PERPENDICULAR to their own axes.
            const perp = 2 * rho * Math.sin(Math.PI / p.rollers) * Math.cos(p.rollerAngle);
            check(
              'mecanum: ...and neighbouring rollers still clear each other',
              2 * p.rollerR < perp - 1e-9,
              `2R ${(2 * p.rollerR).toFixed(3)} vs ${perp.toFixed(3)} apart (gap ${(perp - 2 * p.rollerR).toFixed(3)})`,
            );
          }
        }

        // ── (2) NO PAINTED SLANT ANYWHERE, AT ANY TIER. This is the owner's second message, and
        // it is two claims: the stripe TEXTURE is gone, and nothing that is not a mecanum roller
        // is drawn at an angle to its own axle.
        {
          check(
            'the roller-stripe CanvasTexture is GONE from the scene, not merely unused',
            !/getRollerTexture|getRollerMat|ROLLER_TEX_CACHE|ROLLER_MAT_CACHE/.test(robotsCode),
          );
          // ⚠️ `buildWheels`, NOT `buildRobotGroup`: this lane is DOM-free and the robot SIGN's
          // texture is a real canvas. That the wheels can be built here at all is itself the
          // headline — under the stripe texture, `buildWheels` called `document.createElement` for
          // three of the five drivetrains and could not be exercised in this lane.
          check(
            '...and no wheel material carries a map at all (a texture cannot come back in by another door)',
            (() => {
              for (const dt of DRIVETRAINS) {
                for (const detail of ['low', 'high'] as const) {
                  const w = buildWheels(specFor(dt), undefined, detail);
                  let bad = false;
                  for (const n of w.nodes) {
                    n.traverse((c) => {
                      const m = (c as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
                      if (m && m.map) bad = true;
                    });
                    disposeRobotGroup(n as THREE.Group);
                  }
                  if (bad) return false;
                }
              }
              return true;
            })(),
          );
          // THE ANGLE ITSELF. A roller is a lathe about its own axis, so its axis is the direction
          // its vertex cloud is LONGEST in — measured by the principal axis of the covariance of
          // one roller's vertices, which needs no knowledge of how it was built.
          for (const kind of ['omni', 'traction', 'podTraction'] as const) {
            const w = buildDriveWheel(kind, 'high');
            const rollers = w.getObjectByName('bb-wheel-rollers');
            const vs = worldVerts(w);
            // the wheel's axle is local +y; nothing on a non-mecanum may lean off it by 45°
            const leaning = rollers
              ? (() => {
                  // for an omni every roller is tangential, i.e. its axis has NO y component at
                  // all: so no vertex pair within one roller may be separated mostly along y
                  const p = BB_WHEEL_PARTS[kind];
                  const ys = worldVerts(rollers).map((v) => v.y);
                  const rowSpread = Math.max(...ys) - Math.min(...ys);
                  // two rows of barrels, each at most `2·rollerR` tall in y — a 45° lean would
                  // make a single roller `rollerL·cos45` = far more than that
                  return rowSpread > p.w + 1e-6;
                })()
              : false;
            check(`${kind}: nothing on this wheel leans off the axle (no 45° anywhere)`, !leaning);
            check(
              `${kind}: ...and it stays inside its own published diameter`,
              Math.max(...vs.map((v) => Math.hypot(v.x, v.z))) <= BB_WHEEL_PARTS[kind].r + 1e-6,
              `${Math.max(...vs.map((v) => Math.hypot(v.x, v.z))).toFixed(4)} vs ${BB_WHEEL_PARTS[kind].r.toFixed(4)}`,
            );
            disposeRobotGroup(w);
          }
          check(
            'a traction wheel has a TREAD and no rollers; a roller wheel has rollers and no tread band',
            !!buildDriveWheel('traction', 'high').getObjectByName('bb-wheel-tread') &&
              !buildDriveWheel('traction', 'high').getObjectByName('bb-wheel-rollers') &&
              !!buildDriveWheel('mecanum', 'high').getObjectByName('bb-wheel-rollers') &&
              !buildDriveWheel('mecanum', 'high').getObjectByName('bb-wheel-tread'),
          );
        }

        // ── (3) HANDEDNESS: THE X PATTERN, MEASURED, ON EVERY BUILD THE BUILDER ALLOWS ────────
        //
        // AndyMark, on the equivalent part: "right wheels at the FRONT RIGHT and the REAR LEFT
        // position, while the 'left' wheel would be in the FRONT LEFT and REAR RIGHT." REV: the
        // diagonals the rollers make "should form an 'X' … viewed from above". So: take the
        // TOPMOST roller of each corner wheel (the only one a top-down camera sees), read its axis
        // direction in the chassis plane, and assert the four of them make that X.
        //
        // ⚠️ THE FAILURE THIS CATCHES IS THE CLASSIC ONE — four wheels built the same way, which
        // is a picture of a robot that physically cannot strafe. It passes with all four parallel
        // if you only ever check one wheel, which is why every assertion below is about a PAIR.
        {
          /**
           * THE TOPMOST ROLLER'S AXIS of one built wheel, in the chassis plane, normalized.
           *
           * ⚠️ **ISOLATING ONE ROLLER CANNOT BE DONE BY AZIMUTH OR BY A SLAB OF z, AND BOTH WERE
           * TRIED.** A mecanum roller is 2.36 in long at 45°, so it spans ±27.5° of azimuth while
           * the pitch is only 32.7° — the rollers OVERLAP in azimuth, by design (that overlap is
           * what keeps the wheel in contact). And a slab near the crown clips the barrel down to a
           * nearly circular cap whose principal axis is ill-conditioned, while still catching the
           * tops of both neighbours: measured, that read the front-left wheel's roller at
           * (0.439, 0.898) instead of (0.707, 0.707) and put the two hands 52° apart.
           *
           * What DOES isolate them is the buffer: `rollerGeometries` merges N identical lathes in
           * order, so roller `i` is a contiguous, equal-length run of the merged position
           * attribute. Asserted rather than assumed — an uneven split means the wheel stopped
           * being N copies of one barrel and this measurement no longer means what it says.
           */
          const topRollerDir = (wheel: THREE.Object3D): { x: number; y: number } | null => {
            const rollers = wheel.getObjectByName('bb-wheel-rollers') as THREE.Mesh | null;
            if (!rollers) return null;
            const vs = worldVerts(rollers);
            const part = BB_WHEEL_PARTS.mecanum;
            const n = part.rollers * part.rows;
            if (vs.length === 0 || vs.length % n !== 0) return null;
            const per = vs.length / n;
            let best: THREE.Vector3[] | null = null;
            let bestZ = -Infinity;
            for (let i = 0; i < n; i++) {
              const chunk = vs.slice(i * per, (i + 1) * per);
              const mz = chunk.reduce((a, v) => a + v.z, 0) / per;
              if (mz > bestZ) {
                bestZ = mz;
                best = chunk;
              }
            }
            if (!best) return null;
            const cx = best.reduce((a, v) => a + v.x, 0) / per;
            const cy = best.reduce((a, v) => a + v.y, 0) / per;
            // principal axis of the 2×2 covariance, in closed form
            let sxx = 0;
            let syy = 0;
            let sxy = 0;
            for (const v of best) {
              sxx += (v.x - cx) ** 2;
              syy += (v.y - cy) ** 2;
              sxy += (v.x - cx) * (v.y - cy);
            }
            const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy);
            return { x: Math.cos(theta), y: Math.sin(theta) };
          };
          const parallel = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
            Math.abs(a.x * b.x + a.y * b.y);

          for (const dt of ['mecanum', 'butterfly'] as const) {
            // EVERY intake mount the builder allows, because the mount changes the footprint and
            // the end plates and was the thing most likely to reorder the corner loop
            for (const mount of ['front', 'back', 'frontback', 'left', 'right'] as const) {
              const spec = specFor(dt, { bbMech: { ...BB_DEFAULT_SPEC.bbMech, intakeMount: mount } });
              const wheels = buildWheels(spec, undefined, 'high');
              const hl = spec.length / 2;
              // the four CORNER wheels: for butterfly the `spin` list also holds the inboard
              // traction twins, which have no rollers and are skipped by `topRollerDir`
              const corners = wheels.spin
                .map((w) => w.node)
                .filter((n) => topRollerDir(n) !== null);
              const tag = `${dt}/${mount}`;
              check(`X-pattern/${tag}: four handed wheels were built`, corners.length === 4, String(corners.length));
              if (corners.length !== 4) continue;
              // index them by quadrant rather than by loop order, so this cannot be fooled by the
              // order `axleXs` happens to yield
              const at = (sx: number, sy: number): THREE.Object3D | undefined =>
                corners.find((n) => Math.sign(n.position.x || 1) === sx && Math.sign(n.position.y) === sy);
              const fl = at(1, 1);
              const fr = at(1, -1);
              const bl = at(-1, 1);
              const br = at(-1, -1);
              check(`X-pattern/${tag}: one wheel per quadrant`, !!fl && !!fr && !!bl && !!br);
              if (!fl || !fr || !bl || !br) continue;
              const dFL = topRollerDir(fl)!;
              const dFR = topRollerDir(fr)!;
              const dBL = topRollerDir(bl)!;
              const dBR = topRollerDir(br)!;
              check(
                `X-pattern/${tag}: FRONT-LEFT and REAR-RIGHT carry the same hand`,
                parallel(dFL, dBR) > 0.999,
                `${parallel(dFL, dBR).toFixed(4)}`,
              );
              check(
                `X-pattern/${tag}: FRONT-RIGHT and REAR-LEFT carry the same hand`,
                parallel(dFR, dBL) > 0.999,
                `${parallel(dFR, dBL).toFixed(4)}`,
              );
              check(
                `X-pattern/${tag}: ...and the two hands are PERPENDICULAR — the X, not four of one`,
                parallel(dFL, dFR) < 0.001,
                `${parallel(dFL, dFR).toFixed(4)}`,
              );
              check(
                `X-pattern/${tag}: the front-left wheel's top roller lies on the y = x diagonal`,
                Math.abs(Math.abs(dFL.x) - Math.SQRT1_2) < 0.02 && Math.abs(dFL.x * dFL.y) > 0.49,
                `(${dFL.x.toFixed(3)}, ${dFL.y.toFixed(3)})`,
              );
              // and it is the same predicate the 2D sprite hatches by, so the two views agree
              check(
                `X-pattern/${tag}: the 3D hand is the 2D sprite's own expression`,
                robotsCode.includes('const hand: 1 | -1 = x * sy >= 0 ? 1 : -1;') &&
                  readFileSync(join(root, 'src', 'games', 'biobuzz', 'parts.ts'), 'utf8').includes(
                    'const s = px * py >= 0 ? 1 : -1;',
                  ),
              );
              for (const n of wheels.nodes) disposeRobotGroup(n as THREE.Group);
              void hl;
            }
          }
        }

        // ── (4) NOTHING POKES OUT OF THE CHASSIS. The owner had the top plate made full-footprint
        // and the corner plates added to hide the wheels on 2026-09-20/21; a wheel that grew
        // 0.094 in in the radius and 0.39 in in the width must still be under both.
        {
          const deckUnder = BB_DECK_Z - 0.26;
          for (const dt of DRIVETRAINS) {
            const spec = specFor(dt);
            const wheels = buildWheels(spec, undefined, 'high');
            const hl = spec.length / 2;
            const hw = spec.width / 2;
            let maxZ = -Infinity;
            let minZ = Infinity;
            let outX = 0;
            let outY = 0;
            for (const n of wheels.nodes) {
              for (const v of worldVerts(n)) {
                maxZ = Math.max(maxZ, v.z);
                minZ = Math.min(minZ, v.z);
                outX = Math.max(outX, Math.abs(v.x) - hl);
                outY = Math.max(outY, Math.abs(v.y) - hw);
              }
            }
            check(`fit/${dt}: the drivetrain has geometry to measure`, Number.isFinite(maxZ), `${maxZ.toFixed(3)}`);
            check(
              `fit/${dt}: nothing on a wheel crosses the frame line in x or y`,
              outX <= 1e-6 && outY <= 1e-6,
              `x +${outX.toFixed(4)}, y +${outY.toFixed(4)}`,
            );
            check(
              `fit/${dt}: no wheel reaches the DECK's underside (it would poke through the top plate)`,
              maxZ <= deckUnder + 1e-6,
              `${maxZ.toFixed(3)} vs ${deckUnder.toFixed(3)}`,
            );
            check(`fit/${dt}: and nothing is below the floor`, minZ >= -1e-6, `${minZ.toFixed(4)}`);
            // the LIFTED butterfly set is the case that nearly broke this: a 0.6-in lift under a
            // 104 mm wheel puts its crown through the lid
            if (dt === 'butterfly') {
              // the lift is derived against this very ceiling (`BB_BUTTERFLY_LIFT`), so re-derive
              // it here rather than reading it: a typed 0.6 under a 104 mm wheel is 4.694 through
              // a lid at 4.34, and that is exactly the regression this guards
              const lift = Math.min(0.6, deckUnder - 2 * BB_WHEEL_PARTS.mecanum.r);
              check(
                'fit/butterfly: a LIFTED mecanum set still clears the deck',
                lift > 0 && 2 * BB_WHEEL_PARTS.mecanum.r + lift <= deckUnder + 1e-9,
                `lift ${lift.toFixed(3)} → crown ${(2 * BB_WHEEL_PARTS.mecanum.r + lift).toFixed(3)} vs ${deckUnder.toFixed(3)}`,
              );
              check(
                'fit/butterfly: ...and the lift is DERIVED from the deck, not typed',
                robotsCode.includes('const BB_BUTTERFLY_LIFT = Math.min(0.6, BB_DECK_Z - 0.26 - 2 * BB_MECANUM.r);'),
              );
            }
            for (const n of wheels.nodes) disposeRobotGroup(n as THREE.Group);
          }
        }

        // ── (5) THE TIERS. The rule is that a tier changes the TESSELLATION and nothing else, so
        // both halves are asserted: the triangle count really does drop, and the machine really
        // does not change.
        {
          const budget: Record<string, [number, number]> = {
            // kind: [low ceiling, high ceiling] triangles per wheel
            mecanum: [700, 3600],
            omni: [1000, 4200],
            traction: [500, 2600],
            podTraction: [500, 2600],
          };
          for (const kind of ['mecanum', 'omni', 'traction', 'podTraction'] as const) {
            const lo = buildDriveWheel(kind, 'low');
            const hi = buildDriveWheel(kind, 'high');
            const nLo = triCount(lo);
            const nHi = triCount(hi);
            check(`tier/${kind}: LOW is inside its triangle budget`, nLo <= budget[kind][0], `${nLo} tris`);
            check(`tier/${kind}: HIGH is inside its triangle budget`, nHi <= budget[kind][1], `${nHi} tris`);
            check(`tier/${kind}: LOW is genuinely cheaper than HIGH`, nLo < nHi * 0.6, `${nLo} vs ${nHi}`);
            // ⚠️ AND THE SHAPE IS THE SAME MACHINE. The outer diameter, the roller count and the
            // roller angle are the part, not the budget — a tier may not quietly drop rollers.
            const rad = (o: THREE.Object3D): number =>
              Math.max(...worldVerts(o).map((v) => Math.hypot(v.x, v.z)));
            check(
              `tier/${kind}: LOW and HIGH are the same wheel — same outer radius, to a tessellation chord`,
              Math.abs(rad(lo) - rad(hi)) < 0.12,
              `${rad(lo).toFixed(3)} vs ${rad(hi).toFixed(3)}`,
            );
            disposeRobotGroup(lo);
            disposeRobotGroup(hi);
          }
          // a LOW mecanum still has eleven real rollers, which is the whole claim of "simplified,
          // not different": measure them as separated vertex clusters in azimuth
          {
            const lo = buildDriveWheel('mecanum', 'low');
            const rollers = lo.getObjectByName('bb-wheel-rollers');
            const azim = new Set(
              worldVerts(rollers!).map((v) => Math.round((Math.atan2(v.z, v.x) * 11) / (Math.PI * 2))),
            );
            check(
              'tier/mecanum: a LOW wheel still carries eleven separate rollers',
              azim.size >= 11,
              `${azim.size} azimuth buckets`,
            );
            disposeRobotGroup(lo);
          }
          // ...and the tier mapping itself: Low+Medium cheap, High+Ultra full, and `meshDetail`
          // honoured wherever it is set by hand
          check(
            'tier/map: Low and Medium take the cheap wheel, High, Ultra and Extreme the full one',
            bbWheelDetail(GFX_PRESETS.low, 'low') === 'low' &&
              bbWheelDetail(GFX_PRESETS.medium, 'medium') === 'low' &&
              bbWheelDetail(GFX_PRESETS.high, 'high') === 'high' &&
              bbWheelDetail(GFX_PRESETS.ultra, 'ultra') === 'high' &&
              bbWheelDetail(GFX_PRESETS.extreme, 'extreme') === 'high',
          );
          check(
            'tier/map: a hand-set meshDetail of `low` is honoured on any column',
            bbWheelDetail({ meshDetail: 'low' }, 'ultra') === 'low',
          );
          check(
            'tier/map: ...and NO seventeenth graphics setting was added for this',
            !/wheelDetail\s*:/.test(readFileSync(join(root, 'src', 'games', 'biobuzz', 'graphics', 'settings.ts'), 'utf8')),
          );
          check(
            'tier/map: the scene pushes it at the robots on every settings change',
            readFileSync(join(root, 'src', 'games', 'biobuzz', 'scene', 'renderScene.ts'), 'utf8').includes(
              'this.robots.wheelDetail = bbWheelDetail(s, this.tier);',
            ),
          );
        }

        // ── (6) THE POSE HANDLES SURVIVED. Swerve steer, butterfly drop and the new wheel roll
        // are all `userData` contracts the per-frame sync reads; a rebuild that dropped one would
        // freeze a drivetrain silently.
        {
          // ⚠️ AGAIN `buildWheels` AND A SOURCE LINE, NOT `buildRobotGroup` — the robot SIGN is a
          // canvas texture and this lane has no DOM. `buildWheels` produces the three lists; the
          // grep is the one step this cannot build, that `buildRobotGroup` publishes them under
          // the names the sync reads.
          for (const ud of ['swervePods', 'butterflySets', 'spinWheels'] as const) {
            check(
              `handles: buildRobotGroup still publishes userData.${ud}`,
              robotsCode.includes(`group.userData.${ud} = `),
            );
          }
          for (const dt of DRIVETRAINS) {
            const w = buildWheels(specFor(dt), undefined, 'high');
            check(
              `handles/${dt}: every wheel is published with its OWN rolling radius`,
              w.spin.length > 0 && w.spin.every((s) => s.r > 0.5 && s.r <= BB_WHEEL_PARTS.mecanum.r + 1e-9),
              `${w.spin.length} wheels`,
            );
            if (dt === 'swerve') {
              check('handles/swerve: four pods, in corner order', w.pods.length === 4);
              check('handles/swerve: ...and each pod’s wheel is in the spin list', w.spin.length === 4);
            }
            if (dt === 'butterfly') {
              // four corner mecanums, and a traction set of one or two a side: two only where both
              // fit (the pair used to overlap almost completely on every chassis under ~18.4 in)
              check('handles/butterfly: both sets are published — four mecanums, and a traction wheel on each side',
                w.roller.length === 4 && (w.traction.length === 2 || w.traction.length === 4), `${w.roller.length} / ${w.traction.length}`);
              check(
                'handles/butterfly: ...each with its OWN grounded height (two different parts)',
                (Math.abs(w.traction[0].z - BB_WHEEL_PARTS.traction.r) < 1e-9 || Math.abs(w.traction[0].z - BB_WHEEL_PARTS.podTraction.r) < 1e-9) &&
                  Math.abs(w.roller[0].z - BB_WHEEL_PARTS.mecanum.r) < 1e-9,
                `${w.traction[0].z.toFixed(3)} / ${w.roller[0].z.toFixed(3)}`,
              );
              // NO TWO WHEELS ON ONE SIDE OVERLAP along the channel (the length check the old fixed
              // offset failed): each wheel's x-span, radius about its centre
              let worst = Infinity;
              for (const sy of [1, -1]) {
                const side = [...w.traction.map((t) => ({ n: t.node, r: t.z })), ...w.roller.map((t) => ({ n: t.node, r: t.z }))]
                  .filter((q) => Math.sign(q.n.position.y) === sy)
                  .sort((p, q) => p.n.position.x - q.n.position.x);
                for (let i = 1; i < side.length; i++) worst = Math.min(worst, side[i].n.position.x - side[i].r - (side[i - 1].n.position.x + side[i - 1].r));
              }
              check('handles/butterfly: ...and no two wheels on a side overlap along the channel', worst >= 0.1, `tightest gap ${worst.toFixed(3)} in`);
            }
            if (dt === 'tank') {
              check('handles/tank: six wheels turn, not four', w.spin.length === 6, `${w.spin.length}`);
            }
            for (const n of w.nodes) disposeRobotGroup(n as THREE.Group);
          }
          // ⚠️ THE ROLL HAS TO HAPPEN INSIDE THE X-DRIVE'S CANT, or a canted wheel spins about the
          // wrong axis and reads as a skid. A `THREE.Euler` defaults to `XYZ`, which applies `z`
          // first; `ZYX` is what puts the roll under it.
          check(
            'spin: a drive wheel rotates ZYX, so an X-drive’s roll stays inside its 45° cant',
            buildDriveWheel('omni', 'high').rotation.order === 'ZYX' &&
              robotsCode.includes("g.rotation.order = 'ZYX';"),
          );
          check(
            'spin: the roll is driven off the sim’s own velocity, at each wheel’s own mount and radius, forward positive',
            robotsCode.includes('w.node.rotation.y += (wheelRollSpeed(w.mount,') && !robotsCode.includes('w.node.rotation.y -='),
          );
          // ⚠️ WHICH WAY THEY TURN IS MEASURED ON THE BUILT NODES, IN WORLD COORDINATES, no axis convention
          // in it. A wheel that rolls has its lowest rim point at rest ALONG ITS GRIP: a plain, omni or canted
          // wheel along its tread, a mecanum perpendicular to the roller that is on the floor. A wheel drawn
          // backwards moves that point at twice the ground speed (it was, on every standard wheel, until
          // 2026-12-03). The same walk covers a strafe, and a spin turn, where the two sides turn opposite ways.
          {
            const h = 1e-5;
            const rolling = (dt: (typeof DRIVETRAINS)[number], vx: number, vy: number, om: number, tangentSteer: boolean) => {
              const w = buildWheels(specFor(dt), undefined, 'high');
              const root = new THREE.Group();
              for (const n of w.nodes) root.add(n);
              const steer = w.pods.map((pod) => (tangentSteer ? Math.atan2(pod.position.x, -pod.position.y) : 0));
              w.pods.forEach((pod, i) => { pod.rotation.z = steer[i]; });
              root.updateMatrixWorld(true);
              let worst = 0;
              let moved = 0;
              const speeds: { x: number; y: number; sp: number }[] = [];
              for (const s of w.spin) {
                const sp = wheelRollSpeed(s.mount, vx, vy, om, s.mount.corner >= 0 ? steer[s.mount.corner] : 0);
                const local = new THREE.Vector3(0, 0, -s.r);
                const p0 = local.clone();
                s.node.localToWorld(p0);
                const axleW = new THREE.Vector3(0, 1, 0).transformDirection(s.node.matrixWorld);
                const tread = new THREE.Vector3().crossVectors(axleW, new THREE.Vector3(0, 0, 1)).normalize();
                const grip = s.mount.hand === 0
                  ? tread
                  // the roller on the floor: axis (cos α) y - hand (sin α) t, with t = +x at the bottom
                  : new THREE.Vector3(-s.mount.hand * Math.sin(s.mount.rollerAngle), Math.cos(s.mount.rollerAngle), 0).transformDirection(s.node.matrixWorld);
                const ctr0 = new THREE.Vector3().setFromMatrixPosition(s.node.matrixWorld);
                s.node.rotation.y += (sp / s.r) * h;
                root.position.set(vx * h, vy * h, 0);
                root.rotation.z = om * h;
                root.updateMatrixWorld(true);
                const p1 = local.clone();
                s.node.localToWorld(p1);
                const v = p1.sub(p0).multiplyScalar(1 / h);
                const ctr1 = new THREE.Vector3().setFromMatrixPosition(s.node.matrixWorld);
                const pv = ctr1.sub(ctr0).multiplyScalar(1 / h);
                worst = Math.max(worst, Math.abs(v.x * grip.x + v.y * grip.y));
                moved = Math.max(moved, Math.hypot(pv.x, pv.y));
                // restore for the next wheel (they share `root`)
                s.node.rotation.y -= (sp / s.r) * h;
                root.position.set(0, 0, 0);
                root.rotation.z = 0;
                root.updateMatrixWorld(true);
                speeds.push({ x: ctr0.x, y: ctr0.y, sp });
              }
              for (const n of w.nodes) disposeRobotGroup(n as THREE.Group);
              return { worst, moved, speeds };
            };
            const tol = (m: number): number => Math.max(0.05, 0.003 * m);
            for (const dt of DRIVETRAINS) {
              const cases: [string, number, number, number, boolean][] = [['drives forward', 60, 0, 0, false], ['strafes', 0, 40, 0, false], ['turns in place', 0, 0, 2, true]];
              for (const [what, vx, vy, om, tan] of cases) {
                const r = rolling(dt, vx, vy, om, tan);
                check(`wheels/${dt}: every wheel rolls (its grip point is at rest) when the robot ${what}`, r.worst <= tol(r.moved), `worst ${r.worst.toFixed(3)} in/s of ${r.moved.toFixed(1)}`);
              }
              const fwd = rolling(dt, 60, 0, 0, false).speeds;
              check(`wheels/${dt}: driving forward turns every wheel forward`, fwd.every((q) => q.sp > 1), fwd.map((q) => q.sp.toFixed(0)).join(','));
              if (dt === 'tank' || dt === 'mecanum') {
                const spin = rolling(dt, 0, 0, 2, false).speeds;
                check(`wheels/${dt}: a spin turn turns the two sides opposite ways`, spin.every((q) => Math.sign(q.sp) === -Math.sign(q.y)) && spin.some((q) => Math.abs(q.sp) > 1), spin.map((q) => `${q.y.toFixed(0)}:${q.sp.toFixed(0)}`).join(' '));
              }
              if (dt === 'mecanum') {
                const st = rolling(dt, 0, 40, 0, false).speeds;
                check('wheels/mecanum: a strafe turns the two diagonals opposite ways, at the strafe speed', st.every((q) => Math.abs(Math.abs(q.sp) - 40) < 0.5 && Math.sign(q.sp) === -Math.sign(q.x * q.y)), st.map((q) => q.sp.toFixed(0)).join(' '));
              }
            }
          }
          check(
            'spin: and `effects: minimal` stops it (the §4.4 row that had nothing behind it)',
            robotsCode.includes('if (wheelSpin)') &&
              readFileSync(join(root, 'src', 'games', 'biobuzz', 'scene', 'renderScene.ts'), 'utf8').includes(
                "this.robots.wheelSpin = s.effects !== 'minimal';",
              ),
          );
        }
      }

      // ── #14: THE INTAKE REACHES THE SIM'S OWN FOOTPRINT ─────────────────────────────────
      // Read from `bbMouths`, never a literal and never a copy of the reach constant: Lane D may
      // lengthen the reach and the model has to follow it without an edit here.
      check(
        'the 3D intake is built from bbMouths/bbMouthFrame, the capture rects themselves',
        robotsCode.includes('for (const m of bbMouths(spec))') && robotsCode.includes('bbMouthFrame(m, hl, hw)'),
      );
      check(
        '...and renderRobots names no intake constant of its own',
        !/INTAKE_PRESETS/.test(robotsCode) && !/\.reach/.test(robotsCode),
      );
      // ARITHMETIC, not a grep: for every mount, the mouth the model is built in reaches exactly
      // the collision extent of that edge, and reaches PAST the frame — which is the complaint.
      {
        const mk = (over: Partial<RobotSpec>): RobotSpec => bbCoerceSpec({ ...BB_DEFAULT_SPEC, ...over } as RobotSpec);
        for (const mount of ['front', 'back', 'side', 'frontback'] as const) {
          const spec = mk({ intakeMount: mount });
          const fx = bbFootprint(spec);
          const hl = spec.length / 2;
          const hw = spec.width / 2;
          for (const m of bbMouths(spec)) {
            const outer =
              m.edge === 'front' ? m.x1 : m.edge === 'back' ? -m.x0 : m.edge === 'left' ? m.y1 : -m.y0;
            const want = m.edge === 'front' ? fx.front : m.edge === 'back' ? fx.rear : fx.half;
            const frame = m.edge === 'front' || m.edge === 'back' ? hl : hw;
            check(
              `intake ${mount}/${m.edge}: the drawn mouth reaches the collision extent`,
              Math.abs(outer - want) < 1e-9,
              `${outer.toFixed(3)} vs ${want.toFixed(3)}`,
            );
            check(
              `intake ${mount}/${m.edge}: and it reaches PAST the frame (else nothing sticks out)`,
              outer - frame > 1,
              `${(outer - frame).toFixed(3)} in`,
            );
          }
        }
      }
      // the 2D sprite is built from the same rects and puts its outer roller just inside the tip,
      // so the two views cannot under-draw the reach differently
      const spriteSrc = readFileSync(join(BIOBUZZ_DIR, 'drawRobot.ts'), 'utf8');
      check(
        'the 2D sprite draws the same mouths, out to the same tip',
        spriteSrc.includes('for (const m of bbMouths(r.spec))') && spriteSrc.includes('const outer = d - 0.95;'),
      );
      check('the muzzle height both renderers use is the sim’s release height', BB_LAUNCH_Z0 > 0 && robotsCode.includes('BB_LAUNCH_Z0'));

      /**
       * ── 2026-09-19 OWNER: THE FRONT BRACE ────────────────────────────────────────────────
       * *"The intake plates stick out further than the intake rollers so the hitboxes are
       * weird... add a bracing across the two intake plates in the front"*, and then *"let's do
       * a bracing in the front then, to make the collision hitbox a long rectangle across in the
       * front"*. The solve's half is `chassis3dPocketShapes`; this is the PICTURE's half, and
       * the two must say the same thing: a bar the full mouth width, ending on the tip line, its
       * underside one NECTAR diameter up so an element still passes under into the mouth.
       *
       * Measured on the built GROUP, not grepped: every vertex of every intake node, in the
       * mouth's own frame, against the tip line. A plate that grows back past the roller, or a
       * brace that slips down into the element's path, fails here.
       */
      {
        const mk = (over: Partial<RobotSpec>): RobotSpec => bbCoerceSpec({ ...BB_DEFAULT_SPEC, ...over } as RobotSpec);
        for (const mount of ['front', 'back', 'side', 'frontback'] as const) {
          for (const chainIntake of ['sloped', 'vector', 'triangle'] as const) {
            const spec = mk({ intakeMount: mount, chainIntake } as Partial<RobotSpec>);
            const group = new THREE.Group();
            for (const n of buildIntake(spec).nodes) group.add(n);
            group.updateMatrixWorld(true);
            const hl = spec.length / 2;
            const hw = spec.width / 2;
            for (const m of bbMouths(spec)) {
              const f = bbMouthFrame(m, hl, hw);
              const node = group.getObjectByName(`robot:intake:${m.edge}`);
              const brace = group.getObjectByName(`robot:intake:brace:${m.edge}`);
              if (!node || !brace) {
                check(`intake ${mount}/${chainIntake}/${m.edge}: the front brace exists`, false, 'no node');
                continue;
              }
              /**
               * every vertex, carried into the MOUTH's own frame (+x OUTWARD from its origin).
               * ⚠️ The tolerance is 0.06 in and it is MEASURED, not chosen: the arm's DIAGONAL
               * member is a rotated box, so half its 0.34-in thickness projects 0.0496 in past
               * the line its centre ends on. That predates this pass and is a rotated member's
               * corner, not a plate reaching past the roller — which is what the check is for.
               */
              const OVERHANG = 0.06;
              const along = (o: THREE.Object3D): number => {
                let best = -Infinity;
                const v = new THREE.Vector3();
                o.traverse((n) => {
                  const g3 = (n as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
                  const pos = g3?.getAttribute?.('position');
                  if (!pos) return;
                  for (let i = 0; i < pos.count; i++) {
                    v.fromBufferAttribute(pos as THREE.BufferAttribute, i).applyMatrix4(n.matrixWorld);
                    best = Math.max(best, (v.x - f.ox) * Math.cos(f.rot) + (v.y - f.oy) * Math.sin(f.rot));
                  }
                });
                return best;
              };
              const outer = along(node);
              const braceOut = along(brace);
              const bb = new THREE.Box3().setFromObject(brace);
              const span = m.edge === 'front' || m.edge === 'back' ? bb.max.y - bb.min.y : bb.max.x - bb.min.x;
              check(
                `intake ${mount}/${chainIntake}/${m.edge}: nothing drawn reaches past the collision tip`,
                outer <= f.depth + OVERHANG,
                `outermost vertex ${outer.toFixed(4)} vs tip ${f.depth.toFixed(4)}`,
              );
              check(
                `intake ${mount}/${chainIntake}/${m.edge}: the front brace spans the mouth and ends on the tip`,
                span > f.half * 2 - 1.5 && Math.abs(braceOut - f.depth) < 1e-6,
                `span ${span.toFixed(2)} of ${(f.half * 2).toFixed(2)}, brace face ${braceOut.toFixed(4)} vs tip ${f.depth.toFixed(4)}`,
              );
              check(
                `intake ${mount}/${chainIntake}/${m.edge}: an element still passes under the brace`,
                bb.min.z >= 2 * BB_NECTAR_R - 1e-6,
                `underside ${bb.min.z.toFixed(3)} vs a NECTAR's ${(2 * BB_NECTAR_R).toFixed(3)}`,
              );
            }
          }
        }
      }

      // ── 2026-09-19 OWNER PLAYTEST: THE INTAKE'S SIDES, AND PASSING UNDER THE ROLLER ───────
      // "its sides must not be solid aluminium plate" and "it should still allow for pollen and
      // nectar to pass under". Both were the picture claiming solid the COLLIDER does not have:
      // `chassis3dShapes` gives the mouth a bare rail and leaves the pocket open from the tiles
      // to `BB3_MOUTH_SLOT_Z`, and the roller is not a collider in either backend.
      {
        const num = (name: string): number => Number(new RegExp(`const ${name} = ([\\d.]+);`).exec(robotsSrc)?.[1] ?? NaN);
        check(
          'the intake arm is an OPEN TRUSS, not a solid plate',
          // the members are named in COMMENTS, so this reads the raw source: `codeLines` strips
          // them, which is right for the arithmetic greps and wrong for this one
          !/platePlane\(armLen/.test(robotsCode) &&
            robotsSrc.includes('THE BOTTOM RAIL') &&
            robotsSrc.includes('THE AXLE BOSS') &&
            robotsSrc.includes('THE DIAGONAL'),
        );
        check(
          '...and no member of it is thicker than the flank rail the COLLIDER claims',
          robotsCode.includes('const armT = INTAKE_RAIL_T;') && INTAKE_RAIL_T > 0,
          `${INTAKE_RAIL_T} in`,
        );
        // PASS-UNDER, as arithmetic over the deflection law itself. The rigid flap swept to
        // `BB_ROLLER_FLAP_R` and blocked the pocket by 1.10 in; a hinged flap folds back as it
        // reaches the floor of the sweep, which is what a compliant flap physically does.
        const hubR = num('BB_ROLLER_HUB_R');
        const flapR = num('BB_ROLLER_FLAP_R');
        const flapT = num('BB_ROLLER_FLAP_T');
        const rollerZ = BB3_MOUTH_SLOT_Z + hubR + 0.15;
        const passZ = BB3_MOUTH_SLOT_Z + flapT / 2;
        const L = flapR - hubR;
        check(
          'the roller HUB still clears the collider’s open pocket on its own',
          rollerZ - hubR >= BB3_MOUTH_SLOT_Z,
          `hub bottom ${(rollerZ - hubR).toFixed(2)} vs slot ${BB3_MOUTH_SLOT_Z}`,
        );
        check(
          'a RIGID flap of this length would block it — which is the bug being fixed',
          rollerZ - flapR < BB3_MOUTH_SLOT_Z,
          `${(BB3_MOUTH_SLOT_Z - (rollerZ - flapR)).toFixed(2)} in of intrusion`,
        );
        {
          // walk a full turn, re-deriving the fold law rather than importing it: a flap is a
          // straight segment from its hinge on the hub rim to its tip, so the segment's lowest
          // point is one of its two ends and the envelope is the minimum over both
          const target = passZ - rollerZ;
          const foldAt = (a: number): number => {
            const s = (target - hubR * Math.sin(a)) / L;
            if (Math.sin(a) >= s) return 0;
            return Math.max(0, a - (Math.PI - Math.asin(Math.max(-1, Math.min(1, s)))));
          };
          let lowest = Infinity;
          let foldMax = 0;
          for (let i = 0; i < 1440; i++) {
            const a = (i * Math.PI * 2) / 1440;
            const fold = foldAt(a);
            foldMax = Math.max(foldMax, fold);
            const hz = Math.sin(a) * hubR;
            const tz = hz + Math.sin(a - fold) * L;
            lowest = Math.min(lowest, rollerZ + Math.min(hz, tz) - flapT / 2);
          }
          check(
            'AN ELEMENT PASSES UNDER: the drawn flap envelope never enters the collider’s pocket',
            lowest >= BB3_MOUTH_SLOT_Z - 1e-9,
            `lowest ${lowest.toFixed(3)} vs slot ${BB3_MOUTH_SLOT_Z}`,
          );
          // THE SAME WALK FOR THE OTHER WAY ROUND. `phase` runs down at intake, so the posed fold is the
          // law mirrored about the vertical (`-fold(π - a)`): the envelope must clear the pocket in both
          // senses, and the flap must trail the hub in both (the angle between the blade and the radius
          // has the sign opposite to the way the hinge is going)
          {
            let lowestDown = Infinity;
            let trails = true;
            for (const sense of [1, -1] as const) {
              for (let i = 0; i < 1440; i++) {
                const a = (i * Math.PI * 2) / 1440;
                const fold = sense > 0 ? foldAt(a) : -foldAt((((Math.PI - a) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2));
                const hz = Math.sin(a) * hubR;
                const tz = hz + Math.sin(a - fold) * L;
                lowestDown = Math.min(lowestDown, rollerZ + Math.min(hz, tz) - flapT / 2);
                // the hinge goes toward +a for sense +1 (an eject), toward -a for sense -1 (an intake)
                if (fold * (sense > 0 ? 1 : -1) < -1e-12) trails = false;
              }
            }
            check('AN ELEMENT PASSES UNDER in both senses: the mirrored flap envelope never enters the pocket', lowestDown >= BB3_MOUTH_SLOT_Z - 1e-9, `lowest ${lowestDown.toFixed(3)} vs slot ${BB3_MOUTH_SLOT_Z}`);
            check('the flap trails the hub in both senses (it never leads the way the hinge is going)', trails);
          }
          check(
            '...and it yields only where it has to — no fold at all over the top of the sweep',
            foldMax > 1 && foldAt(Math.PI / 2) === 0 && foldAt(0) === 0,
            `max fold ${((foldMax * 180) / Math.PI).toFixed(0)}°`,
          );
        }
        check(
          '...and the flaps are posed every frame, running or not (a stopped roller blocks too)',
          robotsCode.includes('for (let k = 0; k < roller.flaps.length; k++)') &&
            !/if \(running\) \{?\s*for \(let k/.test(robotsCode),
        );
        check(
          '...off ONE deflection law, so the check above is measuring the drawn part',
          /function flapFold\(a: number\): number/.test(robotsCode) &&
            robotsCode.includes('flapFold(a) : -flapFold(Math.PI - a);'),
        );
      }

      // ── 2026-09-20 OWNER: "INTAKING FROM THE FLOWER SHOULD NOW ONLY BE DONE IF IT IS
      // PHYSICALLY POSSIBLE" — THE THREE INTAKE ARCHETYPES ────────────────────────────────────
      // `siderollers` and `ramp` are extra hardware on the SAME sweeper every build already
      // carries (`bbIntakeKindOf`); the sweeper's own drawing must not move a vertex — every
      // check above this one already re-runs on the sweeper path (it is `mk`'s default, no
      // `bbMech.intake` override), so it is already the byte-identical proof. What is new here
      // is measured on the BUILT group, the same style as the front brace above: "the drawn part
      // that reaches is the part `bbFlowerReachOf` credits" (`config.ts`'s own header).
      {
        const mk = (over: Partial<RobotSpec>): RobotSpec => bbCoerceSpec({ ...BB_DEFAULT_SPEC, ...over } as RobotSpec);
        const num = (name: string): number => Number(new RegExp(`const ${name} = ([\\d.]+);`).exec(robotsSrc)?.[1] ?? NaN);
        const flapR = num('BB_ROLLER_FLAP_R');
        const hubR = num('BB_ROLLER_HUB_R');
        const rollerZ = BB3_MOUTH_SLOT_Z + hubR + 0.15;

        check(
          'the ramp pivots on the sweeper’s own axle line — BB_RAMP_PIVOT_BACK is BB_ROLLER_FLAP_R',
          Number.isFinite(flapR) && Math.abs(BB_RAMP_PIVOT_BACK - flapR) < 1e-9,
          `${BB_RAMP_PIVOT_BACK} vs ${flapR}`,
        );
        check(
          'the archetype vocabulary is exactly the three kinds this lane tests',
          BB_INTAKE_KINDS.length === 3 && BB_INTAKE_KINDS.includes('siderollers') && BB_INTAKE_KINDS.includes('ramp'),
          BB_INTAKE_KINDS.join(','),
        );

        // a vertex → (u, v, z) in the MOUTH's own frame: u outward past the tip, v across the
        // mouth, z off the tiles. The same projection the front-brace check above uses for u
        // alone, generalised to all three axes so the ramp's deployed pose can be measured too.
        const mouthExtent = (o: THREE.Object3D, f: { ox: number; oy: number; rot: number }) => {
          let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity, zMin = Infinity, zMax = -Infinity;
          const v3 = new THREE.Vector3();
          o.traverse((n) => {
            const g3 = (n as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
            const pos = g3?.getAttribute?.('position');
            if (!pos) return;
            for (let i = 0; i < pos.count; i++) {
              v3.fromBufferAttribute(pos as THREE.BufferAttribute, i).applyMatrix4(n.matrixWorld);
              const dx = v3.x - f.ox;
              const dy = v3.y - f.oy;
              const u = dx * Math.cos(f.rot) + dy * Math.sin(f.rot);
              const v = -dx * Math.sin(f.rot) + dy * Math.cos(f.rot);
              uMin = Math.min(uMin, u); uMax = Math.max(uMax, u);
              vMin = Math.min(vMin, v); vMax = Math.max(vMax, v);
              zMin = Math.min(zMin, v3.z); zMax = Math.max(zMax, v3.z);
            }
          });
          return { uMin, uMax, vMin, vMax, zMin, zMax };
        };
        /** every vertex of `o`, in the mouth's own (u, v, z) frame — `mouthExtent`'s own loop
         *  without the min/max, for checks that need the SHAPE and not just its box (the
         *  side-roller yoke's open working arc). */
        const mouthPoints = (o: THREE.Object3D, f: { ox: number; oy: number; rot: number }) => {
          const out: { u: number; v: number; z: number }[] = [];
          const v3 = new THREE.Vector3();
          o.traverse((n) => {
            const g3 = (n as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
            const pos = g3?.getAttribute?.('position');
            if (!pos) return;
            for (let i = 0; i < pos.count; i++) {
              v3.fromBufferAttribute(pos as THREE.BufferAttribute, i).applyMatrix4(n.matrixWorld);
              const dx = v3.x - f.ox;
              const dy = v3.y - f.oy;
              out.push({
                u: dx * Math.cos(f.rot) + dy * Math.sin(f.rot),
                v: -dx * Math.sin(f.rot) + dy * Math.cos(f.rot),
                z: v3.z,
              });
            }
          });
          return out;
        };

        for (const mount of ['front', 'back', 'side', 'frontback'] as const) {
          for (const kind of BB_INTAKE_KINDS) {
            const spec = mk({ intakeMount: mount, bbMech: { intake: { kind } } } as Partial<RobotSpec>);
            const built = buildIntake(spec);
            const group = new THREE.Group();
            for (const n of built.nodes) group.add(n);
            group.updateMatrixWorld(true);
            const hl = spec.length / 2;
            const hw = spec.width / 2;
            const mouths = bbMouths(spec);
            const label = `intake ${mount}/${kind}`;

            if (kind === 'sweeper') {
              check(
                `${label}: builds no side-roller or ramp hardware`,
                built.sideRollers.length === 0 && built.rampPivots.length === 0,
                `${built.sideRollers.length} rollers, ${built.rampPivots.length} pivots`,
              );
              check(
                `${label}: and no such node is anywhere in the group`,
                group.getObjectByName(`robot:sideroller:${mouths[0].edge}:l`) === undefined &&
                  group.getObjectByName(`robot:ramp:${mouths[0].edge}`) === undefined,
              );
              continue;
            }

            if (kind === 'siderollers') {
              check(
                `${label}: one wheel pair per mouth`,
                built.sideRollers.length === mouths.length * 2,
                `${built.sideRollers.length} vs ${mouths.length * 2}`,
              );
              for (const m of mouths) {
                const f = bbMouthFrame(m, hl, hw);
                for (const side of ['l', 'r'] as const) {
                  const wheel = group.getObjectByName(`robot:sideroller:${m.edge}:${side}`);
                  if (!wheel) {
                    check(`${label}/${m.edge}/${side}: the wheel node exists`, false);
                    continue;
                  }
                  const ext = mouthExtent(wheel, f);
                  // `BB_SIDE_ROLLER_REACH.out` is measured FROM THE TIP LINE (`config.ts`'s own
                  // header); the built wheel sits at absolute mouth-local u = tip + that reach.
                  const outMin = ext.uMin - f.depth;
                  const outMax = ext.uMax - f.depth;
                  check(
                    `${label}/${m.edge}/${side}: reaches exactly BB_SIDE_ROLLER_REACH.out past the tip`,
                    Math.abs(outMin - BB_SIDE_ROLLER_REACH.out[0]) < 1e-6 &&
                      Math.abs(outMax - BB_SIDE_ROLLER_REACH.out[1]) < 1e-6,
                    `[${outMin.toFixed(6)}, ${outMax.toFixed(6)}] vs [${BB_SIDE_ROLLER_REACH.out[0]}, ${BB_SIDE_ROLLER_REACH.out[1]}]`,
                  );
                  check(
                    `${label}/${m.edge}/${side}: and BB_SIDE_ROLLER_REACH.z`,
                    Math.abs(ext.zMin - BB_SIDE_ROLLER_REACH.z[0]) < 1e-6 &&
                      Math.abs(ext.zMax - BB_SIDE_ROLLER_REACH.z[1]) < 1e-6,
                    `[${ext.zMin.toFixed(6)}, ${ext.zMax.toFixed(6)}] vs [${BB_SIDE_ROLLER_REACH.z[0]}, ${BB_SIDE_ROLLER_REACH.z[1]}]`,
                  );
                  const edgeV = bbSideRollerY(f.half);
                  const wantV = side === 'l' ? edgeV : -edgeV;
                  const centreV = (ext.vMin + ext.vMax) / 2;
                  check(
                    `${label}/${m.edge}/${side}: centred at ±bbSideRollerY(f.half) off the mouth centreline`,
                    Math.abs(centreV - wantV) < 1e-6,
                    `${centreV.toFixed(6)} vs ${wantV}`,
                  );
                }
              }

              // ⚠️ EDGE CONTAINMENT (owner, 2026-09-20: "situated on the edges of the robot, not
              // near the center"): whatever the chassis size, a wheel's OUTER face must stay
              // inside the mouth's own lateral edge — the whole point of the edge mount is a
              // wheel BESIDE the opening, never poking past the chassis it is bolted to. Checked
              // across the legal size range, not just `BB_DEFAULT_SPEC`, since `bbSideRollerY`
              // is a function of `f.half` and a small chassis is the tight case.
              for (const [length, width] of [
                [BB_MIN_LENGTH, BB_MIN_WIDTH],
                [BB_DEFAULT_SPEC.length, BB_DEFAULT_SPEC.width],
                [BB_MAX_LENGTH, BB_MAX_WIDTH],
              ] as const) {
                const szSpec = mk({ length, width, intakeMount: mount, bbMech: { intake: { kind } } } as Partial<RobotSpec>);
                for (const sm of bbMouths(szSpec)) {
                  const sf = bbMouthFrame(sm, szSpec.length / 2, szSpec.width / 2);
                  const outerFace = bbSideRollerY(sf.half) + BB_SIDE_ROLLER_R;
                  check(
                    `${label}/${sm.edge}/${length}x${width}: the wheel's outer face stays inside the mouth's lateral edge`,
                    outerFace <= sf.half + 1e-9,
                    `${outerFace.toFixed(6)} vs half ${sf.half.toFixed(6)}`,
                  );
                }
              }

              /**
               * ⚠️ **THE WHEEL MAY NOT BE COVERED** (owner, 2026-09-21, rejecting the housed
               * module that these checks used to pin: "The side rollers are rendered as being
               * covered and still sticking out a ton. It cant be covered fully because it needs
               * to actually touch the balls"). The bracket is a REAR YOKE now — two straps from
               * the side arm's rail to the AXLE, ending in a bearing boss — and what is asserted
               * is the opposite of what was asserted before:
               *
               *  · nothing in the bracket stands forward of the AXLE LINE except the boss, and
               *    nothing reaches past the wheel's own solid front either;
               *  · the working arc is open — swept round the tread from above, the first angle at
               *    which any bracket vertex occludes it is at least `MIN_OPEN_ARC / 2` off the
               *    outward direction, at EVERY height of the wheel;
               *  · the straps still sandwich the wheel without cutting into it, and the bottom one
               *    still clears a FLOWER's lower ring rim (what sets `BB_SIDE_ROLLER_PLATE_T`).
               */
              const MIN_OPEN_ARC = 200; // degrees of tread that must stay visible (owner: "~200")
              for (const m of mouths) {
                const f = bbMouthFrame(m, hl, hw);
                const front = f.depth + BB_SIDE_ROLLER_PROTRUDE;
                const axleU = f.depth + BB_SIDE_ROLLER_OUT;
                const names = [
                  `robot:sideroller:yoke:top:${m.edge}`,
                  `robot:sideroller:yoke:bot:${m.edge}`,
                  `robot:sideroller:axle:${m.edge}`,
                  `robot:sideroller:web:${m.edge}`,
                ];
                for (const nm of names) {
                  const node = group.getObjectByName(nm);
                  const tag = nm.split(':').slice(2, -1).join(':');
                  check(`${label}/${m.edge}: ${tag} exists`, node !== undefined);
                  if (!node) continue;
                  const ext = mouthExtent(node, f);
                  check(
                    `${label}/${m.edge}: ${tag} reaches no further out than the wheel's own solid`,
                    ext.uMax <= front + 1e-6,
                    `uMax ${ext.uMax.toFixed(6)} vs ${front.toFixed(6)}`,
                  );
                  check(
                    `${label}/${m.edge}: ${tag} stands no further forward than the axle line plus the boss`,
                    ext.uMax <= axleU + BB_SIDE_ROLLER_BOSS_R + 1e-6,
                    `uMax ${ext.uMax.toFixed(6)} vs axle ${axleU.toFixed(6)} + boss ${BB_SIDE_ROLLER_BOSS_R}`,
                  );
                }
                const top = group.getObjectByName(`robot:sideroller:yoke:top:${m.edge}`);
                const bot = group.getObjectByName(`robot:sideroller:yoke:bot:${m.edge}`);
                if (top && bot) {
                  const te = mouthExtent(top, f);
                  const be = mouthExtent(bot, f);
                  check(
                    `${label}/${m.edge}: the two straps sandwich the wheel and never cut into it`,
                    Math.abs(te.zMin - BB_SIDE_ROLLER_REACH.z[1]) < 1e-6 && Math.abs(be.zMax - BB_SIDE_ROLLER_REACH.z[0]) < 1e-6,
                    `top zMin ${te.zMin.toFixed(4)} vs ${BB_SIDE_ROLLER_REACH.z[1]}, bot zMax ${be.zMax.toFixed(4)} vs ${BB_SIDE_ROLLER_REACH.z[0]}`,
                  );
                  // ⚠️ the bottom strap is the one part of the module that drives OVER a FLOWER's
                  // lower ring plate (`BB_FLOWER_RETRIEVE_Z[0]`, the rim the retrieval window
                  // starts above) — it is what sets `BB_SIDE_ROLLER_PLATE_T`, so a thicker sheet
                  // must fail here rather than silently clip the rim in the picture.
                  check(
                    `${label}/${m.edge}: the bottom strap still clears a FLOWER's lower ring rim`,
                    be.zMin > BB_FLOWER_RETRIEVE_Z[0] + 1e-9,
                    `${be.zMin.toFixed(4)} vs rim ${BB_FLOWER_RETRIEVE_Z[0]}`,
                  );
                }
                // ── THE OPEN WORKING ARC, measured off the built meshes' OWN VERTICES rather
                // than from the constants: every bracket triangle is projected into the wheel's
                // own polar frame and the tread is swept in 1° steps; an angle is OCCLUDED when
                // some bracket vertex lies within the tread's radius there, at the wheel's own
                // height band. The boss is inside `BB_SIDE_ROLLER_HUB_R` and is not tread, so the
                // sweep only asks about radii the tread actually occupies.
                for (const side of ['l', 'r'] as const) {
                  const sgn = side === 'l' ? 1 : -1;
                  const cU = f.depth + BB_SIDE_ROLLER_OUT;
                  const cV = sgn * bbSideRollerY(f.half);
                  let worst = 180;
                  for (const nm of names) {
                    const node = group.getObjectByName(nm);
                    if (!node) continue;
                    const pts = mouthPoints(node, f);
                    for (const p of pts) {
                      if (p.z < BB_SIDE_ROLLER_REACH.z[0] - 1e-6 || p.z > BB_SIDE_ROLLER_REACH.z[1] + 1e-6) continue;
                      const du = p.u - cU;
                      const dv = p.v - cV;
                      const rad = Math.hypot(du, dv);
                      // only tread radii matter — a vertex inside the hub cannot hide the tread
                      if (rad < BB_SIDE_ROLLER_HUB_R || rad > BB_SIDE_ROLLER_R + 1e-6) continue;
                      // the angle off the mouth's OUTWARD direction, mirrored so both wheels read
                      // the same way
                      const ang = (Math.atan2(sgn * dv, du) * 180) / Math.PI;
                      worst = Math.min(worst, Math.abs(ang));
                    }
                  }
                  check(
                    `${label}/${m.edge}/${side}: the wheel's forward working arc is open (>= ${MIN_OPEN_ARC} deg of tread, full height)`,
                    2 * worst >= MIN_OPEN_ARC,
                    `open ${(2 * worst).toFixed(1)} deg (first occlusion at ${worst.toFixed(1)} deg off outward)`,
                  );
                }
              }

              // the yoke's own y is `config.ts`'s `bbSideRollerYokeY`, so the 2D sprite can place
              // it without importing the scene chunk — it must be the ARM RAIL's own centreline,
              // which only this file knows. Same dup-guard pattern as `BB_INTAKE_ARM_INSET_DUP`.
              {
                const f = bbMouthFrame(mouths[0], hl, hw);
                const armY = f.half - BB_INTAKE_ARM_INSET - INTAKE_RAIL_T / 2;
                check(
                  `${label}: bbSideRollerYokeY is the side arm rail's own centreline`,
                  Math.abs(bbSideRollerYokeY(f.half) - armY) < 1e-9,
                  `${bbSideRollerYokeY(f.half).toFixed(6)} vs ${armY.toFixed(6)}`,
                );
              }
            }

            if (kind === 'ramp') {
              check(
                `${label}: one pivot per mouth`,
                built.rampPivots.length === mouths.length,
                `${built.rampPivots.length} vs ${mouths.length}`,
              );
              for (const m of mouths) {
                const f = bbMouthFrame(m, hl, hw);
                const pivot = group.getObjectByName(`robot:ramp:${m.edge}`);
                const bar = group.getObjectByName(`robot:ramp:bar:${m.edge}`);
                const railL = group.getObjectByName(`robot:ramp:rail:${m.edge}:l`);
                const railR = group.getObjectByName(`robot:ramp:rail:${m.edge}:r`);
                const roller = group.getObjectByName(`robot:sweeper:${m.edge}`);
                if (!pivot || !bar || !railL || !railR || !roller) {
                  check(`${label}/${m.edge}: every ramp node exists`, false, `pivot=${!!pivot} bar=${!!bar} rails=${!!railL}/${!!railR} roller=${!!roller}`);
                  continue;
                }
                group.updateMatrixWorld(true);

                // ── FOLDED (the built default: `pivot.rotation.y` starts at 0) ──────────────
                const barFolded = mouthExtent(bar, f);
                check(
                  `${label}/${m.edge}: folded, the crossbar top clears the flap sweep`,
                  barFolded.zMax > rollerZ + flapR,
                  `${barFolded.zMax.toFixed(3)} vs sweep top ${(rollerZ + flapR).toFixed(3)}`,
                );
                /**
                 * ⚠️ **THE FOLDED U HAS TO HAVE A HOLE IN IT, AND THE HOLE IS THE ROLLER'S**
                 * (owner: *"when deployed, from the top down, it should look like an upside down
                 * U shape. This is because the hole created by the U is where the intake rollers
                 * are situated in when the ramp is folded up vertically."*). The ramp pivots ON
                 * THE ROLLER'S OWN SHAFT (owner, 2026-09-21: "the ramp collides with the intake
                 * rollers when it is folded up" — the pivot used to hang 2.3 in under the axle, so
                 * a folded rail stood across the shaft where it runs into its bearing). So the
                 * rails' eyes ARE the bearing, they stand outboard of the barrel's ends (checked
                 * below), and the BLADE keeps one fixed distance from the axle at every swing
                 * angle — which has to clear the whole r-2.0 FLAP SWEEP, not just the hub.
                 *
                 * Measured off the blade's OWN VERTICES rather than a Box3, in the roller's own
                 * (u, z) plane, because a Box3 of a diagonal blade is mostly air.
                 */
                {
                  const axisU = f.depth - BB_RAMP_PIVOT_BACK;
                  const axisZ = rollerZ;
                  const v3f = new THREE.Vector3();
                  let minHub = Infinity;
                  let bladeRailLo = Infinity;
                  let worst = '';
                  const sweepR = num('BB_ROLLER_FLAP_R');
                  check(
                    `${label}/${m.edge}: the ramp pivots on the roller's own shaft — BB_RAMP_PIVOT_Z is the roller's axis height`,
                    Math.abs(BB_RAMP_PIVOT_Z - rollerZ) < 1e-9,
                    `${BB_RAMP_PIVOT_Z} vs ${rollerZ}`,
                  );
                  for (const node of [bar]) {
                    node.traverse((o) => {
                      const mesh = o as THREE.Mesh;
                      const geo = mesh.geometry as THREE.BufferGeometry | undefined;
                      if (!geo?.attributes?.position) return;
                      const pos = geo.attributes.position as THREE.BufferAttribute;
                      for (let i = 0; i < pos.count; i++) {
                        v3f.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
                        const du = (v3f.x - f.ox) * Math.cos(f.rot) + (v3f.y - f.oy) * Math.sin(f.rot) - axisU;
                        const dz = v3f.z - axisZ;
                        const gap = Math.sqrt(du * du + dz * dz) - sweepR;
                        if (gap < minHub) {
                          minHub = gap;
                          worst = o.name || node.name;
                        }
                        if (node === bar) bladeRailLo = Math.min(bladeRailLo, v3f.z - BB_RAMP_PIVOT_Z);
                      }
                    });
                  }
                  check(
                    `${label}/${m.edge}: folded, the blade clears the roller's whole FLAP SWEEP (>= 0.1 in)`,
                    Number.isFinite(sweepR) && minHub >= 0.1,
                    `closest ${minHub.toFixed(3)} in on ${worst}`,
                  );
                  // ...and the BLADE, which is the U's own bight, starts OUTBOARD of the hub along
                  // the rail — the difference between "the hub is in the opening" and "the hub is
                  // merely beside the blade", which is what `BB_RAMP_IN` 0.15 was.
                  const hubTopRail = rollerZ - BB_RAMP_PIVOT_Z + hubR;
                  check(
                    `${label}/${m.edge}: folded, the blade's inboard edge lies outboard of the hub along the rail`,
                    bladeRailLo >= hubTopRail + 0.1,
                    `blade starts ${bladeRailLo.toFixed(3)} up the rail, hub top ${hubTopRail.toFixed(3)}`,
                  );
                }

                // MOUTH-LOCAL (u, v, z), not world Box3: a `back`/`right` mouth is itself
                // rotated (`f.rot`), which flips which WORLD side "l" lands on — `mouthExtent`
                // undoes that rotation, so "l" reads as the +v side on every edge.
                const rollerExt = mouthExtent(roller, f);
                const railLExt = mouthExtent(railL, f);
                const railRExt = mouthExtent(railR, f);
                check(
                  `${label}/${m.edge}: the rails clear the (shortened) barrel, one each side`,
                  railLExt.vMin >= rollerExt.vMax - 1e-6 && railRExt.vMax <= rollerExt.vMin + 1e-6,
                  `barrel v [${rollerExt.vMin.toFixed(3)}, ${rollerExt.vMax.toFixed(3)}], rails v [${railRExt.vMax.toFixed(3)}, ${railLExt.vMin.toFixed(3)}]`,
                );

                // ── DEPLOYED — posed by hand, off the SAME angle `config.ts` derives its own
                // reach from, so this measures the BUILT geometry against that derivation
                // rather than re-deriving it a second time. A specific REFERENCE POINT, not a
                // bounding-box extreme: the crossbar box has its own thickness, so its axis-
                // aligned corners are not the rail-tip centreline once the pivot is rotated.
                pivot.rotation.y = Math.PI / 2 + BB_RAMP_ANGLE;
                group.updateMatrixWorld(true);
                const tipWorld = new THREE.Vector3(0, 0, BB_RAMP_L).applyMatrix4(pivot.matrixWorld);
                const dxTip = tipWorld.x - f.ox;
                const dyTip = tipWorld.y - f.oy;
                const tipU = dxTip * Math.cos(f.rot) + dyTip * Math.sin(f.rot);
                check(
                  `${label}/${m.edge}: deployed, the rail tip (and the crossbar's outer face) lands at (tip + BB_RAMP_OUT, BB_RAMP_TIP_Z)`,
                  Math.abs(tipU - (f.depth + BB_RAMP_OUT)) < 1e-3 && Math.abs(tipWorld.z - BB_RAMP_TIP_Z) < 1e-3,
                  `u ${tipU.toFixed(4)} vs ${(f.depth + BB_RAMP_OUT).toFixed(4)}, z ${tipWorld.z.toFixed(4)} vs ${BB_RAMP_TIP_Z.toFixed(4)}`,
                );
                const baseWorld = new THREE.Vector3(0, 0, 0).applyMatrix4(pivot.matrixWorld);
                const dxBase = baseWorld.x - f.ox;
                const dyBase = baseWorld.y - f.oy;
                const baseU = dxBase * Math.cos(f.rot) + dyBase * Math.sin(f.rot);
                const railAngle = Math.atan2(tipWorld.z - baseWorld.z, tipU - baseU);
                check(
                  `${label}/${m.edge}: deployed, the rails lie BB_RAMP_ANGLE below level`,
                  Math.abs(railAngle + BB_RAMP_ANGLE) < 1e-6,
                  `${railAngle.toFixed(6)} rad vs ${(-BB_RAMP_ANGLE).toFixed(6)}`,
                );

                // ── THE BLADE PROFILE — the drawn LIP and the drawn INBOARD END must land on
                // `config.ts`'s own numbers to 1e-3, and the blade's UNDERSIDE on
                // `BB_RAMP_FLOOR_Z`, which is the number that has to clear the FLOWER's lower ring
                // plate (see that constant's own header). The reference points are the box's own
                // local ±half-length along its long axis — a point only the box's centreline
                // reaches — rather than a Box3 extreme padded by its thickness.
                const blade = group.getObjectByName(`robot:ramp:bar:${m.edge}:deck`);
                if (!blade) {
                  check(`${label}/${m.edge}: the ramp's blade exists`, false, 'no robot:ramp:bar:*:deck');
                } else {
                  const uz = (o: THREE.Object3D, localX: number, localZ: number): { u: number; z: number } => {
                    const p = new THREE.Vector3(localX, 0, localZ).applyMatrix4(o.matrixWorld);
                    const dx = p.x - f.ox;
                    const dy = p.y - f.oy;
                    return { u: dx * Math.cos(f.rot) + dy * Math.sin(f.rot), z: p.z };
                  };
                  const len = BB_RAMP_OUT - BB_RAMP_IN;
                  const lip = uz(blade, len / 2, BB_RAMP_WEDGE_THICK);
                  const inner = uz(blade, -len / 2, BB_RAMP_WEDGE_THICK);
                  const under = uz(blade, len / 2, -BB_RAMP_WEDGE_THICK);
                  const wantLip = { u: f.depth + BB_RAMP_OUT, z: BB_RAMP_DECK_Z };
                  const wantIn = { u: f.depth + BB_RAMP_IN, z: BB_RAMP_DECK_Z };
                  const wantUnder = { u: f.depth + BB_RAMP_OUT, z: BB_RAMP_FLOOR_Z };
                  const near = (a: { u: number; z: number }, b: { u: number; z: number }): boolean => Math.abs(a.u - b.u) < 1e-3 && Math.abs(a.z - b.z) < 1e-3;
                  check(
                    `${label}/${m.edge}: the drawn blade's LIP lands on config's own (BB_RAMP_OUT, BB_RAMP_DECK_Z)`,
                    near(lip, wantLip),
                    `(${lip.u.toFixed(4)}, ${lip.z.toFixed(4)}) vs (${wantLip.u.toFixed(4)}, ${wantLip.z.toFixed(4)})`,
                  );
                  check(
                    `${label}/${m.edge}: the drawn blade's INBOARD END lands on config's own (BB_RAMP_IN, BB_RAMP_DECK_Z)`,
                    near(inner, wantIn),
                    `(${inner.u.toFixed(4)}, ${inner.z.toFixed(4)}) vs (${wantIn.u.toFixed(4)}, ${wantIn.z.toFixed(4)})`,
                  );
                  check(
                    `${label}/${m.edge}: the drawn blade's UNDERSIDE is BB_RAMP_FLOOR_Z, clear of the FLOWER's 0.354 plate`,
                    near(under, wantUnder) && BB_RAMP_FLOOR_Z > 0.354,
                    `(${under.u.toFixed(4)}, ${under.z.toFixed(4)}) vs (${wantUnder.u.toFixed(4)}, ${wantUnder.z.toFixed(4)})`,
                  );
                }
                pivot.rotation.y = 0; // leave it as `buildIntake` built it
              }
            }
          }
        }

        // ── THE EASE — the same smoothstep the Box Tube uses, re-derived standalone here (the RENDER
        // lane has no `World` to run `sync` against — see the file header). At t0 the robot is still
        // FOLDED (frac 0); a `BB_RAMP_DEPLOY_S` later it is fully DEPLOYED (frac 1). Since the ramp
        // doubles as a NECTAR bar (2026-11-01) the scene reads the SIM's pose, `bbRampPose`, off
        // `world.time` — the curve the swing guard tests — rather than easing its own copy.
        check(
          'the sync code poses the ramp off the sim\'s own `bbRampPose(r, world.time)`',
          robotsCode.includes('BB_RAMP_DEPLOYED_ROT * bbRampPose(r, world.time)') &&
            robotsCode.includes('const rampOut = bbRampPose(r, world.time)'), // an import's ramp joint too
        );
        check(
          'the side rollers spin off the SAME running gate as the sweeper, opposite senses',
          robotsCode.includes('sr.phase += BB_ROLLER_SPIN * dt * sr.sign * dir;'),
        );
        {
          const ease = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - c * 2); };
          const deployedAngle = Math.PI / 2 + BB_RAMP_ANGLE;
          const poseAt = (raw: number, out: boolean) => {
            const frac = ease(raw);
            return out ? deployedAngle * frac : deployedAngle * (1 - frac);
          };
          check(
            'ease: at t0 (deploying) the pose is FOLDED',
            Math.abs(poseAt(0, true) - 0) < 1e-9,
          );
          check(
            'ease: a BB_RAMP_DEPLOY_S later (deploying) the pose is DEPLOYED',
            Math.abs(poseAt(1, true) - deployedAngle) < 1e-9,
          );
          check(
            'ease: at t0 (retracting) the pose is still DEPLOYED, and a BB_RAMP_DEPLOY_S later it is FOLDED',
            Math.abs(poseAt(0, false) - deployedAngle) < 1e-9 && Math.abs(poseAt(1, false) - 0) < 1e-9,
          );
          check(
            'BB_RAMP_DEPLOY_S is a positive, finite window (else the ease divides by zero or never arrives)',
            Number.isFinite(BB_RAMP_DEPLOY_S) && BB_RAMP_DEPLOY_S > 0,
            `${BB_RAMP_DEPLOY_S}s`,
          );
        }

        // ── THE 2D SPRITE: same archetypes, drawn OUTSIDE the footprint clip (`drawRobot.ts`'s
        // header on `drawBiobuzzIntakeReach`). Behavioural, not a string match — the calls ARE
        // the behaviour, same as the shot path above.
        interface ReachOp { op: string }
        const reachOps = (kind: (typeof BB_INTAKE_KINDS)[number]): ReachOp[] => {
          const ops: ReachOp[] = [];
          const rec = (op: string) => () => { ops.push({ op }); };
          const ctx = {
            save: rec('save'), restore: rec('restore'), beginPath: rec('beginPath'),
            moveTo: rec('moveTo'), lineTo: rec('lineTo'), stroke: rec('stroke'), fill: rec('fill'),
            arc: rec('arc'), closePath: rec('closePath'), translate: rec('translate'), rotate: rec('rotate'),
            set strokeStyle(_v: string) {}, set fillStyle(_v: string) {}, set lineWidth(_v: number) {},
          } as unknown as CanvasRenderingContext2D;
          const spec = mk({ bbMech: { intake: { kind } } } as Partial<RobotSpec>);
          const r = { spec, bbRampOut: false } as unknown as RobotState;
          drawBiobuzzIntakeReach(ctx, r, false, undefined);
          return ops;
        };
        check(
          '2D: the sweeper kind draws NOTHING extra past the footprint (byte-identical sprite)',
          reachOps('sweeper').length === 0,
        );
        check('2D: the siderollers kind draws its wheels', reachOps('siderollers').length > 0);
        // ⚠️ the sprite draws the REAR YOKE too (owner, 2026-09-21, rejecting the housed draft:
        // "It cant be covered fully because it needs to actually touch the balls") — the plan
        // view of the same diagonal strap + bearing boss `scene/renderRobots.ts` builds, with the
        // WHEEL drawn last so nothing is ever over its tread. One CLOSED, FILLED quad per wheel.
        {
          const ops = reachOps('siderollers').map((o) => o.op);
          const spec2d = mk({ bbMech: { intake: { kind: 'siderollers' } } } as Partial<RobotSpec>);
          const wheels = bbMouths(spec2d).length * 2;
          check(
            '2D: and it draws each wheel a rear YOKE, closed and filled, not a bracket line',
            ops.filter((o) => o === 'closePath').length === wheels,
            `${wheels} wheels: ${ops.filter((o) => o === 'closePath').length} closed paths`,
          );
          // ...and the OUTLINE's own numbers, not just its shape of calls.
          {
            const pts: { x: number; y: number }[] = [];
            const arcs: { x: number; y: number; r: number; a0: number; a1: number; ccw: boolean }[] = [];
            const xy = (x: number, y: number) => { pts.push({ x, y }); };
            const ctx2 = {
              save() {}, restore() {}, beginPath() {}, stroke() {}, fill() {}, closePath() {},
              translate() {}, rotate() {}, moveTo: xy, lineTo: xy,
              arc(x: number, y: number, r: number, a0: number, a1: number, ccw = false) { arcs.push({ x, y, r, a0, a1, ccw }); },
              set strokeStyle(_v: string) {}, set fillStyle(_v: string) {}, set lineWidth(_v: number) {},
            } as unknown as CanvasRenderingContext2D;
            drawBiobuzzIntakeReach(ctx2, { spec: spec2d, bbRampOut: false } as unknown as RobotState, false, undefined);
            const m0 = bbMouths(spec2d)[0];
            const f0 = bbMouthFrame(m0, spec2d.length / 2, spec2d.width / 2);
            const front = f0.depth + BB_SIDE_ROLLER_PROTRUDE;
            const axleX = f0.depth + BB_SIDE_ROLLER_OUT;
            check(
              "2D: no point of the drawn module reaches past the wheel's own solid front",
              pts.every((p) => p.x <= front + 1e-9) && arcs.every((a) => a.x + a.r <= front + 1e-9),
              `front=${front.toFixed(4)} maxPt=${Math.max(...pts.map((p) => p.x)).toFixed(4)} maxArc=${Math.max(...arcs.map((a) => a.x + a.r)).toFixed(4)}`,
            );
            // ⚠️ THE BRACKET MAY NOT BE DRAWN OVER THE TREAD. Every straight segment the sprite
            // emits belongs to the yoke strap or to a tread LUG; the strap's own points may not
            // pass the axle line at all, and the only circles are the BOSS, the TREAD and the HUB
            // — there is no cap on the wheel's own radius any more, which is precisely what the
            // owner rejected. A lug's inner end sits on the hub, so a lug point is recognised by
            // being inside the tread's own radius of a wheel axis.
            const wheelYs = [bbSideRollerY(f0.half), -bbSideRollerY(f0.half)];
            const onWheel = (p: { x: number; y: number }): boolean =>
              wheelYs.some((wy) => Math.hypot(p.x - axleX, p.y - wy) <= BB_SIDE_ROLLER_R + 1e-9);
            const strapPts = pts.filter((p) => !onWheel(p));
            check(
              '2D: the yoke strap stops at the axle line and is never drawn over the tread',
              strapPts.length > 0 && strapPts.every((p) => p.x <= axleX + 1e-9),
              `${strapPts.length} strap points, max x ${Math.max(...strapPts.map((p) => p.x)).toFixed(4)} vs axle ${axleX.toFixed(4)}`,
            );
            const radii = [...new Set(arcs.map((a) => Number(a.r.toFixed(6))))].sort((a, b) => a - b);
            check(
              '2D: the only circles are the BOSS, the HUB and the TREAD — nothing caps the wheel',
              radii.length === 3 &&
                Math.abs(radii[0] - BB_SIDE_ROLLER_BOSS_R) < 1e-6 &&
                Math.abs(radii[1] - BB_SIDE_ROLLER_HUB_R) < 1e-6 &&
                Math.abs(radii[2] - BB_SIDE_ROLLER_R) < 1e-6,
              `radii ${radii.join(', ')}`,
            );
            // and the TREAD is drawn AFTER the bracket, so a viewer never sees the bracket on top
            const firstTread = arcs.findIndex((a) => Math.abs(a.r - BB_SIDE_ROLLER_R) < 1e-6);
            const firstBoss = arcs.findIndex((a) => Math.abs(a.r - BB_SIDE_ROLLER_BOSS_R) < 1e-6);
            check(
              '2D: the tread is drawn after its own yoke boss, never under it',
              firstTread > firstBoss && firstBoss >= 0,
              `tread at ${firstTread}, boss at ${firstBoss}`,
            );
          }
        }
        check('2D: the ramp kind draws its rest-pose outline', reachOps('ramp').length > 0);
      }

      // ── THE BOX TUBE (owner, 2026-09-22: "Offset boxtube still looks extremely weird") ────────
      //
      // `config.ts`'s "THE BOX TUBE" block has the design and the five things the telescoping arm
      // got wrong. The one this lane has to answer for is the first: the old sweep checked the
      // tip of an UNCAPPED solve while the renderer drew a capped one, so a robot flush on a
      // FLOWER — the pose every placement is made from — showed a stub at 19% and the lane stayed
      // green. Everything below is measured off the BUILT tube (`buildBoxTube`, no DOM), posed
      // through the renderer's own `poseBoxTubeRig`, and never off a second derivation of it.
      {
        check(
          'box tube: the 3D tower is built from the SHARED frame and the sim’s own placement point',
          robotsCode.includes('const place = bbPlacePointLocal(spec);') &&
            robotsCode.includes('const frame = bbBoxTubeFrame(spec, mount, place);') &&
            robotsCode.includes('node.rotation.z = Math.atan2(frame.uy, frame.ux);'),
        );
        check(
          'box tube: the renderer names no box-tube constant of its own (they are hardware, in config.ts)',
          !/const BB_BOX_TUBE_[A-Z_]+ =/.test(robotsCode) && robotsCode.includes('BB_BOX_TUBE_SECTIONS'),
        );
        check('box tube: the tubes are HOLLOW — a tube, not a bar', /const wall = BB_BOX_TUBE_WALL;/.test(robotsCode));
        check(
          'box tube: THREE nested tubes, the OFFSET™ kit’s "2-stage" slide — not a five-piece antenna',
          BB_BOX_TUBE_SECTIONS.length === 3 &&
            BB_BOX_TUBE_SECTIONS.every((w, i) => i === 0 || Math.abs(BB_BOX_TUBE_SECTIONS[i - 1] - 2 * BB_BOX_TUBE_WALL - w) < 1e-9),
          BB_BOX_TUBE_SECTIONS.join(' / '),
        );
        check(
          'box tube: the WHOLE slide leans — every tube hangs off the pitch node, each nested in the one outboard of it',
          robotsCode.includes('(i === 0 ? pitch : stages[i - 1]).add(mesh);') && !robotsCode.includes('(i === 0 ? node : pitch)'),
        );
        check(
          'box tube: it deploys off the sim’s reach predicate, on the WORLD clock, and writes nothing back',
          robotsCode.includes('const flower = bbFlowerInReach(world, r);') &&
            robotsCode.includes('dt / BB_BOX_TUBE_EXTEND_S') &&
            robotsCode.includes('const dt = Math.max(0, Math.min(0.2, world.time - lastTime));') &&
            !/r\.(bbTube|tubeEase)/.test(robotsCode),
        );
        check(
          'box tube: the deploy takes 0.35–0.5 s and the retraction a fraction of it — neither the 0.12 "violent" nor a crawl',
          BB_BOX_TUBE_EXTEND_S >= 0.35 && BB_BOX_TUBE_EXTEND_S <= 0.5 && BB_BOX_TUBE_RETRACT_F >= 0.5 && BB_BOX_TUBE_RETRACT_F <= 1 &&
            robotsCode.includes('step / BB_BOX_TUBE_RETRACT_F'),
          `${BB_BOX_TUBE_EXTEND_S} s out, ${(BB_BOX_TUBE_EXTEND_S * BB_BOX_TUBE_RETRACT_F).toFixed(2)} s back`,
        );
        check(
          'box tube: a change of target SLEWS once the arm is out, and a stowed arm takes its first target whole',
          /entry\.tubeLean \+= clampAbs\(pose\.lean - entry\.tubeLean, slew\);/.test(robotsCode) &&
            /entry\.tubePsi \+= clampAbs\(wrapPi\(pose\.psi - entry\.tubePsi\), slew\);/.test(robotsCode) &&
            /if \(entry\.tubeEase <= 0\) \{/.test(robotsCode),
        );
        // THE SEQUENCE: each joint starts and stops at zero rate, and the claw moves only once the
        // slide is out and only turns over the bore once it is level — the order the sweep below
        // found is the only one that clears the flower
        {
          let order = true;
          let ends = true;
          for (let i = 0; i <= 1000; i++) {
            const q = bbBoxTubePhases(i / 1000);
            if (q.swing > 0 && q.extend < 1) order = false;
            if (q.reach > 0 && q.swing < 1) order = false;
          }
          const q0 = bbBoxTubePhases(0);
          const q1 = bbBoxTubePhases(1);
          for (const k of ['lean', 'turn', 'extend', 'swing', 'reach'] as const) {
            if (q0[k] !== 0 || q1[k] !== 1) ends = false;
            const d0 = bbBoxTubePhases(1e-4)[k] - q0[k];
            const d1 = q1[k] - bbBoxTubePhases(1 - 1e-4)[k];
            if (d0 > 1e-3 || d1 > 1e-3) ends = false;
          }
          check('box tube: every phase runs 0 → 1 and leaves and arrives at zero rate', ends);
          check('box tube: the claw swings only once the slide is fully out, and turns in only once it is level', order);
        }

        const mounts = ['front', 'back', 'left', 'right', 'frontleft', 'frontright', 'backleft', 'backright'] as const;
        const sizes = [[13.5, 13.5], [18, 18], [17.5, 13.5], [15, 17]] as const;
        const mkLift = (L: number, W: number, mount: string, intakeMount: string, turret = 'center'): RobotSpec =>
          bbCoerceSpec({
            ...BB_DEFAULT_SPEC,
            length: L,
            width: W,
            bbMech: { launcher: { kind: 'turret', mount: turret, hoodDeg: 75 }, lift: { kind: 'vslide', mount }, intake: { kind: 'sweeper' } },
            intakeMount,
          } as unknown as RobotSpec);
        /** every vertex of every mesh under `root`, in `root`'s parent frame */
        const verts = (root: THREE.Object3D, pick: (m: THREE.Mesh) => boolean = () => true): THREE.Vector3[] => {
          root.updateMatrixWorld(true);
          const out: THREE.Vector3[] = [];
          root.traverse((o) => {
            const m = o as THREE.Mesh;
            if (!m.isMesh || !pick(m)) return;
            const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute;
            for (let i = 0; i < pos.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld));
          });
          return out;
        };

        // ---- THE STOWED TOWER, per build: in the frame, on the deck, inside its collider, out of
        // the centre turret's way, and under the shortest legal robot
        {
          let placeBad = '';
          let outFrame = '';
          let belowDeck = '';
          let outCollider = '';
          let topBad = '';
          let turretWorst = Infinity;
          let detached = '';
          let stowTop = 0;
          let builds = 0;
          for (const mount of mounts) {
            for (const intakeMount of ['front', 'side', 'frontback', 'back'] as const) {
              for (const [L, W] of sizes) {
                const spec = mkLift(L, W, mount, intakeMount);
                const lift = bbLiftOf(spec);
                const place = bbPlacePointLocal(spec);
                if (!lift || !place) continue;
                builds++;
                const copy = bbLiftPlaceLocal(spec);
                if (!copy || Math.abs(copy.x - place.x) > 1e-12 || Math.abs(copy.y - place.y) > 1e-12) placeBad ||= `${mount}/${intakeMount}/${L}x${W}`;
                const tube = buildBoxTube(spec, lift.mount, 9);
                const vs = verts(tube.node);
                const edgeMount = ['front', 'back', 'left', 'right'].includes(lift.mount);
                // the COERCED chassis, not the asked-for one: a lift and a turret can widen it
                const hl = spec.length / 2;
                const hw = spec.width / 2;
                const shapes = chassis3dShapes(spec, BB3_HEIGHT_MIN);
                const inShape = (v: THREE.Vector3): boolean =>
                  shapes.some((s) => {
                    const z = v.z - BB3_HEIGHT_MIN / 2;
                    if (Math.abs(z - s.cz) > s.hz + 1e-6) return false;
                    if (s.shape === 'cylinder') return Math.hypot(v.x - s.cx, v.y - s.cy) <= s.hx + 1e-6;
                    return Math.abs(v.x - s.cx) <= s.hx + 1e-6 && Math.abs(v.y - s.cy) <= s.hy + 1e-6;
                  });
                let top = 0;
                for (const v of vs) {
                  top = Math.max(top, v.z);
                  if (Math.abs(v.x) > hl + 1e-6 || Math.abs(v.y) > hw + 1e-6) outFrame ||= `${mount}/${intakeMount}/${L}x${W} (${v.x.toFixed(2)}, ${v.y.toFixed(2)})`;
                  // the pivot belt alone runs 0.05 in down into its slot in the deck
                  if (v.z < BB_DECK_Z - 0.051) belowDeck ||= `${mount}/${intakeMount} z ${v.z.toFixed(3)}`;
                  if (!inShape(v)) outCollider ||= `${mount}/${intakeMount}/${L}x${W} (${v.x.toFixed(2)}, ${v.y.toFixed(2)}, ${v.z.toFixed(2)})`;
                  // the centre turret's head sweeps a disc above its ring; an EDGE-mounted tower, the
                  // one that shares the rail's middle with it, stays out of that disc
                  if (edgeMount && v.z > BB_DECK_Z + 0.55) turretWorst = Math.min(turretWorst, Math.hypot(v.x, v.y) - BB3_TURRET_R);
                }
                stowTop = Math.max(stowTop, top);
                // ATTACHED: the pivot plates stand ON the deck, and the axle they carry runs through
                // the base tube's own foot — the tower is bolted to the robot, not floating over it
                {
                  const pivot = tube.node.getObjectByName('robot:9:tube:pivot') as THREE.Mesh;
                  const s0 = tube.stages[0] as THREE.Mesh;
                  const pb = new THREE.Box3().setFromBufferAttribute(pivot.geometry.getAttribute('position') as THREE.BufferAttribute).applyMatrix4(pivot.matrixWorld);
                  s0.geometry.computeBoundingBox();
                  const sb = s0.geometry.boundingBox!.clone().applyMatrix4(s0.matrixWorld);
                  if (Math.abs(pb.min.z - BB_DECK_Z) > 1e-6 || !(sb.min.z < BB_BOX_TUBE_Z && sb.max.z > BB_BOX_TUBE_Z) || sb.min.z <= BB_DECK_Z) {
                    detached ||= `${mount}/${intakeMount}/${L}x${W}: plates from z ${pb.min.z.toFixed(3)}, base tube ${sb.min.z.toFixed(3)}…${sb.max.z.toFixed(3)}, axle ${BB_BOX_TUBE_Z}`;
                  }
                }
                const liftTop = Math.max(...bbMechEnvelopes(spec, 29).filter((e) => e.what === 'liftColumn').map((e) => e.top));
                if (Math.abs(liftTop - top) > 1e-6 || top > BB3_HEIGHT_MIN) topBad ||= `${mount}/${intakeMount}/${L}x${W}: drawn ${top.toFixed(3)} collider ${liftTop.toFixed(3)}`;
                disposeRobotGroup(tube.node);
              }
            }
          }
          check('box tube: the renderer’s placement point and the collider’s are one number on every build', placeBad === '' && builds > 100, placeBad || `${builds} builds`);
          check('box tube: STOWED, every part is inside the frame rail — R101’s starting cube', outFrame === '', outFrame);
          check('box tube: nothing hangs below the deck (only the pivot belt, into its slot)', belowDeck === '', belowDeck);
          check('box tube: the tower is ATTACHED — its pivot plates stand on the deck and their axle runs through the base tube’s foot', detached === '', detached);
          check('box tube: every drawn vertex of the stowed tower is inside the chassis compound — no part of it is a ghost', outCollider === '', outCollider);
          check(
            'box tube: the tower’s collider stops at its drawn top, and that top fits under the shortest legal robot',
            topBad === '',
            topBad || `drawn top ≤ ${stowTop.toFixed(3)} in vs ${BB3_HEIGHT_MIN}`,
          );
          check(
            'box tube: the stowed tower stays out of a centre turret’s swept disc — the old cradle ran 2.3 in into its ring',
            turretWorst > 0,
            `nearest ${turretWorst.toFixed(3)} in outside ${BB3_TURRET_R}`,
          );
        }

        // ---- 2D = 3D: the sprite and the builder schematic fill the boxes the 3D base is built from
        {
          const drawSrc = codeLines(join(BIOBUZZ_DIR, 'drawRobot.ts')).join('\n');
          const previewSrc = codeLines(join(BIOBUZZ_DIR, 'RobotPreview.tsx')).join('\n');
          check(
            'box tube 2D: the sprite and the builder draw the stowed tower from the shared boxes, and pose it with the shared solve',
            /for \(const b of g\.boxes\)/.test(drawSrc) && /bbBoxTubePose\(/.test(drawSrc) && /g\.boxes/.test(previewSrc),
          );
          let worst = 0;
          for (const mount of mounts) {
            const spec = mkLift(15, 17, mount, 'front');
            const lift = bbLiftOf(spec)!;
            const place = bbPlacePointLocal(spec);
            const g = bbBoxTubeGlyph(spec, lift.mount, place);
            const tube = buildBoxTube(spec, lift.mount, 9);
            tube.node.updateMatrixWorld(true);
            const s0 = tube.stages[0] as THREE.Mesh;
            s0.geometry.computeBoundingBox();
            const bb = s0.geometry.boundingBox!.clone().applyMatrix4(s0.matrixWorld);
            const h0 = BB_BOX_TUBE_SECTIONS[0] / 2;
            const mast = bbTowerBoxRobot(g.frame, { what: 'mast', u0: -h0, u1: h0, v0: -h0, v1: h0, z0: 0, z1: 0 });
            worst = Math.max(worst, Math.abs(bb.min.x - mast.x0), Math.abs(bb.max.x - mast.x1), Math.abs(bb.min.y - mast.y0), Math.abs(bb.max.y - mast.y1));
            disposeRobotGroup(tube.node);
          }
          check('box tube 2D = 3D: the base tube the sprite fills is the base tube the scene builds', worst < 1e-6, `worst ${worst.toExponential(2)} in`);
        }

        // ---- THE END BAR GIVES WAY for a tube on its rail, rather than burying the pivot
        {
          const spec = mkLift(15, 17, 'back', 'front');
          const m = bbFrontMarks(spec);
          const bars = buildFrontMarks(spec, 9).find((n) => n.name === 'robot:9:rear:bar')!;
          const g = bbBoxTubeGlyph(spec, 'back', bbPlacePointLocal(spec));
          const base = g.boxes.filter((b) => b.what !== 'claw').map((b) => bbTowerBoxRobot(g.frame, b));
          const overlap = verts(bars).some((v) => base.some((b) => v.x > b.x0 + 1e-6 && v.x < b.x1 - 1e-6 && v.y > b.y0 + 1e-6 && v.y < b.y1 - 1e-6 && v.z < b.z1));
          check(
            'box tube: a back-mounted tube splits the rear rail round its pivot, and no bar passes through it',
            bbEndBarSegments(m.rear).length === 2 && !overlap && bbEndBarSegments(bbFrontMarks({ ...spec, bbMech: { ...spec.bbMech!, lift: null } }).rear).length === 1,
            JSON.stringify(m.rear.pieces),
          );
        }

        // ---- THE DEPLOY, against the FLOWER'S REAL SOLID ------------------------------------------
        //
        // The envelope is re-measured off the shipped `field.glb` every run (`flower_0` is F1, whose
        // inward normal is +x, so its local frame is the world one), and it is a HOLLOW column: a ray
        // at (z, azimuth) crosses solid between an inner and an outer radius, and the middle is the
        // bore an element is placed INTO. `clearOf` is the radial distance to that shell, negative
        // inside it; both take the max/min over the neighbouring bins, because a vertex grid
        // under-reads a surface between its own vertices.
        const ENV_DZ = 0.05;
        const ENV_NZ = Math.ceil(24 / ENV_DZ);
        const ENV_NA = 72;
        const env = new Float64Array(ENV_NZ * ENV_NA);
        const envIn = new Float64Array(ENV_NZ * ENV_NA).fill(Infinity);
        let envMax = 0;
        let envVerts = 0;
        {
          const f0 = FIELD_GLB_SCENE?.getObjectByName('flower_0') ?? null;
          if (f0) {
            f0.updateMatrixWorld(true);
            const cx = -68.0447; // F1 top-bore centre, `field-measurements.json`
            const cy = -23.3924;
            const v = new THREE.Vector3();
            f0.traverse((o) => {
              const m = o as THREE.Mesh;
              if (!(m as { isMesh?: boolean }).isMesh) return;
              const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute;
              for (let i = 0; i < pos.count; i++) {
                v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
                const r = Math.hypot(v.x - cx, v.y - cy);
                let th = Math.atan2(v.y - cy, v.x - cx);
                if (th < 0) th += Math.PI * 2;
                const zi = Math.max(0, Math.min(ENV_NZ - 1, Math.floor(v.z / ENV_DZ)));
                const ai = Math.min(ENV_NA - 1, Math.floor((th / (Math.PI * 2)) * ENV_NA));
                const k = zi * ENV_NA + ai;
                if (r > env[k]) env[k] = r;
                if (r < envIn[k]) envIn[k] = r;
                if (r > envMax) envMax = r;
                envVerts++;
              }
            });
          }
        }
        check(
          'box tube: the flower envelope came off the SHIPPED asset, not a constant (else every check below is vacuous)',
          envVerts > 4000 && envMax > 4,
          `${envVerts} vertices, widest ${envMax.toFixed(3)} in`,
        );
        const envAt = (z: number, th: number): number => {
          if (z < 0 || z >= ENV_NZ * ENV_DZ) return 0;
          const zi = Math.floor(z / ENV_DZ);
          let t = th;
          while (t < 0) t += Math.PI * 2;
          const ai = Math.min(ENV_NA - 1, Math.floor((t / (Math.PI * 2)) * ENV_NA));
          let m = 0;
          for (let dz = -1; dz <= 1; dz++) {
            const zz = zi + dz;
            if (zz < 0 || zz >= ENV_NZ) continue;
            for (let da = -1; da <= 1; da++) {
              const e = env[zz * ENV_NA + ((ai + da + ENV_NA) % ENV_NA)];
              if (e > m) m = e;
            }
          }
          return m;
        };
        const clearOf = (z: number, th: number, rad: number): number => {
          if (z < 0 || z >= ENV_NZ * ENV_DZ) return Infinity;
          const zi = Math.floor(z / ENV_DZ);
          let t = th;
          while (t < 0) t += Math.PI * 2;
          const ai = Math.min(ENV_NA - 1, Math.floor((t / (Math.PI * 2)) * ENV_NA));
          let out = 0;
          let inn = Infinity;
          for (let dz = -1; dz <= 1; dz++) {
            const zz = zi + dz;
            if (zz < 0 || zz >= ENV_NZ) continue;
            for (let da = -1; da <= 1; da++) {
              const k = zz * ENV_NA + ((ai + da + ENV_NA) % ENV_NA);
              if (env[k] > out) out = env[k];
              if (envIn[k] < inn) inn = envIn[k];
            }
          }
          if (out <= 0) return Infinity;
          if (rad >= out) return rad - out;
          if (rad <= inn) return inn - rad;
          return -Math.min(out - rad, rad - inn);
        };
        // the constant the claw reach is sized from has to cover the asset, in the field half
        {
          let worstUnder = 0;
          let atDeg = 0;
          for (let d = 0; d <= 90; d += 1) {
            const th = (d * Math.PI) / 180;
            let measured = 0;
            for (const sign of [1, -1] as const) {
              for (let z = 0; z < BB_FLOWER_TOP_Z; z += ENV_DZ) measured = Math.max(measured, envAt(z, sign * th));
            }
            const under = measured - bbFlowerOuterR(th);
            if (under > worstUnder) {
              worstUnder = under;
              atDeg = d;
            }
          }
          check(
            'box tube: BB_FLOWER_OUTER_R covers the asset it was measured from, at every approach angle',
            worstUnder <= 0.001,
            `worst shortfall ${worstUnder.toFixed(4)} in at ${atDeg}°; table ${BB_FLOWER_OUTER_MIN}…${BB_FLOWER_OUTER_MAX}, bore ${BB_FLOWER_OPEN_R.toFixed(3)}`,
          );
          const topHalf = BB_BOX_TUBE_SECTIONS[BB_BOX_TUBE_SECTIONS.length - 1] / 2;
          check(
            'box tube: the claw reaches far enough that the mast stands clear of the widest top plate',
            BB_BOX_TUBE_CLAW_REACH >= BB_FLOWER_OUTER_MAX + topHalf + BB_BOX_TUBE_FLOWER_GAP,
            `${BB_BOX_TUBE_CLAW_REACH} vs ${BB_FLOWER_OUTER_MAX} + ${topHalf} + ${BB_BOX_TUBE_FLOWER_GAP}`,
          );
        }

        const footRect = (f: (typeof BB_FLOWERS)[number]) => {
          const n = FLOWER_MOUTH[f.wall];
          const wx = f.x - n.x * BB_FLOWER_D;
          const wy = f.y - n.y * BB_FLOWER_D;
          const half = BB_FLOWER_FOOT.along / 2;
          const deep = BB_FLOWER_FOOT.deep / 2;
          return { hx: n.x === 0 ? half : deep, hy: n.y === 0 ? half : deep, cx: wx + n.x * deep, cy: wy + n.y * deep };
        };
        // SAT between the robot's rotated footprint and the axis-aligned foot
        const onFoot = (
          px: number, py: number, hd: number,
          fx: { front: number; rear: number; half: number },
          rect: { hx: number; hy: number; cx: number; cy: number },
        ): boolean => {
          const c = Math.cos(hd);
          const s = Math.sin(hd);
          const cx = px + (c * (fx.front - fx.rear)) / 2;
          const cy = py + (s * (fx.front - fx.rear)) / 2;
          const hl2 = (fx.front + fx.rear) / 2;
          for (const [ax, ay] of [[1, 0], [0, 1], [c, s], [-s, c]] as const) {
            const rA = Math.abs(ax) * rect.hx + Math.abs(ay) * rect.hy;
            const rB = Math.abs(ax * c + ay * s) * hl2 + Math.abs(-ax * s + ay * c) * fx.half;
            if (Math.abs((cx - rect.cx) * ax + (cy - rect.cy) * ay) > rA + rB) return false;
          }
          return true;
        };

        let poses = 0;
        let skippedFoot = 0;
        let clawErr = 0;
        let short = 0;
        let bad = 0;
        let worstPen = 0;
        let worstGap = Infinity;
        let worstWhat = '';
        let gapWhat = '';
        let nearCount = 0;
        let lowest = Infinity;
        let leanLo = Infinity;
        let leanHi = -Infinity;
        const EASES = 20;
        const TUBE_LINES = [[1, 1], [1, -1], [-1, 1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]] as const;
        const p = new THREE.Vector3();
        for (const mount of mounts) {
          for (const intakeMount of ['front', 'side', 'frontback'] as const) {
            for (const [L, W] of [[13.5, 13.5], [18, 18], [17.5, 13.5]] as const) {
              const spec = mkLift(L, W, mount, intakeMount);
              const lift = bbLiftOf(spec);
              const place = bbPlacePointLocal(spec);
              if (!lift || !place) continue;
              const tube = buildBoxTube(spec, lift.mount, 9);
              const holder = new THREE.Group();
              holder.add(tube.node);
              const rig = tube.rig;
              const topHalf = BB_BOX_TUBE_SECTIONS[BB_BOX_TUBE_SECTIONS.length - 1] / 2;
              const armLen = BB_BOX_TUBE_CLAW_REACH - BB_BOX_TUBE_WRIST_E - BB_BOX_TUBE_PALM_BACK;
              const world = mkWorld('match', 11, spec);
              const r = world.robots[0];
              const fx = bbFootprint(spec);
              for (let fi = 0; fi < BB_FLOWERS.length; fi++) {
                const f = BB_FLOWERS[fi];
                const rect = footRect(f);
                const nrm = FLOWER_MOUTH[f.wall];
                for (let h = 0; h < 12; h++) {
                  const heading = (h * Math.PI * 2) / 12;
                  const c = Math.cos(heading);
                  const s = Math.sin(heading);
                  const px = place.x * c - place.y * s;
                  const py = place.x * s + place.y * c;
                  for (const off of [0, 0.9, 1.9]) {
                    for (let a = 0; a < 6; a++) {
                      const th = (a * Math.PI * 2) / 6;
                      r.heading = heading;
                      r.pos.x = f.x + Math.cos(th) * off - px;
                      r.pos.y = f.y + Math.sin(th) * off - py;
                      if (bbFlowerInReach(world, r) !== fi) continue;
                      // a pose the FLOWER FOOT or the PERIMETER WALL forbids is not a pose
                      if (onFoot(r.pos.x, r.pos.y, heading, fx, rect)) {
                        skippedFoot++;
                        continue;
                      }
                      {
                        const hl2 = (fx.front + fx.rear) / 2;
                        const cx2 = r.pos.x + (c * (fx.front - fx.rear)) / 2;
                        const cy2 = r.pos.y + (s * (fx.front - fx.rear)) / 2;
                        const ex = Math.abs(c) * hl2 + Math.abs(s) * fx.half;
                        const ey = Math.abs(s) * hl2 + Math.abs(c) * fx.half;
                        if (Math.abs(cx2) + ex > BB_HALF_X || Math.abs(cy2) + ey > BB_HALF_Y) continue;
                      }
                      poses++;
                      holder.position.set(r.pos.x, r.pos.y, 0);
                      holder.rotation.set(0, 0, heading);
                      const dx = f.x - r.pos.x;
                      const dy = f.y - r.pos.y;
                      const pose = bbBoxTubePose(
                        rig.frame,
                        rig.stages,
                        { x: dx * c + dy * s, y: -dx * s + dy * c },
                        { x: nrm.x * c + nrm.y * s, y: -nrm.x * s + nrm.y * c },
                      );
                      leanLo = Math.min(leanLo, pose.lean);
                      leanHi = Math.max(leanHi, pose.lean);
                      // the sizing covered it: no pose asks for more slide than the stages have
                      const want = (Math.hypot(pose.s, BB_FLOWER_TOP_Z + BB_BOX_TUBE_TIP_CLEAR - BB_BOX_TUBE_Z) - rig.stages.retracted) / rig.stages.moving;
                      if (want > rig.stages.travel + 1e-9) short++;
                      let poseWorst = Infinity;
                      let poseWhat = '';
                      let curE = 0;
                      const test = (what: string, half: number): void => {
                        if (p.z < 0) return;
                        const ax2 = p.x - f.x;
                        const ay2 = p.y - f.y;
                        const rad = Math.hypot(ax2, ay2);
                        if (rad - half > envMax) return;
                        const thq = Math.atan2(ax2 * nrm.y - ay2 * nrm.x, ax2 * nrm.x + ay2 * nrm.y);
                        const cl = clearOf(p.z, thq, rad) - half;
                        if (cl < poseWorst) {
                          poseWorst = cl;
                          poseWhat = `${what} at e ${curE.toFixed(2)}, z ${p.z.toFixed(2)}, r ${rad.toFixed(2)}, ${((thq * 180) / Math.PI).toFixed(0)}°`;
                        }
                      };
                      for (let ei = 0; ei <= EASES; ei++) {
                        const e = ei / EASES;
                        curE = e;
                        poseBoxTubeRig(rig, tube.stages, bbBoxTubeJoints(rig.frame, pose, e));
                        holder.updateMatrixWorld(true);
                        // every TUBE, along its four edges and the middles of its four faces — the
                        // drawn box itself, not an axis with a radius round it
                        for (let i = 0; i < tube.stages.length; i++) {
                          const m = tube.stages[i].matrixWorld;
                          const hw2 = BB_BOX_TUBE_SECTIONS[i] / 2;
                          for (const [ex, ey] of TUBE_LINES) {
                            for (let k = 0; k <= 12; k++) {
                              p.set(ex * hw2, ey * hw2, -BB_BOX_TUBE_BASE_BELOW + (k / 12) * rig.stages.sectionLen).applyMatrix4(m);
                              if (k === 0) lowest = Math.min(lowest, p.z);
                              test(`s${i}`, 0);
                            }
                          }
                        }
                        // the wrist block and the yoke, at the 27 points of each box's own grid
                        const box3 = (m: THREE.Matrix4, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, what: string): void => {
                          for (const fx2 of [0, 0.5, 1]) {
                            for (const fy of [0, 0.5, 1]) {
                              for (const fz of [0, 0.5, 1]) {
                                p.set(x0 + (x1 - x0) * fx2, y0 + (y1 - y0) * fy, z0 + (z1 - z0) * fz).applyMatrix4(m);
                                test(what, 0);
                              }
                            }
                          }
                        };
                        const wh = BB_BOX_TUBE_WRIST_HALF;
                        box3(rig.level.matrixWorld, -wh, wh, -wh * 0.8, wh * 0.8, 0, BB_BOX_TUBE_WRIST_TOP, 'wrist');
                        box3(rig.yaw.matrixWorld, wh - 0.25, BB_BOX_TUBE_YOKE_OUT, -BB_BOX_TUBE_CLAW_HALF, BB_BOX_TUBE_CLAW_HALF, BB_BOX_TUBE_WRIST_H - 0.15, BB_BOX_TUBE_WRIST_TOP, 'yoke');
                        for (let k = 0; k <= 8; k++) {
                          p.set(0, 0, -(k / 8) * armLen).applyMatrix4(rig.swing.matrixWorld);
                          test('arm', (Math.hypot(BB_BOX_TUBE_ARM_T, BB_BOX_TUBE_ARM_W)) / 2);
                        }
                        for (const jw of rig.jaws) {
                          for (let k = 0; k <= 6; k++) {
                            p.set(0, 0, -(k / 6) * BB_BOX_TUBE_JAW_L).applyMatrix4(jw.matrixWorld);
                            test('jaw', BB_BOX_TUBE_JAW_H / 2);
                          }
                        }
                        void topHalf;
                        // FULLY OUT, the claw is over the bore — measured on the drawn marker
                        if (ei === EASES) {
                          const claw = tube.node.getObjectByName('robot:9:tube:claw')!;
                          claw.getWorldPosition(p);
                          clawErr = Math.max(clawErr, Math.hypot(p.x - f.x, p.y - f.y), Math.abs(p.z - (BB_FLOWER_TOP_Z + BB_BOX_TUBE_TIP_CLEAR + BB_BOX_TUBE_WRIST_H)));
                        }
                      }
                      if (poseWorst < 0) {
                        bad++;
                        if (-poseWorst > worstPen) {
                          worstPen = -poseWorst;
                          worstWhat = `${mount}/${intakeMount}/${L}x${W} F${fi + 1}: ${poseWhat}`;
                        }
                      } else if (poseWorst < BB_BOX_TUBE_FLOWER_GAP && ++nearCount && poseWorst < worstGap) {
                        worstGap = poseWorst;
                        gapWhat = `${mount}/${intakeMount}/${L}x${W} F${fi + 1}: ${poseWhat}`;
                      }
                    }
                  }
                }
              }
              disposeRobotGroup(tube.node);
            }
          }
        }
        check('box tube deploy sweep: it found in-reach, collision-legal poses to measure at all', poses > 2000 && skippedFoot > 0, `${poses} poses, ${skippedFoot} dropped on a flower foot`);
        check(
          'box tube: FULLY OUT, the drawn claw is over the FLOWER’s bore on every pose — the flush pose included',
          clawErr < 1e-6,
          `worst ${clawErr.toExponential(2)} in over ${poses} poses`,
        );
        check('box tube: ...and no pose asks for more slide than the stages have', short === 0, `${short} poses short`);
        check(
          'box tube: the drawn tower, wrist and claw clear the flower’s real solid at every ease of every pose',
          bad === 0,
          bad ? `${bad}/${poses} meshing, worst ${worstPen.toFixed(3)} in (${worstWhat})` : `0/${poses}`,
        );
        // the tightest pose is a CORNER tube reaching along the wall, whose yoke passes the end of
        // the flower's wall-side backstop (z 22.0–22.65); the mast itself keeps the plate margin
        check(
          '...with clear air, not a tangency that rounds the right way',
          worstGap > 0.02,
          `tightest ${worstGap === Infinity ? 'n/a' : worstGap.toFixed(3)} in (${gapWhat}); ${nearCount} of ${poses} poses under ${BB_BOX_TUBE_FLOWER_GAP}`,
        );
        check(
          'box tube: the slide stands UP — it leans a few degrees, never lies down',
          leanLo > (70 * Math.PI) / 180 && leanHi < (100 * Math.PI) / 180,
          `${((leanLo * 180) / Math.PI).toFixed(1)}° … ${((leanHi * 180) / Math.PI).toFixed(1)}°`,
        );
        check(
          'box tube: no tube dips into the deck at any ease (the old arm’s tails swung 1.6 in into it)',
          lowest > BB_DECK_Z,
          `lowest tube corner z ${lowest.toFixed(3)} vs deck ${BB_DECK_Z}`,
        );
      }

      // ── #15: THE DECK IS ONE NUMBER, AND IT IS THE SIM'S ───────────────────────────────
      //
      // ⚠️ THIS BLOCK USED TO ADD UP THE MUZZLE FROM SOURCE LITERALS — deck + head lift + an exit
      // left at the head's own origin — and compare the total to `BB_LAUNCH_Z0`. It passed every
      // time, because all three literals were there and they did add up. What it could not see is
      // that the total was only right AT ONE ELEVATION, which is the whole of the 2026-09-19
      // report. The muzzle is measured off the built mesh now, at 41 pitches, in the block above.
      // What is left here is the one statement that is still a statement about SOURCE: the deck
      // is not a second number.
      {
        check(
          'the drivetrain’s side plate IS the sim’s deck — imported, not a local 4.6',
          /const BB_PLATE_H = BB_DECK_Z;/.test(robotsCode) &&
            /export const BB_DRIVETRAIN_H = BB_PLATE_H;/.test(robotsCode) &&
            /\bBB_DECK_Z,/.test(robotsCode.slice(0, robotsCode.indexOf("} from '../config'"))),
          `BB_DECK_Z=${BB_DECK_Z}`,
        );
      }
    }

    const statsSrc = readFileSync(join(SCENE_DIR, 'renderStats.ts'), 'utf8');
    // the ATTRIBUTE, not the word: the file's own header explains at length why it does not
    // carry one, and a grep for the bare string finds that explanation
    check(
      'the overlay is NOT a HUD band (a diagnostic must not reframe the shot)',
      !/setAttribute\(\s*['"]data-hud-band/.test(statsSrc),
    );
  }

  // == LANE A (FIELD RENDER) -- the 2026-09-18 playtest's field items =======================
  //
  // Source + data checks only: this lane has no DOM and no `three`, and every one of these
  // guards a thing that is invisible until somebody looks at the field from the right angle.
  {
    const glbSrc = readFileSync(join(SCENE_DIR, 'renderFieldGlb.ts'), 'utf8');
    const fieldSrc = readFileSync(join(SCENE_DIR, 'renderField.ts'), 'utf8');
    const drawSrc = readFileSync(join(BIOBUZZ_DIR, 'drawField.ts'), 'utf8');

    // ITEM 1 -- CLEAR PLASTIC. The STEP paints clear polycarbonate the same placeholder white it
    // paints solid white parts, so the decision is a per-(node, material) rule in the loader. The
    // regression to catch is someone keying it on the material name alone: `plastic#e6e6e6` is a
    // clear CELL skin in a tray node and an opaque ACM logo board in the shared frame, and one
    // shared cache entry would hand both the same answer.
    check(
      'the clear-plastic rule is keyed on the NODE as well as the material (one glTF material name, two answers)',
      /function isClearPanel\([^)]*family: NodeFamily\)/.test(glbSrc) && glbSrc.includes("family === 'hive_tray'"),
    );
    check('the material cache key carries the node family', glbSrc.includes('@${here}'));
    // THE 2026-09-19 RE-TUNE. A clear panel is what the LAYERS sum to, so `FrontSide` is the
    // policy on BOTH paths — the first pass's `DoubleSide` doubled every surface in a line of
    // sight and the cell skins read as white boards. Read out of `clearPanelMaterial` ITSELF,
    // not out of the whole file: both files build opaque-ish decorations (`mat()`, the holding-box
    // sign) that are legitimately `DoubleSide`, and a file-wide grep cannot tell them apart.
    const panelMat = (src: string): string => {
      const at = src.indexOf('function clearPanelMaterial');
      const end = src.indexOf('\n}', at);
      return at < 0 || end < 0 ? '' : src.slice(at, end);
    };
    {
      const body = panelMat(glbSrc);
      // a clear panel is four things, not just a low opacity -- see the policy header
      check('a clear panel damps the environment map (what made these read as solid white)', body.includes('CLEAR_ENV_INTENSITY'));
      // ⚠️ `depthWrite: false` STAYS and `FrontSide` is GONE -- the second is the 2026-09-19
      // culling fix and the two are unrelated: depth-writing would let one clear panel occlude
      // another drawn after it, while the SIDE decides whether a sheet exists from behind at all.
      check('a clear panel still never writes depth', /depthWrite: false/.test(body));
    }
    // ⚠️ AND THERE IS ONLY ONE OF THEM NOW (2026-09-19, the owner's SECOND back-panel report).
    // This used to be a pair of checks comparing TWO `clearPanelMaterial`s -- one per path -- on
    // the two numbers a regex could reach, which is how the fallback field came to agree about
    // its opacities and about nothing else: the Fresnel alpha, the un-attenuated reflection and
    // the restored mirror all landed on the CAD path alone. A constants-path driver was looking
    // at the material from before the fix. The fallback imports this one instead, so the two
    // paths cannot drift at all rather than cannot drift in two places.
    {
      check(
        'the fallback field builds NO clear-panel material of its own',
        !fieldSrc.includes('function clearPanelMaterial'),
      );
      check(
        '...it imports the CAD path’s two clear surfaces by name',
        /import \{[^}]*\bcellPanelMaterial\b/s.test(fieldSrc) && /import \{[^}]*\bwallPanelMaterial\b/s.test(fieldSrc),
      );
      check(
        '...and keeps no second opacity of its own to drift',
        !/const (CELL|WALL)_OPACITY =/.test(fieldSrc),
      );
      // ⚠️ AND A CELL SKIN AND A WALL ARE NOT THE SAME CALL. They differ in two numbers and both
      // matter: the skin is denser AND it carries the veil. A `clearPanelMaterial(...)` written
      // out longhand anywhere else is how one of the two would quietly get the other's answer.
      check(
        'the two clear surfaces are built in exactly one place each',
        /export function cellPanelMaterial\(\): THREE\.Material \{\s*return clearPanelMaterial\(CELL_PANEL_OPACITY, PANEL_VEIL\);/.test(glbSrc) &&
          /export function wallPanelMaterial\(\): THREE\.Material \{\s*return clearPanelMaterial\(WALL_PANEL_OPACITY\);/.test(glbSrc),
      );
      check(
        '...and the perimeter wall takes NO veil (the 2026-09-18 white-board report stands)',
        !/wallPanelMaterial\(\)[\s\S]{0,120}PANEL_VEIL/.test(glbSrc) && clearPanelVeilAt(0, 0.08, 0.9) === 0,
      );
      const num = (src: string, name: string): number => {
        const m = new RegExp(`const ${name} = ([\\d.]+);`).exec(src);
        return m ? Number(m[1]) : NaN;
      };
      // the re-tune's DIRECTION, so nobody walks the file back to the first pass: a cell skin is
      // denser than the perimeter, and both are far below the rejected 0.22.
      //
      // ⚠️ AND THE CELL SKIN IS BACK AT 0.13, ON PURPOSE. Raising it to 0.18 was tried and
      // MEASURED on 2026-09-19: it moved the back view by 0.1 of a level, because alpha is a
      // multiplier on `bg - tint` and the ground behind a hive IS the tint's own value. What
      // answers that report is the VEIL, which adds; the opacity went back to where the
      // white-board re-tune had put it.
      const cell = num(glbSrc, 'CELL_PANEL_OPACITY');
      const wall = num(glbSrc, 'WALL_PANEL_OPACITY');
      check(
        'a clear panel is nearly invisible face-on, and a cell skin is the denser of the two',
        wall > 0 && wall <= 0.12 && cell > wall && cell <= 0.15,
        `wall ${wall}, cell ${cell}`,
      );
      check('the perimeter wall is UNCHANGED by the cell re-tune (0.08, measured)', wall === 0.08, `${wall}`);
    }

    // ITEM 3 -- THE STALE TRAY BRACES. `convert.py` files all eight `10.5in Churro Lite` as
    // `hive_frame`, but they ride the tray: in `field-colliders.json` they sit at the tray's own
    // 30-degree capture pose in a mirrored pair, which a static part cannot do. The loader moves
    // them back onto the tray; these checks prove the CLAIM about the data, so the day the
    // pipeline files them correctly this fails loudly rather than the reparent quietly doing
    // nothing.
    check(
      'the loader reparents the tray braces onto the tray group',
      glbSrc.includes('function reparentTrayBraces') && glbSrc.includes('braceTris'),
    );
    {
      const colliders = JSON.parse(readFileSync(join(root, 'public', 'models', 'biobuzz', 'field-colliders.json'), 'utf8')) as {
        statics: { name: string; points: number[] }[];
      };
      const braces = colliders.statics.filter((s) => s.name.includes('churro'));
      check('the CAD still files the eight tray braces as hive_frame statics (the defect this works around)', braces.length === 8, `${braces.length}`);
      let inBand = 0;
      let others = 0;
      for (const s of colliders.statics) {
        if (!s.name.startsWith('hive_')) continue;
        let hit = false;
        for (let i = 0; i < s.points.length; i += 3) {
          const y = s.points[i + 1];
          const z = s.points[i + 2];
          if (z >= 46 || (Math.abs(y) >= 11.5 && z >= 36)) hit = true;
        }
        if (s.name.includes('churro')) {
          if (hit) inBand++;
        } else if (hit) others++;
      }
      check('all eight braces fall inside the loader selector band', inBand === 8, `${inBand}/8`);
      check('and no other hive_frame static does (the selector cannot take a leg or a bracket)', others === 0, `${others}`);
    }

    // ITEM 8 -- THE HUMAN PLAYER'S NECTAR HOLDING BOX. The unlabelled CAD box in the drive team
    // area is hidden and the STANDARD HOLDING BOX (`am-5706 Artifact Tray`, the same part, at its
    // own CAD dimensions, drawn the way DECODE draws its human-player box) stands ON THE FLOOR
    // outside the perimeter instead, reading its count off `world.balls` (the same balls the HUD
    // counts) rather than storing one. 2026-09-19: it replaced a bespoke shelf on legs at table
    // height -- "it should use the standard holding box instead of this table thing".
    //
    // 2026-09-19, second pass -- the owner's three: the box MOVED clear of the score bar, the 3D
    // count plate over it is GONE, and the 2D field draws the same box. The dimensions and the
    // place now live in `src/games/biobuzz/nectarBox.ts` so both renderers read one copy; these
    // checks are against THAT module's exported geometry, not against a literal in either
    // renderer, because a literal is what let the two views disagree in the first place.
    check('the unlabelled CAD `stations` tray is hidden on the GLB path', fieldSrc.includes('fg.stations.visible = false'));
    {
      // THE BOX'S NECTAR ARE THE FIELD'S (owner, 2026-11-04: "the nectar in the box should match the
      // graphics of the nectar in the field"). The box used to fill itself with plain spheres of its
      // own, smooth and glossy beside the perforated field NECTAR on High; each `stock` NECTAR is now
      // drawn in its slot by `updateBiobuzzElements`, through the field's own instanced mesh.
      const els = buildBiobuzzElements('sphere');
      const w = createBiobuzzWorld('match', 1, [], undefined, '3d');
      const drawn = (): { x: number; y: number; z: number }[] => {
        const out: { x: number; y: number; z: number }[] = [];
        const m = new THREE.Matrix4();
        const p = new THREE.Vector3();
        const q = new THREE.Quaternion();
        const sc = new THREE.Vector3();
        for (let i = 0; i < els.nectar.count; i++) {
          els.nectar.getMatrixAt(i, m);
          m.decompose(p, q, sc);
          if (sc.x > 0) out.push({ x: p.x, y: p.y, z: p.z });
        }
        return out;
      };
      // instance matrices are float32: ~1e-5 in at the box's distance from the origin
      const inSlots = (pts: { x: number; y: number; z: number }[], a: Alliance, n: number): boolean =>
        Array.from({ length: n }, (_, i) => bbNectarBoxSlot(a, i)).every((s) =>
          pts.some((p) => Math.hypot(p.x - s.x, p.y - s.y) < 1e-3 && Math.abs(p.z - (BB_BOX_T + BB_NECTAR_R)) < 1e-3),
        );
      updateBiobuzzElements(els, w);
      const staged = drawn();
      const stock = (a: Alliance): number => w.balls.filter((b) => b.state.kind === 'stock' && b.state.alliance === a).length;
      check(
        "the box's NECTAR are drawn by the field's NECTAR mesh, one per `stock` ball, resting on the box floor",
        stock('red') === 5 && stock('blue') === 5 && inSlots(staged, 'red', 5) && inSlots(staged, 'blue', 5),
        `${staged.length} drawn`,
      );
      check(
        "renderField.ts builds no NECTAR of its own any more",
        !/beads|SphereGeometry\(BB_NECTAR_R/.test(fieldSrc) && !fieldSrc.includes('updateNectarBoxes'),
      );
      // a human player's entry flips one to `ground`: the box shows one fewer, and it is on the field
      const entered = w.balls.find((b) => b.state.kind === 'stock' && b.state.alliance === 'red')!;
      entered.state = { kind: 'ground' };
      entered.pos = { x: -40, y: 50 };
      w.tick += 1;
      updateBiobuzzElements(els, w);
      const after = drawn();
      check(
        'an entered NECTAR leaves the box: four in its slots, and it is drawn where it entered',
        inSlots(after, 'red', 4) && !inSlots(after, 'red', 5) && after.some((p) => Math.hypot(p.x + 40, p.y - 50) < 1e-3),
      );
    }
    {
      // the CAD part's own footprint, off `docs/biobuzz/field-cad-audit.md`'s bbox for
      // `am-5706 Artifact Tray` (71.650, -7.875, -0.589 -> 81.900, 7.875, 2.411). Checked on the
      // SHARED module's exports, which is what both renderers build from.
      for (const [name, got, want] of [
        ['depth', BB_BOX_DEPTH, 10.25],
        ['length', BB_BOX_LEN, 15.75],
        ['height', BB_BOX_H, 3],
      ] as const) {
        check(`the holding box uses the CAD tray's ${name} (${want} in)`, Math.abs(got - want) < 1e-9, `${got}`);
      }
      // ON THE GROUND. The shelf sat at z = 30 on legs; the box's floor slab is half its own
      // thickness off the tiles and the beads rest on that slab, so nothing floats.
      check('the holding box floor slab sits ON the tiles', fieldSrc.includes('floorSlab.position.set(cx, cy, BB_BOX_T / 2)'));
      // NO COPLANAR BLACK-ON-RED (owner, 2026-09-21: "the black part and the red part is
      // meshing"): the dark slab is inset one wall thickness, so it never shares an outer face
      // with an alliance wall.
      check(
        'the holding box floor slab is INSET inside its walls — no face shared with a wall\'s outer face',
        fieldSrc.includes('new THREE.BoxGeometry(BB_BOX_DEPTH - 2 * BB_BOX_T, BB_BOX_LEN - 2 * BB_BOX_T, BB_BOX_T)') &&
          !fieldSrc.includes('new THREE.BoxGeometry(BB_BOX_DEPTH, BB_BOX_LEN, BB_BOX_T)'),
      );
      for (const gone of ['RACK_SHELF_Z', 'RACK_SHELF_T', 'RACK_DEPTH', ':leg', ':lip']) {
        check(`the shelf-on-legs geometry is gone (${gone})`, !fieldSrc.includes(gone), gone);
      }
    }

    // ITEM 8a -- THE 3D "NECTAR LEFT" BILLBOARD IS GONE (owner, 2026-09-19: "Get rid of the
    // in-game 3d display"). A canvas plate hung over the box and was repainted whenever the
    // count changed. Deleting the MESH alone would have left a live `CanvasTexture` on the box
    // handle, which `disposeObject3D` never reaches because it only walks what is still in the
    // graph -- so the checks are that the plate, its canvas, its texture and the handle field
    // are all gone, not just that the mesh stopped being added.
    for (const gone of ['drawBoxSign', 'BOX_SIGN_W', 'BOX_SIGN_H', ':sign']) {
      check(`the holding box's 3D count plate is gone (${gone})`, !fieldSrc.includes(gone), gone);
    }
    {
      // scoped to the BUILDER, not the file: `buildFloorTexture` legitimately makes a canvas
      // texture for the tile seam grid, and a file-wide grep cannot tell the two apart.
      const at = fieldSrc.indexOf('function buildNectarBox(');
      const body = at < 0 ? '' : fieldSrc.slice(at, fieldSrc.indexOf('function buildNectarBoxes', at));
      check(
        'the box builder makes no canvas, no texture and no billboard at all',
        body.length > 0 && !/canvas|Texture|PlaneGeometry|lookAt/i.test(body),
      );
      check(
        'and `BbNectarBox` is the group alone, with nothing left to leak',
        /export interface BbNectarBox \{\s*group: THREE\.Group;\s*\}/.test(fieldSrc) && !/sign/.test(fieldSrc.slice(fieldSrc.indexOf('export interface BbNectarBox'), fieldSrc.indexOf('export interface BbNectarBox') + 400)),
      );
    }

    // ITEM 8b -- WHERE IT STANDS. Three things, all of them the reason it moved.
    {
      const area = BB_TAPE.allianceArea;
      for (const a of ['red', 'blue'] as const) {
        const r = bbNectarBoxRect(a);
        const outward = Math.min(Math.abs(r.x0), Math.abs(r.x1)); // the edge nearest the wall
        const far = Math.max(Math.abs(r.x0), Math.abs(r.x1));
        check(`the ${a} nectar box stands outside the perimeter face`, outward > BB_HALF_X, `${outward.toFixed(2)} > ${BB_HALF_X}`);
        // (1) IT FITS IN WHAT THE 2D CAMERA SHOWS. `Camera.configure` fits exactly
        // `halfX + viewMargin`, so a box past that is cut off at the BOTTOM of the driver's 2D
        // screen -- which is the strip the score bar occupies. This is the check that keeps the
        // 2D copy honest; nothing else in the renderer can see it.
        check(
          `the ${a} nectar box fits inside BB_VIEW_MARGIN, so the 2D view cannot clip it`,
          far <= BB_HALF_X + BB_VIEW_MARGIN,
          `${far.toFixed(2)} <= ${BB_HALF_X + BB_VIEW_MARGIN}`,
        );
        // (2) IT IS OUTBOARD OF THE DRIVE TEAM AREA, on the DRIVER'S LEFT -- "place the human
        // player box off to the left side of the drive team box". Driver-left is +y for red and
        // -y for blue (red's driver stands at x < 0 looking along +x, so the camera's right
        // vector is -y; blue is the 180-degree rotation of that, NOT the x-mirror). Stated as
        // "the same side of the centreline as this alliance's own LOADING ZONE", which is a
        // point-symmetric statement and therefore cannot be got right for one alliance and
        // wrong for the other.
        const lzY = (BB_LZ[a].y0 + BB_LZ[a].y1) / 2;
        const near = Math.sign(lzY) > 0 ? r.y0 : r.y1;
        const tape = Math.max(...area[a].map((s) => Math.abs(s.y1)));
        check(`the ${a} nectar box is on its own driver's LEFT`, Math.sign(near) === Math.sign(lzY), `${near.toFixed(2)} vs LZ ${lzY.toFixed(2)}`);
        check(
          `the ${a} nectar box is clear of the drive team area (it used to sit in the middle of it)`,
          Math.abs(near) >= tape,
          `${Math.abs(near).toFixed(2)} >= ${tape}`,
        );
        // and it stays inside the field's own y footprint -- a box past the corner reads as
        // furniture belonging to nothing.
        check(
          `the ${a} nectar box stays within the field's y span`,
          Math.max(Math.abs(r.y0), Math.abs(r.y1)) <= BB_HALF_Y,
          `${Math.max(Math.abs(r.y0), Math.abs(r.y1)).toFixed(2)}`,
        );
      }
      // (3) POINT SYMMETRY, not a mirror. Blue's box is red's rotated 180 degrees about the
      // origin -- which is what puts it on blue's driver's left too.
      const red = bbNectarBoxRect('red');
      const blue = bbNectarBoxRect('blue');
      check(
        'blue nectar box is the POINT mirror of red (the x-mirror lands on the wrong half)',
        Math.abs(blue.x0 + red.x1) < 1e-9 && Math.abs(blue.y0 + red.y1) < 1e-9,
        `${JSON.stringify(blue)} vs ${JSON.stringify(red)}`,
      );
      for (const a of ['red', 'blue'] as const) {
        const r = bbNectarBoxRect(a);
        for (let i = 0; i < BB_BOX_SLOTS; i++) {
          const s = bbNectarBoxSlot(a, i);
          check(
            `${a} slot ${i} sits inside the tray, a nectar clear of its walls`,
            s.x - BB_NECTAR_R >= r.x0 && s.x + BB_NECTAR_R <= r.x1 && s.y - BB_NECTAR_R >= r.y0 && s.y + BB_NECTAR_R <= r.y1,
            `${s.x.toFixed(2)},${s.y.toFixed(2)}`,
          );
        }
      }
      // the 2 x 3 slot grid is DECODE's, and at this pitch two nectar clear each other on both
      // axes -- the five `spawn.ts` stages in one row inside a 15.75-in box would overlap.
      const d = 2 * BB_NECTAR_R;
      check('the slot pitch clears a nectar across the box depth', BB_BOX_DEPTH / 2 >= d, `${(BB_BOX_DEPTH / 2).toFixed(2)} >= ${d}`);
      check('and along it', BB_BOX_LEN / 3 >= d, `${(BB_BOX_LEN / 3).toFixed(2)} >= ${d}`);
      check('six slots hold the five staged nectar', BB_BOX_SLOTS >= 5, `${BB_BOX_SLOTS}`);
    }

    // ITEM 8c -- THE 2D FIELD DRAWS THE SAME BOX (owner, 2026-09-19: "Add the same andymark box
    // in the 2d game as well"). SOURCE, because there is no canvas in this lane: what matters is
    // that it comes from the SHARED module rather than from a second copy of the numbers, and
    // that it counts the same `stock` balls the 3D box and the HUD count.
    check(
      'the 2D field draws the holding box from the shared module',
      drawSrc.includes("from './nectarBox'") && /bbNectarBoxRect\(a\)/.test(drawSrc),
    );
    check('the 2D box draws its beads at the shared slot centres', drawSrc.includes('bbNectarBoxSlot(a, i)'));
    check('the 2D box counts the same `stock` balls', /b\.state\.kind === 'stock' && b\.state\.alliance === a/.test(drawSrc));
    check(
      "the 2D box's NECTAR take a loose NECTAR's fill and rim, not the tape colour (owner, 2026-11-04)",
      /ctx\.fillStyle = ELEMENT_FILL\[a\];\s*ctx\.strokeStyle = ELEMENT_LINE;/.test(drawSrc),
    );
    check('and it prints no number on the field (nothing here is a letter or a digit)', !drawSrc.includes('NECTAR LEFT'));

    // ITEM 11 -- THE GARDEN'S CORNER. The CAD band stops 0.573in clear of the wall at the
    // alliance corner while `BB_GARDEN` -- the SCORED zone -- snaps that edge onto it, so the
    // drawn band stopped short of the corner it is defined to reach.
    for (const [rel, src] of [
      ['src/games/biobuzz/drawField.ts', drawSrc],
      ['src/games/biobuzz/scene/renderField.ts', fieldSrc],
    ] as const) {
      check(`${rel} draws the garden corner supplement as well as the CAD strips`, src.includes('BB_TAPE.gardenSupplement'), rel);
    }
    check('the CAD path draws the supplement as geometry (the GLB tape is real, so a painted copy would double it)', fieldSrc.includes('buildSupplementalTape'));
    for (const a of ['red', 'blue'] as const) {
      const patches = BB_TAPE.gardenSupplement[a];
      check(`${a}: exactly one garden supplement strip`, patches.length === 1, `${patches.length}`);
      const p = patches[0];
      const band = BB_TAPE.garden[a];
      const bandY0 = Math.min(...band.map((s) => s.y0));
      const bandY1 = Math.max(...band.map((s) => s.y1));
      check(`${a}: the supplement spans the band full 2-in width`, Math.abs(p.y0 - bandY0) < 1e-6 && Math.abs(p.y1 - bandY1) < 1e-6, `${p.y0}..${p.y1} vs ${bandY0}..${bandY1}`);
      check(`${a}: it reaches the perimeter face`, Math.abs(Math.max(Math.abs(p.x0), Math.abs(p.x1)) - BB_HALF_X) < 1e-3, `${p.x0}..${p.x1} vs ${BB_HALF_X}`);
      check(`${a}: and it is short -- a bridge, not a new marking`, p.x1 - p.x0 < 1, `${(p.x1 - p.x0).toFixed(3)}in`);
      const drawnX = [...band, p].flatMap((s) => [s.x0, s.x1]);
      const gardenX = Math.max(Math.abs(BB_GARDEN[a].x0), Math.abs(BB_GARDEN[a].x1));
      check(`${a}: the drawn band now reaches BB_GARDEN own corner`, Math.abs(Math.max(...drawnX.map(Math.abs)) - gardenX) < 1e-3, `${Math.max(...drawnX.map(Math.abs))} vs ${gardenX}`);
      check(`${a}: and BB_GARDEN is unchanged by it (the zone is built from TAPE.garden alone)`, BB_GARDEN[a].y1 - BB_GARDEN[a].y0 > 2 && BB_GARDEN[a].x1 - BB_GARDEN[a].x0 > 20);
    }

    // ITEM 2 -- THE FLOWER'S BACKSTOP (section 9.7, 1.25in tall). The CAD path draws the real
    // part; the constants fallback had no backstop at all, so a fallback field and a CAD field
    // disagreed about a surface a lob comes off.
    check('the constants fallback builds the flower backstop', fieldSrc.includes(':backstop') && /FLOWER_BACKSTOP_H = 1\.25/.test(fieldSrc));

    // == THE 2026-09-19 PLAYTEST, OWNER ITEMS 3, 4, 11 AND 13 ==============================

    // ITEM 3 -- NO OUTLINE PASS ON A CLEAR PANEL. `addPanelEdges` ran `EdgesGeometry(geo, 25)`
    // over a tray's merged, welded, per-primitive-decimated `plastic#e6e6e6` soup and drew 3,552
    // segments, 2,811 of them 0.01in or shorter and the LONGEST 0.84in -- on skins 20in wide.
    // Every one of them was a tessellation crease, which is the owner's "stray lines on the
    // transparent panels of the hives". Nothing replaces it: the CELL's shape is drawn by its two
    // opaque alliance-coloured GOAL RIBS, at both ends.
    // ⚠️ AGAINST THE CODE, NOT THE FILE. Both headers below NAME the thing they forbid, at
    // length, because the measurement that killed it is the reason it is forbidden — a file-wide
    // grep would fail on its own explanation.
    const glbCode = codeLines(join(SCENE_DIR, 'renderFieldGlb.ts')).join('\n');
    const fieldCode = codeLines(join(SCENE_DIR, 'renderField.ts')).join('\n');
    check('the loader runs no edge/outline pass at all', !/EdgesGeometry|LineSegments/.test(glbCode));
    check('and the constants fallback does not either', !/EdgesGeometry|LineSegments/.test(fieldCode));
    check(
      'the CAD asset still files the goal ribs as tray parts (they are what draws the cell now)',
      /PartRule\(r"goal rib", "hive_tray"/.test(readFileSync(join(root, 'scripts', 'field-cad', 'convert.py'), 'utf8')),
    );

    // ITEM 4 -- CREASED, NEVER SMOOTH. Neither GLB carries a NORMAL attribute, so the loader
    // computes one; computing it SMOOTH over a soup of merged hard-edged CAD parts put 63-75% of
    // triangles more than 45 degrees off their own face and left 15 normals at length zero, which
    // on a `metalness: 0.7` near-black bracket reads as the owner's "white artifacts".
    check('the loader computes CREASED normals', glbSrc.includes('computeCreasedNormals(obj.geometry, CREASE_ANGLE_DEG)'));
    check(
      'and never the smooth pass on a loaded mesh (the plain call survives only as the un-indexed fallback)',
      (glbCode.match(/computeVertexNormals\(\)/g) ?? []).length === 1,
      `${(glbCode.match(/computeVertexNormals\(\)/g) ?? []).length}`,
    );
    {
      // A WELDED CUBE. 8 shared vertices, 12 triangles: the split has to hand every corner three
      // normals and every triangle its own exact face normal.
      const cube = new THREE.BufferGeometry();
      const P: number[] = [];
      for (const z of [-1, 1]) for (const y of [-1, 1]) for (const x of [-1, 1]) P.push(x, y, z);
      cube.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
      // faces, wound outward: -x +x -y +y -z +z
      cube.setIndex([
        0, 4, 6, 0, 6, 2, 1, 3, 7, 1, 7, 5, 0, 1, 5, 0, 5, 4, 2, 6, 7, 2, 7, 3, 0, 2, 3, 0, 3, 1, 4, 5, 7, 4, 7, 6,
      ]);
      computeCreasedNormals(cube, CREASE_ANGLE_DEG);
      const cn = cube.getAttribute('normal');
      check('a welded cube splits into 3 normals per corner', cn.count === 24, `${cn.count}`);
      let axisAligned = 0;
      const v = new THREE.Vector3();
      for (let i = 0; i < cn.count; i++) {
        v.fromBufferAttribute(cn, i);
        const s = [Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)].sort((a, b) => b - a);
        if (Math.abs(s[0] - 1) < 1e-5 && s[1] < 1e-5) axisAligned++;
      }
      check('every one of them is an exact face normal, not an average', axisAligned === cn.count, `${axisAligned}/${cn.count}`);
    }
    {
      // ⚠️ THE REGRESSION THAT COSTS THE MOST TO REDISCOVER. The first version grouped a vertex's
      // faces by UNION-FIND, which is transitive: on a finely tessellated cone every face is
      // within the crease angle of its neighbour, so one group spans 360 degrees and its
      // area-weighted average is the ZERO VECTOR. This fixture is a NEEDLE cone -- 24 faces whose
      // normals sweep the full turn nearly perpendicular to the axis -- and it is the shape that
      // separates the two: per corner the apex normal follows the cone's surface, per group it
      // collapses onto the axis (or to nothing).
      const N = 24;
      const cone = new THREE.BufferGeometry();
      const pos: number[] = [0, 0, 20];
      for (let i = 0; i < N; i++) pos.push(Math.cos((2 * Math.PI * i) / N), Math.sin((2 * Math.PI * i) / N), 0);
      cone.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
      const idx: number[] = [];
      for (let i = 0; i < N; i++) idx.push(0, 1 + i, 1 + ((i + 1) % N));
      cone.setIndex(idx);
      computeCreasedNormals(cone, CREASE_ANGLE_DEG);
      const nn = cone.getAttribute('normal');
      let short = 0;
      let axial = 0;
      const v = new THREE.Vector3();
      for (let i = 0; i < nn.count; i++) {
        v.fromBufferAttribute(nn, i);
        if (Math.abs(v.length() - 1) > 1e-4) short++;
        if (Math.abs(v.z) > 0.5) axial++;
      }
      check('a needle cone leaves no degenerate normal (the union-find version left the apex at zero)', short === 0, `${short}`);
      check('and its apex normals follow the surface rather than collapsing onto the axis', axial === 0, `${axial}/${nn.count}`);
    }

    // ITEM 11 -- THE FLOWER STANDOFFS. `am-1696: Nylon Spacer ... 1.000in Long` x2 per flower is
    // in the STEP and is swallowed by `convert.py`'s RE_FASTENER, which matches the bare words
    // `nylon spacer` -- the same defect audit section 2.2 records for the 24 perimeter rails
    // ("FTC Rail with Rivet Holes"). The loader rebuilds them at the CAD's own dimensions, and
    // the gap it stands them in is measurable straight off the measurements file.
    {
      const measurements = JSON.parse(readFileSync(join(root, 'public', 'models', 'biobuzz', 'field-measurements.json'), 'utf8')) as {
        flowers: { id: string; rings: { top: { z: [number, number] } }; backstopZ: [number, number] }[];
      };
      check('the measurements carry all four flowers', measurements.flowers.length === 4, `${measurements.flowers.length}`);
      for (const f of measurements.flowers) {
        const gap = f.backstopZ[0] - f.rings.top.z[1];
        check(
          `${f.id}: the purple backstop stands exactly one 1.000-in spacer off the top ring`,
          Math.abs(gap - 1) < 0.01,
          `${gap.toFixed(4)}in`,
        );
      }
      check(
        'the CAD still drops the spacer as a fastener (the defect this works around)',
        /nylon spacer/.test(readFileSync(join(root, 'scripts', 'field-cad', 'convert.py'), 'utf8')),
      );
      check('the standoff is built at the part number own OD', /STANDOFF_OD_IN = 0\.375/.test(glbSrc));
      check('its length is MEASURED between the two plates, not typed', /const height = plate\.min\.z - ring\.max\.z;/.test(glbSrc));
    }

    // ITEM 13 -- THE APRILTAG CLUSTERS AND THE BANNER. Both plates are already in the GLB as
    // `decal#ffffff` -- blank white, because a STEP carries no artwork. The IDs are section 9.9
    // p76, read off the page raster (that page's text layer drops the digits -- see
    // `docs/biobuzz/manual-distilled.md`'s own defect list), and the code table is
    // AprilRobotics/apriltag's `tag36h11.c`.
    {
      const seen = new Set<number>();
      for (const a of ['red', 'blue'] as const) {
        for (const side of ['north', 'south'] as const) {
          for (const id of BB_TAG_IDS[a][side]) seen.add(id);
        }
      }
      check('sixteen distinct tags, one cluster of four per CELL', seen.size === 16, `${seen.size}`);
      check('and every one of them is in the manual 30..45', [...seen].every((id) => id >= 30 && id <= 45));
      // the AUDIENCE is at -y (F4 is on the audience wall), so "opposite the audience" is +y
      check('red FAR (opposite the audience) is 30 31 32 33', BB_TAG_IDS.red.north.join(' ') === '30 31 32 33');
      check('red AUDIENCE is 34 35 36 37', BB_TAG_IDS.red.south.join(' ') === '34 35 36 37');
      check('blue AUDIENCE is 38 39 40 41', BB_TAG_IDS.blue.south.join(' ') === '38 39 40 41');
      check('blue FAR is 42 43 44 45', BB_TAG_IDS.blue.north.join(' ') === '42 43 44 45');

      // THE BITMAP, round-tripped. A tag is 10 cells including a 1-cell white quiet zone around
      // an 8-cell black border; the inner 6x6 carries the 36 code bits MSB first. Reading them
      // back out of the rendered grid has to reproduce `codedata[id]` exactly -- a mirrored or
      // transposed layout would still LOOK like a tag and would detect as nothing.
      const cells = [...seen].map((id) => ({ id, grid: apriltag36h11Cells(id) }));
      let wellFormed = 0;
      for (const { grid } of cells) {
        let ok = true;
        for (let k = 0; k < 10; k++) {
          if (grid[k] !== 1 || grid[90 + k] !== 1 || grid[k * 10] !== 1 || grid[k * 10 + 9] !== 1) ok = false;
        }
        // the black border ring, inside the quiet zone: row 1, row 8, col 1, col 8
        for (let k = 1; k < 9; k++) {
          if (grid[10 + k] !== 0 || grid[80 + k] !== 0 || grid[k * 10 + 1] !== 0 || grid[k * 10 + 8] !== 0) ok = false;
        }
        if (ok) wellFormed++;
      }
      check('every tag has a white quiet zone and a closed black border', wellFormed === 16, `${wellFormed}/16`);
      check(
        'and its 36 data bits read back as `tag36h11.c` own codedata (ID 30 = 0x0e2cfda160)',
        readTagCode(apriltag36h11Cells(30)) === 0x0e2cfda160 && readTagCode(apriltag36h11Cells(45)) === 0x0fbb59375d,
        `${readTagCode(apriltag36h11Cells(30)).toString(16)}`,
      );
      const keys = new Set(cells.map((c) => c.grid.join('')));
      check('the sixteen bitmaps are all different', keys.size === 16, `${keys.size}`);

      // the manual's own figures, and the one place this pass could not honour Fig 9-15
      check('a tag is the 3.25in square section 9.9 states', /TAG_SIZE_IN = 3\.25/.test(glbSrc));
      check(
        'the row pitch clears a tag (Fig 9-15 distilled 2.75in centres would overlap two by half an inch)',
        /TAG_PITCH_IN = 3\.5/.test(glbSrc),
      );
      check('and the pitch is flagged APPROX with the reason', /APPROX -- THE MANUAL'S OWN PITCH CANNOT BE RIGHT|APPROX — THE MANUAL/.test(glbSrc));

      // the PLATES are measured, not typed -- the CAD is authoritative for dimensions
      check('the plate rectangles come off the CAD mesh (`facetFrame`), not out of this file', /function facetFrame\(/.test(glbSrc));
      check('no plate rectangle is hard-coded', !/17\.0005|5\.0009/.test(glbCode));
      check('the banner is TEXT, with no FIRST or RTX logo artwork fetched or embedded', !/data:image|logo|\.svg|\.png/i.test(glbCode));

      // THE TIER GATE. Nothing above is built, no canvas is allocated and no texture is uploaded
      // on the LOW LOD, which is the `meshDetail` row of the preset table and therefore the LOW
      // tier alone.
      check('the markings are built on the HIGH LOD only', /quality === 'high' \? buildFieldMarkings\(/.test(glbSrc));
      check('...and the low LOD gets a zeroed record rather than a partial one', /: NO_MARKINGS;/.test(glbSrc));
      check(
        'mesh detail is `low` on the LOW tier alone',
        GFX_PRESETS.low.meshDetail === 'low' && GFX_TIERS.filter((t) => t !== 'low').every((t) => GFX_PRESETS[t].meshDetail === 'high'),
      );
    }

    // == THE 2026-09-19 OWNER PASS, ITEMS 6 AND 8, AND THE STICKER LABEL ===================

    // ITEM 13a -- THE LABEL IS FIG 9-16'S, NOT A CAPTION. `manual-distilled.md` §9.9: "The
    // cluster sticker in Fig 9-16 is labelled per cell, e.g. 'RED AUDIENCE / Tag family: 36h11'."
    // It was drawn as one line with the four IDs appended, which the real sticker does not carry.
    {
      check(
        'the sticker label is the CELL name over `Tag family: 36h11`, on two lines',
        glbCode.includes('ctx.fillText(label,') && glbCode.includes('ctx.fillText(`Tag family: ${TAG_FAMILY}`'),
      );
      check('...and the IDs are no longer lettered beside it', !glbCode.includes("${ids.join(' ')}"));
      check('the four cell names are the manual own', Object.values(TAG_LABEL_EXPECTED).join('|') === 'RED FAR|RED AUDIENCE|BLUE FAR|BLUE AUDIENCE');
      for (const [a, side, want] of TAG_LABEL_ROWS) {
        check(`Fig 9-16 labels the ${a} ${side} cell "${want}"`, glbSrc.includes(`${side}: '${want}'`), want);
      }
      // the tag BITMAPS are untouched -- they are real 36h11 and the block above round-trips them
      check('the label change did not touch the tag raster', glbSrc.includes('TAG_CELL_PX = 12') && glbSrc.includes('magFilter = THREE.NearestFilter'));
    }

    // ITEM 6 -- THE STICKER BLEEDS THROUGH FROM ABOVE, AND CANNOT BE READ FROM THERE.
    //
    // §9.9 keeps the cluster on the BOTTOM face of each CELL facing DOWN -- that is unchanged and
    // checked first, because the fix must not move the real sticker. What is ADDED is the white
    // vinyl coming through the translucent floor when you look down at it (owner, 2026-09-19).
    //
    // ⚠️ THE UNDECODABILITY IS A RASTER PROPERTY, NOT AN OPACITY. A faint but CRISP copy still
    // carries all 36 bits; a detector thresholds and does not care how grey the ink is. So the
    // check is on the PITCH: the bleed canvas is rasterized coarser than a tag CELL, so the
    // rasterizer averages the bits away before the texture exists.
    {
      check(
        '§9.9 is intact: the crisp cluster still faces DOWN off the cell floor',
        glbSrc.includes('const DOWN = new THREE.Vector3(0, 0, -1)') &&
          glbSrc.includes('facetFrame(mesh, (_cx, cy) => Math.sign(cy) === sideSign, DOWN,') &&
          glbSrc.includes('quad.position.copy(frame.centre).addScaledVector(DOWN, MARKING_LIFT_IN)'),
      );
      check(
        'and a SECOND, faint quad is built on the UPPER face of the same plate',
        glbSrc.includes('bleed.name = `bb-apriltag-bleed:${alliance}:${side}`') &&
          glbSrc.includes('bleed.position.set(frame.centre.x, frame.centre.y, topZ + MARKING_LIFT_IN)'),
      );
      // ⚠️ IT IS THE STICKER'S OWN RECTANGLE, LIFTED AND MIRRORED, NOT A SECOND MEASUREMENT.
      // Measured on the shipped `field.glb`: `facetFrame(..., UP, ...)` over the same plate
      // returns a 14.434 x 0.123-in STRIP, because the decimator kept almost none of the face
      // the plate is pressed against. A bleed built on that sits 2.3 in off the sticker and is
      // 40x too thin. Both statements are checked, so nobody "simplifies" it back.
      check(
        '...on the SAME rectangle the sticker uses (a second facetFrame measures a lip)',
        /new THREE\.PlaneGeometry\(frame\.width, frame\.height\),\s*bleedMaterial\(tagBleedTexture\(ids, frame\.width, frame\.height\)\),/.test(glbSrc),
      );
      check(
        '...at the CAD plate own top face, not a typed thickness',
        glbSrc.includes('const topZ = new THREE.Box3().setFromObject(mesh).max.z;'),
      );
      check(
        '...and MIRRORED, which is what looking through a translucent panel does',
        glbSrc.includes('makeBasis(new THREE.Vector3(sideSign, 0, 0), new THREE.Vector3(0, sideSign, 0), UP)'),
      );
      check('one per CELL, counted beside the stickers', /tagBleeds: number;/.test(glbSrc) && glbSrc.includes('out.tagBleeds++'));
      check('...and the low LOD still zeroes every marking', glbSrc.includes('const NO_MARKINGS: FieldMarkings = { tagPlates: 0, tagBleeds: 0, banners: 0, standoffs: 0 }'));

      // the four tuning values below are restated in this file rather than imported, so the
      // checks test a VALUE and not the same symbol the renderer reads. That only works if the
      // two copies agree, which is this check.
      check(
        'the bleed tuning this lane checks against is the renderer own',
        glbSrc.includes(`const TAG_BLEED_PX_PER_IN = ${TAG_BLEED_PX_PER_IN};`) &&
          glbSrc.includes(`const TAG_BLEED_OPACITY = ${TAG_BLEED_OPACITY_EXPECTED};`) &&
          glbSrc.includes(`const TAG_BLEED_WHITE = '${TAG_BLEED_WHITE_EXPECTED}';`) &&
          glbSrc.includes(`const TAG_BLEED_INK = '${TAG_BLEED_INK_EXPECTED}';`),
      );

      // THE GUARANTEE. A 36h11 decoder samples one bit per tag CELL; a bleed pixel that spans
      // more than one cell cannot hold one.
      const pitchIn = 1 / TAG_BLEED_PX_PER_IN;
      check(
        'the bleed raster is COARSER than a 36h11 cell, so no pixel can hold one bit',
        pitchIn > TAG_CELL_IN,
        `${pitchIn.toFixed(3)}in per pixel vs a ${TAG_CELL_IN.toFixed(3)}in cell`,
      );
      check(
        '...and coarser by a margin, not by a hair (>= 2 cells per pixel)',
        pitchIn >= 2 * TAG_CELL_IN,
        `${(pitchIn / TAG_CELL_IN).toFixed(2)} cells per pixel`,
      );
      // a whole 3.25-in tag lands on ~4.5 px, so a cluster of four is a smudge and not a grid
      check(
        'a whole tag lands on a handful of pixels',
        TAG_SIZE_IN * TAG_BLEED_PX_PER_IN < 6,
        `${(TAG_SIZE_IN * TAG_BLEED_PX_PER_IN).toFixed(2)} px across`,
      );
      check(
        'the bleed is SMEARED on the way back up, never `NearestFilter` (which would give hard blocks)',
        /function tagBleedTexture[\s\S]*?magFilter = THREE\.LinearFilter/.test(glbSrc),
      );
      // and it is a stain, not a sticker: translucent, low contrast, no shadow, not `decalMaterial`
      check('the bleed material is translucent and writes no depth', /function bleedMaterial[\s\S]*?transparent: true,[\s\S]*?depthWrite: false,/.test(glbSrc));
      check('the bleed is much fainter than the sticker below it', TAG_BLEED_OPACITY_EXPECTED <= 0.35, `${TAG_BLEED_OPACITY_EXPECTED}`);
      check('...and casts no shadow', glbSrc.includes('bleed.castShadow = false'));
      // LOW contrast: the two tones it paints are near each other and near white, so even the
      // blocks the raster leaves are a suggestion rather than a black-and-white pattern
      {
        const lum = (hex: string): number => {
          const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
          return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
        };
        const ratio = (lum(TAG_BLEED_WHITE_EXPECTED) + 0.05) / (lum(TAG_BLEED_INK_EXPECTED) + 0.05);
        check(
          'the bleed pair is LOW contrast (the sticker itself is 21:1 black on white)',
          ratio < 2,
          `${ratio.toFixed(2)}:1`,
        );
      }
    }

    // ⚠️ IT WAS BACK-FACE CULLING, AND THIS IS THE CHECK THAT WOULD HAVE SAID SO.
    //
    // The 2026-09-19 header said "it is NOT back-face culling -- 0 boundary edges, face normals in
    // matched opposite pairs (+-y 1,203/1,233, +-x 204/192), so every skin is a closed slab". That
    // count binned only AXIS-ALIGNED normals and a cell's back is a GABLE: its two sheets are
    // diagonal, normal ~ (0.54, 0, +-0.84) in the tray frame, so they were in neither bin. Three
    // passes of SHADING fixes followed, on faces that were not being rasterised from behind.
    //
    // So this measures the asset PER PLANE, with the loader's own exported function: a closed slab
    // puts its two faces in one plane cluster and splits the area both ways, an open sheet puts all
    // of it one way. Run over the shipped `.glb` in Node -- no GL context, no camera, no opinion.
    // THE FLOWER PLATES A ROBOT MEETS ARE THE ASSET'S OWN (`BB_FLOWER_PLATE_OUTLINE`, `SIM_PATCH` 7):
    // every `flower_0` vertex in each plate's z band (± 0.02), about that plate's own bore, hulled; the
    // stored outline must have the same support in every direction to the 3-decimal rounding
    {
      const f0 = FIELD_GLB_SCENE?.getObjectByName('flower_0') ?? null;
      const rings = cadFlowerRings(0);
      const worst: Record<string, number> = {};
      if (f0) {
        f0.updateMatrixWorld(true);
        const v = new THREE.Vector3();
        for (const id of ['mid', 'top'] as const) {
          const ring = rings.find((r) => r.id === id);
          if (!ring) continue;
          const pts: { x: number; y: number }[] = [];
          f0.traverse((o) => {
            const m = o as THREE.Mesh;
            if (!(m as { isMesh?: boolean }).isMesh) return;
            const pos = m.geometry.getAttribute('position') as THREE.BufferAttribute;
            for (let i = 0; i < pos.count; i++) {
              v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
              if (v.z >= ring.z[0] - 0.02 && v.z <= ring.z[1] + 0.02) pts.push({ x: v.x - ring.bore[0], y: v.y - ring.bore[1] });
            }
          });
          const stored = BB_FLOWER_PLATE_OUTLINE[id].map(([x, y]) => ({ x, y }));
          const support = (P: readonly { x: number; y: number }[], a: number): number => Math.max(...P.map((p) => p.x * Math.cos(a) + p.y * Math.sin(a)));
          let w = 0;
          for (let k = 0; k < 72; k++) w = Math.max(w, Math.abs(support(pts, (k * Math.PI) / 36) - support(stored, (k * Math.PI) / 36)));
          worst[id] = pts.length > 0 ? w : Infinity;
        }
      }
      check(
        "flower plates: the middle and top plates' stored outlines are the shipped field.glb's, measured about each plate's own bore (support within 0.002 in, 72 directions)",
        !!f0 && worst.mid <= 0.002 && worst.top <= 0.002,
        JSON.stringify(worst),
      );
    }
    {
      const scene = FIELD_GLB_SCENE;
      check('field.glb parses headlessly, so the asset itself can be measured here', scene !== null);
      if (scene) {
        scene.updateMatrixWorld(true);
        const clear: { name: string; frac: number; area: number; planes: number }[] = [];
        scene.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh || !mesh.geometry) return;
          const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
          const mn = mat?.name ?? '';
          const node = String((o.parent?.userData as { name?: string })?.name ?? o.parent?.name ?? '');
          const isTraySkin = mn === 'plastic#e6e6e6' && /^hive_(red|blue)[/]?tray$/.test(node);
          const isWallGlass = mn.startsWith('glass#');
          if (!isTraySkin && !isWallGlass) return;
          const r = sheetFacingBalance(mesh.geometry, mesh.matrixWorld);
          clear.push({ name: `${node || 'walls'} ${mn}`, frac: r.twoFacedFraction, area: r.totalArea, planes: r.planes });
        });
        check('the GLB carries the clear tray skins and the perimeter glass', clear.length >= 3, `${clear.length} primitives`);
        for (const c of clear) {
          check(
            `EVERY clear surface is open SHEETING, not a closed slab -- ${c.name}`,
            c.frac < 0.1,
            `two-faced ${(c.frac * 100).toFixed(1)}% of ${c.area.toFixed(0)} sq in over ${c.planes} planes`,
          );
        }
        // ...which is exactly why the material may not cull a face. The two travel together.
        check(
          'so the clear material is DoubleSide, keyed on that measurement',
          CLEAR_SHEETS_ARE_SINGLE_SIDED &&
            glbSrc.includes('side: CLEAR_SHEETS_ARE_SINGLE_SIDED ? THREE.DoubleSide : THREE.FrontSide'),
        );
      }
      // THE FUNCTION ITSELF, against geometry whose answer is known -- a lane check that only ever
      // sees one asset cannot tell "measured" from "always returns 0".
      const slab = new THREE.BoxGeometry(20, 12, 0.02).toNonIndexed();
      const sheet = new THREE.PlaneGeometry(20, 12).toNonIndexed();
      check('a closed SLAB measures two-faced', sheetFacingBalance(slab).twoFacedFraction > 0.9, `${sheetFacingBalance(slab).twoFacedFraction.toFixed(3)}`);
      check('...and a single SHEET measures single-sided', sheetFacingBalance(sheet).twoFacedFraction < 0.01, `${sheetFacingBalance(sheet).twoFacedFraction.toFixed(3)}`);
    }

    // ITEM 8 -- A CLEAR PANEL IS A DIELECTRIC, NOT A CONSTANT ALPHA.
    //
    // Owner, 2026-09-19, and the fix above is the one that answered it. What follows is the
    // SHADING half, which stands on its own: a constant alpha divides a panel's own reflection by
    // that alpha, and a reflection
    // does not pass through the sheet. See `clearPanelMaterial`'s header.
    //
    // ⚠️ AND THE ANSWER MUST NOT BRING BACK THE STRAY DASHES. `addPanelEdges` is what was removed
    // to fix owner bug 3, and the "no edge/outline pass at all" check above is what keeps it out.
    // These add the second half of that guard: the fix is a per-pixel SHADER term, so it builds
    // no geometry and no mesh either.
    {
      check(
        'the panel takes polycarbonate own IOR, and every other number derives from it',
        /const PANEL_IOR = 1\.586;/.test(glbSrc) && /ior: PANEL_IOR/.test(glbSrc),
      );
      check(
        'the alpha is FRESNEL-weighted, in the shader, on |N.V| (so behind behaves like in front)',
        glbSrc.includes('mat.onBeforeCompile = (shader)') &&
          glbSrc.includes('abs( dot( normalize( normal ), normalize( vViewPosition ) ) )') &&
          glbSrc.includes('float bbFresnel = mix( diffuseColor.a,'),
      );
      check(
        '...and the SHEET HAS THICKNESS, which is the term that carries an ordinary look',
        glbSrc.includes('float bbPath = 1.0 - pow( 1.0 - diffuseColor.a, 1.0 / bbCos );') &&
          glbSrc.includes('diffuseColor.a = min( max( bbPath, bbFresnel ),'),
      );
      check(
        '...and the injected program is CACHE-KEYED, or three hands every panel the first one',
        glbSrc.includes('mat.customProgramCacheKey = () =>'),
      );
      check(
        'the reflected term is added back un-attenuated, capped',
        glbSrc.includes('reflectedLight.directSpecular + reflectedLight.indirectSpecular') &&
          glbSrc.includes('outgoingLight += bbSpec * min( 1.0 / max( diffuseColor.a, 0.02 ) - 1.0,'),
      );
      // ⚠️ AND THE MIRROR IS NOT DAMPED WITH THE DIFFUSE. `envMapIntensity` scales BOTH the
      // environment's irradiance and its radiance, and 0.15 was set to stop a near-white
      // placeholder base soaking up a warm HDRI -- it took the REFLECTION down with it, so a sheet
      // whose own `PANEL_F0` says 5.1% was mirroring 0.8% of the room. That is the one term that
      // is both light-rig-independent and background-independent, and it was the missing half of
      // the first back-panel fix.
      check(
        'the env damper is DIFFUSE-only: the mirror is restored to 1.0 in the shader',
        /const PANEL_ENV_SPEC_RESTORE = 1 \/ CLEAR_ENV_INTENSITY;/.test(glbSrc) &&
          glbSrc.includes('reflectedLight.indirectSpecular * ${PANEL_ENV_SPEC_RESTORE.toFixed(4)}'),
      );

      // THE CURVE, run rather than grepped -- the shader's own `pow(1-c,5)` is this reduced.
      for (const base of [0.08, 0.13] as const) {
        check(
          `face-on, a ${base} panel is still EXACTLY ${base} (the white-board re-tune is untouched)`,
          Math.abs(clearPanelAlphaAt(base, 1) - base) < 1e-12,
          `${clearPanelAlphaAt(base, 1)}`,
        );
        check(
          `...and at grazing it reaches the panel graze alpha, from ${base}`,
          Math.abs(clearPanelAlphaAt(base, 0) - 0.55) < 1e-12,
          `${clearPanelAlphaAt(base, 0)}`,
        );
        // MONOTONE, and symmetric in the sign of N.V: a panel seen from behind is the same panel
        let prev = clearPanelAlphaAt(base, 1);
        let monotone = true;
        let symmetric = true;
        for (let k = 20; k >= 0; k--) {
          const c = k / 20;
          const a = clearPanelAlphaAt(base, c);
          if (a < prev - 1e-12) monotone = false;
          if (Math.abs(a - clearPanelAlphaAt(base, -c)) > 1e-12) symmetric = false;
          prev = a;
        }
        check(`the ${base} panel alpha rises monotonically off normal`, monotone);
        check(`...and is identical for a NEGATIVE N.V (the whole of "from behind")`, symmetric);
        // ⚠️ THE FIRST PASS'S CLAIM HERE WAS THE BUG, AND THE CHECK THAT PINNED IT PASSED.
        // Schlick's fifth power moves nothing until the last 20 deg (at 45 deg the excess is
        // 0.010), and the header defended that as "the term buys the EDGE: a slab's 0.020-in side
        // face is at grazing from almost everywhere". At 78 in, a driver's distance from a hive,
        // that face is 0.03 px wide. It draws nothing, which is why the owner reported the same
        // panel twice. What a sheet at an angle actually shows is MORE SHEET -- Beer-Lambert over
        // the path length -- and that is now the term that carries an ordinary off-normal look,
        // while the face-on value stays exactly where it was measured.
        {
          const at = (deg: number): number => clearPanelAlphaAt(base, Math.cos((deg * Math.PI) / 180));
          check(
            `${base}: a 45 deg look is THICKER than face-on, by a visible margin`,
            at(45) > base * 1.25,
            `${at(45).toFixed(4)} vs ${base}`,
          );
          check(
            `${base}: ...and the rise starts early -- 30 deg is already above face-on`,
            at(30) > base * 1.08,
            `${at(30).toFixed(4)} vs ${base}`,
          );
          check(
            `${base}: ...and at 80 deg the edge is real (more than double)`,
            at(80) > base * 2,
            `${at(80).toFixed(4)} vs ${base}`,
          );
          check(
            `${base}: ...and nothing ever exceeds the graze ceiling`,
            at(1) <= 0.55 + 1e-12 && at(89) <= 0.55 + 1e-12,
            `${at(89).toFixed(4)}`,
          );
        }
      }
      // THE SHEEN GAIN: face-on is exactly where the panel needs it most, and the cap does not
      // bind on either shipped opacity (it exists so a future lower one cannot divide by ~0).
      check('the sheen gain restores the reflection face-on', clearPanelSheenGain(0.13) > 6, `${clearPanelSheenGain(0.13).toFixed(2)}x`);
      check('...more so on the thinner perimeter panel', clearPanelSheenGain(0.08) > clearPanelSheenGain(0.13));
      check('...and the cap never binds on a shipped value', clearPanelSheenGain(0.08) < 12, `${clearPanelSheenGain(0.08).toFixed(2)}`);
      check('...but does bind on an absurd one', clearPanelSheenGain(0.001) === 12);

      // ⚠️ THE CLAIM THIS PASS IS ACTUALLY MAKING, AS A NUMBER RATHER THAN AS SHADER TEXT.
      // The first fix passed every text check it had while being invisible from behind, because
      // what it restored was the SPECULAR -- and the measurement that followed showed the key
      // light is exactly what a face pointing away from it does not get. Moving the sun through
      // four positions swung the back view 3.0% -> 13.1% and left the mouth-side view flat, so
      // the panel needs a floor that no light position can take away. These pin it.
      for (const base of [0.08, 0.13] as const) {
        // a face turned right away from the rig still has the mirror AND its own body
        const away = clearPanelLightIndependent(base, 0.85);
        check(
          `${base}: a face pointing away from every light still contributes`,
          away.total >= base && away.mirror > 0 && away.body > 0,
          `mirror ${away.mirror.toFixed(4)} + body ${away.body.toFixed(4)} = ${away.total.toFixed(4)}`,
        );
        // the mirror is at the dielectric's own strength, not at 15% of it
        const damped = away.mirror / (1 + clearPanelSheenGain(clearPanelAlphaAt(base, 0.85)));
        check(
          `${base}: ...and the mirror is the restored one, several times the damped term`,
          away.mirror > damped * 4,
          `${away.mirror.toFixed(5)} vs damped ${damped.toFixed(5)}`,
        );
        // and it never runs away: the light-independent floor stays well under an opaque sheet
        check(`${base}: ...and it is a floor, not a white board`, away.total < 0.5, `${away.total.toFixed(4)}`);
      }
      // a CELL skin carries more of that floor than a perimeter panel, the same way its alpha does
      check(
        'a cell skin has more body from behind than a wall panel',
        clearPanelLightIndependent(0.13, 0.85).total > clearPanelLightIndependent(0.08, 0.85).total,
      );

      // ⚠️ THE VEIL -- THE TERM THAT ADDS, AND THE ONLY ONE THAT SURVIVES A MID-TONE GROUND.
      //
      // Three passes at this bug were spent on terms that MULTIPLY `bg - tint`: a Fresnel alpha, a
      // restored mirror, a damped ambient, and finally the alpha itself at 0.18. Every one of them
      // moved the owner's view by under 0.1 of a level, because `CLEAR_PANEL_TINT` is a mid grey
      // and the lit room behind a hive is its own value -- the difference they were scaling was
      // already zero. These checks are about the term that does not multiply anything.
      {
        const veilSrc = /const PANEL_VEIL = ([\d.]+);/.exec(glbSrc);
        const veil = veilSrc ? Number(veilSrc[1]) : NaN;
        check('the cell skins carry a veil, and it is a real number', Number.isFinite(veil) && veil > 0, `${veil}`);
        check(
          'it is ADDED in the shader, un-attenuated, and not blended toward the tint',
          glbSrc.includes('float bbVeilG = min( 1.0 / max( diffuseColor.a, 0.02 ),') &&
            /outgoingLight \+= vec3\( \$\{veilRgb\.r/.test(glbSrc),
        );
        check(
          '...in its own COOL NEAR-WHITE, not the transmission tint',
          /const PANEL_VEIL_TINT = 0xdfe6ec;/.test(glbSrc) && glbSrc.includes('setHex(PANEL_VEIL_TINT, THREE.SRGBColorSpace)'),
        );
        // IT DOES NOT DEPEND ON THE LIGHT OR ON THE VIEW. The JS mirror takes neither, and the
        // shader's own expression names no light term -- that is the whole of the owner's report.
        check(
          '...and it is LIGHT-INDEPENDENT: the veil expression names no light term',
          (() => {
            const at = glbSrc.indexOf('float bbVeilT =');
            const end = glbSrc.indexOf('#include <opaque_fragment>', at);
            const body = at < 0 ? '' : glbSrc.slice(at, end);
            return body.length > 0 && !/reflectedLight|directLight|irradiance|hemisphere/i.test(body);
          })(),
        );
        // ONE SKIN, in the band the measurement asked for, against ANY ground -- the value is the
        // same number three times because an added term does not care what is behind it.
        // ⚠️ IT IS SMALL, AND IT WAS NOT ALWAYS. 0.075 was tuned while two thirds of the clear
        // surface was being back-face culled from behind, so the veil was standing in for sheets
        // that were simply not drawn. With the sheets back it is 0.018 -- a floor under the
        // geometry, not a substitute for it.
        const one = clearPanelVeilAt(veil, 0.13, 0.9);
        check('one cell skin adds a real, background-independent amount', one > 0.01 && one < 0.06, `${one.toFixed(4)}`);
        check(
          '...and it is the same amount whichever way the skin faces (|N.V| is symmetric)',
          Math.abs(clearPanelVeilAt(veil, 0.13, 0.9) - clearPanelVeilAt(veil, 0.13, -0.9)) < 1e-12,
        );
        // THE STACK. `FrontSide` leaves three of these between the eye and an element through the
        // mouth, and each ADDS -- so the per-skin value is sized against the stack, not on its own.
        const stack = 3 * clearPanelVeilAt(veil, 0.13, 0.55);
        check('the worst stack is capped well short of an opaque sheet', stack < 0.55, `${stack.toFixed(4)} over 3 skins`);
        check(
          '...because the graze growth is bounded, not free',
          /const PANEL_VEIL_GRAZE_MAX = [\d.]+;/.test(glbSrc) &&
            clearPanelVeilAt(veil, 0.13, 0.05) < clearPanelVeilAt(veil, 0.13, 1) * 2,
          `${clearPanelVeilAt(veil, 0.13, 0.05).toFixed(4)} vs ${clearPanelVeilAt(veil, 0.13, 1).toFixed(4)}`,
        );
        // AND THE PERIMETER WALLS GET NONE OF IT. The 2026-09-18 report about those was that they
        // read as solid beige bands; they measure present from every camera the probe checks.
        check('a wall panel has no veil at all', clearPanelVeilAt(0, 0.08, 0.9) === 0);
        check(
          '...and `clearPanelPresence` splits the three terms so the lane can name which moved',
          (() => {
            const p = clearPanelPresence(veil, 0.13, 0.9);
            return p.veil > 0 && p.mirror > 0 && p.body > 0;
          })(),
        );
      }

      // THE ROUGHNESS -- the half of the fix that does not depend on the viewing angle
      check('a season-old panel is not showroom acrylic', /const PANEL_ROUGHNESS = 0\.18;/.test(glbSrc) && !/roughness: 0\.08/.test(glbCode));

      // ⚠️ AND NO STRAY DASHES CAME BACK WITH IT. Three statements, all over the CODE:
      check('ITEM 8 adds no edge pass (the file-wide guard, restated against THIS change)', !/EdgesGeometry|LineSegments/.test(glbCode));
      {
        const at = glbCode.indexOf('function clearPanelMaterial');
        const body = at < 0 ? '' : glbCode.slice(at, glbCode.indexOf('\n}', glbCode.indexOf('onBeforeCompile', at)));
        check(
          '...and the panel material builds no geometry and no mesh of its own',
          body.length > 0 && !/new THREE\.Mesh\(|Geometry\(|new THREE\.Line/.test(body),
          `${body.length} chars`,
        );
        check('...it is one material, whose only addition is a fragment-shader replace', body.includes('shader.fragmentShader = shader.fragmentShader.replace('));
        // the FrontSide / depthWrite policy the 2026-09-19 re-tune set is unchanged by all this
        check('...and depthWrite:false survives it', /depthWrite: false/.test(body));
      }
    }

    // ITEM 13b -- THE ACM PANEL IS BLANK, BECAUSE THE CAD SHIPS IT BLANK.
    //
    // `am-5883: Panel Sticker` x2 arrives as `decal#ffffff` with no artwork (the blank-decal
    // inventory above records it). The renderer used to letter "F I R S T  T E C H  C H A L L E
    // N G E" / "BIOBUZZ" / an amber rule onto it -- invented artwork on blank source data.
    // A hand-redrawn wordmark is not the alternative either: FIRST's trademark policy restricts
    // the LOGO marks to registered teams, committees/partners and written agreements, and the
    // brand guidelines forbid altered versions. So: a blank panel, shaded to read as a physical
    // sheet. §9 notes the logo panel may not be present at all events, so this is a real field.
    {
      check('the banner embeds or fetches NO logo artwork (unchanged, and it stays)', !/data:image|logo|\.svg|\.png/i.test(glbCode));
      {
        const at = glbCode.indexOf('function bannerTexture(');
        const body = at < 0 ? '' : glbCode.slice(at, glbCode.indexOf('\n}', at));
        check('the banner letters NOTHING -- no wordmark, no season name, no invented text', body.length > 0 && !/fillText|strokeText|\.font\s*=/.test(body), `${body.length} chars`);
        check('...and the three invented marks are gone by name', !/F I R S T|BIOBUZZ.*fillText|#ffba52/.test(body));
        check('it draws a SHEET instead: a gradient face and a soft wrapped edge', body.includes('createLinearGradient') && body.includes('PANEL_STICKER_EDGE'));
        // ...as a filled band, not a stroked outline -- a 1-px stroke on a quad leaning 24 deg
        // aliases into exactly the dashes owner bug 3 was about
        check('...with no stroked outline anywhere in it', !/stroke/i.test(body));
      }
      check('the panel face is semi-gloss composite, not a matt floor decal', glbSrc.includes('function panelStickerMaterial(') && glbSrc.includes('panelStickerMaterial(bannerTexture('));
      check('and the reasoning is recorded where the next session will read it', /Policy on the Use of FIRST\s+\*?\s*Trademarks/.test(glbSrc) || /Trademarks and Copyrighted Materials/.test(glbSrc));
      check('...including that the CAD sticker is the source of truth for it being blank', /am-5883/.test(glbSrc));
    }
  }
}

/** Fig 9-16's four cell names, written out here rather than imported, so the renderer's own
 *  table is checked against a second copy. */
const TAG_LABEL_EXPECTED = { redNorth: 'RED FAR', redSouth: 'RED AUDIENCE', blueNorth: 'BLUE FAR', blueSouth: 'BLUE AUDIENCE' } as const;
const TAG_LABEL_ROWS = [
  ['red', 'north', 'RED FAR'],
  ['red', 'south', 'RED AUDIENCE'],
  ['blue', 'north', 'BLUE FAR'],
  ['blue', 'south', 'BLUE AUDIENCE'],
] as const;
/** the bleed's shipped tuning, restated here so the checks above test the VALUE rather than
 *  reading the same symbol the renderer does. */
const TAG_BLEED_PX_PER_IN = 1.4;
const TAG_BLEED_OPACITY_EXPECTED = 0.3;
const TAG_BLEED_WHITE_EXPECTED = '#f2f4f6';
const TAG_BLEED_INK_EXPECTED = '#a8b2bc';

/** read the 36 code bits back out of a rendered 36h11 grid, MSB first at the published
 * `bit_x`/`bit_y` offsets — the inverse of `apriltag36h11Cells`, written out longhand here so the
 * round-trip is not checked against the same table that produced it. */
function readTagCode(grid: Uint8Array): number {
  const bitX = [1, 2, 3, 4, 5, 2, 3, 4, 3, 6, 6, 6, 6, 6, 5, 5, 5, 4, 6, 5, 4, 3, 2, 5, 4, 3, 4, 1, 1, 1, 1, 1, 2, 2, 2, 3];
  const bitY = [1, 1, 1, 1, 1, 2, 2, 2, 3, 1, 2, 3, 4, 5, 2, 3, 4, 3, 6, 6, 6, 6, 6, 5, 5, 5, 4, 6, 5, 4, 3, 2, 5, 4, 3, 4];
  let code = 0;
  for (let i = 0; i < 36; i++) code += grid[(bitY[i] + 1) * 10 + (bitX[i] + 1)] * 2 ** (35 - i);
  return code;
}

/**
 * E1 — THE FIELD'S ON-SCREEN RECT IS A FUNCTION OF THE VIEWPORT, NEVER OF MATCH STATE.
 *
 * `GameController.refreshHudInsets` measures every `[data-hud-band]` and the 3D camera frames
 * the field into what is left, so a band that mounts, unmounts or resizes mid-match moves the
 * field under the driver. BIOBUZZ's cue row did exactly that — it was `{(nectarLocked || pin) &&
 * <div data-hud-band>…}` and vanished at the 1:00 cue. Measured in Electron at 1431×649: the
 * bottom inset fell from 98px to 73px on the unlock tick (owner report, 2026-09-18).
 *
 * SOURCE checks, like the rest of this lane: the rule is about the MARKUP, and the two things
 * that hold it are the row being unconditional and the slot being reserved in both axes (an
 * empty flex row measures 0 on one of them, and a zero-sized band is skipped).
 */
function hudBandChecks(check: Check): void {
  const hud = readFileSync(join(BIOBUZZ_DIR, 'HudSlots.tsx'), 'utf8');
  const css = readFileSync(join(root, 'src', 'ui', 'styles.css'), 'utf8');
  check(
    'E1 HUD BAND: the BIOBUZZ cue row is rendered unconditionally (its CONTENTS come and go)',
    /\n      <div className="breakdown-row" data-hud-band>/.test(hud),
  );
  check(
    'E1 HUD BAND: no `data-hud-band` in HudSlots.tsx sits behind a `&& (` guard',
    !/&&\s*\(\s*\n\s*<div[^>]*data-hud-band/.test(hud),
  );
  const rule = css.slice(css.indexOf('\n.breakdown-row {'), css.indexOf('\n.breakdown-row span'));
  check(
    'E1 HUD BAND: `.breakdown-row` reserves its slot in BOTH axes, so an empty row is still measured',
    /min-height:\s*24px/.test(rule) && /min-width:\s*24px/.test(rule),
    rule.replace(/\s+/g, ' ').slice(0, 120),
  );
  const game = readFileSync(join(root, 'src', 'game.ts'), 'utf8');
  check(
    'E1 HUD BAND: within one layout the safe rect only ever shrinks (`hudInsetsEpoch`)',
    game.includes('hudInsetsEpoch') && /ins\.bottom = Math\.min\(Math\.max\(bottom, keep \? ins\.bottom : 0\)/.test(game),
  );

  /**
   * ⚠️ **A PARKED ELEMENT'S `z` CONVENTION BRANCHES ON THE PHYSICS, NEVER ON `state.kind`.**
   *
   * 3D writes a BOTTOM for every ball it solves, parked or loose: `readback` is `b.z = t.z - r`
   * and a placed flower element is seated `PLACE_CENTRE_Z - r`. 2D writes a CENTRE for a parked
   * one and only for a parked one: `play.ts`'s `park()` uses `CELL_MID_Z` and `flowerStackZ`
   * returns "Centre heights (in) of every element in the stack".
   *
   * Both mistakes have shipped, one per branch, and both came from keying on the KIND:
   *  · the HIVE branch drew a bare `b.z`, one radius LOW under 3D — visible on a landing shot,
   *    because it arrives tagged `flight` (drawn at `b.z + r`) and `derive.ts` retags it
   *    `element` the tick it settles (owner, 2026-09-19: "once balls land inside the HIVE, they
   *    teleport slightly downwards"). It was then fixed to lift ALWAYS, which floats the same
   *    element 1.4 in high under 2D;
   *  · the FLOWER branch drew raw ALWAYS, which sinks a 3D element a radius into its own stack.
   *
   * A 2D-physics world in the 3D VIEW is reachable — `GameView.tsx` falls back to
   * `practicePhysics: '2d'` on a 3D chunk-load failure without changing the view — so neither
   * branch may assume its own solve. These checks pin the branch itself; the FLOWER3D lane
   * asserts the 3D half numerically, against a real body.
   */
  {
    const els = readFileSync(join(root, 'src', 'games', 'biobuzz', 'scene', 'renderElements.ts'), 'utf8');
    const engine = readFileSync(join(root, 'src', 'games', 'biobuzz', 'sim3d', 'engineImpl.ts'), 'utf8');
    check(
      'the parked-element height is read off the PHYSICS, not off `state.kind`',
      /const bottom = biobuzzPhysics\(world\) === '3d';/.test(els),
    );
    check(
      'the HIVE branch lifts by the radius under 3D and draws raw under 2D',
      // `poseAtQuat` since the CAD elements landed: there is one pose now, because a perforated
      // ball parked in a cell still has to be drawn the way up it arrived. The HEIGHT rule this
      // check is about is unchanged.
      /poseAtQuat\(mesh, idx, b\.pos\.x \+ t \* span, b\.pos\.y, bottom \? b\.z \+ r : b\.z, spin\)/.test(els),
    );
    check(
      'the FLOWER branch takes the SAME branch, not the opposite one',
      /poseAtQuat\(mesh, idx, b\.pos\.x, b\.pos\.y, bottom \? b\.z \+ r : b\.z, spin\)/.test(els),
    );
    check(
      '...and 3D really does write a BOTTOM — `syncElement` places the body at `b.z + r`',
      /const centreZ = b\.z \+ r;/.test(engine) && /setTranslation\(b\.pos\.x, b\.pos\.y, centreZ\)/.test(engine),
    );
    check(
      '...while 2D really does write a CENTRE — `flowerStackZ` returns seat + r',
      /out\.push\(seat \+ r\);/.test(readFileSync(join(root, 'src', 'games', 'biobuzz', 'flower.ts'), 'utf8')),
    );
  }

  /**
   * ── THE HIVE'S PIVOT ROCKER RIDES THE TRAY ─────────────────────────────────────────────────
   *
   * Owner, 2026-09-20: "Support bracket for the hive is artifacting & is behind/desynced
   * sometimes (does not tip with the hive)." The six parts per alliance that bolt to the tray's
   * spine — the two Goal Pivot Bracket plates, the two damper holders and the two dampers — ship
   * inside `hive_<a>/frame`, which is STATIC, so they sat still while the see-saw swung. The
   * autopsy is in `renderFieldGlb.ts`'s own THE PIVOT ROCKER THE PIPELINE ALSO FILED AS FRAME.
   *
   * Two things are pinned here, because the bug needed both to be true to ship:
   *  · the SELECTOR still separates. A whole connected component that reaches no further than
   *    `ROCKER_HALF_SPAN_IN` from a tray's centreline plane is rocker hardware; measured, the six
   *    reach 0.60 in and the nearest STATIC component (`axle_holder` / `a_frame_top_corner`)
   *    reaches 2.26, on both LODs. A field revision that closes that gap fails here rather than
   *    silently freezing a part again — or silently tipping the A-frame.
   *  · the reparented geometry is RIGID on the tray. At every tilt its world position is the
   *    rotation about the pivot of where the CAD captured it. That is what "does not tip with
   *    the hive" failed at, by up to 7.28 in at the opposite rest and 0.00 at the captured one —
   *    the whole of the owner's "sometimes", because `|captureTheta|` IS `BB_HIVE_TILT_DEG`.
   */
  {
    const ROCKER_PER_ALLIANCE = 6;
    const SELECTOR_FLOOR_IN = 2.2; // the nearest STATIC component; measured 2.26
    const SELECTOR_CEIL_IN = 0.65; // the furthest ROCKER component; measured 0.60
    for (const [file, scene] of [
      ['field.glb', FIELD_GLB_SCENE],
      ['field-low.glb', FIELD_LOW_GLB_SCENE],
    ] as const) {
      check(`${file} parses, so the rocker checks below are not vacuous`, scene !== null);
      if (!scene) continue;
      const comps = hiveFrameComponents(scene);
      for (const a of ['red', 'blue'] as const) {
        const rides = comps.filter((c) => c.rides && c.alliance === a);
        check(
          `${file}: ${a}'s tray carries all ${ROCKER_PER_ALLIANCE} pivot-rocker parts (2 brackets, 2 damper holders, 2 dampers)`,
          rides.length === ROCKER_PER_ALLIANCE,
          `${rides.length}: ${rides.map((c) => `${c.tris}t@${c.spanFromPivot.toFixed(2)}`).join(' ')}`,
        );
        check(`${file}: ...and every one of them is real geometry`, rides.every((c) => c.tris > 0));
      }
      const worstRocker = Math.max(...comps.filter((c) => c.rides).map((c) => c.spanFromPivot));
      const nearestStatic = Math.min(...comps.filter((c) => !c.rides).map((c) => c.spanFromPivot));
      check(
        `${file}: the rocker/frame split has room to be wrong in — rocker reaches ${worstRocker.toFixed(2)} in, the nearest static ${nearestStatic.toFixed(2)}`,
        worstRocker <= SELECTOR_CEIL_IN && nearestStatic >= SELECTOR_FLOOR_IN,
        `${worstRocker.toFixed(3)} / ${nearestStatic.toFixed(3)}`,
      );
    }

    if (FIELD_LOW_GLB_SCENE) {
      const fg = assembleFieldGroups(FIELD_LOW_GLB_SCENE, 'low');
      check('the loader moves the braces AND the rocker off the static frame nodes', fg.braceTris > 0 && fg.rockerTris > 0, `${fg.braceTris} brace / ${fg.rockerTris} rocker tris`);
      // nothing rocker-shaped may be LEFT behind in a frame node, or half of it would still freeze
      const leftBehind = hiveFrameComponents(fg.root).filter((c) => c.rides);
      check(
        'nothing within the rocker span is left in a hive FRAME node after the reparent',
        leftBehind.length === 0,
        leftBehind.map((c) => `${c.node}:${c.tris}t`).join(', '),
      );
      for (const a of ['red', 'blue'] as const) {
        const tray = fg.hives[a].tray;
        const moved: THREE.Mesh[] = [];
        tray.traverse((o) => {
          if (o instanceof THREE.Mesh && /tray-(rocker|brace)$/.test(o.name)) moved.push(o);
        });
        check(`${a}: every reparented part hangs off the TILTING group, not the frame`, moved.length > 0, `${moved.length} meshes`);
        const pivot = fieldColliders3d().trays[a].pivot;
        // the reference pose is the one the CAD captured — the single tilt at which the frozen
        // rocker used to look right.
        const rest = cadCaptureTheta(a);
        const sample = (theta: number): THREE.Vector3[] => {
          tray.rotation.set(theta, 0, 0);
          tray.updateMatrixWorld(true);
          const out: THREE.Vector3[] = [];
          for (const m of moved) {
            const pos = m.geometry.getAttribute('position');
            const step = Math.max(1, Math.floor(pos.count / 40));
            for (let i = 0; i < pos.count; i += step) out.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld));
          }
          return out;
        };
        const at0 = sample(rest);
        let worst = 0;
        let spread = 0;
        for (const theta of [-0.5236, -0.2618, 0, 0.2618, 0.5236]) {
          const now = sample(theta);
          const rot = new THREE.Matrix4()
            .makeTranslation(pivot[0], pivot[1], pivot[2])
            .multiply(new THREE.Matrix4().makeRotationX(theta - rest))
            .multiply(new THREE.Matrix4().makeTranslation(-pivot[0], -pivot[1], -pivot[2]));
          for (let i = 0; i < now.length; i++) {
            const want = at0[i].clone().applyMatrix4(rot);
            worst = Math.max(worst, now[i].distanceTo(want));
            spread = Math.max(spread, now[i].distanceTo(at0[i]));
          }
        }
        check(`${a}: the rocker is RIGID on the tray — its pose at any tilt is the captured pose rotated about the pivot`, worst < 1e-3, `${worst.toFixed(5)} in`);
        check(`${a}: ...and it really does move (a frozen part would pass the line above trivially)`, spread > 6, `${spread.toFixed(2)} in over the full swing`);
        tray.rotation.set(rest, 0, 0);
      }
    }
  }

  // ── GROUND BEAM WINDING — owner report 2026-09-20: "the structural beams on the ground are
  // rendered as transparent on one side and opaque on the other." See `renderFieldGlb.ts`'s own
  // "THE GROUND BARS ARE WOUND INCONSISTENTLY" header for the full measurement this pins.
  //
  // ⚠️ ONLY `field.glb` (FIELD_GLB_SCENE) IS TOUCHED HERE. `assembleFieldGroups` mutates its
  // argument in place — reassigns resolved PBR materials over the glTF's `<finish>#<hex>` names,
  // replaces merged geometries with the post-extraction remainder — and a SECOND call on the same
  // object reads its own already-resolved material names back through `parseMaterialName`, which
  // rejects them and repaints everything grey (measured: every hive-frame mesh becomes
  // `__unrecognised__@hive_frame` and a `/groundbeam` mesh gets extracted a second, nested time).
  // `FIELD_LOW_GLB_SCENE` is already spent by the rocker block just above, so this block reads
  // `FIELD_GLB_SCENE` alone, RAW, before its own single `assembleFieldGroups` call.
  {
    const scene = FIELD_GLB_SCENE;
    check('field.glb parses, so the ground-beam checks below are not vacuous', scene !== null);
    if (scene) {
      // whole-COMPONENT z-band — see `GROUND_BEAM_MAX_Z` in renderFieldGlb.ts for why a
      // per-triangle test would slice the A-Frame Leg's own foot into this bucket.
      const GROUND_BEAM_MAX_Z_PIN = 3;
      const groundBeamByMesh = new Map<THREE.Mesh, number[]>();
      let anyGroundBeamComponent = false;
      for (const nodeName of HIVE_FRAME_NODES) {
        let node: THREE.Object3D | null = null;
        scene.traverse((o) => {
          if (node) return;
          if ((o.userData as { name?: string } | undefined)?.name === nodeName || o.name === nodeName) node = o;
        });
        if (!node) continue;
        (node as THREE.Object3D).traverse((o) => {
          if (!(o instanceof THREE.Mesh)) return;
          const { ofTriangle, spans } = weldedComponents(o);
          const tris: number[] = [];
          for (const [id, s] of spans) {
            if (s.zMax > GROUND_BEAM_MAX_Z_PIN) continue;
            anyGroundBeamComponent = true;
            for (let t = 0; t < ofTriangle.length; t++) if (ofTriangle[t] === id) tris.push(t);
          }
          if (tris.length > 0) groundBeamByMesh.set(o, tris);
        });
      }
      check('field.glb: at least one ground-beam-band component exists in the raw asset', anyGroundBeamComponent);
      // PIN THE DEFECT, AS THE 2026-09-20 REPORT FOUND IT: every ground-beam component is a CLOSED
      // shell (0 boundary edges) that is not consistently wound. Still true, and still the right
      // thing to pin — what CHANGED on 2026-09-21 is that it is true of the whole field and not of
      // these three bars, so the `DoubleSide` extraction those two assertions used to guard is gone
      // and the block below asserts the general repair instead. See `renderFieldGlb.ts`'s "IT IS
      // NOT THE GROUND BARS" header.
      let worstDefective = 0;
      for (const [mesh, tris] of groundBeamByMesh) {
        const stats = shellWindingStats(mesh, tris);
        check(
          `field.glb: a ground-beam component on "${mesh.name}" is a closed shell (0 boundary edges)`,
          stats.boundaryEdges === 0,
          `${stats.boundaryEdges} boundary edges of ${stats.boundaryEdges + stats.flippedEdges + stats.okInteriorEdges + stats.nonManifoldEdges}`,
        );
        check(
          `field.glb: ...and it is NOT consistently wound (this is exactly what makes it defective)`,
          stats.flippedEdges > 0,
          `${stats.flippedEdges} flipped interior edges`,
        );
        if (stats.flippedEdges > 0) worstDefective++;
      }
      check('field.glb: the pinned defect actually applies to at least one mesh', worstDefective > 0);

      // NOW THE FIX: one single `assembleFieldGroups` call. The ground bars are no longer
      // `DoubleSide` — they are WOUND CORRECTLY, which is cheaper and right from both sides — so
      // what is asserted here is that nothing in a hive frame needs doubling at all any more.
      const fg = assembleFieldGroups(scene, 'low');
      check(
        'field.glb: the loader repaired ground-beam-era winding as part of the general pass',
        fg.winding.reversedTris > 0,
        `${fg.winding.reversedTris} of ${fg.winding.totalTris} triangles reversed`,
      );
      let doubleSidedTris = 0;
      let frontSidedTris = 0;
      for (const frame of [fg.hives.red.frame, fg.hives.blue.frame, fg.sharedFrame].filter((o): o is THREE.Object3D => !!o)) {
        frame.traverse((o) => {
          if (!(o instanceof THREE.Mesh)) return;
          const mat = Array.isArray(o.material) ? o.material[0] : o.material;
          const idx = o.geometry.getIndex();
          const tris = (idx ? idx.count : o.geometry.getAttribute('position').count) / 3;
          if (mat.side === THREE.DoubleSide) doubleSidedTris += tris;
          else frontSidedTris += tris;
        });
      }
      check(
        'field.glb: no hive-frame triangle is DoubleSide any more — the bars are wound right instead',
        doubleSidedTris === 0,
        `${doubleSidedTris} doubleSided vs ${frontSidedTris} frontSided`,
      );
      // 34,976 as measured — the frames' own total less the braces and the rocker, which
      // `reparentTrayBraces` has already moved onto the two trays by this point.
      check('field.glb: ...and the frames still have their triangles', frontSidedTris > 30000, String(frontSidedTris));
    }
  }

// ── THE WHOLE-FIELD WINDING REPAIR — owner report 2026-09-21: "a lot of mounting brackets,
// especially black and gray ones with complex geometry, have holes in them from different angles
// and they are glitchy and broken."
//
// `renderFieldGlb.ts`'s "IT IS NOT THE GROUND BARS" header carries the measurement: 193 of 193
// components of `field.glb` are closed shells with MIXED winding, ~49 % of every part's triangles
// wound inward, confirmed independently by ray parity. These blocks pin the DEFECT in the raw
// asset and the REPAIR in the assembled scene, for both LODs.
//
// ⚠️ EACH BLOCK PARSES ITS OWN SCENE. `assembleFieldGroups` mutates its argument in place, and
// `FIELD_GLB_SCENE` / `FIELD_LOW_GLB_SCENE` are both already spent by the blocks above — a second
// call on one reads its own resolved material names back through `parseMaterialName`, which
// rejects them and repaints the field grey.
{
  const raw = WIND_RAW_HIGH;
  check('bracket winding: field.glb re-parses for its own block', raw !== null);
  if (raw) {
    let comps = 0;
    let mixed = 0;
    let mixedTris = 0;
    let boundaryComps = 0;
    let totalTris = 0;
    raw.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      for (const c of analyseMeshShells(o)) {
        comps++;
        totalTris += c.tris;
        if (c.boundaryEdges > 0) boundaryComps++;
        if (c.flippedEdges > 0) {
          mixed++;
          mixedTris += c.tris;
        }
      }
    });
    // THE DEFECT, stated as the owner's report measures: it is not three bars, it is everything.
    check(
      'bracket winding: the RAW field.glb is inconsistently wound across essentially every component',
      comps > 100 && mixed / comps > 0.9,
      `${mixed} of ${comps} components mixed, ${mixedTris} of ${totalTris} tris`,
    );
    // ...and it is NOT the open-sheeting defect `CLEAR_SHEETS_ARE_SINGLE_SIDED` named. Zero
    // boundary edges anywhere on the high LOD is what makes case (c) — reorient, stay FrontSide —
    // the right answer rather than a blanket DoubleSide.
    check(
      'bracket winding: ...and not one high-LOD component is genuinely OPEN (no boundary edges at all)',
      boundaryComps === 0,
      `${boundaryComps} components with a boundary edge`,
    );
  }
}

{
  // THE REPAIR, on the HIGH LOD. The load-bearing claim: after `assembleFieldGroups`, no mesh that
  // renders single-sided still has a component with a flipped interior edge or an inward-facing
  // shell — which is the whole of "holes from different angles", stated as a measurement.
  const scene = WIND_FIX_HIGH;
  check('bracket winding: field.glb parses for the repair block', scene !== null);
  if (scene) {
    const fg = assembleFieldGroups(scene, 'low');
    check('bracket winding: the pass ran over the whole field, not one node', fg.winding.meshes > 20, String(fg.winding.meshes));
    check(
      'bracket winding: about half of every part was wound inward and got reversed',
      fg.winding.reversedTris / fg.winding.totalTris > 0.3 && fg.winding.reversedTris / fg.winding.totalTris < 0.7,
      `${fg.winding.reversedTris} of ${fg.winding.totalTris}`,
    );
    check(
      'bracket winding: every shell was orientable — nothing here is a genuine modelling error',
      fg.winding.nonOrientableIslands === 0,
      String(fg.winding.nonOrientableIslands),
    );
    // HIGH LOD: no component is open, so not one triangle moves off FrontSide. The draw cost of
    // the fix is zero here, and the 6,690 triangles the ground-beam patch used to double are back
    // on the cheap path.
    check('bracket winding: field.glb needs NO DoubleSide at all', fg.winding.openTris === 0, String(fg.winding.openTris));

    let frontTris = 0;
    let doubleTris = 0;
    let clearTris = 0;
    let stillBroken = 0;
    let worst = '';
    const meshes: THREE.Mesh[] = [];
    fg.root.traverse((o) => {
      if (o instanceof THREE.Mesh) meshes.push(o);
    });
    for (const o of meshes) {
      const mat = (Array.isArray(o.material) ? o.material[0] : o.material) as THREE.Material;
      const idx = o.geometry.getIndex();
      const tris = Math.floor((idx ? idx.count : o.geometry.getAttribute('position').count) / 3);
      if (mat.transparent) {
        clearTris += tris;
        continue;
      }
      if (mat.side === THREE.DoubleSide) {
        doubleTris += tris;
        check(
          `bracket winding: the DoubleSide mesh "${o.name}" is an OPEN-shell split, never a clear panel`,
          o.userData.bbDoubleSided === true && mat.transparent !== true,
        );
        continue;
      }
      frontTris += tris;
      for (const c of analyseMeshShells(o)) {
        if (c.flippedEdges === 0 && (c.signedVolume >= 0 || c.open)) continue;
        stillBroken++;
        if (!worst) worst = `${o.name} tris=${c.tris} flipped=${c.flippedEdges} vol=${c.signedVolume.toFixed(2)}`;
      }
    }
    check(
      'bracket winding: NO single-sided component is left with inverted or mixed winding',
      stillBroken === 0,
      stillBroken === 0 ? `${frontTris} FrontSide triangles all consistent` : `${stillBroken} still broken, e.g. ${worst}`,
    );
    check('bracket winding: ...and the correct shells stayed FrontSide rather than being blanket-doubled', doubleTris === 0 && frontTris > 200000, `${frontTris} front / ${doubleTris} double`);
    check('bracket winding: the clear panels are still their own transparent surface', clearTris > 10000, String(clearTris));
  }
}

{
  // THE CLEAR PANELS ARE UNTOUCHED, byte for byte. Their look is four measured tuning passes deep
  // (the dielectric header) and every number in it was fitted against the asset AS IT SHIPS, so a
  // winding repair under them would quietly halve the layer count the veil was sized for. This
  // compares each clear-panel mesh's index buffer in the assembled scene against a FRESH parse.
  const scene = WIND_CLEAR_HIGH;
  const pristine = WIND_PRISTINE_HIGH;
  check('clear panels: both parses succeeded', scene !== null && pristine !== null);
  if (scene && pristine) {
    // ⚠️ DIGEST THE CORNER POSITIONS IN ORDER, NOT THE INDEX. `styleScene`'s
    // `computeCreasedNormals` splits a vertex into one copy per distinct normal and rewrites the
    // index accordingly (`walls glass#e6e6e6` goes 1,642 verts -> 4,455), so an index digest moves
    // on every mesh whether its winding was touched or not. The corner POSITIONS in triangle order
    // are invariant under that split and flip the moment a triangle is reversed, which is exactly
    // the property being asserted.
    const windingOf = (root: THREE.Object3D, transparentOnly: boolean): Map<string, string> => {
      const out = new Map<string, string>();
      root.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        const mat = (Array.isArray(o.material) ? o.material[0] : o.material) as THREE.Material;
        const glb = (mat.name ?? '').split('@')[0];
        const isClear = glb.startsWith('glass#') || glb === 'plastic#e6e6e6';
        if (transparentOnly ? !mat.transparent : !isClear) return;
        const idx = o.geometry.getIndex();
        const pos = o.geometry.getAttribute('position');
        if (!idx || !pos) return;
        let h = 0;
        for (let i = 0; i < idx.count; i++) {
          const v = idx.getX(i);
          for (const c of [pos.getX(v), pos.getY(v), pos.getZ(v)]) h = (h * 31 + Math.round(c * 4096)) % 2147483647;
        }
        const path = `${((o.parent?.userData as { name?: string } | undefined)?.name ?? o.parent?.name ?? '?')}/${glb}`;
        out.set(path, `${idx.count}:${h}`);
      });
      return out;
    };
    const before = windingOf(pristine, false);
    const fg = assembleFieldGroups(scene, 'low');
    const after = windingOf(fg.root, true);
    // three, and exactly three: the perimeter `glass#e6e6e6` and one `plastic#e6e6e6` cell-skin
    // mesh per tray. The `hive_shared/frame` mesh carries the SAME glTF material name and is the
    // opaque ACM board — see `isClearPanel`, which is why that rule is keyed on the node too.
    check('clear panels: the assembled scene still has its three transparent panel meshes', after.size === 3, String(after.size));
    let compared = 0;
    let changed = 0;
    for (const [path, digest] of after) {
      const was = before.get(path);
      if (was === undefined) continue;
      compared++;
      if (was !== digest) changed++;
    }
    check('clear panels: their winding is BYTE-IDENTICAL to the raw asset (the repair skipped them)', compared === 3 && changed === 0, `${compared} compared, ${changed} changed`);
    // ...and the control that says the digest can actually see a change: the ACM panel shares the
    // `plastic#e6e6e6` name, is NOT clear, and therefore IS repaired.
    const acmPath = 'hive_shared/frame/plastic#e6e6e6';
    const acmAfter = windingOf(fg.root, false).get(acmPath);
    check(
      'clear panels: ...and the same digest DOES move on the opaque ACM board, so the check is not vacuous',
      acmAfter !== undefined && before.get(acmPath) !== undefined && acmAfter !== before.get(acmPath),
      `${before.get(acmPath)} -> ${acmAfter}`,
    );
    check(
      'clear panels: ...and the winding pass counted them as skipped rather than silently missing them',
      fg.winding.clearPanelTris > 10000,
      String(fg.winding.clearPanelTris),
    );
    let clearDouble = 0;
    fg.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const mat = (Array.isArray(o.material) ? o.material[0] : o.material) as THREE.Material;
      if (mat.transparent && mat.side === THREE.DoubleSide) clearDouble++;
    });
    check('clear panels: still DoubleSide, as CLEAR_SHEETS_ARE_SINGLE_SIDED decided', clearDouble === 3, String(clearDouble));
  }
}

{
  // THE LOW LOD is the only place `DoubleSide` is used at all: the simplifier opens real holes in
  // the small parts, and a component with no closed inside has no outward to orient it to. This
  // pins that the split is SCOPED — a small minority, the rest single-sided and consistent.
  const scene = WIND_FIX_LOW;
  check('bracket winding: field-low.glb parses for its own block', scene !== null);
  if (scene) {
    const fg = assembleFieldGroups(scene, 'low');
    check('bracket winding (low): the pass ran', fg.winding.meshes > 20 && fg.winding.reversedTris > 0, `${fg.winding.meshes} meshes, ${fg.winding.reversedTris} reversed`);
    check('bracket winding (low): the decimator DOES open real holes, so the DoubleSide path is live', fg.winding.openComponents > 0 && fg.winding.openTris > 0, `${fg.winding.openComponents} comps / ${fg.winding.openTris} tris`);
    let frontTris = 0;
    let doubleTris = 0;
    let stillBroken = 0;
    let splitMeshes = 0;
    const meshes: THREE.Mesh[] = [];
    fg.root.traverse((o) => {
      if (o instanceof THREE.Mesh) meshes.push(o);
    });
    for (const o of meshes) {
      const mat = (Array.isArray(o.material) ? o.material[0] : o.material) as THREE.Material;
      const idx = o.geometry.getIndex();
      const tris = Math.floor((idx ? idx.count : o.geometry.getAttribute('position').count) / 3);
      if (mat.transparent) continue;
      if (o.userData.bbDoubleSided) {
        splitMeshes++;
        doubleTris += tris;
        check(`bracket winding (low): the split mesh "${o.name}" renders DoubleSide`, mat.side === THREE.DoubleSide, `side=${mat.side}`);
        check(`bracket winding (low): ...and stayed OPAQUE — a structural part is never routed through the clear-panel material`, mat.transparent !== true);
        continue;
      }
      check(`bracket winding (low): "${o.name}" was not blanket-doubled`, mat.side !== THREE.DoubleSide, `side=${mat.side}`);
      frontTris += tris;
      for (const c of analyseMeshShells(o)) {
        if (c.flippedEdges === 0 && (c.signedVolume >= 0 || c.open)) continue;
        stillBroken++;
      }
    }
    check('bracket winding (low): at least one open shell was actually split out', splitMeshes > 0, String(splitMeshes));
    check('bracket winding (low): NO single-sided component is left inverted or mixed', stillBroken === 0, String(stillBroken));
    check(
      'bracket winding (low): the DoubleSide share stays a small minority (scoped, not blanket)',
      doubleTris > 0 && doubleTris < frontTris * 0.15,
      `${doubleTris} double vs ${frontTris} front`,
    );
  }
}

  /**
   * ── THE PERFORATED SCORING ELEMENTS ────────────────────────────────────────────────────────
   *
   * Owner, 2026-09-21: "For higher graphics settings, model the balls accurately with the holes.
   * Consider grabbing the actual accurate cad."
   *
   * `public/models/biobuzz/elements.glb` is a REAL CAD EXTRACTION, not a model by eye: one
   * `am-5851: Pollen` and one `am-5852: Blue Nectar` solid out of the SAME sha-pinned field STEP
   * `convert.py` reads and deliberately drops (`RE_ELEMENT`), through
   * `scripts/field-cad/elements.py` + `elements.mjs` (`npm run element-cad`). These checks are
   * what stop the asset and the game drifting apart: the CAD's own radius against the SIM's
   * constant, the triangle budget a full field is drawn against, and the winding, which on a
   * ball that is LOOKED THROUGH is the difference between a hole and a hole-shaped hole in the
   * ball behind it.
   */
  {
    check('elements.glb: the shipped asset decodes', ELEMENTS_GLB_SCENE !== null);
    if (ELEMENTS_GLB_SCENE) {
      const byName = new Map<string, THREE.Mesh>();
      ELEMENTS_GLB_SCENE.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) byName.set(String(o.userData?.name ?? o.name), o as THREE.Mesh);
      });
      check('elements.glb: it carries exactly the two element meshes', byName.size === 2 && byName.has('pollen') && byName.has('nectar'), [...byName.keys()].join(','));

      // PER BALL. A match has up to ~100 elements on screen across the two `InstancedMesh`es,
      // drawn again in the sun's depth pass on High/Ultra — this is the number the tessellation
      // deflection in `elements.mjs` is chosen against, and it is a ratchet.
      const TRI_BUDGET = 3000;
      for (const [kind, expectedR] of [['pollen', BB_POLLEN_R] as const, ['nectar', BB_NECTAR_R] as const]) {
        const mesh = byName.get(kind);
        if (!mesh) continue;
        mesh.updateWorldMatrix(true, false);
        const geo = mesh.geometry;
        const pos = geo.getAttribute('position');
        const idx = geo.getIndex();
        const tris = (idx ? idx.count : pos.count) / 3;
        check(`elements.glb: ${kind} is inside the ${TRI_BUDGET}-triangle budget`, tris > 0 && tris <= TRI_BUDGET, `${tris} tris`);

        // ⚠️ `getX/getY/getZ`, NEVER `geometry.applyMatrix4`: `meshopt` stores POSITION as a
        // NORMALIZED Int16 (`KHR_mesh_quantization`) and `applyMatrix4` writes floats straight
        // back into that Int16 array. Measured on this very asset, doing it the obvious way
        // turned two clean shells at r 1.33/1.40 into a smear of radii from 0.60 to 1.40 — a
        // convincing-looking failure that has nothing to do with the CAD.
        const v = new THREE.Vector3();
        let rmax = 0;
        let rmin = Infinity;
        for (let i = 0; i < pos.count; i++) {
          v.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(mesh.matrixWorld);
          rmax = Math.max(rmax, v.length());
          rmin = Math.min(rmin, v.length());
        }
        check(
          `elements.glb: ${kind}'s outer radius matches its config constant to ${ELEMENT_RADIUS_TOL_IN} in`,
          Math.abs(rmax - expectedR) <= ELEMENT_RADIUS_TOL_IN,
          `CAD ${rmax.toFixed(4)} vs config ${expectedR}`,
        );
        // IT IS A SHELL, NOT A BALL. Every vertex is on one of the two spheres or on a bore wall
        // between them, so the closest one to the centre is the inner sphere — proof the
        // extraction kept the cavity the holes look into, rather than a solid the bores dimpled.
        check(`elements.glb: ${kind} is hollow — its innermost vertex is well inside its outer radius`, rmin < rmax * 0.99, `inner ${rmin.toFixed(4)}, outer ${rmax.toFixed(4)}`);

        // ── WINDING. One closed, consistently-wound, outward-facing shell ──────────────────
        // This is the check the whole asset turns on. A holed ball is seen THROUGH its holes, so
        // the inner sphere and all 26 bore walls face the camera; if `elements.py`'s
        // `TopAbs_REVERSED` flip were missing or inverted, those would be back-faces and every
        // hole would show the ball's far wall or nothing at all. `field.glb` HAS this defect on
        // its ground bars (`fixGroundBeamWinding`) — this asset must not.
        const comps = analyseMeshShells(mesh);
        check(`elements.glb: ${kind} is ONE connected component`, comps.length === 1, `${comps.length}`);
        const all: number[] = [];
        for (let t = 0; t < tris; t++) all.push(t);
        const stats = shellWindingStats(mesh, all);
        check(`elements.glb: ${kind} is a CLOSED shell (no boundary edges)`, stats.boundaryEdges === 0, `${stats.boundaryEdges}`);
        check(
          `elements.glb: ${kind} is CONSISTENTLY wound, so no component needs DoubleSide`,
          stats.flippedEdges === 0 && stats.nonManifoldEdges === 0,
          `${stats.flippedEdges} flipped, ${stats.nonManifoldEdges} non-manifold`,
        );
        // ...and wound OUTWARD, not inward: a consistently-wound shell facing the wrong way would
        // pass every test above and render inside-out. The divergence-theorem volume is positive
        // for outward and negative for inward, and its MAGNITUDE separates a shell from a solid.
        const solid = (4 / 3) * Math.PI * expectedR ** 3;
        check(
          `elements.glb: ${kind} faces OUTWARD and encloses a shell, not a solid`,
          stats.signedVolume > 0 && stats.signedVolume < solid * 0.35,
          `vol ${stats.signedVolume.toFixed(3)} in3 against a solid's ${solid.toFixed(3)}`,
        );
      }

      // THE CAD'S OWN NUMBERS SHIP BESIDE THE MESH. `elements.py` measures them off the B-rep
      // (analytic sphere/cylinder faces), not off a triangulation, so this file is the record of
      // what the CAD says — including the one place it disagrees with `config.ts`.
      const meas = JSON.parse(
        readFileSync(join(root, 'public', 'models', 'biobuzz', 'elements-measurements.json'), 'utf8'),
      ) as Record<string, { boreCount: number; configDeltaIn: number; wallIn: number; boreDiameterIn: number }>;
      check('elements-measurements.json: both kinds are 26-bore balls', meas.pollen?.boreCount === 26 && meas.nectar?.boreCount === 26);
      check('elements-measurements.json: POLLEN agrees with BB_POLLEN_R exactly', meas.pollen?.configDeltaIn === 0, `${meas.pollen?.configDeltaIn}`);
      // ⚠️ NOT A BUG, AND NOT TO BE "FIXED" HERE. The CAD says NECTAR is r 1.810 and `config.ts`
      // says 1.800. The CAD is authoritative for DIMENSIONS (owner ruling 2026-09-18) but this
      // radius is also the sphere Rapier solves and the number every flower/hive/intake tolerance
      // was measured against, so moving it is a SIM change the owner decides. The delta is pinned
      // here so it cannot drift further unnoticed while it waits.
      check(
        'elements-measurements.json: the NECTAR disagreement is still the known 0.010 in, and no larger',
        Math.abs((meas.nectar?.configDeltaIn ?? 1) - 0.01) < 1e-9,
        `${meas.nectar?.configDeltaIn}`,
      );
    }
  }

  /**
   * ── THE TIER GATE, AND THE SPHERE THAT ALWAYS STANDS ───────────────────────────────────────
   *
   * `elementDetail` is the seventeenth setting and it is NOT `meshDetail`: that one is already
   * `high` on Medium, and 100 perforated balls plus 100 more shadow casters is exactly what the
   * Medium column exists to avoid. Sphere / sphere / CAD / CAD.
   */
  {
    check('Low and Medium keep the cheap sphere', GFX_PRESETS.low.elementDetail === 'sphere' && GFX_PRESETS.medium.elementDetail === 'sphere');
    check('High and Ultra get the CAD ball', GFX_PRESETS.high.elementDetail === 'cad' && GFX_PRESETS.ultra.elementDetail === 'cad');
    // THE REPLAY EXPORT runs at a FIXED High (`SceneOptions.quality`, plan §4.7) and reads its
    // settings straight out of that column, so it inherits the accurate balls with no branch of
    // its own — this is the assertion that keeps that true if the column ever moves.
    check('the fixed-tier export column carries the CAD ball', GFX_PRESETS.high.elementDetail === 'cad');
    check('a junk stored value falls back to the tier column', coerceGraphicsSettings({ elementDetail: 'holes' }, GFX_PRESETS.high).elementDetail === 'cad');
    check('a stored pick survives coercion', coerceGraphicsSettings({ elementDetail: 'sphere' }, GFX_PRESETS.high).elementDetail === 'sphere');
    check('...and a blob written before this row existed keeps the rest of its settings', coerceGraphicsSettings({ shadows: 'off' }, GFX_PRESETS.ultra).elementDetail === 'cad');
    check('the row is part of the preset identity, so picking it makes the preset honest', !matchesPreset({ ...GFX_PRESETS.high, elementDetail: 'sphere' }, 'high'));

    const elSrc = readFileSync(join(SCENE_DIR, 'renderElements.ts'), 'utf8');
    const glbSrc2 = readFileSync(join(SCENE_DIR, 'renderElementsGlb.ts'), 'utf8');
    const sceneSrc = readFileSync(join(SCENE_DIR, 'renderScene.ts'), 'utf8');
    check(
      'the spheres are built first and unconditionally, so a scene never waits on the asset',
      /export function buildBiobuzzElements\(detail: ElementDetail = 'sphere'\)/.test(elSrc) && /sphereGeo: \{ pollen: pollenGeo, nectar: nectarGeo \}/.test(elSrc),
    );
    check('a CAD load failure warns and leaves the spheres, it does not throw', /console\.warn\([^)]*stay smooth spheres/.test(elSrc));
    check('the arriving asset re-reads the INTENT, so a pick made during the fetch wins', /const geo = els\.detail === 'cad' && els\.cadGeo \? els\.cadGeo : els\.sphereGeo;/.test(elSrc));
    check('the scene applies the row live, beside the other element setting', /setElementDetail\(this\.elements, s\.elementDetail\);/.test(sceneSrc));
    check('...and the scene factory pre-warms the asset with the field so an export never draws a sphere', /loadElementGeometries\(\)\.catch\(\(\) => null\) : null,/.test(sceneSrc));
    check('the loader refuses a mesh whose radius is not the config constant', /outer radius \$\{rmax\.toFixed\(4\)\} in is not/.test(glbSrc2));
    // ONE RADIUS (owner, 2026-09-21: "Keep the sim ... As long as it is consistent"): the CAD
    // NECTAR is 1.810 in and the sim solves 1.800, so the loader fits the accepted mesh onto the
    // config constant — the perforated ball, the sphere fallback and the solved body are one size.
    check(
      'the loader draws every element at exactly the radius the sim solves (fits the mesh onto the config constant)',
      /const fit = expectedR \/ rmax;/.test(glbSrc2) && /out\[i\] \*= fit;/.test(glbSrc2),
    );
    check('the loader never applyMatrix4s the quantized attribute', !/geo\.applyMatrix4\(/.test(glbSrc2) && /pos\.getX\(i\), pos\.getY\(i\), pos\.getZ\(i\)/.test(glbSrc2));
    check('nothing is drawn DoubleSide — the CAD winding is what makes the holes read', !/THREE\.DoubleSide/.test(elSrc) && !/THREE\.DoubleSide/.test(glbSrc2));
    check('only what exists is drawn (the instance count is the live one, not the cap)', /els\.pollen\.count = pollenN;/.test(elSrc) && /els\.nectar\.count = nectarN;/.test(elSrc));

    // THE CHUNK BOUNDARY, re-asserted for the file this row was added to: `graphics/` is read by
    // `ui/GraphicsSection.tsx` and `src/contributors.ts`, both ordinary main-bundle files.
    const settingsSrc = readFileSync(join(BIOBUZZ_DIR, 'graphics', 'settings.ts'), 'utf8');
    check("graphics/settings.ts still imports neither `three` nor anything under `scene/`", !/from '[^']*\bthree\b/.test(settingsSrc) && !/from '[^']*\/scene\//.test(settingsSrc));
  }

  /**
   * ── ROLLING WITHOUT SLIPPING, FROM DISPLACEMENT ────────────────────────────────────────────
   *
   * A holed ball that slides without turning reads as wrong the instant a hole is visible, and
   * the sim keeps NO orientation for an element (`Artifact` is pos/vel/z/vz — a per-tick
   * quaternion on 56 balls is egress nobody asked for). So the renderer integrates one, from the
   * displacement between two DRAWN frames rather than from `v · SIM_DT`: that is exact at any
   * frame rate, through snapshot interpolation, and on a frame the sim did not step.
   *
   * Driven through the real `updateBiobuzzElements` against a real `World`, not against a belief
   * about it — the two failure modes this has to rule out (a teleport spinning the ball through
   * tens of radians, a rewind spinning every ball at once) are both things the per-frame loop
   * does, not things the helper does.
   */
  {
    const angleOf = (a: THREE.Quaternion, b: THREE.Quaternion): number => 2 * Math.acos(Math.min(1, Math.abs(a.dot(b))));
    const mkBall = (id: number) => ({
      id,
      pos: { x: 0, y: 0 },
      vel: { x: 0, y: 0 },
      z: 0,
      vz: 0,
      r: BB_POLLEN_R,
      color: 'yellow',
      state: { kind: 'ground' },
    });
    const seat = (b: unknown, w: World): void => {
      w.balls.length = 0;
      (w.balls as unknown[]).push(b);
    };

    const w = createBiobuzzWorld('free', 5, []);
    const ball = mkBall(7);
    seat(ball, w);
    const els = buildBiobuzzElements('sphere');

    // frame one only ESTABLISHES a position: there is no previous frame to have rolled from.
    updateBiobuzzElements(els, w);
    const seeded = els.spin.get(7)!.q.clone();
    check('a ball is seeded with an orientation of its own, not the identity', angleOf(seeded, new THREE.Quaternion()) > 1e-3);

    // A STRAIGHT ROLL: 3 in of travel on a 1.4-in ball is 3/1.4 rad about the axis perpendicular
    // to travel. Two frames, because one frame is only a position.
    const ROLL = 3;
    ball.pos.x = ROLL;
    w.tick += 1;
    updateBiobuzzElements(els, w);
    const rolled = els.spin.get(7)!.q.clone();
    check(
      'a straight roll turns distance / r radians',
      Math.abs(angleOf(seeded, rolled) - ROLL / BB_POLLEN_R) < 1e-6,
      `${angleOf(seeded, rolled).toFixed(6)} vs ${(ROLL / BB_POLLEN_R).toFixed(6)}`,
    );
    // ...about `up × travel`, which for travel along +x is +y. The opposite sign is the classic
    // way a rolling ball reads as skidding.
    const delta = rolled.clone().multiply(seeded.clone().invert()).normalize();
    const axis = new THREE.Vector3(delta.x, delta.y, delta.z).normalize();
    check(
      '...about the axis horizontal-perpendicular to travel, in the rolling sense',
      axis.distanceTo(new THREE.Vector3(0, 1, 0)) < 1e-4,
      axis.toArray().map((n) => n.toFixed(4)).join(','),
    );

    // HALVING THE STEP AND TAKING TWO OF THEM IS THE SAME TOTAL — the whole point of integrating
    // displacement rather than a velocity times a fixed timestep. A renderer running at twice the
    // rate must not spin the ball twice as fast.
    {
      const els2 = buildBiobuzzElements('sphere');
      const w2 = createBiobuzzWorld('free', 5, []);
      const b2 = mkBall(7);
      seat(b2, w2);
      updateBiobuzzElements(els2, w2);
      const start = els2.spin.get(7)!.q.clone();
      for (let i = 1; i <= 2; i++) {
        b2.pos.x = (ROLL * i) / 2;
        w2.tick += 1;
        updateBiobuzzElements(els2, w2);
      }
      check('two half-steps roll exactly as far as one whole one', Math.abs(angleOf(start, els2.spin.get(7)!.q) - ROLL / BB_POLLEN_R) < 1e-6);
    }

    // A TELEPORT IS NOT TRAVEL. `derive.ts` re-tags a landed element at a hive cell's own
    // position, `park()` moves it to a cell centre, a capture takes it off the field. Integrating
    // `d / r` across one of those spins the ball through tens of radians in a single frame.
    const beforeJump = els.spin.get(7)!.q.clone();
    ball.pos.x = ROLL + 60;
    w.tick += 1;
    updateBiobuzzElements(els, w);
    check('a teleport does not spin the ball at all', angleOf(beforeJump, els.spin.get(7)!.q) < 1e-6);
    // ...and it RECORDS the new position, so the next real frame rolls from there rather than
    // replaying the jump.
    ball.pos.x = ROLL + 61;
    w.tick += 1;
    updateBiobuzzElements(els, w);
    check('...and the frame after a teleport rolls normally from the new position', Math.abs(angleOf(beforeJump, els.spin.get(7)!.q) - 1 / BB_POLLEN_R) < 1e-6);

    // A REWIND moves every ball at once and none of them rolled to get there.
    const beforeRewind = els.spin.get(7)!.q.clone();
    ball.pos.x = 1;
    w.tick = 0;
    updateBiobuzzElements(els, w);
    check('a rewind spins nothing', angleOf(beforeRewind, els.spin.get(7)!.q) < 1e-6);

    // A HELD BALL KEEPS ITS ORIENTATION AND ITS ENTRY. It is hidden while held, so the point is
    // the RELEASE: the frame it comes back it must roll from where it actually is, and it must
    // not snap its whole hole pattern back to the identity on the way through.
    w.tick = 100;
    ball.pos.x = 0;
    updateBiobuzzElements(els, w);
    const beforeHeld = els.spin.get(7)!.q.clone();
    (ball as { state: unknown }).state = { kind: 'held', robot: 0 };
    for (let i = 0; i < 5; i++) {
      ball.pos.x = i * 10;
      w.tick += 1;
      updateBiobuzzElements(els, w);
    }
    check('a held ball is tracked but never rolled', angleOf(beforeHeld, els.spin.get(7)!.q) < 1e-6);
    check('...and it keeps its entry rather than being pruned back to a fresh orientation', els.spin.has(7));
    (ball as { state: unknown }).state = { kind: 'ground' };
    ball.pos.x = 42;
    w.tick += 1;
    updateBiobuzzElements(els, w);
    check('...so its release is a continuation, rolling only the 2 in it has actually moved', Math.abs(angleOf(beforeHeld, els.spin.get(7)!.q) - 2 / BB_POLLEN_R) < 1e-6);

    // AND A BALL THAT LEAVES THE WORLD IS PRUNED, so a long session does not grow the map.
    w.balls.length = 0;
    w.tick += 1;
    updateBiobuzzElements(els, w);
    check('an id that has left `world.balls` is dropped', els.spin.size === 0);

    // TWO BALLS DO NOT SHOW THE SAME FACE. 40 POLLEN spawn with no orientation of their own, and
    // seeding them all identically is exactly as wrong-looking as not turning them at all.
    const faces = new Set<string>();
    for (let id = 0; id < 40; id++) {
      const e = buildBiobuzzElements('sphere');
      const ww = createBiobuzzWorld('free', 5, []);
      seat(mkBall(id), ww);
      updateBiobuzzElements(e, ww);
      const q = e.spin.get(id)!.q;
      faces.add([q.x, q.y, q.z, q.w].map((n) => n.toFixed(5)).join(','));
    }
    check('40 freshly spawned POLLEN show 40 different faces', faces.size === 40, `${faces.size}`);

    // AND THE DETAIL SWITCH IS A GEOMETRY SWAP, WITH THE SPHERE AS THE STANDING ANSWER. Node has
    // no `fetch` for a relative URL, so `cad` here exercises exactly the failure path a player
    // offline sees: the pick is remembered, the spheres stay on screen, nothing throws.
    const swap = buildBiobuzzElements('sphere');
    check('a sphere build draws the sphere geometry', swap.pollen.geometry === swap.sphereGeo.pollen && swap.nectar.geometry === swap.sphereGeo.nectar);
    setElementDetail(swap, 'cad');
    check('asking for CAD before the asset exists keeps the sphere on screen', swap.detail === 'cad' && swap.pollen.geometry === swap.sphereGeo.pollen);
    setElementDetail(swap, 'sphere');
    check('...and switching back is the same two assignments', swap.detail === 'sphere' && swap.pollen.geometry === swap.sphereGeo.pollen);
  }
}

/**
 * THE 3D BACKGROUND CHOICES AND THE 3D FLOWER READ-OUT (owner, 2026-09-21, two requests in one
 * session: "Add more choices for the 3d field background" and "for the top down view of the 3d
 * render, add a separate thing (like the 2d display) that shows inside the flower").
 *
 * Its own function rather than more blocks on the end of another one: both halves are about what
 * a player SEES rather than about a mesh or a collider, and the environment half is the only
 * place in this lane where a rendered-pixel measurement (`scratch/envshots.cjs`) is what set the
 * bounds being asserted.
 */
function environmentAndReadoutChecks(check: Check): void {
  // ─────────────────────────────────────────────────────────────────────────────────────────
  // THE ENVIRONMENT LIST (owner, 2026-09-21: "Add more choices for the 3d field background").
  //
  // Eight PAINTED domes joined the two fetched HDRIs and the procedural room. Every check here
  // is a rule the eight had to be tuned INTO rather than a transcription of what they ended up
  // at — the measurements behind the bounds are in `graphics/environments.ts`'s own comments and
  // in that session's report (rendered-pixel contrast, per environment, off real captures).
  // ─────────────────────────────────────────────────────────────────────────────────────────
  {
    check(
      'the settings allowlist and the picker list are the SAME ids in the SAME order',
      ENVIRONMENT_IDS.length === BB_ENVIRONMENT_IDS.length &&
        ENVIRONMENT_IDS.every((id, i) => id === BB_ENVIRONMENT_IDS[i]),
      `${ENVIRONMENT_IDS.join(',')} vs ${BB_ENVIRONMENT_IDS.join(',')}`,
    );
    check('every id resolves to a def with that id', BB_ENVIRONMENTS.every((e) => environmentDef(e.id) === e));
    check(
      'fourteen environments: the five photographed venues retired, the GRB hall (a generated model) and three downloaded models added (2026-11-04), the room still first',
      BB_ENVIRONMENTS.length === 14 && BB_ENVIRONMENTS[0].id === 'room',
      String(BB_ENVIRONMENTS.length),
    );

    // COERCION, both directions. A stored id this build still knows survives; anything else falls
    // back to the TIER's own column, never to a whole-object reset (`settings.ts`'s field-by-field
    // rule) — which is what a REMOVED environment would take on an older device.
    for (const id of ENVIRONMENT_IDS) {
      check(
        `${id}: a stored pick round-trips`,
        coerceGraphicsSettings({ environment: id }, GFX_PRESETS.medium).environment === id,
      );
    }
    // `sports-hall` was a modeled room planned and turned down before it shipped (2026-11-04)
    for (const junk of ['school_hall', 'gym-01', 'sports-hall', '', null, 7, {}] as unknown[]) {
      check(
        `an unknown stored environment (${JSON.stringify(junk)}) falls back to the tier column`,
        coerceGraphicsSettings({ environment: junk }, GFX_PRESETS.high).environment === GFX_PRESETS.high.environment,
      );
    }
    check('an unknown id still resolves to the room rather than throwing', environmentDef('nope' as EnvironmentId).id === 'room');

    // COPY (`docs/ui-standard.md` §8) — a label, and a note that says what this place DOES to the
    // picture rather than repeating its own name.
    for (const e of BB_ENVIRONMENTS) {
      const firstWord = e.note.split(' ')[0];
      check(
        `${e.id}: sentence-case copy that does not restate its label`,
        e.name.length > 2 &&
          e.name[0] === e.name[0].toUpperCase() &&
          e.note.length > 4 &&
          !/[.]$/.test(e.note) &&
          firstWord === firstWord[0].toUpperCase() + firstWord.slice(1) &&
          !e.note.toLowerCase().includes(e.name.toLowerCase()),
        `${e.name} / ${e.note}`,
      );
    }

    // ONE RIG PER ENVIRONMENT, AND `BASE_RIG` IS renderCore's OWN NUMBERS. `graphics/` may not
    // import anything under `scene/` (the boundary check below), so the copy is verified by
    // reading the constants out of the renderer's source — the same technique the lane already
    // uses for the light-rig check.
    {
      const core = readFileSync(join(SCENE_DIR, 'renderCore.ts'), 'utf8');
      const num = (name: string): number => Number(new RegExp(`export const ${name} = ([0-9.]+)`).exec(core)?.[1]);
      const hexc = (name: string): number => Number(new RegExp(`export const ${name} = (0x[0-9a-f]+)`).exec(core)?.[1]);
      check(
        'BASE_RIG is renderCore.ts’s shared light rig, value for value',
        BASE_RIG.hemiSky === hexc('SCENE_HEMI_SKY') &&
          BASE_RIG.hemiGround === hexc('SCENE_HEMI_GROUND') &&
          BASE_RIG.hemiIbl === num('SCENE_HEMI_INTENSITY') &&
          BASE_RIG.hemiNoIbl === num('SCENE_HEMI_INTENSITY_NO_IBL') &&
          BASE_RIG.sunIntensity === num('SCENE_SUN_INTENSITY') &&
          BASE_RIG.exposure === num('SCENE_EXPOSURE'),
        JSON.stringify(BASE_RIG),
      );
      check(
        'the two environments that predate the rigs carry BASE_RIG unchanged',
        (['room', 'monochrome-studio'] as const).every((id) => environmentDef(id).rig === BASE_RIG),
      );
    }

    // THE LEGIBILITY BOUNDS. Gameplay beats mood: the alliance colours, the yellow POLLEN and the
    // blue NECTAR are drawn at CONSTANTS, so the lighting is the only thing that can push them out
    // of their pairs, and each of these bounds is one way that happened during the tuning.
    const chanOf = (hex: number): number[] => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
    /** a BRIGHT colour's cast, as the ratio of its widest to its narrowest channel. Right for the
     * key light, which is always near white; useless on a dark one, where two channels a handful
     * of levels apart already read as a large ratio. */
    const cast = (hex: number): number => {
      const c = chanOf(hex);
      return Math.max(...c) / Math.max(1, Math.min(...c));
    };
    /** a colour's ABSOLUTE chroma, 0..1 — the right measure for the hemisphere's dark ground
     * bounce, where the ratio above is meaningless (`night`'s `0x1a1f2a` is 16 levels of spread
     * and a ratio of 1.62; `gym`'s deliberately warm `0x6b5c45` is 38 levels and only 1.55). */
    const chroma = (hex: number): number => {
      const c = chanOf(hex);
      return (Math.max(...c) - Math.min(...c)) / 255;
    };
    for (const e of BB_ENVIRONMENTS) {
      const r = e.rig;
      const [sx, sy, sz] = r.sun;
      const elevation = (Math.atan2(sz, Math.hypot(sx, sy)) * 180) / Math.PI;
      check(`${e.id}: the key light clears 25° of elevation`, elevation >= 25, `${elevation.toFixed(1)}°`);
      check(
        // 1.7 is `sunset`'s own amber (`0xffd2a0`, 1.59) plus a little, and it is a bound with a
        // MEASUREMENT behind it: at that key the rendered POLLEN-to-red-NECTAR contrast is 1.65,
        // against 1.68 under the neutral room — i.e. the warm key does not collapse the pair. A
        // real orange (`0xff8030`) is 5.3 and would.
        `${e.id}: the key light's own colour is a cast, not a filter`,
        cast(r.sunColor) <= 1.7,
        `${r.sunColor.toString(16)} ratio ${cast(r.sunColor).toFixed(2)}`,
      );
      check(
        // the widest in the list is `gym`'s wood bounce at 0.149 — a saturated floor bounce is
        // what turns a red NECTAR on a red hive tray into one shape, and this is the bound that
        // keeps every ground term inside "tinted" rather than "coloured".
        `${e.id}: the hemisphere GROUND bounce stays near neutral`,
        chroma(r.hemiGround) <= 0.16,
        `${r.hemiGround.toString(16)} chroma ${chroma(r.hemiGround).toFixed(3)}`,
      );
      check(
        `${e.id}: exposure and both hemisphere intensities are in range, and the no-IBL term is the larger`,
        r.exposure >= 1 && r.exposure <= 1.6 && r.hemiIbl > 0 && r.hemiIbl <= 4 && r.hemiNoIbl > r.hemiIbl,
        `exp ${r.exposure}, hemi ${r.hemiIbl}/${r.hemiNoIbl}`,
      );
    }

    // THE PAINTED DOMES. `look` is the recipe `scene/renderEnvironment.ts` paints; the room has
    // none (three's own `RoomEnvironment` plus the THEMED letterbox) and neither does a fetched
    // HDRI (the HDRI is the surround).
    const painted = BB_ENVIRONMENTS.filter((e) => e.look);
    check('twelve painted domes: the eight added on 2026-09-21, the GRB hall’s and the three downloaded models’', painted.length === 12, String(painted.length));
    check('no environment is both painted and fetched', BB_ENVIRONMENTS.every((e) => !(e.look && e.hdri)));
    check(
      'the room is neither: it is three’s RoomEnvironment on the themed backdrop',
      !environmentDef('room').look && !environmentDef('room').hdri,
    );
    for (const e of painted) {
      const look = e.look!;
      const ts = look.sky.map(([t]) => t);
      check(
        `${e.id}: the dome's stops run zenith to nadir inside [0,1], no repeats`,
        look.sky.length >= 2 &&
          ts.every((t, i) => t >= 0 && t <= 1 && (i === 0 || t > ts[i - 1])) &&
          look.sky.every(([, c]) => c >= 0 && c <= 0xffffff),
        ts.join(','),
      );
      check(
        `${e.id}: the background's blur and dim are in range`,
        look.blur >= 0 && look.blur <= 1 && look.intensity > 0.5 && look.intensity <= 1,
        `blur ${look.blur}, intensity ${look.intensity}`,
      );
      if (look.lamp) {
        check(
          `${e.id}: the lamp sits somewhere on the dome`,
          look.lamp.az >= 0 &&
            look.lamp.az < 360 &&
            look.lamp.el > -90 &&
            look.lamp.el < 90 &&
            look.lamp.r > 0 &&
            look.lamp.r <= 60,
          JSON.stringify(look.lamp),
        );
      }
      if (look.truss) {
        check(
          `${e.id}: the truss ring is a bar above the horizon`,
          look.truss.el > 0 && look.truss.el < 90 && look.truss.h > 0 && look.truss.h < 20,
          JSON.stringify(look.truss),
        );
      }
      if (look.silhouette) {
        const sil = look.silhouette;
        check(
          `${e.id}: the silhouette band is BELOW the horizon and has teeth`,
          sil.top >= 0.5 && sil.bottom > sil.top && sil.bottom <= 1 && sil.teeth >= 4 && sil.alpha > 0 && sil.alpha <= 1,
          JSON.stringify(sil),
        );
      }
    }

    // ─────────────────────────────────────────────────────────────────────────────────────
    // THE VENUE (owner, 2026-09-21: "The graphic lighting environment is too basic. Make it
    // render an actual environment instead of blurry lights").
    //
    // A `scene.background` dome has no parallax, no horizon and — on the CAD field path — no
    // ground under it at all, so every environment now also builds REAL geometry around the
    // field (`scene/renderVenue.ts`). Every check below is a rule that geometry had to be
    // tuned INTO, and three of them are bugs the first build shipped and the captures caught.
    //
    // ⚠️ **THE VENUE IS BUILT FOR REAL HERE, BEHIND A ONE-METHOD CANVAS STUB.** It is DOM-free
    // except for the ground's `CanvasTexture`, and that one call is what this stub answers —
    // `THREE.CanvasTexture` only ever stores the object as `image`, so nothing downstream of it
    // needs a real 2D context. Measuring the built group is the whole point: "the shell is wider
    // than the orbit camera can zoom" is not a claim a grep can make.
    {
      const hadDoc = 'document' in globalThis;
      const stubCtx = new Proxy({}, { get: () => () => ({ addColorStop(): void {} }) });
      if (!hadDoc) {
        (globalThis as { document?: unknown }).document = {
          createElement: () => ({ width: 0, height: 0, getContext: () => stubCtx }),
        };
      }
      try {
        const ORBIT_RADIUS_MAX = 620; // `scene/renderCameras.ts` — the escape the guard exists for

        // THE GROUND'S MOTTLE IS SMOOTH AND SEAMLESS (2026-09-28, owner: "nothing in graphics
        // that mesh and create weird visual effects"). It was 200 hard-edged ±9 % squares stamped
        // identically into every 48-in repeat, which read as a pixel mosaic from above. Measured
        // on the 128-texel grid the texture is painted at.
        {
          const N = 128;
          let step = 0;
          let wrap = 0;
          for (let y = 0; y < N; y++) {
            for (let x = 0; x < N; x++) {
              const v = groundMottle(x / N, y / N);
              step = Math.max(step, Math.abs(groundMottle((x + 1) / N, y / N) - v), Math.abs(groundMottle(x / N, (y + 1) / N) - v));
            }
            wrap = Math.max(wrap, Math.abs(groundMottle(0, y / N) - groundMottle(1, y / N)), Math.abs(groundMottle(y / N, 0) - groundMottle(y / N, 1)));
          }
          // ×0.08 is the contrast the texture paints it at, so this is the largest texel-to-texel step in %
          check('the venue ground\'s mottle has no hard edge: no neighbouring texels differ by 1 % of the floor colour (the specks stepped 18 %)',
            step * 8 < 1, `${(step * 8).toFixed(3)} %`);
          check('...and it wraps, so its 48-in repeat has no seam', wrap < 1e-12, `${wrap}`);
        }

        check('every environment carries a venue of a known kind', BB_ENVIRONMENTS.every((e) =>
          ['hall', 'arena', 'studio', 'outdoor'].includes(e.venue.kind)));
        check(
          'the eleven venues are not all one kind — a picker of identical rooms is one room',
          new Set(BB_ENVIRONMENTS.map((e) => e.venue.kind)).size === 4,
        );

        const chanOfV = (hexv: number): number[] => [(hexv >> 16) & 255, (hexv >> 8) & 255, hexv & 255];
        const chromaV = (hexv: number): number => {
          const c = chanOfV(hexv);
          return (Math.max(...c) - Math.min(...c)) / 255;
        };

        for (const e of BB_ENVIRONMENTS) {
          const v: VenueSpec = e.venue;
          // ⚠️ THE CAMERA-ESCAPE BOUND. `workshop` first shipped at 290 in — smaller than the
          // orbit ring's own zoom-out — so the eye stood outside a `BackSide` shell and the
          // walls simply vanished. The DATA is held to it as well as the builder's clamp, so a
          // new environment cannot reintroduce it and quietly rely on the guard.
          if (v.kind !== 'outdoor') {
            check(`${e.id}: the enclosure is wider than the orbit camera can zoom`, v.half > ORBIT_RADIUS_MAX, `half ${v.half}`);
            check(`${e.id}: the ceiling is above the field's tallest furniture and below the room's width`,
              v.ceil >= 160 && v.ceil < v.half, `ceil ${v.ceil}`);
          } else {
            check(`${e.id}: an outdoor horizon is far, and its ground stays inside the 4000-in far plane`,
              v.half >= 800 && v.half * 1.35 < 4000, `half ${v.half}`);
          }
          // GAMEPLAY BEATS MOOD, the same rule the rigs are held to: the alliance reds/blues, the
          // yellow POLLEN and the blue NECTAR are the only saturated things allowed in frame, so
          // no venue surface may be a colour — only a tint.
          for (const [what, hexv] of [['floor', v.floor], ['wall', v.wall], ['trim', v.trim]] as const) {
            check(`${e.id}: the venue ${what} is a tint, not a colour`, chromaV(hexv) <= 0.26, `${hexv.toString(16)} chroma ${chromaV(hexv).toFixed(3)}`);
          }
          check(`${e.id}: an unlit venue declares no fittings, and a lit one is not blinding`,
            v.lampPower >= 0 && v.lampPower <= 3 && (v.lampPower === 0 || v.lamp > 0), `${v.lampPower}`);
        }

        // ── the BUILT group ────────────────────────────────────────────────────────────────
        for (const e of BB_ENVIRONMENTS) {
          const g = buildBiobuzzVenue(e.venue, 'high');
          check(`${e.id}: the venue builds as one named group with a ground in it`,
            g.name === 'bb-venue' && !!g.getObjectByName('bb-venue:ground'));

          const ground = g.getObjectByName('bb-venue:ground') as THREE.Mesh;
          // BELOW the CAD's own ALLIANCE AREA tape (z −0.589…−0.579), which a ground at −0.5
          // covers — the same number and the same reason the deleted `bb-room` floor carried.
          check(`${e.id}: the ground is under the CAD's alliance-area tape`, Math.abs(ground.position.z + 0.75) < 1e-9, String(ground.position.z));
          check(`${e.id}: the ground receives shadow`, ground.receiveShadow === true);
          // ⚠️ WHITE TINT, NOT THE FLOOR COLOUR. `color` MULTIPLIES `map`, and the first build
          // passed the floor colour to both: a 0x555b63 practice-room floor rendered as its own
          // albedo SQUARED, i.e. near black, which is exactly what the first capture showed.
          check(`${e.id}: the ground's tint is white, so its texture is not squared`,
            (ground.material as THREE.MeshStandardMaterial).color.getHex() === 0xffffff);

          let casters = 0;
          let meshes = 0;
          g.traverse((o) => {
            const m = o as THREE.Mesh;
            if (!m.isMesh) return;
            meshes++;
            if (m.castShadow) casters++;
          });
          // ⚠️ NOTHING IN A VENUE CASTS. The sun's shadow camera is sized to the FIELD
          // (±90.674, far 260) so its texels are spent where a robot is; a venue caster is
          // outside that frustum by construction and would cost a depth-pass submission for a
          // shadow that cannot land anywhere.
          check(`${e.id}: no venue mesh casts a shadow`, casters === 0, `${casters} of ${meshes}`);
          // DRAWS are the budget a venue can spend badly, which is why every structural part is
          // an `InstancedMesh` over one unit box. MEASURED at `high`: 2 (outdoor) … 7 (arena,
          // the only ones carrying seating and a crowd), 470 … 5,762 triangles — against a
          // High scene total of 337k–462k (`docs/area/biobuzz.md`'s element measurement).
          check(`${e.id}: the whole venue is a handful of draws, not a scene`, meshes <= 9, String(meshes));
          let tris = 0;
          g.traverse((o) => {
            const m = o as THREE.Mesh & THREE.InstancedMesh;
            if (!m.isMesh) return;
            const geo = m.geometry;
            const n = geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3;
            tris += n * (m.isInstancedMesh ? m.count : 1);
          });
          check(`${e.id}: and its triangle budget stays inside 2 % of a High scene`, tris <= 8000, String(Math.round(tris)));

          // ⚠️ NOTHING THIS MODULE BUILDS MAY STAND ON THE MAT, and the test has to be
          // PER-INSTANCE. The first spelling took `Box3.setFromObject` of each `InstancedMesh`
          // and failed on every one of them, correctly and uselessly: a colonnade RING's AABB
          // encloses the field by definition while no column is anywhere near it. So: walk the
          // instances, and a member passes if its own footprint clears the field rect OR it
          // hangs clear above it (a lighting truss and a ceiling fitting are over the field on
          // purpose; 130 in is well above the flowers, the hives and any shot arc that matters).
          const FIELD_RECT = 71;
          const OVERHEAD_CLEAR = 130;
          const im4 = new THREE.Matrix4();
          const pos3 = new THREE.Vector3();
          const scl3 = new THREE.Vector3();
          const quat = new THREE.Quaternion();
          for (const child of g.children) {
            const im = child as THREE.InstancedMesh;
            if (!im.isInstancedMesh) continue;
            let intruders = 0;
            let worst = '';
            for (let i = 0; i < im.count; i++) {
              im.getMatrixAt(i, im4);
              im4.decompose(pos3, quat, scl3);
              const clearsRect =
                Math.abs(pos3.x) - scl3.x / 2 > FIELD_RECT || Math.abs(pos3.y) - scl3.y / 2 > FIELD_RECT;
              if (clearsRect || pos3.z - scl3.z / 2 >= OVERHEAD_CLEAR) continue;
              intruders++;
              worst = `(${pos3.x.toFixed(0)}, ${pos3.y.toFixed(0)}, ${pos3.z.toFixed(0)})`;
            }
            check(`${e.id}: every ${child.name} member clears the field or hangs over it`, intruders === 0, `${intruders} at ${worst}`);
          }

          if (e.venue.kind !== 'outdoor') {
            const shell = g.getObjectByName('bb-venue:shell') ?? g.getObjectByName('bb-venue:cyc');
            const box = new THREE.Box3().setFromObject(shell!);
            check(`${e.id}: the built enclosure clears the orbit camera's furthest zoom`,
              Math.min(box.max.x, box.max.y, -box.min.x, -box.min.y) > ORBIT_RADIUS_MAX,
              `${box.max.x.toFixed(0)} / ${box.max.y.toFixed(0)}`);
          }

          // DETERMINISM: the crowd, the horizon and the ground's mottle all come off a hash, so
          // two builds are the same venue — an exported replay's first frame cannot differ from
          // its second, or from anybody else's.
          const again = buildBiobuzzVenue(e.venue, 'high');
          const key = (root3: THREE.Object3D): string => {
            const parts: string[] = [];
            root3.traverse((o) => {
              const im = o as THREE.InstancedMesh;
              if (im.isInstancedMesh) parts.push(`${im.name}:${im.count}:${Array.from(im.instanceMatrix.array).join(',')}`);
            });
            return parts.join('|');
          };
          check(`${e.id}: two builds of the same venue are identical`, key(g) === key(again));
        }

        // ⚠️ THE CAMERA GUARD IS THE BUILDER'S, NOT THE DATA'S — a spec under the bound is
        // clamped rather than trusted, which is what makes the rule survive a new environment.
        {
          const tiny: VenueSpec = { kind: 'hall', floor: 0x555555, wall: 0x666666, trim: 0x777777, lamp: 0xffffff, lampPower: 1, half: 290, ceil: 172 };
          const box = new THREE.Box3().setFromObject(buildBiobuzzVenue(tiny, 'high').getObjectByName('bb-venue:shell')!);
          check('a venue authored too small is CLAMPED past the orbit zoom, not built as written',
            box.max.x > ORBIT_RADIUS_MAX, box.max.x.toFixed(0));
        }

        // THE LADDER. Low pays for a ground, a shell and its fittings and nothing else; the
        // trussing, the colonnade, the seating and the crowd are the three higher columns'.
        {
          const arena = environmentDef('arena').venue;
          const countOf = (d: 'low' | 'high'): number => {
            let n = 0;
            buildBiobuzzVenue(arena, d).traverse((o) => {
              if ((o as THREE.Mesh).isMesh) n++;
            });
            return n;
          };
          check('the low venue is strictly cheaper than the high one', countOf('low') < countOf('high'), `${countOf('low')} vs ${countOf('high')}`);
          check('low still has a ground and an enclosure — it is a cheaper room, not no room',
            !!buildBiobuzzVenue(arena, 'low').getObjectByName('bb-venue:ground') &&
              !!buildBiobuzzVenue(arena, 'low').getObjectByName('bb-venue:shell'));
        }

        // WHICH TIER GETS WHICH, and why it is not `bbWheelDetail`'s split: MEDIUM is where the
        // empty backdrop looked worst (image-based lighting is off there, so the dome was not
        // even lighting anything), and nine instanced boxes is not the budget a wheel's
        // sixteen lathed corners are.
        check('only Low takes the cut; Medium and up get the full venue',
          bbVenueDetail(GFX_PRESETS.low, 'low') === 'low' &&
            bbVenueDetail(GFX_PRESETS.medium, 'medium') === 'high' &&
            bbVenueDetail(GFX_PRESETS.high, 'high') === 'high' &&
            bbVenueDetail(GFX_PRESETS.ultra, 'ultra') === 'high' &&
            bbVenueDetail(GFX_PRESETS.extreme, 'extreme') === 'high');
        check('meshDetail: low keeps its promise here too',
          bbVenueDetail({ meshDetail: 'low' }, 'ultra') === 'low');

        // AND THE OLD SURROUND IS GONE. `bb-room` was a grey disc and a grey cylinder built by
        // the CONSTANTS fallback alone — a second floor at the venue's own z would z-fight
        // across the whole frame, and its 424-in cylinder would sit inside every hall's walls.
        {
          const fieldSrc = readFileSync(join(SCENE_DIR, 'renderField.ts'), 'utf8');
          check('the procedural bb-room is gone from the constants field', !/name = 'bb-room'/.test(fieldSrc));
        }
      } finally {
        if (!hadDoc) delete (globalThis as { document?: unknown }).document;
      }
    }

    // ⚠️ THE EXPORT'S ENVIRONMENT IS A CONTRACT, NOT A DEFAULT. §4.7 fixes a replay export at
    // HIGH so the file does not come out at whatever the machine that made it was set to, which
    // means `GFX_PRESETS.high.environment` is what every exported video is rendered in. Eight new
    // choices must not quietly become one of them.
    // the GRB's championship hall since 2026-11-04 (a generated model; the school gym for a few hours
    // that day, after the photographed events hall it rendered in was retired)
    check('the fixed-High export tier renders in the GRB championship hall', GFX_PRESETS.high.environment === 'grb');
    check('...and Ultra and Extreme with it', GFX_PRESETS.ultra.environment === 'grb' && GFX_PRESETS.extreme.environment === 'grb');
    check(
      'Low and Medium still default to the generated room',
      GFX_PRESETS.low.environment === 'room' && GFX_PRESETS.medium.environment === 'room',
    );
    check(
      'every preset column names a real environment',
      GFX_TIERS.every((t) => (ENVIRONMENT_IDS as readonly string[]).includes(GFX_PRESETS[t].environment)),
    );

    // AND NO GPU-ONLY DEPENDENCY CREPT INTO `graphics/`. It is read by `src/ui/GraphicsSection.tsx`
    // and `src/contributors.ts`, both ordinary main-bundle files: an import of `three` or of
    // anything under `scene/` from here would drag the renderer chunk into the main bundle.
    const graphicsDir = join(BIOBUZZ_DIR, 'graphics');
    for (const f of readdirSync(graphicsDir).filter((n) => n.endsWith('.ts'))) {
      const src = readFileSync(join(graphicsDir, f), 'utf8');
      check(
        `graphics/${f} imports neither three nor scene/`,
        !/from\s+['"]three/.test(src) && !/from\s+['"][^'"]*scene\//.test(src),
      );
    }

    // THE Z-UP FIX. An environment map is sampled in three's own y-up frame and this scene is
    // z-up, so an unrotated dome lies on its side — measured, the first sunset build painted the
    // sky underfoot. Both the background and the light-gathering map take the SAME rotation.
    {
      const envSrc = readFileSync(join(SCENE_DIR, 'renderEnvironment.ts'), 'utf8');
      check(
        'the environment map is rotated into the scene’s z-up frame, background AND lighting',
        /backgroundRotation\.copy\(MAP_ROT\)/.test(envSrc) && /environmentRotation\.copy\(MAP_ROT\)/.test(envSrc),
      );
      check(
        'a painted dome is the surround even with image-based lighting OFF (Low and Medium have a picker at all)',
        /applySky\(def, lighting\)/.test(envSrc) && /scene\.environment = lighting \? tex : null/.test(envSrc),
      );
      check('an HDRI with the lighting off is still NOT fetched', /if \(!lighting\) \{[\s\S]{0,120}applyRoom\(false\);/.test(envSrc));
      // ENTRY LAG (2026-09-26): the constructor built a room PMREM (69 ms on entering Configure ▸
      // Robot) that Low and Medium, lighting off, threw away unused. Construction generates
      // nothing; the HDRI path compiles its shader during the fetch and lights the room meanwhile.
      {
        const ctor = envSrc.slice(envSrc.indexOf('export function createEnvironment('), envSrc.search(/\r?\n  return \{\r?\n    get current\(\)/));
        check(
          'createEnvironment builds no PMREM at construction (applyRoom(false), no eager equirect compile)',
          /\n  applyRoom\(false\);\r?\n/.test(ctor) && !/\n  applyRoom\(\);/.test(ctor) && !/\n  pmrem\.compileEquirectangularShader\(\)/.test(ctor),
        );
        check(
          '...and the HDRI path lights the room while it downloads and compiles the equirect shader then',
          /if \(!scene\.environment\) applyRoom\(true\);\s*pmrem\.compileEquirectangularShader\(\);\s*try \{/.test(envSrc),
        );
        check(
          'the builder preview hands envLighting to env.apply, as the match scene does',
          readFileSync(join(SCENE_DIR, 'renderPreview.ts'), 'utf8').includes('env.apply(s.environment, undefined, s.envLighting)'),
        );
      }
      // a CALL, not the words: the file's own header explains why the star field is hashed
      // rather than random, and the check must not fail on its own reasoning
      check('the dome is painted with no Math.random() call (an export must repaint the same sky)', !/Math\.random\(/.test(envSrc));
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────────────────
  // THE HDRI THAT CAN NEVER ARRIVE — the Discord Activity's CSP (audit #12).
  //
  // The activity is served through a proxy that admits only dsim's two Activity URL Mappings, so
  // `dl.polyhaven.org` is refused before the request leaves. `school-hall` was High's AND Ultra's
  // `environment` column and an ordinary desktop lands on one of those, so in the embed this was
  // the DEFAULT path: a blocked request per scene build, a silent substitution of three's generic
  // `RoomEnvironment` under a school hall's venue geometry, and a picker still advertising two
  // downloads that could not happen. `canFetchHdri` / `environmentDefFor` answer it up front.
  // ─────────────────────────────────────────────────────────────────────────────────────────
  {
    /** run `fn` with `window` stubbed onto a host that IS (or is not) Discord's activity proxy.
     * Node has no `window` at all, which is why `inDiscordActivity()` reads false in this suite
     * by default — the embed branch is unreachable without this. */
    const onHost = <T>(hostname: string, fn: () => T): T => {
      const g = globalThis as { window?: unknown };
      const had = Object.prototype.hasOwnProperty.call(g, 'window');
      const prev = g.window;
      g.window = {
        location: { hostname, search: '' },
        sessionStorage: { getItem: () => null, setItem: () => undefined },
      };
      try {
        return fn();
      } finally {
        if (had) g.window = prev;
        else delete g.window;
      }
    };

    const fetched = BB_ENVIRONMENTS.filter((e) => e.hdri);

    // EVERY FETCHED ENTRY NAMES A STAND-IN, AND THE STAND-IN COSTS NOTHING. A fallback that is
    // itself an HDRI, or an id that does not exist, is a fallback with somewhere else to fall.
    check(
      'every fetched environment names a PAINTED stand-in',
      fetched.length > 0 &&
        fetched.every((e) => {
          const alt = BB_ENVIRONMENTS.find((x) => x.id === e.hdri!.fallback);
          return !!alt && !!alt.look && !alt.hdri;
        }),
      fetched.map((e) => `${e.id}→${e.hdri!.fallback}`).join(' '),
    );
    // AND IT STANDS IN THE SAME KIND OF ROOM. `renderScene` builds the VENUE off the same row it
    // lights from, so a hall that fell back to an outdoor horizon would put a sky where the
    // ceiling was — the substitution has to be a different picture of the same place.
    check(
      'a stand-in venue is the same KIND as the room it stands in for',
      fetched.every((e) => environmentDef(e.hdri!.fallback).venue.kind === e.venue.kind),
      fetched.map((e) => `${e.venue.kind}→${environmentDef(e.hdri!.fallback).venue.kind}`).join(' '),
    );

    // OFF-EMBED NOTHING MOVES.
    check('outside an activity every id resolves to its own declared row', BB_ENVIRONMENT_IDS.every((id) => environmentDefFor(id) === environmentDef(id)));
    check('outside an activity an HDRI is still fetchable', canFetchHdri());
    check('...and the picker still offers all of them', pickableEnvironments().length === BB_ENVIRONMENTS.length);
    check(
      'a plain website host is not an activity',
      onHost('playdsim.com', () => canFetchHdri() && environmentDefFor('monochrome-studio').id === 'monochrome-studio'),
    );

    // IN THE EMBED THE SUBSTITUTION IS TOTAL: nothing resolves to a row that needs a download.
    check('inside the activity an HDRI is known to be unfetchable up front', !onHost('1234.discordsays.com', () => canFetchHdri()));
    check(
      'inside the activity the photo studio resolves to the painted dark studio',
      onHost('1234.discordsays.com', () => environmentDefFor('monochrome-studio').id) === 'cyc-dark',
      onHost('1234.discordsays.com', () => environmentDefFor('monochrome-studio').id),
    );
    check(
      'inside the activity NO id resolves to a row that has to be downloaded',
      onHost('1234.discordsays.com', () => BB_ENVIRONMENT_IDS.every((id) => !environmentDefFor(id).hdri)),
    );
    // and only the two move: a substitution that also re-pointed the painted entries would be
    // changing the picture for a reason that has nothing to do with the CSP
    check(
      'inside the activity every PAINTED id is left exactly where it was',
      onHost('1234.discordsays.com', () =>
        BB_ENVIRONMENTS.filter((e) => !e.hdri).every((e) => environmentDefFor(e.id) === e),
      ),
    );
    check(
      'inside the activity the picker drops the two downloads and keeps the rest',
      onHost('1234.discordsays.com', () => {
        const list = pickableEnvironments();
        return list.length === BB_ENVIRONMENTS.length - fetched.length && list.every((e) => !e.hdri);
      }),
    );
    // NOTHING IS BUNDLED AND NOTHING IS REWRITTEN. The substitution is a read-time resolution:
    // the stored setting still says `monochrome-studio`, so the same profile opened outside the
    // embed gets the HDRI back, and no `.hdr` joined the repo to make this work.
    {
      const envDataSrc = readFileSync(join(BIOBUZZ_DIR, 'graphics', 'environments.ts'), 'utf8').replace(/\r\n/g, '\n');
      check('the fix stores nothing — no write of the resolved id anywhere in the data module', !/localStorage|setGraphicsSetting/.test(envDataSrc));
      check(
        'the two HDRIs are still fetched from Poly Haven, not from a bundled copy',
        fetched.every((e) => /^https:\/\/dl\.polyhaven\.org\//.test(e.hdri!.url)),
      );
      // ⚠️ THE ONE PREDICATE. `discordGroup()` answers "which party", which can legitimately be
      // unknown inside a live embed (a reload with third-party storage blocked); "which CSP is
      // over this document" is `inDiscordActivity()` and only that.
      check(
        'the CSP question is asked of inDiscordActivity(), never of the party',
        /export function canFetchHdri\(\): boolean \{\n\s*return !inDiscordActivity\(\);\n\}/.test(envDataSrc),
      );
    }

    // THE RENDERER READS THE RESOLVED ROW FOR ALL THREE OF ITS JOBS. The rig, the venue and the
    // surround come off one row; before this they disagreed in the embed, which is how a school
    // hall's walls ended up around a field lit by three's generic box.
    {
      const sceneSrc = readFileSync(join(SCENE_DIR, 'renderScene.ts'), 'utf8');
      check('applyQuality lights and builds the venue from the RESOLVED row', /const def = environmentDefFor\(s\.environment\)/.test(sceneSrc));
      check('...and nothing in the scene reads the raw declared row any more', !/\benvironmentDef\(/.test(sceneSrc));
      const envSrc = readFileSync(join(SCENE_DIR, 'renderEnvironment.ts'), 'utf8');
      check('the loader resolves the same way before it considers fetching', /const def = environmentDefFor\(id\)/.test(envSrc));
      // A FAILURE IS REMEMBERED. Only successes were cached, so a refused fetch was re-issued on
      // every scene build and every graphics-settings change.
      check(
        'a failed .hdr is remembered for the document, not re-requested per scene',
        /failedHdri\.set\(id, \(failedHdri\.get\(id\) \?\? 0\) \+ 1\)/.test(envSrc) &&
          /if \(\(failedHdri\.get\(id\) \?\? 0\) >= HDRI_MAX_TRIES\) \{/.test(envSrc),
      );
      check(
        'graphics: the environment picker offers only what this client can fetch',
        /options=\{pickableEnvironments\(\)\.map\(/.test(readFileSync('src/ui/GraphicsSection.tsx', 'utf8')) &&
          !/options=\{BB_ENVIRONMENTS\.map\(/.test(readFileSync('src/ui/GraphicsSection.tsx', 'utf8')),
        'in the embed the HDRI host is not a URL mapping, so those tiles advertised a download that cannot happen',
      );
      check('...in MODULE scope, so it outlives the scene that learned it', /^const failedHdri = new Map<EnvironmentId, number>\(\);$/m.test(envSrc));
      check(
        '⚠️ ...but it COUNTS, so one blip does not cost the real environment for the whole run',
        /^const HDRI_MAX_TRIES = 2;$/m.test(envSrc),
        'a document is a whole Electron run; blacklisting on the first miss meant one bad second lasted until a restart',
      );
      check(
        '⚠️ ...and only the FETCH counts, so a GPU failure never blacklists a download that worked',
        // exactly ONE place records a failure, and it is the catch wrapped around the FETCH.
        // (A "no set() near a catch(err)" test cannot work: the legitimate fetch-catch is
        // itself a `catch (err)` with the set inside it — which is how this check first went
        // red. Counting the sites and pinning the one is the discriminator that holds.)
        (envSrc.match(/failedHdri\.set\(/g) ?? []).length === 1 &&
          /loadAsync\(source\.url\);\s*\} catch \(err\) \{\s*failedHdri\.set\(/.test(envSrc),
      );
      check(
        '⚠️ ...and the count does not last the whole run: a success clears it, and it expires',
        /failedHdri\.set\([^\n]*\n\s*hdriFailedAt\.set\(id, Date\.now\(\)\);\s*throw err;\s*\}\s*failedHdri\.delete\(id\);/.test(envSrc) &&
          /if \(Date\.now\(\) - \(hdriFailedAt\.get\(id\) \?\? 0\) >= HDRI_RETRY_MS\) failedHdri\.delete\(id\);\s*if \(\(failedHdri\.get\(id\) \?\? 0\) >= HDRI_MAX_TRIES\) \{/.test(envSrc),
        'two blips in one Electron run used to mean the stand-in until a restart',
      );
      // and the failure lands on the entry's own stand-in rather than on the flattest row there is
      check('a failed fetch falls back to the entry’s stand-in, not to `room`', /const alt = applyFallback\(source\.fallback, lighting\);/.test(envSrc));
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────────────────
  // THE FLOWER CONTENTS READ-OUT OVER THE 3D TOP-DOWN SHOT (owner, 2026-09-21: "for the top down
  // view of the 3d render, add a separate thing (like the 2d display) that shows inside the
  // flower").
  //
  // It is the 2D renderer's OWN `drawBiobuzzFlowerSections`, under an affine transform recovered
  // from three projected floor points — so what is checked here is the three things that are this
  // file's own: WHEN it draws, WHAT transform it draws under, and that it is still the same
  // drawing with the same elements in the same order.
  // ─────────────────────────────────────────────────────────────────────────────────────────
  {
    interface Disc {
      x: number;
      y: number;
      r: number;
      fill: string;
    }
    /** a permissive recording ctx: every call is a no-op, `arc` is kept with the fill in force,
     * and the TOP-LEVEL `setTransform` is kept because that is the projection under test. */
    const record = (draw: (ctx: CanvasRenderingContext2D) => void): { discs: Disc[]; xf: number[][] } => {
      const discs: Disc[] = [];
      const xf: number[][] = [];
      let fill = '';
      const sink: unknown = new Proxy(function () {}, { get: () => sink, apply: () => sink });
      const ctx = new Proxy(
        {},
        {
          get: (_t, k) => {
            if (k === 'fillStyle') return fill;
            if (k === 'arc') {
              return (x: number, y: number, r: number) => {
                discs.push({ x, y, r, fill: String(fill) });
              };
            }
            if (k === 'setTransform') {
              return (...a: number[]) => {
                xf.push(a);
              };
            }
            return sink;
          },
          set: (_t, k, v) => {
            if (k === 'fillStyle') fill = String(v);
            return true;
          },
        },
      ) as unknown as CanvasRenderingContext2D;
      draw(ctx);
      return { discs, xf };
    };

    /** THE OVERHEAD CAMERA'S OWN MAP, as a `project`: `Camera.worldToScreen`'s rotate-then-y-flip,
     * which is exactly what `renderCameras.ts`'s `updateOverhead` builds (an orthographic camera
     * straight above the origin whose `up` is the driver's screen-up). Orthographic + a plane is
     * affine, which is the property the read-out relies on and verifies for itself. */
    const PX_PER_IN = 4;
    const flatView = (viewAngle: number, camera: SceneOverlayView['camera'] = 'overhead'): SceneOverlayView => ({
      camera,
      viewAngle,
      dpr: 2,
      project: (x, y, _z, out) => {
        const c = Math.cos(viewAngle);
        const sn = Math.sin(viewAngle);
        out.x = 640 + (x * c - y * sn) * PX_PER_IN;
        out.y = 360 - (x * sn + y * c) * PX_PER_IN;
        out.visible = true;
      },
    });

    // A WORLD WITH SOMETHING TO SAY. The staged field is four columns of identical POLLEN, which
    // cannot show an ORDER — so one flower gets a NECTAR on top (who owns it) and another gets one
    // at the BOTTOM (the 5-point bonus, and the element that locks retrieval under G418).
    const fw = createBiobuzzWorld('free', 11, []);
    const fById = new Map(fw.balls.map((b) => [b.id, b]));
    const fStacks = fw.biobuzz!.flowers.map((f) => f.stack);
    check(
      'the staged world gives every flower a column to read',
      fStacks.every((s) => s.length >= 3),
      fStacks.map((s) => s.length).join(','),
    );
    const topOf1 = fById.get(fStacks[1][fStacks[1].length - 1])!;
    topOf1.color = 'red';
    topOf1.r = 1.8;
    const botOf2 = fById.get(fStacks[2][0])!;
    botOf2.color = 'blue';
    botOf2.r = 1.8;

    const POLLEN_INK = '#f2d14b';
    const NECTAR_BLUE_INK = '#007be1';
    const NECTAR_RED_INK = C.COLORS.red.toLowerCase();
    const EL_FILLS = [POLLEN_INK, NECTAR_RED_INK, NECTAR_BLUE_INK];
    const isElement = (d: Disc): boolean => d.r >= 1 && EL_FILLS.includes(d.fill.toLowerCase());

    // ── WHEN IT DRAWS ─────────────────────────────────────────────────────────────────────
    const overhead = record((ctx) => drawBiobuzzFlowerReadout(ctx, fw, flatView(0)));
    const drawn = overhead.discs.filter(isElement);
    const want = fStacks.reduce((n, s) => n + s.length, 0);
    check('overhead: one disc per element in all four columns', drawn.length === want, `${drawn.length} vs ${want}`);
    for (const cam of ['driver', 'chase', 'orbit', 'free'] as const) {
      check(
        `${cam}: nothing is drawn — the column is visible through the flower's own open sides`,
        record((ctx) => drawBiobuzzFlowerReadout(ctx, fw, flatView(0, cam))).discs.length === 0,
      );
    }
    // ⚠️ THE 2D SLOT STAYS EMPTY, and that is the check that stops the sections being painted
    // TWICE on the flat map — `drawBiobuzzField` already draws them there. The 3D slot is a
    // SEPARATE one for a reason `games/module.ts` records: a third argument on `drawOverlays`
    // silently handed DECODE's world-inch ramp strips a screen-pixel transform.
    check('BIOBUZZ fills the 3D slot and leaves the 2D one empty', !BIOBUZZ_MODULE.drawOverlays && !!BIOBUZZ_MODULE.drawSceneOverlay);
    check(
      'the module slot draws the read-out',
      record((ctx) => BIOBUZZ_MODULE.drawSceneOverlay!(ctx, fw, flatView(0))).discs.filter(isElement).length === drawn.length,
    );
    for (const id of ['decode', 'chain'] as const) {
      check(`${id} fills no 3D overlay slot, so a scene of its own would draw none of this`, !moduleFor(id).drawSceneOverlay);
    }

    // ── AND REFUSES A PROJECTION IT CANNOT DRAW THROUGH ───────────────────────────────────
    // The affine transform is legitimate for an ORTHOGRAPHIC top-down camera and for nothing
    // else. A camera that grew a perspective or a tilt must make this stop drawing, not draw the
    // four sections in the wrong places — so the recovered map is CHECKED against a fourth point.
    const bent: SceneOverlayView = {
      ...flatView(0),
      project: (x, y, _z, out) => {
        out.x = 640 + x * PX_PER_IN + x * y * 0.01;
        out.y = 360 - y * PX_PER_IN;
        out.visible = true;
      },
    };
    check('a projection that is not affine draws nothing at all', record((ctx) => drawBiobuzzFlowerReadout(ctx, fw, bent)).discs.length === 0);
    const degenerate: SceneOverlayView = {
      ...flatView(0),
      project: (_x, _y, _z, out) => {
        out.x = 640;
        out.y = 360;
        out.visible = true;
      },
    };
    check('a degenerate (edge-on) camera draws nothing', record((ctx) => drawBiobuzzFlowerReadout(ctx, fw, degenerate)).discs.length === 0);

    // ── THE TRANSFORM IT DRAWS UNDER, AND THAT IT TURNS WITH THE ALLIANCE ─────────────────
    check(
      'one top-level setTransform, carrying the device pixel ratio',
      overhead.xf.length === 1 && overhead.xf[0].length === 6,
      JSON.stringify(overhead.xf[0]),
    );
    {
      const [a, b, c2, d] = overhead.xf[0];
      const k = PX_PER_IN * 2; // dpr 2
      check(
        'at viewAngle 0 the map is the overhead camera’s own rotate-then-y-flip, times the dpr',
        Math.abs(a - k) < 1e-6 && Math.abs(b) < 1e-6 && Math.abs(c2) < 1e-6 && Math.abs(d + k) < 1e-6,
        overhead.xf[0].map((n) => n.toFixed(3)).join(','),
      );
    }
    for (const va of [Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const [a, b, c2, d] = record((ctx) => drawBiobuzzFlowerReadout(ctx, fw, flatView(va))).xf[0];
      const k = PX_PER_IN * 2;
      check(
        `the read-out turns with viewAngle ${((va * 180) / Math.PI).toFixed(0)}°, like the shot it is drawn over`,
        Math.abs(a - k * Math.cos(va)) < 1e-6 &&
          Math.abs(b + k * Math.sin(va)) < 1e-6 &&
          Math.abs(c2 + k * Math.sin(va)) < 1e-6 &&
          Math.abs(d + k * Math.cos(va)) < 1e-6,
        [a, b, c2, d].map((n) => n.toFixed(3)).join(','),
      );
    }

    // ── AND IT IS THE SAME DRAWING, IN THE SAME ORDER ────────────────────────────────────
    // The elements come out in `BB_FLOWERS` order and, inside a column, bottom to top — because
    // this is `drawBiobuzzFlowerSections`, driven by `flowerStackZ`, and not a second copy of the
    // stacking arithmetic. A fork would be free to disagree with the scorer; this cannot.
    {
      let k = 0;
      let ok = true;
      const detail: string[] = [];
      for (const s of fStacks) {
        for (const id of s) {
          const colour = fById.get(id)!.color;
          const got = drawn[k]?.fill.toLowerCase();
          const wantFill = colour === 'red' ? NECTAR_RED_INK : colour === 'blue' ? NECTAR_BLUE_INK : POLLEN_INK;
          if (got !== wantFill) {
            ok = false;
            detail.push(`#${k} want ${wantFill} got ${got}`);
          }
          k++;
        }
      }
      check('every column reads bottom-to-top in the elements’ own colours', ok, detail.slice(0, 4).join(' | '));
    }
    {
      // and the NECTAR are drawn at a NECTAR's radius: the size is the other half of what the
      // read-out says, and it comes off the element rather than off a constant in the renderer
      const radii = new Set(drawn.map((d) => d.r));
      check(
        'a NECTAR is drawn bigger than a POLLEN, at the elements’ real radii',
        radii.has(1.8) && radii.has(BB_POLLEN_R) && radii.size === 2,
        [...radii].join(','),
      );
    }

    // ── THE SEAM IT REACHES THE OVERLAY THROUGH ──────────────────────────────────────────
    {
      const rSrc = readFileSync(join(root, 'src', 'render', 'renderer.ts'), 'utf8');
      const readoutSrc = readFileSync(join(root, 'src', 'games', 'biobuzz', 'drawFlowerReadout.ts'), 'utf8');
      check(
        'the 3D overlay pass hands the game its own slot, with the camera the SCENE resolved',
        /mod\.drawSceneOverlay\(ctx, world, \{/.test(rSrc) && /scene\.camera \?\? 'driver'/.test(rSrc),
      );
      const sceneSrc2 = readFileSync(join(SCENE_DIR, 'renderScene.ts'), 'utf8');
      check(
        'BiobuzzScene reports the camera the last frame RESOLVED to, not the one the host asked for',
        /get camera\(\): SceneCamera \{[\s\S]{0,60}return this\.lastCamera;/.test(sceneSrc2),
      );
      const fieldSrc = readFileSync(join(root, 'src', 'games', 'biobuzz', 'drawField.ts'), 'utf8');
      check(
        'the read-out goes through the 2D renderer’s own section drawing',
        /export function drawBiobuzzFlowerSections/.test(fieldSrc) && /drawBiobuzzFlowerSections/.test(readoutSrc),
      );
      // ⚠️ AND IT DRAWS NOTHING OF ITS OWN. This is the check that keeps the two views from ever
      // parting company: the file works out ONE transform and hands over. The moment it grows an
      // `arc`, a `fillStyle` or a `lineWidth` it has started keeping a second opinion about what
      // a FLOWER looks like, and `drawFlowerSection`'s header explains why that drifts from the
      // SCORER rather than merely from the other picture.
      check(
        'and draws no primitive of its own — one transform, then the shared drawing',
        !/ctx\.(arc|fill|stroke|rect|moveTo|lineTo|beginPath)/.test(readoutSrc) &&
          !/ctx\.(fillStyle|strokeStyle|lineWidth|globalAlpha)\s*=/.test(readoutSrc) &&
          /ctx\.setTransform\(/.test(readoutSrc),
      );
      check('and the PiP minimap is left out deliberately, in writing', /PiP minimap/.test(readoutSrc));
    }
  }

  // ══ PHYSICAL MATERIALS (Extreme, 2026-09-27) — the `materials: 'physical'` row's lazy chunk ══
  //
  // `graphics/finishes.ts` is the three-free finish table (pinned by VALUE, since a smoke check is
  // the only thing that can answer "did a finish move"); `scene/renderSurfaces.ts` and its
  // `renderSurface*.ts` helpers are the applier. The finish NUMBERS (roughness, colour, the probe's
  // white balance) are still being tuned in another session working this same worktree, so this
  // pins RULES — a metalness that is 0 or 1 and nothing between, an import boundary, the wiring
  // standard mode depends on staying untouched — never a specific roughness or colour.
  {
    // ---- a. the finish table ---------------------------------------------------------------
    {
      const ids = Object.keys(FINISHES) as FinishId[];
      check('the finish table actually has entries (else every check below is vacuous)', ids.length > 0, String(ids.length));

      const badRoughness = ids.filter((id) => !(FINISHES[id].roughness >= 0 && FINISHES[id].roughness <= 1));
      check("every finish's roughness is in [0,1]", badRoughness.length === 0, badRoughness.join(', '));

      const badMetalness = ids.filter((id) => FINISHES[id].metalness !== 0 && FINISHES[id].metalness !== 1);
      check('every finish’s metalness is exactly 0 or 1 — nothing real is in between', badMetalness.length === 0, badMetalness.join(', '));

      const badSource = ids.filter((id) => typeof FINISHES[id].source !== 'string' || FINISHES[id].source.trim().length === 0);
      check('every finish carries a non-empty source', badSource.length === 0, badSource.join(', '));

      const emissiveish = ids.filter((id) => Object.keys(FINISHES[id]).some((k) => /emissive/i.test(k)));
      check('no finish carries an emissive-like key — a finish is what a surface is MADE OF, never a light', emissiveish.length === 0, emissiveish.join(', '));

      // the only real metals on the whole table (the `Finish` header: "nothing real is in
      // between; the old 0.05-0.7 values were neither metal nor paint") — everything else,
      // whatever it is called, is a dielectric.
      const METALS = new Set<FinishId>(['aluminiumClearAnodised', 'aluminiumExtrusion', 'aluminiumTube', 'steel', 'rivet', 'blackAnodised']);
      const notMetal = [...METALS].filter((id) => FINISHES[id].metalness !== 1);
      check(
        'the aluminium finishes (clear-anodised, extrusion, tube), steel, the rivet and the black anodise are metalness 1',
        notMetal.length === 0,
        notMetal.join(', '),
      );
      const wrongDielectric = ids.filter((id) => !METALS.has(id) && FINISHES[id].metalness !== 0);
      check(
        'every powder coat, plastic, rubber, paint, vinyl, the tile, the tapes and the venue floors are metalness 0',
        wrongDielectric.length === 0,
        wrongDielectric.join(', '),
      );

      // SATIN (2026-12-25): bead-blasted anodise mirrored a wood gym as bronze. Only a metal scatters
      const badSatin = ids.filter((id) => FINISHES[id].satin !== undefined && !(FINISHES[id].metalness === 1 && FINISHES[id].satin! > 0 && FINISHES[id].satin! < 1));
      check(
        'satin is a metal\'s share of scattered light, between 0 and 1, and the anodised aluminiums have it',
        badSatin.length === 0 && !!FINISHES.aluminiumClearAnodised.satin && !!FINISHES.aluminiumExtrusion.satin,
        badSatin.join(', '),
      );

      const robotFamilyIds = Object.values(ROBOT_FAMILY_FINISH);
      check(
        'every ROBOT_FAMILY_FINISH value is a FINISHES key',
        robotFamilyIds.every((id) => id in FINISHES),
        robotFamilyIds.filter((id) => !(id in FINISHES)).join(', '),
      );

      const venueFloorIds = Object.values(VENUE_FLOOR_FINISH);
      check(
        'every VENUE_FLOOR_FINISH value is a FINISHES key',
        venueFloorIds.every((id) => id in FINISHES),
        venueFloorIds.filter((id) => !(id in FINISHES)).join(', '),
      );

      const envIds = Object.keys(VENUE_FLOOR_FINISH).sort();
      const wantIds = [...ENVIRONMENT_IDS].sort();
      check(
        'VENUE_FLOOR_FINISH covers every EnvironmentId, no more and no fewer',
        envIds.length === wantIds.length && envIds.every((id, i) => id === wantIds[i]),
        `${envIds.join(',')} vs ${wantIds.join(',')}`,
      );

      const siliconeKind: string | undefined = FINISHES.siliconeRubber.detail?.kind;
      check(
        'siliconeRubber has no pips detail — a pip is a pixel at chase distance and is drawn as fine grain instead',
        siliconeKind !== 'pips',
        siliconeKind,
      );

      const f0 = finishF0(1.585);
      check(
        "finishF0(1.585) is polycarbonate's normal-incidence reflectance, ~0.0513",
        Math.abs(f0 - ((1.585 - 1) / (1.585 + 1)) ** 2) < 1e-9 && Math.abs(f0 - 0.0512) < 0.001,
        String(f0),
      );
    }

    // ---- b. the import boundary -------------------------------------------------------------
    {
      const surfacesImportRx = /from\s+['"][^'"]*renderSurfaces['"]|import\(\s*['"][^'"]*renderSurfaces['"]\s*\)/;
      const staticSurfacesImports: string[] = [];
      const dynamicSurfacesImports: string[] = [];
      for (const p of walkTs(join(root, 'src'))) {
        if (p === join(SCENE_DIR, 'renderSurfaces.ts')) continue; // the file does not import itself
        codeLines(p).forEach((line, i) => {
          if (!surfacesImportRx.test(line)) return;
          const loc = `${relPosix(p)}:${i + 1}`;
          if (/import\(/.test(line)) dynamicSurfacesImports.push(loc);
          else staticSurfacesImports.push(loc);
        });
      }
      check(
        'nothing imports renderSurfaces.ts STATICALLY (the physical-materials chunk must stay lazy)',
        staticSurfacesImports.length === 0,
        staticSurfacesImports.join(', '),
      );
      check(
        'renderSurfaces.ts is reached only from renderScene.ts and renderPreview.ts, both dynamically (the real import, the prefetch, and the type-only alias)',
        dynamicSurfacesImports.length >= 4 &&
          dynamicSurfacesImports.every(
            (l) => l.startsWith('src/games/biobuzz/scene/renderScene.ts:') || l.startsWith('src/games/biobuzz/scene/renderPreview.ts:'),
          ),
        dynamicSurfacesImports.join(', '),
      );

      // the renderSurface*.ts helpers: reached only from renderSurfaces.ts or a sibling, never
      // from renderScene.ts/renderPreview.ts directly (which would bypass the one chunk entry).
      const HELPERS = ['renderSurfaceKit', 'renderSurfaceProbe', 'renderSurfaceField', 'renderSurfaceRobots', 'renderSurfaceVenue'];
      const outsideHelperImports: string[] = [];
      for (const helper of HELPERS) {
        const rx = new RegExp(`from\\s+['"]\\.\\/${helper}['"]|import\\(\\s*['"]\\.\\/${helper}['"]\\s*\\)`);
        for (const p of walkTs(join(root, 'src'))) {
          if (p === join(SCENE_DIR, `${helper}.ts`)) continue;
          const base = relPosix(p);
          const isRenderSurfacesOrSibling = base === 'src/games/biobuzz/scene/renderSurfaces.ts' || HELPERS.some((h) => base === `src/games/biobuzz/scene/${h}.ts`);
          if (isRenderSurfacesOrSibling) continue;
          codeLines(p).forEach((line, i) => {
            if (rx.test(line)) outsideHelperImports.push(`${base}:${i + 1} -> ${helper}`);
          });
        }
      }
      check(
        'every renderSurface*.ts helper is imported only from renderSurfaces.ts or another renderSurface*.ts sibling',
        outsideHelperImports.length === 0,
        outsideHelperImports.join(', '),
      );

      // every file under scene/ being named render*.ts is already asserted near the top of this
      // lane — not duplicated here.
      const finishesSrc = readFileSync(join(BIOBUZZ_DIR, 'graphics', 'finishes.ts'), 'utf8');
      check(
        "graphics/finishes.ts imports no three.js and nothing from scene/ (it must run in Node with no GL context or canvas)",
        !/from\s+['"]three(\/[^'"]*)?['"]/.test(finishesSrc) && !/from\s+['"]\.\.\/scene\//.test(finishesSrc),
      );
    }

    // ---- c. bundleaudit routes the surfaces chunk ------------------------------------------
    {
      const auditSrc = readFileSync(join(root, 'scripts', 'bundleaudit.mjs'), 'utf8');
      const routeMarker = String.raw`if (/^renderSurfaces-[^/]*\.js$/.test(base)) return 'surfaces';`;
      check("bundleaudit routes renderSurfaces-*.js as 'surfaces', by filename", auditSrc.includes(routeMarker));
      check("bundleaudit has a 'surfaces' baseline", /\bsurfaces:\s*\{\s*gzip:/.test(auditSrc));
    }

    // ---- d. standard mode is untouched ------------------------------------------------------
    {
      const fieldGlbSrc = readFileSync(join(SCENE_DIR, 'renderFieldGlb.ts'), 'utf8');
      check('PANEL_ROUGHNESS (the standard clear-panel material) is still 0.18', /const PANEL_ROUGHNESS = 0\.18;/.test(fieldGlbSrc));

      const sceneSrc5 = readFileSync(join(SCENE_DIR, 'renderScene.ts'), 'utf8');
      const previewSrc5 = readFileSync(join(SCENE_DIR, 'renderPreview.ts'), 'utf8');
      check(
        'renderScene.ts and renderPreview.ts never touch bbBaseMat or call swapMesh/swapTree themselves — every swap goes through the surfaces interface',
        !/bbBaseMat|swapMesh\(|swapTree\(/.test(sceneSrc5) && !/bbBaseMat|swapMesh\(|swapTree\(/.test(previewSrc5),
      );

      check(
        'surf?.lower() runs in the SAME scene-pass finally as the bloom/panel-cap restore',
        /try \{\s*if \(this\.target && canSplit\(this\.renderer, this\.target\)\) \{[\s\S]{0,500}?this\.renderer\.render\(this\.scene, camera\);[\s\S]{0,400}?\} finally \{[\s\S]{0,600}?surf\?\.lower\(\);/.test(sceneSrc5),
      );

      const probeDirtySets = sceneSrc5.match(/this\.probeDirty = true;/g) ?? [];
      check(
        'the probe is dirtied in exactly three places — the environment resolving, a venue rebuild, and the surfaces chunk arriving',
        probeDirtySets.length === 3,
        String(probeDirtySets.length),
      );
      check(
        'the room probe recaptures only under `if (this.surfaces && this.probeDirty)`, never per frame',
        (sceneSrc5.match(/\.recapture\(/g) ?? []).length === 1 && /if \(this\.surfaces && this\.probeDirty\) \{\s*this\.probeDirty = false;/.test(sceneSrc5),
      );

      check(
        'robotsChanged() (identity comparison) replaced the old child-COUNT trigger — robotChildren is gone',
        sceneSrc5.includes('private robotsChanged()') && !sceneSrc5.includes('robotChildren'),
      );
    }

    // ---- e. the probe's box and its exposure gains (pure numbers, no GL context needed) ----
    {
      const encVenue: VenueSpec = { kind: 'hall', floor: 0, wall: 0, trim: 0, lamp: 0, lampPower: 0, half: 800, ceil: 200 };
      const smallVenue: VenueSpec = { kind: 'arena', floor: 0, wall: 0, trim: 0, lamp: 0, lampPower: 0, half: 100, ceil: 20 };
      const outVenue: VenueSpec = { kind: 'outdoor', floor: 0, wall: 0, trim: 0, lamp: 0, lampPower: 0, half: 200, ceil: 0 };

      const big = probeBoxFor(encVenue);
      check(
        'an enclosed room wider than 660 keeps its own half-extent, z from -1 to the ceiling',
        big.min[0] === -800 && big.min[1] === -800 && big.min[2] === -1 && big.max[0] === 800 && big.max[1] === 800 && big.max[2] === 200,
        JSON.stringify(big),
      );

      const small = probeBoxFor(smallVenue);
      check(
        'an enclosed room narrower than 660 is widened to it, and z tops out past the probe height when the ceiling is lower',
        small.min[0] === -660 && small.min[1] === -660 && small.max[0] === 660 && small.max[1] === 660 && small.max[2] === 37,
        JSON.stringify(small),
      );

      const out = probeBoxFor(outVenue);
      check(
        'outdoors the box reaches 1.35x the half-extent, z from -1 to 5000',
        out.min[0] === -270 && out.min[1] === -270 && out.max[0] === 270 && out.max[1] === 270 && out.max[2] === 5000,
        JSON.stringify(out),
      );

      // `ENCLOSED_MIN_HALF` mirrors renderVenue.ts's `VENUE_MIN_HALF` (not exported there) — a
      // source pin, so a change to either has to change both on purpose.
      const probeSrc = readFileSync(join(SCENE_DIR, 'renderSurfaceProbe.ts'), 'utf8');
      const venueSrc = readFileSync(join(SCENE_DIR, 'renderVenue.ts'), 'utf8');
      check(
        "the probe box's enclosed-room floor (660) is renderVenue.ts's VENUE_MIN_HALF",
        /const ENCLOSED_MIN_HALF = 660;/.test(probeSrc) && /const VENUE_MIN_HALF = 660;/.test(venueSrc),
      );

      const blackProbe = [0.05, 0.05, 0.05, 0.03, 0.03, 0.03] as const;
      const litDome = [0.8, 0.8, 0.8, 0.5, 0.5, 0.5] as const;
      const hemi = [1.3, 1.3, 1.3] as const;
      const nearBlack = probeGains(blackProbe, litDome, hemi, hemi);
      check(
        'probeGains clamps to 2.5 for a probe far darker than the lighting it stands in for',
        nearBlack.up === 2.5 && nearBlack.down === 2.5,
        JSON.stringify({ up: nearBlack.up, down: nearBlack.down }),
      );

      const brightProbe = [2, 2, 2, 2, 2, 2] as const;
      const dimDome = [0.1, 0.1, 0.1, 0.1, 0.1, 0.1] as const;
      const zeroHemi = [0, 0, 0] as const;
      const alreadyLit = probeGains(brightProbe, dimDome, zeroHemi, zeroHemi);
      check(
        'probeGains never lowers a probe already brighter than the lighting — clamped to [1, 2.5]',
        alreadyLit.up === 1 && alreadyLit.down === 1,
        JSON.stringify({ up: alreadyLit.up, down: alreadyLit.down }),
      );

      // THE WHITE BALANCE (`tint`), on the school hall's measured shape: a warm probe and a warm
      // dome under a WHITE hemisphere — the case that turned clear-anodised aluminium cream
      const lumOf = (t: readonly number[]): number => 0.2126 * t[0] + 0.7152 * t[1] + 0.0722 * t[2];
      const warm = (k: number): number[] => [1.33 * k, 0.94 * k, 0.59 * k];
      const hall = probeGains([...warm(0.27), ...warm(0.27)], [1.04, 0.76, 0.5, 1.04, 0.76, 0.5], [1.3, 1.3, 1.3], [0.09, 0.11, 0.14]);
      check(
        'probeGains white-balances a warm probe toward the white light it is lifted by (less red, more blue)',
        hall.upTint[0] < 0.95 && hall.upTint[2] > 1.15,
        JSON.stringify(hall.upTint),
      );
      check(
        'a probe tint has luminance 1, so the gain stays the one number that sets energy',
        Math.abs(lumOf(hall.upTint) - 1) < 1e-9 && Math.abs(lumOf(hall.downTint) - 1) < 1e-9,
        JSON.stringify([lumOf(hall.upTint), lumOf(hall.downTint)]),
      );
      check(
        'a half already brighter than its lighting keeps its own colour (tint exactly 1, 1, 1)',
        alreadyLit.upTint.every((v) => v === 1) && alreadyLit.downTint.every((v) => v === 1),
        JSON.stringify([alreadyLit.upTint, alreadyLit.downTint]),
      );
      const wild = probeGains([1, 0.01, 0.01, 0, 0, 0], [0.01, 0.01, 5, 0.5, 0.5, 0.5], [0, 0, 0], [0, 0, 0]);
      check(
        'the white balance is a correction, never a recolour: clamped per channel, finite, (1, 1, 1) for an unmeasurable half',
        wild.upTint.every(Number.isFinite) &&
          Math.max(...wild.upTint) / Math.min(...wild.upTint) <= 1.4 / 0.7 + 1e-9 &&
          wild.downTint.every((v) => v === 1),
        JSON.stringify([wild.upTint, wild.downTint]),
      );
    }

    // ---- f. detail generators run in Node (pure arithmetic, no canvas) --------------------
    {
      // tracks `DetailKind` in graphics/finishes.ts — a type has no runtime existence, so the nine
      // kinds are named here by hand.
      const KINDS: DetailKind[] = ['stipple', 'orangePeel', 'extrusion', 'bead', 'pips', 'weave', 'grain', 'speckle', 'layer'];
      const badLen: string[] = [];
      const badAlpha: string[] = [];
      const badSpan: string[] = [];
      const badWrap: string[] = [];
      const n = 256;
      for (const kind of KINDS) {
        const d = detailData(kind);
        if (d.length !== n * n * 4) badLen.push(kind);

        let alphaOk = true;
        for (let i = 3; i < d.length; i += 4) if (d[i] !== 255) alphaOk = false;
        if (!alphaOk) badAlpha.push(kind);

        let minR = 255;
        let maxR = 0;
        let minG = 255;
        let maxG = 0;
        for (let i = 0; i < d.length; i += 4) {
          minR = Math.min(minR, d[i]);
          maxR = Math.max(maxR, d[i]);
          minG = Math.min(minG, d[i + 1]);
          maxG = Math.max(maxG, d[i + 1]);
        }
        if (Math.max(maxR - minR, maxG - minG) < 200) badSpan.push(kind);

        let colWrap = 0;
        let colStep = 0;
        let rowWrap = 0;
        let rowStep = 0;
        for (let y = 0; y < n; y++) {
          const i0 = (y * n + 0) * 4;
          const i1 = (y * n + 1) * 4;
          const iN = (y * n + (n - 1)) * 4;
          colWrap = Math.max(colWrap, Math.abs(d[i0] - d[iN]), Math.abs(d[i0 + 1] - d[iN + 1]));
          colStep = Math.max(colStep, Math.abs(d[i0] - d[i1]), Math.abs(d[i0 + 1] - d[i1 + 1]));
        }
        for (let x = 0; x < n; x++) {
          const i0 = (0 * n + x) * 4;
          const i1 = (1 * n + x) * 4;
          const iN = ((n - 1) * n + x) * 4;
          rowWrap = Math.max(rowWrap, Math.abs(d[i0] - d[iN]), Math.abs(d[i0 + 1] - d[iN + 1]));
          rowStep = Math.max(rowStep, Math.abs(d[i0] - d[i1]), Math.abs(d[i0 + 1] - d[i1 + 1]));
        }
        if (colWrap > colStep * 2 + 4 || rowWrap > rowStep * 2 + 4) badWrap.push(kind);
      }
      check('every detailData(kind) is a 256x256 RGBA8 tile, for every DetailKind', badLen.length === 0, badLen.join(', '));
      check("every detail tile's alpha channel is 255 throughout", badAlpha.length === 0, badAlpha.join(', '));
      check("every detail tile's slope (R or G) spans close to the full 0-255 range", badSpan.length === 0, badSpan.join(', '));
      check(
        'every detail tile wraps — column 0 vs column 255 and row 0 vs row 255 differ by no more than a typical neighbour step',
        badWrap.length === 0,
        badWrap.join(', '),
      );

      const texFails: string[] = [];
      for (const kind of KINDS) {
        try {
          const tex = detailTexture(kind);
          if (tex !== null && !tex.isDataTexture) texFails.push(kind);
        } catch {
          texFails.push(`${kind} (threw)`);
        }
      }
      check('detailTexture(kind) returns a DataTexture (or null) under Node, for every kind, without throwing', texFails.length === 0, texFails.join(', '));
    }

    // ---- g. the probe's exposure gain applies to metals only -------------------------------
    {
      const kitSrc = readFileSync(join(SCENE_DIR, 'renderSurfaceKit.ts'), 'utf8');
      check(
        'makeTwin only takes the probe exposure for a metal (metalness === 1), never a dielectric',
        kitSrc.includes('exposure: recipe.probeExposure !== false && f.metalness === 1,'),
      );
      check(
        'the patched shader applies the exposure gain only under #ifndef BB_PROBE_RAW, gated by a roughness smoothstep',
        /#ifndef BB_PROBE_RAW[\s\S]{0,400}?smoothstep\( 0\.08, 0\.45, roughness \)/.test(kitSrc),
      );
    }

    // ---- h. every robot part's family tag maps through the finish table -------------------
    // `buildRobotGroup` needs `document.createElement('canvas')` for the sign/decal textures
    // (`renderRobots.ts`), and this headless lane has no DOM — so this is a SOURCE check over
    // every `cast(...)`/`tag(...)` call site's family literal, not a built group. TypeScript
    // already enforces this at compile time (`family: RobotFamily`, not `string`); this is the
    // runtime net for the day that type gets loosened to a plain string. "No robot material is
    // emissive" is already pinned (the front-bar block, above) — not duplicated here.
    {
      const lines = [...codeLines(join(SCENE_DIR, 'renderRobots.ts')), ...codeLines(join(SCENE_DIR, 'renderBay.ts'))];
      const families = new Set(Object.keys(ROBOT_FAMILY_FINISH));
      const seen: string[] = [];
      const bad: string[] = [];
      lines.forEach((line, i) => {
        if (!/\b(cast|tag)\(/.test(line)) return;
        const re = /'([a-zA-Z]+)'\s*\)/g;
        let m: RegExpExecArray | null;
        // eslint-disable-next-line no-cond-assign
        while ((m = re.exec(line))) {
          seen.push(m[1]);
          if (!families.has(m[1])) bad.push(`${m[1]} @${i + 1}`);
        }
      });
      check("every cast(...)/tag(...) family-tag site is found (else the check below is vacuous)", seen.length >= 40, String(seen.length));
      check("every robot part's family tag names a family ROBOT_FAMILY_FINISH maps", bad.length === 0, bad.join(', '));
    }

    // ---- i. clear panels don't cast/receive shadows, in physical mode only ----------------
    {
      const fieldApplierSrc = readFileSync(join(SCENE_DIR, 'renderSurfaceField.ts'), 'utf8');
      check(
        'the field applier turns cast AND receive off, via setShadow, for every clear sheet (transparent, depthWrite:false)',
        fieldApplierSrc.includes('if (mesh.isMesh && isClearSheet(mesh)) setShadow(mesh, false, false);') &&
          fieldApplierSrc.includes('return mats.some((m) => m.transparent && m.depthWrite === false);'),
      );
      check(
        'that shadow policy runs only from apply() — physical mode’s own entry point, never a standard-mode path',
        /apply\(field\): void \{[\s\S]{0,250}?sheets\(field\.walls\);/.test(fieldApplierSrc),
      );

      const kitSrc2 = readFileSync(join(SCENE_DIR, 'renderSurfaceKit.ts'), 'utf8');
      check(
        "restoreTree restores the parked shadow flags (setShadow's revert) for every mesh, including the clear sheets",
        /export function restoreTree[\s\S]{0,400}?restoreShadow\(mesh\);/.test(kitSrc2),
      );
    }
  }
}

/**
 * THE TILE JOINT IS A FAINT HAIRLINE (owner, 2026-10-10: "The edges between field tiles seem a
 * little too dark"). Measured off the scene-preview's own frames (`__bbSeamProbe`, the darkest
 * point of a joint below the DARKER of its two tiles), the old joint dipped 5-15 % at range
 * (under 4 px/in; Medium 5-11, High 6-12, Extreme 10-15) and 22-51 % up close (8+ px/in). At range
 * that is what the MIPS make of the painted line: they average it in linear light, so a seam's
 * darkness there is its linear darkening integrated across the joint, in inches of black. These
 * hold that integral, each colour's own darkening, and the Extreme floor's analytic seam, run
 * through the real shader edit and evaluated.
 */
function tileSeamContrastChecks(check: Check): void {
  const lin = (v: number): number => (v / 255 <= 0.04045 ? v / 255 / 12.92 : Math.pow((v / 255 + 0.055) / 1.055, 2.4));
  // how much darker than the mat, in linear light: 0 is the mat, 1 is black
  const dark = (h: string): number => 1 - lin(parseInt(h.slice(1, 3), 16)) / lin(parseInt(TILE_MAT.slice(1, 3), 16));
  const pct = (v: number): string => `${(v * 100).toFixed(1)} %`;
  const core = dark(TILE_JOINT);
  const shade = dark(TILE_JOINT_SHADE);
  check('the joint core is darker than the mat by at most half, in linear light (a hairline, not ink)',
    core > 0 && core <= 0.5, `${TILE_JOINT}: ${pct(core)} (#232323 was 72 %)`);
  check('...and its shade by at most a quarter, and less than the core',
    shade > 0 && shade <= 0.25 && shade < core, `${TILE_JOINT_SHADE}: ${pct(shade)} (#383838 was 34 %)`);
  const texel = (2 * BB_HALF_X) / TILE_TEX_SIZE.tiles;
  check('the core is a canvas texel wide (thinner and the canvas paints a faint trace that beads)',
    TILE_JOINT_W >= texel - 0.002 && TILE_JOINT_SHADE_W > TILE_JOINT_W, `core ${TILE_JOINT_W} in, shade ${TILE_JOINT_SHADE_W} in, texel ${texel.toFixed(4)} in`);
  // what a mip conserves: the core over its width, the shade over the rest of its own
  const painted = TILE_JOINT_W * core + (TILE_JOINT_SHADE_W - TILE_JOINT_W) * shade;
  check('⚠️ the painted seam is 0.06-0.08 in of black per inch of joint: lighter than the old 0.094, and still a grid at range (0.044 lost it on Medium)',
    painted >= 0.06 && painted <= 0.08, `${painted.toFixed(4)} in`);

  // ── the Extreme floor's analytic seam: the REAL shader edit, run on a stub and evaluated ──
  const stub = {
    uniforms: {},
    vertexShader: '#include <begin_vertex>',
    fragmentShader: ['#include <map_fragment>', '#include <roughnessmap_fragment>', '#include <normal_fragment_maps>', '#include <aomap_fragment>'].join('\n'),
  } as unknown as THREE.WebGLProgramParametersWithUniforms;
  floorEdit(true)(stub);
  const glsl = stub.fragmentShader;
  // the seam's scalar terms, in the shader's own order, as GLSL -> JS (`float x =` -> `let x =`)
  const TERM = /^\s*(?:float (bbGap|bbLo|bbHi|bbLip|bbNear|bbS|bbOcc) = .*;|bb(?:Gap|Lip) \*= bbNear;)\s*$/;
  const lines = glsl.split('\n').filter((l) => TERM.test(l)).map((l) => l.trim().replace(/^float /, 'let '));
  const names = lines.map((l) => /^let (\w+)/.exec(l)?.[1]).filter(Boolean);
  check("the shader's seam terms are found: gap, edge, fade, light factor (else the checks below are vacuous)",
    ['bbGap', 'bbLo', 'bbHi', 'bbLip', 'bbNear', 'bbS', 'bbOcc'].every((n) => names.includes(n)) && lines.length === 9, names.join(' '));
  const seam = new Function(
    'bbSd',
    'bbH',
    'const { min, max, sqrt } = Math;\n' +
      'const clamp = (x, a, b) => min(max(x, a), b);\n' +
      'const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };\n' +
      `${lines.join('\n')}\nreturn { near: bbNear, occ: bbOcc };`,
  ) as (sd: number, h: number) => { near: number; occ: number };
  // how much a pixel loses, and that summed across the joint (both sides) for a pixel of half-footprint h
  const loss = (sd: number, h: number): number => 1 - seam(sd, h).occ;
  const across = (h: number): number => {
    let s = 0;
    for (let sd = 0.00025; sd < 0.3; sd += 0.0005) s += 2 * loss(sd, h) * 0.0005;
    return s;
  };
  // bbH = 0.5 * length(fwidth(floor xy)): 0.71 of a pixel with the screen's axes along the field's,
  // 1.0 on a diagonal. A pixel at N px/in is 1/N in.
  const ALIGNED = Math.SQRT1_2;
  const peak = loss(0, ALIGNED / 22);
  check('up close (~22 px/in, the driver-wall floor) the seam darkens the pixel on the joint by 10-25 %: crisp, not a black line',
    peak >= 0.1 && peak <= 0.25, `${pct(peak)} (was 42 %)`);
  const added = across(0.002);
  check("...and across the joint it adds at most a third of the painted seam's darkness",
    added <= painted / 3, `${added.toFixed(4)} vs ${painted.toFixed(4)} in (was 0.0255 on top of 0.094)`);
  let lightest = 0;
  let darkest = 1;
  for (let h = 0.001; h <= 0.3; h *= 1.25) {
    for (let sd = 0; sd <= 0.3; sd += 0.0025) {
      lightest = Math.max(lightest, seam(sd, h).occ);
      darkest = Math.min(darkest, seam(sd, h).occ);
    }
  }
  check('⚠️ nothing in the analytic seam brightens the floor: its light factor stays inside [0, 1] at every distance and footprint',
    lightest <= 1 && darkest >= 0, `factor ${darkest.toFixed(3)}…${lightest.toFixed(3)}`);
  check('...and no seam term turns the normal (a tilted edge lit the sunward rim brighter than the tile: a raised bead up close)',
    !/\bnormal\s*=/.test(glsl), 'a `normal =` in the floor edit');
  const four = ['directDiffuse', 'indirectDiffuse', 'directSpecular', 'indirectSpecular'];
  check('...and that one factor scales all four light terms, and nothing is added to them',
    four.every((t) => glsl.includes(`reflectedLight.${t} *= bbOcc;`)) && !/reflectedLight\.\w+\s*[+-]=/.test(glsl));
  check('it is whole at ~22 px/in on any screen orientation (≥ 0.97 on a diagonal, where the footprint is widest)',
    seam(0, ALIGNED / 22).near === 1 && seam(0, 1 / 22).near >= 0.97, `aligned ${seam(0, ALIGNED / 22).near.toFixed(3)}, diagonal ${seam(0, 1 / 22).near.toFixed(3)}`);
  const goneAt = 4.4;
  check(`...and gone by ${goneAt} px/in on any orientation (bbH reaches FAR at a pixel of 2.3 texels on a diagonal, 3.3 aligned), where the painted seam carries the joint alone`,
    seam(0, ALIGNED / goneAt).near === 0 && seam(0, 1 / goneAt).near === 0 && loss(0, ALIGNED / goneAt) === 0 && across(ALIGNED / goneAt) === 0,
    `bbH ${(ALIGNED / goneAt).toFixed(3)} in aligned, ${(1 / goneAt).toFixed(3)} on a diagonal`);
  let step = 0;
  let monotone = true;
  for (let h = 0.001; h < 0.3; h += 0.0005) {
    const a = seam(0, h).near;
    const b = seam(0, h + 0.0005).near;
    step = Math.max(step, Math.abs(b - a));
    if (b > a + 1e-12) monotone = false;
  }
  check('...and the fade has no step and never comes back (no pop as a robot drives away)', monotone && step <= 0.01, `largest step ${step.toFixed(4)}`);

  // ── THE FLATS REACH THE FILLETS. The shader stopped each flat 2E (0.0625 in) short of the fillet
  // at either end, so the gap and the edge broke for a pixel at every flat/fillet junction up
  // close. The polyline says where they meet: a flat runs from E before one flank's centre to E
  // past the next one's (the dovetail's overhang). ──
  const { e } = tileFlankGeometry();
  const { period: P, amplitude: A } = BB_TILE_TOOTH;
  const J = tileJunctions();
  const L = J[2] - J[1];
  const mid = L / 2;
  const pts = tileSeamPolyline(0, J[1], J[2], 'y').map(([x, y]) => [x - J[1], y] as const);
  const flats: [number, number][] = [];
  for (let i = 1; i < pts.length; i++) {
    const [s0, t0] = pts[i - 1];
    const [s1, t1] = pts[i];
    if (Math.abs(Math.abs(t0) - A) < 1e-9 && Math.abs(t1 - t0) < 1e-9 && s1 - s0 > 0.5) flats.push([s0, s1]);
  }
  // a flank centre sits at mid + n·P/2; a flat starts E before one and ends E past the next
  const onComb = (v: number): boolean => {
    const n = (v - mid) / (P / 2);
    return Math.abs(n - Math.round(n)) < 1e-6;
  };
  const interior = flats.filter(([s0, s1]) => s0 > A + 1e-6 && s1 < L - A - 1e-6 && Math.abs(s1 - (mid - A)) > 1e-6 && Math.abs(s0 - (mid + A)) > 1e-6);
  check("the polyline's flats run from E before a flank's centre to E past the next one's",
    interior.length >= 6 && interior.every(([s0, s1]) => onComb(s0 + e) && onComb(s1 - e)), `${interior.length} flats, E ${e.toFixed(5)}`);
  check("...and the shader's flats are laid out the same way (no break at a flat/fillet junction)",
    glsl.includes('float a = mid + k * hp - BB_E;') && glsl.includes('float b = mid + ( k + 1.0 ) * hp + BB_E;'));
}

/** the points a camera must see in a match, field inches: the field's corners on the mat and at
 *  its wall tops, both hive tops, the centre, and both alliance areas' centres */
const SIGHT_POINTS: readonly [number, number, number][] = (() => {
  const pts: [number, number, number][] = [];
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      pts.push([sx * BB_HALF_X, sy * BB_HALF_Y, 0], [sx * BB_HALF_X, sy * BB_HALF_Y, BB3_WALL_H]);
    }
    pts.push([sx * SIGHT_HIVE_X, 0, 66]);
    const a = ALLIANCE_AREA[sx < 0 ? 'red' : 'blue'];
    pts.push([(a.x0 + a.x1) / 2, (a.y0 + a.y1) / 2, 0]);
  }
  pts.push([0, 0, 0]);
  return pts;
})();

/**
 * EVERY EYE A PLAYER CAN TAKE IN A MATCH, through the REAL camera code (`createCameras`) with `room`
 * set as `renderScene` sets it: the fitted driver camera and the height-accurate one (48–84 in) on
 * five screen shapes (16:9, 21:9, 4:3, a portrait and a landscape phone), both alliances and both
 * roles; the chase camera behind a robot at nine points of the field facing eight ways; the orbit
 * at its default, then at seven elevations and twelve yaws, wheeled in and out to its limits; the
 * free cam at its default, then panned to the centre and the corners, at six yaws, its lowest,
 * middle and highest pitch, dollied in and out; the overhead; and the menu stage's eyes. `visit`
 * gets each camera as `update` returned it.
 */
function sweepMatchEyes(room: CameraRoom | null, visit: (label: string, cam: THREE.Camera) => void): void {
  const world = mkWorld('practice', 1);
  const robot = world.robots[0];
  const cams = createSweepCameras();
  cams.setRoom(room);
  cams.setFreeNav({ ...FREE_CAM_NAV_DEFAULT, smoothing: false });
  const frame = (o: Partial<SceneFrame> = {}): SceneFrame => ({ alpha: 0, viewAngle: viewAngleOf('red'), camera: 'orbit', width: 1600, height: 900, dpr: 1, ...o });
  const saved = { alliance: robot.alliance, pos: { ...robot.pos }, heading: robot.heading };
  for (const [w, h] of [[1600, 900], [2100, 900], [1024, 768], [390, 844], [844, 390]]) {
    for (const height of [null, 48, 70, 84]) {
      setDriverHeightIn(height);
      for (const al of ['red', 'blue'] as const) {
        robot.alliance = al;
        for (const cat of ['close', 'far'] as const) {
          visit(`driver ${w}×${h} ${height ?? 'fit'} ${al} ${cat}`, cams.update(frame({ camera: 'driver', viewAngle: viewAngleOf(al), width: w, height: h, localRobotId: robot.id, localStartCat: cat }), world, 'driver'));
        }
      }
    }
  }
  setDriverHeightIn(null);
  robot.alliance = 'red';
  for (const x of [-66, 0, 66]) {
    for (const y of [-66, 0, 66]) {
      for (let k = 0; k < 8; k++) {
        robot.pos = { x, y };
        robot.heading = (k / 8) * 2 * Math.PI;
        visit(`chase ${x},${y} ${k * 45}°`, cams.update(frame({ camera: 'chase', localRobotId: robot.id }), world, 'chase'));
      }
    }
  }
  visit('overhead', cams.update(frame({ camera: 'overhead' }), world, 'overhead'));
  visit('orbit default', cams.update(frame(), world, 'orbit'));
  for (let el = 0; el <= 6; el++) {
    cams.orbitDrag(0, -10_000);
    cams.orbitDrag(0, (el / 6) * 400);
    for (let k = 0; k < 12; k++) {
      cams.orbitDrag(-(2 * Math.PI) / 12 / 0.006, 0);
      for (const z of [-1e5, 1e5]) {
        for (let i = 0; i < 20; i++) cams.orbitZoom(z / 20);
        visit(`orbit el${el} yaw${k * 30} ${z < 0 ? 'in' : 'out'}`, cams.update(frame(), world, 'orbit'));
      }
    }
  }
  visit('free default', cams.update(frame({ camera: 'free' }), world, 'free'));
  for (const [tx, ty] of [[0, 0], [1, 1], [-1, 1], [-1, -1], [1, -1]]) {
    for (let k = 0; k < 6; k++) {
      for (const dp of [-10_000, 0, 10_000]) {
        for (const sign of [-1, 1]) {
          cams.freeReset(viewAngleOf('red'));
          cams.freePan(tx * 10_000, ty * 10_000);
          cams.freeOrbit((k / 6) * 2000, dp);
          for (let i = 0; i < 20; i++) cams.freeDolly(sign * 2000);
          visit(`free ${tx},${ty} ${k} ${dp} ${sign}`, cams.update(frame({ camera: 'free' }), world, 'free'));
        }
      }
    }
  }
  for (const [view, p] of Object.entries(MENU_POSES)) {
    visit(`menu ${view}`, cams.update(frame({ pose: { eye: p.eye, target: p.target, fovDeg: p.fovDeg } }), world, 'free'));
  }
  robot.alliance = saved.alliance;
  robot.pos = saved.pos;
  robot.heading = saved.heading;
}

/**
 * NOTHING A PROCEDURAL VENUE BUILDS STANDS BETWEEN AN IN-MATCH EYE AND THE PLAY (2026-11-01). Captured
 * offscreen: the orbit wheeled out at its default elevation (z 353) above the practice room's ceiling
 * (the Low/Medium default) looked at the field through the lighting grid, the arena's centre truss
 * beam covered it whole, a free cam pitched down in the workshop crossed it with two beams, a softbox
 * hid a quarter of it in the studios, the orbit low along y stood among the gym's crowd, and on a
 * diagonal it looked through a night floodlight mast. Fixed by `syncVenueRigLayer` (an eye above the
 * rig leaves it out), `venueCameraRoom` (the orbit and free eyes stop in front of the stands) and
 * `MAST_AT` (masts past every camera's reach). Every row's venue, High and Low, every in-match eye: each instance of every instanced part the camera draws is
 * tested against the sight lines to `SIGHT_POINTS`. The ground lies under the field and the shell
 * and the cyclorama are `BackSide` (seen from outside they vanish), so they are not tested.
 */
function venueSightChecks(check: Check): void {
  // the ground's `CanvasTexture` is the venue's one DOM call: the same one-method stub the venue
  // block above builds it behind
  const hadDoc = 'document' in globalThis;
  const stubCtx = new Proxy({}, { get: () => () => ({ addColorStop(): void {} }) });
  if (!hadDoc) (globalThis as { document?: unknown }).document = { createElement: () => ({ width: 0, height: 0, getContext: () => stubCtx, style: {} }) };
  try {
    venueSightChecksBuilt(check);
  } finally {
    if (!hadDoc) delete (globalThis as { document?: unknown }).document;
  }
}

function venueSightChecksBuilt(check: Check): void {
  const segHitsBox = (a: readonly number[], b: readonly number[], lo: THREE.Vector3, hi: THREE.Vector3): boolean => {
    let t0 = 0;
    let t1 = 1;
    for (let i = 0; i < 3; i++) {
      const d = b[i] - a[i];
      const l = lo.getComponent(i);
      const h = hi.getComponent(i);
      if (Math.abs(d) < 1e-9) {
        if (a[i] < l || a[i] > h) return false;
        continue;
      }
      let ta = (l - a[i]) / d;
      let tb = (h - a[i]) / d;
      if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta);
      t1 = Math.min(t1, tb);
      if (t0 > t1) return false;
    }
    return true;
  };
  /** every instance box of every instanced part, with the layer mask it is drawn on */
  const partsOf = (g: THREE.Group): { name: string; layers: THREE.Layers; boxes: [THREE.Vector3, THREE.Vector3][] }[] => {
    const out: { name: string; layers: THREE.Layers; boxes: [THREE.Vector3, THREE.Vector3][] }[] = [];
    const m4 = new THREE.Matrix4();
    const unit = new THREE.Box3(new THREE.Vector3(-0.5, -0.5, -0.5), new THREE.Vector3(0.5, 0.5, 0.5));
    g.traverse((o) => {
      const im = o as THREE.InstancedMesh;
      if (!im.isInstancedMesh) return;
      const boxes: [THREE.Vector3, THREE.Vector3][] = [];
      for (let i = 0; i < im.count; i++) {
        im.getMatrixAt(i, m4);
        const b = unit.clone().applyMatrix4(m4).applyMatrix4(im.matrixWorld);
        boxes.push([b.min, b.max]);
      }
      out.push({ name: im.name, layers: im.layers, boxes });
    });
    return out;
  };
  const sweep = (fixed: boolean, envs: readonly EnvironmentDef[], details: readonly ('high' | 'low')[]): { hits: number; eyes: number; worst: Map<string, string> } => {
    let hits = 0;
    let eyes = 0;
    const worst = new Map<string, string>();
    for (const e of envs) {
      for (const detail of details) {
        const g = buildBiobuzzVenue(e.venue, detail);
        g.updateMatrixWorld(true);
        const parts = partsOf(g);
        sweepMatchEyes(fixed ? venueCameraRoom(e.venue, detail) : null, (label, cam) => {
          eyes++;
          // what the scene does for the camera it draws: the rig layer for this eye
          applyVenueLayers([cam]);
          if (fixed) syncVenueRigLayer(cam, g);
          if ((cam as THREE.OrthographicCamera).isOrthographicCamera) cam.layers.disable(VENUE_OVERHEAD_LAYER);
          const eye = cam.position.toArray();
          for (const part of parts) {
            if (!cam.layers.test(part.layers)) continue;
            for (const [lo, hi] of part.boxes) {
              const from = (cam as THREE.OrthographicCamera).isOrthographicCamera ? null : eye;
              if (SIGHT_POINTS.some((p) => segHitsBox(from ?? [p[0], p[1], 800], p, lo, hi))) {
                hits++;
                const key = `${e.id}/${detail} ${part.name.replace('bb-venue:', '')}`;
                if (!worst.has(key)) worst.set(key, label);
                break;
              }
            }
          }
        });
        g.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) {
            m.geometry.dispose();
            const mats = Array.isArray(m.material) ? m.material : [m.material];
            for (const mt of mats) mt.dispose();
          }
        });
      }
    }
    return { hits, eyes, worst };
  };
  const after = sweep(true, BB_ENVIRONMENTS, ['high', 'low']);
  check(
    'venue sight: no part of any procedural venue (High or Low) stands between any in-match eye and the field, its hives or the alliance areas',
    after.hits === 0 && after.eyes > 5000,
    `${after.hits} over ${after.eyes} eyes; ${[...after.worst].slice(0, 6).map(([k, v]) => `${k} from ${v}`).join('; ')}`,
  );
  // the control: without the rig rule and the stands hold, the same sweep finds the blockers
  const before = sweep(false, (['room', 'cyc-light', 'gym'] as const).map((id) => environmentDef(id)), ['high']);
  const found = [...before.worst.keys()].join(', ');
  check(
    'venue sight: ...and without the rig rule and the stands hold the same sweep finds the lighting grid, the softboxes and the crowd',
    before.hits > 0 && /room\/high (truss|fittings)/.test(found) && /cyc-light\/high softbox/.test(found) && /gym\/high (crowd|stands)/.test(found),
    `${before.hits}: ${found}`,
  );

  // the rig: its lowest point recorded on every venue that hangs one, and the rule's threshold
  {
    const rigged = BB_ENVIRONMENTS.filter((e) => e.venue.kind !== 'outdoor' && e.venue.lampPower > 0);
    check(
      'venue sight: every lit enclosed venue records the bottom of what it hangs over the field, and no outdoor one does',
      rigged.every((e) => typeof buildBiobuzzVenue(e.venue, 'high').userData.rigBottomZ === 'number' && typeof buildBiobuzzVenue(e.venue, 'low').userData.rigBottomZ === 'number') &&
        BB_ENVIRONMENTS.filter((e) => e.venue.kind === 'outdoor').every((e) => buildBiobuzzVenue(e.venue, 'high').userData.rigBottomZ === undefined),
      rigged.map((e) => `${e.id} ${(buildBiobuzzVenue(e.venue, 'high').userData.rigBottomZ as number).toFixed(1)}`).join(', '),
    );
    const g = buildBiobuzzVenue(environmentDef('room').venue, 'high');
    const z = g.userData.rigBottomZ as number;
    const cam = new THREE.PerspectiveCamera();
    applyVenueLayers([cam]);
    cam.position.set(0, -200, z - RIG_CLEAR_IN - 1);
    syncVenueRigLayer(cam, g);
    const under = cam.layers.isEnabled(VENUE_OVERHEAD_LAYER);
    cam.position.z = z - RIG_CLEAR_IN + 1;
    syncVenueRigLayer(cam, g);
    const over = cam.layers.isEnabled(VENUE_OVERHEAD_LAYER);
    cam.position.z = 40;
    syncVenueRigLayer(cam, g);
    const back = cam.layers.isEnabled(VENUE_OVERHEAD_LAYER);
    const ortho = new THREE.OrthographicCamera();
    ortho.position.set(0, 0, 800);
    syncVenueRigLayer(ortho, g);
    check(
      'venue sight: an eye under the rig draws it, one above it does not, and coming back down draws it again; a top-down camera is left alone',
      under && !over && back && !ortho.layers.isEnabled(VENUE_OVERHEAD_LAYER),
    );
    // a venue that built no rig says nothing about the layer: never touched
    const bare = new THREE.Group();
    const pc = new THREE.PerspectiveCamera();
    applyVenueLayers([pc]);
    pc.position.set(0, 0, 900);
    syncVenueRigLayer(pc, bare);
    check('venue sight: a venue with no rig never has the layer taken off a camera', pc.layers.isEnabled(VENUE_OVERHEAD_LAYER));
  }

  // the stands hold: only where stands are built, in front of the front riser, and the default
  // framing untouched
  {
    const gym = environmentDef('gym').venue;
    const room = venueCameraRoom(gym, 'high');
    const g = buildBiobuzzVenue(gym, 'high');
    g.updateMatrixWorld(true);
    // the front riser's face: the nearest of the +y bank's boxes
    const front = Math.min(...partsOf(g).filter((p) => p.name === 'bb-venue:stands').flatMap((p) => p.boxes.filter(([lo]) => lo.y > 0).map(([lo]) => lo.y)));
    check(
      'venue sight: the gym holds the orbit and free eyes STANDS_MARGIN_IN in front of its front riser, on y only',
      !!room && Math.abs(room.max[1] - (front - STANDS_MARGIN_IN)) < 1e-9 && room.min[1] === -room.max[1] && room.max[0] === Infinity && room.min[0] === -Infinity && room.max[2] === Infinity,
      `${JSON.stringify(room)} vs front ${front}`,
    );
    check(
      'venue sight: no hold where no stands are built (the Low detail, a hall without seating, outdoors)',
      venueCameraRoom(gym, 'low') === null && venueCameraRoom(environmentDef('room').venue, 'high') === null && venueCameraRoom(environmentDef('night').venue, 'high') === null,
    );
    let same = true;
    for (const id of ['gym', 'arena'] as const) {
      const eyes: THREE.Vector3[] = [];
      for (const r of [null, venueCameraRoom(environmentDef(id).venue, 'high')]) {
        sweepMatchEyes(r, (label, cam) => {
          if (label === 'orbit default' || label === 'free default') eyes.push(cam.position.clone());
        });
      }
      // the orbit turns slowly on its own (`ORBIT_AUTO_RATE`) between two sweeps' updates
      if (!(eyes.length === 4 && eyes[0].distanceTo(eyes[2]) < 0.5 && eyes[1].distanceTo(eyes[3]) < 1e-9)) same = false;
    }
    check('venue sight: the hold leaves the default orbit and free framings where they were', same);
  }

  // the masts: every part of every mast past the orbit's reach, so no sight line from inside it can
  // cross one
  {
    const g = buildBiobuzzVenue(environmentDef('night').venue, 'high');
    g.updateMatrixWorld(true);
    let nearest = Infinity;
    for (const part of partsOf(g).filter((p) => p.name.startsWith('bb-venue:mast'))) {
      for (const [lo, hi] of part.boxes) {
        // the box's nearest point to the vertical axis through the field's centre
        const x = Math.max(lo.x, Math.min(0, hi.x));
        const y = Math.max(lo.y, Math.min(0, hi.y));
        nearest = Math.min(nearest, Math.hypot(x, y));
      }
    }
    check('venue sight: every part of the night masts stands past the orbit camera’s 620-in reach', nearest > CAM_ORBIT_RADIUS_MAX && MAST_AT > 0, nearest.toFixed(1));
  }

  // the wiring
  const sc = readFileSync(join(SCENE_DIR, 'renderScene.ts'), 'utf8');
  check(
    'venue sight: renderScene applies the rig rule to the camera it is about to draw, every frame',
    /const camera = this\.cameras\.update\(frame, world, this\.lastCamera\);\s*\n(\s*\/\/[^\n]*\n)*\s*syncVenueRigLayer\(camera, this\.venue\);/.test(sc),
  );
}

/**
 * THE PHOTOGRAPHED VENUES ARE RETIRED (2026-11-04). Owner, five rounds in: the 3D scenes were
 * "EXTREMELY warped". A photograph projected onto geometry is right only from its own lens, and no
 * camera here stands there. Pinned: no row, file, module or fetch of one is left; a stored pick of
 * one reads as the painted room it named as its stand-in, on every tier, without relabelling a
 * preset; and every credited environment is still on the Contributors page.
 */
function retiredVenueChecks(check: Check): void {
  const retired = Object.keys(RETIRED_ENVIRONMENTS);
  check('retired venues: the five photographed ids are retired', retired.sort().join(',') === 'court,events-hall,hangar,quad,school-hall', retired.join(','));
  check(
    'retired venues: none is still a row or an allowed id',
    retired.every((id) => !BB_ENVIRONMENT_IDS.includes(id as EnvironmentId) && !(ENVIRONMENT_IDS as readonly string[]).includes(id)),
  );
  check(
    'retired venues: each retires to a PAINTED row that is offered everywhere',
    Object.values(RETIRED_ENVIRONMENTS).every((id) => !!environmentDef(id).look && !environmentDef(id).hdri && environmentDef(id).id === id),
    JSON.stringify(RETIRED_ENVIRONMENTS),
  );
  check('retired venues: no row carries a `photo` block', BB_ENVIRONMENTS.every((e) => !('photo' in e)));
  const shipped = readdirSync(join(root, 'public', 'venues'));
  const pictures = shipped.filter((f) => /\.(webp|jpe?g|png|hdr|exr|avif|ktx2)$/i.test(f));
  check('retired venues: no picture is left in public/venues (nothing to project)', pictures.length === 0, pictures.join(', '));
  check('retired venues: the projection renderer and its pipeline are gone', !existsSync(join(SCENE_DIR, 'renderPhotoVenue.ts')) && !existsSync(join(root, 'scripts', 'venues')));
  const importers = walkTs(join(root, 'src')).filter((f) => /renderPhotoVenue|photoEnvironments/.test(readFileSync(f, 'utf8')));
  check('retired venues: nothing under src/ names the projection path', importers.length === 0, importers.map((f) => relative(root, f)).join(', '));
  for (const t of GFX_TIERS) {
    for (const [from, to] of Object.entries(RETIRED_ENVIRONMENTS)) {
      const picked = coerceGraphicsState({ preset: 'custom', tier: t, settings: { ...GFX_PRESETS[t], environment: from }, rev: GFX_STATE_REV });
      if (picked.settings.environment !== to) check(`retired venues: a stored ${from} on ${t} reads as ${to}`, false, picked.settings.environment);
    }
  }
  check('retired venues: a stored pick of any of them reads as its stand-in, on every tier', true);
  for (const t of ['high', 'ultra', 'extreme'] as const) {
    const named = coerceGraphicsState({ preset: t, tier: t, settings: { ...GFX_PRESETS[t], environment: 'events-hall' }, rev: GFX_STATE_REV });
    check(`retired venues: a stored '${t}' on the events hall (its old column) still reads as '${t}'`, named.preset === t && named.settings.environment === GFX_PRESETS[t].environment, `${named.preset} / ${named.settings.environment}`);
  }
  const custom = coerceGraphicsState({ preset: 'custom', tier: 'high', settings: { ...GFX_PRESETS.high, environment: 'hangar', shadows: 'off' } });
  check('retired venues: a Custom keeps its other rows', custom.preset === 'custom' && custom.settings.shadows === 'off' && custom.settings.environment === 'workshop', JSON.stringify(custom.settings));
  check(
    'retired venues: every credited environment is on the Contributors page',
    creditedEnvironments().every((e) => THIRD_PARTY.some((a) => a.name === (environmentCredit(e)!.title ?? e.name))),
  );
  check(
    'moved defaults: every moved row names a value no tier it covers still defaults to',
    GFX_MOVED_DEFAULTS.every((m) => m.tiers.every((t) => GFX_PRESETS[t][m.key] !== m.from)),
  );
  const settingsSrc = readFileSync(join(SCENE_DIR, '..', 'graphics', 'settings.ts'), 'utf8');
  check(
    'moved defaults: every write stamps the revision, so a migration runs once',
    /localStorage\.setItem\(GRAPHICS_KEY, JSON\.stringify\(\{ \.\.\.next, rev: GFX_STATE_REV \}\)\)/.test(settingsSrc),
  );
}

/** a box as triangles (12), field inches */
function boxTris(lo: readonly number[], hi: readonly number[]): number[] {
  const c = (i: number): number[] => [i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]];
  const quads = [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]];
  const out: number[] = [];
  for (const [a, b, d, e] of quads) out.push(...c(a), ...c(b), ...c(d), ...c(a), ...c(d), ...c(e));
  return out;
}

/** a modeled venue's triangles in the file's own placement (the `venue` node's transform applied),
 *  parsed through three's GLTFLoader with meshopt, its KTX2 textures stood in for (geometry only) */
async function parseModelTris(file: string): Promise<VenueTris | null> {
  try {
    const buf = readFileSync(join(root, 'public', file));
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    // the textures are not what this lane reads: any KTX2 image becomes an empty texture
    loader.setKTX2Loader({ load: (_u: string, onLoad: (t: THREE.Texture) => void) => onLoad(new THREE.Texture()), detectSupport() {} } as never);
    // a texture EMBEDDED in a GLB reaches the KTX2 loader as a blob URL, made with `self.URL`; Node has
    // `URL.createObjectURL` but no `self`, so it is lent for the parse
    const hadSelf = 'self' in globalThis;
    if (!hadSelf) (globalThis as { self?: unknown }).self = globalThis;
    const scene = await new Promise<THREE.Group | null>((res) => loader.parse(ab, '', (g) => res(g.scene), () => res(null))).finally(() => {
      if (!hadSelf) delete (globalThis as { self?: unknown }).self;
    });
    if (!scene) return null;
    scene.updateMatrixWorld(true);
    const pos: number[] = [];
    const v = new THREE.Vector3();
    const each = new THREE.Matrix4();
    const one = new THREE.Matrix4();
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const g = m.geometry as THREE.BufferGeometry;
      const p = g.getAttribute('position');
      const idx = g.getIndex();
      const n = idx ? idx.count : p.count;
      // ⚠️ AN INSTANCED MESH (EXT_mesh_gpu_instancing: the build makes every part placed twice or more
      // one) draws its geometry once per instance matrix; reading it once at the node would test one
      // column, one truss section, one neighbouring field, and miss the rest
      const inst = m as unknown as THREE.InstancedMesh;
      const count = inst.isInstancedMesh ? inst.count : 1;
      for (let k = 0; k < count; k++) {
        if (inst.isInstancedMesh) {
          inst.getMatrixAt(k, one);
          each.multiplyMatrices(m.matrixWorld, one);
        } else each.copy(m.matrixWorld);
        for (let i = 0; i < n; i++) {
          v.fromBufferAttribute(p, idx ? idx.getX(i) : i).applyMatrix4(each);
          pos.push(v.x, v.y, v.z);
        }
      }
    });
    return { positions: pos, indices: null };
  } catch {
    return null;
  }
}

/**
 * EVERY MODELED VENUE KEEPS THE PLAY IN SIGHT (2026-11-04, `graphics/venueRoom.ts`). The rule is the
 * clear box: no triangle above the floor inside the row's `cameraRoom`, and every in-match eye inside
 * it (the orbit and free eyes are held there; the driver, chase and menu eyes must already be). Run
 * here on a placeholder room the build's own placeholder mirrors, so the rule is proven to fail
 * where it should, and on every shipped row's real file.
 */
function modelRoomVerdict(tris: VenueTris, room: VenueBox): { inside: number; eyesOut: string[]; eyes: number } {
  const inside = trisInBox(tris, obstacleTris(tris, -0.75), room).length;
  const eyesOut: string[] = [];
  let eyes = 0;
  sweepMatchEyes(room, (label, cam) => {
    eyes++;
    // a top-down (orthographic) eye stands above every roof: what holds for it is that its near
    // plane cuts at the room's ceiling, so the roof is not drawn
    if ((cam as THREE.OrthographicCamera).isOrthographicCamera) {
      const o = cam as THREE.OrthographicCamera;
      if (o.position.z - o.near > room.max[2] + 0.5 && eyesOut.length < 6) eyesOut.push(`${label} cuts at ${(o.position.z - o.near).toFixed(0)}`);
      return;
    }
    if (!inVenueBox(cam.position.toArray(), { min: [room.min[0] - 0.5, room.min[1] - 0.5, room.min[2] - 0.5], max: [room.max[0] + 0.5, room.max[1] + 0.5, room.max[2] + 0.5] })) {
      if (eyesOut.length < 6) eyesOut.push(`${label} ${cam.position.toArray().map((x) => x.toFixed(0)).join(',')}`);
    }
  });
  return { inside, eyesOut, eyes };
}

/** a generated model's scene, for the checks that need materials and instances, not only triangles */
async function parseModelScene(file: string): Promise<THREE.Group | null> {
  try {
    const buf = readFileSync(join(root, 'public', file));
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    loader.setKTX2Loader({ load: (_u: string, onLoad: (t: THREE.Texture) => void) => onLoad(new THREE.Texture()), detectSupport() {} } as never);
    const hadSelf = 'self' in globalThis;
    if (!hadSelf) (globalThis as { self?: unknown }).self = globalThis;
    const scene = await new Promise<THREE.Group | null>((res) => loader.parse(ab, '', (g) => res(g.scene), () => res(null))).finally(() => {
      if (!hadSelf) delete (globalThis as { self?: unknown }).self;
    });
    scene?.updateMatrixWorld(true);
    return scene;
  } catch {
    return null;
  }
}

/**
 * ⚠️ THE NEIGHBOURS' HIVES MUST STAND, AND BE SEEN TO (owner, 2026-11-04: "the fields nearby still
 * have hives floating"). Walks the file per neighbouring field: the hive frame's lowest point on the
 * field's mat (its stage deck, z 0), the trays inside the frame's reach along the pivot axis (their
 * exact pose and place are `hiveRestFaults`'s), a carpet deck under the field
 * at the venue floor's height and the hall's concrete a riser below, and the frame's black anodised
 * metal drawn with enough DIFFUSE colour to read without the sim's own room reflections (a 70 % metal
 * at 0.03 reflects a dark painted dome and vanishes against the black stage: what floated the trays).
 * Returns a line per fault.
 */
function hiveSupportFaults(scene: THREE.Group, fields: readonly { x: number; y: number; label: string }[]): string[] {
  const out: string[] = [];
  const boxes: { mat: string; box: THREE.Box3 }[] = [];
  const tris: { mat: string; a: THREE.Vector3; b: THREE.Vector3; c: THREE.Vector3 }[] = [];
  const mats = new Map<string, THREE.MeshStandardMaterial>();
  const one = new THREE.Matrix4();
  const w = new THREE.Matrix4();
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mat = m.material as THREE.MeshStandardMaterial;
    mats.set(mat.name, mat);
    const g = m.geometry as THREE.BufferGeometry;
    g.computeBoundingBox();
    const inst = m as unknown as THREE.InstancedMesh;
    const n = inst.isInstancedMesh ? inst.count : 1;
    for (let k = 0; k < n; k++) {
      if (inst.isInstancedMesh) {
        inst.getMatrixAt(k, one);
        w.multiplyMatrices(m.matrixWorld, one);
      } else w.copy(m.matrixWorld);
      if (mat.name.startsWith('field:')) boxes.push({ mat: mat.name, box: g.boundingBox!.clone().applyMatrix4(w) });
    }
    if (mat.name === 'carpet' || mat.name === 'concrete') {
      const p = g.getAttribute('position');
      const idx = g.getIndex();
      const cnt = idx ? idx.count : p.count;
      const at = (i: number) => new THREE.Vector3().fromBufferAttribute(p, idx ? idx.getX(i) : i).applyMatrix4(m.matrixWorld);
      for (let i = 0; i < cnt; i += 3) tris.push({ mat: mat.name, a: at(i), b: at(i + 1), c: at(i + 2) });
    }
  });
  const under = (mat: string, x: number, y: number): number | null => {
    for (const t of tris) {
      if (t.mat !== mat) continue;
      const d = (t.b.y - t.c.y) * (t.a.x - t.c.x) + (t.c.x - t.b.x) * (t.a.y - t.c.y);
      if (Math.abs(d) < 1e-9) continue;
      const l1 = ((t.b.y - t.c.y) * (x - t.c.x) + (t.c.x - t.b.x) * (y - t.c.y)) / d;
      const l2 = ((t.c.y - t.a.y) * (x - t.c.x) + (t.a.x - t.c.x) * (y - t.c.y)) / d;
      if (l1 >= -1e-6 && l2 >= -1e-6 && 1 - l1 - l2 >= -1e-6) return l1 * t.a.z + l2 * t.b.z + (1 - l1 - l2) * t.c.z;
    }
    return null;
  };
  for (const f of fields) {
    const near = (b: THREE.Box3) => Math.hypot((b.min.x + b.max.x) / 2 - f.x, (b.min.y + b.max.y) / 2 - f.y) < 30;
    const frame = new THREE.Box3();
    const trays = new THREE.Box3();
    for (const b of boxes) {
      if (!near(b.box)) continue;
      if (/^field:(metal|plastic#4d4d4d)/.test(b.mat) && b.box.max.z > 20) frame.union(b.box);
      if (/^field:plastic#(ff0000|0000ff)$/.test(b.mat) && b.box.min.z > 30) trays.union(b.box);
    }
    if (frame.isEmpty() || trays.isEmpty()) {
      out.push(`${f.label}: no hive frame or trays found`);
      continue;
    }
    if (Math.abs(frame.min.z) > 1.5) out.push(`${f.label}: the frame's foot is at z ${frame.min.z.toFixed(2)}, not on the mat`);
    // across the pivot axis only: a tray at a stop swings past the frame's own y and z reach (by 3.9 and
    // 6.1 in, as ours does), so WHERE it hangs is `hiveRestFaults`'s exact check, not a box's
    if (trays.min.z < frame.min.z || trays.min.x < frame.min.x - 3 || trays.max.x > frame.max.x + 3) {
      const r = (b: THREE.Box3) => `[${b.min.toArray().map((x) => x.toFixed(1))}]..[${b.max.toArray().map((x) => x.toFixed(1))}]`;
      out.push(`${f.label}: the trays ${r(trays)} reach outside their frame ${r(frame)}`);
    }
    const deck = under('carpet', f.x, f.y);
    if (deck === null || Math.abs(deck + 0.75) > 0.3) out.push(`${f.label}: no stage deck under it at the venue floor (${deck})`);
  }
  const floor = under('concrete', fields[0].x + 0, fields[0].y - 400);
  if (floor === null || Math.abs(floor + 0.75 + 24) > 0.3) out.push(`the hall floor is not a riser below the decks (${floor})`);
  const metal = mats.get('field:metal#303030');
  if (!metal || (1 - metal.metalness) * metal.color.r < 0.05) out.push(`the frame's dark metal reads only by reflection (metalness ${metal?.metalness}, colour ${metal?.color.r.toFixed(3)})`);
  return out;
}

/**
 * ⚠️ A HIVE IS BISTABLE (owner, 2026-11-04: "One side HAS to be up instead of being balanced").
 * `field.glb` stores each tray LEVEL and our renderer turns it to a stop; a copy that skips the turn
 * shows every neighbour's trays level, which is what 9208ca75 shipped. Per neighbouring field, each
 * tray (its red or blue plastic, wherever it is drawn) must be turned about a HORIZONTAL axis by
 * ±`BB_HIVE_TILT_DEG`, within 0.5°; must stand where our renderer draws it at that stop (the shipped
 * `field.glb` tray, turned about `fieldColliders3d`'s pivot and placed on that field, every box face
 * within 0.3 in); and the braces and rocker that ride it (`hive_<a>/tray-ride`) must be turned by
 * the same angle, or they hang beside a tipped tray. Across the hall both stops must appear.
 */
function hiveRestFaults(scene: THREE.Group, fields: readonly { x: number; y: number; rot: number; label: string }[]): { faults: string[]; tilts: number[] } {
  const faults: string[] = [];
  for (const side of ['red', 'blue'] as const) if (!LEVEL_TRAY_CENTRE[side]) faults.push(`field.glb: no ${side} tray plastic to place the neighbours' against`);
  // where the centre of the level tray's box goes when our renderer turns it about its pivot and the
  // field is set down at (x, y) facing `rot`. The instance's own box is the same box (the copy is the
  // same points, its node frame only scaled and moved), so its turned centre must land here.
  const expected = (side: 'red' | 'blue', tilt: number, f: { x: number; y: number; rot: number }): THREE.Vector3 => {
    const pv = fieldColliders3d().trays[side].pivot;
    const p = LEVEL_TRAY_CENTRE[side]!;
    const c = Math.cos(tilt);
    const s = Math.sin(tilt);
    const y = pv[1] + c * (p.y - pv[1]) - s * (p.z - pv[2]);
    const z = pv[2] + s * (p.y - pv[1]) + c * (p.z - pv[2]);
    return new THREE.Vector3(f.x + Math.cos(f.rot) * p.x - Math.sin(f.rot) * y, f.y + Math.sin(f.rot) * p.x + Math.cos(f.rot) * y, z);
  };
  const found: { kind: 'tray' | 'ride'; side: 'red' | 'blue'; at: THREE.Vector3; tilt: number; axisZ: number }[] = [];
  const one = new THREE.Matrix4();
  const w = new THREE.Matrix4();
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mat = (m.material as THREE.Material).name;
    const tray = /^field:plastic#(ff0000|0000ff)$/.exec(mat);
    const ride = /hive_(red|blue).*tray-?ride/.exec(m.name);
    if (!tray && !ride) return;
    const side = tray ? (tray[1] === 'ff0000' ? 'red' : 'blue') : (ride![1] as 'red' | 'blue');
    const g = m.geometry as THREE.BufferGeometry;
    g.computeBoundingBox();
    const inst = m as unknown as THREE.InstancedMesh;
    const n = inst.isInstancedMesh ? inst.count : 1;
    for (let k = 0; k < n; k++) {
      if (inst.isInstancedMesh) {
        inst.getMatrixAt(k, one);
        w.multiplyMatrices(m.matrixWorld, one);
      } else w.copy(m.matrixWorld);
      // the tray is stored level with its pivot axis along local x: after the turn, local y climbs by
      // sin(tilt) and local x stays flat
      const y = new THREE.Vector3(0, 1, 0).transformDirection(w);
      const x = new THREE.Vector3(1, 0, 0).transformDirection(w);
      const at = g.boundingBox!.clone().applyMatrix4(w).getCenter(new THREE.Vector3());
      found.push({ kind: tray ? 'tray' : 'ride', side, at, tilt: (Math.asin(Math.max(-1, Math.min(1, y.z))) * 180) / Math.PI, axisZ: x.z });
    }
  });
  const tilts: number[] = [];
  for (const f of fields) {
    for (const side of ['red', 'blue'] as const) {
      const near = found.filter((p) => p.side === side && Math.hypot(p.at.x - f.x, p.at.y - f.y) < 40);
      const trays = near.filter((p) => p.kind === 'tray');
      const rides = near.filter((p) => p.kind === 'ride');
      if (trays.length !== 1) {
        faults.push(`${f.label} ${side}: ${trays.length} trays found`);
        continue;
      }
      const t = trays[0];
      tilts.push(t.tilt);
      if (Math.abs(Math.abs(t.tilt) - NEIGHBOUR_STOP_DEG) > 0.5) faults.push(`${f.label} ${side}: tray at ${t.tilt.toFixed(2)}°, not at a ±${NEIGHBOUR_STOP_DEG}° stop`);
      if (Math.abs(t.axisZ) > 0.005) faults.push(`${f.label} ${side}: the tray's pivot axis is not level (${t.axisZ.toFixed(3)})`);
      if (LEVEL_TRAY_CENTRE[side]) {
        const off = expected(side, (Math.sign(t.tilt) * NEIGHBOUR_STOP_DEG * Math.PI) / 180, f).distanceTo(t.at);
        if (off > 0.3) faults.push(`${f.label} ${side}: the tray stands ${off.toFixed(2)} in from where our field draws it at that stop`);
      }
      // one draw per material of the riding parts; every one turned as the tray is
      if (rides.length === 0) faults.push(`${f.label} ${side}: no riding braces or rocker found`);
      for (const r of rides) if (Math.abs(r.tilt - t.tilt) > 0.1) faults.push(`${f.label} ${side}: braces at ${r.tilt.toFixed(2)}°, the tray at ${t.tilt.toFixed(2)}°`);
    }
  }
  if (tilts.length && !(tilts.some((x) => x > 0) && tilts.some((x) => x < 0))) faults.push(`every neighbour's trays tip the same way (${tilts[0].toFixed(1)}°): no mix`);
  return { faults, tilts };
}

/** each tray's own plastic in a FRESH parse of the shipped field file (other checks pose the shared
 *  one), level, in the field frame: the centre of its box */
const LEVEL_TRAY_CENTRE: Record<'red' | 'blue', THREE.Vector3 | null> = await (async () => {
  const out: Record<'red' | 'blue', THREE.Vector3 | null> = { red: null, blue: null };
  const scene = await parseShippedGlb('field.glb');
  scene?.updateMatrixWorld(true);
  for (const side of ['red', 'blue'] as const) {
    const box = new THREE.Box3();
    scene?.traverse((o) => {
      if (o.userData.name !== `hive_${side}/tray`) return;
      o.traverse((c) => {
        const m = c as THREE.Mesh;
        if (m.isMesh && (m.material as THREE.Material).name === (side === 'red' ? 'plastic#ff0000' : 'plastic#0000ff')) {
          const p = m.geometry.getAttribute('position');
          for (let i = 0; i < p.count; i++) box.expandByPoint(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld));
        }
      });
    });
    out[side] = box.isEmpty() ? null : box.getCenter(new THREE.Vector3());
  }
  return out;
})();

const MODEL_SCENES: Map<string, THREE.Group | null> = new Map(
  await Promise.all(BB_ENVIRONMENTS.filter((e) => e.model && isGeneratedModel(e.model)).map(async (e) => [e.id, await parseModelScene(e.model!.file)] as const)),
);

const MODEL_FILES: Map<string, VenueTris | null> = new Map(
  await Promise.all(BB_ENVIRONMENTS.filter((e) => e.model).map(async (e) => [e.id, await parseModelTris(e.model!.file)] as const)),
);

function modelVenueChecks(check: Check): void {
  // ---- the clear box, on a placeholder hall: 1900 × 1100 in, a 390-in roof, a stand along −y, a
  //      pillar at (550, 300) and a floor that is not an obstacle
  const hall: number[] = [
    ...boxTris([-950, -550, -4.7], [950, 550, -0.75]),
    ...boxTris([-950, -560, -0.75], [950, -550, 400]),
    ...boxTris([-950, 550, -0.75], [950, 560, 400]),
    ...boxTris([-960, -550, -0.75], [-950, 550, 400]),
    ...boxTris([950, -550, -0.75], [960, 550, 400]),
    ...boxTris([-950, -550, 390], [950, 550, 394]),
    ...boxTris([-394, -551, -0.75], [394, -394, 78]),
    ...boxTris([538, 288, -0.75], [562, 312, 393]),
  ];
  const soup: VenueTris = { positions: hall, indices: null };
  const obstacles = obstacleTris(soup, -0.75);
  // the floor slab (12 triangles) and the bottom face of every standing box (6 boxes × 2) lie on it
  check('venue model: the floor is not an obstacle, everything standing is', obstacles.length === hall.length / 9 - 24, `${obstacles.length} of ${hall.length / 9}`);
  const seed: VenueBox = { min: [-130, -130, -0.75], max: [130, 130, 110] };
  const limit: VenueBox = { min: [-900, -900, -0.75], max: [900, 900, 900] };
  const clear = growClearBox(soup, obstacles, seed, limit);
  check(
    'venue model: the clear box stops at the stand (−y), the pillar (+y), the roof, and the limit along x',
    Math.abs(clear.min[1] + 394) < 1.01 && Math.abs(clear.max[1] - 288) < 1.01 && Math.abs(clear.max[2] - 390) < 1.01 && clear.min[0] === -900 && clear.max[0] === 900,
    JSON.stringify(clear),
  );
  check('venue model: ...and nothing standing touches it', trisInBox(soup, obstacles, clear).length === 0);
  let threw = false;
  try {
    growClearBox(soup, obstacles, { min: [500, 250, 0], max: [600, 350, 100] }, limit);
  } catch {
    threw = true;
  }
  check('venue model: a seed that is not clear (the pillar in the field) is refused, not grown around', threw);
  check(
    'venue model: the triangle-box test sees a sliver that crosses a box with every corner outside it',
    triTouchesBox(-100, 0, 50, 100, 0, 50, 0, 0, 500, { min: [-10, -10, 40], max: [10, 10, 60] }) &&
      !triTouchesBox(-100, 50, 50, 100, 50, 50, 0, 50, 500, { min: [-10, -10, 40], max: [10, 10, 60] }),
  );
  const room = insetCameraRoom(clear, 24);
  const good = modelRoomVerdict(soup, room);
  check('venue model: in the placeholder hall no triangle stands inside the camera room', good.inside === 0, String(good.inside));
  check('venue model: ...and every in-match eye (driver, chase, orbit, free, menu) stands inside it', good.eyes > 400 && good.eyesOut.length === 0, `${good.eyes} eyes; out: ${good.eyesOut.join(' | ')}`);
  const tight = modelRoomVerdict(soup, { min: [-200, -200, -0.75], max: [200, 200, 150] });
  check('venue model: ...while a room too small for the driver and chase eyes is caught', tight.eyesOut.length > 0, tight.eyesOut.join(' | '));
  const blocked = modelRoomVerdict({ positions: [...hall, ...boxTris([150, -10, -0.75], [170, 10, 300])], indices: null }, room);
  check('venue model: ...and a pillar standing inside the camera room is caught', blocked.inside > 0, String(blocked.inside));

  // ---- the tiers: from High up, with the high mesh detail
  check(
    'venue model: drawn on High, Ultra and Extreme only, and only with the high mesh detail',
    !bbModelDetail({ meshDetail: 'high' }, 'low') && !bbModelDetail({ meshDetail: 'high' }, 'medium') &&
      bbModelDetail({ meshDetail: 'high' }, 'high') && bbModelDetail({ meshDetail: 'high' }, 'extreme') && !bbModelDetail({ meshDetail: 'low' }, 'ultra'),
  );

  // ---- a venue whose textures did not load is a failed venue (GLTFLoader swallows a failed texture and resolves)
  {
    const t = new THREE.Texture();
    check('venue model: no texture settled, none missing', countMissing([]) === 0);
    check('venue model: every texture loaded, none missing', countMissing([t, t]) === 0);
    check('venue model: a texture the loader swallowed (null) is counted missing', countMissing([t, null, null]) === 2);
    const mv = readFileSync(join(SCENE_DIR, 'renderModelVenue.ts'), 'utf8');
    check('venue model: the transcoder is awaited before the file, and a failure drops the loader and counts a retry', /await basis\.init\(\)/.test(mv) && /resetKtx2\(\);\s*noteVenueFailure/.test(mv));
  }

  // ---- the loader's preparation, on a scene that carries what a Sketchfab file can
  {
    const src = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ map: new THREE.Texture(), normalMap: new THREE.Texture(), roughnessMap: new THREE.Texture() });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
    mesh.castShadow = true;
    src.add(mesh, new THREE.PointLight(), new THREE.PerspectiveCamera());
    const g = prepareModelVenue(src, 8);
    let lights = 0;
    let cams = 0;
    g.traverse((o) => {
      if ((o as THREE.Light).isLight) lights++;
      if ((o as THREE.Camera).isCamera) cams++;
    });
    const texs = modelTexturesOf(g);
    check('venue model: the file’s own lights and cameras are dropped (the row’s rig lights the room)', lights === 0 && cams === 0);
    check('venue model: every mesh receives the sun’s shadow and casts none', mesh.receiveShadow && !mesh.castShadow);
    check(
      'venue model: every texture slot is collected for freeing (disposeObject3D frees only map) and takes the anisotropy row',
      texs.length === 3 && texs.every((t) => t.anisotropy === 8) && (g.userData.textures as THREE.Texture[]).length === 3 && g.userData.modelVenue === true,
    );
  }

  // ---- a failed file: two tries, then five minutes of not asking
  {
    const url = 'venues/__smoke__.glb';
    const t = 1_000_000;
    const fresh = !venueBlocked(url, t);
    noteVenueFailure(url, t);
    const once = venueBlocked(url, t);
    for (let i = 1; i < VENUE_MAX_TRIES; i++) noteVenueFailure(url, t);
    check('venue model: one failure is a blip, two stop the requests, and the count expires', fresh && !once && venueBlocked(url, t + 1) && !venueBlocked(url, t + 5 * 60_000 + 1));
  }

  // ---- credits: CC BY 4.0 needs the title, the author, a link and the licence, and the same for a work inside
  {
    const def = {
      ...environmentDef('gym'),
      id: 'gym' as EnvironmentId,
      model: {
        file: 'venues/x.glb', bytes: 1, tris: 1, cameraRoom: { min: [0, 0, 0], max: [1, 1, 1] },
        title: 'Aircraft Hangar', page: 'https://sketchfab.com/3d-models/a', authors: [{ name: 'jimbogies', role: 'Model' }],
        license: 'CC BY 4.0', licenseUrl: CC_BY_4, includes: [{ title: 'DA42', page: 'https://sketchfab.com/3d-models/b', author: 'helijah' }],
      },
    } as EnvironmentDef;
    const c = environmentCredit(def)!;
    check(
      'venue model: a model is credited by its title, author, page and CC BY 4.0 with the licence link, from Sketchfab',
      c.title === 'Aircraft Hangar' && c.authors[0].name === 'jimbogies' && c.page.startsWith('https://sketchfab.com/') && c.license === 'CC BY 4.0' && c.licenseUrl === CC_BY_4 && c.source === 'Sketchfab',
    );
    const contrib = readFileSync(join(root, 'src', 'contributors.ts'), 'utf8');
    check('venue model: the Contributors page also credits each work a model includes', /e\.model\?\.includes/.test(contrib) && /licenseUrl: CC_BY_4/.test(contrib));
  }

  // ---- the wiring, by source
  {
    const sc = readFileSync(join(SCENE_DIR, 'renderScene.ts'), 'utf8');
    check('venue model: the loader is a lazy chunk (renderScene imports it only dynamically)', /import\('\.\/renderModelVenue'\)/.test(sc) && !/from '\.\/renderModelVenue'/.test(sc));
    check('venue model: the procedural venue goes in first, the model is fetched only from High up', /this\.swapVenue\(buildBiobuzzVenue\(def\.venue, detail\), def\);\s*\n\s*this\.venueKey = key;\s*\n\s*if \(model\) this\.loadModel\(def, key\);/.test(sc) && /def\.model && bbModelDetail\(s, this\.tier\)/.test(sc));
    check('venue model: the cameras are held in the model’s room from the moment it is picked', /this\.cameras\.setRoom\(model \? model\.cameraRoom : venueCameraRoom\(def\.venue, detail\)\)/.test(sc));
    check('venue model: a swap frees the old venue’s model textures, and so does the scene', (sc.match(/freeModelTextures\(/g) ?? []).length >= 6);
    check('venue model: an export waits for the model like the light map', /this\.envLoading, this\.modelLoading\b[^\]]*\]/.test(sc));
    check('venue model: the probe projects against the model’s room when it is live', /this\.modelLive \? def\.model\?\.cameraRoom : undefined/.test(sc));
    // the splat trial is gone (owner, 2026-11-04: "I dont want the rest"); nothing of Spark may come back in
    check('venue model: no splat renderer, no Spark dependency', !existsSync(join(SCENE_DIR, 'renderSplatVenue.ts')) && !/sparkjsdev|splat/i.test(sc) && !/sparkjsdev/.test(readFileSync(join(root, 'package.json'), 'utf8')));
    check('venue model: the minimap cuts at the model’s ceiling like the overhead camera', /this\.pipCamera\.near = Number\.isFinite\(top\) \? Math\.max\(1, 300 - top\) : 1;/.test(sc));
    const vite = readFileSync(join(root, 'vite.config.ts'), 'utf8');
    // the entry, not its formatting: `optimizeDeps` may list more (the importer pre-bundles its own)
    check(
      'venue model: the dev server serves KTX2Loader from node_modules, so its transcoder URL resolves',
      /optimizeDeps:\s*\{[^}]*\bexclude:\s*\[[^\]]*'three\/examples\/jsm\/loaders\/KTX2Loader\.js'[^\]]*\]/.test(vite),
    );
  }

  // ---- every SHIPPED model: its file, its version, and the play in sight from every eye
  for (const e of BB_ENVIRONMENTS.filter((x) => x.model)) {
    const m = e.model!;
    const path = join(root, 'public', m.file);
    const onDisk = existsSync(path) ? statSync(path).size : -1;
    check(`venue model ${e.id}: ${m.file} is the ${m.bytes} bytes its row states`, onDisk === m.bytes, String(onDisk));
    check(`venue model ${e.id}: its URL is versioned by those bytes`, venueFileBytes(m.file) === m.bytes && venueAssetUrl(m.file).endsWith(`?v=${m.bytes}`));
    // one transmissive material makes three draw every opaque object again into its transmission
    // target, every frame: the court's windows cost it more than its million triangles (2026-11-04)
    if (existsSync(path)) {
      const glb = readFileSync(path);
      const used = (JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8')) as { extensionsUsed?: string[] }).extensionsUsed ?? [];
      check(`venue model ${e.id}: no transmissive material (no second opaque pass)`, !used.some((x) => /^KHR_materials_(transmission|volume|diffuse_transmission)$/.test(x)), used.join(', '));
    }
    if (isGeneratedModel(m)) {
      // a venue GENERATED in this repo: nobody's work to credit, but its generator and the research
      // its numbers come from must be here, so it can be rebuilt and checked against its sources
      check(`venue model ${e.id}: generated here: its generator and its research are in the repo`, existsSync(join(root, m.generator)) && existsSync(join(root, m.research)));
      check(`venue model ${e.id}: ...and it is not on the credits list (nothing of anybody else's is in it)`, environmentCredit(e) === null && !creditedEnvironments().includes(e));
      // the file's own glTF JSON: the live LED wall, the baked light and the instancing are in it
      if (existsSync(path)) {
        const glb = readFileSync(path);
        const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8')) as {
          materials?: { name?: string }[];
          extensionsUsed?: string[];
          meshes?: { primitives: { attributes: Record<string, number> }[] }[];
          nodes?: { extensions?: Record<string, { attributes?: Record<string, number> }> }[];
        };
        check(`venue model ${e.id}: our field's LED wall is in the file as \`screenLive\`, for the renderer to draw our match on`, (json.materials ?? []).some((x) => x.name === 'screenLive'));
        check(
          `venue model ${e.id}: the event light is BAKED (vertex colours on the static meshes, an instance colour on every instanced part), not lights`,
          (json.meshes ?? []).some((x) => x.primitives.some((pr) => 'COLOR_0' in pr.attributes)) &&
            (json.nodes ?? []).some((x) => !!x.extensions?.EXT_mesh_gpu_instancing?.attributes?._COLOR_0) &&
            !(json.extensionsUsed ?? []).includes('KHR_lights_punctual'),
        );
      }
      const support = MODEL_SCENES.get(e.id);
      if (support) {
        const bad = hiveSupportFaults(support, neighbourFields());
        check(
          `venue model ${e.id}: every neighbouring hive rests on its frame, every frame on its stage, every stage on the hall floor, and the frame is drawn to be SEEN`,
          bad.length === 0,
          bad.slice(0, 4).join(' | '),
        );
        const rest = hiveRestFaults(support, neighbourFields());
        check(
          `venue model ${e.id}: every neighbouring hive rests tipped against a stop (±${NEIGHBOUR_STOP_DEG}°, a mix of sides), its braces and rocker turned with it`,
          rest.faults.length === 0,
          rest.faults.slice(0, 4).join(' | '),
        );
      }
      const mv = readFileSync(join(SCENE_DIR, 'renderModelVenue.ts'), 'utf8');
      const sc = readFileSync(join(SCENE_DIR, 'renderScene.ts'), 'utf8');
      check(
        `venue model ${e.id}: the live wall is redrawn from the match a few times a second (a canvas, \`LIVE_SCREEN_MS\`), never every frame`,
        /m\.name === 'screenLive'/.test(mv) && /now - last < LIVE_SCREEN_MS/.test(mv) && /userData\.tick as/.test(sc),
      );
    } else {
      check(`venue model ${e.id}: CC BY 4.0, credited`, m.license === 'CC BY 4.0' && m.licenseUrl === CC_BY_4 && m.authors.length > 0 && /^https:\/\/sketchfab\.com\/3d-models\//.test(m.page));
    }
    check(`venue model ${e.id}: a painted dome lights it and a procedural venue stands in for it`, !!e.look && !e.hdri && !!e.venue);
    const tris = MODEL_FILES.get(e.id) ?? null;
    check(`venue model ${e.id}: the file parses`, tris !== null && tris.positions.length > 0);
    if (!tris) continue;
    // the row's triangle count is the file's, instances counted (`parseModelTris` expands them)
    check(`venue model ${e.id}: the row states the file's ${m.tris} triangles, every instance counted`, tris.positions.length / 9 === m.tris, String(tris.positions.length / 9));
    const v = modelRoomVerdict(tris, m.cameraRoom);
    check(`venue model ${e.id}: no triangle stands inside its camera room`, v.inside === 0, String(v.inside));
    check(`venue model ${e.id}: every in-match eye stands inside it`, v.eyesOut.length === 0, v.eyesOut.join(' | '));
  }
  check('venue model: a model file under public/venues is a row’s, and a row’s model is a file there', readdirSync(join(root, 'public', 'venues')).filter((f) => f.endsWith('.glb')).every((f) => BB_ENVIRONMENTS.some((e) => e.model?.file === `venues/${f}`)));
}

/**
 * HIGH AND UP DRAW AT LEAST THE PANEL'S OWN PIXELS (owner, 2026-10-11: "Every straight line, in
 * the field especially, is zigzaggy"). On a 2x panel the old budgets drew High at 1.03 and Ultra
 * at 1.39 and the browser stretched the frame; a lost context past the old counts steps down.
 */
function hidpiBudgetChecks(check: Check): void {
  const pr = (t: GraphicsTier, w: number, h: number, dpr: number) => effectivePixelRatio({ ...GFX_PRESETS[t] }, t, w, h, dpr);
  check('hidpi: Ultra is native on a 4K panel at 200 % (1920 x 1080 CSS, DPR 2)', Math.abs(pr('ultra', 1920, 1080, 2) - 2) < 0.01, String(pr('ultra', 1920, 1080, 2)));
  check('hidpi: Ultra is native on a 4K panel at 100 %', Math.abs(pr('ultra', 3840, 2160, 1) - 1) < 0.01, String(pr('ultra', 3840, 2160, 1)));
  check('hidpi: High is native at 2560 x 1440, DPR 1', Math.abs(pr('high', 2560, 1440, 1) - 1) < 0.01, String(pr('high', 2560, 1440, 1)));
  check('hidpi: High draws more than before on a 2x panel (was 1.03)', pr('high', 1920, 1080, 2) > 1.3, String(pr('high', 1920, 1080, 2)));
  check('hidpi: Extreme keeps its full 150 % at 1440p, DPR 1', Math.abs(pr('extreme', 2560, 1440, 1) - 1.5) < 0.01, String(pr('extreme', 2560, 1440, 1)));
  check('hidpi: Extreme still supersamples past native on a 4K panel at 200 %', pr('extreme', 1920, 1080, 2) > 2.2, String(pr('extreme', 1920, 1080, 2)));
  check('hidpi: Low and Medium keep their old caps (0.6, 1.2 MP)', GFX_PIXEL_BUDGET.low === 0.6e6 && GFX_PIXEL_BUDGET.medium === 1.2e6);
  const g = (t: GraphicsTier): GraphicsState => ({ preset: t, tier: t, settings: { ...GFX_PRESETS[t] } });
  check('hidpi loss: Ultra past its old 4.0 MP steps down to High', contextLossTier(g('ultra'), 8.29e6) === 'high', String(contextLossTier(g('ultra'), 8.29e6)));
  check('hidpi loss: Ultra inside its old 4.0 MP is left alone', contextLossTier(g('ultra'), 3.9e6) === null, String(contextLossTier(g('ultra'), 3.9e6)));
  check('hidpi loss: High past its old 2.2 MP steps down to Medium', contextLossTier(g('high'), 3.6e6) === 'medium', String(contextLossTier(g('high'), 3.6e6)));
  check('hidpi loss: Extreme still drops to Ultra whatever it drew', contextLossTier(g('extreme'), 1e6) === 'ultra', String(contextLossTier(g('extreme'), 1e6)));
  check('hidpi loss: Low never steps below Low', contextLossTier(g('low'), 9e6) === null, String(contextLossTier(g('low'), 9e6)));
}

/**
 * EDGES ARE RESOLVED IN DISPLAY LIGHT, AND THE MEASUREMENT THAT SAYS SO IS CURRENT (2026-11-04,
 * owner: "too many zigzag weird anti-aliasing lines ... fix this with depth"). `scripts/aa-probe`
 * renders the key views on a GPU against a 6×6-supersampled reference tone-mapped per sample; its
 * recording (`baseline.json`) is keyed by the AA pipeline's fingerprint, and `ceilings.json` holds
 * the level the fix reached. Node has no WebGL2, so the lane checks that the recording is for THIS
 * pipeline and under those ceilings, and checks the math and the three behaviours the split rests on.
 */
function displayResolveChecks(check: Check): void {
  // ── every column multisamples, and Low's move is migrated once ──
  check(
    'display resolve: every preset column multisamples (Low was off until 2026-11-04)',
    GFX_TIERS.every((t) => msaaSamples(GFX_PRESETS[t].aa) >= 2),
    GFX_TIERS.map((t) => `${t} ${GFX_PRESETS[t].aa}`).join(', '),
  );
  const oldLow = coerceGraphicsState({ preset: 'low', tier: 'low', settings: { ...GFX_PRESETS.low, aa: 'off' }, rev: 2 });
  check('display resolve: a Low stored before the move reads as Low with MSAA 2x', oldLow.preset === 'low' && oldLow.settings.aa === 'msaa2', `${oldLow.preset} ${oldLow.settings.aa}`);
  const pickedOff = coerceGraphicsState({ preset: 'custom', tier: 'low', settings: { ...GFX_PRESETS.low, aa: 'off' }, rev: GFX_STATE_REV });
  check('display resolve: AA off picked after the move stays off', pickedOff.settings.aa === 'off', pickedOff.settings.aa);

  // ── the JS twin of the tone curve is three's, and the decode inverts it ──
  const threeModule = readFileSync(join(root, 'node_modules', 'three', 'build', 'three.module.js'), 'utf8');
  const chunk = (/var tonemapping_pars_fragment = "([^"]*)"/.exec(threeModule)?.[1] ?? '').replace(/\\n|\\t/g, ' ');
  const nums = (src: string): number[] => (src.match(/-?\s*\d+\.\d+/g) ?? []).map((n) => Number(n.replace(/\s+/g, '')));
  const aces = /vec3 ACESFilmicToneMapping\( vec3 color \) \{([\s\S]*?)color \*=/.exec(chunk)?.[1] ?? '';
  check("display resolve: ACES_IN and ACES_OUT are three's own matrices", JSON.stringify(nums(aces)) === JSON.stringify([...ACES_IN, ...ACES_OUT]), JSON.stringify(nums(aces)));
  const rrt = /vec3 RRTAndODTFit\( vec3 v \) \{([^}]*)\}/.exec(chunk)?.[1] ?? '';
  const fit = nums(rrt);
  check(
    "display resolve: the decode inverts three's RRTAndODTFit (the same five constants)",
    fit.length === 5 && fit.map(Math.abs).every((c) => DECODE_FRAG.includes(String(c))),
    rrt,
  );
  check('display resolve: three still multiplies by exposure / 0.6 before the fit', /color \*= toneMappingExposure \/ 0\.6;/.test(chunk));
  const invIn = new THREE.Matrix3().fromArray(ACES_IN).invert().toArray();
  const invOut = new THREE.Matrix3().fromArray(ACES_OUT).invert().toArray();
  const srgb = (c: number): number => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055) * 255;
  let worst = 0;
  for (const e of BB_ENVIRONMENTS) {
    for (let i = 0; i <= 12; i++) {
      for (const tint of [[1, 1, 1], [1, 0.2, 0.1], [0.1, 0.3, 1], [0.9, 0.8, 0.2]]) {
        const hdr = tint.map((k) => k * 0.002 * Math.pow(2, i));
        const y = acesFilmic(hdr, e.rig.exposure);
        const back = acesFilmic(acesFilmicInverse(y, e.rig.exposure, invIn, invOut), e.rig.exposure);
        worst = Math.max(worst, ...y.map((v, k) => Math.abs(srgb(v) - srgb(back[k]))));
      }
    }
  }
  check("display resolve: decode then tone map gives back every display colour, at every venue's exposure (< 0.01 levels)", worst < 0.01, worst.toFixed(5));

  // ── why: the resolve the split replaces, on the edge the owner pointed at — a dark rail (0.02)
  // half over a lit white panel (1.5), at the default exposure ──
  const ex = BB_ENVIRONMENTS[0].rig.exposure;
  const dark = acesFilmic([0.02, 0.02, 0.02], ex)[1];
  const lit = acesFilmic([1.5, 1.5, 1.5], ex)[1];
  const hdrResolve = acesFilmic([0.76, 0.76, 0.76], ex)[1];
  const displayResolve = (dark + lit) / 2;
  const stepTaken = (x: number): number => (srgb(lit) - srgb(x)) / (srgb(lit) - srgb(dark));
  // (half the light of each is 0.29 of the step in sRGB levels, not 0.5: the eye's own curve)
  check(
    'display resolve: an HDR resolve leaves a half-covered rail pixel within a tenth of the panel; the display resolve moves it 3× as far',
    stepTaken(hdrResolve) < 0.1 && stepTaken(displayResolve) > 3 * stepTaken(hdrResolve),
    `HDR ${stepTaken(hdrResolve).toFixed(2)} of the step, display ${stepTaken(displayResolve).toFixed(2)}`,
  );

  // ── the three behaviours the split pass rests on ──
  check(
    'display resolve: three tone-maps in the material when the target is flagged XR (program parameters and setProgram)',
    /if \( currentRenderTarget === null \|\| currentRenderTarget\.isXRRenderTarget === true \) \{/.test(threeModule) &&
      /if \( _currentRenderTarget === null \|\| _currentRenderTarget\.isXRRenderTarget === true \) \{/.test(threeModule),
  );
  check(
    "display resolve: three keeps a multisampled target's samples after a resolve (it invalidates only on Oculus Browser, where the decode rewrites them)",
    /const supportsInvalidateFramebuffer = typeof navigator === 'undefined' \? false : \/OculusBrowser\/g\.test\( navigator\.userAgent \);/.test(threeModule),
  );
  const coreSrc = readFileSync(join(root, 'node_modules', 'three', 'build', 'three.core.js'), 'utf8');
  check('display resolve: a render target keeps its multisampled depth by default (the late half tests against it)', /storeMultisampledDepthBuffer: true,/.test(coreSrc));

  // ── the scene draws every multisampled target through it ──
  const sceneSrc = readFileSync(join(SCENE_DIR, 'renderScene.ts'), 'utf8');
  check(
    'display resolve: the scene pass draws a multisampled target through the split pass, and only a 0-sample one plainly',
    /if \(this\.target && canSplit\(this\.renderer, this\.target\)\) \{\s*\(\{ calls, triangles: tris \} = this\.split\.render\(this\.renderer, this\.scene, camera, this\.target\)\);\s*\} else \{\s*this\.renderer\.render\(this\.scene, camera\);/.test(sceneSrc),
  );
  check(
    'display resolve: the transparent set is re-collected wherever materials are tuned',
    /this\.robotKids = \[\.\.\.this\.robots\.group\.children\];\s*\/\/[^\n]*\n\s*this\.split\.collect\(this\.scene, \[this\.sun, this\.hemi\]\);/.test(sceneSrc),
  );
  check(
    'display resolve: the warm-up compiles the variants a split frame draws (the flagged target, then the late objects)',
    /flag\.isXRRenderTarget = true;\s*const opaque = this\.renderer\.compileAsync\(root, camera, into\);/.test(sceneSrc) &&
      /return this\.compileAsDrawn\(this\.scene, this\.split\.lateObjects\(\)\);/.test(sceneSrc),
  );
  // 2026-11-04: the modeled room was compiled against the canvas, so the first frame with it in linked
  // every one of its programs on the main thread (`npm run firstload`)
  check(
    '⚠️ display resolve: a late room is compiled the same way before it goes in (its transparent parts as late objects)',
    /await this\.compileAsDrawn\(room, transparentDrawables\(room\)\);/.test(sceneSrc) && !/this\.renderer\.compileAsync\(room,/.test(sceneSrc),
  );
  check('display resolve: the late layer is one no camera enables', LATE_LAYER > 3 && LATE_LAYER < 32);

  // ── not on a multisampled RENDER-TO-TEXTURE target (Android Chrome on Mali/Adreno, the Quest's 2D
  // page): three attaches the texture itself, so the decode would read what it draws into ──
  const stub = (ext: boolean, useRtt?: boolean) => ({
    extensions: { has: (n: string) => ext && n === 'WEBGL_multisampled_render_to_texture' },
    properties: { get: () => (useRtt === undefined ? {} : { __useRenderToTexture: useRtt }) },
  });
  check('display resolve: a multisampled target splits where three keeps its own samples', canSplit(stub(false), { samples: 4 }) && canSplit(stub(false), { samples: 2 }));
  check(
    'display resolve: a device with WEBGL_multisampled_render_to_texture takes the single pass (no feedback loop)',
    !canSplit(stub(true), { samples: 4 }) && !canSplit(stub(true), { samples: 2 }),
  );
  check('display resolve: ...unless three was told not to render to the texture for that target', canSplit(stub(true, false), { samples: 4 }));
  check('display resolve: a 0-sample target or none never splits', !canSplit(stub(false), { samples: 0 }) && !canSplit(stub(false), null));
  check(
    "display resolve: three's own render-to-texture test is still the one canSplit inverts",
    /return renderTarget\.samples > 0 && extensions\.has\( 'WEBGL_multisampled_render_to_texture' \) === true && renderTargetProperties\.__useRenderToTexture !== false;/.test(threeModule),
  );
  check(
    'display resolve: the warm-up asks canSplit too, so a render-to-texture device compiles the single pass',
    /if \(!target \|\| !canSplit\(this\.renderer, target\)\) \{/.test(sceneSrc),
  );

  // ── every transparent DRAWABLE goes late, not meshes alone: the shot path is a THREE.Line ordered
  // above the reach collar (10 over 9), and left in the opaque half it drew under it ──
  {
    const sc = new THREE.Scene();
    const sun = new THREE.DirectionalLight();
    const line = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ transparent: true }));
    const collar = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ transparent: true }));
    const solid = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
    sc.add(sun, line, collar, solid);
    const sp = createSplitPass();
    sp.collect(sc, [sun]);
    check(
      'display resolve: a transparent Line and Mesh both go to the late call, an opaque mesh does not',
      line.layers.isEnabled(LATE_LAYER) && collar.layers.isEnabled(LATE_LAYER) && !solid.layers.isEnabled(LATE_LAYER) && sun.layers.isEnabled(LATE_LAYER),
    );
    check('display resolve: the warm-up is handed the late Line too', sp.lateObjects().includes(line) && sp.lateObjects().includes(collar));
    sp.dispose();
    check('display resolve: dispose takes the late layer back off', !line.layers.isEnabled(LATE_LAYER) && !collar.layers.isEnabled(LATE_LAYER));
  }
  // ── a STILL frame (`SceneFrame.still`: the menu stage keeps the sun's map) draws no shadow map, so a
  // transparent caster muted in the opaque call would draw nothing there: it is left out (2026-11-04,
  // the first Play fly at CPU ×4 drew 12 of its frames before this and the shadow reuse) ──
  {
    const sc = new THREE.Scene();
    const sun = new THREE.DirectionalLight();
    const glass = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ transparent: true }));
    glass.castShadow = true;
    sc.add(sun, glass);
    const sp = createSplitPass();
    sp.collect(sc, [sun]);
    const cam = new THREE.PerspectiveCamera();
    const target = new THREE.WebGLRenderTarget(4, 4, { samples: 4 });
    /** is the caster in the opaque call, on a renderer whose shadow map is (not) due this call? */
    const inOpaque = (needsUpdate: boolean): boolean | null => {
      let first: boolean | null = null;
      const r = {
        shadowMap: { enabled: true, autoUpdate: false, needsUpdate },
        toneMappingExposure: 1,
        autoClear: true,
        info: { render: { calls: 0, triangles: 0 } },
        setRenderTarget: (): void => {},
        render: (): void => {
          if (first === null) first = glass.layers.isEnabled(0);
        },
      };
      sp.render(r as unknown as THREE.WebGLRenderer, sc, cam, target);
      return first;
    };
    check('display resolve: a frame that draws the sun’s map keeps a transparent caster in the opaque call (muted, for the map)', inOpaque(true) === true);
    check('display resolve: a still frame (no map this call) leaves it out of the opaque call, and puts it back after', inOpaque(false) === false && glass.layers.isEnabled(0));
    sp.dispose();
    target.dispose();
  }
  const stageSceneSrc = readFileSync(join(SCENE_DIR, 'renderScene.ts'), 'utf8');
  check(
    '⚠️ a still frame keeps the sun’s map only for the same world, the same element geometry and no rebuilt robot',
    /if \(!frame\.still \|\| world !== this\.shadowWorld \|\| robotsRebuilt \|\| casters !== this\.shadowCasters\) this\.renderer\.shadowMap\.needsUpdate = true;/.test(stageSceneSrc),
  );
  check(
    'a late room goes in through the host’s gate (SceneOptions.onLateSwap), committed exactly once, freed when stale',
    /private lateSwap\(room: THREE\.Group, def: EnvironmentDef, stale: \(\) => boolean, after\?: \(\) => void\): void \{\s*let done = false;/.test(stageSceneSrc) &&
      (stageSceneSrc.match(/this\.lateSwap\(room, def, stale/g) ?? []).length === 1,
  );
  check(
    'a live scene starts its modeled room’s file and loader with the field (prefetchVenue), and reads the warm fetch’s body',
    /if \(!opts\.quality\) prefetchVenue\(quality, getGraphics\(\)\.tier\);/.test(stageSceneSrc) && /\.then\(\(r\) => r\.body\?\.pipeTo\(new WritableStream\(\)\)\)/.test(stageSceneSrc),
  );
  const previewSrc = readFileSync(join(SCENE_DIR, 'renderPreview.ts'), 'utf8');
  check(
    "display resolve: a robot card draws at no fewer pixels than its own (Low's 75 % render scale drew 192 px at 144 and stretched it)",
    /syncSize\(1\);\s*draw\(0\);/.test(previewSrc) && /Math\.max\(minRatio, effectivePixelRatio\(/.test(previewSrc),
  );
  check('display resolve: Medium multisamples 4x (2x moved its stair error 0 % at DPR 2)', GFX_PRESETS.medium.aa === 'msaa4');
  const oldMedium = coerceGraphicsState({ preset: 'medium', tier: 'medium', settings: { ...GFX_PRESETS.medium, aa: 'msaa2' }, rev: 2 });
  check('display resolve: a Medium stored before the move reads as Medium with MSAA 4x', oldMedium.preset === 'medium' && oldMedium.settings.aa === 'msaa4', `${oldMedium.preset} ${oldMedium.settings.aa}`);

  // ── the GPU measurement is for THIS pipeline, and under the level the fix reached ──
  const probeDir = join(root, 'scripts', 'aa-probe');
  const baselinePath = join(probeDir, 'baseline.json');
  const ceilingsPath = join(probeDir, 'ceilings.json');
  if (!existsSync(baselinePath) || !existsSync(ceilingsPath)) {
    check('display resolve: scripts/aa-probe has a recording and its ceilings', false, 'run `npm run aaprobe -- --record`');
    return;
  }
  const baseline = JSON.parse(readFileSync(baselinePath, 'utf8')) as { fingerprint: string; results: Record<string, Record<string, { A: number; J: number }>> };
  const ceilings = JSON.parse(readFileSync(ceilingsPath, 'utf8')) as {
    views: string[];
    ceiling: Record<string, Record<string, number>>;
    before: Record<string, Record<string, number>>;
  };
  const fp = aaFingerprint();
  check(
    'display resolve: the edge-error recording was taken on the current AA pipeline (else `npm run aaprobe -- --record`)',
    baseline.fingerprint === fp,
    `recorded ${baseline.fingerprint}, now ${fp}`,
  );
  const over: string[] = [];
  const missing: string[] = [];
  const notBetter: string[] = [];
  const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  for (const key of Object.keys(ceilings.ceiling)) {
    for (const v of ceilings.views) {
      const got = baseline.results[key]?.[v];
      const cap = ceilings.ceiling[key][v];
      if (!got) missing.push(`${key} ${v}`);
      else if (got.A > cap) over.push(`${key} ${v} ${got.A} > ${cap}`);
    }
    const now = mean(ceilings.views.map((v) => baseline.results[key]?.[v]?.A ?? Infinity));
    const was = mean(ceilings.views.map((v) => ceilings.before[key]?.[v] ?? -Infinity));
    if (!(now < was)) notBetter.push(`${key} ${now.toFixed(2)} vs ${was.toFixed(2)}`);
  }
  check(
    'display resolve: every tier at DPR 1 and 2 has a recorded edge error for every key view',
    missing.length === 0 && Object.keys(ceilings.ceiling).length === 8,
    missing.join(', '),
  );
  check('display resolve: every recorded edge error is under its ceiling', over.length === 0, over.join(', '));
  check('display resolve: every tier at both DPRs measures less edge error than before the fix (mean of its key views)', notBetter.length === 0, notBetter.join(', '));
}
