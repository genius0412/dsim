<!-- governs: src/games/biobuzz/**, scripts/smoke-biobuzz/** -->
# GAME: BIOBUZZ

> **Status 2026-09-17:** the placeholder wording below predates kickoff; the 2D game is a full scored
> match, and the 3D physics + renderer are described in the last section, "BIOBUZZ 3D".


Read `docs/biobuzz-contract.md` FIRST — it is the lane contract. ⚠️ BIOBUZZ owns no ground-pollen physics: that is the shared solver, so a pollen that looks wrong is a question about `src/sim/`, not a fix to make here.

*Split out of `CLAUDE.md` on 2026-09-16, **verbatim** — CLAUDE.md is loaded into every
session and this is not needed by most of them. The `governs:` line above is read by
`scripts/docaudit.mjs` and by the editor hook, so keep it accurate when paths move.*

---

# GAME: BIOBUZZ (`biobuzz`)

⚠️ **The `sweeper` intake is called "Ground intake"** (owner, 2026-11-04: `BB_INTAKE_LABELS`, the builder's
Intake choices, the spec sheet, the importer's "found" line, the preview's aria label). The id stays
`sweeper`, because saved robots, the database and replays hold it; Chain Reaction keeps its own word.

The FTC 2026–27 season. **Rules land at kickoff on 2026-09-12**, so what is in the repo
today is a PLACEHOLDER: an empty 12 ft square with four walls and drivable robots,
`scored: false`, `startLegality: false`, two start anchors. `src/games/biobuzz/{sim,index,
state}.ts` say so at the top and the P0-shell chat replaces all three.

**It is PUBLIC on every channel, since 2026-09-13** (the promotion to production). Its
entry in `SEASONS` (`src/seasons.ts`) carries NO `channels` key, so `seasonVisible` returns
true everywhere: it is in the home picker and the queue counts, visible to the SEO surfaces,
and `/biobuzz/...` resolves on a stable build. It ships to `main` and it deploys to the
stable site like any other season.

This paragraph used to say the opposite — alpha-only, `channels: ['alpha']`, "nothing about
it may be pushed to a public branch" — which was true while the game was built before
kickoff and has been false since the promotion. The `channels` SWITCH is still there and
still works; it is simply not set for this season, and it is what a future unannounced
season would use. What remains alpha-only is the DEV ROUTES (the scene gallery,
`GameModule.devRoutes`), gated by `devRoutesEnabled()` in `App.tsx`'s `devRouteFor` — a
different gate on a different thing.

**Read `docs/biobuzz-contract.md` FIRST** — it is the lane contract: who owns which file
(Lane A the field, Lane B the robot, the integration chat everything outside
`src/games/biobuzz/`), the `elements.ts` interface between them, and the workflow.
`docs/biobuzz-plan.md` is the why; `docs/biobuzz-reference.md` will be the manual
distilled, written on kickoff day.

Everything BIOBUZZ lives in `src/games/biobuzz/`. Nothing BIOBUZZ goes into `src/sim/` or
`src/config.ts` — the same rule Chain Reaction follows. Game state is plain JSON on
`world.biobuzz`, and the sim half obeys the shared determinism rule (no DOM, no clock, no
`Math.random`, no `Date`).

⚠️ **Do not invent geometry before the manual.** CR flags values approximated from
description as `APPROX` and that convention carries over; an unflagged guess is worse than
an empty field.

⚠️ **POLLEN PHYSICS IS THE SHARED ARTIFACT SOLVER WITH `BB_POLLEN_RADIUS`; NOTHING IN
THIS DIRECTORY INTEGRATES OR SEPARATES BALLS.** (The constant is spelled `BB_POLLEN_R`.)
A ground pollen's position is written by `solveArtifacts` and by nothing else — the same ONE
POSITION AUTHORITY rule DECODE's artifacts were rebuilt to. `solveArtifacts` and `robotSolids`
take a trailing optional artifact RADIUS defaulting to `C.BALL_RADIUS`, so BIOBUZZ passes 1.5"
(a 3" pollen) where DECODE passes its default 2.5" and every DECODE call site stays
byte-identical. The SHAPES a pollen meets are this game's own — `bbRobotSolids` (`robot.ts`),
wired through the `GameSimModule.artifactSolids` slot — because the shared `robotSolids` builds
DECODE's front funnel and a BIOBUZZ sweeper is a roller bar on whichever edge `intakeMount`
names. (At floor height that is the chassis box and what it holds; the bar has no solid ends, see
"THE INTAKE IS OPEN AT ITS ENDS" below.) That is GEOMETRY, which Lane B owns; it is not a physics constant, and none is added.
`play.ts` therefore has no ground integrator, no separation pass and no
eviction pass; it calls the shared solve, the shared rolling-friction pass (`stepGroundBall`,
which is the only thing that brings a pollen to rest — the solve has no gravity and no floor),
and a containment clamp, and `interact()` only CAPTURES. BIOBUZZ owns NO ground-pollen physics
constant: `BB_POLLEN_WALL_REST` is FLIGHT-only and `BB_POLLEN_R` is a size, not a dial. So a
pollen behaviour that looks wrong is a question about SHARED physics — write it into
`docs/biobuzz/feedback/` naming the gallery cell, do not fix it here.
`docs/biobuzz/feedback/000-solver-observations.md` is the standing list (no pin/round loop in
BIOBUZZ, a persistent 2.1" overlap under a pressing chassis, a struck pollen reaching
`C.BALL_MAX_SPEED` while the robot that hit it is slower, 5"-artifact rolling constants).

⚠️ **A CHECK AGAINST A NUMBER OF MILLISECONDS GOES IN THE `PERF` LANE** (`scripts/smoke-biobuzz/
index.ts`), exported from its own lane file (`predictPerfChecks`, `aiPerfChecks`,
`sim3dPerfChecks`). `bbshard.mjs` never packs that lane beside another: it runs alone after the
other shards, and under `npm test` after the shared suite too (`--gate`). Beside 17 other test
processes the core itself runs slower, so even the best of 30 readings read 6.3–7.4 ms for a
FULL reconcile that costs 4.0 ms alone, and the old best-of-5 read 9–11 against the 8 ms budget
on nearly every run (2026-09-25). Another worktree's `npm test` is load the suite cannot keep
off, so a lane with a failure runs again after 5, 10 and 20 s and the first attempt where every
check held is reported (`perfLane`). A slowed reconcile (3.9 → 9.0 ms) fails all four attempts.
Time with `performance.now()` and take the minimum of many runs. Paired ratios (FIELD, SERVER)
compare two readings from the same moment, so they are not affected by load and stay where they
are.

---


# BIOBUZZ 3D (`sim3d/`, `scene/`, `graphics/`, `public/models/biobuzz/`) — Day 1 landed 2026-09-17

Spec: `docs/biobuzz/plan-3d.md` (owner decisions in §12). **One game, two physics.**
`World.biobuzz.physics` is `'2d' | '3d'` (absent reads `'2d'`; read it ONLY through
`biobuzzPhysics(world)`); `biobuzzStep` dispatches to `step2d` (the untouched pipeline above) or
`step3d`. The 2D pipeline is PERMANENT (owner rule): every existing check must stay
byte-identical. (`SIM_PATCH` 23 is the owner's one exception so far: the start's fold, below.)

⚠️ **EVERY SERVER-CONNECTED MATCH IS 3D — nobody picks** (owner ruling, 2026-09-18). Record runs,
ranked, matchmade, custom code rooms, spectators and LAN all run `'3d'` for a game whose
`physicsOptions` include it. `Room.physics` is that one line (`serverPhysics`,
`src/games/types.ts`); `RoomConfig.physics` still exists on the wire but no current server reads
it, and the custom lobby's 3D/2D picker is gone. The reason is the RECORD BOARD: two solves
feeding one board is two boards, so `recordLeaderboard`, `personalBest`, `recordRank` and the
career panel all filter to `'3d'` server-side (`boardPhysics`, `server/db/repo.ts`) and
`submitRecord` refuses a 2D container outright. Pre-ruling 2D rows are kept, not deleted. They
are off the LIVE board only: an archived season shows the solve it was played on, so Act 1 is a
2D board (`accounts.md`, "THE ERA IS PER SEASON"). An old client without the `'bb3d'` cap is
now REFUSED (`BB3D_REFUSAL`) rather than downgraded to a silent 2D room.

**A HOST-PLACED CAMERA (`SceneFrame.pose`, 2026-10-18).** The menu stage (`src/ui/MenuStage.tsx`, `docs/area/ui.md` THE MENU STAGE) draws the match scene from its own eye/target/FOV. `renderCameras.ts` honours a pose before the camera switch, through `free`'s THREE camera and the same safe-rect `insets`, and leaves the free cam's eased state alone, so a later frame without a pose resumes it. The RENDER lane pins both.

**THE MENU STAGE'S HIVES AND FLOWERS ARE AT REST (2026-11-03, `menuRest.ts`).** Owner: "The balls inside the hive are floating and the balls inside the flower are too perfectly stacked." The stage draws a staged `'3d'` world it never steps. Staging writes an up-cell NECTAR at the opening's mid-height and a FLOWER's POLLEN at `flowerStackZ` centre heights on the bore axis (±0.16 in scatter), while a `'3d'` world's `z` is an UNDERSIDE that the renderer lifts by `r`. A match fixes both within its first second of physics; the stage never ran that second, so it showed NECTAR 7.9 in above the cell floor and four ruled columns. `restMenuWorld` (a `GameModule` slot, called by `MenuStage.stageWorld`) moves the 22 elements to `menuRest.gen.ts`: the stage's own world (`STAGE_SEED`) stepped 6 s by the real `step3d`. Settled, NECTAR lies on the floor against the cell's inner wall and each column rests on the tile and steps ~1.1 in side to side. That zig-zag is ±0.55 in, all the bore allows a POLLEN, and its direction is free: left to the staged scatter, Play's flower zig-zagged toward the camera and still read as a straight column (owner: "no side-to-side variation"). So the settle starts each flower's POLLEN rolling 5 in/s sideways, alternating, square to the stage camera that shows that flower (`ACROSS_PUSH`; 6-8 in/s wedge pairs 0.2 in into each other, 30 throws POLLEN out). Baked, not run: settling needs the Rapier 3D chunk, which Home does not load. ⚠️ **Re-run `npx tsx scripts/smoke-biobuzz/menuStage.ts --write` after anything that moves where a staged element comes to rest**: the STAGE lane fails until you do, and holds the contacts (cell floor ±0.1 in, flower centres a diameter apart) and the zig-zag (each step across that camera's screen ≥ 0.6 in, alternating).

⚠️ **THE MENU STAGE LOADS IN ONE REVEAL, AND ITS FIRST FLY IS WARM (2026-11-04).** Owner: a loading screen, then "another loading animation for the field", then the room "even later"; and the first Play click "lags during the animation and it looks like there is no animation at all". `npm run firstload` measures it: cold offscreen Electron (fresh profile, no shader disk cache), 1920×1080, High and Low, CPU ×1/×4/×6 (DevTools throttling), a real click on Play, the mark back Home, Play again. Before → after, medians of three: High ×1 Home at 1.5 s with the GRB hall popping in 0.25 s later → one reveal at 1.8 s; ×4 3.5 s + pop at 4.0 → one reveal at 4.1; ×6 (one run before) 7.6 s + pop at 9.4 → the boot screen leaves at its cap (6.8 s) and the hall crossfades in. First fly, High ×4: worst frame 133 → 50 ms, stage drawn in 44 → 58 of the fly's ~60 frames, click task 80 → 37 ms; Low ×4: worst 100 → 33 ms, click 81 → 33; ×6: worst 267 → 117 (High), 400 → 100 (Low). Rules:
- **ONE REVEAL** (`MenuStage.tsx`). The stage draws its field hidden and shows when `assetsSettled` resolves (field, robot, the room the tier draws, its light). On a first load the boot screen waits for it (`holdBoot`, `HOLD_MAX_MS` 6 s after the app is up) with the stage already at full opacity under it, so the boot screen's own fade is the reveal. Past the cap it shows what it has as the boot screen leaves (a later mount: `PARTIAL_WAIT_MS` after its field). ⚠️ **A ROOM THAT LANDS AFTER THE STAGE IS SHOWN MUST NOT SWAP ITSELF IN**: the scene hands it to `SceneOptions.onLateSwap`, and the stage crossfades it under a copy of the last frame (`.ds-stage-veil`), at rest only.
- ⚠️ **A LATE ROOM IS COMPILED AS THE FRAME DRAWS IT** (`compileAsDrawn`: the split's flagged target, its transparent parts as late objects), the rule `warmShaders` already followed. Compiled against the canvas, the first frame with the GRB hall in linked every one of its programs on the main thread: ~0.8 s at full speed, under the boot screen or in front of the player.
- **The room starts loading with the field** (`prefetchVenue`). ⚠️ A warm `fetch` must READ its body (`pipeTo` a sink): one nobody reads stops at a full pipe and holds the cache entry the real load then waits on. **It skips when `navigator.connection.saveData` is on** (merge audit, 2026-11-26): a speculative fetch of a multi-MB room the player may never be shown is the wrong default under Data Saver, and the room still loads when the scene actually needs it.
- **The 3D robot-preview thumbnail cache holds at most `THUMB_CACHE_MAX` (100) entries**, the oldest dropped (`Preview3D.tsx`, keyed by `bbSpecKey`, alliance and tier). It is never persisted, deliberately (a data URL of a render is the largest thing in `localStorage` by an order of magnitude and goes stale silently), so the bound is what keeps a long session from holding every picture it ever drew.
- **STILL FRAMES** (`SceneFrame.still`). The stage never moves anything in a world it handed over, so the scene keeps the sun's shadow map while the world object, the element geometry and the robots are unchanged, and the split pass then leaves the muted transparent casters out of its opaque call (they draw nothing there without a map to draw). A High stage frame at ×4: ~65 → ~30 ms. A match never sets `still`.
- **The first click** (`PlayRehearsal.tsx`, `docs/area/ui.md` THE FIRST PLAY CLICK): Play's page is mounted once, invisible and inert, while Home is idle; the match warm-up (the 3D physics chunk: 60–120 ms of evaluation at ×4–×6) waits for `stageAtRest()`. Shader programs linked in a first fly: 0, before and after (`warmShaders` covered them).
- **Lock-in**: `npm run firstload -- --check` (High and Low at ×1/×4, three runs each, medians against `scripts/firstload-ceilings.json`; every run: one reveal, no stage bar under a covered load, the rehearsal before the click). Run it after touching `MenuStage.tsx`, the scene's load path or Play's page. The RENDER lane and `npm test` hold the wiring by source. ⚠️ This PC is shared: a run beside a build reads slow (`calibration`), which is why it takes medians.
- **Not done**: Ultra and up swap the room's materials for their physical twins at the swap, after the warm-up, so the reveal draw still links those (hidden, but it delays the reveal). The menu stage still pays the camera rig's per-frame driver fit for a host pose.

**THE HOLDING BOX'S NECTAR ARE THE FIELD'S (2026-11-04).** Owner: "the nectar in the box should match the graphics of the nectar in the field." `renderField.ts` filled each box with plain spheres of its own, so on High a player saw smooth glossy balls beside the perforated field NECTAR. Now the box is only the tray, and `updateBiobuzzElements` draws each `stock` NECTAR in its slot (`bbNectarBoxSlot`, filled in order) through the field's own instanced mesh: same element detail, material, orientation and shadow mode. The 2D box takes a loose NECTAR's fill and rim (`elementInk.ts`, a leaf module because `draw.ts` imports `drawField.ts`). The RENDER lane drives the real `updateBiobuzzElements` for it.

⚠️ **NO PHOTOGRAPH IS PROJECTED ONTO GEOMETRY, ANYWHERE (owner decision, 2026-11-04).** From 2026-10-10 five environments (`school-hall`, `events-hall`, `hangar`, `court`, `quad`) were Poly Haven panoramas projected onto an approximate room: a box, then MoGe-2 relief with furniture painted out, a keep-out shader, a stretch limit and a photographed floor tile. A projection is correct only from the lens that took it; every camera here (driver, chase, orbit, free, overhead, the menu stage, VR) stands somewhere else, so every one warped it. Five rounds of tuning (2026-10-21 to 2026-11-04) each came back "still distorted", then "EXTREMELY warped". The rows, `renderPhotoVenue.ts`, `scripts/venues/` and every file under `public/venues/` were deleted, not switched off. A stored pick reads as the painted room the row named as its stand-in (`RETIRED_ENVIRONMENTS`, `graphics/settings.ts`: the school hall → `gym`, the events hall → `grb`, hangar → `workshop`, court and quad → `overcast`), and High, Ultra and Extreme (the replay export's column) default to `grb`, the generated championship hall (below), since the same day. A real place comes back as real geometry (a modeled room), never as a picture on a mesh. The RENDER lane's `retiredVenueChecks` holds all of it, including that no picture file is left in `public/venues/`.

⚠️ **MODELED VENUES (2026-11-04): REAL GEOMETRY FROM HIGH UP** (`ModelVenue` on an environment row,
`scene/renderModelVenue.ts`, `scripts/venue-models/`). A CC BY 4.0 Sketchfab glTF, built into one
`public/venues/<id>.glb`: z up, inches, the field's centre at the origin on a clear stretch of the
room's floor at the procedural ground's height (−0.75 in), lights/cameras/animations removed, meshopt
geometry, KTX2 textures (UASTC normals, ETC1S colour in sRGB). No decimation by rule. Rules:
- **Drawn on High, Ultra and Extreme with the high mesh detail only** (`bbModelDetail`). The row's
  procedural `venue` is built first, stands while the file loads, stays on Low/Medium, and stays if the
  file fails (one quality line; two tries, then five minutes: `venueBlocked`). The loader is a lazy
  chunk (`venuemodel` in `bundleaudit`: loader 25 KB gz, Basis transcoder 263 KB gz, fetched only
  then); upload and shader link happen before the swap. The row's painted `look` and `rig` light it.
- ⚠️ **A VENUE WITH A TEXTURE MISSING IS A FAILED VENUE** (`loadModelVenue`, 2026-12-03). GLTFLoader's
  `loadTexture` ends in `.catch(() => null)`: a texture that fails (the Basis transcoder not fetched, so all 15
  of `grb`'s) logs `Couldn't load texture blob:...` and the file still RESOLVES, drawn with plain materials and a
  white floor, with no quality line and no retry; KTX2Loader also keeps the rejected transcoder for the page.
  The loader now awaits `basis.init()` first and checks `missingTextures(parser)` after; either failure drops
  the page's KTX2 loader, counts a try and rejects, so the procedural room stands and says so. Measured
  offscreen with the transcoder request blocked: before, 15 errors and an untextured room; after, one
  `model failed to load; keeping the generated room` and no texture error. Not reproduced without the block
  (14 clean runs, any graphics row), so what made the transcoder fail in earlier harness runs is unknown.
- ⚠️ **NOTHING STANDS BETWEEN AN EYE AND THE FIELD, BY CONSTRUCTION** (`graphics/venueRoom.ts`). The
  build grows the largest box round the field that no triangle above the floor touches (it refuses a
  field footprint that is not clear, naming the meshes in the way); its 24-in inset is the row's
  `cameraRoom`. A box is convex, so a sight line from any eye inside it to the field cannot be
  blocked. The orbit and free eyes are held in it from the moment the row is picked; the driver,
  chase and menu eyes are not held, so the RENDER lane sweeps all 505 (`sweepMatchEyes`) and fails if
  one stands outside it, and fails if any triangle stands inside it.
- ⚠️ **THE TOP-DOWN CAMERAS CUT AT THE CEILING.** The overhead eye is at z 800 and the minimap's at
  300, above any real roof, which was all they would see. Their near planes start at the room's top
  (`OVERHEAD_EYE_Z`, `pipCamera.near`); the clear box guarantees nothing below it hides the field.
- **Textures are freed with the venue** (`userData.textures`): `disposeObject3D` frees only `map`.
- **Dev server**: KTX2Loader finds its transcoder by `new URL(..., import.meta.url)`, which Vite's
  dependency pre-bundle breaks; `vite.config.ts` excludes the loader from it. Production emits the
  transcoder as hashed assets either way.
- **Credits**: `environmentCredit` gives a model's title, author, page and CC BY 4.0, and the
  Contributors page credits any work a model includes (`ModelVenue.includes`). `public/venues/README.md`
  lists every source.
- **Adding one**: `scripts/venue-models/README.md` (inspect, place, build, add the row, sweep, capture).
- ⚠️ **THREE DOWNLOADED ROOMS SHIP (2026-11-04): `events-stage`, `basketball-court`, `aircraft-hangar`**
  (CC BY 4.0 Sketchfab, credited; each one's placement and the reason for it are in
  `scripts/venue-models/venues.ts`). The field stands on the auditorium's stage like a finals field; in the
  gym between the bleachers, the drivers facing the hoops; in the hangar's north half, the DA42 parked
  behind it. The GRB hall stays High's default: it is the FTC's own hall, and no new room beats it by
  enough to move a default (below): the court is a little smaller over the wire and draws the same, the
  stage and the hangar draw at half its cost but are twice its bytes. What they taught the build:
  - **The seed holds the eyes, and the ceiling grows first** (`EYES` in `build.ts`: every driver eye at
    every screen shape and height since the 2026-11-04 driver view, x ±209; the chase eye; the menu's
    home eye at y −205, z 150; plus the margin. `growClearBox` grows +z before the walls). Grown from
    the field alone, the court's box ran out to the hoops first and the rims then capped its ceiling at
    112 in, under the home eye; walls first put the hangar's ceiling at the home eye's height under its
    eaves. A generated source's `KEEP_CLEAR` is part of the seed too.
  - **Units and names lie.** The hangar is a SketchUp export left in inches (`scale` 0.0254) with every
    node named after a material, so its parts are dropped by material (`dropMaterials`: six stray
    edge-colour triangles strung across the room). The court is modelled at no one scale (rims 2.72
    units up, doors 1.94); ×1.12 puts the rims at 10 ft. Floor heights are probed from the triangles:
    the inspect bounds were 2–3 cm off.
  - ⚠️ **No transmission.** The court's windows were `KHR_materials_transmission`, which makes three draw
    every opaque object a second time into its transmission target, every frame. The build drops it
    (blended alpha reads the same from the field) and the RENDER lane fails on a file that carries it.
  - **Textures are what a player waits for.** Vercel serves `.glb` with brotli, which takes meshopt
    geometry down 4–5× and KTX2 textures by a few percent. The hangar's first build was 25.9 MB, 18.7 of
    it four 2048² UASTC normal maps; RDO UASTC, 1024 colour and 512 normals (its materials tile every
    1.6–4 m) made it 4.06 MB. The stage keeps 2048 for its deck, set and big screen and halves its props,
    seats and rigging (`textureCaps`).
  - **The stage's light is baked**: every material carries its colour texture as emissive at 1.0, so it
    reads as the light it was captured in and the rig adds little; drawn as authored.
  - The hangar's DA42 is helijah's work, credited through `includes` as the hangar's own page credits it.
  - Measured 2026-11-04 on the dev PC (RTX 4070 Ti SUPER, 1920 × 1080, DPR 1, offscreen Electron). GPU:
    the whole frame by the disjoint timer, p50 over 90 frames, driver / orbit / broadcast (the menu's
    home pose). Reveal: `npm run firstload -- --tiers=high --cpu=1 --runs=3 --env=<id>`, a cold first
    visit from a local preview (no network time), median; every run one reveal with the room in.

    | room | file | over the wire (brotli) | triangles | reveal | High | Ultra | Extreme |
    |---|---|---|---|---|---|---|---|
    | `grb` (default) | 4.81 MB | 1.6–1.8 MB | 4.13M | 1.62 s | 2.47 / 2.43 / 2.31 | 2.34 / 2.45 / 2.31 | 5.54 / 5.15 / 5.09 |
    | `events-stage` | 7.28 MB | 2.9–3.0 MB | 0.57M | 1.56 s | 1.18 / 1.12 / 1.03 | 1.18 / 1.12 / 1.17 | 3.50 / 3.10 / 3.16 |
    | `basketball-court` | 6.94 MB | 1.3–1.45 MB | 0.97M | 1.59 s | 2.44 / 2.35 / 2.43 | 2.47 / 2.32 / 2.31 | 5.30 / 4.97 / 5.19 |
    | `aircraft-hangar` | 4.06 MB | 3.1–3.3 MB | 0.12M | 1.55 s | 0.84 / 0.83 / 0.80 | 0.88 / 0.88 / 0.80 | 2.96 / 2.55 / 2.62 |

    With its windows transmissive the court was 4.7–5.0 ms on High and 7.9–8.1 on Extreme.
- ⚠️ **A MODEL CAN BE GENERATED IN THE REPO, AND `grb` IS** (2026-11-04; `GeneratedModelVenue`,
  `scripts/venue-models/grb/`, research and every source in `docs/venues/grb.md`). The GRB's Hall B3 as
  the FTC used it at the 2026 Championship, built from measured numbers (GRB's vector CAD, FIRST's 2026
  floor plan) into a source document `build.ts` places, checks and compresses like a download. It is
  **High, Ultra and Extreme's default** (and so the replay export's), migrated once from `gym`
  (`GFX_MOVED_DEFAULTS`, revision 4). Rules it adds:
  - **`KEEP_CLEAR` (`grb/generate.ts`)**: the box the sim's eyes need (a portrait phone's driver eye at
    ±293 in when it was drawn, ±210 since the 2026-11-04 driver view, the menu home eye at y −205 / z 150, the chase eye at 126 in) plus the 24-in margin.
    Anything of the real hall inside it is LEFT OUT and the build lists it; the build then refuses a
    clear box that does not contain it. That is why FRANKLIN's second field stands 5.4 ft further than
    the plan and our field's drive-team tables are not drawn.
  - **Every division stands on a 24-in stage** (DECODE manual §15.2.1), its deck at the mat's plane
    under the fields AND the drive areas (the sim's driver and alliance tape stand on that plane), the
    hall floor a riser below. Neighbouring fields are the FULL `field.glb` on their own stages, so their
    hives stand on the same A-frames as ours.
  - **The event light is BAKED, not lit** (`grb/light.ts`): vertex colours on the merged meshes and an
    instance colour (`_COLOR_0`) on every instanced part dim the house, pool white light on each
    division and fade the crowd; B3's roof steel carries the blue uplight wash in its emissive slot.
    The field takes the row's rig exactly as before. The generator writes its own
    `EXT_mesh_gpu_instancing` batches with those colours; `build.ts`'s clear box expands them.
  - **The LED wall over our field shows our match** (`screenLive` material; `liveScreen`,
    `renderModelVenue.ts`): a 512 × 288 canvas redrawn every `LIVE_SCREEN_MS` (250) from
    `world.match` (scores, clock, phase), reached through `venue.userData.tick` so `renderScene.ts`
    still imports the loader only dynamically. Other walls show generated scoreboards. No logos.
  - **Repeated parts are GPU-instanced** (`instance()` after the clear box, for every source): 8,600
    placements in 51 draws. The RENDER lane's `parseModelTris` expands `InstancedMesh` matrices, and
    pins the row's `tris` to the parsed count, so a lane reading one instance per draw cannot pass.
  - **A generated row is not credited** (`environmentCredit` returns null); the lane checks its
    generator and research files exist instead.
  - ⚠️ **A NEIGHBOUR'S HIVE MUST BE SEEN TO STAND** (owner, 2026-11-04: "hives floating"). The hive
    frame is 71 % `metal#303030`, a 70 % metal at 0.03: ours reads grey under the sim's room
    reflections, a copy reflecting only the dark dome vanished against the black stage and left its
    trays in the air. The copies take a less metallic, lifted finish; `hiveSupportFaults` (RENDER lane)
    walks the file for every neighbour (frame on the mat, trays inside the frame, deck under it, the
    hall a riser below, the frame's diffuse colour) and fails on 4e9507c4.
  - ⚠️ **A NEIGHBOUR'S HIVE RESTS AGAINST A STOP, NEVER LEVEL** (owner, 2026-11-04: "One side HAS
    to be up"). `field.glb` stores the trays LEVEL; the live renderer turns them by `hiveTiltAngle`
    and lifts the braces and rocker off the frame. A copy of the file does neither, unless it is told
    to. `scripts/venue-models/grb/hive.ts` repeats `reparentTrayBraces`'s selectors and hangs each tray
    under a pivot node turned by `hiveTiltAngle` at rest, with a seeded side per field. `hiveRestFaults`
    holds every neighbour's tray to ±`BB_HIVE_TILT_DEG`, to where our field draws it at that stop, and
    the riding parts to the tray's tilt. It fails on 9208ca75. Change the selectors in
    `renderFieldGlb.ts` and change them in `hive.ts` too.
  - **Each stage's audience face is LED fascia** (the 2025 photographs): division name, red and blue
    scores and the clock; ours is `fasciaLive`, drawn by the same `liveScreen` tick as the wall. Ends
    and back are velour skirting with seeded irregular folds (`drapeSheet`).
  - Measured on the dev PC's 4070 Ti SUPER at 1080p: the whole frame 2.2–2.8 ms GPU on High (gym
    0.6–0.8), 4.0–4.1 on Ultra, 5.2–6.2 on Extreme (gym 2.1–2.7); 4.81 MB once, 4.13M triangles.
- **THE SPLAT TRIAL IS GONE (owner, 2026-11-04: "I dont want the rest").** Spark (a 939 KB gz chunk)
  and its renderer, row type, bundle route and checks were removed with the badminton hall's source;
  the RENDER lane fails if a splat renderer or the `@sparkjsdev/spark` dependency comes back.

**NOTHING A VENUE DRAWS STANDS IN FRONT OF THE PLAY (2026-11-01).** Owner: "The scenes inside the actual game sometimes block the game view or are also distorted or just look weird." Captured offscreen from every in-match camera (driver fitted and height-accurate on 16:9, 21:9, 4:3 and both phone shapes, chase, orbit and free at their limits, overhead). The procedural venues' blockers and their fixes are below under the venue rules; the RENDER lane's `venueSightChecks` sweeps every in-match eye (`sweepMatchEyes`) through the real camera code against every part a venue builds.

**2D survives exactly where nothing reaches a board:** solo practice and free drive, via
`GameSettings.practicePhysics` (default `'3d'`; Practice setup has the control). A record run
whose 3D chunk fails to load REFUSES (`RecordRun.tsx` preflights it); only a practice falls back
(`GameView`). Practice-run history (`practice_runs`) keeps its own `physics` tag and is listed
newest-first — it is never ranked, which is what keeps the two eras from meeting there.

- ⚠️ **The "BIOBUZZ owns no ground-pollen physics" rule above is the 2D pipeline's.** `sim3d/`
  OWNS its own solve: one persistent Rapier 3D world per `World` object (`WeakMap` in
  `engine.ts`, rebuilt when `tick` goes backwards or the robot set changes), bodies created in id
  order, JSON→body SYNC before each step (a body is teleported only when its JSON differs from
  what the last readback wrote — no thresholds), READBACK rounded to 1e-4 after. Robots are
  cuboids `length × width × heightIn` (yaw-only, z free; `RobotState.z` = chassis BOTTOM height,
  0 while driving); elements are spheres with CCD when fast; `held`/`stock` have no body; an
  `element` in a flower FALLS and seats where the real bores let it (`flowerTube.ts`, Day 2) —
  it is not parked at a computed height and it is not a fixed body. ⚠️ **A NECTAR SEATS ON
  THE MIDDLE RING** (owner, 2026-09-24): the CAD's 3.896 middle bore passes a 3.6 NECTAR, which
  then sat on the tiles in the retrieval opening, where a ramp dragged it out backing away. The
  middle ring carries a NECTAR-only lip (`BB3_FLOWER_NECTAR_SORT_D` 3.4, `buildNectarSorter3d`,
  `GROUP_NECTAR` / `GROUP_NECTAR_SORTER` in `sim3d/groups.ts`). POLLEN never meets it, and the
  pocket filler excludes the NECTAR bit as well as the element bit. The FLOWER3D lane drives a
  ramp in and back out against it in all four tubes. The hive tray is a JOINTED
  DYNAMIC body — a real see-saw on a revolute joint, held at each stop by a DETENT
  (`applyHiveTilt` / `hiveDetentHold`) rather than driven to an angle; `hiveTiltAngle`
  (`sim3d/tilt.ts`) reads `hive.angle` back off the body. `BB3_HIVE_DYNAMIC` is **`true`**
  (`config.ts`) — the Day 1 line here said `false` "until Day 2 calibrates the see-saw", and the
  KINEMATIC path it described survives as the fallback that constant switches to, which is also
  the shape the PREDICTORS build (`buildKinematicTray`). The shared timer (`hiveTimerStep`, split
  out of `hiveStep` with no 2D change) still runs the 2D pipeline. The spill is PHYSICAL.
  `derive.ts` fills `hives[a].contents` / `flowers[i].stack` and the `element` tags from body
  positions every tick, so `score.ts`, `hud.ts` and the 2D renderers run unchanged.
- ⚠️ **NO ROBOT MEETS A FLOWER'S RING TRIMESH; IT MEETS THE MIDDLE AND TOP PLATES AS SOLIDS**
  (`groups.ts`, `GROUP_FLOWER_RING` / `GROUP_FLOWER_SOLID` / `GROUP_CHASSIS`;
  `flowerTube.ts`, `buildFlowerSolids3d`). A trimesh has no inside. A chassis pressed past a
  plate's outer face was pushed out through the plate's top face: up onto the 0.354-in LOWER
  plate (a chassis cannot pitch or roll, so it was held level off the tiles) or, once the lower
  plate was out of the way, down into the tiles under the MIDDLE one, whose top (5.254) sits
  0.046 in under the chassis top (`BB3_CHASSIS_TOP_Z` 5.3). MEASURED (`scratch/flowersweep.ts`,
  8,960 legal drive-ins, all four FLOWERS, eight builds; `scratch/shove.ts`, 1,472 legal shoves):
  before, 1,025 drive-ins and 214 shoves lifted the chassis over 0.1 in and 2 drive-ins left it
  at z 0.34 where 4 s of any drive command moved it 0.004 in; lower plate removed alone, 55
  shoves sank it up to 1.5 in. After: 0 lifted, 0 sunk, 0 parked, deepest plate contact 0.38 in.
  - **Since `SIM_PATCH` 7 each solid is the plate's measured outline** (`BB_FLOWER_PLATE_OUTLINE`,
    about that plate's own bore, turned to the flower's mouth), not a box over `rect`. The plates
    are near octagons, 2.39 in out from the bore and 2.97 along the wall but 3.11 at 45°, where the
    box's corner was 3.82: a robot driven in at an angle stopped up to 0.7 in short. The RENDER lane
    re-measures the outlines off the shipped `field.glb`. A replay recorded before keeps the boxes.
  - The lower plate gets no box: the middle plate's footprint contains it and every chassis spans
    the middle plate's z band, so it never stopped a chassis. Elements meet exactly the plates they
    met before, and a deployed ramp meets neither the trimesh nor the solids (the swing guard's
    query has no groups, so it does see the solids).
  - ⚠️ **The three plates are ONE trimesh collider** so each flower still has five colliders.
    Two extra colliders per flower, even set to meet nothing, shift every later handle, reorder
    Rapier's pairs, and flipped two unrelated order-sensitive checks (a hive foot-bar contact
    height, the hive settle clock).
  - Every robot collider carries `GROUP_CHASSIS`, `GROUP_POCKET` or `GROUP_RAMP`, in `bodies.ts`
    and `predict.ts`; one built on the default groups meets the trimesh again.
  - A chassis TELEPORTED more than 1.4 in into a plate is still pushed into the tiles and held.
    Nothing in play puts one there (`bbEvalStart` keeps starts off every FLOWER), but a harness
    that drops robots at random poses will find it. `containmentPass` clamps an out-of-field robot
    to the nearest interior point without looking at statics, which at x ±70.17 is inside a FLOWER.
  - The FLOWER3D lane pins the lift, the hang and the shove.
- ⚠️ **THE HIVE TIPS ON `BB_TIP_POLLEN`, NOT ON THE CONTENTS' WEIGHT** (owner report 2026-09-19:
  "it says 0 more to tip and it does not tip"). The detent used to be a breakaway the load had to
  out-torque, and no calibration can make that agree with a COUNT: measured at the shipped hold,
  8 POLLEN weigh 4560 crammed against the back wall and 8051 in a two-wide line, 7 POLLEN weigh
  4146 to 6769 — the ranges OVERLAP, so no detent value separates the rows, and field guide §12.3
  was being violated in both directions at once. The published table is the rule, `hud.ts` and
  `HudSlots.tsx` promise it to the driver in as many words, so `hiveDetentHold` is a PIN THE
  TABLE LIFTS. Everything after the release is still the free see-saw. `hiveContentsTorque` /
  `hiveRestoringTorque` remain exported: they are how the HIVE3D lane and `hive-calibrate.ts`
  MEASURE the tray, not what triggers it.
- ⚠️ **AFTER THE PIN LIFTS, THE 3D SWING'S SPEED IS THE CONTENTS' TORQUE, AND THAT IS ON
  PURPOSE** (owner ruling 2026-10-12: "isn't [that] more accurate to real life, because that is how
  real physics work? ... then just keep it"). Where the load sits matters, not only how much:
  measured lift → TIP, 8 POLLEN 3.00 s in a two-wide line and 5.13 s piled against the inner wall
  (where a volley into a tilted cell rolls to); piled, 9 → 4.47 s and 12 → 3.35 s, so at one
  packing more is always faster. A count-paced swing (every packing 3.8 s, faster per extra
  element) was built on 2026-10-11 and REJECTED by the owner; do not reintroduce it as a "fix" for
  "a full hive tipped slower than a light one" — check the packing first. The table still decides
  WHETHER it tips (above); only the swing after that is physics. The anti-stall creep below stays.
- ⚠️ **A CELL COUNTS WHAT IS IN IT, NOT WHAT HAS STOPPED MOVING** (owner report 2026-09-19: "a lot
  of delay registering when the balls land in the hive... a significant amount of lengthened
  tipping time due to the registration time"). `derive.ts` needed `BB3_REST_TICKS` of stillness
  before an element joined `hives[a].contents`, which measured **mean 95 ticks (1.59 s), p90 205,
  max 264** from the tick its centre entered the cell, with 8 of 75 landings never registering at
  all — and `contents` is what the tip trigger, the HUD's "N MORE TO TIP" and §10.5 C all read, so
  the TIP inherited every millisecond of it. Membership is GEOMETRY now: inside the interior AND
  `BB3_CELL_SEAT_DEPTH` below the cell's open rim, which is **mean 0.2 ticks** after entry. The
  depth is what the rest gate was really buying — of 209 arrivals that got a centre inside the
  interior, 92 left again and every one stayed within 2.75 in of the rim (they SKIM the open top;
  nothing crosses the mouth and comes back), against 4.33 in for the shallowest a landed element
  ever rests. Once counted, an element is held by a LATCH read off `b.state` — plain world JSON the
  wire already round-trips, so a peer that rebuilds its engine mid-match agrees — for as long as it
  is anywhere inside the interior; that hysteresis is in `derive.ts` and NOT at the score, because
  `contents` being one list with one reader-set is the whole of why the HUD's promise and the tray
  cannot come apart.
- ⚠️ **AND IT COUNTS ONE CELL — THE ONE `hiveTakingSide` NAMES** (owner report 2026-09-20: "the hive
  tips with nothing inside sometimes... could be when balls are shot towards the hive that is
  actively moving upwards"). `derive.ts` TAGS an element in either cell `hive:<alliance>` — it is in
  the structure, not loose on the tiles, and the AI and the capture read that — but it used to put
  BOTH cells into `hives[a].contents`, which is not a tag list: it is the UP CELL'S LOAD, and the tip
  pin, the HUD's "N MORE TO TIP" and Table 10-2's "remaining in an UPWARD-FACING CELL" all read it as
  one. The down cell's outer face is open at every height, so a MISS dropping past the structure is
  inside that interior for a handful of ticks — and was one more element toward the up cell's tip.
  Measured: 7 POLLEN in the up cell (one short of the table) plus ONE element in the down cell lifts
  the pin, and the freed see-saw then goes over on the seven at tick 330, where seven alone never
  moves; over 28 randomized volleys, 3 counted ids sat outside the up cell across 6 tips and 2 of
  those tips began under-seated. The HIVE3D lane's "DOWN cell" block is the repro. `hiveTakingSide`
  rather than `up` because it is already the game's one answer to which cell is taking, so a driver
  filling the rising tray through the second half of a swing is counted as he fires.
- ⚠️ **AND A TIP THE TABLE CALLED FOR IS COMMITTED TO THE FAR STOP — THE SWING WAS BEING TURNED
  AROUND BY THE GAME'S OWN MECHANIC** (owner report 2026-09-20: "people are still reporting hive not
  tipping in some cases"). `scratch/hivemiss.ts` is the fuzzer: 420 seeded scenarios of turret and
  dumper volleys into the up cell of either alliance, every `BB_TIP_POLLEN` row, full cells, shots
  arriving mid-swing, a robot parked under the tray — judged against an INDEPENDENT geometric count
  (centre inside the taking cell's interior, no seat-depth rule) rather than against `contents`.
  It found the misses in **two** places and neither was registration:
  - **The swing reverses.** `hiveTakingSide` hands over at the release, so a driver firing through a
    swing fills the RISING cell — and that load is torque on the WRONG side of the pivot. Seed 9039:
    a 4P3N cell broke away at tick 204, spilled at level on 299, reached **−24.2°** (five degrees
    short of the far stop) and was turned around there by 1 POLLEN + 3 NECTAR that had landed in the
    rising cell, coasting back to its own stop. The balls dump on the floor and NO TIP is scored.
    `hiveDetentHold` now creeps a stalled swing forward at `BB3_HIVE_TIP_CREEP_W` (0.12 rad/s),
    between the stops only. It is an ANTI-STALL, not a rate: a healthy swing runs 0.20–0.50 rad/s
    and never meets it, so the lane's 8-POLLEN reference swing is **4.12 s free → 4.08 s**. The
    first value tried, 0.25 (the mean rate of a nominal 4 s swing), applied from the breakaway, put
    that reference at **3.12 s** and broke the owner's own `BB_TIP_SWING_S` ruling — a free swing
    accelerates from zero and decelerates into its stop, so a floor AT the mean is well above the
    curve at both ends.
  - **And the state machine had no failure path, which is what made it permanent.** `tipping` and
    `released` could only be cleared at the FAR stop, so a tray that came back sat with `released`
    latched for the rest of the match — `hiveTakingSide` names `otherSide(up)` forever, `derive.ts`
    fills `contents` from the DOWN cell, and the pin, the HUD's "N MORE TO TIP" and §10.5 C all read
    it. The up cell can then be filled to the brim and nothing happens: a dead hive with a lying
    readout. 8 of 420 runs reached it. `hiveDynamicTick` resets to `tipping: 0, released: false`
    when the tray is at rest on its OWN stop, unconditionally on the load — if the table still calls
    for a tip the pin lifts again the next tick.
  **MEASURED, same 420 seeds either side:** 386 armed → 382 tipped with **5 missed** and 8 trapped,
  against 386 → 386 with 0 missed and 0 trapped. Pin lift from the threshold element entering is
  mean **1.0** ticks, p95 **1**, both (the 2026-09-19 geometry membership owns that half); swing
  stop-to-stop mean 176.8 → 174.7 ticks, p95 264 → 251. No phantom: 0 breakaways without a
  table-satisfying up cell either side, and 120 MISS-RAIN runs score 0 tips and move the tray not at
  all either side. The creep flings nothing — spill dispersal is 3895 → 3935 elements tagged at mean
  61.0 → 61.1 in from the pivot, max 106.9 → 106.9. The fast subset, worst seeds included, is
  `commitChecks` in `scripts/smoke-biobuzz/hive3d.ts`.
- ⚠️ **`BB3_HIVE_DYNAMIC = false` IS NOT THE ONE-WORD REVERT IT IS DOCUMENTED AS.** `bb.spill` —
  G409's entire tag — is written only inside `hiveDynamicTick`; the kinematic path never writes
  it, and all four G409 checks sit inside `if (BB3_HIVE_DYNAMIC)` blocks, so flipping the word
  kills G409 in 3D **and leaves the lane green**. Restoring the kinematic tray means porting the
  spill tagging and un-gating those checks first.
- ⚠️ **A LINE §10.5 ASSESSES AT AN INSTANT IS WORTH ZERO UNTIL THAT INSTANT PASSES** (owner
  ruling, 2026-09-19; shared rules code, so it binds both pipelines). LEAVE and AUTO PARK at the
  end of AUTO (F), TELEOP PARK at the end of the MATCH (G), the up-CELL contents at rest at the
  conclusion (C), the GARDEN at the end of TELEOP at rest (E). The TIP and both FLOWER lines are
  continuous (A, D) and are paid live. The COUNT stays live either way — that is the driver's
  readout — and `BbAllianceScore.pendingPts` carries what the instants still owe, shown as its
  own chip and never inside `total`. Before this, the bar read 9 one second into AUTO.
- **Determinism:** the source guard in `scripts/smoke.ts` scans `sim3d/`; `dsin/dcos/datan2/hyp`
  only; the SIM3D lane hashes two runs. Renderer files MUST be `scene/render*.ts` (the guard
  exempts `draw*`/`render*`, and the RENDER lane asserts `three` is imported nowhere else).
- **Rapier 3D gotchas, each shipped as a bug once:** forces and torques PERSIST across steps —
  `resetForces`/`resetTorques` every tick before applying the wrench (the 2D world is rebuilt per
  step, so it never had to); the robot collider footprint is `robotExtents` (intake reach), not
  the bare chassis (a wall-flush start position touched the wall in 2D only, which read as a 30×
  yaw gap); wall friction `PHYS_WALL_FRICTION` and the solver iteration parameters must be SET
  (the 3D defaults differ from the 2D solve); `RigidBodyDesc` uses `enabledRotations`;
  `JointData.limits` do not clamp — call `setLimits` on the joint; a 0.25-in kinematic plate needs
  a 0.75-in collision skin or a 260 in/s shot tunnels; `src/sim/spawn.ts` `coerceSpec` must carry
  `heightIn` across the way it carries `bbMech`; the rest-speed snap must run EVERY tick under
  the threshold (a one-shot edge let contact bias walk a settled line 2 in).
- ⚠️ **THE OFF-FLOOR REST SNAP FROZE A BALL IN AN UNSTABLE PERCH RATHER THAN LETTING IT FALL**
  (owner report 2026-09-20: "balls are able to get stuck on top of the biobuzz panel with
  seemingly nothing actually holding it up"). `scratch/ledge-table.ts`'s CAD survey found the
  mechanism: every physical hive-frame/flower-support hull (`PHYSICAL_STATIC_CLASSES`) measures
  narrower than a POLLEN (2.8in) or has NO flat top at all — a single decimated vertex or ridge, a
  round tube or angled beam tessellated to 8–16 points. A real ball on that would roll off from
  any disturbance, but the rest snap zeroed its velocity every qualifying tick before gravity's
  own tangential pull could build enough speed to read as moving again. A rain probe
  (`scratch/rain-probe.ts`, both ball sizes, zero and lateral drop velocity, 600 ticks) found
  132/1404 drops over every physical static ending elevated and untagged, worst on the base-level
  foot bar (20/90). `groundRoll3d` now skips the hold for an UNTAGGED (`state.kind !== 'element'`
  — a cell/tube member is untouched) element touching ONLY a `ConvexPolyhedron` — the shape both
  CAD hull classes build with, fixed OR on the DYNAMIC hive tray alike, and nothing else in this
  build — and gives it a tiny deterministic "vibration" instead: a hash of `(id, tick,
  world.rngState)`, rngState READ-only and never advanced, `dsin`/`dcos` only. MEASURED after:
  88/1404 (every representative structure at or near 0/90 except a couple of exact-coordinate
  hull-intersection corners a vibration cannot punch through — a true multi-hull cage, confirmed
  by retesting at 2–3× the shipped kick with no change — and the flower's own hardware, wedged
  partly against its ring plate's genuinely broad TRIMESH, which this fix deliberately still
  counts as legitimate support). The vibration gives up after `BB3_VIBE_GIVEUP_TICKS` (30) and
  freezes like the old snap: a wider budget (90) cleared more of the probe (59/1404) but let the
  "parked elements on the HIVE finalize on the HOLD" settle check regress from 31 ticks to 398,
  because an element can chain through several perches on the way down and each restarts its own
  budget. `step3d` perf unaffected (measured 0.305 ms/tick with five perched elements, budget
  1.5); two-run determinism holds. Checks in `scripts/smoke-biobuzz/hive3d.ts`.
- ⚠️ **ON HIVE STRUCTURE THE VIBRATION'S GIVE-UP IS A HOP, NOT A FREEZE** (found capturing the 3D
  reel, 2026-10-01: a POLLEN sat on the blue HIVE's pivot from 11 s to the buzzer, another on
  red's for 18 s, reading `flight` at zero velocity, then `ground` at z ≈ 40–45). A POLLEN on the
  tray's centre bar between a cell's back wall and the pivot rolls down the UP side's bar and stops
  on the two `goal_pivot_bracket` plates (1.07 in apart) against the damper holder — a CRADLE:
  stable sideways, ~9 in/s to roll over a rail, against the vibration's 2–5. And 30 kicks is ~290
  ticks, because each one waits out `BB3_REST_TICKS` again. `groundRoll3d` now gives an untagged
  element touching only narrow hulls on HIVE structure (a tray body, or a FIXED hull inside the
  frame footprint `BB3_HIVE_SHED_REGION_*`) `BB3_HIVE_SHED_AFTER` (4) kicks, then a hop of
  `BB3_HIVE_SHED_SPEED` 14 in/s + `BB3_HIVE_SHED_VZ` 10 in/s up — across the tray axis (world x)
  on even attempts, the vibration's hashed angle on odd ones — at most `BB3_HIVE_SHED_MAX` (8)
  times per perch (`engine.hiveSheds`), then the old 30-kick budget and freeze, so a true cage
  still lets `bbSettled` close. MEASURED (`scratch/barprobe.ts`: a ball staged on the bar top at
  tray-local x −0.6..0.6, |v| 4..9, both alliances, both tray poses): POLLEN 38/480 perched for
  good → 0/480, NECTAR 0/480; a staged perch leaves in 148–164 ticks and reads `flight` going
  nowhere for 16–26 (old rule 184–231 and never leaves). A zero-velocity rain over the whole
  footprint never finds this perch either side (0/598 POLLEN) — it is reached by shots arriving
  sideways. Gated on `SIM_PATCH` 5 (`hiveShedOn`); the HIVE3D lane runs each scene under 2 too.
  **A PAIR IS TWO PERCHES** (2026-10-03): two loose POLLEN that roll down the DOWN side's bar
  into the corner at the down cell's back wall rest against each other, and another element is
  BROAD, so neither was shed. Up on the HIVE (inside the footprint, bottom above
  `BB3_HIVE_SHED_MIN_Z` 30) a contact with another LOOSE element up there counts as HIVE
  structure; an element counted in a cell stays broad. Same patch. MEASURED on 2v2 hard-bot 3D
  matches (`scratch/bbrec.ts`, a loose element above z 7 that has not moved 2 in): seeds 1–60,
  stuck ≥ 3 s 434 → 7 with the shed alone (3 pairs, up to 12.5 s) → 1 with the pair rule; seeds
  61–240 (2v2 hard, 2v2 medium, 1v1 hard) 887 → 1, ≥ 10 s 472 → 0, worst 71.2 s → 3.3 s. The
  one left is a POLLEN between the two trays at x 0 (old rules: 6, worst 14.7 s). Of 175 sheds
  none landed in a cell or a FLOWER. Post-buzzer settle over 240 matches each: mean 167 → 172
  ticks, max 600 (one capped) → 462. All 60 old-rule recordings replay bit-identically (1,920
  checkpoints).
- ⚠️ **A CELL'S FLOOR AND BACK COLLIDERS STAND 0.5 IN OUTSIDE THE CAD FACE, NOT 1.5** (owner
  report 2026-09-27: "nectar get stuck on top of the main beam that connects two CELLs").
  `convert.py` pads every tray facet slab 1.5 in outward. Behind the DOWN cell that narrowed the
  drawn 4.2-in gap to the ACM panel below the pivot to 3.3 in, so a 3.6-in NECTAR sat in the V
  between the panel and the back slab's (then the floor slab's) bottom edge. Both are narrow
  hulls, so the vibration gave up after 30 ticks and froze it; a 2.8-in POLLEN fell through.
  `trayHullPoints` (`sim3d/bodies.ts`) moves the outer face of `cell_*_floor` / `cell_*_back` to
  `BB3_TRAY_OUTER_SKIN`. MEASURED (`scratch/nectarrain.ts`, `scratch/tunnel.ts`): NECTAR dropped
  over both hives 110/675 stuck → 0/675 (still stuck at 1.0 in, clear at 0.75); no shot tunnels
  at any skin down to 0.02 (CCD); turret 62/75 → 62/75 over 25 stands. The dumper's close edge
  moved: at 24 in a FRONT+BACK build scores 4/4 where the bottom row used to clip the padding
  under the mouth lip (22 in still scores 0). Gated on `SIM_PATCH` 2: `trayOuterSkin(world)` builds
  the old 1.5-in slabs for an older replay, and three bot matches recorded on the previous build
  replay to the same world hash; forced onto the new rules one of them goes from 265–263 to 60–85.
- ⚠️ **THE HIVE FOOT BAR IS A CHANNEL, NOT A SOLID BLOCK** (owner, 2026-09-20, second report the
  SAME day as the strafe-catch fix above: "balls are able to get stuck on top of the biobuzz
  panel with seemingly nothing actually holding it up" / "an invisible wall/bump wherever the
  drawn bar is lower than 2.15 in"). The strafe fix folded each `am-5878 Sheet Metal Foot Bar` and
  its two `am-5879 Frame Foot` pads into ONE box at the union's full AABB — 1.98 in wide × 38.94 in
  long × 2.15 in tall, EVERYWHERE. MEASURED off the shipped GLB (`scratch/footbar-ramp-fine.ts`,
  `scratch/footbar-comp2.ts` — whole-connected-component `zMax`, the rule `GROUND_BEAM_MAX_Z`'s own
  header warns a per-triangle test gets wrong by slicing the A-frame leg's own flared foot into the
  bucket, which very nearly overlaps this bar's x-range): the true cross-section is a shallow
  pressed channel, a back flange ramping ~0 → 2.14 in over 0.62 in of width then dropping sharply to
  a floor at **0.02–0.10 in** for the remaining **1.32 of its 1.98-in width**, the whole 38.94-in
  length between the two feet. `slimFootBars` (`fieldColliders.ts`) narrows the bar's own box to a
  `FOOT_BAR_FLANGE_W` (0.66 in) flange at the true outer face, drops the floor collider entirely
  (rounds to zero, same treatment as the flower under-field brackets a line below), and boxes the
  two feet at the bar's FULL original width so they still cover the true wider floor near their own
  ~2.3-in ends. ⚠️ **THE FLANGE AND THE FEET MUST TOUCH, NEVER OVERLAP** — a first pass boxed the
  feet sharing the flange's exact outer face (geometrically the "obvious" fix), and two coincident
  static Rapier colliders froze a strafing chassis dead at y≈8.8, nowhere near either foot;
  narrowing the overlap to a hair's width still cost a dip to 1.9 in/s. Building the feet at
  `[flangeInner, fullInner]` (touching the flange's own inner face, never covering its span) removed
  it outright. MEASURED after: the strafe check is clean at every sampled y (not merely above the
  3 in/s floor), a chassis driven in from the field's own driving lanes crosses the 1.32-in floor
  without slowing and stops flush at the real flange, a ground POLLEN rolls across the same floor
  without deflecting, and `containmentFixes` stays 0 for a chassis spawned where the old box used to
  be solid. KNOWN RESIDUAL: the flange's own 0.62-in ramp is still one box at the plateau height
  (a box cannot follow a ~3.2-in/in slope without ~20 steps to hold 0.1 in everywhere), and the
  feet's own faceted top (bolt holes, bevels) is smoothed by their box the same way — both narrower
  than the 1.98-in bug this fixes and both pre-existing at that scale. Checks appended in
  `scripts/smoke-biobuzz/sim3d.ts` right after the strafe check.
- ⚠️ **AND THE TWO "KNOWN RESIDUALS" THAT FIX SIGNED OFF ON WERE THE OWNER'S INVISIBLE CORNER**
  (2026-09-21, the fifth report of it: "this invisible corner in the center structure is STILL not
  fixed"). Both are the same mistake the wide floor was, one axis over: a SQUARE-TOPPED BOX
  standing on a RAMP. MEASURED off the shipped GLB at 0.02 in (`scratch/footprofile2.ts`;
  `scratch/hivetop.ts` is the per-plan-cell collider-top-vs-drawn-top table), all four corners
  agreeing to 0.01 in: ACROSS the bar the drawn top is **0.24 in at the true outer face** and rises
  linearly at **3.44 in per in** to the 2.15-in plateau, so the flange box stood up to **1.91 in
  above the drawn bar** over the outer 0.5 in of its width for the whole 38.9-in length; and ALONG
  it the whole assembly **ENDS IN A RAMP** — 0.16 in at the end, rising at **2.144 in per in** to
  full height 0.92 in in — so each of the centre structure's **four outer corners** carried a
  **1.94-in-tall block** over a chamfer that is 0.19 in tall where the block is 2.13.
  ⚠️ **THAT IS WHY FOUR DRIVING PROBES MISSED IT AND THE REPORT SURVIVED THEM.** A BIOBUZZ chassis
  is a floor-to-roof prism to a static, so it is stopped by a 0.16-in lip exactly as by a 2.15-in
  one: the plan EXTENT was always right and a collider that is the right width and the wrong height
  cannot move a robot at all (measured either side, worst shortfall to drawn structure 0.170 →
  0.180 in over 120 approaches, 0 stops more than 0.25 in short, in BOTH physics). What it moved
  was everything with a HEIGHT — a POLLEN set down on any corner rested at **2.13 in in mid-air**,
  which is the owner's whole complaint and the same sentence ("nothing actually holding it up") the
  wide floor drew. Pictures: `scratch/shots/hivecorner-{before,after}-*-ball.png`.
  **THE FIX** keeps `slimFootBars`'s six pieces and makes each one hull of its own true polytope
  (`z ≤ min(TOP, NOSE_X + RISE_X·dx, NOSE_Y + RISE_Y·dy)` — an intersection of half-spaces, so the
  hull of its vertices IS it, exactly, at the four section heights where its two breakpoints live).
  The faces that slant are the top ones the ramp really has; every face a chassis can reach stays
  VERTICAL at the part's full plan extent, because the solid is at full extent up to the nose
  height. ⚠️ **SIX PIECES IS ITSELF PART OF THE FIX.** A stack of receding BOXES is the obvious
  build, has no slanted face at all, and works — four steps sat within 0.043 in of the drawn
  surface — but it adds 24 static colliders, and a collider COUNT is not a local change: every
  handle made after it shifts and Rapier's islands reorder. MEASURED, that flipped one
  edge-of-envelope case 60 in away (the ramp ground-capture sweep's −7.65 offset, the extreme corner
  of the mouth) at 3, 4, 5 and 6 steps alike, while the same six pieces with entirely DIFFERENT
  heights left it untouched. Geometry is local; the count is not.
  **MEASURED AFTER** (`scratch/hivetop.ts`, 0.05-in plan cells against `field.glb`): the bars go
  from **1.99 in over 17.92 in²** of invisible solid to **0.02 in over 0.00 in²**; each foot from
  **2.06 in over 1.13 in²** to **1.26 in over 0.06 in²**. KNOWN RESIDUAL, stated rather than
  widened away: that last 0.06 in² is the foot pad's own inner edge, which is chamfered on a
  DIAGONAL in plan (its inner face runs from x 22.90 at |y| 18.5 to 23.20 at 19.47) where this model
  carries a rect section — a strip about 0.1 × 0.6 in, far under the footprint a 2.8-in POLLEN needs
  to rest on, and `groundRoll3d`'s narrow-hull vibration exists for exactly that scale. Checks in
  `scripts/smoke-biobuzz/sim3d.ts` under "THE INVISIBLE CORNER": the RULE (no piece above the drawn
  profile, with the square-ended box it replaced failing the same rule by 1.99 in so it is not
  vacuous), the ELEMENT (a POLLEN set on any of the four corners falls), the ROBOT (every stop
  position unchanged), and the 2D pipeline's own pair — whose frame bars ARE the rects
  `drawField.ts` fills, one construction read twice, so 2D has no invisible corner to slim.
- ⚠️ **AND THE SIXTH REPORT WAS NOT THE FIELD AT ALL — THE INVISIBLE THING WAS THE ROBOT**
  (2026-09-21: "try putting the front of the robot against the center of the horizontal beam, and
  strafe, from under the hive. You will suddenly turn because you hit something invisible").
  `chassis3dShapes` built the frame, both intake arms, the lintel and the pocket filler at the FULL
  `heightIn` over the whole footprint — a floor-to-roof prism, 14 in on a default build. The DRAWN
  robot was a **5.3-in** chassis with a mechanism standing up only where it is bolted. MEASURED with
  the owner's own manoeuvre (`scratch/beamstrafe.ts`): the chassis jammed at y −3.89 with its −y
  edge at −12.39 and yawed 3° at the kick, 11° after 5 s — and the only non-floor contact was the
  hive's **A-FRAME LEG**, whose underside crosses z ≈ 14.1 at that y. The robot was being stopped
  by its own roof, 8.8 in above anything drawn there. Five earlier passes missed it because all
  five looked at the FIELD.
  **THE COMPOUND IS THE DRAWING NOW** (`chassis3dShapes` + `chassis3dMechShapes`; the measurements
  are `BB3_CHASSIS_TOP_Z` / `bbMechEnvelopes` in `config.ts`, taken off the built meshes' own
  vertices over every archetype the builder can make — `scratch/drawnheight.ts`,
  `scratch/mechenv.ts`): a LOW BODY to **5.30** in (frame top cap 4.80, nose 5.10; the
  drawn intake tops out at 6.8 down, and its motor under 7.0, over the mouth, since 2026-12-25) carrying the unchanged plan logic — arms, lintel, mouth slot, the edge-break
  skin, `GROUP_POCKET`, the reach hardware — plus **one tall shape per standing mechanism**: a
  CYLINDER per turret head (POLLEN r **5.04** top **11.31**, NECTAR r **5.56** top **12.12**) and a
  BOX for a dumper (top **12.80**, its own edge-frame extents reproduced from `mounts.ts`). A turret
  is a cylinder because it AIMS ITSELF — the collider is built once per deploy edge and the head
  yaws every tick, so the disc it sweeps IS its drawn geometry, the same bargain `bbRampSwingShapes`
  makes. Each shape is CLAMPED into `robotExtents` in plan, because a drawn head overhangs its own
  rail by up to 1.45 in on an edge mount with no intake reach there and the wall-flush START POSES
  are seated on that footprint.
  ⚠️ **`spec.heightIn` IS BUILT, AND IT IS STILL NOT AN EXTRUSION** (`SIM_PATCH` 17, 2026-12-25; owner: "The
  chassis are not that low and are not just cubes"). The launcher stands on an UPPER BODY, so the drawn
  robot and the compound both top out at the declared height:
  - `bbBodyLift(spec)` is what is left of the height over the launcher's own top on the low deck (11.35 turret
    and fixed, 12.15 double, 12.85 dumper): 1.15 to 6.65 in on the 14–18 dial, default 16. 0 for an import
    and for a replay from before it.
  - **One source.** `bbMuzzleZ`, `bbFixedLocal`, `bbDumpZ`, `bbMechEnvelopes` and `bbChassisKeepOuts` all add
    it, in 2D and 3D, so the release, every solve, the gate, the predictor and the drawn path agree. Nothing
    else may add it. A cache keyed on a build that reads a release needs the lift in its key (`bbFixedBand`).
  - **The upper body** (`bbUpperBody`) is one rounded box from the low deck (4.6) to the launcher's plate, in
    0.3 at a plain edge and 2.8 at a mouth. The low body keeps its 5.3 top and is the wider of the two, so it
    meets a wall, a FLOWER, a HIVE leg and another robot first. MEASURED on 34 straight lanes and 60 strafes
    under the HIVE, 2.5 s each: a robot from the low deck and one 14, 16 or 18 in tall travel the same.
  - **Nothing rides on it.** A rounded box is NARROW to `groundRoll3d`, and so is the ledge of low deck it
    leaves (`lowDeckIsLedge`): a POLLEN or NECTAR that lands there is shaken off a parked robot and comes off
    a driven one when it brakes. Of 50 dropped over a 14-in turret robot, parked, the low deck kept 16 and the
    upper body none. A dumper's bucket top still holds what lands on it, 40 of 50 either way at 14 in.
  - **Shooting.** The near edge of a fixed launcher's band moves in by an inch or two and the far one stays at
    the wall. A 3D dumper's close limit comes in from 24 in to 23. Close in (23 to 35 in) 3D shots clip the
    cell's rim about as often as before: of 52, turret 43 before and 43 to 46 now, fixed 37 and 37 to 39.
  - **Replays** (`stampReplayRules`, `src/sim/replay.ts`): one stamped 16 or lower gets `RobotSpec.bbLowDeck`
    on every robot in every game, 14 for an unset height, and the 12 or 13 it was recorded with
    (`bbRecordedHeights`, also at the upload door). The label is never read off a coercer, the wire or a saved
    robot. A test that steps an old patch calls `stampReplayRules`, never `world.simPatch =`, and hashes
    `unlabelled(w)` (`scripts/simGolden.ts`).
  **MEASURED BEFORE/AFTER**, same 32 cases — both bars, both strafe directions, mecanum/x-drive/
  swerve/butterfly, robot- and field-centric (`scratch/beamsweep.ts`, with
  `__setLegacyPrismForTests` rebuilding the prism so the comparison is one process):
  travel before the heading first moves 1° **min 3.21 → 7.40 in, mean 3.89 → 18.06**, and the worst
  contact-in-air at the stop **8.575 in → 0.163**. The general rule is the same one the foot-bar fix
  used, one level up: over **171,217** sampled chassis/static contacts across five builds and a pose
  grid round the whole centre structure, the flowers and the walls (`scratch/aircontact.ts`), every
  contact point lies within **0.377 in** of the drawn robot — and that worst case is a LATERAL skin
  artefact at an arm tip, not a height one. The tolerance the lane binds at is **0.3 in**, which is
  built rather than picked: the edge-break contact skin is 0.15, Rapier's speculative margin looks
  ahead of the surface, and `BB3_CHASSIS_TOP_Z` itself sits 0.04 over the tallest drawn part.
  **WHAT ELSE MOVED, ALL MEASURED:** the FULL predictor takes the same profile (a low
  `robotExtents` cuboid plus the same mechanism shapes — the mouth pocket stays the documented
  cheap-reconcile trade, the height profile does NOT, because it decides which contacts happen at
  all); `step3d` on a 2v2 is **1.024×** (0.141 → 0.144 ms, 5 paired alternating rounds, +1 collider
  per default robot); TURRET accuracy is unchanged-to-better over a 3-archetype × 20-stand sweep
  (72→73, 68→70, 68→68 of 80, nothing ever unlaunched); the side-roller and ramp retrieval sweeps
  and the hive tip are untouched; two-run determinism holds. The DUMPER's documented close-range
  limit moved **22 → 24 in** (scored of 4 by distance: 22 **1→0**, 24 **2→3**, 26 and beyond 4/4
  either side, with the release point identical at 10.69 in out / z 14.00; 23 since patch 17) — a four-ball volley's
  own in-flight collisions resolve differently once there is no roof to meet, at the range where
  the volley is marginal anyway.
  **AND A POLLEN CAN LAND ON THE REAL DECK NOW**, which the prism made impossible to see. It RESTS
  there (a deck is genuinely broad and flat, and `groundRoll3d` keeps a `Cuboid` contact BROAD), it
  is never tagged and never captured (its bottom sits at 5.3, above `BB3_INTAKE_Z` 5, and it is
  inside the frame rather than in a mouth rect), it is conserved, and it falls the moment the robot
  drives out from under it. A POLLEN perched on a turret's swept disc gets the other answer on
  purpose: **a `Cylinder` is NARROW to `groundRoll3d` now**, alongside `ConvexPolyhedron`, because
  every cylinder in this world is a round robot part — a turret's envelope or a side roller's wheel
  — and a ball on the flat top of one is resting on something not drawn there, which is the exact
  class the narrow-hull vibration exists for. Checks in `scripts/smoke-biobuzz/sim3d.ts` under "THE
  INVISIBLE ROBOT": the RULE, the REPRO (with the prism failing it by 8.5 in, so it is not vacuous),
  and the two ELEMENT cases. Pictures: `scratch/shots/invisbox-{before,after}-{side,along}.png`.
  KNOWN RESIDUAL, stated rather than widened away: a dumper MID-THROW reaches ≈14.3 in for ~0.3 s
  — a drawn part outside the collider, the harmless direction, and it was outside the old prism
  too.
- ⚠️ **A CHASSIS PLACED INSIDE THE HIVE FRAME IS SET DOWN BESIDE IT, NOT ON IT** (2026-09-25).
  `scratch/rampstuck.ts` froze 8/400 random drives (14/400 on another seed, both builds) with the
  robot at z ≈ 2.1 on a foot bar or frame foot. Every one of them STARTED inside the frame; 0/1200
  runs that started clear ever climbed, and a 2v2 ram probe never lifted a robot. The solver's
  shallowest way out of a 2.15-in bar under a 16-in chassis is UP (z 0.50 after one tick), and the
  A-frame leg then runs between the frame box and an intake arm, pushed from both sides, so no
  drive command moves it, even with zero friction. `setChassisClear` (`engineImpl.ts`) runs on a
  POSITION the solver did not produce (a new body, a gameplay move, the deploy-edge rebuild): a
  chassis more than `BB3_FIT_DEPTH` (0.25 in) inside a fixed collider is moved sideways, same
  height and heading, to the nearest clear spot (rings 0.5 in apart, out to 24 in). Rules: fixed
  bodies only (they never move, so it is order-independent mid-sync); the chassis only, never
  the reach hardware (a ramp blade in a static stays the swing guard's and the embed fold's call);
  NOT on a heading-only edit, because `squareUpRobotsWalls` turns wall-touching robots every tick
  and re-testing those moved a robot that another robot was pressing into a static past 0.25 in
  (6 mid-match moves in 150 ram runs; 0 after). Three older
  checks had been staging robots across the red foot bar without knowing it (the foot-bar
  "containment" spawn and two sweeper capture probes at x −20) and passed with the robot perched;
  they stage clear of the frame now. Smoke: "hive frame:" ×2 in `sim3d.ts`.
- **Drive feel is the shared wrench.** Parity checks measure in OPEN FIELD: two solvers' wall
  contact legitimately differs; the drive model itself matches 2D to four decimals.
- ⚠️ **THE WALL SQUARE-UP IS A TURN THE 3D SOLVE MAKES, NOT A HEADING WRITTEN AFTER IT**
  (`SIM_PATCH` 3, `step3dImpl.ts` stage 6b; owner, 2026-10-02: "sometimes in online games, when I
  drive against the wall, there seems to be an invisible bump"). Written after readback, the turn
  reached the body next tick as a rotation teleport the solver pushed back, and a robot squaring up
  alternated every tick (yaw rate 0 / −0.75 / 0 / −0.82 rad/s at 16°). Now `squareUpTurnsWalls`
  works the same turn out before the step, it rides one solve as extra yaw rate, and stage 8a takes
  that rate off the read-back `angVel`; stage 8b only records (`recordRobotContacts`). The Balanced
  and Light predictors do the same. A patch-2 world (an older replay) runs the old order.
  - **Why it showed up online only:** online BIOBUZZ is always 3D, and the FULL client's engine is
    built from a snapshot, so it never holds the room's contact state (warm starts, pair order).
    Copying the bodies' exact poses into a client engine did not stop it parting from the room on
    the first tick; restoring Rapier's whole world did. Near a wall that difference was amplified
    into reconcile snaps. DECODE and Chain Reaction online measured clean (2D, stateless solve).
  - **Measured.** Through a real `Room` at 66 ms with the FULL client restated (3 × 120 s of a
    wall-heavy driver): wall corrections p99 0.12–0.25 → 0.02–0.04 in, worst heading snap
    1.2–2.8° → 0.6–1.0°, corrections over 0.25 in 7 → 1. Offline, `scripts/zz-bb3d-wall-rollback.ts`
    (client engine built from JSON, 12 seeds × 60 s; `PATCH=2` for the old rule): over 0.1 in or
    0.5° 101 → 58, over 0.25 in or 1.5° 48 → 32, worst 2.46 → 0.87 in. **NOT ZERO:** a 3D wall
    IMPACT turns a 5e-5 rad heading difference into 0.65° within a second on two fresh engines
    (2D: 0.014°), under either rule, so a few degrees after a fast angled hit remain.
  - **G402 side effect:** in the 210-duel chatter sweep one shape (victim 2 in deep, no offset,
    −30°) now grinds down the −y wall instead of being kicked off it, has a 1.17 s gap with the
    footprints within 3.9 in, and is billed TWICE under `BB_G402_REARM_S` (1.0 s). Every other gap
    is ≤ 0.47 s. Widening the window is an owner call; `rules.ts` documents it.
- **Field geometry is CAD-derived** (owner decision 2026-09-17, licence risk accepted).
  `npm run field-cad` (cache OUTSIDE the repo at `%LOCALAPPDATA%/dsim/field-cad/`: the sha-pinned
  STEP v26-27.2 zip, a CadQuery venv) writes `public/models/biobuzz/{field.glb, field-low.glb,
  field-colliders.json, field-measurements.json}` and `sim3d/fieldColliders.gen.ts`; the README
  there has the source, node names and schema. The scene loads the GLB (constants-built fallback
  in `renderField.ts`, kept geometrically right against `drawField.ts`); the physics takes the
  collider hulls/trimeshes with the floor and walls analytic. GLTFLoader strips `/` from node
  names — look them up by `userData.name`. Read `docs/biobuzz/field-cad-audit.md` before touching
  the pipeline.
- ✅ **RESOLVED 2026-09-18 — THE CAD IS AUTHORITATIVE FOR DIMENSIONS (owner ruling).** The two
  OPEN findings are closed by moving the CONSTANTS, not by widening a tolerance. **Nothing types a
  BIOBUZZ field dimension any more:** `scripts/field-cad/emit-dims.mjs` turns
  `field-measurements.json` into `src/games/biobuzz/fieldDims.gen.ts` (`FIELD_HALF`, `TILE_PITCH`,
  `TILE_SEAMS`, `FLOWERS`, `FLOWER_D`, `HIVE`, `TAPE`, `LZ`, `GARDEN`, `ALLIANCE_AREA`), with the
  derivation and the four-instance residual of every value in its header, and `config.ts` reads
  it. The field is **±70.674** (141.35 inside, not 144), the tile pitch is **23.528** (`C.TILE`'s
  24 is DECODE's and CR's; BIOBUZZ draws `BB_TILE_SEAMS`, the seven measured seam lines), the four
  flower positions are the CAD's own least-squares ring-bore centres, and `BB_HIVE_BOTTOM_Z` is
  **31.981** — the one figure where the CAD and Fig 9-10 genuinely disagree. A legal 29-in robot
  still clears the lowest structure (30.652), so G409's drive-under survives; a dumper standing 6
  in off its own cell no longer does, because its lob clips the higher underside. The 3D walls'
  "stay at 72 for parity" exception is GONE — the constants ARE the CAD — and the SIM3D lane's
  `one field` check asserts the 2D collider faces, the 3D collider faces and the CAD/GLB faces
  agree within 0.05 in. Tape is the CAD's 16 measured strips in BOTH renderers (`BB_TAPE`), never
  an outline of a zone rectangle, all of them **one width, `BB_TAPE_W`** (the CAD's 1.000 in, NOT
  the shared `C.TAPE_W`, which is DECODE's field and equal by coincidence) — and **there is no
  centre mark**: Event Field Guide V1.0 §8 tapes the LOADING ZONES, the GARDENS and the ALLIANCE
  AREAS and nothing else, and guide §9.1 has the four centre tiles come OUT for the frame, so the
  origin is bare tile under the HIVE. Both renderers drew a white cross there at tape width; the
  RENDER lane now runs `drawBiobuzzField` against a recording context and fails on any white line
  inside the perimeter. A `fieldDims.gen.ts` that drifts from the measurements JSON
  fails the SIM3D lane, which re-renders it and diffs byte for byte. `docs/biobuzz-reference.md`
  carries the ruling and the full before/after table.
- ⚠️ **`BB_TILE_SEAMS` ARE THE TILE JOINTS, AND THE 3D MAT IS THE STEP'S DOVETAIL** (owner,
  2026-09-28: "Borders between field tiles are not accurate to real life"). The seams used to be
  the tiles' bbox minima, which for an interior tile is the tip of its tabs, 0.405 in off the
  joint; that was the whole of the "uneven 23.176 … 23.986" spacing. The joints are evenly spaced
  at 23.502 (`emit-dims.mjs` derives them). The interlock is a dovetail, not a square wave: 1.247
  flats, 0.810 deep, 2.369 period, flanks leaning 32.6° with 0.1247 fillets, an X of 45° cuts at
  every junction and a 45° flip at the middle of every edge. `scene/renderTiles.ts` builds it,
  each tile is its own polygon (`tileOutline`), and the clip to the tiled span is the CAD's straight
  cut, which leaves the sockets as notches along every wall. The RENDER lane pins it to the STEP's
  edge vertices (0.0007 in) and each variant's area (0.012 in²); the Extreme floor shader draws the
  same curve. The seam is a dark hairline: the old light lip over a wide groove read as an
  embossed outline and broke into a beaded line at range. Since 2026-10-10 it is also a FAINT one
  (owner: "The edges between field tiles seem a little too dark"): core `TILE_JOINT` #333333 at
  0.07 in over `TILE_JOINT_SHADE` #3c3c3c at 0.24 in (were #232323, #383838, 0.2 in).
  - ⚠️ **THE JOINT'S DARKNESS AT RANGE IS WHAT THE MIPS KEEP, AND THEY KEEP IT IN LINEAR LIGHT.**
    A pressed EVA joint is a fine, low-contrast line from the driver station; it only reads darker
    up close or where tiles have pulled apart. Mipmaps and the analytic box filter both conserve a
    seam's linear darkening integrated across the joint, so that integral (inches of black per inch
    of joint) is the number that sets how dark a joint looks at range: **0.094** painted before,
    **0.072** now. The darkness up close is the core's own (44 % below the mat in linear light,
    was 72 %), so the light, wide shade (24 %) is what carries the joint at range. On top of it,
    Extreme's analytic gap (0.03 in at occlusion 0.85, box-filtered, so its darkness is kept at
    any range too) added **0.026** at every distance, which is why Extreme was the darkest tier
    and read as a dark comb. The analytic seam is now a 0.02-in gap at occlusion 0.6 and the
    rounded edge as a cavity (`FLOOR_LIP_SHADE` 0.5 × (1 − cos of the edge's tilt)), and both FADE
    OUT with the pixel footprint (`FLOOR_SEAM_NEAR_IN` 0.04 → `FAR_IN` 0.16 in of `bbH`, a
    smoothstep, so nothing pops): crisp up close, gone at range, where the painted seam carries the
    joint alone. `bbH` is half of `length(fwidth(xy))`: 0.71 of a pixel with the screen's axes
    along the field's, 1.0 on a diagonal, so the fade runs ~18 → ~4.4 px/in aligned and ~25 →
    ~6.3 px/in on a diagonal.
  - ⚠️ **A FAINTER JOINT MUST STILL BE A GRID ON MEDIUM.** The first pass (shade #3e3e3e over 0.14
    in, 0.044 in of black) lost it: Medium's floor renders at luma ~62, where its far joints sat
    0.9–1.7 8-bit levels below the darker tile and the field read as tile-tone patches with no
    lines. 0.072 puts them 3.5–3.9 levels down between 2 and 4 px/in, and 1.6–2.8 under 2 px/in
    (the old joint: 3.5–4.9). Measure a joint against the DARKER of its two tiles: neighbouring
    tiles differ by up to 8 % (`tileTone`), and against the lighter one or a pooled median the
    tone step counts as seam (~0.03 at range).
  - ⚠️ **NO SEAM TERM MAY LIGHT THE FLOOR, SO THE ROUNDED EDGE IS A CAVITY, NOT A TILTED NORMAL.**
    Tilting the edge's normal 0.6 into the gap turned the sunward edge toward the sun (60, −80,
    140): up to ~15 % more direct light than flat floor, and at ~74 px/in the seam read as a raised
    bead (light rim, dark gap, shade). One light factor of at most 1 on all four reflected-light
    terms cannot do that. Also fixed: the shader stopped every flat 2E (0.0625 in) short of its
    fillets, so the gap broke for a pixel at each flat/fillet junction up close; a flat runs from E
    before one flank's centre to E past the next one's, as `tileSeamPolyline` lays it out.
  - MEASURED (`__bbSeamProbe` on the scene-preview, `&still=1`: the scene's own camera, every mesh
    but the mat hidden, a profile across every interior joint every 1.5 in; the darkest point of
    the joint below the darker tile, Rec. 709 luma of the output). At range (under 4 px/in), before
    → now: Medium 0.055–0.108 → 0.026–0.063, High 0.064–0.121 → 0.039–0.071, Extreme 0.098–0.154
    → 0.031–0.070, Extreme with standard materials 0.063–0.109 → 0.027–0.063 (the first pass:
    0.014–0.048). Up close (8+ px/in): Medium 0.29 → 0.13, High 0.26–0.28 → 0.12–0.14, Extreme
    0.31–0.51 → 0.14–0.22 (0.22 is the chase camera's nearest tiles, 17 px/in), standard materials
    0.22–0.37 → 0.11–0.18. The brightest point of a joint over its own tile at ~80 px/in (free
    camera, Extreme): +4.5 % before, +2.1 % now, against +1.9 % on bare tile (the review measured
    +5.9 % with the tilt at 0.6, at 74 px/in). Low is unchanged and was never dark: its flat grid
    is the 2D `COLORS.tile` on `COLORS.mat`, a line ~3 % LIGHTER than its own mat. `npm run
    contrast` is unchanged (both colours stay darker than the darkest tile, #404040, so the mat is
    still the lightest ground).
    The RENDER lane holds the rule as numbers (`tileSeamContrastChecks`): each colour's linear
    darkening (core ≤ 50 %, shade ≤ 25 %), the painted integral (0.06–0.08 in), and the analytic
    seam run through the real `floorEdit` on a stub shader, its terms evaluated: the peak at
    22 px/in (10–25 %), what it adds across the joint (at most a third of the painted seam), a
    light factor inside [0, 1] everywhere, no `normal =`, the fade's ends in px/in on both
    orientations, its shape, and the flats' ends against the polyline.
- ⚠️ **NO TWO ROBOT PARTS SHARE A PLANE IN DIFFERENT FINISHES, AND NO DRESSING IS DRAWN THROUGH A
  MECHANISM** (owner, 2026-09-28: "The robot itself has a lot of overlapping parts").
  - Z-fighting: faces facing the same way within the depth buffer's resolution (0.023 in at the
    orbit camera's 620 in, near plane 1) flicker when their finishes differ. `BB_PROUD` (0.04,
    `renderRobots.ts`) is the offset: the Box Tube's slide blocks stand proud of their tubes and
    clear the next stage's walls, the arm is thinner than its wrist, the side-roller axle and the arm boss stand proud, the end plates stop under the lids,
    the inner side plates stop inside the cross members. Measured by rendering each build's parts
    in flat ID colours at three near planes and counting pixels whose visible part AND shaded
    colour change: the tube went from ~11k flipping pixels to 11. The RENDER lane's
    `robotOverlapChecks` holds 16 built robots to it (0.025 in, 0.02 in²). Same-material,
    same-normal overlaps shade identically and are allowed; the physical-materials tier's detail is
    per family, so the key is material + family.
  - Dressing: the sprite's end bars and the arrows read `bbChassisKeepOuts` (`parts.ts`:
    turret ring, turret head sweep, dumper posts, Box Tube boxes). A bar
    STOPS where a part stands on the plate, so a narrow chassis keeps a light bar. The arrow stays centred and shrinks before it slides sideways; `null` if nothing fits.
    Over 2,381 builds: turret × bar 1,080 → 0, ring × arrow 1,190 → 0.
  - ⚠️ **ALL THAT IS FIXED OF AN INTAKE IS TWO PIVOT PLATES** (`bbLugOutline`), in the front panel's plane. Its
    motor and lift servo are in the body and not drawn. RENDER lane `robot/arms` tests every other intake triangle
    against the top panel, the facets and the fenders.
  - The Box Tube's slide-block cache key lacked the section length, so a second robot got the first
    one's blocks at the wrong height. Keyed now.
  - The butterfly's inboard traction wheels overlapped each other on every chassis under ~18.4 in;
    one a side now, centred, in the largest Hogback that clears the mecanums (`butterflyTraction`).
  - A turret's REST yaw (what the builder preview and thumbnails show; the match aims it on its
    first frame) is measured, not fixed: `restTurretHeads` tries forward, square, back, diagonal
    and keeps the first whose head stays out of the intakes, the Box Tube and the other turret,
    both heads together first, then each alone. The build rules below leave it nothing to do on most builds.
- ⚠️ **EVERY PART STANDS ON WHAT IT IS BOLTED TO** (`SIM_PATCH` 21; owner, 2026-12-26: "make it so that every
  component looks like they belong in that place and nothing is hanging over the edge (especially the turrets and the
  boxtube)"). **`deck.ts` is the one place that says where a mechanism stands and which builds fit.** The sim, both
  renderers, the 2D sprite, the builder's plan and its controls read it. Never place a part from a mount cell yourself.
  - `bbDeck(spec)` is the FLAT of the upper deck: the body less its folded edges and cut corners. A turret's whole
    bearing (`turretRadius`) is on it with `BB_DECK_MARGIN` 0.25 round it, and a single head turns inside the outline.
    `turretLocal` gives the place: the end of that room its cell is at, the middle of it for a middle cell, then clear
    of the Box Tube. So "center" is the middle of the DECK, about 1 in back of the robot's with a front intake. On a
    robot too short for a bearing the panel runs out over the intake to carry it (`lip`).
  - ⚠️ **A DOUBLE TURRET HAS A LIP TOO** (`SIM_PATCH` 22; owner, 2026-12-27: "There are existing robots that are single
    intake double turret front and back but ours can't fit? Makes no sense. It is probably possible to do double intake
    double turret also"). Only a single had one, so a double lost 2.8 in at each intake. Its lip is a tongue (`tongue`)
    no wider than the bearing needs, held up by its own folded edge and two ribs (`lipParts`), and never past the chassis.
    ⚠️ **ONE RUN OUT 1.4 in OR MORE STANDS ON POSTS** (`bbPlatePosts`; owner, 2026-12-28: "the front shooter is basically
    unsupported below", naming Droid Force 23849, whose two turrets share one flat plate on round posts). There the panel is
    as wide as the deck with its corners cut, on two posts from the chassis, between the intake's belts and behind its
    roller. A post stands where a stage would swing, so that intake is bolted on: no fold, no lift, its hinge two stubs.
    A double's bearings are 1.9 to 2.6 in, the least that fits. ⚠️ **FRONT AND BACK OVER ONE INTAKE IS 15 in LONG, NO MORE AND
    NO LESS** (`SIM_PATCH` 26): its intake is bolted on, 18 in with it out, and only with the POLLEN head opposite the intake,
    so the coercer swaps the two heads before it moves them (`sameSpots`). Side by side is 16 in wide, over two intakes too.
    Front and back over two intakes, or left and right over side ones, fits no legal size: it becomes the diagonal (`fit/double`).
  - Two heads clear each other whichever way each one faces. `BB3_TURRET_R` 4.17 and `BB3_NECTAR_TURRET_R` 4.7 are the drawn heads' own sweeps, and
    `BB_HEAD_REACH` their nose, tail and side: lane FIT measures all of them, so a redrawn head that grows fails there.
  - `bbDumperStand` is a dumper's four feet (its bucket is as wide as they allow, and `bbDumperLine` the line it
    releases along), `bbFixedPlinth` a fixed shooter's stand, `bbTubeBase` the Box Tube's mast.
  - `bbNoFit(spec)` is why a build does not fit; `bbFitBuild(spec)` is the nearest one that does: the launcher where it
    is, then this size with parts moved, then the smallest bigger chassis. `bbCoerceSpec` ends in it, so a stored robot
    loads as that. ⚠️ It never takes a mechanism off. `bbPickCell` is what the builder offers, with a reason for the rest,
    and `bbSizeLimits` stops the size dials where the build still fits.
  - ⚠️ **ONE HEAD FOR POLLEN AND NECTAR IS THE NECTAR HEAD** (`bbHeadSize`, `mechs.ts`): a single turret or fixed shooter on
    a mixed feed takes its sweep, reach and height everywhere. Ask that helper, never the turret's index.
  - A double turret and a Box Tube never fit with front and back intakes, so those are greyed out, and with side
    intakes only on 18 x 18. A Box Tube never stands at an edge an intake is on.
  - ⚠️ **NOTHING IS WRITTEN UNDER A MAP** (owner, 2026-12-27: "Stuff like this is ai slop description text"). A greyed cell
    speaks for itself; its reason (`BB_NO_FIT`, a few words) is its title and label.
  - Lane FIT asks for every launcher in every cell with every Box Tube and measures the answers against the DRAWN
    panel. ⚠️ It costs a minute and a half: searching for a bigger chassis is up to 0.4 s, cold.
- ⚠️ **THE INTAKE IS TWO MACHINES, AND EITHER ONE SWINGS** (owner, 2026-12-25: intakes "drop down at game
  start or lift when full"; a NECTAR and POLLEN intake needs "massive wheels" or a stage that lifts, and
  vector wheels do not work with it). Shaped after real 2026–27 robots. `bbIntakeLay`
  (`scene/renderIntakeLay.ts`) lays out one mouth and how it moves; Low's plain shapes
  (`renderRobots.ts`), High's (`renderKitIntake.ts`, in the kit's chunk) and the RENDER lane read it. The
  wheels are in `intakeWheels.ts`, which the 2D sprite and the builder's plan draw from too. None of the
  LAYOUT reaches the sim: reach and the ramp's collider do not read it, and the fold and the lift are the
  sim's own short rules (`intakeStage.ts`, below) that the drawing follows.
  - **POLLEN only** (`bbIntakeFeedOf`): 57 mm vector wheels at each end, handed so that at the roller's
    UNDERSIDE the outer end of a tube leads, small gecko wheels between them with the shaft showing, and a
    flat bar on the tip line that a POLLEN passes under. A `triangle` mouth has a middle shaft of flexible
    tubes between the roller and the frame.
  - **POLLEN + NECTAR**: four or five 96 mm gecko wheels on spokes and a bent guard sheet over them, no vector
    wheels, no bar. 72 mm where 96 will not fold: a corner the frame does not rake (swerve, X-drive, a Box
    Tube on it), `frontback`, and side rollers.
  - ⚠️ **BOTH STAGES ARE ONE CARRIAGE, AND EVERY MOTION LIFTS BOTH** (owner, 2026-12-26: "Only one intake stage is
    lifting up. Both should be."). Two arms carry the front roller and the second stage. The second stage's axle hangs
    on a link a side from the body (`L.lx`, `L.lz`), behind and above it, and `linkAt` turns the link as it tips the
    carriage. So one number still poses the lot: the float, the lift on a full hopper, the drop at match start and the
    start pose. The belts run link to second stage to roller, so none changes length. ⚠️ A second stage that rises
    0.6 in reads as one that stays put: on a robot 16 in tall or more it rises about 1.5 in and the front axle 2
    (`intake/lift`: 1.25 in and 65 % of the front one, at 17 mouths in 20). Tight builds rise less: a launcher or a
    dumper right over that mouth, most of all at 14 in. The down pose is `bbIntakeAxle`'s and is physics.
  - ⚠️ **ITS PLATES ARE POCKETED ALUMINIUM ON HIGH** (owner, 2026-12-26: "all of the pocketted aluminum plates that we had
    like the intake plate and stuff were pretty nice"): the pivot plates, links and side arms, and the holed bar
    (`renderKitIntake.ts`, `arm`, `strut`). Low draws the same outlines plain. Its motor and lift servo are in the body.
  - **THE STAGE FLOATS** (`stageFloat`): an element under a wheel lifts the stage until the wheel squeezes it
    by 0.05 to 0.15 in, 0.06 s to settle back. On a NECTAR that is 0.2 to 0.3 rad. A FIXED one (below) stays put.
  - **IT FOLDS BEFORE THE MATCH AND LIFTS WHOLE WHEN FULL.** ⚠️ A full hopper is the LIFT, never
    the fold: folded, the front roller is up 6 in and the second stage 1.5, and the owner read that as "lifting
    only one intake when full" twice (2026-12-26). It rises LEVEL (`stagePose`'s `full`), both stages by the
    same 1.5 in; only the float over an element tips. `BB_STAGE_SWING_S` 0.35 s each way, eased.
  - ⚠️ **THE FOLD AND THE LIFT ARE SOLID IN 3D, AND THE INTAKE WAITS FOR ROOM** (`SIM_PATCH` 20; owner, 2026-12-26: "How
    are you handling the fact that the intake may drop onto a wall or another robot?", "Why is it only in drawing?").
    `intakeStage.ts` owns it: `bbStageRules` (what a build's mouth does), `bbStageTick` (when), `bbStageSolids` (what is
    solid), `bbStagePose` (what the scene draws, waiting included). The FOLD lane checks all of it.
    - ⚠️ **NOT EVERY INTAKE MOVES** (`SIM_PATCH` 24, `bbIntakeFolds`; owner, 2026-12-28: "not all intakes lift up and down.
      This should be a choice OR this should be something that is chosen for the user automatically based on drivebase
      size"). FIXED is bolted on: it never folds or lifts, has no `bbStage`, starts on its lowered footprint, and a ramp
      press at the start lowers at once. FOLDING is everything below. `bbStageRules` is the one place that applies it.
      - **By size**: Fixed where chassis and reach (and `BB_SIDE_ROLLER_PROTRUDE`) are 18 in or less both ways, else
        Folding. A 15 in robot with one intake (StarterBot, Honeybee) is Fixed at exactly 18.0 in; Forager and Trowel fold.
        A launcher on the mouth's own edge pushes the drawing further out (`BbStageRule.proud`), and that counts.
      - **Under a turret on posts** (`bbIntakePosted`: a deck lip of 1.4 in or more over any mouth) it is Fixed, a sandbox
        robot's too: the posts stand where the stage would swing. So such a robot has to fit 18 in with its intake out.
      - **The player's pick** is `BbIntakeSpec.arm` ("Intake arm" in the builder). The coercer keeps it only where it fits
        and differs from the build's own answer. Fixed past 18 in is a sandbox robot's alone. An import has no pick, nor
        has a build none of whose mouths could fold (`bbIntakeArmMatters`).
      - A scene about the fold asks for it (`folding`, the harness): most small test robots are Fixed now.
    - **State**: `RobotState.bbStage`, two numbers a mouth (what, since which tick). Absent means every mouth is down, which
      is most of a match. It changes at transitions only. A new `BB_STAGE_*` code must go in `worldDigest` too.
    - **The rules are short on purpose**: the sim must not run `bbIntakeLay`'s search. They were fitted to it (`foldedOutOf`)
      over 3,978 mouths: folded, the drawing stands over 0.25 in past the solid at 83 and over 0.5 at 5. Move the layout and
      `fold/rule` says so. A mouth that cannot fold usefully (a Box Tube on its edge, a head over it on a deck under 8 in)
      stays down before the match.
    - ⚠️ **THE START IS THE CHASSIS, NOT THE RAMP** (`SIM_PATCH` 22; owner, 2026-12-27: "it is for smaller footprint when
      beginning the game. but right now your flower ramp design makes it so that is the footprint and also you dont really
      allow for smaller stuff"). Past the chassis at the start: 0.25 in for a POLLEN sweeper, 0.7 with a FLOWER ramp, 1.25
      with 96 mm wheels, 1.35 to 3 for side rollers, 2.5 at most on a 10 in robot
      (`fold/footprint`). It was the full reach, 3 to 5, for every ramp. A mouth that is only folded for the start is not
      solid any other way in play: a LIFTED ramp mouth is solid as lowered. A double's head past its edge counts too
      (`BbStageRule.head`). A ramp or NECTAR bar asked for before the intake is down waits for it, tap or hold (`bbRampHeldUp`, `bbRampWait`).
    - **Folded**, the mouth is one lintel as deep as the stage still stands out. **Lifted**, it is one flat box over the whole
      mouth, up by the lift, at the full reach. ⚠️ Never two arms: a fork caught on the HIVE's foot bars and yawed the
      robot. Below it the mouth is open to the frame, so a foot bar passes under and meets the frame's flat face.
    - **Waiting** (`stageHasRoom`, `bodies.ts`): it comes down when the lowered solid holds nothing but elements, and no
      element where a side roller goes. Slack 0.08 in. Of two robots within 48 in one is asked per tick, so
      nose to nose the first comes down and the other waits. Each mouth decides alone.
    - ⚠️ **IT LIFTS HALF A SECOND AFTER THE LAST PICKUP OR SHOT** (`LIFT_AFTER_S`), not on the tick the hopper fills. Lifting at
      once cost up to 28 % of the pickups of a robot that fires and collects together. After a pause, the first
      element already under the roller is taken 0.28 s later (POLLEN; 0.13 s NECTAR); one 14 in ahead, no later.
    - ⚠️ **NEVER ADD OR REMOVE A COLLIDER FOR IT: RESHAPE THE ONE THERE** (`chassis3dSlots`, `reshapeSlots`). A part a stage
      does not have stays, with collision groups 0. Taking colliders out and putting others in left every later step 15
      to 20 % dearer for the rest of the match, from the second swap on, and a Balanced reconcile 30 %. So
      skip groups 0 when reading a chassis's colliders. A ramp does add and remove its own, and both can move on one
      tick: the ramp first.
    - **The start** is seated on the FOLDED footprint (`bbStartFootprint`: spawn, `bbEvalStart`, `bbSnapStart`, the editor's
      outline). A pose saved for the lowered footprint is still legal. LEAVE counts a wall that either footprint touches
      (`bbWallsAtStart`), or a robot seated folded, or one seated lowered, had left by standing still.
    - **2D HAS THE FOLD AND NOT THE LIFT** (`SIM_PATCH` 23, `intakeStages2d` in `play.ts`): from above a lifted intake has the
      lowered one's footprint. A folded mouth is drawn in from `robotExtents` and comes down once the band it adds is clear of
      walls, structures and robots. ⚠️ Both flanks go together: the 2D footprint is as wide to the left as to the right, so one
      flank down pushed a robot 0.7 in off the wall its other flank was folded against. `drawRobot.ts` (`foldMouth`) draws it.
    - ⚠️ **A STAGED 2D SCENE STARTS FOLDED TOO.** One set part-way through a match drops the state (`intakeDown`, the harness);
      `intakeStaysDown` gives the run from before the patch, bit for bit.
    - Bots, autos and Zenith's outline read the LOWERED footprint: that is what drives. An import has no stage.
  - **What folds inside 18 in.** `L.out` is how far the folded stage stands past the frame. The robot fits if
    its length (or width, for a flank) plus the `out` of both ends is 18 or less. Every starter robot fits
    (`intake/cube`), and so does every other standard one: the chassis is cut until it does (`legal.ts`, below).
  - **UNDER A HEAD OR A BEARING IT HANGS BACK INSTEAD** (`L.tuck`): the arms swing up past both sides of the panel and the
    roller hangs under it. No second stage on such a mouth, and a NECTAR bar stays near parked (`barStow`). Tried where
    the ordinary fold ends over 1.6 in out, and kept for half an inch under a lip, three quarters elsewhere.
  - **Nothing touches.** `scripts/smoke-biobuzz/intakeClear.ts` measures on the built group: every wheel's swept
    cylinder is 0.07 in or more from every part that does not turn with it, and the stage, the ramp and the
    NECTAR bar cross nothing, down, floated, half folded and folded, the ramp in and out, every turret head
    turned right round. A lane run builds 54; `BB_INTAKE_FROM=n` samples another part of the grid,
    `BB_INTAKE_FULL=1` builds all of it, `BB_INTAKE_LOG=1` names every hit.
  - **Across the mouth from its edge**: 0.28 in for the ramp's or NECTAR bar's arms, the pivot plate (`Y_LUG`), the
    arm (`Y_ARM`), the link (`Y_LINK`), then the two belts (`Y_BELT`, `Y_BELT_IN`). No motor and no servo shows, but
    for the small one on a NECTAR bar's arm. The second stage is left out under a launcher whose plate comes out over it.
  - **Colour**: rubber is charcoal and the vector tubes tan, whatever the accent. What a team prints (hubs,
    guides, guard) goes through `bbPrinted` and carries `userData.printed`.
  - **Cost on High**: a robot with two mouths or two turret heads (`L.plain`) gets 16 chevrons a wheel for 24 and
    fewer sides on small round parts, so the heaviest starter robot stays under the 32,000 cap.
  - **The FLOWER ramp** is one plain sheet in the accent between two rails: nothing on it. Its flat is the
    sim's blade to 1e-3 (`BB_RAMP_IN` to `BB_RAMP_OUT`), and its back edge turns down, drawn only. A
    near-black accent is lifted to a smoke grey (`sheetTint`), or the sheet is lost against the floor. Folded,
    it leans forward (`L.lean`) as far as a turret head over the mouth needs. **For the start its pivot goes up and over its
    hinge, back over the frame**, on an arm of its own (`L.visor`, `rampAt`, `poseRamp`), and the sheet stands in front of the folded stage.
    `visorPath` (A* over arm, turn and the stage's fold) keeps sheet, rails and arms clear of the stage and the robot all the way.
    ⚠️ **ITS ARMS ARE IN THE SIDE PLATES' OWN PLANE** (0.16 to 0.28 in inside the mouth's edge), so they may only pass OVER those. They
    used to go down past the hinge, through the plates (owner, 2026-12-29: "The ramp goes into the robot"), and lane RENDER never
    compared the ramp with the still robot there. `intake/clear: ...nor do the ramp, its arms` does now. `RAMP_FOLDED` has to keep up with the drawn corners.
    On a robot 14 in tall it stands further out (`squat`, `foldedOutOf`).
  - **The parked NECTAR bar leans 0.6 rad forward** (`BAR_LEAN`), clear of every head by 0.03 or more, twins at
    the mouth's corners included; 0.5 rad is not. The pose is drawn only: the sim reads `bbBarOut` and
    `bbBarAt`, and the swing takes `BB_BAR_DEPLOY_S` whatever its angle.
  - **It turns at 7 rad/s** (`BB_ROLLER_SPIN`), not at the element's speed: over half a tread's pitch a frame
    it stands still or runs backwards on screen. Checked.
- ⚠️ **NO REPEATING RELIEF OR SPECK TEXTURE ON A FLOOR** (same day: "there should be nothing in
  graphics that mesh and create weird visual effects"). The mat's grain normal map (four identical
  copies per tile) and the venue ground's 200 hard-edged specks (identical in every 48-in repeat)
  both read as a pattern stamped on a grid. The mat has no relief map; the ground mottle is smooth
  wrapped value noise, and the RENDER lane bounds its texel-to-texel step.
- ⚠️ **THE CAD GLB IS WOUND AT RANDOM, AND THE LOADER RE-ORIENTS EVERY SHELL** (owner report
  2026-09-21: "a lot of mounting brackets, especially black and gray ones with complex geometry,
  have holes in them from different angles and they are glitchy and broken"). MEASURED over every
  mesh and every welded connected component of both shipped GLBs (`scratch/bracket-winding.ts`):
  **193 of `field.glb`'s 193 components are closed shells with MIXED winding** — 0 boundary edges
  anywhere, and orienting each shell outward reverses **132,190 of 268,892 triangles (49.2 %)**.
  Confirmed independently by RAY PARITY (`scratch/wparity.ts`), which never looks at winding:
  36–56 % of sampled faces on the hive frames point INWARD, 34–50 % on the flowers, **69–76 % on
  the perimeter rails**. `THREE.FrontSide` was deleting about half of every part on this field.
  Two earlier passes saw a slice of this and mis-named it, and both mistakes are instructive:
  `fixGroundBeamWinding` (2026-09-20) patched three ground bars with `DoubleSide` and took the
  A-Frame Top Corner as a healthy REFERENCE because its volume ratio landed inside its own bbox —
  it is 46.6 % reversed, and a scrambled shell's divergence sum is a number with no meaning;
  `CLEAR_SHEETS_ARE_SINGLE_SIDED` (2026-09-19) read `sheetFacingBalance`'s "every plane 100 / 0"
  as open sheeting, when a 0.020-in slab puts both faces in ONE plane cluster and 100 / 0 means
  the two faces wind the same way. `repairFieldWinding` (`renderFieldGlb.ts`) replaces the
  ground-beam pass: per connected component it propagates orientation across shared edges, turns
  each face-island outward by its own signed volume, and rewrites the INDEX only — before
  `styleScene`, so `computeCreasedNormals` reads the corrected winding and there is no second
  place for the two to disagree. Ray parity after: **44.9 % inward → 1.7 %** on `field.glb`.
  `DoubleSide` survives only for a genuinely OPEN component (boundary edges over
  `OPEN_SHELL_BOUNDARY_FRAC`, 3 %), which on the high LOD is **none at all** — the field is now
  entirely single-sided and the 6,690 triangles the ground-beam patch doubled are back on the
  cheap path — and on `field-low.glb` is 2,518 of 83,728 (3.0 %), where the simplifier opens real
  holes. Cost: 92–137 ms once at load on `field.glb`, `assembleFieldGroups` 152 → 214 ms,
  +1,270 vertices (+0.3 %); keyed by GEOMETRY, so the four flower nodes that share six geometries
  pay once. ⚠️ **THE CLEAR PANELS ARE SKIPPED ENTIRELY** — their winding, normals and `DoubleSide`
  material are untouched, because the dielectric tuning above was all fitted against the asset as
  it ships and a repair under them would halve the layer count the veil was sized for; the RENDER
  lane pins that their winding is byte-identical to a fresh parse, with the opaque ACM board
  (same `plastic#e6e6e6` name, not a clear panel) as the control that the digest can see a change
  at all. The real defect is the exporter's, and `public/models/biobuzz/README.md` carries the
  note; this is a no-op the day `convert.py` orients its tessellation before merging.
- **GRAPHICS SETTINGS ARE PER DEVICE, AND THE SCENE SUBSCRIBES TO THEM** (Day 3, plan §4.4–§4.6).
  `graphics/settings.ts` is the model — the nineteen dials (§4.4's sixteen plus
  `elementDetail`, below, `bloom`, and `materials`), the five preset columns, the 0.6/1.2/3.7/8.3/12.4 MP pixel budgets (High and up raised for HiDPI panels on 2026-10-11, below),
  `localStorage['decodesim.graphics']` with field-by-field coercion. `graphics/auto.ts` is the POLICY (first guess → two-second warm-up → the Extreme trial →
  the in-match slip rule and Extreme guard) and takes its clock as a PARAMETER, because `smoke.ts`'s determinism guard greps
  this whole directory for `performance.now()`. Nothing under `graphics/` may import `three` or
  `scene/` — it is read by `src/ui/GraphicsSection.tsx` and `src/contributors.ts`, both ordinary
  main-bundle files, and the RENDER lane asserts it. All but one apply LIVE; mesh detail
  needs the next 3D view (it picks the GLB) and SMAA is **not offered on this build**
  (`GFX_NOT_OFFERED` carries the reason, and the UI prints it).
  - ⚠️ **EXTREME (2026-09-27) IS A HAND PICK OR AN AUTO TRIAL'S PASS, AND ITS EFFECTS ARE A LAZY CHUNK.** The fifth column:
    150 % render scale under a 12.4 MP budget (8.3 until 2026-10-11), MSAA 4x, a 4096 VSM map (`shadows: 'max'`, a value
    of its own so a stored `soft` still means 2048), ambient occlusion and bloom. The rules:
    - **Auto reaches it only through a measured trial** (2026-10-10, block below). The first
      guess and the warm-up's up-step still stop at Ultra (`GFX_AUTO_STEP_MAX_TIER`): the warm-up
      measures CPU submit time and Extreme's cost is GPU fill. `stepTier` takes that ceiling on
      the way up and never walks a hand pick down to it; `setGraphicsPreset('auto')` clamps to it
      unless a PASS is stored. A lost WebGL context on Extreme lowers the stored tier to Ultra
      before the 2D fallback, or the next reload loses it again.
    - **AO and bloom are asked of the SETTINGS (`wantsPost`), never the tier**, so a Custom with
      AO on gets AO. `scene/renderPost.ts` is fetched by `renderScene.ts`'s `import('./renderPost')`
      the first time one is on and freed when both go off. It is the ONLY importer (a second one
      hoists three.js out of the scene chunk; see ONE DYNAMIC SPECIFIER below). `bundleaudit`
      routes it as `postfx` by filename, since it carries no three.js markers.
    - **The passes are driven by hand, not through `EffectComposer`.** The blit stays the one
      place tone mapping and sRGB happen; the stats read stays right after the scene pass; the
      composer's `setSize` would square the pixel ratio. Nothing may draw INTO the multisampled
      scene target after its resolve (three invalidates it), so bloom copies an MSAA input to a
      0-sample target first. A throw inside post drops post for the scene's life, never to 2D.
    - **GTAO is in INCHES** (radius 12, thickness 12; the defaults are metres) at half resolution,
      clipped to the field. Its G-buffer pass hides every `depthWrite: false` mesh (the clear
      panels, blobs, reticle), or the driver view gets AO on the glass it looks through, and
      draws normals `DoubleSide`. Do not use `setGBuffer`: three 0.186 dereferences a target it
      skipped creating. The perspective define is flipped when the overhead (ortho) shot is active.
    - **Bloom is SELECTIVE.** A lit white panel (1.2–1.7 raw) is as bright as a lamp (1.0–1.95),
      so no threshold separates them. Materials tagged `userData.bloomBase` (the hall, arena and
      night lamp fittings) are raised for the match's own scene pass only and put back after it.
      ⚠️ **A ROBOT PART NEVER GLOWS** (owner, 2026-09-27): the front light bar is untagged, and
      the threshold has to sit above its own emissive plus lit white. The
      threshold is divided by each environment's exposure. The clear panels' output is capped
      (`setClearPanelCap`, a shared uniform, a no-op at rest) for the same pass, or a lit
      perimeter wall blooms into a haze. Studio softboxes are untagged: a diffuser, not a lamp.
    - **Match only.** The builder preview has no post chain and caps its shadow map at 2048; the
      replay export and the gallery stay fixed at High, and a fixed-tier scene's governor
      (`decide = false`) never writes the device preset.
    - **The sun's shadow map is drawn once per frame, on every tier** (`shadowMap.autoUpdate =
      false`, `needsUpdate` raised before the scene pass). Every `renderer.render` redrew it
      before: the minimap's pass did, and AO's G-buffer pass would have. A directional shadow
      does not depend on the view camera.
    - ⚠️ The scene pass leaves a few NaN texels on robots at high resolution (4 of 7.9 M at
      3744 × 2106). Bloom's high pass zeroes them; without that one blurred NaN blacked out the
      whole frame. The source is still unfound.
  - ⚠️ **AUTO PICKS EXTREME ONLY AFTER A MEASURED TRIAL** (owner, 2026-10-10: "Extreme should be
    able to be picked by auto"). `GFX_AUTO_MAX_TIER` is `extreme`; the policy is
    `createQualityGovernor` in `graphics/auto.ts`, every number a named constant there.
    - **The path.** A warm-up that lands on Ultra runs a fresh 2 s Ultra BASELINE (the warm-up's
      own p95 carries shader compiles). Entry needs CPU p95 under 6 ms, Ultra's median frame
      period at most 18 ms, and, where the GPU is timed, Ultra's GPU p95 at most 14 / 3 =
      4.67 ms. A baseline with under 20 frames does not trial. Then
      `setGraphicsTier('extreme', true)` and "Graphics: trying Extreme (auto)". Nothing is
      measured until the scene reports `ready` (`effectsState`: the post and surfaces chunks
      loaded, the room probe captured), then 0.5 s of settle for program compiles, then a 3 s
      window. PASS needs GPU p95 at most 14 ms (when at least 20 GPU results arrived), at most
      5 % late frames, the ON-TIME frames' mean rate at least 50 fps, and CPU p95 at most
      16.7 ms. Otherwise Ultra, still Auto, a FAIL stored, and a line naming the number
      ("On Extreme: 18.0 ms GPU p95.", "On Extreme: 5 fps.").
    - ⚠️ **A trial always ends, and within a bounded time** (review, 2026-10-10). It used to be
      able to sit on Extreme for a scene's whole life, and every later scene repeated it: a window
      with under 20 frames was re-opened, a frame over `STALL_MS` (500 ms) was thrown away as a
      stall, the 15 s ready deadline was only checked on non-stall frames, and the CPU slip does
      not run in a trial. The review's fake-clock probe left 5 fps, 1.5 fps and
      never-ready-at-600-ms trials in `trial`, `trial-settle` and `trial-load` after 60 s. Now the
      window always closes at 3 s however few frames it holds; the scene counts page HIDES
      (`visibilitychange`), and a gap past 500 ms on a page that stayed visible is recorded as the
      late frame it is (in the trial window, and under the guard on an Auto Extreme); the deadline
      and the settle run on stalled frames too. The same probe now ends them as a FAIL ("5 fps"), a
      FAIL ("2 fps") and an abandon at 15 s with nothing stored. The CPU slip stays off during a
      trial: the trial has its own CPU bar, and the slip's rolling window would read Extreme's
      first-frame compiles. A trial that does not keep Extreme clears that window, or a slow trial
      then slipped ULTRA a step for frames Ultra never drew.
    - ⚠️ **A chunk that FAILED abandons the trial and stores nothing.** `effectsState` is
      `loading | ready | failed`. It used to count a failed post or surfaces chunk as ready, so a
      trial could time Extreme without GTAO or the physical materials and store a PASS for the
      full column. 15 s without `ready` abandons the same way.
    - ⚠️ **A late frame is half a vsync past the vsyncs a 60 fps frame needs on that panel**
      (`lateThreshold`: `(k + 0.5) × P`, `k = ceil(16.7 / P)`, P the baseline's median period, with
      5 % slack so a 60 Hz panel measured at 16.6 ms is still one vsync): 25 ms on 60 Hz, 33.3 on
      75, 20.8 on 120, 24.3 on 144, 21.2 on 165, 18.75 on 240. It was max(1.5 × P, 18 ms), and
      because rAF periods snap to whole vsyncs, three vsyncs on 165 Hz (18.2 ms, 55 fps) counted as
      late: a PASS needed about 82 fps there and 72 on 144 Hz against 60 on 60 Hz, for the same GPU
      work (the review's probe: 11.5 ms of GPU failed on 165 Hz with 12 % late and passed on 60 Hz;
      it now passes on both). The line sits between two vsync multiples so jitter cannot move a
      frame across it. Where 60 fps is not a whole number of vsyncs it lets slower frames through
      (two vsyncs on 75 Hz are 37.5 fps), which is what the 50 fps on-time pace is for. On-time
      frames only, so one 600 ms main-thread hitch is one late frame and not a 48 fps mean.
    - **The entry factor of 3** is arithmetic (1.5² = 2.25× the pixels, plus GTAO and the physical
      twins, plus the 4096 map) checked against one GPU: on an RTX 4070 Ti SUPER (offscreen
      harness, 1922 × 1081, two cameras) Ultra measured 0.50 to 0.61 ms GPU p50 and 1.59 to
      1.88 ms p95, Extreme 2.41 to 2.63 ms p50 and 2.59 to 2.85 ms p95; CPU p95 2.9 to 3.4 ms
      against 4.3 to 5.2 ms. That is 4.3 to 4.8× on the median and 1.4 to 1.8× on the p95: on that
      fast part a few fixed-cost frames set Ultra's p95. So 3 is STRICT against the p95 ratio that
      part showed and LENIENT against the fill ratio. It matters near the line, on a part slow
      enough for fill to dominate both columns, where the p95 ratio tends toward the median one:
      there 3 lets through a trial that may fail, which costs 3 s once per GPU and size. The
      measured part clears the gate 2.5× over (1.88 ms against 4.67).
    - **The verdict is stored per GPU and per size**: `extremeTrial: { gpu, pass, periodMs, mp }` in
      the graphics blob, coerced field by field (`coerceExtremeTrial`). `mp` is the megapixels the
      EXTREME column draws at the canvas's size when the verdict is written (the scene's
      `extremeMp`: 150 % under the 12.4 MP budget). A PASS answers for a canvas up to 1.3× that, a
      FAIL for one down to 1 / 1.3 (`TRIAL_SIZE_SLACK`, `verdictStands`); outside that Auto
      measures again. Without it a PASS measured in a 1080p window (about 4.7 MP) was reused on a
      1440p or 4K one (8.3 MP, 1.8× the pixels). A FAIL at about this size is not retried until
      "Reset to Auto"; a verdict for another renderer string is ignored, so a new GPU trials; a
      PASS starts the next page on Extreme (`applyFirstGuess`, which cannot see the canvas), and
      the warm-up sends a canvas outside the PASS back to Ultra ("Measuring Extreme again at this
      window size."). One slot: the last trial wins. A stored Auto on Extreme without a PASS (a
      tab closed mid-trial) reads back as Auto on Ultra, and a scene disposed mid-trial puts Ultra
      back itself. A pre-trial build ignores the field and drops it if it writes the blob, which
      costs one more trial. `setGraphicsPreset('auto')` keeps Extreme only with a stored PASS;
      whether it is THIS GPU's is checked at the governor's first check.
    - ⚠️ **The Extreme guard watches an AUTO Extreme only.** It sits beside the 25 ms CPU slip and
      shares its "once": each quarter second between checks is bad with GPU p95 over 20 ms or more
      than 25 % late; bad quarters back to back for 3 s, counted from the start of the first,
      lower to Ultra, still Auto, and store a FAIL. Quarter seconds, not a rolling window, because
      a rolling window holds a one-second hiccup for its whole length. A context loss on Auto
      Extreme stores a FAIL too (`contextLossTrial`, with the size). It briefly watched a
      hand-picked Extreme as well, and the review measured it lowering one at about 45 fps (22 ms
      GPU p95, or 16.7 / 33.3 alternating) and writing a named Ultra over the player's pick, where
      the base build kept Extreme. A hand pick keeps what it always had, the CPU slip; whether a
      hand pick should be guarded is the owner's call.
    - ⚠️ **The guard's late line follows the pace the session is drawn at** (the 5th-percentile
      period, when that is slower than the stored one), capped at 40 ms (`PACE_FLOOR_MAX_MS`). The
      capture harness paints at 30 fps and lowered Extreme in 3 s without it. Chrome's energy saver
      and Safari's low power mode cap rAF at 30 the same way, and a PASS must not turn into a FAIL
      on battery. The cap is there because a 2 fps Extreme otherwise set its own late line at 3 s
      and was never lowered. The cost: an Extreme the GPU holds at a steady 25 to 30 fps is not
      caught by the late count, only by the GPU p95 where the GPU is timed (not on Firefox or
      Safari). The trial needs no such rule: a 30 fps session fails the 18 ms entry gate and
      stores nothing.
    - ⚠️ **`scene/renderGpuTimer.ts` FLUSHES AFTER `endQuery`.** Without it the end of the query
      waited in the command buffer until the browser's next flush, a frame later, and one query
      around the frame read 29.9 ms p50 on Ultra in the harness: the period, not the work. With
      the flush it reads 0.61 ms, which matches timing each draw on its own (scene pass 0.58,
      blit 0.02). It was found because it lowered a hand-picked Extreme (GPU p95 30 > 20). The
      timer is `EXT_disjoint_timer_query_webgl2` (desktop Chromium; Firefox and Safari run on late
      frames alone): four queries in a ring, read from the next frame on, `GPU_DISJOINT_EXT`
      drops what is in flight, a lost context makes every call a no-op, nothing is allocated per
      frame. The scene creates it the first frame the governor reads GPU time (`wantsGpu`: the
      Ultra baseline, the trial, the guard on an Auto Extreme) and opens a query only on those
      frames, so Low to High, a hand pick and a fixed-tier scene never create one.
    - **Seen end to end** in the harness on that GPU: at 60 fps paint, `?gfx=auto` trialled and
      passed for real ("Extreme (auto, 2.7 ms GPU p95, 0% of frames late)", period 16.6 ms); at
      30 fps paint it did not enter and stored nothing. `&trial=pass|fail` swaps in a fake-clock
      governor so both verdicts run through the real scene's tier switch and chunk loads.
    - **Who reaches it, and how fast.** The warm-up climbs one step per 3D scene and every page
      load re-applies the first guess, so a device guessed low climbs again each page: Safari on
      an Apple Silicon Mac ("Apple GPU", no `deviceMemory`, DPR 2) guesses Low and first baselines
      Ultra in its third 3D scene of a page. Keeping the last warm-up tier per GPU would fix that;
      not done.
    - **UI**: the preset row's hint names the column Auto is on ("on Ultra"), and the copy says
      Auto moves to Extreme only after timing it on this GPU, and that a failed Extreme stays on
      Ultra until Reset to Auto.
  - ⚠️ **HIGH AND UP DRAW AT LEAST THE PANEL'S OWN PIXELS (owner, 2026-10-11: "Every straight line,
    in the field especially, is zigzaggy"; shown three crops, they picked the stair-stepped edges,
    not the CAD tile teeth, wall notches or hive tray tabs).** The owner's display runs at DPR ~2.
    `GFX_PIXEL_BUDGET` was 2.2 / 4.0 / 8.3 MP for High / Ultra / Extreme, sized for DPR 1, so at
    1920 × 1080 CSS on a 2× panel High drew at a ratio of 1.03 and Ultra at 1.39 and the browser
    stretched the frame 1.94× / 1.44×: every MSAA edge became 2-pixel stairs. Now 3.7 / 8.3 / 12.4:
    Ultra is native on any 4K panel, High native to 2560 × 1440 at DPR 1 (1.34 on a 2× 1080p
    window), Extreme keeps its full 150 % to 1440p and 1.22× per axis past native on 4K. Extreme
    is NOT 2 × 4K: the 4× half-float MSAA colour + depth + resolve is ~56 bytes a pixel, so
    16.6 MP would be ~0.9 GB before the post chain. Low and Medium are unchanged. A lost context
    while drawing past a column's OLD pixel count steps one column down (`GFX_LOSS_SAFE_PX`,
    `contextLossTier(g, backbufferPx)`), so Ultra on a 4K panel cannot loop into 2D. The RENDER
    lane's `hidpiBudgetChecks` pins the ratios and the loss rule.
    - ⚠️ **PLAIN OFFSCREEN ELECTRON NEVER SHOWS THIS.** Inside an offscreen window
      `window.devicePixelRatio` is 1 whatever `force-device-scale-factor` says, so every capture
      drew at ratio 1 and looked fine. `webContents.enableDeviceEmulation({ deviceScaleFactor: 2,
      ... })` is what makes the PAGE see 2.
    - The other cause, the MSAA resolve averaging HDR, was left open here and is fixed by the
      next block.
  - ⚠️ **EDGES RESOLVE IN DISPLAY LIGHT, AND EVERY COLUMN MULTISAMPLES (owner, 2026-11-04: "too
    many zigzag weird anti-aliasing lines. I asked you to fix this before but nothing changed").**
    Measured before anything changed, by `scripts/aa-probe` (`npm run aaprobe`): eight fixed views
    through the real scene (driver, chase, a long lens grazing the tape, a hive against the hall,
    a robot close up, Home, Play's setup, and a sideways dolly for motion), each compared with the
    same frame drawn 6×6 per device pixel, tone-mapped PER SAMPLE and averaged in display light.
    The score is the mean 8-bit luma error on edge pixels. On a canvas drawn below the panel's
    pixels it splits into the stair-steps (against that reference resolved at the render
    resolution and stretched the way the browser stretches it) and the softness of the pixel
    count, which no antialiasing gives back. A class map attributes each edge to the surface in
    front. Causes, as measured on an RTX 4070 Ti SUPER (driver view; DPR 1 / DPR 2):
    - **REAL — THE MSAA RESOLVE AVERAGED HDR.** Tone mapping was in the blit, so a dark rail half
      over a lit white panel resolved to nearly the panel and kept a hard step (the RENDER lane
      pins the arithmetic: 0.08 of the step taken, against 0.29 in display light). Fixed by
      `scene/renderSplitPass.ts`, every multisampled target: (1) the opaque scene with tone mapping
      in the materials (the target flagged the way three flags an XR target, the one switch three
      reads), so the resolve averages display light, the transparent materials muted but still
      casting; (2) a full-screen quad writes ACES⁻¹ of that resolve back into every sample (no
      depth write, so step 1's per-sample depth stays); (3) the clear panels, blobs and reticle,
      multisampled, blended in linear HDR over it and depth-tested per sample; one more resolve.
      Glass composes per sample by the fixed-function blender, so stacked panels are exact and
      keep MSAA on their own outlines. High, DPR 1: 4.08 → 3.71; robot silhouettes visibly stepped
      (> 24 levels) 6.0 % → 1.8 %, floor edges 3.5 % → 1.2 %, glass edges unchanged (4.6), and no
      white dots on hive rims or skins (checked in crops). It relies on three keeping a
      multisampled target's samples and depth after a resolve (it invalidates only on Oculus
      Browser, where step 2 rewrites every sample anyway); the lane pins both behaviours.
      - ⚠️ **NOT ON A MULTISAMPLED RENDER-TO-TEXTURE TARGET (`canSplit`).** Where the browser offers
        `WEBGL_multisampled_render_to_texture` (Android Chrome on Mali and Adreno, the Quest
        browser's 2D page), three attaches the target's texture straight to the framebuffer and the
        driver resolves on tile: no samples survive the pass and step 2 would read the texture it
        draws into, a feedback loop every frame. Those devices draw the old single pass (their MSAA
        still resolves in HDR). `canSplit` is three's own `useMultisampledRTT` test, inverted, and
        the warm-up asks it too; the lane checks it against a stubbed extension, because desktop
        browsers never offer the extension and the probe cannot see this path.
      - **Every transparent DRAWABLE goes late, not meshes alone.** The shot path is a `THREE.Line`
        ordered above the reach collar (10 over 9); left in step 1 it drew under it.
      - **Post sees HDR capped at the curve's clip.** A pixel ACES clips on every channel decodes to
        about 15.4 / exposure raw (the curve's 1.0 point, 25.7 × 0.6), so anything brighter reaches
        bloom capped there. Measured with bloom on (Ultra and Extreme; gym, arena, night; driver,
        hive, Home, dolly): no pixel reached it, and bloom drew from at most 0.007 % of pixels. Its
        threshold is 3.0 after exposure and the boosted lamps reach about 4–8.
    - **REAL — LOW HAD NO ANTIALIASING AT ALL**, on the column that draws about half the panel's
      pixels per axis, which the browser then stretches 1.9× (DPR 1) or 3.7× (DPR 2): every
      unsmoothed step became a 2–4 pixel stair. Low is MSAA 2x now (`GFX_MOVED_DEFAULTS` moves a
      stored Low once, revision 3): stair error 15.7 → 9.5 at DPR 1; 4x reached only 8.6. Its
      score against the crisp reference rises (16.9 → 19.6 over the eight views): a smooth edge
      stretched 1.9× is wider than a hard one, and the stairs are what was reported. Low's clear
      panels now blend in HDR like every other column's (it drew straight to the canvas before).
    - **REAL — MEDIUM'S 2 SAMPLES.** Two samples give three coverage levels, and with the display
      resolve Medium moved 3 % at DPR 1 and not at all at DPR 2. Medium is MSAA 4x now (moved
      once like Low): −11 % and −5 %, for 29 MB more at its 1.2 MP.
    - **REAL — THE ROBOT CARDS AT LOW.** `capture()` sized a card through the tier's render scale,
      so Low drew a 192-px card at 144 and stretched it. A card now draws at no fewer pixels than
      its own (`syncSize(1)`). Cards were already resolved in display light: the preview canvas
      has the context's own MSAA and tone-maps per fragment.
    - **REAL, BUT NOT ALIASING — FEWER PIXELS THAN THE PANEL.** Low, Medium, and High on a 2× panel
      are soft (10–24 levels of softness, the larger half of their score). That is the pixel budget
      those columns trade for frame rate; left as it is.
    - **NOT CAUSES.** Shadow maps: the frame against one with 4× the texels (same blur in inches)
      differs by 0.03–1.2 levels on the floor's shadow edges, because the VSM blur covers the
      texels. Texture minification: floor interior edges 0.7 at High. Z-fighting and specular
      sparkle: in motion, off the edges, 0.21 levels of frame-to-frame change the reference lacks,
      0.16 % of those pixels past 16 levels.
    - **REJECTED, MEASURED.** FXAA after the tone curve: it thins the field's 2-pixel rails and
      tape (High 4.08 → 7.4, structure edges stepped 4.4 % → 15.4 %; Low 18.6 → 21.5 even as its
      stairs fell). Tone mapping in the materials alone: right for opaque edges, but the clear
      panels then blend in display space and change look (glass edges 4.6 → 18.2). Clear panels
      drawn single-sample after the resolve: aliased outlines on every hive skin. `gfx/edge-aa`
      (2026-10-11): white dots where clear layers cross. TAA: not tried; fast robots ghost, and
      nothing here writes motion vectors. Raising Low and Medium's budgets: that is the trade
      those columns exist to make.
    - **RESULT, the eight views' mean (stair error; old → new):** Low 13.8 → 8.5 (DPR 1) and
      15.3 → 10.5 (DPR 2); Medium 6.8 → 6.1 and 9.5 → 9.1; High 4.18 → 3.76 and 7.4 → 6.8;
      Ultra 4.19 → 3.78 and 4.08 → 3.69. Share of edge pixels off by a visible step: Low 16 % →
      6 %, Ultra 3.0 % → 2.3 %.
    - **COST, same GPU, GPU time per frame (old → new):** DPR 2: Medium 0.25 → 0.30 ms, High
      0.83 → 0.92, Ultra 1.48 → 1.71, Extreme 5.16 → 5.59; DPR 1: High and Ultra 0.57 → 0.61,
      Extreme 2.53 → 2.66; Low, now multisampled, 0.04 → 0.09. At Ultra's 4K the decode is 0.19 ms
      and the second resolve most of the rest. Resolving DEPTH on every resolve was 0.18 ms that
      nothing read (`resolveDepthBuffer: false` on the scene target now). A transparent mesh that
      neither casts nor receives is left out of the opaque half rather than muted; muting the rest
      costs 0.02 ms. CPU: one more `render` call, +0.1 to
      0.3 ms, with the world matrices not walked twice. Memory: nothing new on High and up; Low's
      first target is 18 MB (32 bytes a pixel at 0.6 MP), Medium's 4x is 29 MB more.
    - ⚠️ **AT DPR 2, AN OFFSCREEN CAPTURE RESAMPLES EVEN A NATIVE CANVAS.** Under device emulation
      `capturePage` scored a 3840 × 2160 Ultra frame 14 where the same pixels at DPR 1 scored 3.3.
      The probe reads the canvas back and stretches a below-native one with the compositor's own
      bilinear filter (it matches the real capture at DPR 1 to 0.06 levels).
    - ⚠️ **THE WARM-UP COMPILES WHAT THE FRAME DRAWS.** Programs are keyed on tone mapping and the
      output colour space, which depend on what is bound. `warmShaders` compiled against the canvas,
      so a multisampled column linked variants it never drew and compiled its real ones on the
      first frame. It now compiles with the target flagged (the opaque half), then the late objects
      alone (three's `compile` ignores layers, so handing it the scene would link every opaque
      material twice).
    - **LOCKED IN.** `npm run aaprobe -- --record` (about 25 minutes, offscreen, muted) writes
      `scripts/aa-probe/baseline.json` with the AA pipeline's fingerprint (`fingerprint.ts`: each
      column's samples, render scale and budget, the decode shader, the tone-curve constants), and
      only if every key view is under `ceilings.json` (the level this fix reached × 1.04 + 0.1).
      The RENDER lane fails when the fingerprint no longer matches, when a recorded view is over its
      ceiling, or when a tier's mean is not below its pre-fix mean, and it checks the decode against
      three's own curve at every venue's exposure.
  - **PHYSICAL MATERIALS (2026-09-27) is a lazy chunk, reached from exactly two places.**
    `scene/renderSurfaces.ts` (+ its `renderSurface*.ts` helpers) is imported only as
    `import('./renderSurfaces')`, from `renderScene.ts` and `renderPreview.ts`. Standard mode is
    pixel-identical whether the chunk ever loaded: every change is a TWIN swapped onto a mesh, no
    base material is ever written, and a twin's own `dispose()` is a no-op (only the kit's
    `releaseTwin` frees one, so a rebuild elsewhere can't recompile it out from under another
    robot). `graphics/finishes.ts` is the source of truth — plain numbers, no `three` import, no
    colour where colour carries meaning (alliance, elements, chassis fill, `TILE_MAT`, a HUD
    contrast pin).
    - **The room probe** is a `CubeCamera` (36 in above the field centre, `VENUE_OVERHEAD_LAYER`
      included) box-projected to the venue's own room, cube size matched to the dome's. It
      recaptures only when the environment resolves, the venue rebuilds, or the mode turns on —
      never per frame — and is raised/lowered around the match's own scene pass only, because the
      twins are shared with the builder preview's GL context. Diffuse irradiance stays on the
      dome; only the specular reflection moves to the probe.
    - **The probe's exposure gain is metals only** (`metalness === 1`), clamped to [1, 2.5]: the
      drawn room is dimmer than the light the scene is actually lit by, so an un-gained probe
      reads bronze on aluminium. The 2.5 ceiling is a legibility call, not physics — the same gain
      would wash a light dielectric toward clipping. The gain also WHITE-BALANCES (`probeGains`'
      tint, per channel, clamped, luminance 1): it adds the rig's hemisphere light, and in the
      halls that light is white while the drawn room is warm, so without the tint aluminium came
      out cream beside the white front bar (school hall ×0.89/1.01/1.25, gym ×0.84/1.01/1.37). A
      half already brighter than its lighting keeps its own energy and colour.
    - **`reflections` now does something in physical mode** (`bbSpecIbl` scales a twin's IBL
      specular). In standard mode it stays a no-op: `envMapIntensity` is read only when a
      material sets `envMap`, and none does (pre-existing, left).
    - **Clear panels get true two-surface Fresnel** instead of the dead `×6.667` restore (a no-op
      in three 0.186, same cause as the `reflections` no-op above), and lose their shadows — cast
      AND receive — in physical mode only; standard mode keeps the old glass-casts-a-shadow bug.
    - **The builder preview gets the same robot twins, with no room probe** — the one allowed
      material difference from the match, because the preview has no venue to capture.
    - Known gaps, left for the owner: glass still casts a shadow in STANDARD mode; the
      `reflections` no-op in standard mode; the robot decal's colour-space bug is fixed in
      physical mode only; the two tape reds (GLB `#ff0000` vs the patch's `#e02020`) are both
      kept; the elements' small emissive (pollen 0.12, nectar 0.05) is unruled; the mecanum side
      plates are drawn bare steel where the real part is yellow-coated.
  - ⚠️ **THE SCORING ELEMENTS ARE THE REAL PERFORATED CAD SOLID ON HIGH AND ULTRA** (owner,
    2026-09-21: "For higher graphics settings, model the balls accurately with the holes.
    Consider grabbing the actual accurate cad"). `public/models/biobuzz/elements.glb` is a REAL
    EXTRACTION from the SAME sha-pinned field STEP, not a model by eye: `convert.py` drops the
    staged POLLEN/NECTAR (`RE_ELEMENT`) because they are not field STRUCTURE, and
    `scripts/field-cad/elements.py` + `elements.mjs` (`npm run element-cad`) pull the two solids
    out of the same zip. Each is an outer sphere, an inner sphere and **26 radial bores** in a
    1/4/8/8/4/1 latitude stack — POLLEN r **1.400** in, wall 0.070, bores ⌀0.440, 2,286 tris;
    NECTAR r **1.810**, wall 0.085, bores ⌀0.635, 2,542 tris. The README beside the asset carries
    the full table, the licence note (same zip, same terms, same 2026-09-17 decision) and why
    there is no `simplify` pass.
    - ⚠️ **`BB_NECTAR_R` AND THE CAD DISAGREE BY 0.010 in AND THE CONSTANT WAS NOT MOVED.** The
      CAD is authoritative for dimensions (2026-09-18) but that radius is the sphere Rapier
      solves and the number every flower/hive/intake tolerance was measured against, so it is a
      SIM decision, not a renderer's. The drawn NECTAR is 0.55 % wide until somebody rules; the
      delta is in `elements-measurements.json` and PINNED by the RENDER lane so it cannot grow
      unnoticed. POLLEN agrees exactly.
    - ⚠️ **THE WINDING IS THE WHOLE ASSET.** A holed ball is looked THROUGH, so its inner sphere
      and its 26 bore walls face the camera through the near-side holes. `elements.py` applies
      each CAD face's own `TopAbs_REVERSED` orientation before emitting a triangle — which
      `convert.py` does not, and which is the root of the field GLB's own mixed-winding trouble —
      so every triangle faces away from the material and ONE single-sided material renders the
      shell correctly from both sides. No `DoubleSide` anywhere: it would double the shadow pass
      and light the cavity's far wall as an outer surface.
    - ⚠️ **`geometry.applyMatrix4` IS THE WRONG WAY TO BAKE A `meshopt` ASSET.** POSITION arrives
      as a NORMALIZED `Int16Array` (`KHR_mesh_quantization`) with the scale on the node, and
      `applyMatrix4` writes transformed floats straight back into that Int16 array. Measured on
      this asset, the obvious spelling turned two clean shells at r 1.33/1.40 into a smear of
      radii from 0.60 to 1.40. `renderElementsGlb.ts` reads through `getX/getY/getZ`.
    - **The gate is `elementDetail`, a row of its own, and NOT `meshDetail`** — that one is
      already `high` on Medium (it is `low` on Low alone), and 100 perforated balls plus 100 more
      shadow casters is exactly what the Medium column exists to avoid. Sphere / sphere / CAD /
      CAD, applied LIVE, and the fixed-High replay export (§4.7) inherits the CAD ball with no
      branch of its own. The cheap `SphereGeometry` is built FIRST and always: it stands while
      the 22 KB fetch is in flight and forever if it fails (one `console.warn`, the same shape as
      `buildBiobuzzField`'s fallback), and `createBiobuzzScene` pre-warms the asset alongside
      `field.glb` so an export never draws a sphere on its first frame. MEASURED with all 56
      elements loose and in frame (`scratch/ballperf.cjs`): **9,408** element triangles on Low
      and on High-with-spheres against **132,112** on High-with-CAD, inside a scene total of
      137,510 / 337,714 / 462,098 — and on High/Ultra the sun's depth pass submits the element
      half again. The CPU side of the per-frame loop (the roll integrator and the instance
      writes, GL-free, `scratch/ballcpu.mts`) is **0.0071 ms/frame** for 56 rolling balls,
      0.0048 with `effects: 'minimal'`. No wall-clock GPU frame time is quoted: offscreen
      Electron has no timer-query extension and composites on the CPU at a capped rate, so any
      number taken there would describe the capture harness.
  - ⚠️ **AND THE ELEMENT MESHES ARE `frustumCulled = false`, WHICH IS A BUG FIX, NOT A
    SHORTCUT.** Three computes an `InstancedMesh`'s bounding sphere ONCE, lazily, from whatever
    the instance matrices held at that moment, and `instanceMatrix.needsUpdate` does not
    invalidate it. Every hidden instance is `makeScale(0,0,0)` AT THE ORIGIN, so the NECTAR mesh
    — 16 balls, all of them off-field `stock` at the start of a match — took a bounding sphere at
    the centre of the field and was then culled outright by any camera aimed away from it.
    MEASURED on the scene-preview page: a NECTAR dropped on the tiles at (15, −40) cast a shadow
    and drew NOTHING, because the shadow pass culls against the sun's own field-wide frustum and
    was unaffected — which is what makes this read as a material bug rather than a culling one.
    Nothing is bought back by fixing the sphere instead: two draw calls whose instances are
    scattered over a 141-in field are inside the frustum on essentially every frame.
  - **And each `InstancedMesh` now draws its LIVE count, not `CAP`.** Free at 176 triangles of
    sphere; not free at 2,286 of perforated CAD, where a match's 16 NECTAR against a cap of 56
    meant three quarters of the heavier mesh was zero-scale degenerates going through the vertex
    shader, and through the sun's depth pass again.
  - **THE ELEMENTS ROLL, AND THE ROLL IS VISUAL-ONLY AND INTEGRATED FROM DISPLACEMENT.** A holed
    ball that slides without turning reads as wrong the instant a hole is visible, and the sim
    keeps NO orientation for an element (`Artifact` is pos/vel/z/vz — a per-tick quaternion on 56
    balls is egress nobody asked for, and none was added). `renderElements.ts` turns each ball by
    `d / r` about `up × travel`, where `d` is how far it was seen to move since the LAST DRAWN
    FRAME — displacement, not `v · SIM_DT`, because the renderer draws interpolated snapshot
    positions at a free-running rate and a velocity-times-fixed-step integration is off by
    whatever the frame-rate-to-tick-rate ratio happens to be. Four things it has to survive, each
    checked: a TELEPORT (`derive.ts` re-tagging a landed element at a cell's own position,
    `park()`, a capture) is dropped by a `MAX_ROLL_STEP_IN` (12 in) clamp — past any real travel
    at 260 in/s and far under a field-scale jump; a REWIND (`world.tick` going backwards) spins
    nothing at all, the same trigger `Engine3d` rebuilds on; a HELD, stock or PARKED ball keeps
    its orientation and its tracked position, so its release is a continuation and its hole
    pattern does not flip the tick it is parked in a cell; and the starting orientation is a hash
    of the ball's own `id`, so 40 fresh POLLEN do not show 40 copies of the same face.
  - ⚠️ **THE FOV SLIDER IS HORIZONTAL DEGREES, 60–120** (owner, 2026-09-24: "keep human fov in
    mind"). `GraphicsSettings.hfov` (was a VERTICAL `fov`, 60–90, converted once on load: the old
    default 70 maps to the new default 100, anything else to what it showed across 16:9). 120 is
    what both human eyes see together (`graphics/fov.ts`); the old vertical 90 was 150° across on
    21:9. Every camera converts it for its own screen shape (`vFovForScreen`): the driver window's
    size (below), chase, and orbit/free (15° tighter).
  - ⚠️ **THE DRIVER VIEW IS A STANDING DRIVER, FACING STRAIGHT ACROSS, THROUGH A SHIFTED LENS**
    (owner, 2026-11-04: "The driver POV is too wide and too far back. I do recognize that I said
    before to move it back, but I think it is way too far back. There HAS to be a solution that
    shows both the field and the hive contents in driver POV."). It keeps every earlier ruling: the
    close edge in frame (2026-09-18), the hive fully visible, the whole field at all times and a view
    that follows the robot (2026-09-24: the hive cut off, "extremely choppy", "the whole field should
    be visible in driver view at all times", "Not fixed driver view tho").
    - **What made it far.** The view it replaced stepped the eye back until the field fitted 80 % of
      a SYMMETRIC lens yawed toward the field centre: 89 in behind the wall at 16:9 and the default
      100° (a 68-in player), 222 on a portrait phone, the field filling 10 % of a 16:9 screen. The
      unset view raised a 62-in eye to 72 and stood 53 in back. Three things cost the distance: a
      centred lens spends half the frame on sky above the hive and, from a TOP/BOTTOM station 24 in
      off the wall's centre, on the empty side; the fit framed the 40-in COLLIDER wall (`BB3_WALL_H`),
      whose top corners stand a few feet from the eye at nearly its height, where the wall a player
      sees is 11.6 in (`WALL_H`); and 20 % of the lens was held back for turning.
    - **What it is now** (`graphics/driverEye.ts` `fitDriverShot`, `driverShotWindow`;
      `renderCameras.ts` `driverStation`, `applyShiftedLens`). The eye is the player's height at
      their station (`driverEyePoint`; unset: `DRIVER_DEFAULT_HEIGHT_IN` 68 at the station's centre,
      plus the `i`/`o` nudge), facing square to its wall, so the near wall reads level. The pitch is
      solved (5–45°) for the smallest window. The WINDOW is off-axis: the player's lens for this
      screen (across the width on landscape, the height on portrait), placed over the part of the
      image plane the field (floor and the 11.6-in wall top) and both hives (to a tipped tray's 66 in)
      occupy, with `SHOT_MARGIN` 4 % and `EYE_TURN_SLACK` 6 % to spare. The eye steps STRAIGHT BACK
      only as far as that window needs. `applyShiftedLens` turns the window into a projection through
      `setViewOffset` (an off-axis frustum is a window onto a larger centred one), composed with the
      HUD safe rect, so `GameScene.project`, culling and the labels see the shifted matrix.
    - **Measured** (1280 × 720 with a 56-px score bar, 68-in player, 100°; field share of the screen):
      16:9 89 → 44 in behind the wall, 10.5 % → 27.9 %; 16:10 89 → 41, 9.4 → 26.4 %; 21:9 91 → 64,
      13.2 → 24.5 %; 4:3 91 → 41, 7.6 → 22.3 %; portrait phone 197 → 115, 2.5 → 6.4 %. The unset view
      at 16:9: 53 → 44 in, 23.5 → 27.9 %. A taller eye stands closer (72 in: 35 in back at 16:9), but
      the eye is the player's own height, or a 68-in driver's, never raised to fit.
    - **Following** slides the WINDOW toward the robot (`driverEyeAim`'s blend of field centre and
      robot), CLAMPED so every point stays `SHOT_MARGIN` inside, and the renderer eases it
      (`EYE_FOLLOW_HALFLIFE`). ⚠️ **No step may branch on a projection test** (the 2026-09-24 chop
      was one aim when a test passed and another when it failed). Solved once per station, screen and
      lens (`shotKey`). RENDER lane, `driverShot/*` and `driverEye/screens|venue`: 0 of 8,100
      frames lose a field corner or a hive opening across every station, height, screen and lens; an
      inch nearer never holds the field; through the real camera every point lands in the HUD safe
      rect on 16:9, 16:10, 21:9, 4:3 and both phones, and every eye stands in `grb`'s clear box.
  - ⚠️ **SOLO DRAWS THE FRAME'S MOMENT, NOT THE LAST TICK** (owner, 2026-11-04: "Driving in the chase
    POV, I noticed that the turret is either jittery or it looks like it has motion blur";
    `tickDraw.ts`). The sim steps at 60 Hz; the 3D view drew `this.world` as the last tick left it,
    so on a 144 Hz screen every robot held for two or three frames and jumped while the chase camera
    eased every frame. The turret showed it worst: it holds a WORLD bearing while the chassis turns
    under it, so it glided with the camera while the chassis it sits on stepped. `frame.alpha` was
    computed and read by nothing. Now `game.ts` captures the poses before each solo step
    (`captureTick`, only while a 3D scene is live) and hands the scene `drawAtAlpha`: every robot
    (pose, z, turret yaws and hood pitches), every loose element and both trays, `alpha` of the way
    from the previous tick. All of them, or a pushed POLLEN is drawn a fraction of a tick off the
    chassis (the netcode "same moment" rule). A carried element, a 24-in or 1-rad jump, a world it
    did not capture and alpha 1 are drawn as they are. Cost: up to one tick of display latency.
    ⚠️ **`world.time` is NOT lerped**: a stamp taken on the newest tick would then lie in the drawn
    future, and `bbRampSwingProgress` reads a negative elapsed time as settled, flashing a ramp to
    its far end for a frame on every toggle. So wheel and roller spin, the ramp swing, the dump arm
    and the Box Tube's ease still advance per tick; they move only while they animate, on a chassis
    that now glides. Measured through the real chase camera at 144 Hz (RENDER, "turret draw:"):
    the muzzle-to-chassis jerk on screen p50 3.2 → 0.05 px/frame² at 1920 × 1080. The networked
    half is `docs/area/netcode.md`, "A TURRET IS DRAWN ON ITS CHASSIS'S CLOCK".
  - ⚠️ **THE INTAKE ROLLERS TURN BACKWARDS WHILE THE ROBOT EJECTS** (`scene/renderIntakeDir.ts`, 2026-12-03). The scene reads
    no command and `RobotState` has no reverse flag. An eject stamps `lastIntakeAt` and takes one element off the hopper; a
    capture stamps it and adds one; a launch takes one off and stamps `lastFireAt` only. So a `lastIntakeAt` that moved
    while the hopper shrank with no launch since the last frame is an eject (a `reverse` sorter's `sortRev` window is read
    as it is). That needs the last frame's values, held per robot on its `RobotEntry`, and is exact when the frames are at
    most `BB_REVERSE_PERIOD_S` apart. Anything it cannot tell is drawn as intake: a robot's first frame, a longer or
    backwards span (a stalled tab, a scrub, a replay seek), a launch in the same span, a sorter holding an element. A reverse
    is drawn for `REVERSE_HOLD_S` (0.4 s) after the stamp, the same window the scene runs an intake for, so the rollers stop
    turning backwards and never flip to forward on the way out; with an empty hopper the sim ejects nothing and the rollers
    go back to intake. Every other write that lowers the hopper is excluded by
    its own mark: a launch moves `lastFireAt`; a Box Tube placement (`placeInFlower` 2D, `flowerPlace3d` 3D, both through
    `takeHeld`) stamps nothing but raises the count of `element` `flower:i` balls (`flowerPlacedCount`, read once per
    frame), and a span where that count rose is never an eject; a sorter's own eject is `sorterBusy` or `sortRev`.
    A tube count that rose from someone else's placement in the span also reads as intake, the safe side. The tutorial's
    staging drop and the scene resets write the hopper in set-up only. The standard hub, the transfer roller, the side rollers and
    an import's `roller` (and a `spin` driven by `intake`) take the sign; wheels, flywheels and turrets do not.
    Directions, measured live: every roller sits above the element except the upright side rollers. A
    roller above the element draws it in with its underside moving rearward; an upright one with its inner
    face moving rearward. The roller's `phase` runs down at intake for that reason.
  - ⚠️ **A DRIVE WHEEL TURNS AT ITS OWN TREAD'S SPEED, FORWARD POSITIVE** (`scene/renderWheelRoll.ts`, 2026-12-03). The roll
    was `rotation.y -= v/r` for every wheel: backwards (a three.js positive `rotation.y` moves the top toward +x, the way a
    wheel rolls forward), and the same for all of them, so a strafe or a spin turn turned nothing. Each wheel now carries a
    `WheelMount` (place on the chassis, tread angle, a mecanum's hand and roller angle, a swerve pod's corner) and turns at
    `p · t - hand (p · s) cot α`, `p` being the chassis point's velocity at the axle. Measured on the built nodes in world
    coordinates (RENDER, "wheels/"): the lowest rim point is at rest along the wheel's grip when the robot drives, strafes or
    spins, for all five drivetrains; before, it moved at twice the ground speed when driving forward. The sign was written
    with the wheels (2026-09-21, no derivation in the commit).
  - ⚠️ **MSAA is a render target this scene owns, not the canvas's `antialias`.** The context is
    created with `antialias: false` always: WebGL cannot be asked for a particular sample count
    on the default framebuffer and the attribute is fixed for the life of the context, so that
    is the only way "2x" and a live change are both possible. The target is half-float, and the
    BLIT is where tone mapping and the sRGB conversion happen — but a multisampled target's
    opaque half is tone-mapped per sample first and decoded back (EDGES RESOLVE IN DISPLAY LIGHT,
    above), so what the blit reads is still linear HDR.
  - ⚠️ `WebGLRenderer.setViewport`/`setScissor` take CSS pixels and multiply by the pixel ratio
    THEMSELVES. The PiP minimap passed drawing-buffer pixels once and squared the ratio — at 75 %
    render scale the whole scene drew into 56 % of the canvas, which reads as a camera bug.
  - **Environments** (plan §4.5) are TEN, listed in `graphics/environments.ts` — which
    `src/contributors.ts` DERIVES its Third-party credits from, so a fetched one cannot ship
    uncredited. Five photographed venues (2026-10-10) were retired on 2026-11-04 (below). Two were CC0 Poly Haven HDRIs fetched on demand as 1k `.hdr`, never bundled (use
    `HDRLoader`, not `RGBELoader` — renamed in three 0.186; the old name warns on every load); one
    is three's own `RoomEnvironment`; the other **eight are PAINTED** (owner, 2026-09-21: "Add more
    choices for the 3d field background") — an equirectangular canvas per id, built once and run
    through the SAME PMREM, used as `scene.background` AND as the light-gathering map. Painted and
    not photographed for three reasons: eight more HDRIs would be 13 MB the player downloads to
    look at scenery; `envLighting` is OFF on Low and Medium, so an HDRI there is "1.7 MB for a
    backdrop" and those tiers had no background picker AT ALL (they do now — `env.apply` takes the
    row as an argument and only the light-gathering half is dropped); and each painted entry
    carries its own **`rig`** (sun direction/colour/intensity, both hemisphere terms, exposure), so
    legibility is a number that can be tuned rather than whatever the photographer's afternoon
    was. `BASE_RIG` is a COPY of `renderCore.ts`'s `SCENE_*` constants — `graphics/` may not import
    `scene/` — and the RENDER lane asserts the copy value for value; the robot-builder preview
    still lights from the constants directly, so a build cannot come out two colours.
    - ⚠️ **THE SURROUND IS GEOMETRY NOW, NOT THE DOME (`scene/renderVenue.ts`, 2026-09-21).**
      The entries above still carry the background and the rig, and both still do their job — but
      a `scene.background` ALONE was the whole surround until this, and it failed three ways at
      once. Owner: “the graphic lighting environment is too basic … an actual environment instead
      of blurry lights.”
      - **No parallax.** A background texture is sampled by view DIRECTION, so it does not move
        when the camera does; orbiting slid the field across a gradient that never shifted.
      - **No horizon in frame.** Every camera here looks DOWN at the field, so most of the frame
        samples the dome's LOWER half — one gradient stop to the next — and
        `backgroundBlurriness` (0.16–0.40) then smeared the only structure a painted dome had
        (its truss bar, its silhouette teeth) into a soft band. **That band IS what the owner
        was calling the blurry lights.**
      - **No ground at all on the shipping field.** `renderField.ts`'s procedural `bb-room` was
        added by the CONSTANTS FALLBACK only — `glbFieldToHandles` never called it — so the CAD
        field hung in the clear colour with its own alliance tape running off into the void.
      `renderVenue.ts` builds four kinds (`hall`, `arena`, `studio`, `outdoor`) off a `venue` on
      each environment row, every structural part ONE `InstancedMesh` over a unit box so each
      category is one draw call, and a procedural ground texture for the scale a flat colour
      cannot give. `bb-room` is DELETED: two floors at z −0.75 would z-fight, and its 424-in
      cylinder sits inside every hall's walls.
      - ⚠️ **AN ENCLOSED VENUE MUST BE WIDER THAN THE ORBIT CAMERA'S REACH.** `workshop` was
        290 in across and the orbit camera zooms to 620, so the eye stood OUTSIDE its own
        `BackSide` shell and the walls simply vanished. `VENUE_MIN_HALF` (660) is clamped in the
        BUILDER, not trusted to the data. Going above a ceiling degrades to a cutaway, but only
        because of the next rule.
      - ⚠️ **NOTHING IT BUILDS MAY STAND BETWEEN AN IN-MATCH EYE AND THE PLAY (2026-11-01).** "A
        cutaway that needs no guard" was measured wrong: the orbit wheeled out at its DEFAULT
        elevation stands at z 353, above the practice room's 288-in ceiling (the Low/Medium
        default), and looked at the field through the lighting grid; the arena's centre truss beam
        covered it whole; a free cam pitched down in the 200-in workshop crossed it with two beams;
        a softbox hid a quarter of it in the studios. Three rules, `renderVenue.ts`:
        - **An eye above the rig leaves it out** (`syncVenueRigLayer`, per frame, for the camera
          being drawn): above `RIG_CLEAR_IN` under the lowest part on `VENUE_OVERHEAD_LAYER`
          (`userData.rigBottomZ`), the layer is off, as it always was for the overhead and the
          minimap. The `BackSide` shell is then a clean cutaway. No hold, so the workshop's
          default orbit (z 157 under a 162-in rig) frames as before.
        - **The orbit and free eyes stop in front of the stands** (`venueCameraRoom`, through the
          `BbCameras.setRoom`): the gym's front riser is 464 in
          out and the arena's 544, inside the 620-in orbit, and low along y the eye stood among
          the crowd. Held `STANDS_MARGIN_IN` in front of it, on y only; null where no stands are
          built (Low, halls without seating, outdoors), and the default framings are untouched.
        - **The night masts stand past every camera's reach** (`MAST_AT` 480, was 210): wheeled
          out on a diagonal the orbit looked through a pole and its lit head. A sight line from an
          eye inside the 620-in circle to the field stays inside it, so a mast whose nearest part
          is 649 in out can never be in front of the field.
        The RENDER lane's `venueSightChecks` tests every instanced part of every venue, High and
        Low, against the sight lines from 505 eyes each to the field's corners, hive tops and
        alliance areas: 0 hits; with the rig rule and the stands hold off, 182 in the practice
        room, a studio and the gym alone.
      - ⚠️ **`color` × `map` MULTIPLY.** The ground was handed `spec.floor` as BOTH tint and
        texture, so it rendered its own albedo squared and the practice room came out near
        black. White-tinted now, and pinned.
      - Tiering reads the existing `meshDetail` + preset column (`bbVenueDetail`, no new
        setting). Only **Low** takes the cut — Medium is where the void looked worst, because
        `envLighting` is off there and the dome was not even lighting anything.
      - Cost: scene +1.86 KB gz, **zero new asset bytes** (the ground texture is a 128×128 canvas
        painted at runtime), worst case 7 draws and 5,762 triangles against High scene totals of
        337k–462k. ~126 checks in the RENDER lane build it for real and measure it.
      - OPEN: `monochrome-studio` still downloads 1.6 MB of HDRI that buys only IBL and
        reflections, since the geometry hides the photograph.
    - ⚠️ **THE FIVE PHOTOGRAPHED VENUES (2026-10-10) ARE RETIRED (2026-11-04)**: see NO PHOTOGRAPH IS
      PROJECTED ONTO GEOMETRY at the top of this guide. Their rules (lens heights, the derive's
      encoding, de-gloss, the layered room, keep-out, the floor tile) went with them; the history is in
      `docs/handoff-archive.md` and git.
    - ⚠️ **AN ENVIRONMENT MAP IS SAMPLED IN THREE'S y-UP FRAME AND THIS SCENE IS z-UP.** Every
      camera here sets `up = (0,0,1)`, but an environment map is not in the scene graph:
      `textureCubeUV` takes a world direction and three's equirect convention is +y = zenith, so an
      unrotated dome lies on its SIDE — ceiling toward the rear wall, floor toward the audience.
      Invisible while the only maps were a near-symmetric hall and a white studio; glaring the
      moment a dome has a horizon (the first sunset build painted the sky underfoot, measured).
      `scene.backgroundRotation`/`environmentRotation` fix it for EVERY id, HDRIs included. ⚠️ The
      sign is **`+π/2`**, not the `−π/2` the arithmetic gives: `WebGLRenderer` negates all three
      Euler components before handing the matrix to the shader.
    - ⚠️ **A GRAZING KEY LIGHT BLACKS THE MAT OUT, AND AMBIENT WILL NOT BUY IT BACK.** `sunset`
      first shipped with a 15° sun and MEASURED a rendered mat luminance of **0.0018**, against
      0.046 for `school-hall` and 0.097 for the room — no tile grid, no element shadows, no
      shot-path line. A 15° key lands `cos(15°) = 0.25` of itself on a horizontal floor and the
      perimeter walls shadow the first 40 in of every edge. Raising the fill does NOT fix it:
      hemisphere 1.15 → 2.6 → 3.2 moved the mat only 0.0018 → 0.0102 → 0.0110, because the floor's
      albedo is dark and ambient is a small share of it. The key's ANGLE was the whole variable;
      the rig sits at 40° and the RENDER lane holds every environment to **25° minimum**. Measured
      mat band across the eleven: 0.011 (`sunset`, warm-cast) … 0.097 (`room`), with every element
      at 7.1–12.9:1 against its own mat.
  - **The view key `t` is armed by `InputManager.attach`/`detach`** (`graphics/viewKey.ts`,
    reference-counted). It CANNOT live in the scene: the listener dies with the scene, so from
    the 2D map there is nothing left to press. It is not a `KeyAction` — it changes which
    renderer is mounted, not the robot.
  - **THE FREE CAMERA AND ITS CAD PRESETS** (owner, 2026-09-21). `graphics/freeCam.ts` is the whole
    model — a `FreeCamState` (yaw/pitch/dist plus a look-at point ON THE FLOOR), the clamps, the
    reset framing, the mapping tables and the pure gesture math — and it is DOM-free, `three`-free
    and engine-trig-free like everything else under `graphics/`; `scene/renderCameras.ts` owns the
    `PerspectiveCamera`, the easing and the one `Math.exp` the dolly needs, and `renderScene.ts`
    owns the listeners. Per device, ONE storage key (`FREE_CAM_NAV_KEY`), coerced field by field.
    - ⚠️ **ORBIT DRAGS THE FIELD; IT DOES NOT FLY THE CAMERA** (owner, 2026-09-21: "Onshape orbit
      is right drag but it is reversed"). The first version added `+dx·rate` to `yaw` — and
      `d(eye)/d(yaw)` is exactly the camera's screen-RIGHT vector, so the EYE followed the cursor
      and the field swung the other way from every CAD package and from this app's OWN spectator
      orbit camera, whose `orbitDrag` has always done `orbitYaw -= dx`. The PITCH axis was already
      right and is not flipped: pulling down rolls the field's top toward you, i.e. the eye rises.
      PAN was already "the ground follows the cursor", which is the same gesture. No vendor
      documents either sense — see the presets doc for what they do and do not publish.
    - **The presets are `dsim · onshape · solidworks · fusion · blender · custom`**, and every row
      of every one is off the vendor's own current help page:
      **[docs/biobuzz/free-cam-presets.md](../biobuzz/free-cam-presets.md)** carries the URLs, the
      quoted wording, what each vendor does NOT state, and which packages were DROPPED for want of
      a primary source (Inventor, Creo, NX, FreeCAD, SketchUp, Tinkercad). `dsim` IS the Onshape
      mapping (owner: "DSIM default should also be very close to how the onshape one works") plus
      left-drag orbit and Shift+left pan, because left is free here and the orbit camera already
      used it. `⌘` folds into Ctrl; ALT is ignored by a preset (so Onshape's own Alt+right
      constrained rotate is an orbit here) and exact in a custom layout.
    - **The options are all in that one key**: wheel direction (preset default / forward zooms in /
      forward zooms out — the preset column is `FREE_CAM_PRESET_WHEEL`), invert orbit X, invert
      orbit Y, invert pan, three sensitivities, zoom to cursor, smoothing, and a custom layout whose
      three chords are captured like a keybind and STEAL on conflict. Rare ones sit behind the
      `.ds-fold` in Graphics ▸ View. An older stored blob (`{preset, invertZoom}`) still loads:
      `invertZoom: true` reads as `wheel: 'out'`.
    - **Zoom to cursor is exact and OFF by default.** `dollyFreeCamToward` scales the camera about
      the floor point under the cursor, which leaves that point's screen position and the view
      direction untouched by construction; `renderCameras.floorUnder` is the unprojection that
      finds the point, through the camera that was actually RENDERED and therefore through the
      `setViewOffset` window the HUD's safe rect sets. Off by default because the only vendor that
      documents the behaviour at all documents it as one you enable.
  - **THE FLOWER CONTENTS READ-OUT ON THE TOP-DOWN 3D SHOT** (owner, 2026-09-21: "for the top down
    view of the 3d render, add a separate thing (like the 2d display) that shows inside the
    flower"). A FLOWER is a 21.5-in column and its contents are the one thing a plan view cannot
    say — four discs from above are four discs whatever HEIGHT they are at, and height is the rule
    — so the 2D renderer draws a SECTION beside each one, outside the perimeter, in the camera's
    own view margin. The 3D overhead camera has the same problem plus the flower's own top plate
    between it and the column. `drawFlowerReadout.ts` puts the SAME drawing there: it recovers ONE
    affine transform from three projected floor points and calls `drawBiobuzzFlowerSections`, the
    function `drawBiobuzzField` itself calls, so the two views cannot drift from each other or
    from the scorer.
    - **An affine transform is legitimate here and nowhere else.** `drawProjectedOverlay`'s own
      header says a perspective camera is not an affine map, and it is right about driver, chase,
      orbit and free. The OVERHEAD camera is an `OrthographicCamera` straight above the origin, and
      an orthographic projection of a PLANE is affine exactly. It is CHECKED rather than assumed —
      a fourth point past `AFFINE_TOL` draws nothing — so a future overhead camera that grew a
      tilt stops drawing instead of drawing in the wrong places.
    - **Overhead only.** On every other camera the flower is seen from the side through its own
      open bores and the heights are read off the picture; four opaque cards over the tiles would
      repeat what is already there. The PiP minimap is excluded too: 120–260 px across puts a whole
      column inside about eight pixels.
    - ⚠️ **IT IS `GameModule.drawSceneOverlay`, A SLOT OF ITS OWN, NOT A THIRD ARGUMENT ON
      `drawOverlays`.** That was tried and it is a trap: `drawOverlays` is written in FIELD INCHES,
      a game that ignores an extra argument still compiles, and DECODE's ramp strips were duly
      drawn in world coordinates onto a screen-pixel transform. An optional second slot cannot do
      that. It needs one thing the overlay pass cannot derive — `GameScene.camera`, the camera the
      last frame RESOLVED to, because on an interactive scene the device's own camera preference
      wins over what the host asked for.
  - ⚠️ **`Renderer.render(…, overlayOnly)` CLEARS the whole canvas.** Right for the live view
    (the 2D canvas is a separate sheet above the WebGL one); fatal anywhere both passes share a
    canvas. The replay export draws the overlay onto a sheet of its own and composites — without
    that, every exported 3D frame is black. Measured 1920×1080: 2D 0.44 ms/frame, 3D 0.85 ms.
- **Client:** `graphics/store.ts` holds the per-device view pref (`localStorage['decodesim.view']`);
  `GameView`/`game.ts` await `initPhysics3d()` before a 3D practice (fallback to 2D with an
  event-log line) and mount the lazily imported `scene` under the 2D canvas (`overlayOnly`).
  LAZY chunks — physics ≈ 1.12 MB gz (the wasm glue plus the implementation), scene ≤ 250 KB gz,
  post effects ≈ 12 KB gz (only with AO or bloom on) — ratcheted by `npm run bundleaudit` (needs a
  build; not in `npm test`).
- ⚠️ **`sim3d/` IS LAZY, AND ONLY TWO OF ITS MODULES MAY BE IMPORTED FROM OUTSIDE IT** (done
  2026-09-18; it used to be otherwise, and the implementation sat in the main chunk). `engine.ts`
  is the LOADER — `initPhysics3d` / `physics3dReady` / `rapier3d` / `physics3dImpl` — and
  `tilt.ts` is `hiveTiltAngle` + `hiveTrayRefTheta`, pure JSON, because the 3D SCENE reads the
  tray angle on a frame where no 3D physics is loaded (a 2D-physics match in the 3D view).
  Everything else hangs off `sim3d/impl.ts`, a re-export barrel that `initPhysics3d()` alone
  imports, dynamically, beside the wasm; reach it with `physics3dImpl().<name>` after the await,
  which is how the PREDICTORS (`predict.ts`) will be wired. `sim3d/step3d.ts` is a one-line gate
  doing exactly that, so `step.ts` can dispatch without pulling a byte of physics in. Node callers
  (smoke lanes, `hive-calibrate`, `costprobe`) still import the modules directly — there is no
  bundle to protect there. The RENDER lane fails on a static import of anything else.
- **THE 3D ROBOT CREATOR (`docs/roadmap.md` item 1)** — `scene/renderPreview.ts` is a second,
  small scene in its own lazy chunk behind the scene's, and `Preview3D.tsx` (main chunk, no `three`) is the builder's
  2D/3D toggle, the `Stowed` toggle and the saved-robot thumbnails. Three rules hold it together,
  and each is asserted by the RENDER lane rather than left to a habit:
  - **ONE GENERATOR.** The preview calls `buildRobotGroup(spec, id, alliance)` — the function the
    live match calls for every robot on the field — and builds exactly one mesh of its own (the
    floor disc). The renderer, the tone mapping and the light rig come from `scene/renderCore.ts`,
    which both scenes share, because those are per-RENDERER settings and every one of them changes
    the pixels. A preview drawn a second way would be a preview that lies.
  - **ONE REBUILD KEY.** `bbSpecKey` (`specKey.ts`, NOT under `scene/`) is the build's geometry
    identity, read by the generator inside the chunk and by the thumbnail cache outside it — the
    main chunk has to key a cache on it without loading the scene chunk to ask.
  - ⚠️ **ONE DYNAMIC SPECIFIER.** `index.ts` fills TWO slots (`scene`, `previewScene`) and both
    write `import('./scene/renderScene')`; the preview comes from its `loadRobotPreview`, which imports
    `renderPreview.ts`. Two specifiers from outside would hoist three.js into a shared chunk behind two
    facades, and a facade carries none of the marker strings `bundleaudit` routes the `scene` budget by.
  The COSMETIC CHASSIS COLOUR is rendered in 3D now (fill = `chassisFill(spec.chassisColor)`,
  alliance = the silhouette line plus the sign panel, the split the 2D sprite has always made);
  it was alliance-filled and the colour was not drawn at all, so it vanished when a player pressed
  `t`. Looking at a robot close up also found the TURRET and the BOX TUBE built INSIDE the chassis
  box, `specKey` missing `drivetrain`, and a discarded group never disposed — all three were the
  MATCH's bugs and all three are fixed there.
- **IMPORTED ROBOTS IN 3D** (`docs/robot-import-plan.md` §1, 2026-10-01). Still ONE generator and
  ONE key: `buildRobotGroup` branches on `spec.imported` into the build in
  `scene/renderImportedRobot.ts`, which composes `scene/renderImported.ts`'s parts with the generator's own
  sign, intake, turret and Box Tube builders. `renderImported.ts` imports nothing from `renderRobots.ts`, so
  the dependency runs one way.
  - ⚠️ **IT IS A LAZY CHUNK** (THE SCENE'S LATE CHUNKS below): until it lands an import is drawn as nothing, and
    after three failed tries as one block, its hull to its height.
  - **With the mesh on this device** (the owner's robot, or a GLB lent to `render/importedAssets.ts`):
    the stored GLB is parsed ONCE per id by the scene's own `GLTFLoader` (`renderFieldGlb.ts`'s
    `loader()`, meshopt attached), kept as a reference-counted TEMPLATE (LRU of
    `IMPORTED_MESH_TEMPLATE_CAP`) and cloned per robot; `disposeRobotGroup` skips everything a
    template owns (`isImportShared`) and hands the reference back. The root node carries the
    importer's `STORED_MESH_TO_ROBOT` (glTF metres, +Y up, +Z front → robot inches, +z up). Every
    material's emissive is zeroed at parse (a robot part never glows), and the meshes carry NO
    `bbFamily`, so the physical-materials swap leaves them on their own PBR materials in both
    modes. On top: the two ROBOT SIGNS on the hull's flank-most edges and, for a turreted launcher,
    an AIM SIGHT (a hub and a slim rod, NOT a hoop — a floating ring read as a marker) on the same
    `turretHeads`/`turretPitches` handles `sync` already poses, built so the HUB IS THE SIM'S
    MUZZLE: yaw node at `turretLocal`, an axle node `axleX` forward at `bbImportTurretAxleZ`, the
    hub `pathR` above it, which is `bbMuzzleLocal(p, which, axleZ)` at every pitch. Nothing else
    of the generator: a second intake or turret drawn through the CAD would be a second robot.
  - **Without it** (a remote player's robot, or the parse still running): a PLACEHOLDER — each prism
    (`bands`, else the hull to `heightIn`) SOLID from 0.5 in to the deck in the chassis fill, the
    envelope above the deck as an OPEN TOWER, wheels at `importedWheels`, the front bar on the
    forward-facing hull edge(s) and the deck arrow clear of the turrets, the signs, and the
    standard intake / launcher / Box Tube where the accessors put them (so their `userData`
    handles animate with no import branch in `sync`).
  - ⚠️ **EVERY MECHANISM IS ON THE SIM'S GEOMETRY, NEVER THE BOUNDING BOX** (lane 6b, 2026-10-01).
    The intake through `bbMouths` + `bbMouthFrame` (the mouth's own `face` and lateral centre); each
    turret at its placed head, the standard assembly ridden up or down whole to
    `bbImportTurretAxleZ` so its drawn lip is the muzzle; the dumper on `bbDumperFrame` (=
    `bbImportLaunchLine`, asked with `launchLine`'s own arguments) at `bbDumpZ`, its tray no deeper
    than the hull behind the lip; the Box Tube standing where the placer ray leaves the hull
    (`bbBoxTubeFrame` → `importPlaceExit`). The RENDER lane pins node positions to those accessors
    to 1e-4, and the 2D sprites are pinned the same way in the shared smoke.
  - ⚠️ **THE IMPORT'S HEIGHT IS READ IN `renderImported.ts`, NEVER IN `renderRobots.ts`** — the
    RENDER lane's "the generator reads no height at all" still holds. For a standard robot
    `heightIn` is a declared collider; for an import it is the measured top of real hardware, and a
    placeholder that stopped at the deck would hide half the robot a remote driver is about to hit.
  - **THE KEY.** `bbSpecKey` appends the descriptor's digest (id + FNV-1a of its JSON) for an import
    only, so a standard key is byte-identical. The MESH STATE (`importedMeshKey`:
    `id@meshVersion#digest:hull|mesh`, which also starts the load) is per device, like the wheel tier.
    ⚠️ A mesh SLOT is one DESCRIPTOR, not one id: the robot edited on another device arrives as the
    same id with another hull while this device's library still holds the old model, and a slot keyed
    by id alone wore it on the new hull. The slot loads through `importedMeshBlob(id, imp)`, which
    refuses a copy made for another version (`docs/area/robot-import.md`, rule 5), so it is the
    placeholder until the newest file is imported. RENDER lane "a mesh slot answers for one
    DESCRIPTOR".
    `sync` folds the mesh state into its local key and the preview into `setSpec`'s, and the preview also
    `sync` folds it into its local key and the preview into `setSpec`'s, and the preview also
    re-keys itself on `onImportedMeshChange`, because the parse lands between two React renders.
    The placeholder swaps for the mesh on the first frame after the parse.
  - ⚠️ **AN IMPORT'S FLAT TOP IS A DECK** (`importTopIsBroad`, `sim3d/engineImpl.ts`). Its bands are
    convex prisms, which Rapier builds as `ConvexPolyhedron`, the shape `groundRoll3d`'s narrow-hull
    rule keeps for the field's decimated CAD hulls, so a POLLEN set down on an import's top was
    kicked and, with no rolling law off the floor, rolled at 2–3 in/s for the whole match and off the
    edge. A `GROUP_CHASSIS` prism (only an import builds one; a standard robot is boxes, cylinders and
    rounded boxes, so it is untouched) at least the element's diameter across (`planWidth` + the
    contact skin each side) counts as broad, like the standard `Cuboid` deck; a thin tower band stays
    narrow and the ball rolls off it, the Box Tube rule. SIM3D lane "imported robot 3d: a POLLEN set
    down on an import's flat CAD top RESTS".
  - RENDER lane: `importedRobotChecks` (placeholder bounds = hull/bands and inside the hull, the
    key, the real GLTFLoader path from a byte-built GLB `fixtures/importGlb.ts`, the swap in `sync`,
    disposal, the template cap). Pictures: `scripts/robot-import/render/` (an offscreen Electron
    capture of a REAL importer bake through every renderer, both themes).
- ⚠️ **WHICH END IS THE FRONT IS ONE LANGUAGE, DRAWN IN BOTH RENDERERS** (owner, 2026-09-22:
  "somehow make it clearer fundamentally which side is front and which is back in game. This is
  especially confusing in a symmetric robot in 3D"). `bbFrontMarks` (`parts.ts`) is the geometry
  and its header is the design; `drawFrontBack` fills it in 2D and `buildFrontMarks` builds it in
  3D. TWO marks, neither in an alliance colour: a near-white **LIGHT BAR** across the full front
  rail (emissive in 3D — a matte white bar goes grey in the hive's shadow, which is where a driver
  needs it most) and a near-white **ARROW** on the deck pointing at it. The REAR takes a plain rail
  in the chassis' own structural dark and nothing else.
  ⚠️ **It had amber hazard ribs for about four hours**, and the owner's answer was "what is this
  ugly ass yellow and black beams rendered in 3D? It is awful and does not fit FTC". The back of a
  truck is the most-read "this is the back" language there is — on a truck; on an FTC robot it
  reads as construction tape, it is the loudest thing on the field and it competes with a POLLEN's
  own yellow. The FRONT language carries the job on its own: a bright bar at one end and plain
  structure at the other. The RENDER lane asserts there is no amber anywhere on the robot, in both
  renderers and in the geometry they share, by COLOUR FAMILY rather than by the one hex.
  What this replaces is a 0.7-in white block on the front cross member
  (3D) and a rear chevron in the ALLIANCE colour (2D) — the block was four screen pixels at match
  distance and behind the intake from the one angle you would look for it, and the chevron made
  "red at that end" compete with "red team". Neither mark is a collider: they sit inside the
  frame box in x/y and only stand above the deck, the same ruling the end plates got, and the
  RENDER lane measures it off the built meshes.
  **It follows the SIM's front, never the driver's REVERSED.** Flip-front is an input transform, it
  never touches `r.heading`, the HUD already says REVERSED — and in 3D the robot is one group in a
  scene four other people and every replay viewer are looking at, so there is no per-viewer variant
  of a mesh to give them. REVERSED is a property of a stick, not of the machine.
- ⚠️ **THE DRIVE WHEELS ARE CATALOGUE PARTS, AND NOTHING ABOUT THEM IS PAINTED** (owner,
  2026-09-21: "Make the wheels be rendered accurately. Gobilda 104mm gripforce mecanum wheel,
  gobilda omni wheel"; then, on the shipped picture, "it makes no sense for the wheel to have slant
  patterns" / "which is how it is right now"). One 64×64 `CanvasTexture` of diagonal lines was
  stretched over a bare `CylinderGeometry` and handed to MECANUM, to an X-drive's OMNIS and to a
  BUTTERFLY's corner set — and a `CylinderGeometry`'s flat CAP is UV-mapped too, so what a player
  actually saw through the side plate's lightening hole was **a disc with diagonal lines painted on
  it**. A 45° slant is hardware: it is the roller
  axis of a mecanum and of nothing else.
  `BB_WHEEL_PARTS` (`scene/renderRobots.ts`) is the part table and `scene/renderWheels.ts` draws the
  parts, every number MEASURED off goBILDA's own STEP files (2026-12-26): **104 mm GripForce Mecanum**
  (3625-0202-0104) for mecanum and a butterfly's corner set; **96 mm Omni** (3624-0014-0096) for
  X-drive, because 96 is the LARGEST omni goBILDA sells and an X-drive is therefore honestly 0.157 in
  smaller in the radius; **96 mm / 72 mm Hogback Traction** (3626-0014-0096/0072) for tank, a
  butterfly's inboard set and a swerve pod. `wheelKindOf` is the one place that mapping lives.
  - **THE GRIPFORCE IS A YELLOW STAR, NOT A GREY DISC** (owner, 2026-12-26: "Mecanum wheels look really
    weird still. Reference gobilda 104 mm gripforce"). Ø104 and 37.8 mm wide. Eleven near-black
    barrels, 40 mm long, Ø17.2 at the waist and about Ø13 at the ends, 0.1 mm apart at the waist. Two
    1.5 mm yellow plates, 15 mm apart: a flat ring, then one folded ear per roller, 60° up, square to
    that roller's axle, its tip 3 mm inside the rubber, with a bright pin head on it. The middle is a
    black hub with eight windows you see through. Until then it was drawn 48 mm wide with 60 mm rollers
    that tapered to points, behind two flat grey discs that hid them. The plates are HANDED too.
  - **The other two are all black.** The omni has two rows of EIGHT 20 mm barrels, half a pitch apart.
    The Hogbacks are a thin rubber band, notched along both shoulders, on a wheel of eight spokes. All
    three are 24 mm wide. None has a grey face.
  - **Not drawn, on purpose:** the GripForce's pips and lettering, and every bolt hole but the
    mecanum's four screws. They are a pixel or less from the chase camera and shimmer.
  - **104 mm IS `C.WHEEL_DIAMETER_MM`** — the number `C.SPEED_PER_RPM` derives the drivetrain's top
    speed from. The drawn wheel was a typed 4.00 in (101.6 mm) beside it; the picture and the drive
    model are the same wheel now, and `BB_WHEEL_R` is GONE (a single "the wheel radius" is what let
    four drivetrains be drawn at the mecanum's size). What legitimately stays one number is the
    CHANNEL's width (`BB_WHEEL_W`, 48 mm + 0.4 in), which every wheel now fits with room to spare.
  - **A barrel's outline is the wheel's own circle.** A roller's surface has to lie on the wheel's
    outer cylinder or the wheel thumps once a revolution (`gripforceBarrel`; `R − hypot(ρ, s)` for an
    omni). The mecanum's rollers overlap 1.14× in azimuth: under 1.0 the wheel rolls into a gap.
  - **THE TIER CHANGES DETAIL, NEVER THE MACHINE; ON A WHEEL, THE TESSELLATION** ("of course, its fidelity and
    simplification should depend on graphics settings"). `bbWheelDetail(settings, tier)` reads two
    settings that already exist — `meshDetail` set by hand, and otherwise the preset COLUMN, the
    same input `GFX_PIXEL_BUDGET` uses and for the same reason (nothing separates Medium from High
    but AA and shadows). Low/Medium get the cheap one, High/Ultra/Extreme and the fixed-High replay
    export the full one; **no seventeenth dial was added**, and the RENDER lane asserts that. A LOW mecanum
    still has eleven real 45° rollers — measured, not promised. (Since 2026-10-10 the same level
    also carries the robot detail in `ROBOT_LOD`, THE KIT below.) It is baked at build time, so
    `sync` folds it into its own rebuild key beside `bbSpecKey` (NOT into `bbSpecKey`, which the
    main chunk's thumbnail cache reads and which must not carry a per-device setting).
  - **Handedness is `x * sy >= 0 ? 1 : -1`, the 2D sprite's own expression**, and `hand: 1` is a
    LEFT-slant wheel at the FRONT-LEFT and REAR-RIGHT corners (AndyMark/REV on the equivalent
    part). The RENDER lane MEASURES it: it isolates the topmost roller by its contiguous run in the
    merged buffer — azimuth and a z-slab both fail, because the rollers overlap in azimuth by
    design and a slab of a barrel is a circle with no principal axis — and asserts FL∥BR, FR∥BL and
    the two hands perpendicular, for every `intakeMount`.
  - **The wheels TURN now** (`v/R` off `r.vel`, each at its own part's radius), which is the §4.4
    `effects` row that had nothing behind it. A wheel is a `THREE.Group` with `rotation.order =
    'ZYX'` so an X-drive's roll stays INSIDE its 45° cant — the same class of bug as the turret's
    two nodes. A painted stripe could never have got this right at all: a texture on a spinning
    cylinder keeps its slant relative to the SCREEN.
  - Two knock-ons, both caught by measurement: `BB_BUTTERFLY_LIFT` is DERIVED against the deck now
    (a typed 0.6 under a 104 mm wheel puts the lifted crown at 4.694, through a lid at 4.34), and
    `endWheelSpanY`'s swerve half-extent is `BB_POD_INSET` rather than `BB_POD_W / 2` (the fork box
    stopped being the widest thing on a pod once it was built around the pod's own 72 mm wheel).
  - **On a robot a wheel is glimpsed behind the ribs of a plate** (THE PLATES below). `scripts/scene-preview/main.ts`'s `?wheelrig=1` stands the five real parts on bare tiles;
    `?drivetrain=` and `?gfx=` are the other two params this pass added.
- ⚠️ **THE CLOSED BODY: PANELS, AND NOTHING INSIDE THEM** (owner, 2026-12-26: "the game looks more like Ai-slop and
  looks very unprofessional to users if the internals are shown AND they look off ... I would figure out a way to hide
  the internals with panels"). `scene/renderBody.ts`, the same on every tier. It replaces the open frame and the bay of
  motors, hubs and battery in it. ⚠️ **THE PANELS ARE FOR THE CHASSIS, NOT THE MECHANISMS.** Closing the shooter and intake
  plates too was a misreading the owner sent back ("Why did the shooter looks get reverted? They looked pretty good").
  - ⚠️ **NO MODELLED INTERNALS, ANYWHERE.** No drive motor, hub, battery, feed, wiring or bracket is drawn, hidden or
    not. What a camera can see into (an intake's throat, a turret's bore, a wheel's well) ends in a
    plain dark wall, `robot:frame:inside`. Do not add a part here because the real robot has one: a part is drawn only
    if a player sees it do its job from outside.
  - **Four meshes** (`buildBody`), and no more: `robot:frame:chassis`, the plates, low deck and fenders, always aluminium;
    `robot:frame:skin`, the upper body and top panel, in the chassis colour; `robot:frame:trim`, printed: the
    recessed line between the two halves, the sign's backing and the graphic; `robot:frame:inside`.
  - **The layout is `bbBodyLayout(spec)`**: pure numbers, cached. The upper body fills the box `bbUpperBody(spec)` gives
    the sim's collider to 0.1 in, its top at `bbUpperDeckZ`. Panels are 0.16 in, the top one 0.2. The plates have its sides, so the panels stand
    `BB_PLATE_IN` in from there.
  - ⚠️ **THE PLATES: POCKETED ALUMINIUM IS THE OUTSIDE OF A ROBOT** (owner, 2026-12-26, of the wheels in round arches
    that came with the closed body: "Also why are the wheels fully exposed? what happened to the old plates that
    actually looked cool?"; and before: "all of the pocketted aluminum plates that we had like the intake plate and
    stuff were pretty nice"). `scene/renderPlates.ts`. ⚠️ Never cut a plate open round a wheel again, and never put a
    plain box where a plate can go.
    - **The pod plate** (`bbPodPlate`), a side, outboard of every wheel, from 0.5 in off the tile to `BB_DECK_Z`: a
      bearing boss at each end axle with a rib to each corner of its cell, a plain truss on a swerve or X-drive (their
      wheels are not on a side axle) and between a butterfly's cells. The wheel stands behind the ribs. Its face is
      `BB_POD_OUT` in from the frame line, so bearings and screws stay inside the footprint; its back is clear of the
      intake's arms, which stand 0.28 in.
    - **The upper plate** (`bbUpperPlate`), a side, on the upper body's outline: a truss whose first rib meets the corner
      where the slope starts, over the closed panel. A side intake's doorway (`bbSideThroat`)
      turns it into two posts and a lintel. ⚠️ It is laid out in ROWS: past `ROW_MOST` a rib across splits it in two (an
      18 in robot had a few pockets three times a 14 in one's), and a doorway or a butterfly's sign gets a row over and
      under it where one of `ROW_LEAST` fits. The sign is never shrunk for that on a robot a match allows (R401, R403):
      only its border is, so a 15 or 16 in butterfly has ribs beside the sign alone.
    - **The ends** (`bbEndPlates`): a closed end is a truss right across with a panel behind it between the wells, an
      intake end a frame in front of each wheel, under a fender (`BB_RAKE_X`, `BB_RAKE_Z`).
    - Ribs are one width (0.4 in) and stand at about 60 degrees. No pocket under `BB_PLATE_MIN_CUT`: it shimmers.
    - **Every tier cuts the same pockets.** Low's have square corners, no depth, bearing or screw;
      what High adds is cut in its own chunk (`renderKitChassis.ts`, `cutPlate`). ⚠️ High's cost is in the
      pockets' walls: one leaning wall each shows the bright rim a bevel and a wall did, for half the triangles.
    - ⚠️ A pocket shows a wheel, the closed panel or a dark wall, never the inside. `robot/plates` looks through every
      one from seven directions; `robot/wheels` holds the metal over each wheel to at least a quarter of it.
  - **Upper body**: flat faces; over an intake its two corners are cut to one facet each (`bbBodyRun`), so the carriage
    and a turned head clear it. ⚠️ An end panel must meet the facet a panel's thickness up from its foot, or there is a slit
    beside it you can see through. The lane shoots 54,000 rays at every kind of build (`robot/body`: SHUT).
  - **THE GRAPHIC** (`markParts`): the folded shoulder round the top panel and one shape at each end, in the accent. It
    is what keeps a dark body from reading as one black box. A very dark chassis colour is drawn as a charcoal of
    itself (`bbSkin`), and the graphic is a shade off a body in its own colour (`bbMark`).
  - **The top panel** (`bbTopPlate`) is closed but for a turret's bore and the square hole a Box Tube's mast stands in. ⚠️ Read `bbMarkDeck(spec)` for what stands on it, never `BB_DECK_Z`: an old replay's flat
    build has no upper body, and its top panel is the low deck. A sandbox robot under about 13.5 in has none
    either, and its launcher stands on a step (`riserParts`).
  - **The signs are set in the plates** (`bbSignPlace`): in a window of the pod plate between the wheels, on a printed
    backing 0.08 in deep. On a butterfly, and on a sandbox body whose axles it would cover, it goes up into the upper
    plate; a body too short for a full one has a smaller one.
  - ⚠️ **NOTHING ELSE ON THE TOP PANEL**: one small white arrow on its front edge (`bbDeckMark`), or none where a
    mechanism stands there. The 2D sprite keeps its light bar and chevron (`bbFrontMarks`).
  - ⚠️ **`printTint` IS THE ONE COLOUR OF EVERY PRINTED PART**: the alliance's, until the player picks an accent or a
    chassis colour, then that. Aluminium and rubber never take it (`robot/print`). A printed part carries
    `userData.printed`.
  - ⚠️ **Two finishes need 0.03 in between them.** Closer than 0.025 they fight at match distance (`overlap/z-fight`).
    A dark wall behind a cut stands outside the cut, not in its plane.
  - ⚠️ **THE MERGE CACHE IS BOUNDED.** `framePart` keeps one entry per layout and every drag of a builder slider is a
    layout. Each key a group used is counted against it (`userData.frameKeys`) and handed back by `disposeRobotGroup`;
    past the 96 most recently used entries no live group holds, the rest are disposed (`robot/cache`).
  - **Physical aluminium is bead-blasted and SATIN.** `aluminiumClearAnodised` roughness is 0.50 (at 0.40 a plate
    mirrored the warm room as bronze), and `Finish.satin` scatters a stated share as diffuse (the twin's metalness is
    1 − satin) and keeps 15 % of the room's colour in its image-based light (`BB_SATIN`). The table still says
    metalness 0 or 1. Anodised aluminium and extrusion 0.6, steel 0.5; Extreme only, no draw call or texture.
  - **Cost** (visible triangles). Low: Pollinator 6,031, Forager 6,055, Skimmer 6,705, Sniper 7,623.
    High: Pollinator 30,993, Forager 27,063, Skimmer 35,856, Sniper 37,310; the plates are about 2,000 of it, and Low's
    cost what the wheel arches did. The pocketed heads and intake are 3,000 to
    8,000 of that; with the open bay as well it was 36,000 to 46,000. `robot/budget` holds a High robot to 40,000 and
    its body to 13,200, 47,500 with two turrets; `robot/lod` pins Low.
- ⚠️ **THE HIGH KIT: WHAT HIGH ADDS** (`scene/renderKit.ts`, a lazy chunk, THE KIT below). High, Ultra and Extreme are
  Low's robot, dressed: broken edges and rounder curves (`ROBOT_LOD`), the plates' machined finish, screws and bearings
  (`renderKitChassis.ts`), the Box Tube's string, the intake's wheels and pocketed plates (`renderKitIntake.ts`), the
  launchers' and the dumper's (`renderKitShooter.ts`), and what the robot HOLDS (`bb-kit:held`, off `r.hopper`). The
  panels are the same shape on every tier.
  - ⚠️ **EVERY PART HOLDS, TURNS, GUIDES OR DRIVES SOMETHING YOU CAN SEE** (owner, 2026-12-25: "The details are
    extremely forced, like the channel running at the top & the wire that does absolutely nothing"). `robotKitChecks`
    fails if a `kit:rails`, `kit:fit` or `kit:panel` returns.
  - **How**: `renderRobots.ts` builds the group, then calls `KIT.dress` last. It swaps named meshes' geometry and adds a
    few merged ones named `kit:…`. Node names, pivots and the footprint do not move, so `sync` and the poses need
    nothing. A merged part with several finishes paints each piece's vertex colour (`paint`) and wears `mixMat`, one
    draw call; its family is `nylon`, because a metal twin goes black in a dark vertex colour on Extreme.
  - **Nothing glows** (2026-09-27), and the alliance colour is on the sign plates and `printTint` only.
- ⚠️ **THE SHOOTER HEADS**: plain on Low and Medium (`scene/renderHeads.ts`), pocketed aluminium on High
  (`scene/renderKitShooter.ts`, in the kit). High's `dressShooter` takes the plain meshes off the same nodes and hangs its
  own there, by the same names, so the poses and the lane read both.
  - ⚠️ **ONE LAYOUT, BOTH TIERS** (2026-12-26): `headLay` says where the motors, the plates' feet,
    the rods and the turntable are, and `bbHeadPlate`, `bbHoodSheet`, `bbHoodArm`, `bbLeaf`, `bbGuide`, `bbRamp` and
    `bbUpright` are the outlines. High pockets those and adds bearings, screws and pulleys. ⚠️ Its pocketed aluminium
    plates are what the owner asked to keep: do not close them. ⚠️ **FEW AND LARGE** (`facets`: four rounded pockets, three on
    topspin). A thin zigzag truss filled a small plate with slivers and read as noise. ⚠️ No pocket may follow the
    hood's arc: it reads as a slot.
  - ⚠️ **THE ONLY MOTORS ON A ROBOT ARE THE FLYWHEEL'S: TWO ON A SINGLE LAUNCHER, ONE ON EACH HEAD OF A DOUBLE TURRET**
    (owner, 2026-12-26: "all shooters have two motors unless it is double turret in which case it has to be one motor
    each", "YOu are using way too many motors"). `bbShooterMotors(spec)`. They lie between the plates behind the hood, one
    over the other from the turntable up, on the one belt that turns the wheel. A deflector's are under the deck, a dumper has
    none: neither draws any. `robot/motors` counts them for every launcher on both levels.
  - ⚠️ **NO TURRET DRIVE IS DRAWN** (owner: "Turret does not have the servo on top. Usually its below the top plate",
    "people usually run like 1:1 turret servo to turret rotation"). The servo and both gears, one size, are under the
    top panel. Above it: a thin bearing and the table on it. A gear that ever shows must be the turret gear's size.
  - ⚠️ **NO SERVO, GEAR OR LINKAGE ON ANY HEAD** (owner, 2026-12-26: "Your hood design with the servo is honestly ugly and
    incorrect. Find a more accurate way to draw it or just get rid of it and simplify"). The hood
    swings on the wheel's own shaft, on two thin arms INSIDE the plates (`bbHoodArm`, `BB_ARM_BOSS`), with the sheet
    between them. ⚠️ No slot and no pin through a plate. Every part on a head does a job that has a name.
  - **A head stays over its turntable** (owner, same day: "nothing is hanging over the edge"). Swept radius: backspin
    4.00 in (4.43 NECTAR) and no spin 4.05 (4.64), which is the tyre's own front corner and the sim's to move; topspin
    4.11 (4.61); deflector 2.95 (3.67). The table is the bearing's round and reaches
    out only under the plates' feet (`bbTable`): a round wide enough for the feet stood in the next turret.
  - **The side plate is one piece** (`bbHeadPlate`), motors to shaft, and has no slot and no hole for the hood (owner, 2026-09-21: "the
    shooter's parallel plate should not be split in a half (there shouldn't be a hole for the hood)"). ⚠️ **IT STAYS LOW**:
    the tight line round the shaft, the motors and the feet, so the hood stands clear of it at every shot. With a corner
    up beside the hood the head was a tent that hid its one moving part (owner, 2026-12-27: "The design choices
    fundamentally dont make sense").
  - ⚠️ **ONE LAUNCHER FOR BOTH SIZES IS THE NECTAR'S HEAD** (`bbHeadSize`, 2026-12-27; owner: "Nectar+pollen single turret
    usually reuqires a lot more complex shooter that can handle both"). A single turret or fixed shooter on a POLLEN +
    NECTAR feed has the NECTAR's dimensions, muzzle and reach, in the sim and in the picture. Its hood is lined with a foam pad
    (`linerParts`) in to the POLLEN's `hoodR`: a POLLEN is pinched by it, a NECTAR squeezes it flat. ITKAN's V7 does it with two
    wheels at either end of one long head, about 14.7 in at our sizes, which no turret here has room for.
  - **The wheels turn while the robot holds an element** (`shotWheels`, `poseHeld`): a wheel under the
    element carries its top forward, one over it its bottom, counter rollers go against the wheel. A held
    element is the field's own, holes and all (`heldSite`).
  - `scripts/smoke-biobuzz/shooterKit.ts` (`robot/shooter`, RENDER lane) measures it: nothing on the
    hood cuts a still part over its travel, a POLLEN and a NECTAR travel the path touching only what grips them, a head
    turned right round clears the robot.
  - ⚠️ **ONE SURFACE FROM THE TURNTABLE TO THE LIP, ON EVERY HEAD** (owner, 2026-12-25: "A lot
    of the hoods look weird and does not provide a good surface for the ball to go through"). The surface is
    `elemR` off the element's path all the way, so its gap to the wheel is an element less
    `BB_HOOD_COMPRESSION` (2.5 in for POLLEN, 3.3 for NECTAR). `scripts/smoke-biobuzz/hoods.ts`
    (`robot/hoods`, RENDER lane) runs an element along it on 96 heads: off the surface by at most 0.16 in from
    45° up and 0.20 at 30°, no step over 0.06, no other part in the way, the last touch square to the shot.
    `HOODS=1` prints the numbers.
    - **Backspin** is three parts that nest: a guide that stands still (`bbGuide`), one thin bent sheet
      (`bbHoodSheet`) between two arms, and between those a leaf (`bbLeaf`). ⚠️ `BB_GUIDE_TOP` cannot go higher: over
      158° the guide stands in an 80° shot. ⚠️ Nor can the sheet's tail go lower: at 80° it comes round under the element
      (`bbHoodTail`). So under 51° the hood draws the leaf out after it. Every HIVE shot is steeper (52° to 80°); a pass
      goes down to 23° (`bbDrawnHood`). `poseHood` poses the leaf too, and holds a turret that has
      not aimed yet (it reads 0) at the low end.
    - A tie rod, screw or stop on the inside of the sheet is in the element's way: they go behind it.
- ⚠️ **THE SANDBOX LAUNCHER HEADS** (`spec.sandbox.shot`, `scene/renderShotHeads.ts`, a lazy chunk). Three more machines
  on the standard head's frames: same turntable, axle node and `bb-turret-exit`, so the exit is `bbMuzzleLocal`'s at
  every hood angle and nothing in the sim knows, but for topspin, whose exit is its own (`bbTopMuzzle`). ⚠️ Ask `bbMuzzleOf`,
  which answers for the build. `backspin` IS the standard head. This file is Low's and Medium's
  shape and the arithmetic; High draws each in pocketed plate over it (`renderKitShooter.ts`).
  - **Deflector**: ⚠️ **NOTHING POWERED IS DRAWN** (owner: "Deflector has no wheels above turret. There are NO actuators
    above turret"). Its wheel, motors and servos are under the top panel, out of sight. Above:
    the turntable, a low rim round the feed, two uprights (`bbUpright`; pocketed on High) and one plate with its long
    edges turned down, on a pin a side. Nothing is on its back. The face stands at (90° + θ) / 2, so it turns half as fast as the hood: pose a head with
    `poseHood`, never `pitch.rotation.y`. The hinge is `bbDeflectorHinge`: the lines the face must lie on have an
    envelope, and hinged on it the face is within 0.18 in of right from 30° to 80°, and the plate's pins slide that far
    (`bbDeflectorSlide`), so an element touches the face where it turns at every angle (0.01 in, `robot/hoods`). ⚠️ The
    face stays FLAT: the element meets it once, and a curve that suits one angle digs into it at another. Its hinge is a
    pin each side; one across the head was in the element's way. Smoke: `robot/deflector` (`deflectorKit.ts`).
  - **Topspin** (redrawn 2026-12-27; owner: "it does not typically have a floating flywheel"): a wheel fixed high over
    the element in two tall plates that stand on the turntable, both motors behind the feed. The element comes straight up
    in front of a wall, a printed ramp (`bbRamp`) bends it forward under the wheel, and the last of the guide is a shoe on two arms on
    the wheel's shaft (`shoe`), which is all that moves. The layout is that of
    [Talos 25070's underhand launcher](https://cad.onshape.com/documents/965b8384dc27bc27ebb5c92d).
    ⚠️ **THE WHEEL STANDS STILL BECAUSE THE SIM'S EXIT GOES ROUND IT** (`bbTopMuzzle`, `bbTopWheelAt`). While the exit was the
    backspin head's, the wheel had to swing 4.3 in to stay over the shot, and every drawing of that was a floating wheel.
    ⚠️ Its travel is 50° to 80° (`SANDBOX_TOPSPIN_HOOD`): flatter, the shoe is down in the element's way; and the ramp ends at
    61° (`BB_RAMP.top`) with the shoe's tail lapping it, so there is no gap at 80°.
  - **Flat, labelled "No spin"**: the backspin layout with a wide drum for a wheel and THREE COUNTER
    ROLLERS for a hood (`bbCounterRollers`). Their near faces lie on `hoodR`, where a plain hood's sheet is,
    and they turn against the wheel, which takes the spin off. Two rails that stand still (`bbRailOutline`) carry
    the element up to them from the turntable, and each roller is three sleeves on a shaft, so it passes between
    and beside the rails (`bbSleeves`). ⚠️ It is not two side wheels; the owner has said so.
    ⚠️ **NO BIG QUADRANT** (owner, 2026-12-26: the counter-roller shooter "has a massive hood range for no reason"). The
    rollers ride between two arms on the wheel's shaft, inside the plates like the hood's (`bbRollerArm`). A belt round the
    three is turned by a thin crossed one from the wheel's shaft, beside the far arm, also inside. Its drawn width is the
    same whatever travel the robot has, 75° at the most from first edge to last.
  - Each costs within 8 % of the standard head on Low. ⚠️ Every `framePart` key in there names the shot.
  - **Outside the sim's head cylinder**: the top of a topspin wheel.
- **AN ELEMENT IN FLIGHT TURNS BY ITS LAUNCHER** (`renderElements.ts` `launchSpin`): backspin backwards,
  topspin forwards, no spin hardly at all, a dumper's not at all. The standard head is a backspin head. The
  rate comes off the launch speed and `state.spin`, drawn at a fifth so 60 frames a second read the right
  way round. It rolls again once it bounces or lands. Nothing is on the wire for it.
  - Smoke: `robot/sandbox heads`, and six of them in `overlap/z-fight`.
- ⚠️ **HIGH'S PARTS ARE A LAZY CHUNK, "THE KIT"** (what goes in it: THE HIGH KIT above).
  - `renderKit.ts` → `renderKit-*.js`, the `kit` route in `npm run bundleaudit`, fetched by the first High robot built
    (`bbLoadKit`). It registers itself with `renderRobots.ts` as it loads (`bbRegisterKit`). ⚠️ Some of High's own shapes
    are in it (`renderKitShapes.ts`: the broken box and ring, a motor's can; `renderKitShooter.ts`: its heads), so until it lands, or if it never does, a
    High robot is THE LOW ONE, WHOLE. `sync` keys a High group on whether it has landed and the builder preview
    subscribes (`onKitReady`), so each rebuilds once when it lands. A thumbnail (`ready`) and a replay export
    (`assetsSettled`) wait for it. Nothing outside `renderRobots.ts` may import it statically (RENDER lane, `robot/kit
    chunk`): one static import folds it back into the scene chunk.
  - ⚠️ **THE SCENE'S LATE CHUNKS** (2026-12-25; the scene was 263.67 KB of its 250 and is 246.67). Something only some
    robots or settings draw goes in a lazy file that nothing in the scene chunk imports statically (RENDER lane, `lazy
    scene chunks`). Two are robots', behind `scene/renderLate.ts`: `renderImportedRobot.ts` and `renderShotHeads.ts` (what a
    flat, topspin or deflector head adds, on Low and High). ⚠️ Every place that draws a robot keys its rebuild on
    `lateKey(spec)`: while a chunk is on its way that robot is an empty group (`LATE_WAIT`), never a wrong robot, and
    it is built when the chunk lands. After three failed tries an import is its hull's block and a sandbox head the
    standard one (`plainShot`). `lateSettled` is what a thumbnail, an export and the menu stage await. The rest:
    `renderDecal.ts` (painted in place when it lands), `renderEnvMaps.ts` (painted domes, three's room and the HDRI
    fetch, awaited with the scene; without it, plain lights), `renderElementsGlb.ts`, `renderReticle.ts`,
    `renderGpuTimer.ts`, `renderMinimap.ts`. Low as shipped fetches only what its robots need.
  - ⚠️ **THE KIT IS AN OPTIONAL CHUNK: ITS FAILURE NEVER RELOADS THE PAGE** (`src/optionalChunks.ts`,
    2026-10-11). `main.tsx` reloads once on Vite's `vite:preloadError` to pick up a new deploy. The
    kit is fetched by the first High robot, which can be mid-match after a switch to High, or as a
    fixed-High replay export starts on a Low device, and a stale tab then reloaded and dropped the
    match or the export for a robot's hardware. `bbLoadKit` goes through `loadOptionalChunk`,
    and while it is in flight `main.tsx` leaves a failure naming the kit's file, or naming no file
    (Safari's message), to the loader; another chunk's still reloads. A failed load is retried by a
    later High build, at most `BB_KIT_TRIES` (3) times a page. A listener added later cannot cancel
    the reload: Electron 43's Chromium calls a window's listeners in the order they were added,
    capture or not (measured), so the rule has to be in `main.tsx`'s own listener. Checked on a
    production build with the kit's request cancelled: three tries, one request (Chromium keeps a
    failed module fetch for the page's life), no reload, and a blocked other chunk still reloads.
  - RENDER lane: `closedBodyChecks` (`scripts/smoke-biobuzz/closedBody.ts`, `robot/body`) builds every drivetrain,
    launcher, intake, mount and size and measures the panels: inside `bbUpperBody`, shut to rays from outside, a
    plate outboard of every wheel, over a stated share of it and no more, nothing inside in sight through a pocket, the
    sign on one flat backing.
- ⚠️ **ONLINE "FULL" IS NOW THE REAL `step3d` ON THE CLIENT** (2026-09-27, owner: "FULL should predict
  EVERYTHING"), on one engine REWOUND onto each snapshot (`rewindEngineTo`), replayed only when the
  snapshot disagrees with the prediction — `docs/area/netcode.md` has the rule and the numbers.
  The rewind restores the client's own saved engine for the snapshot's tick when it has one
  (`saveEngineState`): without Rapier's contact state it did not reproduce the room's captures.
  Checks: `predict.ts` "world predict: WITHOUT a save" / "WITH the client's own save".
  `sim3d/predict`'s FULL below is the pickable **Balanced** mode,
  and LIGHT is unchanged.
- ⚠️ **THE FULL PREDICTOR DRIVES THE OTHER ROBOTS AND CARRIES EVERY MOVING ELEMENT** (2026-09-27, with
  the netcode lead controller). Once the client runs a round trip AHEAD of the server
  (`src/net/leadControl.ts`), two old simplifications stopped holding:
  - Remote robots were KINEMATIC at the snapshot pose. Intercepting a moving robot then meant
    hitting a wall a round trip out of date: correction p95 0.6 → 2.8 in, drawn error 0.6 → 5.4 in
    (66 ms). They are now DYNAMIC and driven on their HELD command (`snapshot.cmds`) through the
    same wrench path as the local robot — the guess a 2D room has always made — and `displayWorld`
    draws one next to yours from `Predictor.robots()` (`src/net/contactDraw.ts`).
  - Only elements within `PREDICT_ELEMENT_RADIUS` were carried, so every other MOVING one was drawn
    on the interpolation clock, a median 13 ticks (≈220 ms) behind the local robot (owner: "balls in
    server-required games are all very laggy and behind"). Every moving element is carried now.
    Seated ones (HIVE/FLOWER) stay interpolated with their tray.
  LIGHT carries the remote robots too (held commands, a mass-split footprint push-out and an
  inelastic normal, `separateLight` — no wasm), but still no elements. Checks: `net3d.ts` §16.
- **THE SHOT PATH IS ONE PREDICTOR AND TWO DRAWINGS** (owner playtest feedback 2026-09-18, items
  5–6). `src/games/biobuzz/shotPath.ts` — NOT under `scene/`, because nothing outside `scene/` may
  import from it — answers "would this shot go in, and what does it fly through". `drawShot.ts`
  draws it on the 2D map and `scene/renderReticle.ts` in 3D, and neither works anything out for
  itself. The rules: a path ONLY for a shot that is MADE, drawn DOTTED, with no landing ring at the
  end. "Made" is `hiveAccepts` with the AIMED cell ASSUMED FULLY UP (`bbPretendHive`, the copy stage
  5b's fire gate asks — owner ruling 2026-09-19, reversing "against the REAL hive"), so the path
  is drawn exactly when holding fire would release, and a cell that is down or mid-swing still
  draws one. `bbFlightEnters` now takes an optional `BbFlightTrace`
  out-parameter and records the arc into a caller-owned buffer, which is what retired
  `scene/renderLanding.ts` — that file carried a COPY of the integrator, and its own header said
  the copy would drift.
  - ⚠️ **A TURRET'S YAW AND ELEVATION ARE SEPARATE NODES** (`bb-turret-head` → `bb-turret-pitch`).
    Both on ONE node is what "the shooter is not automatically aiming" looked like: a `THREE.Euler`
    defaults to order `XYZ`, so the elevation was applied about the UN-yawed axis, and at the 160°
    turret yaw and 80° elevation hive range actually asks for, the barrel came out 67.7° BELOW
    horizontal and 44.5° off in azimuth while the SIM's turret was dead on target. The sim aims
    correctly under both physics — measured, converging in 41–52 ticks with no button held.
  - ⚠️ **ONLY THE HOOD ELEVATES, AND THE RELEASE FOLLOWS IT** (owner ruling, 2026-09-19, after five
    rejected passes at this one mechanism). `bb-turret-pitch` used to carry the WHOLE head — plates,
    flywheel, hood, motor, braces — pivoting about the muzzle, which is the only reason a ρ budget
    ever existed: the entire assembly swept through the drivetrain at elevation. It now carries the
    hood arc and its two arms and NOTHING else, pivoting about the FLYWHEEL AXLE, which is the one
    pivot that holds the wheel-to-hood gap constant. The wheel, both side plates, the braces, the
    motor, the belt and the feed are fixed and need static deck clearance only.
  - ⚠️ **`bbMuzzleLocal(pitch)` (`robot.ts`) IS THE ONE MUZZLE, AND `scene/renderRobots.ts` IMPORTS
    IT.** The shooter's whole dimension chain lives in `config.ts` now — it used to be private to
    the renderer, which is exactly how the picture and the physics disagreed for five rounds. A hood
    on an axle pivot moves its own lip, so the release is no longer a flat `BB_LAUNCH_Z0`: on the low
    deck it is 9.634 in level, 8.466 at 57.6° and 7.554 at the 80° cap (`bbMuzzleZ` adds `bbBodyLift`), and it retreats along the heading as it
    drops. Same "one predictor, two drawings" rule the shot path follows, and the RENDER lane proves
    the drawn lip sits on the sim's muzzle at every pitch rather than assuming it.
  - ⚠️ **THE LOCAL ROBOT'S PREDICTED CHASSIS HAS AN OPEN MOUTH** (owner, 2026-09-24: full hopper,
    drive into a row of POLLEN on the wall, "my whole robot jumps upwards"). The one `robotExtents`
    cuboid put a solid face where the authority's pocket is, the wall-pinned row could not move, and
    the solver lifted the predicted chassis over it: 2.1–2.2 in at a 20-tick lead while the
    authority's z stayed 0. `fitChassis` now builds the authority's frame, mechanisms and
    pocket filler for the local robot, with the lintel folded into the filler (`predictChassisShapes`).
    It carried the side arms too while they were solid to an element; from `SIM_PATCH` 16 they are
    not, and the filler already covers them for a wall. Cost in the PREDICT lane's push scene: 3 ms → 4 ms against the 8 ms budget (the
    full compound was 5). Remote robots keep the cuboid. Pinned by the PREDICT lane's wall-row check.
  - ⚠️ **A SEATED ELEMENT IS KINEMATIC IN THE FULL PREDICTOR — DYNAMIC PUT IT IN FREE FALL.**
    The near set is every non-`held`/`stock` ball within `PREDICT_ELEMENT_RADIUS`, and it used to
    build all of them DYNAMIC. An `element` tag means the AUTHORITY is holding it (latched in a
    HIVE cell, seated in a FLOWER bore) through its own derived structure, and **nothing in the
    prediction world catches one** — so those bodies fell for the whole replay window, every
    window. MEASURED on a settled match world, six hive-seated elements over 100 consecutive
    reconciles at a 6-tick window: the predicted body sat **-1.76 in mean, -1.96 worst** under an
    authoritative z whose own range was **0.000** — which is ½gt² for the window exactly, i.e.
    unsupported every time. The owner saw it as elements “drooping downwards and teleporting back
    up” inside the hive: the drooped pose reaches the screen whenever the drawn source is the
    predictor, and the next snapshot puts it back. `drawPredictedElements` (`game.ts`) already
    said a seated element is “the authority’s derived structure rather than a free body the local
    chassis is about to hit” — but it can only decline to DRAW the prediction, it cannot stop the
    predictor making one, and `noteElementCorrection` folds the error into a visual offset that is
    applied whether or not the draw used it. Kinematic rather than skipped, so the local chassis
    still feels a flower column as a solid — the same call the header makes for a remote robot.
    Client-only: no wire change, and the authority is untouched. Pinned by NET3D §15.
  - ⚠️ **`bbTurretSolution` IS A FIXED POINT** — the elevation moves the release and the release
    moves the elevation. `BB_TURRET_SOLVE_PASSES` (4) passes ALWAYS, with no early exit and no
    tolerance, because a trip count that depends on a float comparison can differ between a client's
    prediction and the server's authority. Measured over 7,688 field poses, a fifth pass moves the
    pitch by at most 1.76e-9 rad. The outcome change was authorised: scoreable field cells 1359 →
    1382 north and 1417 → 1439 south, pitch-capped cells 255 → 211, nothing speed-capped, worst
    required muzzle speed 253.26 → 256.37 against a 260 cap.
  - ⚠️ **A LAUNCH INHERITS THE MUZZLE'S OWN VELOCITY, AND THE TURRET LEADS** (owner, 2026-09-19:
    "animate the turret properly so that it has a 'shooting on the move' correction algorithm built
    in its animation... this does mean that perfect tracking is not possible"). A release leaves
    with `speed` along the barrel PLUS `v + ω × r` at the muzzle (`bbPointVel`) — before this a shot
    fired at full drive flew as if the robot were parked — so `bbTurretSolution` solves against a
    target displaced by `−v·t_flight`, folded into the SAME `BB_TURRET_SOLVE_PASSES` loop. A PARKED
    robot is byte-identical (every lead term is multiplied by zero, and the ROBOT lane pins it), so
    the 1382/1439 scoreable-cell counts do not move. Measured residual at 89 in/s: mean 0.14 in,
    worst 1.75; the pre-lead pair fired from the same pose misses by a mean of 53 in. A DUMPER's
    lead is exact in one step, because a lob's flight time is a closed form in the height alone.
  - ⚠️ **THE TURRET HAS AN ACCELERATION, NOT ONLY A RATE.** `bbSlewTurret` runs a discrete
    bang-bang profile (`slewAxis`) that decelerates into its target and never overshoots or rings;
    the per-axis angular velocity is carried on `RobotState` (`bbTurretYawVel` and its three
    siblings — optional, absent reads 0, quantized to 1e-4). `BB_TURRET_ACCEL` 70 rad/s² with the
    unchanged 7 rad/s rate puts a 90° swing at **0.333 s**; driving flat out past the HIVE the
    steady-state yaw error is 0.5–1.3° and 75–100% of released shots score, while a HARD REVERSAL
    leaves the barrel **22–24°** behind for 0.6–0.75 s — during which the landing gate releases
    **nothing**. The motor's rate window is centred on the CHASSIS yaw rate, so `turretHeading`
    being a WORLD angle costs the ring its own rate to hold, and a chassis spinning faster than the
    ring DRAGS the bearing.
  - ⚠️ **THE DRAWN PATH AND THE FIRE GATE ARE ONE PREDICATE** (owner, 2026-09-19: "the dotted
    lines still appear when the shot is not able to be made"). `bbTurretShotEnters` /
    `bbDumpShotEnters` (`play.ts`) are what stage 5b, `sim3d/elements3d.ts` and `shotPath.ts` all
    call — which closes 3D's Day 1 deviation, where release was gated on ALIGNMENT and the path on
    a landing prediction, so each could say yes while the other said no. The path is additionally
    gated on there being a shot to TAKE (`bbCanFire`: a live phase, a loaded hopper, not a passive
    dummy, and a dumper's 0.75 s re-arm — but NOT a turret's 77 ms beat, which would strobe it).
    The one deliberate difference stays: the gate asks Aim Assist's pretend-up hive and the path
    asks the REAL one, which is one-directional, so a drawn path is never a shot the gate refuses.
    A cell that is MID-SWING now draws nothing either — `hiveTakingSide` names one all through a
    tip, which is right for the capture and wrong for a promise, and it was the ENTIRE residual of
    "a path was drawn and the shot did not score" (28 of 28 in 3D). Measured after, over 1,152
    pose/velocity/hive cases in both physics and both mechanisms: **P(path drawn AND the shot would
    not score) = 0**, 113 paths drawn.
  - ⚠️ **A DUMPER IS A CATAPULT: ONE FLING, THE WHOLE BUCKET** (owner, 2026-09-19: "a dumper
    should not shoot one at a time. It holds four in a small 'hopper' and it would fling it like a
    catapult"). 3D used to POUR — one element every 0.3 s — because `bbDumpSolution` CONVERGES every
    throw on the cell centre and four real spheres meeting there knock each other off the arc. The
    stagger treated the symptom. `bbDumpCluster` is the 3D solve: `BB_DUMP_BUCKET` (4) seats, two
    ACROSS by two HIGH at `BB_DUMP_SEAT_PITCH`, sitting on the firing edge's own collision
    footprint, all leaving on ONE velocity so the cluster flies PARALLEL and arrives with the
    bucket's footprint. The 2D pipeline is permanent and keeps the converging solve (`BbShot.
    cluster` is the switch, and 2D never sets it) — a 2D flight element collides with nothing, so
    convergence is free there. Measured on the 28-pose tutorial grid: **20 of 28 poses score, 16 of
    them all four, 70 of 112 elements**, against the stagger's 20 of 28 poses. The row at 22 in is
    the honest near edge — the bottom row's arc clips the HIVE structure below the opening while
    the top row goes over it.
  - ⚠️ **A DUMPER HAS NO HOOD AND ITS RELEASE IS STILL FLAT.** `bbDumpZ` is a tipping tray's lip
    (`BB_LAUNCH_Z0` up on the upper body); it does not swing about a flywheel axle. `bbDumpSolution`,
    `bbDumpCluster` and `bbLaunch`'s dumper branch read it, and the ROBOT lane has a leak guard: a dumper's release
    stays flat at every pitch while a turret on the same chassis follows its hood down.
  - ⚠️ **THE BOX TUBE IS A VERTICAL TWO-STAGE SLIDE WITH A CLAW, NOT A TELESCOPING ARM** (owner,
    2026-09-22: "Offset boxtube still looks extremely weird"; four earlier reports on the same part:
    "reaching towards the opening… not extending horizontally", "a lot faster", "way too quickly …
    in a violent way", "still meshes with the flower"). `config.ts`'s "THE BOX TUBE" block is the
    design. What the arm it replaced did, measured on the shipped build:
    - **It never deployed where drivers place from.** A robot flush on a FLOWER foot got 19% of its
      extension at 17° of pitch and stopped there: the deploy cap bisected a safe set that is not an
      interval, and the parked pose failed its own radius test by rounding. 3,550 of 28,928 in-reach
      poses stalled, 3,470 below half. The lane's tip check read the UNCAPPED solve, so it measured
      a pose the renderer never drew and stayed green, and "0 of 5,176 meshing" meant the arm was
      too short to reach anything.
    - The outer tube stayed flat on the deck while four inner stages rotated out of its mouth about
      the pivot, so the stack bent 90° at a joint and the stage tails swung 1.6 in into the deck;
      five sections tapering 1.5 → 0.5 in read as an antenna with nothing at the tip; the stowed
      cradle ran 2.3 in into a centre turret's ring and base plate; its pivot sat inside the new
      end bar; nothing drove anything; and the parked tip stood BESIDE the flower.
    **NOW** (2026-12-26): three nested tubes (1.2, 0.95 and 0.7 in, the OFFSET™ kit's "2-stage" slide) standing
    UPRIGHT inside the frame, `BB_TUBE_INSET` 1.9 in from the edge. The mast's foot is on the low deck and it comes up
    through a square hole in the top panel, inside a bolted flange with a clamp. On the last stage a servo turns a
    three-section arm with a claw, folded along the rail. It used to lean about a pivot at the frame rail with the body
    cut away round it and nothing holding its top. The deploy is one 0.45 s run through `bbBoxTubePhases`: the mast
    goes up, the arm turns to the field side, then slides out over the bore. The claw lands on the bore on every
    in-reach pose and nothing touches the flower's GLB solid at any of 21 eases (RENDER lane). The placement point is
    still `BB_PLACE_REACH` out of the footprint, straight out from the mast. The sprite and the builder's plan draw the
    same boxes (`bbBoxTubeStowedBoxes`).
    ⚠️ **THE STOWED TOWER IS A COLLIDER** (`bbBoxTubeEnvelopes`: flange, mast, arm): every drawn vertex of it is inside
    the compound. The deployed part exists only while the robot is parked on a flower and is drawn outside the
    collider, the dumper mid-throw's bargain.
    Placement is still a proximity action; nothing here is written to the world.
  - **The hood's own feed mouth rotates away from the feed at elevation**, which is why the wrap is
    0.556 rad and not the 1.05 it was: a FIXED feed shoe at `BB_FEED_SHOE_R` spans 146°–202° and
    takes over the entry. It bolts to both side plates, so it is also the rear tie.
  - ⚠️ **THE INTAKE IS OPEN AT ITS ENDS** (`SIM_PATCH` 16; owner, 2026-12-25: "There are no slopes in
    the sides that block the entry yet the pollen cannot go in from the side. It should have acted
    like a vector wheel intake in the first place"). A floor-to-top side plate stood at each end of
    every mouth in both backends, for elements too. Nobody drew it: the drawn arms carry the roller
    above an element's height. A strafe into a line of twenty POLLEN collected 1 to 7 of them in 3D.
    - **WHO MEETS WHAT.** In 3D the plates still exist (`chassis3dArmShapes`) in `GROUP_POCKET`, so a
      wall, a robot and the field meet them and an ELEMENT does not. ⚠️ Do not delete them as
      redundant with the filler: that was tried, and a robot driven square into the HIVE's foot bar
      took up to 2.6° of yaw from some exact poses where it takes under 0.1. In 2D
      `bbRobotSolids` returns no plate unless `world` is a replay from before 16, and
      robot-vs-wall there is the `robotExtents` box as ever.
    - **THE GRIP (`bbIntakeAct`)** reaches an element outboard of the bar's end by less than its
      radius, down to `BB_INTAKE_END_BACK` radii behind the frame's face. The pull is turned round the frame's corner
      (`bbRollRound`), never into it, and in 3D round a side roller's wheel the way the wheel turns.
      The bar's speed is the bar POINT's (`v + ω × r`), so a turn collects. An element is aimed
      `BB_INTAKE_THROAT_IN` inside the throat band, because one aimed at its edge stopped a hair
      outside it. `BB_INTAKE_CROSS_MAX` is 120, over the fastest measured strafe (85 in/s).
    - ⚠️ **AN ELEMENT HOPPING IN THE MOUTH IS TAGGED `flight`, AND `capturePollen` USED TO REFUSE
      IT** after `bbIntakeAct` had chosen it, so it held its feed lane and blocked the ones behind.
      That was most of the 3D jams in front of the robot. It takes one now (`lowFlight`), for a
      standard robot from patch 16.
    - **MEASURED** (sweeper, three mounts and FRONT+BACK, 3D): strafes 1–7 of 20 → 20 of 20, a turn
      into an element 0 of 18 → 18, six in a cluster (48 offered) 31–35 → 44–46, a row on the wall
      with the mouth on it 0 of 12 → 12. Jams (over 1 s in contact, intake on, room left) over 300
      random ten-second drives: 30 → 0 in 3D, 8 → 0 in 2D. Parked with the intake on and an element
      at the end of the bar, the robot turns 0.0006 rad for a POLLEN.
    - ⚠️ **THE GRIP STARTS WHERE A DRAWN WHEEL TOUCHES** (`SIM_PATCH` 18; owner, 2026-12-26: "The vector
      intake has way too much reach. Use the actual geometry"). The bound above is only the outer limit
      now. `bbRollerTouches` asks the hardware: the roller cylinder (`bbIntakeAxle`, the same numbers
      `bbIntakeRoller` draws from), a side roller's circle, or a settled ramp's lip and deck between its
      rails, each plus `BB_INTAKE_SQUEEZE`. A POLLEN is taken from 0.47 in BEHIND the roller line (was
      1.75 ahead) and a NECTAR from about 0.6 ahead; past the end of the wheels nothing is. A strafe
      still collects, from 1.2 to 2.4 in ahead of the frame. One the frame's corner meets first is
      knocked away, so turning on the spot does not collect; driving round onto one does.
    - ⚠️ **A GRIP PUSHES BACK, AND A PARKED ROBOT STAYS PARKED** (`SIM_PATCH` 18; owner: "the robot would
      start spinning by itself with no input very slowly"). The 3D grip wrote a velocity on the element
      and nothing on the robot. With the ramp down and a POLLEN + NECTAR intake, a NECTAR on the deck
      jammed under the robot's own mouth lintel (3.6 in over a deck that needs 4.28) and turned a parked
      robot at 0.064 rad/s. Three parts: the lintel is `mouthSlotZ`; every grip goes through `gripPush`
      (`grip3d.ts`), equal and opposite; and `step3d` stage 8a' holds a robot with no drive command
      against a push under `BB3_PARK_V` / `BB3_PARK_SPIN`. 120 random drives that end parked: 23 drifted
      before, 0 after. Do not write an element's velocity from a mechanism without `gripPush`.
    - **THE BOTS AIM FOR IT.** An element on a wall is only under the wheels with the roller line all but on
      that wall, so `approach` goes in square to it (`BB_AI_WALL_SLACK`). Without that a bot found no pose
      for any wall element and stood still. Hard solo, seeds 7000 to 7011: 223 (290 on patch 17, whose
      reach did the aiming; 246 before patch 16).
    - **LEFT ALONE:** an IMPORT keeps the plates its CAD has and the old grip, so it still does not
      collect on a strafe. A DEPLOYED ramp's rails are real and stay solid. Old replays: every
      rule above is gated, pinned by `scripts/intake-pre16-scenes.ts`.
  - ⚠️ **INTAKING FROM A FLOWER IS ARCHETYPE-AWARE** (owner, 2026-09-20: "intaking from the flower
    should now only be done if it is physically possible"). `BB_INTAKE_KINDS` — `sweeper` /
    `siderollers` / `ramp` (`RobotSpec.bbMech.intake`, `bbIntakeKindOf`) — are three hardware
    variants on the SAME sweeper mouth (`bbMouths`, `bbRobotSolids` stay archetype-blind; a ground
    POLLEN is taken by every build, and in 3D a side roller's wheels carry one met from the side round
    their front). What differs is whether the hardware can reach
    the retrieval opening measured off the CAD: the bottom POLLEN sits on the tiles inside the
    lower bore, 3.55 in tall and open from the plate's field edge back 3.57 in to the peanut
    supports (§9.7 Fig 9-12; the numbers are `config.ts`'s "ROBOT — intake ARCHETYPES" section
    header). A `sweeper`'s roller rides at ~4.5 in, two inches behind the tip line at the tip
    line itself — it never passes the plate edge and its reach (`bbFlowerReachOf`) is `null`,
    always. `siderollers` straddle the POLLEN (reach `[1.15, 2.65]` past the tip line, z
    `[0.5, 2.5]`); a `ramp` (`bbRamp`, an edge-triggered toggle — `RobotState.bbRampOut`/
    `bbRampAt`) slides its BLADE under it once DEPLOYED and SETTLED (`bbRampSettled`,
    `BB_RAMP_DEPLOY_S` after the toggle; reach `[0, 3.54]` past the tip line, and a z band of
    `[BB_RAMP_FLOOR_Z, BB_RAMP_PIVOT_Z]` — the HARDWARE's own band, blade underside to pivot,
    which the 2D z-bite reads; see that constant for why it is not the blade's own silhouette).
    `bbFlowerAtIntake` (`play.ts`) puts the FLOWER's ring centre into the mouth's own frame
    (`mouthAxes`) and asks a BITE — `bbBites` (`flower.ts`), one helper for both axes — of at
    least `BB_FLOWER_BITE` (0.5 in) between the archetype's box and the POLLEN's own extent, in x
    (`reach.out` against `[u−r, u+r]`) and in z (`reach.z` against the bottom element's own
    centre height, read from `ball.z` in 2D — already a centre, `flowerStackZ` — and `ball.z + r`
    in 3D, where `ball.z` is the bottom). At flush (`u = BB_PLACE_REACH`, 2.384 in): side rollers
    bite 1.5 in in x and 2.0 in in z; the ramp bites 2.56 in and 1.80 in against the 2D model's
    own bottom POLLEN; the standoff tolerance past flush is ≈1.17 in for side rollers and ≈2.06 in
    for the ramp. ⚠️ In 3D the ramp does NOT use the z-bite at all: its gate is the ball's own
    height () — see its own bullet below.
    ⚠️ **`u` IS MEASURED FROM THE MOUTH'S OWN OUTWARD BOUND (`uOut`, the roller line — the
    collision footprint's edge on this side), NOT THE BARE CHASSIS FRAME.** The frame sits
    `bbIntakeReach` (3–5 in) further BACK than that, which is where `footprintExtents` actually
    stops the chassis in a real match — measuring from the frame instead left the opening
    physically unreachable by any archetype (a robot driven flush settled ~5.2–5.4 in from the
    ring) and the RETRIEVE tutorial step never completed. `uOut` is where a robot driven flush
    against the foot actually rests, so `u ≈ BB_PLACE_REACH` there — the design intent, reached
    by the collision the field enforces rather than by a pose only a test can teleport to.
    ⚠️ **THE REACH HARDWARE IS A COLLIDER IN 3D NOW** (owner, 2026-09-20: "It should be a
    collider."). It used to be drawing + capture-gate only, on purpose, the same as the Box
    Tube's placement point above — that is GONE for 3D: `chassis3dReachShapes` (`sim3d/bodies.ts`)
    builds side rollers and a SETTLED ramp (`bbRampSettled`; folded, a ramp contributes nothing)
    as real boxes in `GROUP_POCKET` — statics, walls and robots meet them, an ELEMENT does not, the
    same group the intake pocket filler uses — in the AUTHORITY (`addChassis3dColliders`) and in
    BOTH predictors (`predict.ts`'s `fitChassis`; the FULL predictor keeps its own single
    `robotExtents` cuboid for the bare chassis but adds these small boxes on top of it — cheap
    enough that it did not move the 40-tick reconcile budget, measured: baseline 3.0 ms, with side
    rollers live 2.0 ms, with a deployed ramp live 2.0 ms, against an 8 ms budget). A side-roller
    build now stands off a wall by `bbIntakeReach + BB_SIDE_ROLLER_OUT + BB_SIDE_ROLLER_R`
    (measured 13.15 in against a bare-footprint 10.50), not the bare footprint; a wall-flush FULL
    prediction agrees with the authority to within half an inch (measured 0.25 in for side
    rollers, 0.42 in for a deployed ramp, both server-corrected trivially under the 16-in
    `SMOOTH_MAX_DIST` snap threshold). The ramp's collider set is rebuilt at the same SETTLE edge
    `bbRampReady` already gated the flower credit on — `BB_RAMP_DEPLOY_S` after the press going
    in, and immediately (no settle wait) coming out, because a fold only removes solid, nothing has
    to arrive (measured: the collider count changes at exactly tick 18 = `BB_RAMP_DEPLOY_S`·60
    deploying, and on the very next sync folding, and at no other tick). Two of the ramp's parts —
    the crossbar and the two rails — tilt at `BB_RAMP_ANGLE`, which for a FLANK mount is a genuine
    3D rotation (the mount's own yaw composed with the local pitch,
    `quatMul(yawQuat(EDGE_ANGLE[edge]), pitchQuatY(BB_RAMP_ANGLE))`, `math3.ts`) — a bare "rotate
    about Y" cannot say a flank mount's tilt, which is about world X.
    ⚠️ **A WALL-FLUSH SPAWN NEEDED A FIX ON THE SPAWN SIDE, AND THE FAILURE WAS WORSE THAN SLOW.**
    `bbSnapStart` seats an anchor at the bare footprint, so a side-roller build's wheels started
    embedded 2.65 in in the wall on every real anchor whose intake edge faced it — and MEASURED,
    that never resolved: a wheel box sitting low near the floor gives Rapier's own SAT a SHORTER
    escape through the floor (its own 2.5-in height) than sideways (2.65 in), so the correction
    went into the floor collider and the two cancelled every tick — 300 ticks / 5 s, exactly zero
    drift on every axis, not merely slow. `spawn.ts`'s `bb3dStartFootprint` (3D worlds only; `2d`
    calls `bbFootprint` exactly as before) grows the containment footprint `bbFitPose` already
    clamps against by `bbArchetypeWallExtra(kind)` (`config.ts`, a plain scalar so `spawn.ts` —
    main-bundle — need not import the lazy `sim3d/` chunk) on whichever edge the archetype's mount
    already grows, so the SAME clamp that keeps a robot inside the field also backs a
    reach-equipped anchor off before the engine ever builds a collider: MEASURED, zero protrusion
    now on every real anchor × mount × alliance (32 combos), and the settled pose drifts nothing
    (< 0.00001 in) with no yaw over a 90-tick window.
    **2D stays DRAWING-ONLY, and stays that way on purpose**: `bbFootprint`/`footprintExtents` are
    UNCHANGED in both pipelines (2D has no z, the foot is a solid rect there, so a reach part
    cannot be solid without also being solid to a ball it should let pass under) — a wall-flush 2D
    pose still draws the side rollers or the ramp INSIDE the wall, exactly as before; only 3D's
    collision changed. The wire widened for the ramp toggle: `QCommand.buttons` is 16 bits now
    (`BTN_BBRAMP` = 256, `src/net/protocol.ts`), and `packKey` (`src/sim/replay.ts`) carries the
    buttons ALONGSIDE the packed axes rather than inside them — packed in, bit 256 masked to 0 and
    a ramp press was invisible to the replay recorder.
  - ⚠️ **THE RAMP IS SOLID TO AN ELEMENT NOW, NOT JUST TO A ROBOT** (owner report 2026-09-20: "the
    pollen should be getting intaked from the deployable ramp BECAUSE it collides with the ramp
    and slides down... right now, it just looks like the pollen is passing through the ramp").
    The crossbar and rails `chassis3dReachShapes` builds (above) carried `GROUP_POCKET`
    unconditionally, which is the group an ELEMENT never meets — so a deployed ramp was solid to
    a robot and a wall and invisible to the one thing it exists to catch. `Chassis3dShape` grew an
    `elementSolid` flag (`bodies.ts`): the ramp's crossbar and rails set it (default groups, meets
    an element, plus the chassis boxes' own edge break via `chassisBoxDesc` so a ball meeting the
    bar behaves like meeting the frame); side rollers do not (still `GROUP_POCKET` — compliant
    wheels a POLLEN passes BETWEEN, not a bar it meets square on). `reachColliderDesc` (shared by
    the authority and the FULL predictor) picks the group and the collider builder off that one
    flag. **MEASURED**: a ground POLLEN fired at 30 in/s into the deployed bar's plane stops/
    bounces, never crosses it, across the whole tested lateral spread.
  - ⚠️ **THE INTAKE'S OWN PULL REACHES `BB_RAMP_OUT` FURTHER OUT, ONCE DEPLOYED AND SETTLED.**
    (From `SIM_PATCH` 18 the lip or the deck also has to be touching it, `bbRollerTouches`.)
    `bbIntakeAct` (`robot.ts`) gained `BbIntakeOpts.extraReach`, added only to the eligibility
    bound (`g.uOut + extraReach + er + BB_INTAKE_LIP`) — an element sitting anywhere inside the
    ramp's U, on the tiles or resting on the crossbar, is now something the rollers can grip and
    draw in, not just something the bar can shove. `bbIntakeExtraReach(r, time)` is the ONE
    predicate both `play.ts`'s `step2d` and `sim3d/elements3d.ts`'s `elements3dCapture` compute it
    from (`bbIntakeKindOf(spec) === 'ramp' && bbRampSettled(r, time) ? BB_RAMP_OUT : 0`), so 2D and
    3D cannot disagree about how far the pull reaches. **2D has no ramp collider at all** ("2D
    stays DRAWING-ONLY" above still holds) — nothing is solid there, so the extended reach simply
    pulls a ground POLLEN in from further out; a real bar's PUSH is 3D-only.
  - ⚠️ **A `ramp` BUILD'S FLOWER RETRIEVAL IS PHYSICS, WITH ONE GATE AND NO TIMER, SINCE
    2026-09-21** (owner, 2026-09-20: "the pollen should be getting intaked from the deployable ramp
    BECAUSE it collides with the ramp and slides down towards the intake"; "the old ramp works 99%
    of the time. When it does not work, the pollen don't budge... I think it depends on how the
    pollen are stacked"). `flowerRetrieve3d`'s ramp branch turns the lip's ROLLER while the POLLEN
    is still in the bore and takes it the moment the blade has physically LIFTED it — `ball.z >=
    BB_RAMP_LIFT_Z`, the ramp's own underside, which is above the lower plate's 0.354 rim. The
    release is a RE-TAG IN PLACE (same position, same velocity, same height) and `bbIntakeAct`'s
    extended pull (`bbIntakeExtraReach`) walks it down the deck into the hopper. There is no stall
    clock, no proximity release and no teleport of the bottom ball left in the 3D path.
    `derive.ts` carries the other half of that fact: a `ground` element whose bottom is above
    `BB_RAMP_LIFT_Z` is NOT re-claimed into the tube, because `flowerTubeOf` is a bare 2.086-in
    radius and a POLLEN standing on the robot's deck is still inside it. The test is about the
    TUBE, not the robot — inside it a POLLEN rests on the tiles (bottom 0) or on the element under
    it (bottom ≥ 2.8), and the rim carries a NECTAR, which is `element`-tagged from the moment it
    is placed.
  - ⚠️ **THE WEDGE BECAME A FLAT PLOW BLADE, AND FOUR MEASUREMENTS SAY WHY.** The 2026-09-20 wedge
    (lead 0.60, crest 1.00, two tilted boxes centred on their own profile line) never extracted a
    POLLEN by physics at all. `scratch/rampx.ts` drove it in for real — `contactPairsWith` +
    `contactPair`, every manifold named — and `config.ts`'s "THE DEPLOYABLE RAMP" carries the full
    working. In short:
    1. **A tilted box hangs `2·thick·cos(angle)` BELOW its own profile line**, so the "lead z 0.42"
       wedge really reached **0.3067**, under the LOWER RING PLATE's 0.354 top face. A free-shape
       `intersectionsWithShape` NAMES the collider: `LEAD_Z 0.42 -> trimesh z=[-0.199,0.354]
       FLOWER0` at every standoff, `0.50` and up CLEAR. That is the unexplained 0.42 freeze the
       previous pass left open, and its CAD probe missed it only because it sampled the wedge's
       CENTRELINE (`v = 0`), which is exactly where the 3.222-in bore is — the ramp is ±7.57 in
       wide and everything outside the bore's chord is over solid annulus.
    2. **Raising the lead to 0.60 put the lip on the ball's FLANK.** A tilted box's outermost point
       is its end cap's TOP corner, at 0.713. A POLLEN backed by the peanut supports climbs only
       while `(r − h)/d(h) > μ`, i.e. while `h < BB_POLLEN_R·(1 − μ/√(1+μ²))` = **0.637** at
       μ = 0.65 (`Max` of `BB3_ELEMENT_FRICTION` and `PHYS_WALL_FRICTION`). At 0.713 the ratio is
       0.564: the ball SELF-LOCKS. Measured — the chassis stalls **1.47 in short of flush**, the
       POLLEN is driven 0.42 in onto the supports (manifold normals `(0.89, ±0.46, 0)`) and 0.054
       in into the tiles, and its centre never rises.
    3. **A tilted lip's end cap OVERHANGS** (its normal carries `−sin(rise)` of down), which with
       the supports makes a downward-closing V the ball cannot rise out of at any drive strength:
       measured, a stacked column's bottom POLLEN did not clear at a roller speed of **160 in/s**.
       A level blade's leading face is VERTICAL and the ball rides up it.
    4. **A crest is pure cost.** Everything the ball climbs, the column climbs. A settled 8-column's
       bottom POLLEN already sits **0.44 in** toward the wall, perched on the lower bore's rim (the
       cage's 0.548 in of slack, transmitted down) — which IS the owner's "it depends on how they
       are stacked". The blade asks for 0.48 in of lift and nothing more.
    So the deployed ramp is ONE LEVEL BOX, `BB_RAMP_IN` … `BB_RAMP_OUT` (0.85 … 3.54 past the tip
    line), `BB_RAMP_FLOOR_Z` 0.40 underneath and `BB_RAMP_DECK_Z` 0.48 on top, rail to rail wide,
    plus the two rails. The owner's "slight slope up and a larger slope down" is the blade itself:
    the 0.08-in step at the lip lifts the POLLEN onto the deck, and the deck's inboard end drops
    it into the mouth. It is BOXES and not a `ColliderDesc.convexHull` for one reason —
    `groundRoll3d`'s perched-element rule reads a `ConvexPolyhedron` as "a narrow CAD hull" and
    would vibrate every POLLEN resting on the ramp's own deck.
    ⚠️ **THE DECK IS THE HALF THAT DELIVERS.** The old wedge stopped at its drop point 2.29 in out
    and left a 2.29-in VOID between itself and the mouth, so a POLLEN it did lift had nothing to
    stand on and fell back into the bore.
    ⚠️ **THE RAMP PIVOTS ON THE SWEEPER'S OWN SHAFT** (owner, 2026-09-21: "the ramp collides with
    the intake rollers when it is folded up"; and the original spec — *"the hole created by the U
    is where the intake rollers are situated in when the ramp is folded up vertically"*).
    `BB_RAMP_PIVOT_Z` = the roller's axis height THEN (4.5) and `BB_RAMP_PIVOT_BACK` its `u`. (The
    drawn roller no longer turns on it since 2026-12-25; the ramp turns on studs in the pivot plates.) It used to hang 2.3 in UNDER the axle on the same `u`, so a
    folded rail stood across the shaft exactly where it runs from the barrel's end into its
    bearing, and the blade sat 0.77 in inside the r-2.0 flap sweep. On the shaft the rail's eye IS
    the bearing, the rails stand outboard of the barrel's ±7.32, and the blade keeps 4.93 in from
    the axle at EVERY swing angle (+2.93 past the flap sweep; `scratch/rampfold.ts`). Rails 18.7°
    → 36°, 5.8 → 6.9 in; a folded ramp stands 11.4 in. `BB_RAMP_IN` stays 0.85 (2.05 also
    measured 400/400 — the deck's length is not what extracts). Same grid: **400/400**, mean
    0.285 s, an 8-column drains in 72 ticks.
  - ⚠️ **A DEPLOYED RAMP DOES NOT MEET A FLOWER'S RING PLATES** (`sim3d/groups.ts`: `GROUP_RAMP` /
    `GROUP_FLOWER_RING`). Owner report: "it kinda gets caught on the bottom aluminum part of the
    flower and makes the whole robot jump upwards". MEASURED, 171 of 240 drive-ins lifted the
    chassis (to 0.23 in, vz 10 in/s) with NO penetration anywhere: the blade rides 0.046 in over
    the lower plate, and blade-bottom-edge × plate-top-edge is a SPECULATIVE contact with a
    diagonal normal, which a chassis that cannot pitch takes as a hop. No affordable clearance
    fixes it (it scales with speed). A hinged ramp would ride up; this one skips the ring plates
    only — posts, cage, walls, robots and every element still meet it, and the swing guard's
    query carries no groups. After: **0/240**, extraction 400/400.
  - ⚠️ **AND THE LIP IS DRIVEN, BECAUSE NO PASSIVE PROFILE CAN DO THIS.** `rampRollerDrive`
    (`sim3d/flower3d.ts`) raises the candidate POLLEN's velocity COMPONENT along the deck toward
    the rollers to `BB_RAMP_ROLLER_V` (50 in/s) and never reduces it, leaving every other component
    to the solver — a friction drive, which is what the roller at the top of a real ramp lip is,
    on the same motor as the intake. The bound it exists for: a POLLEN met on its flank retreats
    **0.458 in** onto the supports before it wedges, the lip would then need **1.541 in** of reach
    past the ball's centre, and the same supports cap the ramp at **1.156** (measured,
    `scratch/rampsup.ts`: the two `flower_peanut_support` hulls occupy `u 1.19…2.45` at
    `|v| 0.62…1.89`, and the 1.24-in lane between them moves with the driver's own lateral offset,
    so a tongue that fits it is a 0.1-in alignment requirement rather than a mechanism). The only
    lip height that beats it passively is `h ≤ 0.175`, under the plate's own rim.
    ⚠️ **THE DRIVE IS FLAT, AND THAT IS MEASURED, NOT ASSUMED.** Sweeping its rise angle over 400
    real drive-ins at the hardest column height (ONE pollen, dead on the axis, free to retreat):
    **0° 400/400, 10° 381/400, 18° 360/400, 25° 314/400, 35° 193/400, 45° 56/400.** Every degree of
    lift pops the ball off the deck instead of walking it along, and a ball in the air is one
    `derive.ts` re-claims into the tube. A version aimed at the mouth's own SEAT rather than
    straight down the deck measured no better (3 failures in 1200 against 2).
    ⚠️ **AND `BB_FLOWER_RETRIEVE_S` MOVED BELOW THE ROLLER.** It paces how often a POLLEN may be
    TAKEN; with the check above the branch the roller turned for one tick in nine. Every other
    retrieval path still reads it one line before it acts, so no other cadence moved.
  - **MEASURED, the sweep the previous pass owed** (`scratch/rampsweep.ts`, real drive-ins from
    16 in out with the stick held, no teleports; columns staged through the drop point and
    `bbFlowerScatter`, so they LEAN the way a match's do): four FLOWERS × stick 0.35/0.5/0.7/1.0 ×
    lateral −2…+2 in × approach angle −8…+8° × column height 1–8 × legal POLLEN/NECTAR mixes ×
    scatter seed — **400 runs, 400 extracted (100%)**, mean **0.39 s** and p95 **1.10 s** from the
    ramp reaching the opening to the POLLEN being in the hopper, 100% at every column height, every
    approach angle and every lateral offset. Forcing the height instead of drawing it: **h1
    400/400, h4 400/400, h8 398/400** — the two misses are the compounding corner every archetype's
    sweep finds hardest (a lateral offset AND an approach angle in the same rotational sense), they
    are the honest residue of a 1.156-in reach, and nothing in the code papers over them. BEFORE,
    on the same harness: the wedge extracted by physics in 0 of 5 staged columns and needed the
    stall fallback's teleport in every one. **DRAIN**: a full 8-POLLEN column empties completely on
    one held stick in **76 ticks (1.27 s)** — 0.50 s for the first and **0.05–0.20 s** for each one
    after, the column re-seating between each. The fast slice, worst seeds included, is in
    `scripts/smoke-biobuzz/flower3d.ts`; the through-the-blade probe and the ground-capture sweep
    (10 lateral offsets, intake on and off) are in `sim3d.ts`.
  - ⚠️ **THE RAMP SWING GUARD: A DEPLOY OR FOLD THAT WOULD CARRY THE RAMP INTO A STATIC REVERSES**
    (owner, 2026-09-20: deploying into a FLOWER should be refused, "same with un-deploying").
    `bbRampSwingProgress(r, time)` (`robot.ts`) is the ONE eased curve (smoothstep,
    `t²(3−2t)` over `t = elapsed / BB_RAMP_DEPLOY_S`) both the guard and the renderer's own ease
    read, `e ∈ [0,1]` (0 folded, 1 deployed) — `null` when no swing is in flight. **3D**:
    `bbRampSwingShapes(spec, heightIn, e)` (`sim3d/bodies.ts`) builds the crossbar + rails at ANY
    progress `e` about the FIXED PIVOT (`φ(e) = e·(π/2 + BB_RAMP_ANGLE)` from straight up),
    verified to reduce EXACTLY to `chassis3dReachShapes`'s own deployed numbers at `e = 1`;
    `rampSwingBlocked` is a free-floating Rapier shape-intersection query (never a collider on
    any body) filtered to `collider.parent()?.isFixed()` **OR the handle of another ROBOT's body**
    — walls, flower plates/supports, the hive FRAME and every other machine; never the hive tray,
    never this robot's own body (the blade hangs off it and would hit on every tick), never an
    element (sweeping POLLEN is the ramp's whole job). ⚠️ **IT WAS `isFixed()` ALONE UNTIL
    2026-09-21 AND A CHASSIS IS NOT FIXED**, so the query looked straight through one (owner: “I am
    able to deploy the ramp into another robot and phase”) — the deploy was allowed with the blade
    already inside the other machine, leaving the solver two overlapping solids to separate from
    the inside. MEASURED nose-to-nose: refused at 16..24 in of centre separation, deploys normally
    at 26 and beyond; with robots left out of the block set it deploys at every gap down to 16. **2D** (`bbRampSwingStep2d`, `play.ts`)
    has no z or partial-swing geometry, so it tests the FULL DEPLOYED FOOTPRINT rect (SAT) against
    the 2D field's own static rects (`biobuzzColliders.statics`, all `rot: 0`) every tick a swing
    is in flight — which covers "at the press" for free. A hit calls `bbRampReverse`: flips
    `bbRampOut` and re-stamps `bbRampAt` so the SAME curve runs backward from the CURRENT angle
    (symmetric — no snap), and sets `RobotState.bbRampBlocked` so the guard does not re-test for
    the REST of that one swing (it can only retrace ground already proven clear); a fresh press
    clears the flag. ⚠️ **A RIGID ARM ROTATING PAST 90° OVERSHOOTS ITS OWN FINAL REACH MID-SWING**:
    `sin(φ)` peaks at `φ = 90°`, which is BEFORE the arm's resting angle (`90° + BB_RAMP_ANGLE`),
    so the swing's outward reach exceeds the settled footprint's by
    `BB_RAMP_L·(1 − cos(BB_RAMP_ANGLE))` at the peak — MEASURED, a standoff that clears the
    SETTLED footprint's own clearance margin (0 in flush) can still be caught mid-swing (3 in off
    the foot still refused; 4 in and up settle clean). The guard is catching a real transient
    collision a final-pose-only check cannot see.
  - ⚠️ **A RAMP ROBOT MUST NOT BE ABLE TO FREEZE ITSELF** (replay 1dc6eb8f, 2026-09-25: frozen
    from 1:50 to the buzzer). The jam is one contact: the 0.08-in deck held VERTICALLY by a fixed
    body, so the solver pushes the chassis into the tiles, the floor pushes back, and friction on
    that contact holds the robot. Two ways in, both closed in `bbRampSwingStep3d` (`elements3d.ts`):
    - A fold pressed at speed just short of a wall reversed to a deploy that was never tested
      again ("it retraces proven-clear ground"). A swinging ramp has no collider, so the robot kept
      closing and the ramp settled 2.4 in inside the wall. Now only a reversed FOLD skips the test;
      a reversed deploy that hits again folds for good. Standing still, nothing changes.
    - A settled ramp driven across a hive foot bar or frame foot: the chassis clears them, only the
      blade meets them. `rampEmbedded` reads the step's own manifolds on `GROUP_RAMP` colliders; a
      fixed-body contact with `|n.z| > 0.5` deeper than `BB_RAMP_EMBED_DEPTH` (0.05) folds the ramp.
      Measured: 7 of 400 random drives froze this way before, 0 after.
    Once it was in the wall, every fold press reversed instantly, because the ramp was already
    inside the static. That is why the fix is a fold, not a stronger guard. Smoke: "ramp jam:" ×2.
  - ⚠️ **THE RAMP TOGGLE IS DEBOUNCED** (`debouncedPress`, `TOGGLE_DEBOUNCE_S` 2.5 ticks; `RobotState.bbRampUpAt`).
    The same replay held the button through two 1-tick dropouts, one a whole input frame of zeros
    (an empty gamepad read), and each flipped the ramp twice. The fastest real re-press in it was
    3 ticks. Smoke: "ramp debounce:" ×4. Butterfly `driveMode` shares the helper.
  - ⚠️ **SIDE ROLLERS RELOCATED TO THE MOUTH'S OWN EDGES** (owner, 2026-09-20: "situated on the
    edges of the robot, not near the center. It is to funnel things from the edge"). A wheel's
    axis is `bbSideRollerY(mouthHalf)` = `mouthHalf − BB_SIDE_ROLLER_EDGE_INSET`, not the old fixed
    `BB_SIDE_ROLLER_Y` — `chassis3dReachShapes` places the pair at `±bbSideRollerY(axes.half)`.
    `BbFlowerReach` grew `edgeGrip` (`BB_SIDE_ROLLER_REACH` sets `half: null, edgeGrip:
    BB_SIDE_ROLLER_GRIP`): the pair is 12+ in apart on a real chassis and cannot straddle a 2.8-in
    POLLEN, so `bbFlowerAtIntake`'s lateral test becomes "is the POLLEN within `edgeGrip` of
    EITHER wheel's own axis" (`min(|v−wy|, |v+wy|) ≤ edgeGrip`) instead of a centreline band — a
    driver lines an END of the intake up on the opening, never the middle. **A wide (realistic)
    chassis's wheel sits far outside a FLOWER's own plate half-width** (measured: `bbSideRollerY`
    ≈6.4–7.65 in against a 2.976-in plate half-width, at every buildable chassis width) — reaching
    one still works because the ROBOT, not the wheel, is what gets driven off-centre to line it up
    (the tutorial's FLOWER step stages it square to the wall, the wheel level with the opening —
    `flowerMouth`, `tutorial.ts` — and a tank with its intake on a flank parallel to the wall, since it
    cannot strafe in), but a few CAD-derived numbers that assumed the wheel sat near the
    chassis centreline (drive-in standoff, the FULL-predictor wall-standoff comparison) now read a
    wider but still-passing tolerance; their own comments carry the measurement.
  - ⚠️ **SIDE ROLLERS TUCKED IN FRONT OF THE DRIVE WHEELS, 2026-09-20** (owner: "right in front of
    the wheels... not sticking out like that" — the old build hung each wheel on its own outrigger
    off the front brace). `BB_SIDE_ROLLER_R` 0.75 → 1.0, `BB_SIDE_ROLLER_OUT` 1.9 → 0.9: the wheel
    spans −0.1 … 1.9 in about the tip line (was 1.15 … 2.65), its back half now under the side
    arm's own nose and its front poking only 1.9 in past the tip. At flush the x-bite against a
    FLOWER's bottom POLLEN is 0.92 in, a ≈0.42-in standoff-tolerance margin over the 0.5-in
    `BB_FLOWER_BITE` floor — as tucked as the geometry allows without losing the bite;
    `config.ts`'s own header on `BB_SIDE_ROLLER_R` carries the full derivation. The bracket in
    `scene/renderRobots.ts` is a single diagonal gusset from the arm's own nose to the wheel's
    axis now, not a level outrigger off the brace.
  - ⚠️ **SIDE ROLLERS ARE SOLID CYLINDERS NOW, AND THE GATE IS CONTACT, NOT A BOX — 2026-09-20**
    (owner: "the side roller should also be larger in diameter" and "it should also be colliding
    with everything. It is a physical thing"). `BB_SIDE_ROLLER_R` 1.0 → 1.5 (a 3-in compliant
    wheel) and `BB_SIDE_ROLLER_OUT` 0.9 → 0.4, so the wheel spans −1.1 … 1.9 in about the tip
    line — the SAME 1.9-in front poke as before (`OUT + R` unchanged: 0.9+1.0 = 0.4+1.5), the
    extra diameter going backward, further under the side arm's nose. `Chassis3dShape` grew a
    `shape: 'box' | 'cylinder'` field: a side roller's wheel is `ColliderDesc.cylinder(halfHeight,
    radius)` with its axis composed onto world Z (`reachColliderDesc`'s `CYL_AXIS_Z`, a fixed
    +90°-about-X quaternion — Rapier's own cylinder stands on local Y), in the DEFAULT collision
    group (`elementSolid: true`, same as the ramp's bar) rather than `GROUP_POCKET` — it meets an
    element, a wall, another robot, everything, and can never overlap a POLLEN. MEASURED: a
    30-in/s ground POLLEN fired head-on at a wheel deflects, never crosses it; between the wheels
    it still enters the mouth exactly as before.
  - ⚠️ **A SOLID WHEEL CANNOT OVERLAP THE POLLEN IT GRIPS, SO THE RETRIEVAL GATE IS A CONTACT
    RADIUS NOW, NOT THE OLD X-BITE BOX** — the box test assumed the wheel and the ball could sit
    dug into each other by a fixed depth, which stopped being true the instant the wheel became a
    real collider (a previous pass on this date found a real drive-in no longer landed inside the
    old ≈0.42-in window and papered over the mismatch by teleporting the robot in the smoke check).
    `bbFlowerAtIntakeMouth` (`play.ts`) tests the xy distance from a wheel's own axis to the
    POLLEN's centre against `BB_SIDE_ROLLER_GRIP` (`R + BB_POLLEN_R + BB_SIDE_ROLLER_CONTACT_TOL`,
    ≈3.25 in) AND the existing Z-BITE, same predicate in 2D (which has no solid wheel, so the
    robot CAN overlap — the same ≤ test, with no lower bound, still works) and 3D. The drive-in
    smoke fixture was restored to a REAL drive (no analytic reseat), tolerance re-measured at
    1.6 in (was 1.5 at the smaller wheel).
  - ⚠️ **THE POLLEN COMES OUT PHYSICALLY HERE TOO, GENERALISING THE RAMP'S OWN RELEASE — AND
    GETTING THE RELEASE POINT RIGHT TOOK THREE WRONG ONES, EACH MEASURED.** `flowerRetrieve3d`'s
    `siderollers` branch releases the bottom POLLEN as a `ground` element (never `capturePollen`s
    outright) exactly like the ramp's, and `bbIntakeExtraReach` grew a `siderollers` term
    (`BB_SIDE_ROLLER_OUT + BB_SIDE_ROLLER_R`) so the intake's own pull reaches out to sweep it in.
    Where to put it took three measured failures: retreating along `u` (toward the chassis, past
    the flower's own axis) ran the release straight into the wheel's own new solid body — MEASURED,
    a continuous drive through that overlap threw the element clear across the field the next tick
    (Rapier's own deep-penetration recovery, not a bounce); retreating further, to just behind the
    wheel's own inner edge (mirroring the ramp's own offset), found the pocket a side-roller
    archetype retreats into is only `bbIntakeReach` deep (3 in) and the wheel's span already
    reaches 1.1 in into it — MEASURED 0.2 in of headroom, not enough for a 2.8-in POLLEN to occupy
    without also touching the frame face; and leaving the release exactly at the flower's own true
    position (on the theory that a gripping wheel already presses in a little, which Rapier
    resolves as an ordinary contact force) MEASURED WRONG THE OTHER WAY — the ball's world position
    had not moved, so `derive.ts`'s tube test re-tagged it `element`/`flower:i` again the very next
    tick, invisibly (the stack never shrank). The release that works leaves `u` UNCHANGED (the
    true position already sits ≈0.5 in past the wheel's own outer edge — that is the contact
    condition) and shifts `v` toward the mouth's centreline by `BB_SIDE_ROLLER_RELEASE_CLEAR`
    (`BB_FLOWER_OPEN_R + 0.3`), landing inside the retrieval opening's own documented OPEN band
    (`config.ts`'s "the full plate width" — no support stands in it at this height) and clear of
    the wheel's lateral span in the same move.
  - **Verified by real driving, no teleports** (owner ruling — the retrieval-rate sweep):
    driving a `siderollers` build (front mount, mecanum) at 0.4–1.0 stick into F1's foot, intake
    held, over a lateral offset × approach-angle × stick × column-height (1–8) × seed sweep (135
    combinations: offset ∈ {`bbSideRollerY` ± 0, 0.8, 1.5 in}, angle ∈ {0, ±10°}, stick ∈
    {0.4, 0.7, 1.0}): **71.9% retrieved, mean time-to-first-pollen 0.80 s** once the offset/column
    dimensions alone are swept (a straight-on, `angle = 0` approach is **100%**, 45/45).
    Every failure is at `angle = ±10°` where the initial heading error compounds with the lateral
    offset in the SAME rotational sense (an angled approach starting already offset toward the
    side it turns away from); the opposite pairing (offset and angle opposite sign) mostly still
    lands. A centred approach (the mouth's own centreline on the flower, neither wheel on it)
    retrieves NOTHING, as designed. This is short of the ≥95% target across the full envelope —
    the compounding failure mode at a combined offset+angle is a real, measured limit of the
    current contact radius rather than a bug, and is left here as the open item for the next
    tuning pass rather than a claim this session did not earn.
    That sweep is a SAVED SCRIPT now — `scratch/sidesweep.ts`, the same 135-cell grid (`SS_ALL=1`
    runs all four FLOWERS per cell, 540) with the skew modelled as a straight approach AT the
    angle that ENDS on the lineup pose rather than a heading error held blind for 16 in, which is
    a driver aiming from one side rather than simply missing. It reproduces the envelope at
    **73.3 % overall, 100 % straight-on**, −10° 80 %, +10° 40 %.
  - ⚠️ **HOW FAR THE WHEELS HAVE TO STICK OUT — 1.004 in IS THE FLOOR, 1.65 IS SHIPPED, AND THE
    BRACKET MAY NOT COVER THE WHEEL** (owner, 2026-09-21: "do the side roller wheels need to stick
    out that much for flower intaking? it looks ugly and not the most realistic in terms of
    packaging"; and again, rejecting a first pass that kept 1.90 and answered with packaging alone:
    "The side rollers are rendered as being covered and still sticking out a ton. It cant be
    covered fully because it needs to actually touch the balls"). `config.ts`'s own header on
    `BB_SIDE_ROLLER_R` carries the full working and both tables.
    - **What the chassis stops against is the FLOWER's own ring plates, on the TIP LINE.** A
      BIOBUZZ chassis is one RECTANGULAR PRISM to a static (frame + lintel + `chassis3dArmShapes` +
      `chassis3dPocketShapes`), so its whole front face stops at `uOut`. Probed off the real 3D
      colliders (`scratch/srgeom.ts`), in the approach frame: the LOWER RING PLATE is `u ≤ 2.404`,
      `z −0.199 … 0.354`, the MID PLATE `u ≤ 2.415`, `z 3.904 … 5.254`, and between them the
      retrieval window is clear back to the peanut supports at `u −1.185`, the full ±2.976 plate
      width. A real square drive-in settles at `uTip` **2.4145** — `BB_PLACE_REACH` to 0.03 in.
      Only the wheel (z 0.5 … 2.5) gets through the window, so its FRONT must stand
      `2.404 − BB_POLLEN_R` = **1.004 in** past the tip line to touch the bottom POLLEN at all.
      Relieving the arm nose to get deeper is not available: the pocket filler is what stopped a
      fork driving over the hive's foot bars.
    - **Above that floor the reach buys recovery from YAW, and two populations disagree.** A
      chassis driven into a FLOWER meets the ring plate over only ONE SIDE of its own width — the
      driver is offset `bbSideRollerY` to put a wheel on the opening — so the normal force is a
      long lever and the settled pose picks up **18–22° of yaw**, which swings the gripping wheel
      out. `scratch/sidesweep.ts`, real drive-ins, no teleports:

      | protrusion | 1.90 | 1.85 | 1.80 | 1.75 | 1.70 | **1.65** | 1.60 | 1.50 | 1.45 | 1.40 |
      |---|---|---|---|---|---|---|---|---|---|---|
      | held-intake, all 540 | 73.3% | 68.5% | 64.4% | 60.0% | 63.9% | **63.9%** | 57.6% | 60.0% | — | 60.0% |
      | held-intake, straight-on | 100% | 100% | 100% | 100% | 100% | **100%** | 99.4% | 100% | — | 100% |
      | PARK then intake (36) | 61.1% | — | — | — | — | **58.3%** | 44.4% | 33.3% | 0.0% | 0.0% |

      The held-intake sweep alone would allow **1.40** — a driver holding the trigger takes the
      POLLEN on the way in, mean 0.24 s — but a driver who rolls up and only THEN presses it gets
      nothing at all below 1.45. **1.65** is the largest cut that costs neither population
      anything measurable. `scripts/smoke-biobuzz/flower3d.ts`'s F1 drive-in fixture is the
      canary: driven in with the intake OFF and asked once at the settled pose it bites at 1.90
      and at no smaller value at all, so it now holds the trigger through the drive and its own
      header carries this table.
    - ⚠️ **AND THE WHEEL FRICTION EXPERIMENT IS RECORDED AS A FAILURE, NOT A FIX.** A free-spinning
      compliant wheel should roll along a wall rather than grab it, and the far wheel really does
      reach the wall beside a FLOWER (probed at the settle, 0.036 in of penetration), so the
      cylinders were given `friction 0` with `CoefficientCombineRule.Min` — the tile plane's own
      trick, which reads 0 against a wall/static/robot while an ELEMENT's MAX still outranks it.
      MEASURED, 540 runs either way: **324/540 both**, not one run flipped, settle moved 0.002 in.
      The yaw is a NORMAL-force moment off the plate, not a friction moment. Reverted; the reason
      is in `reachColliderDesc`'s own header so it is not re-tried blind.
    - **The wheel hangs on its own motor's shaft** (2026-12-25), under a plate bolted beneath the front
      brace and the side plate's nose (`bbSideRollerMount`, `config.ts`, which the 2D sprite draws too).
      Past the tip line the plate and motor are inside `BB_SIDE_ROLLER_BOSS_R` of the axis, both are
      above the wheel and nothing is beside or below it, so the whole tread is open. It replaces a rear
      yoke of two straps that left 223°. The tread is ribbed rubber whose extremes are the solid's.

- **Verification:** `scripts/smoke-biobuzz/sim3d.ts` (SIM3D lane: seam, drive parity, two-run
  hash, conservation, containment with `containmentFixes === 0`, CCD, capture, launch into either
  up cell, 18/29-in clearance, tip/spill, perf ≤ 1.5 ms, CAD probe agreement) and `render.ts`
  (RENDER lane); `scripts/scene-preview` (side-by-side 2D/3D page with a named-object check);
  `scripts/field-cad/preview` (GLB viewer). In an automated browser, drive the game through the
  live `GameController` (React fiber from the canvas) and judge progress by `world.tick`, since
  `requestAnimationFrame` only advances when a paint is forced.

---

# SECTION 11 — G407 OVER-CONTROL, AND THE TWO WAYS IT WAS UNREACHABLE

`src/games/biobuzz/penalties.ts` is the engine; read its header first. This section is only the
part that was BILLING NOTHING, because both halves of it are the kind of bug a passing test
suite hides.

⚠️ **OWNER REPORT 2026-09-21: "Overpossession penalties are not being given right now."** It was
true, in the two places the owner actually plays, and twenty placed G407 fixtures were green the
whole time. MEASURED (`scratch/g407probe.ts` — a driven six- and eight-element herd, empty and
full hopper, intake on and off, AUTO / TELEOP / free drive, both pipelines):

| pipeline / phase | peak per-element hold | count reached | billed |
|---|---|---|---|
| 2D, AUTO + TELEOP | 1.27 s | 6 (10 with a full hopper) | WARNING + STRATEGIC MAJOR |
| 2D, free drive | **0.00 s** | 0 | **nothing** |
| 3D, every phase | **0.00 s** | 0 (4 with a full hopper) | **nothing** |

Two independent causes, one per broken row. Neither is a tuning question and neither was
reachable from a hand-advanced fixture.

- ⚠️ **IN 3D A PLOWED ELEMENT IS TAGGED `flight`, AND BOTH HALVES OF THE RULE READ THE TAG.**
  `derive.ts` calls an element airborne when its bottom is off the tiles by `AIRBORNE_Z` (0.05 in)
  or its `vz` exceeds 1 in/s and it has not read at rest — a fair description of a ball in the air
  and ALSO of a 3-in ball being shoved across a tile seam, because **a plowed ball SKIPS**.
  Measured on a driven herd, the element was tagged `flight` on **14.3%** of the ticks it was in
  chassis contact, interleaved with the `ground` ones every few frames. `controlledArtifacts`
  filtered the field to `ground`, so a skipping element was not a candidate to be counted; and
  `bbSweepControlClocks` treated a non-`ground` element as GONE and **deleted** its hold, anchor
  and carry, so every skip reset the confirm clock to zero. That is why the hold peaked at
  exactly 0.000 against a `POSSESSION_CONFIRM` of 0.45 — not "nearly", *never*. **And every
  server-connected match is 3D** (the 2026-09-18 ruling above), so G407 was unreachable in every
  room on the server, by construction.
  The fix is `ControlGeometry.loose` — a fourth slot on the shared interface, defaulting to
  `b.state.kind === 'ground'` so DECODE and Chain Reaction are byte-identical — and
  `bbLooseElement`, which asks the physical question the tag was standing in for: is it loose,
  and is it on the floor. `ground` always is; `flight` is too when its bottom is under
  `BB_CONTROL_SKITTER_Z`. **`bbSweepControlClocks` MUST use the same predicate** — a sweep
  stricter than the count deletes the clock of an element the count is still looking at, which
  is the whole of the second half of this bug.
  ⚠️ **THE `flight` ARM IS GATED ON THE 3D SOLVE AND THAT IS NOT SUPERSTITION.** The 2D pipeline
  is PERMANENT and has no skip — a `ground` element stays `ground` from the moment it lands — so
  the arm buys it nothing, while a 2D arc's descending tail does pass through the band. Taking it
  out of 2D is the difference between a fix and a fix plus a change nobody asked for.
  **`BB_CONTROL_SKITTER_Z` (2 in) is MEASURED** (`scratch/skitter.ts`, four seeds × three
  headings): over 14,340 ticks of chassis-on-element contact while plowing, the element's bottom
  never rose above **0.92 in**; over 246 ticks of a real shot passing over a chassis in plan, it
  was never below **7.60 in**. The two distributions do not touch, so the constant is a gap and
  not a threshold — it sits 2.2× above the skip and 3.8× below the lowest shot, and neither
  number has to be re-measured to the inch for it to keep holding.
- ⚠️ **FREE DRIVE COUNTS** (and DECODE got here first, for the same reported reason — see the
  "FREE DRIVE COUNTS" paragraph in `src/sim/penalties.ts`). `freeplay` fell through this engine's
  "no fouls outside the played periods" guard, so the whole of Section 11 was inert in the mode
  people practise in. Free Drive is DRIVER PRACTICE, and practising without the fouls a match
  would give you is the opposite of practice. The phase-specific rules stay inert on their own
  terms rather than by a second list: G402 tests `isAuto`, G407 and G421 are about what a robot
  is doing right now, and — the one carve-out — **G410 is explicitly unlocked in `freeplay`**.
  Its cue is written as "unlocked WHEN teleop is inside 1:00" and negated, so every other phase
  is locked BY DEFAULT, which is the safe direction in a match and the wrong one in a mode with
  no clock to be early against: without the carve-out, opening free drive made every NECTAR ever
  placed in a FLOWER in practice a MAJOR.

**FALSE POSITIVES — 0, on every carve-out shape** (`scratch/g407fp2.ts`, six seeds each, clumps
of six and eight, both pipelines): a POKE that touches and reverses inside `POSSESSION_CONFIRM`,
a DRIVE-PAST that clips the clump with a flank in transit, and PARKING against a clump for six
seconds all bill **nothing**. The BIOBUZZ tutorial — whose worlds are FREE DRIVE, i.e. exactly
the mode just opened — bills **0 G407 lines over all seven steps × both alliances × both
pipelines**, ten seconds of scripted driving each.

**AND THE RATE ON REAL PLAY IS THE 2D RATE.** The honest control here is free: 2D match play was
already billing this rule and had been shipping, so it is the accepted baseline. Over 8 seeded
2v2 AI-vs-AI matches per cell, 60 s of TELEOP, four bots driving:

| tier | 2D warnings / majors | 3D warnings / majors |
|---|---|---|
| easy | 15 / 0 | 13 / 1 |
| medium | 11 / 0 | 12 / 0 |
| hard | 12 / 0 | 9 / 0 |

3D now sits inside the 2D band rather than at zero. No threshold was invented to get there — the
3D pipeline was made to agree with the one that has been enforcing this rule all along.

**EGRESS.** No new `World`/`RobotState` field, but `world.penalties.{ballHold,ballAnchor,ballCarry}`
rode every 3D snapshot as EMPTY objects before (the sweep wiped them each tick) and now carry
entries, and `slimWorld` keeps `penalties` verbatim. Measured, 2v2 3D, hard bots, 1,800 snapshots
at 30 Hz: **+257 B/snapshot raw** (3.7% of a 7.0 KB frame), **+135 B/snapshot deflated**
(**+3.94 KiB/s per client**, 6.35%) — and that deflate figure is a CEILING, since it is measured
per frame while the server runs `permessage-deflate` with context takeover and these maps are
highly repetitive across frames. If it ever has to come down, the lever is stripping the three
maps from `slimWorld` (they are read by the penalty engine alone), which is a netcode change and
a prediction-divergence question, not a rules one.

**Verification:** `g407DrivenChecks` in `scripts/smoke-biobuzz/rules.ts` — 34 checks. It
deliberately breaks that lane's "do not drive" doctrine for the same reason `g402DrivenChecks`
does, and it is the same class of bug a second time: a placed fixture cannot fail for a rule that
never reaches a robot which had to drive. It asserts the billing AND the three carve-outs on a
driven robot, in both pipelines and all three live phases, and it asserts the per-element hold
clock actually latched rather than only the tally. ⚠️ The `loose` predicate itself is checked
KINEMATICALLY and must stay that way: `state.kind` is DERIVED from height and motion every tick,
so a driven fixture that hand-tags a row `flight` has it re-tagged before the next penalty pass
reads it, and the run then measures the tagger instead of the rule.

## 2026-09-22 — NEITHER G402 NOR G407 IS CAPPED PER MATCH ANY MORE

Owner ruling, superseding both "per MATCH" readings of Table 10-4: "right now you can only get
penalized once for crossing and tapping a robot in auto. Fix that. Also overpossession
penalties." Both per-robot latches are gone from `penalties.ts`.

- **G407** bills every STRATEGIC instance: each 6+ streak sustained past `BB_MOMENTARY_S`, and
  each 5+ instance from the second onward. From `SIM_PATCH` 30 one instance draws one MAJOR at most,
  and an unbroken hold is one instance however long: see "LET ONE GO" below. `bb.g407[robot]` counts them for the HUD's
  `controlMajor`; `bb.held[robot].g407billed` is still written, for a client from before the count.
- **From `SIM_PATCH` 30 one crossing into two robots is ONE MAJOR**: a crosser that paid inside the window is not billed for
  a second victim, and a hit after it is a new one. ⚠️ The recommended answer, awaiting the owner's OK: it narrows "every
  distinct instance bills". `paid` in `updateBiobuzzPenalties` is the line to take out.
- **...and a robot SHOVED over the line does not pay** (`putThere`, `docs/area/decode.md`, G402). `bbShovedAcross` asked only about
  this tick's sticks, so an attacker that let go handed its victim the MAJOR.
- **G402** bills every crossing, and what makes two ticks one instance is a RE-ARM WINDOW
  (`BB_G402_REARM_S`, 1 s) kept on `world.penalties.episodes` — DECODE's own episode debounce,
  not `foulEdge`, which this rule no longer uses. It is there because the contact test flickers:
  measured over a 908-duel sweep, head-on rams never flicker, but angled and offset ones go clear
  for up to **0.78 s** mid-hit while the two footprints stay within **3.4 in**. That band drifts
  with the chassis — an earlier sweep, one dimension different, peaked at 1.53 s — so the window
  is sized to the flicker rather than to the widest thing ever seen: too long swallows the genuine
  second hit the owner reported, which is the worse direction to be wrong in.
- The rules lane's `bill()` now advances `world.time`, because `step.ts` does and the window is
  measured against it. A fixture with a frozen clock holds every window open forever.

## 2026-12-30 — PINS ON THE HIVE BARS, AND G409 FOR WHAT A ROBOT KEEPS (`SIM_PATCH` 30)

- **G421 sees the HIVE frame bars** (`bbPinPath`). The pin test looked at one point `PIN_WALL_SLOP` (3 in) past the robot, and
  a bar is 1 in thick, so it looked straight past it: a robot held on a bar that pushed back was not pinned, and one that
  drove itself into the bar cost whoever leaned on it 20 points every 3 s. It looks every half inch on the way now. DECODE's
  own test is unchanged.
- **G409 warns for a spilled element the robot KEEPS**: in its hopper, or riding on its frame, within `BB_G409_KEEP_S`
  (1.5 s) of touching it first (`bbTouchSpill`, `bbSpillKept`, `bb.caught`). One that bounces off is free: four 3D bot matches drew 51
  warnings before and 5 after. Never for a practice dummy, nor while robots are off. ⚠️ The recommended answer, awaiting the
  owner's OK: the manual says "catch or deflect", and it was once PER ELEMENT touched. `st`, `kept` and the test of
  `kept` in `bbSpillKept` are what to take out.

## 2026-12-30 — LET ONE GO: A BUMP IS FREE, TAKING A FIFTH WITH YOU IS NOT (`SIM_PATCH` 30)

Baron's ruling, for both games. The manual gives no times, so every number here is ours, and they are shared
constants in `src/config.ts`. `overGrace` (`src/sim/penalties.ts`) decides WHEN too many is a violation;
`controlledArtifacts` still decides WHICH loose elements are herded. A game passes it an `OverRule`: its limit, its
lowered mouths and its solids.

| the fifth is | called after |
|---|---|
| in the hopper, riding on the frame (`bbAboard`), or in a LOWERED mouth and going with the robot | `POSSESSION_TAKE_S` 1.5 s |
| in a lowered mouth and trapped on a wall, a FLOWER foot or a HIVE frame bar, with the stick pushing into it | `POSSESSION_WALL_S` 2 s |
| pushed on a flat side, or behind another element | `POSSESSION_SHOVE_S` 3 s or `POSSESSION_SHOVE_DIST` 72 in (8 ft from first contact) |

- **It is one clock per robot**, from the tick the count passes four, and it drains at `POSSESSION_LEAK` so flicking a pile
  along adds up. `pen.over[robot]` is `{ t, n, c }`: the share of the grace spent (1 is called), the count now, and per
  element how much of the 24 in below it has come.
- **The driver is told before the call, and until the count is legal again.** The event log pins `HOLDING 5 · LET ONE GO` (`HOLDING 6 · LET 2 GO`) for the
  driver's own robot while `n` is over the limit, for half a second at least, in DECODE from four too (`overLine`,
  `docs/area/ui.md`). Once called, `CONTROL 5+` shows too, for 3 s, or `CONTROL 5+ MAJOR` for 3 s after each MAJOR. All three
  holds are on `world.time`, so they end in free drive as well.
- **Letting go stops it at once.** A loose element counts only while the robot is moving and not backing off it, or is
  pressing it on a wall. Letting go 1 s after the cue, by stopping or backing off, drew nothing in 108 of 108 driven runs.
  A clock that ran on through `POSSESSION_BRIDGE_S` warned drivers who had already let go.
- **An opponent cannot buy it.** A loose one does not count while an opponent is up against the robot
  (`POSSESSION_SHOVED_GAP`) and driving into it and toward the element (`POSSESSION_SHOVED_STICK`), unless the robot's own
  stick is half in or more toward the element (`POSSESSION_OWN_STICK`). A robot herding at full stick is called whoever
  is touching or following it.
- **"Going with the robot" is the herd test OR 24 in in the mouth at any speed** (`POSSESSION_CREEP_DIST`). The herd test
  never sees a push under 22 in/s, so creeping a fifth up the field was free. The distance is per ELEMENT: kept per robot,
  ploughing one pile made the next ball it met count on contact.
- **A ball stops counting 0.5 s after contact ends** (`POSSESSION_BRIDGE_S`, in `controlledArtifacts`, so DECODE too). The
  hold used to outlive the contact by up to 9 s, and drew MAJORs with nothing near the robot.
- **THE LADDER, one per robot for the whole match** (Baron's ruling, 2026-12-31; ⚠️ awaiting the owner's OK). The times above
  are for the first time only.

  | time over | draws |
  |---|---|
  | 1st | WARNING |
  | 2nd | MAJOR and a YELLOW CARD |
  | 3rd | MAJOR and a second YELLOW CARD, which is a RED (§10.6.1) |
  | after that | MAJOR |

  Once warned there is no time to let one go (`overGrace` reads `pen.overFoul`; only the wall keeps its 2 s, and one that
  lands on the robot its 1.5 s). A YELLOW from G408 counts: the next step is then the RED.
- **HOLDING ON COSTS NOTHING MORE.** A "time" lasts until the robot has let the extra ones go for `BB_CONTROL_REARM_S`, so
  eight held all match is the WARNING alone. `bb.g407hold[robot].ids` remembers WHICH ones they are, and `bbStillWith` says
  whether it still has them: against it, or rolled on up to `BB_ROLL_ON` ahead of it. Backing off or turning away from them is
  letting go, stopping is not. The CONTROL count drops to the hopper when the robot stops, and by that count one push with
  two pauses in it was a RED; counting whatever lies near the robot instead kept a time open beside an unrelated POLLEN.
- **LAUNCHING WITH SIX OR MORE ON THE ROBOT** (`BB_G407_SHOT_N`, `bb.g407hold`) turns a time that drew only the WARNING into a
  MAJOR and a YELLOW CARD, once, however many are launched. This is the manual's (A): "CONTROLS 6 or more SCORING ELEMENTS,
  moving them to a scoring location". Six that have been off the robot for `POSSESSION_BRIDGE_S` do not count. With five it is nothing more: the manual names no price for scoring them.
- **It is stricter than the manual** in one thing: that gives G407 one MAJOR and one YELLOW CARD per MATCH. The other STRATEGIC
  tests (6+ for 3 s, a second long five, a third short one) are only for worlds before `SIM_PATCH` 30.
- **Known gaps.** A full-speed run up the field ends before 1.5 s is up. Pulses of half stick or more throw the ball 5
  to 25 in ahead, so it is in the intake for under a quarter of the run and one crossing draws nothing. Two partners each
  have their own clock. Tapping extras along on a flat side with pulses, and creeping them on a flat side under 22 in/s, are
  still free, as before.
- **Measured** on 12 careless bot matches (`controlGuard` off, 2D and 3D): 32 warnings before, 1 now, for a POLLEN that
  rode on top of a full robot for 1.5 s. The ladder draws none of them a MAJOR: 24 more careless matches and 18
  with the bots as they are, no G407 past the WARNING.

**THE AUTO-TO-TELEOP BREAK.** Robots are frozen for it, so what was billed at the buzzer is the same instance when play
resumes, and what was still being counted is forgotten. `holdEpisodes` keeps the live episode keys current, `bb.foulEdge`
and the live G408 instances are kept, and the herd, grace and pin clocks are cleared. An over-possession still held is the same one. Before, the first tick of TELEOP
billed a NECTAR in a FLOWER, a held pile and a held opponent NECTAR all over again. A held opponent NECTAR keeps its one
WARNING, and its 3 s to be ejected run from the start of TELEOP. Checks: the CONTROL lane (`overGraceChecks`, `breakChecks`).

---

# AI DRIVERS (`src/games/biobuzz/ai/`) — Day 3, plan §6; rewritten 2026-09-22

`GameSimModule.bot` is filled for BIOBUZZ and absent for DECODE and Chain Reaction. Three tiers
(`easy` / `medium` / `hard`), ONE policy: `tiers.ts` is a table of numbers the single state machine
in `policy.ts` multiplies or branches on, so "Easy is a worse driver" never becomes "Easy is a
different program". **No tier may read anything a lower tier cannot** — difficulty is execution
(speed, reaction delay, where it shoots from, how it picks targets), never information. **And no tier
is allowed to be broken**: the stuck test, the reachability test and the foul guards are the same
for every tier.

**Measured, 3D, 20 seeds a cell (`npm run bench:ai`).** Solo = one bot against an idle robot; 2v2 =
four bots of one tier, points per alliance.

| | solo easy / medium / hard | 2v2 easy / medium / hard | max stuck run | fouls / alliance |
|---|---|---|---|---|
| before (every bot on the default chassis) | 25.8 / 48.0 / 62.4 | 55.1 / 88.9 / 90.3 | 24–76 s | 1–14.5 pts |
| after (roster builds) | 95.5 / 181.4 / 247.6 | 137.0 / 230.3 / 260.2 | ≤ 4 s | 0–2 pts |
| 2026-09-26 pass (FLOWER by rate, stand grid, rolling elements, tuned weights) | 102.5 / 186.4 / 252.8 | 134.4 / 244.0 / 287.9 | ≤ 4 s | 0–2.5 pts |

The 2026-09-26 pass, paired on the same 20 seeds against the code before it: 2v2 hard +24.8 ± 6.2,
medium +17.0 ± 5.5, easy +7.4 ± 3.8; solo within noise (hard +3.0 ± 5.5). **Head to head** against
the previous policy — the measurement that matters for a 2v2, because both alliances draw on one
pool of elements — HARD wins by 9.7 ± 2.3 a match (105–84–3 over 192 matches, each seed played
twice with the policies swapped), MEDIUM by 12.8 ± 3.0 (57–37–2 over 96).

The old HARD bot was stuck for 63 s of every match on average (a 12-s corner press in almost every
one) and EASY stood idle for 113 s of 150. Head to head now, 12 seeded 2v2s each: HARD beats EASY
12–0 (margin 154), MEDIUM 11–1 (margin 64), and MEDIUM beats EASY 12–0 (margin 99).

- **The memory is the CALLER's.** `bot.create(world, robotId, tier, seed)` returns a `BotSeat`; the
  caller (the controller in practice, `Room` on the server, the LAN host worker) calls
  `seat.step(world)` ONCE per tick before `biobuzzStep`, puts the result in the command map, and
  **records it exactly like a driver's** — so a replay of a match with a bot in it re-simulates with
  no bot at all. Nothing about the bot is written to the `World`. There is deliberately **no
  memoryless `drive`**.
- **The robot is the driver's too** (`BotDriver.build`, `ai/builds.ts`). Six roster builds — every
  launcher, five drivetrains, sweepers and side rollers on three mounts, two Box Tube builds — each
  a coercer FIXED POINT, legal at every anchor, ≤ 18 in tall so it drives under the HIVE. The pick
  is a pure function of `(seed, robotId)` (the tier does not pick the robot), so the bots of one
  match are always different robots. `game.ts` calls it with the practice seed; `Room.startMatch`
  draws the match seed BEFORE laying out the seats so it can do the same, and a rematch keeps the
  robots it had (it reuses `matchSetups`). A host may place the bot and lower its preload in the lobby:
  the pose was drawn for another chassis, and a custom BIOBUZZ pose is not snapped at spawn, so
  `BotDriver.fitStart` makes it G304-legal at START. `RobotSetup.preload` (0 to 3, ABSENT = 4, bots only)
  leaves the rest in the alliance's LOADING ZONE beside any no-show's, ids and the count of 40 unchanged;
  a replay with one is stamped format 7, since an older build drops the field.
- ⚠️ **`ai/` IS SIM CODE AND IT IS IN THE MAIN CHUNK.** No DOM, no clock, no `Math.random`, no
  `process`, no `import.meta`, and nothing from `sim3d/` but `tilt`. The AI lane greps for all of
  it. **It never reads `world.rngState`** (the lane's `Proxy`); its randomness is its own mulberry32
  chain seeded `(matchSeed, seat)`. Commands leave through `localizeCommand`, and the bot re-decides
  every `BB_AI_DECIDE_TICKS` (6) and holds in between.
- ⚠️ **SHOOT FROM WHERE IT GOES IN, NOT WHERE THE VERDICT SAYS YES.** `bbFlightEnters` is the 2D
  ballistic model; under the 3D solve a shot from inside 24 in or from the side clips the cell and
  the frame. Measured over 247 match shots of the old policy: 56 % in, 5 of 79 from inside 24 in.
  Off a grid of stands the turret is 100 % at 30–48 in within 30° of the mouth normal, the dumper
  at 30–42 in within 45° (`BB_AI_TURRET_D` / `BB_AI_DUMP_D`, `ai/tuning.ts`). In 2D the dumper's
  band stops at 41 in (`BB_AI_DUMP_D1_2D`): the tuned 45.5 is 3D's, and in 2D a bot parked past 42
  and held its fire. A turret also shoots
  on the move, but never CLOSING on the cell: tangential and receding shots are 24/24 at every
  speed, closing ones 0/6 at 40 in/s (`BB_AI_MAX_CLOSING`).
- **Count to the TIP** (`tipSense`): fire what the cell needs and keep the rest, never fire into a
  tray that has tipped but not released, and walk to the far cell while the tray swings.
- **A goal is CHECKED and a route is PLANNED** (`ai/geom.ts`): an element whose only mouth-on pose
  puts the chassis in a wall is approached another way or not at all (`poseClear`), and routes go
  round the foot bars (`nextWaypoint`). A TANK arrives along a line through a staging point — it
  cannot slide onto a pose beside it, and chasing one from close range shuttles over it.
- **Stuck is measured at any speed** (commanded motion, no displacement, 0.6 s) and the escape picks
  the clearest of twelve directions, statics included. A **stall** (no motion, no turn, no pickup, no
  shot for 2 s while collecting or scoring) replans too — the logic can deadlock where the field
  does not.
- **The foul guards, each from a measured case:** G402 — in AUTO nothing steers toward the centre
  line near it, including an escape; G421 — back off an opponent after `BB_AI_PIN_DECISIONS` of
  contact; G410 — FLOWERS are a keep-out zone and a NECTAR lying against one is not collected before
  the cue (a tank spinning next to F2 knocked its own NECTAR in, 20 points); G407 — a full hopper
  steers round loose elements and sheds anything on its bumper, and a pile the hopper cannot take
  costs extra, because the hold clock LEAKS (0.1/s) and elements shoved aside keep counting.
- **The clock:** park in the LOADING ZONE at the end of AUTO (LEAVE + PARK) and of the MATCH, leaving
  when the drive takes as long as the time left — unless the hopper holds a TIP it can fire first.
- **The FLOWER plan** (a Box Tube build that carries NECTAR, `places` tiers): empty the hopper into
  the HIVE, collect only own NECTAR, press the human player's button at the zone, and place one
  NECTAR per FLOWER. One NECTAR on four POLLEN is 15 points.
  ⚠️ **IT STARTS BY RATE, AT THE END, NOT AT THE CUE** (`hoardingNow`, 2026-09-26). It used to
  hoard from 1:12 and place from 1:00, and that measured 26–29 points a solo match BELOW never
  placing at all: ~52 FLOWER points for ~30 s without a TIP. FLOWER points are permanent and an
  opponent's NECTAR on top takes the FLOWER over, so they go last: the plan starts when the time left
  is the tour's own time (`flowerTour`, nearest-neighbour, NECTAR fetches priced in) plus
  `tourMargin`, and only if the tour's points per second beat the bot's own TIP rate (`tipRate`,
  counted off the swings it has watched). A start-time sweep put the best start at 12–20 s from the
  end; the rate rule lands there (seed 7000: first placement at 21 s left).
- **2v2:** leave elements the partner is clearly nearer, take the other side of the envelope, park
  at the other end of the zone, and a partner nearer a FLOWER with NECTAR aboard takes it.
- **Rolling elements are elements (3D).** A TIP's spill stays `flight` for ~2.8 s after the release
  (548 spilled elements measured, landing 50–58 in out from the HIVE, sd ~20), and the 3D intake
  takes a low flight element. A low, slow one that has touched something (no G409 `spill` tag) is a
  candidate, aimed `BB_AI_ROLL_LEAD` ahead along its roll. Reading only `ground` was blind to the
  most contested pile on the field for three seconds after every TIP.
- **The stand is the cheapest CLEAR point of the envelope** (`standFor`): the nearest point, leaning
  to one side of the mouth in a 2v2, plus a grid across the envelope. It used to fall back to a
  blocked stand when a partner stood on all four nearest-point tries, and dither there until the
  stuck test fired (2v2 same-policy +14.5 ± 4.6 when fixed).
- **Every hand-set number the decision multiplies is `BB_AI_WEIGHTS`** (`ai/tuning.ts`). A seat may
  carry its own (`createBiobuzzBot`'s optional fifth argument, which `BotDriver.create` never passes,
  so the table IS the shipped policy); that is what `npm run tune:ai` searches. `config.ts`'s
  `BB_AI_*` block still carries the cadence, arrival radii, wall band, pin clock and give-up radius.
- **TRIED AND MEASURED WORSE — do not re-try without a new reason** (2026-09-26, paired seeds):
  - *velocity-obstacle avoidance* in place of the robot push: head-to-head **−47 a match (11–85)**.
    A bot that yields to opponents loses the elements and the stands in a contact game; the stuck
    count fell and the score fell further.
  - *pricing own NECTAR by the POLLEN it saves the TIP* (3rd saves 3, 4th saves 2): −12 to −13 solo
    for both tube builds. With a 4-element hopper 3 NECTAR + 3 POLLEN is still two loads, like 8
    POLLEN, so the saving never removes a trip and the chase adds detours.
  - *topping the hopper up before walking to the other cell* after a tipping volley: −6 ± 4. The
    same load crosses the same number of times.
  - *braking for a point past a lined-up element* (drive through it): −20 on a 4-seed trace.
  - *HARD `speedCap` 1.0*: no effect (−4 ± 6). The bot averages ~30 in/s against a ~88 top speed;
    top speed is not what binds.
  - *halving the push off opponents in TELEOP*: solo +5, 2v2 same-policy −14, head-to-head +4 ± 4.
  - *the tuner's own numbers are inflated*: it accepted +8.6 and +5.4, and the same weights measured
    +3.0 ± 3.1 head to head on seeds it never saw. Picking the best of λ on 24 seeds biases the
    screen upward even with a confirmation stage; re-measure any tuned table independently.
  - *ferrying by `bbPass`* (a turret at the wrong end throws its load past the HIVE and keeps
    collecting there, crossing once per TIP): solo −30, 2v2 −40, head-to-head −38 (20–76). In 3D a
    `pastGoal` pass aimed at y ∓32.5 comes to rest at ∓60…∓69, against the audience wall and 35 in
    wide; `centre` scatters from ∓17 to ∓52 and loses some past 60 in. Picking the throws back up
    costs more than the crossings they save.
- **Why solo tops out where it does:** the two cells of a HIVE face ±y, so the two firing stands are
  ~95 in apart, and every spill lands at the end OPPOSITE the cell that takes next. With a 4-element
  hopper a TIP is two loads, so every TIP costs about three field-length crossings. A faster TIP
  cycle is a crossing problem, not an aiming or a speed one.
- **Verification:** the `AI` lane (the seam, determinism over 3,600 ticks under BOTH physics, the
  read list, quantization, R102, `step3d` perf with bots) and the **`AIPLAY` lane** (the roster:
  fixed points, not the default, legal, varied, deterministic; both seating sites call `build`; and
  three fixed-seed matches — a HARD solo over 150 with the FLOWER plan paying and both parks, a HARD
  2v2 through a minute of TELEOP with zero fouls, an EASY 2D solo that still scores — none stuck over
  5 s), run through `smoke-biobuzz/botmatch.ts`, the bench's own measurement. `npm run bench:ai` is the
  measurement (`--vs hard:easy`, `--builds <key>`, `--physics 2d`); `npm run test:ai` is the
  statistical tier ordering, a RATCHET — read `BB_AI_WIN_RATE_FLOOR`'s comment before changing it.

**R102, the STOW HEIGHT and the DEPLOY LATCH** (plan §3.3). R105.A allows 29 in EXPANDED, and the dial
stops at 18 (`BB3_HEIGHT_MAX`); R102 limits the STARTING CONFIGURATION to an 18-in cube (`BB3_STOW_MAX`). A
build over the cube is modelled as folding to exactly it (`bbStowHeightIn`), because `RobotSpec`
carries no `stowHeightIn` field yet — adding one is a `src/types.ts` edit plus a carry-across in the
shared `coerceSpec`, and until then a DECLARED value is read structurally so the rule binds the day
the field lands. `coerceBiobuzzSpec` normalizes a declared stow to `[BB3_HEIGHT_MIN, heightIn]` and
**deliberately does not clamp it to 18** — that would make `bbStowLegal` true by construction.
The RULE refuses, at `GameSimModule.startLegal`; the builder says so first. Deployment is a READ of
`world.match` (`bbDeployed`), never a stored latch, and `sim3d/engineImpl.ts` rebuilds the chassis
collider at that edge, recording the height it built (`Engine3d.robotHeights`) so READBACK subtracts
the same half-height it added — get that wrong and the robot's `z` jumps on the deploy tick.

---

# THE MASS MODEL AND THE PRESET LIST — 2026-09-22

⚠️ **BIOBUZZ OWNS ITS MASS FLOOR NOW, AND EVERY PART OF THE BUILD PAYS FOR ITSELF** (owner:
"Review all configuration options for biobuzz... Focus on the mass of each component... Single
intake single turret should weigh like 18lbs minimum"). What it replaced was
`massLimits(drivetrain, inertia, bbMassFloorBump(spec))` — DECODE's per-drivetrain floor plus a
bump that priced exactly TWO things, a second turret (2.5) and a Box Tube (2.0). A sweeper
weighed nothing, a turret weighed nothing, a dumper weighed nothing and a SECOND sweeper edge
weighed nothing, so a bare mecanum chassis and one carrying a turret and two sweepers had the
same floor: 18 lb, which is also not a bare chassis — DECODE's 18 already prices in DECODE's own
shooter.

`bbMassLimits(spec)` (`config.ts`) is the one model, read by the coercer, by `bbDials` (the
builder's slider) and by both preset lists. `bbMassFloorBump`, `BB_TWIN_MASS_FLOOR` and
`BB_LIFT_MASS_FLOOR` are gone. Floor = BARE CHASSIS + one `BB_MASS_SWEEPER_EDGE` per mounted
edge + the launcher + a Box Tube, rounded to 0.01 for the reason `massLimits` documents. Every constant is APPROX with its reason on its own line:

| part | lb | | drivetrain (bare) | lb |
|---|---|---|---|---|
| sweeper edge (`frontback`/`side` pay twice) | 1.5 | | mecanum / xdrive | 11.5 |
| single turret | 5.0 | | tank | 13.0 |
| second turret of a double | +3.5 | | swerve | 15.5 |
| dumper | 3.5 | | butterfly | 17.0 |
| Box Tube (OFFSET kit ~475 g + claw) | 1.5 | | | |
| one turret or fixed shooter for both elements (`BB_MASS_TWO_SIZE`) | +3.0 | | | |

⚠️ **ONE SHOOTER FOR BOTH ELEMENTS PAYS FOR IT** (owner, 2026-12-27: "doing nectar+pollen intake and then doing single turret
is just absolutely better than doing double turret cuz we let users just do that with no penalty"). A double fires both
exits on one beat, so two and two leave in 0.08 s for 0.23: that is all it gains, and it was 3.5 lb for it. At 3 lb a
single for both is 8 against 8.5, on a smaller deck. A dumper throws both from one bucket and pays nothing.
`bbTwoSizeMass` is the one place that says who pays; the builder shows it on the feed card and the Mass dial. A stored
robot under its new floor loads at the floor.

Resulting floors: mecanum one sweeper one turret **18.00**
(the calibration point, asserted EXACTLY), xdrive 18.00, tank 19.50, swerve 22.00, butterfly
23.50; mecanum + dumper 16.50; + a tube 19.50; swerve + two sweepers + a double + a tube 28.50.
The CEILING is the shared per-drivetrain envelope (42, swerve 40) because **R104 sets no robot
weight limit in BIOBUZZ** (`docs/biobuzz-reference.md` §6) — there is no rules number to use, so
what is left is the sim's own statement of what a drivetrain can still move.

⚠️ **AND IT ONLY BINDS BECAUSE THE RAW MASS IS CARRIED ACROSS.** `coerceSpec`'s own mass pass
(`src/sim/spawn.ts`, step 4) runs BEFORE the BIOBUZZ arm and its floor is HIGHER than this model
for every drivetrain, so it would lift a legal light build before the model was ever consulted —
a tank turret build would come back at DECODE's 22 rather than at its own 19.50, and a preset the
coercer moves is a card that can never read as selected. `out.massLb = sp.massLb` sits with the
`bbMech` / `heightIn` / pass-target carry-across lines in that arm and the game's own clamp does
the work. Nothing outside `game === 'biobuzz'` is touched.

⚠️ **BIOBUZZ HAS NO INERTIA** (owner, 2026-09-24). `flywheelInertia` is a DECODE field on the
shared `RobotSpec`; `coerceBiobuzzSpec` pins it to 0 and nothing in this game reads it. It used
to feed the mass floor (`4 · flywheelInertia`), and a new BIOBUZZ spec is seeded from DECODE's
`DEFAULT_SPEC` at 0.4, so the builder showed mecanum + turret at 18.6 and tank + turret at 20.1.
The turret (5) and dumper (3.5) absorbed the pound the presets' old value added, so preset
floors did not move.

⚠️ **A FIXED LAUNCHER SOLVES ITS OWN HOOD AND SPEED SINCE 2026-12-25** (`bbFixedSolved`: every one with no
`RobotSpec.flywheel`, which is every standard robot). It is a turret's head without the ring: `bbFixedSolution`
gives the chassis heading, the hood angle and the muzzle speed, the hood slews in `bbTurretPitch`, and the
fire gate runs the release forward as a turret's does. The setpoint wheel described below is an import's, a
sandbox robot's and a stored replay's. Three things to know:
- **`bbFixedTilts` is "does its hood move"**, which is wider than `bbFixedSolved`: a sandbox one-speed wheel
  tilts for the range. Drawing and release both read `bbFixedPitch(r)`, never `bbFixedHood(spec)`, for one
  (the 3D head's `userData.fixedPitch`, posed in `sync`; a preview or thumbnail rests at `bbFixedHood`).
- **At its steepest stop it does not shoot** (0 of 4 from 20 in, 3 of 4 from 24 in 3D, off the HIVE's front),
  unless the player set the hood's travel themselves.
- **A one-speed launcher waits for its hood** (`bbHoodSettled`, half a degree). On the way up it passes flat arcs
  the run-forward accepts and 3D bounces out: the first ball of every load missed.

**ONE FLOWER RAMP A ROBOT** (owner, 2026-12-25: "No one has a flower ramp on two sides. It is unrealistic").
A ramp intake that takes in at two ends has its ramp on one, `bbMech.intake.rampEdge` (absent = both, which only
a replay or an import still is; `bbRampOnEdge` is the one question every reader asks). `standardizeSpec` puts the
default end on, `front` before `right`, and the builder has a "Flower ramp" pick under the two-ended mounts.
The 3D model asks it per mouth (`buildIntake`): the other end keeps its plain full-width roller.

**THE FIXED LAUNCHER** (`bbMech.launcher.kind === 'fixed'`, 2026-10-02) is the kit robot's: the
turret's own head with no slew ring, bolted at an EDGE cell (`turretLocal`), facing out of it (an
import: `mech.shooterYawDeg`), at the build's `hoodDeg` (30–80, its own clamp; the dumper keeps
70–85), at a setpoint (`RobotSpec.flywheel`, the shared wheel in `src/sim/flywheel.ts` — see
`docs/area/decode.md`, "Fixed shooters"). It mirrors as `scoreMode: 'dumper'` (`bbScoreModeMirror`),
spans no edge (a Box Tube may sit at a corner of its robot, where there is room), carries POLLEN only, weighs
`BB_MASS_FIXED` 3.5, and is enveloped by the turret's cylinder in 3D.
- **One head, one axis** (`bbFixedAxisLocal`): the edge cell on a standard robot, and on an import
  the placed point walked FORWARD along the facing by the muzzle's setback, because the placed point
  is the LIP. Both drawings stand the head there (the 2D sprite drew an import's axis on the lip,
  a setback off the release, until 2026-10-02); `release = axis − facing · setback` either way.
- **Nothing is solved.** It releases from the head's own muzzle (`bbFixedLocal` reads
  `bbMuzzleLocal` at the hood angle) at the wheel's speed NOW, carrying `bbPointVel`. Stage 5b,
  3D stage 11 and the shot path all ask `bbFixedShotEnters`; aim assist turns the chassis onto
  `bbFixedAimHeading` with DECODE's controller (`fixedAimTurn`, no dead band — see
  `docs/area/decode.md`, "Fixed shooters") and releases only a shot that lands. Out of band
  nothing is released; with aim assist off the shot leaves and misses.
- ⚠️ **THE AIM HEADING LEADS THE CHASSIS'S TRANSLATION, NOT ITS SPIN** (2026-10-02). It led
  `bbPointVel` at the muzzle, so the aim moved 0.047 s per rad/s of the chassis's own spin, against
  it: under the old 4.5 × 6.1 rad/s P loop a −1.29 feedback a tick, and a tank reverses its spin
  inside a tick. The card in 2D shook ±1.27 rad/s at 30 Hz, the heading 0.05–0.09 rad either side
  of the line, for as long as fire was held (3D overshot 0.10 and settled). Now every build settles
  without crossing, and the release still carries the real spin. Feed: 18 ticks per 0.30 s
  (`flyFeedDue`; it was 18 or 19, 3.2/s over ten shots, now 3.33). Smoke: `fixed aim:`. Gated on
  `SIM_PATCH` 4: a replay recorded before keeps the spin lead and `BB_FIXED_AIM_TOL_PRE4`
  (`bbAimAssist`, `bbAimHeading`'s `spinLead`).
- **Dumpers keep their P-controller** (`BB_AIM_GAIN` 4.5, dead band `BB_AIM_TOL` 0.14), measured
  2026-10-02 and left alone: no lead, so no shake, but they overshoot — 30° off, mecanum/swerve
  cross by 0.03 (2D) to 0.14 (3D swerve); 69° off, 0.15–0.20 (2D) and 0.27–0.33 (3D) — then park
  inside the dead band.
- **One setpoint in this game**: both kit robots run one, and the pad has no free button (D-DOWN is
  unbound on purpose), so `coerceBiobuzzSpec` folds a presets wheel to its first speed.
- **The band** (`bbFixedBand`: the fire gate's own predicate at every inch on the mouth axis,
  capped where the footprint meets the wall, measured on the side that faces it — the front, sweeper
  included, for a back launcher; until 2026-10-02 it always used the rear). Kit setpoint 2679 rpm,
  96 mm ⇒ 212 in/s with the shared efficiency. At the kit's measured 68° it scores from **41 in to
  the wall** (robot centre to cell centre; 41–46 for the card, back to the cell, its front touching
  the wall at 46); at 77° from 26–46 in; under ~2450 rpm no arc reaches the 53.4-in opening. The AI
  stands in the band (`ai/policy.ts` `dRange`).
- **The hood is measured** (`BB_FIXED_HOOD_DEFAULT_DEG` 68°, 2026-10-02): on the kit's CAD the
  pollen leaves the wheel at 57–61° and rides the curved guide plate to its end, tangent 68° ±3°.
  The launcher is at the BACK, the end opposite the sweeper; the kit's auto starts with its front on
  the wall, launches all four there and backs 120 mm away, which is the far end of the card's band.
  The flight has no spin; a one-sided pinch puts topspin on the pollen, which would dip the real arc
  (a closer band). Not modelled.

**THE PRESETS** (`presets.ts`, `BB_PRESET_LIST`) are eleven tuned robots and, last, the
StarterBot, the one real kit robot (owner, 2026-12-28: "Make sure the presets are extensive and actually competitive. All presets
should be ranked-legal"). `BB_PRESETS[0]` in `config.ts` is only the default robot now.

**How they were scored** (2026-12-28, `SIM_PATCH` 26). `playBotMatch` with one spec under every bot (`BotJob.spec`),
HARD, 3D, full matches: solo against an idle robot, 2v2 as points per alliance, foul points left out of both. They
were tuned on seeds 7000-7103 and the table is five OTHER seeds, 7200-7204. One card's matches spread about ±40
and its two means differ by up to 50 between seed sets, so 20 points between two cards is nothing.

| card | build | lb | rpm | solo | 2v2 |
|---|---|---|---|---|---|
| Honeybee | mecanum · front sweeper · centre turret, both elements | 23 | 460 | 278 | 265 |
| Pollinator | mecanum, 14 x 15 · sweepers front and back · centre turret, both, and a left Box Tube | 26 | 460 | 346 | 302 |
| Trowel | mecanum, 13 x 17 · FLOWER ramp in front, sweeper behind · centre turret, both | 24.5 | 460 | 327 | 292 |
| Waggle | mecanum · a sweeper on each side · centre turret, both | 24.5 | 460 | 321 | 307 |
| Sniper | swerve, 11 x 13 · sweepers front and back · centre turret, both elements | 27.5 | 480 | 324 | 323 |
| Skimmer | xdrive · sweepers front and back · double turret, side by side | 25 | 520 | 282 | 263 |
| Mason | mecanum · front sweeper · double turret, front and back | 23.5 | 460 | 272 | 290 |
| Forager | butterfly · sweepers front and back · front dumper | 30.5 | 420 / 300 | 301 | 260 |
| Acorn | mecanum, 11 x 13 · front sweeper · front dumper | 17.5 | 460 | 265 | 272 |
| Stinger | mecanum · sweepers front and back · front fixed shooter, both | 23 | 460 | 268 | 256 |
| Beetle | tank · sweepers front and back · double turret, side by side | 26.5 | 380 | 232 | 228 |
| StarterBot | tank · front sweeper · back fixed shooter, POLLEN only | 18 | 286 | 113 | 112 |

**What makes a robot score**, from about 70 builds tried:
- **NECTAR as well as POLLEN is the big one.** The same mecanum with a centre turret went from 217/209 to 288/261 on
  a `mixed` feed, and with two intakes from 195/207 to 348/326. The 3 lb a two-size head costs is nothing beside it.
- **Two intakes** help a single turret (about +60). A dumper gains little from the second one.
- **460 rpm, not 500 or more.** Pollinator 246/230 at 500 and 307/252 at 460; a tank's dumper 172/184 at 560 and
  236/247 at 380. A bot that arrives faster stops longer. The x-drive did not care.
- **Tank is the weakest drive and a fixed shooter the weakest launcher**, each about 50 to 100 behind.
- Side rollers scored no better than a sweeper (248/268 on Skimmer), so no card has them.

**Beetle is behind on purpose, because the bots cannot play it.** It is there to hold a lane, and a bot neither shoves
nor defends. The bots do not use Trowel's ramp either, so what it gets off a FLOWER is on top of its numbers. Sniper
took POLLEN alone at first and scored 207/228; a swerve with one intake and a sorter scores 314/269 (15 x 17) and
311/278 (15 x 13).

**RE-TUNED 2026-12-29, over six seeds each way**, once no part count held four cards back ("R503 NEVER TAKES A PART OFF"). Pollinator's
second intake took it from 305/242 to 346/302. A sorter changed no score on Sniper, Skimmer or Beetle (bots never pick up the opponent's
NECTAR) and is on them for the player who does. Sniper at 13 x 15 scored 340/317 against 314/321 at 11 x 13, inside the noise, so it stays small.
The same checks hold every card of all three games to: not sandbox
or imported, unchanged by `coercePlayerSpec`, and lighting its own card and no other (`bbSpecMatches`, which reads
the intake's kind, feed and sorter since this change).

⚠️ **A TEST SCENE DOES NOT TAKE ITS ROBOT FROM THIS LIST.** The scenes pinned with the old cards have them frozen in
`scripts/smoke-biobuzz/fixtures/oldPresets.ts`, so tuning a card moves no pin.

⚠️ **`tankRpm` IS PART OF BEING A FIXED POINT.** `coerceSpec` writes that field for BUTTERFLY and
STRIPS it for every other drivetrain, so the Forager must declare one (300) and no other card may.
`bbSpecMatches` compares it.

Each card but the StarterBot is its own floor plus a WHOLE number of pounds (`over`), so the mass slider can return to
it. `BB_PRESETS[0]` must stay a literal with no `bbMech` container (`coerce.ts` builds `BB_DEFAULT_SPEC` from it).

⚠️ **CHANGING `BB_PRESETS[0]` MOVES `BB_DEFAULT_SPEC`, AND SIX FIXTURES WERE MEASURED ON THE OLD
ONE.** The default build is the chassis every `mkWorld3d`, `bbSetup` and `bare()` gets when it
does not say otherwise, and the old default (the Sniper) had a SYMMETRIC 21 × 17 footprint —
FRONT+BACK sweepers, 10.5 in off the centre either way. The Pollinator's front-only sweeper is
21 × 17 too but ASYMMETRIC (10.5 front, 7.5 rear), and that moved, in order of how well they were
hidden:
- `START_CHASSIS_HALF` (`config.ts`) is a MEASUREMENT of the default build — the half-extent on
  its WALL side, every anchor being written facing into the field. 10.5 → **7.5**, or all four
  anchors float 3 in off their own wall and G304.C refuses them as written.
- the G304 clause probes (`field.ts`) seated two poses at the footprint's MIDPOINT, which is only
  on the wall for a symmetric build. `e.rear` now.
- the G421 pin lane and the `park-examples` gallery cell are both drawn against the 21 × 17 in as
  many words in their own headers, so they STATE that build (`PIN_BUILD`, `PARK_BUILD`) instead of
  inheriting it. Eighteen pin checks read as "the detector bills nothing" when the pairs stopped
  touching.
- the SIM3D dumper close-limit fixture pins `intakeMount: 'frontback'`, because a dumper fires
  over the BACK edge and the 24-in table was measured with a sweeper bolted there: on a front-only
  build 4 of 4 clear at 24 in.
- the corner-graze scene pins `drivetrain: 'swerve'`. MEASURED both ways on one rig: swerve slides
  past a 0.35-in graze at 1.00 of a free run and 0° of yaw, **MECANUM HOOKS AT 0.30 AND 94°**, and
  neither width nor intake mount changes either answer. The edge break's band is a drivetrain fact
  that check never claimed to cover, and the mecanum case is OPEN — it is the owner's original
  "I can get stuck on a corner" for what is now the DEFAULT build.

⚠️ **THE TRIANGLE INTAKE WAS NOT BUILDABLE AT ALL.** `BB_MIN_LENGTH` is 13.5 and that preset's
shared ceiling is 13, so `bbEnvelope` handed back an INVERTED length range, `bbMountFits` was
false at every mount, and the coercer silently reset a SIDE or FRONT+BACK sweeper to `front` and
pinned the chassis half an inch over the ceiling. The game's own floor is capped to the intake's
own ceiling now. It only ever reached a spec carried over from another game, because the BIOBUZZ
builder has no intake-STYLE picker.
**THE FLOOR IS 10 × 10 AND IS THE GAME'S OWN** (owner, 2026-10-10). `bbEnvelope` no longer reads
the shared per-intake / swerve floors (13.5–14.5), so that triangle bug cannot recur. Not
re-measured: turret and dumper shapes are clamped into `robotExtents`, so a 10-in chassis is
legal but its mechanisms are cramped. `smoke-biobuzz/robot.ts` pins 10 × 10 on three drivetrains.

**IMPORTED ROBOTS** (`importMech.ts`, `importChecks.ts`, `sim3d/bodies.ts` `import3dShapes`; the
shared rules are `docs/area/physics.md` "Imported robots: mechanisms", the lane is `IMPORT` in
`scripts/smoke-biobuzz/imported.ts`). The archetype controls stay the builder's; the CAD gives the
positions.
- **Mouths** (`bbMouths` → `bbImportMouthRects`): the rect on each mounted edge carries its own
  `face`, and `mouthAxes` returns a lateral centre `vc` (0 for every standard mouth). EVERY site
  that builds a point from mouth axes adds `vc` and every `v` read off them subtracts it —
  `bbIntakeAct`, the flower gate, the ramp swing corners, the reach shapes, the tutorial, the AI.
  A `siderollers` roller line sits `BB_SIDE_ROLLER_PROTRUDE` behind where the hull ends: the CAD's
  front is the wheel's outer face, so the 3D wheels land on the hull's own face.
- ⚠️ **SIDE ROLLERS AT A FLOWER, `SIM_PATCH` 6** (owner, 2026-10-04: "side rollers cant actually
  intake from flower because of weird footprint ... on the biobuzz 3d gobilda mecanum"). Measured
  on the descriptor the production editor saved for that vendor's mecanum starter bot
  (`scripts/smoke-biobuzz/fixtures/sideRollerImport.ts`, numbers only: 17.8 × 17.8 × 12.2 in, bands
  0–5 / 5–8.5 / 8.5–12.2, its two upright rollers r 1.41 about (8.32, ±6.14) robot-local, z
  1.06–2.06, the hull's front corners lying on their circles). Built as side rollers on the front,
  fixed launcher, no Box Tube. Three causes:
  - **3D, the band.** The lowest band is one prism from the tiles to 5 in, and its front (x 9.55) is
    the rollers' front. Below the slot the pocket filler (solid to statics) and above it the band
    reached that front across the whole width, so the FLOWER's lower plate (z ≤ 0.354) and mid
    plate (z ≥ 3.904) stopped it on their edge. The wheels' front is that same face, so they stood
    **0.85 in** short of the bottom POLLEN (a wheel has to reach 1.004 past the plate edge). The
    CAD has nothing there: under 1 in its front is the drive wheels (x ≤ 6.9), at the mid plate's
    height x ≤ 8.7 (mesh vertices, `scratch/glbfront.mjs`).
  - **The wheel's place.** `bbSideRollerY(half)` put each wheel 7.28 off the centre; the CAD's are
    at 6.14. A driver lining up the visible roller missed the sim's by 1.14 in, and the sim's
    poked 0.9 in out of the robot's side.
  - **2D, the foot.** The 2D FLOWER foot is one solid rectangle. The import's hull holds its rollers,
    so the hull's front meets the foot and the wheel axis sat 3.88 in from the ring axis against
    the 3.25 grip; it took a POLLEN only when a yawed corner swung a wheel in.

  The fix, all behind `spec.imported` and `siderollers`: `bbImportSideRollerV` moves each wheel
  inboard until its circle is inside the hull (closed form per edge; an edge the wheel overhangs
  even on the centre is a front not square to the wheelbase and does not bound it), 6.06 off
  centre here, and a hull with square corners keeps the standard rule exactly.
  `bbImportClipReach` takes the strip past the roller line inside the span out of every 3D prism
  (carved, pocket, above the slot, remote), so the body ends at the roller line and the two wheel
  cylinders stand past it, which is what a standard side-roller robot is; the wheels still stop on
  a wall at the hull's front. The 2D gate measures an import's wheel from the hull's front
  (`uw + BB_SIDE_ROLLER_PROTRUDE`), the depth the 3D wheel gets. `bbSideRollerOffsets` is the one
  placement the gate, `chassis3dReachShapes`, the tutorial and both renderers read.

  Real drive-ins (`scratch/srimport.ts`, 540 a row: four FLOWERS × lateral 0/±0.8/±1.5 × square
  and ±10° × stick 0.4/0.7/1.0 × column 1/2/4, intake held, the robot's own roller lined up):

  | | 2D | 3D |
  |---|---|---|
  | standard, 15 × 17 | 100 % | 93.3 % (straight-on 180/180) |
  | standard, 18 × 18 | 100 % | 92.8 % (180/180) |
  | import, before | 13.3 % (36/180 straight-on) | **0 %** |
  | import, after | 100 % | 93.7 % (180/180), mean 0.79 s |

  The 3D misses printed, import and standard alike, are the corner `SIDE ROLLERS RELOCATED`
  already names: a 1.5-in offset with a 10° skew the same way, the settle yawing the wheel out
  (19–25°).

  `SIM_PATCH` 6 gates all three (`importSideRollersPre6`): a replay recorded before runs the old
  geometry, and the IMPORT lane holds four scenes stepped under patch 5 to hashes measured on
  e5c3f6a8 (`scripts/sideroller-pre6-scenes.ts`), and runs 36 drive-ins per engine on the fixture.
  It is a `step()` change, so a server change (a room steps imports on the game server). Standard
  robots are bit-identical (`IMP_STANDARD_PINS`, `L2_MECH_PINS`).
- ⚠️ **AN IMPORT GOES INTO A FLOWER AS FAR AS ITS CAD DOES, `SIM_PATCH` 7** (owner, 2026-10-04: "For
  the gobilda biobuzz robot, I know i can get closer into the flower but it blocks me"). The real
  robot, every triangle of the full mesh swept straight in against everything the 3D robot meets at
  a FLOWER (both plates over their outlines, the HIPS pipes and supports from the field CAD, the
  wall), stops with its front point 0.38 in short of the ring axis, its intake's frame between the
  rollers (x 7.67) on the middle plate. The sim stopped it at 0.77. Four causes, each measured:
  - **The plates were boxes** whose corners stood up to 0.7 in proud (above).
  - **A band is one convex prism.** Between its two side rollers the band at the plate's heights
    bridged the gap at the roller line (8.08), 0.4 in past the frame.
  - **A band boundary fell inside the plate** (z 5.0), so the band above, built for what the robot
    carries higher up (8.0 in the centre), met the plate's top quarter inch; and the band under the
    plate held the intake's cross bar (7.81) that passes under the real one.
  - **A band ending under the mouth slot kept its top 0.1 in whole**, a bar across the mouth. Harmless
    while the lowest band reached 5 in; the floor band (0–1 in) the importer writes since
    2026-10-04 put it at the POLLEN's height, and the bottom POLLEN rode onto it (F2, 0.4 in or more
    off line: 0 of 9).

  The fix: the importer gives the middle plate a band of its own with the bands either side 0.1 in
  clear (a prism's rounded edge catches a plate it passes 0.06 under), and measures each band's
  cuts (`docs/area/robot-import.md`, "Height bands"). `bbImportClipReach` takes each band back to
  its cut inside a side-roller mouth, never behind the mouth's face, and a band wholly under the
  slot is carved top to bottom. Straight in, it stops 0.38 in short (0.38 real); at 10° and 20°
  across three offsets it is never more than 0.05 in further out than the CAD. The 3D compound for
  this robot is 20 colliders (9 with three bands) at no measurable tick cost; retrieval is 84 of 84
  (four FLOWERS × seven offsets × three skews). It needs the robot re-saved: a library robot opened
  in the importer re-measures its stored mesh. The 2D FLOWER (one foot rectangle) is unchanged; it
  still stops this robot about 2 in short.

  `SIM_PATCH` 7 gates all of it (`importBandCutsPre7`, the `plateOutlines` flag through
  `buildStatics3d`): the IMPORT lane holds four plate-corner scenes stepped under patch 6 to their
  pins (`scripts/flowerplate-pre7-scenes.ts`), the 3D standard-robot pins were re-recorded with the
  old ones checked under patch 6, and `SIDE_ROLLER_IMPORT_V7` is the robot as the importer now
  measures it.
- **Launchers**: a turret is the placed `shooter` (`shooter2` for a double turret's NECTAR head);
  its flywheel axle is the placed height less the head's path radius, so the rest-pitch release is
  exactly the placed `z` (`bbImportTurretAxleZ`, read clamped to 7.5–18). A dumper's line is
  centred on the placed lip at the placed height (`bbDumpZ`, 6–18) with no clearance push; the
  Box Tube reaches `BB_PLACE_REACH` out of the hull from its placed base (`importPlacePoint`, the
  same call in `bbLiftPlaceLocal`).
- **Height**: `heightIn` is `imported.heightIn` rounded UP to a whole inch in 12–18 (the dial's own floor is 14, which
  is what a standard launcher needs under it), with no stow height
  (the CAD is the starting configuration, already inside R102's cube).
- **3D is the CAD bands** (`import3dShapes`): per band, below `BB3_MOUTH_SLOT_Z` the 2D carve
  (chassis + plates) with a `GROUP_POCKET` filler per mouth, above it the whole band (a band wholly
  under the slot has no whole part since patch 7); no
  `bbMechEnvelopes` shape (the bands hold the turret). Prisms are `convexHull`s with the chassis
  boxes' edge break (eroded by `r`, contact skin `r`). A `ConvexPolyhedron` is NARROW to
  `groundRoll3d`, so a POLLEN that lands on an import's top rolls off. The FULL predictor gives the
  LOCAL import the authority's compound and a REMOTE one the uncarved bands; the PERF lane holds a
  heavy import (16-vertex hull, four bands, side sweepers) to the standard budgets.
- ⚠️ **ONLY BOXES MEET THE TILES, ON EVERY ROBOT, `SIM_PATCH` 15** (`GROUP_TILES_BIT`, `tileGroups`,
  `importFoot`; 2026-12-09 for imports, every robot 2026-12-16 with the owner's "Yes, patch 15").
  Owner: an imported robot "bounce[s] and jump[s] sideways once in a while". The floor is one
  2000-in cuboid. Rapier meets a box against it exactly, but a convex hull or a cylinder goes
  through its general convex path, which against a box that size now and then returns a contact
  that is not there: a point hundreds of inches off the field, a normal up to 89° off vertical, an
  impulse of 100-450, while the shape is still up to 0.5 in clear of the tiles. The robot was thrown
  most of an inch up and kicked sideways, in 3D physics only, solo and online. Worst on the thin
  plates a mouth carve leaves. A standard side-roller robot got it from its wheels about five times
  an hour (0.47 in; seeded, the wheel 0.97 in clear read a contact 4.4 in deep at a point 186 in off
  the field). Now the tiles carry their own membership bit and every robot's prisms and cylinders
  leave it out of their filter. A standard robot stands on its frame box; an import on one cuboid at
  the lowest band's centroid (up to 2 in square, inside its outline, `GROUP_POCKET`). Every other
  pair is unchanged. Smoke: "import tiles 3D:", "import floor 3D:", "tiles 3D (patch 15):".
  - **A robot's cylinder has a contact skin** (`cylinderDesc`, same patch). It was the one robot
    shape without one. A side roller resting on a field static at zero distance went to Rapier's
    penetration path, which now and then returned the contact REVERSED and 2.2 in deep: driven along
    the hive's leaning leg, a standard side-roller robot was thrown 0.17 in and kicked 21 in/s
    sideways. With the skin the resting contact is a positive core distance, which is exact. The
    outer surface is unchanged; the rims round by 0.125 in. Smoke: "wheel wedge 3D (patch 15):".
  - **Replays.** Stamped 14 or lower, a replay keeps every shape on the tiles, no foot, and unskinned
    cylinders (`boxesOnTilesPre15`). The foot first shipped under 14 (2026-12-09), so an alpha 3D
    replay of an import recorded between 2026-12-09 and patch 15 does not replay exactly.
  - **Still true geometry, not this bug:** the midline barrier's side and end faces slope (2.15 in
    tall, the top 0.56 in in from the foot), and the hive legs lean. A band that overhangs its
    lowest band meets the slope above the barrier's vertical skirt and rides up 0.03-0.10 in while
    pressed. A standard chassis meets the vertical skirt first.
  - **Not a defect:** a robot driven into a wall or a static at speed overlaps it by up to one tick of
    travel (0.7 in at 44 in/s) for a few ticks, because a robot body has no CCD and a contact is
    predicted only 0.02 in out. A frame box does the same (0.77 in at the barrier). No lift, no kick.
  - **Open, not this patch:** a side roller on the outside of a robot spinning at full speed can
    sweep 1.9 in into a POLLEN pinned at a wall in one tick. Rapier resolves that overlap through the
    cylinder's bottom face, and the robot rises 0.3-0.4 in over half a second. Measured once an hour
    on a tank side-roller robot at patch 14 (0.43 in) and at 15 (0.33 in); never on the other
    drivetrains in 60 sim-minutes each. A fix changes element contacts on every side-roller robot.
- **A RAMP ON ONE MOUTH OF TWO** (`bbRampOnEdge`, `ImportedMech.intakes[].ramp`; owner, 2026-11-06:
  "There are also two intakes: front and back"). A `ramp` build put the ramp on every mouth, so an
  import with plain rollers at one end and a FLOWER ramp at the other could be modelled only by giving
  the roller end a ramp it does not have. When any of an import's spans carries `ramp`, only those
  mouths have one, in every place a ramp is used:
  - the settled ramp's colliders and the 3D swing guard (`chassis3dReachShapes`, `bbRampSwingShapes`);
  - the 2D swing guard;
  - the roller pull's extra reach (`bbIntakeAct`'s `reachOf`; a side roller's reach still applies to
    every mouth);
  - FLOWER retrieval (`bbFlowerAtIntakeMouth`);
  - the 2D drawing.

  No span carrying it means every mouth, as before, so a standard robot and every saved robot step
  bit-identically and no `SIM_PATCH` is needed. Coercion keeps the flag. The IMPORT lane drives a
  synthetic two-ended import: a POLLEN is taken at both ends in 2D and 3D, and the ramp is built at the
  front alone.
- ⚠️ **AN IMPORT PUSHES A NECTAR AWAY, IT DOES NOT CLIMB IT, `SIM_PATCH` 14** (owner, 2026-11-06: "The
  robot should not be able to get stuck on top of a nectar. It should just push it away because it
  has that barrier that makes it so only pollen can get in").
  - **Why it climbed.** An FTC frame often clears the tiles by a couple of inches with only the
    drive pods below, so the band over the pods starts above a NECTAR's centre and below its top.
    Its lower edge met a NECTAR on the upper half, and the contact pushed the chassis up. The standard
    box runs from the floor to the top, so it never meets an element there and never rose. Measured on
    the IMPORT lane's synthetic robot (a frame 2.25 in up over pods inset 2 in): backed at 20° into a
    NECTAR pinned against the wall, it stopped 0.67 in in the air and stayed there.
  - **The skirt.** Under every band whose underside is above a POLLEN's centre and below a NECTAR's
    top, a prism fills from `BB3_IMPORT_SKIRT_Z0` (1 in) up to the band, carved at the mouths as the
    band is. An element now meets a face at its own centre height. It is solid to ELEMENTS ONLY
    (`GROUP_SKIRT`, `groups.ts`), so the HIVE, a FLOWER's plates, a ramp and every pocket filler see the
    robot exactly as before. The tiles, the walls, a FLOWER's supports and another robot still meet it,
    but the band above stops each of those at the same plan distance first. A band a POLLEN fits under
    (from `2·BB_POLLEN_R`) skirts for a NECTAR alone (`GROUP_SKIRT_NECTAR`).
  - **The NECTAR gate.** The mouth slot is a NECTAR tall, so a NECTAR rolled in under the lintel to the
    face and rode there, pushed and held, though a POLLEN-only intake would never take it. On a `pollen`
    feed each band's open strip in front of the face also gets a NECTAR-only prism from the skirt's
    bottom to the slot, so a NECTAR stops at the roller line as it would at any other part of the
    hull. A POLLEN + NECTAR feed takes NECTAR through the mouth and gets no gate.
  - **Measured.** Final lift 0.000 on every pinned and free drive (the patch-13 replay reads 0.67), a
    hop of at most 0.05 in for a tick or two when rammed at full speed into a pinned NECTAR (the
    band's own edge, reached through the impact's deep penetration; the standard box shows none).
    Loose-POLLEN pickup and FLOWER retrieval are unchanged (one extra miss in fifteen at the mouth's
    edge with the ramp out: the plate beside the mouth now deflects a POLLEN that used to squeeze
    under it). Built by the authority and the FULL predictor's local import; a replay before patch 14
    builds none (`importSkirtsPre14`). The IMPORT lane holds all of it on a synthetic frame-over-pods
    robot.
- **The LIGHT predictor** clamps an import to the walls by its hull turned to the heading and
  separates any pair with an import by `polySatGap` on the two footprint polygons. `robotExtents`
  is a box with a SYMMETRIC flank, so an asymmetric import was drawn 5 in off a wall it was
  pressed to (and 5.5 in off a robot), corrected on every snapshot. The IMPORT lane holds its
  error to a standard robot's.
- **G402's depth** (`bbIntrusion`) for an import is the deepest vertex of its FRAME — the hull
  behind the mouths, `bbImportSolids().chassis`, the import's twin of the standard chassis box
  without the sweeper — along the line normal. The centred `length/2 × width/2` box billed a hull
  wholly on its own half (a 6-in tail read 2.5 in across) and let a long flank cross unseen.
- **The Zenith robot file** writes the hull's box with the centre of rotation where the origin sits
  in it (both axes), and the mouths `bbImportMouths` resolves (placed span, roller line), not the
  whole edge of a symmetric box.

⚠️ **EVERY STANDARD ROBOT IS A LEGAL SIZE, AND `legal.ts` IS THE ONE PLACE THAT SAYS SO** (`SIM_PATCH` 26; owner,
2026-12-28: "There are still robots that are illegal"). Nothing had asked R102 of the length and width: over half the
builder's range started past 18 in, the worst at 27.3, and R105's budget left out side rollers, a lowered ramp and the
claw. `bbSizeOver` is inches over, per axis: `bbStartBox` (intake folded, or bolted on and out) against 18 × 18, and `bbFullBox`
(everything out at once, a turret's swing too) against 18 × 24 either way round.
- `bbFitBuild` cuts the chassis on the dial's grid until it is legal, launcher and Box Tube where they are if it can. Then a
  shorter reach (`sloped`), then one front mouth (`coerce.ts`): side rollers at both ends with a double or a NECTAR head. `bbSizeLimits` stops the dials there. A stored robot loads trimmed.
- ⚠️ **HEIGHT IS COERCED BEFORE THE SIZE**: how far an intake folds in goes with the deck over it. `keyOf` (`deck.ts`) has to name
  every field the fold reads, or two builds share one answer.
- ⚠️ **THE LEGAL SIZES HAVE HOLES** (11 and 12 in, not 11.5), so the builder's dial steps over them (`setSize`).
- `proud` is how far the drawing stands past the solid, measured on 1,040 robots. The physics does not read it. Lane LEGAL
  measures drawn vertices: redraw an intake and it says so.
- ⚠️ **A FLOWER RAMP COUNTS AT ITS FURTHEST, NOT WHERE IT LANDS** (`BB_RAMP_SWING_OUT`, `SIM_PATCH` 29). Its lip swings on a circle, 1.35 in past
  `BB_RAMP_OUT` when level, and "at all times" covers that: Trowel was 23.5 in long down and 24.9 falling. A ramp with two intakes is 13 in long
  at most. R105.B wants a physical limit, not software, so the Box Tube's arm counts as out with it: a ramp, a double turret and a Box Tube
  together fit NO chassis (0.74 in over at the nearest), and that ramp loads as a sweeper. The builder greys it.
- A SANDBOX robot answers to R105 alone. An import is its CAD.
- ⚠️ **A TURRET MAY START AIMED ONLY WHERE ITS HEAD FITS THE CUBE ANY WAY ROUND** (`bbStartsAimed`, `SIM_PATCH` 27). The rule took a
  head as facing ahead while `spawn.ts` aimed it at the HIVE, so 55 of 1,000 builds, Mason one of them, could start over 18 in.

⚠️ **R503 NEVER TAKES A PART OFF A ROBOT** (owner, 2026-12-29: "You should be able to do all the mechanisms without going over the
servo limit"). Eight motors: four drive, two on the launcher, one for the intakes (both ends off one belt), one on the Box Tube.
Servos go to a swerve's four pods and each turret's yaw and hood, which is eight at the most. The rest share a drive: an intake's lift,
its ramp and its NECTAR bar off the intake motor run backwards through one-way bearings, the feed gate off the hood's end stop, the tube's
claw arm off the last of its extension, and POLLEN and NECTAR are sorted by size. `SIM_PATCH` 27 counted a motor or servo for every part and
stripped robots by it for a day; 28 took it out. Do not count parts again. Lane LEGAL, `legal/parts`, puts every mechanism on with every other but the one set R105 has no room for (above).

⚠️ **ONE ROBOT, ONE POSE** (`poseForStart`). The menu stage and the first frame of a match show a robot folded, its turret ahead. The
builder's turntable and the cards showed it with everything down, in a dashed box of chassis x `heightIn` that every front intake stood
out of, so legal robots looked over the limit. They show the start pose now, and the builder's box is R102's cube (`Intake down` in the
builder shows the other pose). Lane LEGAL compares the two drawings.


**THE CHASSIS GOES TO 18 × 18** (owner, 2026-09-24: "why is max width/length 17 not 18?").
`BB_MAX_LENGTH`/`BB_MAX_WIDTH` are `ROBOT_MAX_SIZE` (R102's cube); the 17 was a "working inch"
no rule asks for. And length was never reaching even that: `src/sim/spawn.ts` sized a BIOBUZZ
spec with DECODE's `lengthLimits`, whose ceiling (15 sloped) is DECODE's in-cube roller rule. The
BIOBUZZ arm now carries the raw `length`/`width` across like `massLb`, and `bbEnvelope` keeps only
the shared FLOORS. R105.A's prism still binds: chassis + deployed sweepers + tube fit 18 × 24.

⚠️ **THE WIDTH RANGE DEPENDS ON THE LENGTH.** The legal set is the union of the two R105.A
rectangles (24 along the length, or along the width). `bbEnvelope` used to pick ONE per build;
at an 18 ceiling that made a front sweeper + flank tube build choose 18 × 15.5 over 15 × 18 and
shrink every saved 15 × 17 build of that shape. Now the length range is the union's and the width
range is the widest one any rectangle holding that length allows; `coerceBiobuzzSpec` clamps
length first and then reads width off it. The HOPPER slider is still 1–4 for every build
(`BB_STORAGE_MAX`, owner ruling).

# THE OPPONENT'S NECTAR, AND TEAM UPDATES THROUGH TU06 — 2026-10-24 (`SIM_PATCH` 10)

The sim was built on Competition Manual V1. Everything TU01–TU06 changed in the game sections
(a word diff of V1 against the TU06 PDF) and what the sim does about each:

| change | sim |
|---|---|
| G408 note: REPEATED CONTROL of the opponent's NECTAR is likely STRATEGIC "even if the ROBOT has a sorting mechanism that automatically discards opponent NECTAR" | modelled, below |
| G407 note: the same for CONTROL of 5+ with a "keep and discard the rest" sorter | nothing to change: a full hopper never pulls (`bbIntakeAct`), so no intake takes a fifth to sort |
| G402 examples: (A) CONTROLLING elements on the opposing side, (B) contacting an opposing ROBOT on its side | (A) is new: `bbOnCapture` bills a MAJOR for an element taken from wholly across the line in AUTO. (B) was already the contact rule |
| Table 9-1: the 1:00 FLOWER-unlock cue is a "Chime" (V1: TBD) | `GameModule.teleopChimes`, `MatchAudio.sfxChime` |
| §10.3.4: a pre-load on the TILES is "fully contained on its own ALLIANCE side" | `spawn.ts`'s overflow pre-load tries the front face, then the rear, then the line |
| G426: one NECTAR per TIP, re-entry of NECTAR that left the FIELD, no need to enter at once | already true: the human player is a button, and nothing leaves the field |
| G419 (exposed wiring, a delicate intake), G425's penalty owner, the violation-table rewording, Section 12 tables | not modelled (no damage, no drive-team bodies) or wording only |
| Table 10-2/10-3 | layout only; every number unchanged. `manual.ts` still cites TU03 for the RP table, which is right: the numbers have not moved |

**A ROLLER CANNOT SEE COLOUR.** Before patch 10 every intake refused the opponent's NECTAR at the
roller, which no hardware can do. Now:

- **The intake's FEED is its own choice** (`BbIntakeSpec.feed`, `bbIntakeFeedOf`): `pollen` (no
  NECTAR fits) or `mixed`. It used to follow the launcher (`bbCarriesNectar(launcher)`); the owner
  ruled a single turret can fire NECTAR too, so the feed is picked in the builder and
  `bbCarriesNectar` takes the spec. An absent feed is the launcher's old one (`bbDefaultFeed`:
  double turret and dumper mixed, single turret and fixed shooter POLLEN only), and the coercer
  writes `feed` only when it differs, so every old spec coerces to its old bytes. A double turret is
  always mixed.
- **A mixed intake takes EITHER alliance's NECTAR** (`bbIntakeAccepts(…, opponentNectar)`), from
  patch 10. Replays stamped below 10 pass `false` and refuse it, and the golden lane re-simulates
  the 2v2 scene at patch 9 onto the row it had (`'biobuzz 2v2 (2d) @ patch 9'`).
- **G408** (`penalties.ts`): each instance of HOLDING one is a VERBAL WARNING (edge per
  robot × element), the second this match is STRATEGIC and draws the shared `awardCard` YELLOW, once
  per match (`bb.held[id].g408card`). Herding is not counted. The HUD pins `G408 OPPONENT NECTAR`
  for 3 s per instance (`bb.g408`).
- **Getting rid of it** (`BbNectarReject`, `nectarReject.ts`), picked in the builder for a mixed
  intake: `none` (the driver reverses or launches it), `reverse` (sensor, `BB_SORT_DETECT_S`, then
  the intake runs backwards `BB_SORT_REVERSE_S` and takes nothing), `passthrough` (out of the mouth
  it came in by after `BB_SORT_PASS_S`, intake never stops), `bar` (down, no NECTAR enters at all —
  the robot's own included — so no G408; on a `ramp` intake see the next section). An
  auto-sorted reject is ignored by its own intake for `BB_SORT_IGNORE_S`, or a robot driving
  forward re-takes it every tick. The launcher feeds past a reject in transit and a dumper waits for
  it to leave.
- **REVERSE is a driver control on every build** (`RobotCommand.bbReverse`, protocol bit 4096, key
  `;`, pad D-DOWN 13, touch REV on a mixed build with no auto-sorter and no bar). LIFO, one per
  `BB_REVERSE_PERIOD_S` off `lastIntakeAt`; it wins over `intake`. Counted as driver input by the
  room's participation credit.
- **One writer for held → ground at the mouth**: `bbEject`. 3D needs nothing more: `syncElement`
  builds the body next tick, as for a side roller's FLOWER release.
- **The Box Tube places its own alliance's NECTAR only** (`placeInFlower`, both pipelines), which
  keeps G410's offender the NECTAR's colour.
- **The AI** targets by `bbIntakeWants` (never the opponent's NECTAR) and, with no sorter, reverses
  one out at once (`ai/policy.ts`'s `command`).
- **State**: `bb.sorter`, `bb.sortRev`, `bb.g408`, `RobotState.bbBarOut`/`bbBarAt` — every one
  absent until used, so a match without them ships what it did.

Not done: the robot importer's editor does not offer the feed or a sorter (an import reads its
launcher's old feed), and Zenith autos have no reverse button (`AutoButtons`).

## A RAMP DOUBLES AS A NECTAR BAR — 2026-11-01 (`SIM_PATCH` 11)

Owner: "If someone has a flower ramp, it should be able to double as a nectar bar. It may need
another button for control in that case."

- **The bar has its own button** (`RobotCommand.bbBar`, protocol bit 8192, key `'`, pad B, which
  Intake gave up in every game, touch BAR; `docs/area/ui.md` has the binding rules), on its own debounced latch (`bbBarHeld`/`bbBarUpAt`, written from the first
  press). `bbRamp` is the ramp alone now. Before 11 a `bar` sorter's bar rode `bbRamp` and the
  ramp's latch, and a replay recorded then still does (`bbBarStep`).
- **Every `ramp` intake with a POLLEN + NECTAR feed has the bar** (`bbHasRampBar`), whatever its
  sorter: it is the ramp itself, so it costs nothing. The builder offers a ramp no `bar` sorter and
  says the ramp doubles as one; a ramp spec saved with `bar` behaves as `none` plus the ramp's bar,
  and coerces to the same bytes (no coerce change, so old replays keep their spec).
- **Where it sits** (`BB_RAMP_BAR_E` ≈ 0.682 of the swing, solved in `config.ts`). Turned part-way
  up, the lowest thing across the mouth is the blade's INBOARD underside edge, so `e` puts that edge
  at `BB_RAMP_BAR_Z` = 3.2 in, between a POLLEN (2.8) and a NECTAR (3.6). The edge stands 2.82 in
  past the tip line, the blade tilts 40° up to its lip 4.83 in out and 0.5 in over the pivot
  (checked by rotating the deployed blade's corners about the pivot). Both views draw it: the 3D
  pivot reads `BB_RAMP_DEPLOYED_ROT · e`.
- **A flat ramp is no bar.** Before 11 the DEPLOYED ramp was the bar on a ramp intake; a NECTAR
  rolls up a flat ramp like a POLLEN, so now only the bar pose keeps NECTAR out (`bbBarDown`). The
  FLOWER deploy is unchanged and still `bbRamp`.
- **Three stops, one curve** (`robot.ts`): `rampTarget` is 0, `BB_RAMP_BAR_E` or 1;
  `bbRampSwingProgress` eases from `RobotState.bbRampFrom` to it in `bbRampDeployS × |to − from|`
  (the same servo at the same speed: bar → deployed takes 0.095 s). With `bbRampFrom` absent every
  swing is the old full one, byte for byte, which is every ramp that never used the bar. Once
  written it stays. `bbRampPose` is what both renderers draw; `bbRampSettled` reads `from` for the
  shorter swing. The bar button from deployed goes to the bar; the ramp button from the bar deploys.
- **Guards.** A swing to or from the bar is tested like any swing; a blocked one goes back to the
  stop it left (`bbRampReverse`). 2D tests the rails' plan reach at this tick (`bbRampPlanReach`,
  up to 4.85 in, further out than the 3.54 a deploy tests), so 4.2 in from a wall the ramp deploys
  but the bar folds back. In 3D the bar pose keeps the FOLDED collider set (`bbRampSettled` is
  false), so it is not solid; instead `bbRampSwingStep3d` asks each tick whether the settled bar
  pose meets a static or another robot and folds it (`bbRampFoldNow`), the owner's 2026-09-20 rule
  for a swing that meets something.
- **Touch**: DEPLOY on a ramp, BAR on any bar build, and no REV on a bar build. A ramp bar made the
  widest pad twelve, which doubled up at 568–667 × 375–400; a bar build keeps the NECTAR out, and
  SHOOT still empties the hopper. The widest pad is eleven again and fits clean from 375.
- **Not done:** the AI never drops the bar (it still targets by `bbIntakeWants` and reverses);
  Zenith autos have no bar button (`AutoButtons`).

## G407 AND G408 AS TU07 AND THE Q&A HAVE THEM — 2026-11-01 (`SIM_PATCH` 13)

Manual TU07 and the Q&A (QA4, QA23, QA34) against what the sim billed. Incidental contact draws
nothing; strategic CONTROL does. Every change that moves a score or a card is behind
`simPatchAtLeast(world, 13)`; physics is byte-identical, so a replay stamped 12 or older
re-simulates the match it was (golden `'biobuzz 2v2 (2d) @ patch 12'`, fixed `PIN_2D_PATCH12`).

| rule | before | now | source |
|---|---|---|---|
| G408 CONTROL | held (hopper) only | held, herded, chained, or on/under the frame: `controlledArtifacts` with an `ids` out-set, plus `bbAboard` in 3D | TU07 G408, QA34 |
| G408 STRATEGIC | the 2nd instance | also the 1st, if held past MOMENTARY (`BB_MOMENTARY_S`) or if the NECTAR scores for the controlling alliance (its GARDEN or HIVE) while controlled or within 3 s after | §10.6, QA4, TU06 |
| G408 instance | one edge per robot × element | drop and re-take within `BB_CONTROL_REARM_S` (1 s) is ONE instance | §10.6 MOMENTARY |
| G408 forced | billed | an opponent within a NECTAR's width driving at you (`BB_G204_SHOVE_STICK`) while you are NOT driving toward the element (`BB_G204_OWN_STICK`) is excused while momentary (`bbForcedInto`) | G204 |
| mouth carve-out | any element at a running mouth was "on its way in" | only one this intake can take (`ControlGeometry.takes`: `bbIntakeAccepts` and the bar) | herding |
| G407 STRATEGIC | MAJOR | MAJOR + YELLOW CARD per MATCH (`awardCard`, latch `g407card`); the MAJOR still bills per instance | Table 10-4, owner 2026-09-22 |
| G407 REPEATED | — | the 3rd 5+ instance this match is STRATEGIC however short (`BB_G407_REPEAT_N`); instances re-arm on `pen.episodes['g407-<id>']`, 1 s; from `SIM_PATCH` 30 there is one ladder instead (LET ONE GO above) | QA23 |
| G407 count, 3D | an element resting on the frame was not counted | `bbAboard`: centre inside the chassis in plan, moving with the robot (≤ `BB_ABOARD_SLIP` 12 in/s relative), for `POSSESSION_CONFIRM` | QA34 |

- **What stays incidental**: driving past, a poke, a robot parked against an opponent NECTAR (the
  herd test's push speed, carry and face gates still apply), a deflection, and an auto-sorter that
  ejects at once (QA4: an immediate eject with no advantage is not STRATEGIC; it is still one
  WARNING).
- **G408 is a YELLOW, not a MAJOR.** QA23 quotes G408 with a MAJOR; Table 10-4 has none, and the
  manual wins (§1.7.1).
- **Card strings**: `G408 CONTROL of the opponent’s NECTAR past MOMENTARY`, `G408 opponent’s NECTAR
  CONTROLLED to score`, `G407 REPEATED CONTROL of 5+ elements`. Foul strings are a SERVER change.
- **State**: `bb.g408i` (instances, keyed `robot:element`, expire 3 s after their last tick) and
  `bb.aboard` (seconds aboard), both cleared outside the played phases (from `SIM_PATCH` 30 `g408i` is kept across the
  AUTO-to-TELEOP break) and absent until used.
- **Verification**: the CONTROL lane (`scripts/smoke-biobuzz/control.ts`), one incidental and one
  strategic check per change, 2D and 3D.

⚠️ **G204 IS ABOUT THE NECTAR, NOT THE SHOVER** (review, 2026-11-02). The excuse first read "an
opponent drives at you and you are not driving back at it", which a robot FLEEING satisfies: driving
away from a defender straight onto the opponent's NECTAR was excused, held or herded. G204 wants "a
deliberate act with limited or no opportunity for the team being acted on to avoid the penalty". It
now reads the robot's drive toward the ELEMENT — a loose one's position, a held one's capture point
(`pos` is left where the intake took it). Checks: shoved in (excused), fleeing onto it (warns),
shoved from behind onto it while not driving (excused), herding it while chased (warns).

⚠️ **A POLLEN-ONLY INTAKE COULD HERD THE OPPONENT'S NECTAR FOR FREE** (review, 2026-11-02). The
intake-mouth carve-out excused any element at a running mouth for its acquire window, including a
NECTAR the rollers can never take. Measured: the opponent's NECTAR pushed 70 in up the field with
the rollers on drew nothing, and the same push with them off drew the warning. It also let five
NECTAR at a POLLEN-only mouth count as four. `ControlGeometry.takes` (shared, optional, absent in
DECODE and Chain Reaction) narrows the carve-out to what the intake will take; BIOBUZZ sets it from
`SIM_PATCH` 13.

⚠️ **A BRIEF PUSH OF THE OPPONENT'S NECTAR IS BULLDOZING, NOT CONTROL** (owner ruling 2026-12-27,
`SIM_PATCH` 25, `bbPlow`): "pushing nectar briefly without excessive velocity is not considered control
and is just considered bulldozing/plowing. this is not a penalty." The herd test was built to count a
pile for G407, and calls a push after 0.45 s. Measured on patch 24, one NECTAR in front of the default robot:

| | patch 24 | now |
|---|---|---|
| full stick straight through it, 0.9 s | WARNING (in 3D the YELLOW too, 3 s later) | nothing |
| pushed 1 s, then driven away from | WARNING, and 3 s after it the YELLOW with nothing touching it | nothing |
| bumped along inside your own GARDEN, where it was already | WARNING and YELLOW | nothing |

⚠️ **THE 3 S AND THE 140 IN/S ARE OURS, NOT THE MANUAL'S** (read 2026-12-28: manual TU15 and the Q&A, which
is public at game-qa.firstinspires.org). What the manual gives is intent: "bulldozing" is "(inadvertent contact
with a SCORING ELEMENT while in the path of the ROBOT moving about the FIELD)" and is not CONTROL, while a push
"to a desired location or in a preferred direction (i.e., herding)" is. QA4: "There is no MOMENTARY exception for
G408". QA49: "Teams should be careful to ensure they do not herd SCORING ELEMENTS, as this is considered
CONTROL". Neither gives a length or a speed. The owner's aim is fewer penalties ("i dont want too many
pens happening", 2026-12-28) and left the numbers to us. The sim cannot see intent, so it reads it off how long, how fast and where to.

A loose one is CONTROL when the push lasts `BB_PLOW_S` (3 s, MOMENTARY's number), when separate pushes
of the same NECTAR add up to that (the sum drains at a tenth of real time, so tapping is no way round), when
the robot shoves it past `BB_PLOW_SPEED` (140 in/s at the contact), or when the push takes it into the
pusher's own GARDEN or HIVE. A long push is a WARNING at 3 s, and the
YELLOW only if it goes on for 3 s more, is done again, or takes it into the pusher's own GARDEN or HIVE (2026-12-28: both
used to land on one tick, so the driver was never warned first).
Held, and riding on the frame, are CONTROL from the first tick, as before.

- **140 is past normal driving on purpose**: the default robot shoves at up to 86 in/s and the fastest
  build at 123, so only a sandbox robot or one being rammed reaches it. Crossing the field takes about 2 s,
  so a full-length shove that scores for nobody draws nothing. Both numbers are the owner's to move.
- **Pinning one on a wall is still pushing it** while the robot drives at it. The herd test has to have
  called the push for long enough first: after a shove of about half a second its hold drains against the
  wall, and the pin draws nothing.
- **Forced** (G204, `rammed`): while an opponent shoves the robot into the NECTAR and it is not driving there
  itself, the push clocks stand still and nothing bills, however long it lasts. It ends when the robot drives at
  the NECTAR, or one touch from an opponent would excuse a delivery to its own GARDEN. The first version stopped
  excusing at 3 s, and a robot with no stick at all, rammed the length of the field, drew the WARNING and the YELLOW.
- **Known gaps:** the clocks are per robot and per NECTAR, so pushing five of them 2 s each draws nothing, and two
  partners get 3 s each on the same one. Knocking one out of the opponent's GARDEN is a brief push like any other.
- **It only ever excuses.** `bbPlow` reads the herd test's own ids, so a push that was free is still free.
- **G407 had the same two faults** until `SIM_PATCH` 30 ("LET ONE GO" above). The bots' `controlGuard` still slows for a NECTAR it could now drive through.

**G407's MAJOR stays per instance.** TU07's Table 10-6 expands the G407 row ("VERBAL WARNING. MAJOR
FOUL and YELLOW CARD per MATCH, if STRATEGIC") without capping the MAJOR; the cap ("Only 1 MAJOR FOUL
... in a single MATCH") belongs to a different row, "MAJOR FOUL per MATCH". With §10.6's "Unless
otherwise noted, all penalties are assigned for each instance", per instance is the reading, and it
is the owner's 2026-09-22 ruling. Manual text re-read 2026-11-02 from the TU07 HTML manual; the Q&A
answers cited above (QA4, QA23, QA34) were re-read 2026-12-28 and are as cited.

**THE AI: `controlGuard` (`ai/policy.ts`).** Before it, bot 2v2 matches under these rules voided an
alliance's score with a RED in 10 of 48 2D alliance-matches (8 seeds a tier); every red was a bot's
second yellow. 211 G408 instances came from bots swallowing the opponent's NECTAR (POLLEN + NECTAR
intakes) or pushing it (POLLEN-only intakes), and most G407 instances from ploughing a pile with room
for one. On every command, for each loose element it must not CONTROL — the opponent's NECTAR, and
the whole pile when hopper + pile would make five — the bot closes on it at no more than
`BB_AI_HERD_SAFE` × `POSSESSION_HERD_SPEED` (the herd test never acquires below that), sliding the
rest of its speed round it, and an opponent NECTAR within `BB_AI_MOUTH_GUARD` of a mouth that would
take it stops the rollers. Measured after (`scratch` card bench, `npm run bench:ai`'s seats):

| | voided alliance-matches | card events | points without fouls (easy/medium/hard) |
|---|---|---|---|
| 2D, old AI, patch 12 rules (seeds 1–16) | 0/96 | 51 | 196 / 291 / 352 |
| 2D, old AI, patch 13 (seeds 1–16) | 20/96 | 120 | 196 / 291 / 352 |
| 2D, guarded AI, patch 13 (seeds 1–16) | 0/96 | 4 | 181 / 270 / 308 |
| 2D, guarded AI, patch 13 (seeds 17–48) | 0/192 | 20 | 178 / 268 / 319 |
| 3D, old AI, patch 13 (seeds 1–8) | 2/48 | 45 | 144 / 261 / 300 |
| 3D, guarded AI, patch 13 (seeds 1–8) | 0/48 | 5 | 132 / 220 / 261 |

The guard COSTS scoring — about 7–13% of points in 2D and 8–16% in 3D, most of it the pile rule and
the stopped rollers. Cheaper settings were measured (a 2–3 in look-ahead, a 1 in mouth margin,
counting only touching elements toward the pile) and each brought reds back at about 1–4 per 100
alliance-matches; the owner's worry was a bot voiding a human partner, so the strict setting
stands. Net of fouls the guarded AI still scores more than the old AI under these rules (2D medium:
270 against 225). Replays are untouched: a recording carries every bot's commands.

**Not done:** issue #42 item 9 (the 2D solve at `play.ts` lets an element sit inside a frame); the
control test already uses each element's own radius, so the fix is in the physics, not here.

---

# IMMERSIVE VR (`scene/renderXR.ts`) — WebXR, added 2026-10-11

**What it is.** On a browser that can open an `immersive-vr` session (Safari on Apple Vision
Pro is the one tested), the 3D view shows an **Enter VR** button. Pressing it stands the player
at their own driver station at 1:1 scale, facing across the field, with a venue scoreboard
(red | phase + clock | blue) above the far wall. Same world, same physics, same input: the XR
path is a second CAMERA on the existing scene and nothing else. `src/sim/`, `sim3d/` and
`src/input/` are untouched, so solo free drive and solo matches step exactly as on the flat view.

**How it fits.** `GameScene.xr?: SceneXR` (`src/games/module.ts`) is optional and only the
BIOBUZZ scene supplies it, and only when `xrSupported()` (`renderScene.ts`) says yes — which is also
what fetches `renderXR.ts`, its own lazy chunk (`xr` in `bundleaudit.mjs`) — so no other game and no
non-XR browser sees a change except the dt clamp below. The rig (a Group parent of the XR
camera) carries the whole units/axes conversion: 39.37 in/m, WebXR +Y up → field +Z up, WebXR
forward → across the field. It sits on the floor at `driverEyePoint`'s x/y for the local
robot's alliance and TOP/BOTTOM role, in a `local-floor` space, so the player's real height
and lean come from the headset. It re-places itself when the role changes.

⚠️ **THREE FACTS MEASURED ON VISION PRO** (2026-10-11, visionOS Safari), each the cause of a
real failure before the fix:

1. **Window `requestAnimationFrame` FREEZES while immersive.** `GameController.loop` is driven
   from `renderer.setAnimationLoop` instead (`enterXR`), and `xrDriving` stops `loop` from
   re-queuing a window rAF. `xrDriving` is set BEFORE `requestSession`, because the first XR
   frame can run `loop` before `enter` resolves.
2. **The XR frame timestamp is a DIFFERENT CLOCK** from window rAF (~406 s behind). Passing it
   through made `dt` hugely negative, drained the accumulator, and froze the sim with the
   headset still drawing at 90 fps. XR frames are timed with `performance.now()`, and
   `frameLogic` now clamps `dt` at zero as well as at 0.25 s. That clamp is the one change on
   the non-XR path, and it cannot fire on a monotonic clock.
3. **Never `setRenderTarget(null)` inside the XR render.** three binds the headset's
   framebuffer at the start of each XR frame. Null sends the frame to the hidden page canvas:
   a black headset, 761 frames drawn and none seen. The XR branch at the top of
   `BiobuzzScene.render` skips the frame cap, the MSAA target, the minimap and the governor.

**Cost.** Render scale 0.5 of native (`XR_FRAMEBUFFER_SCALE`), foveation 1, shadows OFF while
presenting (restored on exit). On Vision Pro that is ~200k triangles, ~2 ms CPU per frame, and
90 fps (the contributor's measurement, 2026-10-11).

**MSAA: the headset's, not the page's** (merge review, 2026-11-02). The XR framebuffer is drawn
into directly, with no MSAA target to resolve through, so it wants multisampling. three asks for it
from the context's `antialias` attribute, read once when the renderer is built and used for nothing
else. The contributor's build created the context with `antialias: true` on every XR-capable
browser, which also multisampled the page's default framebuffer for the FLAT view, which draws
through its own target and never needed it. `BbXR.context` now builds the context
without it and reports `antialias: true` to three (measured in a browser with a stubbed
`navigator.xr`: three reads true, the page's `SAMPLES` is 0). NOT checked on a headset: if a
browser tied the layer's MSAA to the context's, VR would lose its MSAA and nothing else.

⚠️ **THE VENUE OVERHEAD LAYER WAS AN EYE LAYER.** three draws each eye with the camera's layers plus
layer 1 (left) or 2 (right), the other eye's taken off. `VENUE_OVERHEAD_LAYER` was 1, so the
lighting rig drew in the LEFT EYE ONLY. It
is 3 now, and the headset camera gets it like the other side-on cameras (`applyVenueLayers`).

**Merge review fixes (2026-11-02):** the scoreboard draws `world.match.scores` (fouls in, a voided
alliance 0 once the results are out), as the flat HUD does — it drew `bbScoreWorld`'s field points; the Enter VR button sits
at the top centre (the bottom centre is now the score bar's clock); only an interactive scene probes
for a headset; a session three cannot take is ended rather than left open; `exit` swallows the
rejection of a session already ending.

**Known gaps (not bugs in the sim):**
- Controller input is `navigator.getGamepads()` only (a paired DualSense on Vision Pro, which
  Safari exposes inside the session after a one-time permission prompt that is easy to miss).
  XR controllers (`session.inputSources[].gamepad`, e.g. Quest Touch) are NOT mapped, and no
  hand or gaze input is used. No rumble: Safari exposes no `vibrationActuator` there.
- The button only exists on the 3D view. Leaving VR uses the platform gesture (the Digital
  Crown on Vision Pro). The 2D HUD, menus and the pause screen are not drawn in the headset.
  Alliance and role are whatever the match already gave the local robot.
- Untested on Quest and other headsets. Nothing in the code is Apple-specific, but Quest's
  input and GPU budget are the two open questions.
- On Vision Pro the FLAT Safari window ran the 3D view at ~7 fps (CPU ~2.6 ms/frame, so a GPU
  or compositor limit; the contributor's report). Not investigated. The page's `antialias` was one
  suspect and is gone (above); whether it was the cause is not known.

## WINTER DECOR — 2026-12-26

Owner: "optional holiday/winter effects and decor all around that can be turned off in settings & onboarding".
The switch is `src/winter.ts` (`winterOn()`: December and January, unless turned off). DRAWING ONLY.

- **Files.** `graphics/winterLayout.ts` is the places, per venue, no three.js. `scene/renderWinterParts.ts` is
  the shapes, `scene/renderWinter.ts` puts them together. One lazy chunk, fetched only while the decor shows.
  `renderScene.ts` owns when (`syncWinter`). The 2D boards' dressing is `src/render/winterBackdrop.ts`, its own
  chunk, all three games.
- ⚠️ **NOTHING STANDS BETWEEN AN EYE AND THE FIELD.** In a modeled room the decor is outside the row's
  `cameraRoom`; in a generated one it is past the 620-in orbit, or behind the stands' camera line. A piece nearer
  than that is marked `near` and an eye past `WINTER_NEAR_EYE_R` leaves it out (`syncWinterNear`: a shorter
  instance count and draw range, not another draw). The WINTER lane sweeps every in-match eye against the built
  triangles. Move a tree, run `--lane winter`.
- **Nothing busy behind the HIVE either** (`behindHive`): seen from the blue station, two snowy trees stood right
  behind the clear CELLS in the Houston hall. No tree, wild ones included, stands in that band from either side.
- ⚠️ **A NEW MODELED ROOM NEEDS ITS OWN LAYOUT**, measured off its file (`MODELS` in `winterLayout.ts`): the lane
  fails for a row without one, and checks that each tree stands on that room's floor and each line hangs from it.
- **Not lit, not in the shadows, not in the room probe.** The bulbs are emissive only: the field looks exactly as
  it does without them. VSM draws casters AND receivers, so the decor is neither.
- **Colours keep off the game's**: no red, blue, yellow or bright green. The lane reads the vertex colours.
- **Cost** (`WINTER_CAPS`): Low one draw, Medium three (four outdoors), High three (five outdoors, with the
  falling snow, which is one draw of points moved by the world's own clock). No other per-frame work.
- **Off by construction** where the date must not matter: no page (the smoke lanes), a fixed-tier scene (a
  replay's video, a gallery still), a 2D canvas that is not on the page (the 2D video). `shots.cjs`,
  `firstload.cjs` and `cadfieldprobe.cjs` store it off.
- **It arrives with the room, never after it**: in the first frame when its chunk is in (`createBiobuzzScene`
  waits for it, `warmBiobuzz3d` warms it), and in the same swap as a modeled room. A later change goes through
  `onLateSwap`, so the menu stage crossfades it.
