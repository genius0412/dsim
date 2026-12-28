<!-- governs: src/robotImport/** -->
# Robot import — the importer engine, its frames and its budgets

The contract is `docs/robot-import-plan.md` (§3 and §4 bind). This guide is the engine's half:
which frame every number is in, how detection works, and what each budget is. Read it before
touching `src/robotImport/**`.

## Where it ships: ALPHA ONLY

Owner, 2026-10-10: "We will not deploy the robot importer feature to main until I tell you to, but
we will keep it on alpha. Note that things like fixed shooter should stay." So the importer is gated
per deployment, in two halves over one rule. **Do not open it on production without his word.**

⚠️ **PRODUCTION RUNS THE MERGED CODE WITH THE IMPORTER CLOSED, AND OPENING IT IS A RELEASE OF ITS OWN.**
Everything a public importer needs (the share-look consent, the host's setting, the Public-room rules,
withdrawal, the rate gate, the `look` report, the relayed-mesh box, the editor's hardening) ships with the
merge to main, correct while the gate is shut; the flip afterwards is one line (`IMPORTER_CHANNELS`) plus
the checklist under "Opening production" below. "Relayed to a room" says what a public room enforces and
where; the engine's own rules are the sections above it.

- **The rule**: `importerOpenOn(channel)` over `IMPORTER_CHANNELS = ['alpha']` (`src/net/imported.ts`).
  An unknown channel is closed. THE GATE IS THAT ONE LIST: both halves below read it.
- **Client (cosmetic)**: `importerEnabled()` (`src/seasonVisibility.ts`), the build's
  `VITE_APP_CHANNEL` (the alpha site bakes `alpha`), or a dev server, or `VITE_ROBOT_IMPORT=1`.
  Closed, it hides the import route (the URL falls through to the robot page), the Imported robots
  row, the lobby's library cards and the relay setting, `useLibrary` loads nothing, and a room this
  tab hosts takes no import (`hostRuntime.start` sends the same gate in its open message). ⚠️ **Every
  way INTO the importer takes the gate**: Play's **Import** button (`ModeSelect`'s `onImport`) is drawn
  only when `App` passes it, which it does only when `importerEnabled()` is true, at both `<ModeSelect`
  call sites. It was passed unconditionally and, where the importer is closed, navigated to the robot
  page, so every production player saw an Import button for a feature that is not shipped. A new entry
  anywhere in `src/ui` takes the same gate or is not drawn.
- **Server (authoritative)**: `IMPORTS_OPEN_HERE` (`server/channel.ts`, `importsOpen`), the server's
  own `SERVER_CHANNEL` (`fly.alpha.toml` sets `alpha`) or `ROBOT_IMPORT=1`, which wins over everything.
  A `LAN_MODE` server (the desktop app's own LAN host, or anyone running the LAN bundle) answers
  `importerOpenOn('stable')`: it FOLLOWS THE STABLE CHANNEL'S RULE, so it is closed today, opens with
  production at the flip and closes with it. `electron/lanHost.cjs` sets NO `ROBOT_IMPORT` (setting
  it would hold LAN open whatever production does; smoke H9 pins its absence). A desktop LAN host runs
  the server bundled with its own release, so it opens only from a desktop build made after the flip.
  Closed, `/api/presence` advertises neither `robotImport` nor `importVisuals` (`advertisedCaps`),
  and every room refuses an imported robot at the door (`RoomConfig.imports`, resolved once on the
  socket thread and sent to the room's worker). The client's channel is never trusted for this.
  **`'imports2'` is advertised either way**: it says the machine runs the code that knows the host
  setting and the Public-room rules, so a production `/api/presence` that lists it and lacks the other
  two is the proof, region by region, that every machine runs the merged code CLOSED (the flip's
  precondition; `docs/area/netcode.md` "goes public").
- **Nothing is stripped.** Production's database and origin have never held an import; alpha's
  are its own. A gated client that meets a stored import anyway (a dev client signed in to a
  production account) shows and drives the player's standard robot (`withoutImport`, App's `shown`)
  while App keeps the stored copy, and an edit there goes to `lastStandardSpec` (`keepImportActive`);
  "Reset all settings" bypasses it, so a reset resets. The settings save still
  sends `robotImport`/`importTune` on every channel: without them the server's merge would put
  back a fixed launcher the player removed (accounts.md "SETTINGS SYNC").
- **Not gated**: the DECODE and BIOBUZZ fixed shooters, fixed hood, setpoint flywheel, hand loading,
  the StarterBot cards, the `SIM_PATCH`es, and the sim, renderer and relay support for imported
  specs. They are everyone's.
- **Local builds**: `npm run dev` is open; a `vite build` is closed unless `VITE_ROBOT_IMPORT=1` (the
  import probes and `shiftaudit`'s import pass need it); a local server is closed unless
  `ROBOT_IMPORT=1` or `SERVER_CHANNEL=alpha`. The desktop build's own client is closed like any
  production build; its LAN host follows the stable rule above.
- ⚠️ **THE IMPORTER IS NOT THE AUTONOMOUS GATE.** Adding `'stable'` to `IMPORTER_CHANNELS` does not
  touch Zenith autos: their gate reads the channel in `vite.config.ts` (`=== 'alpha'`) and stays
  alpha-only until a Zenith release carries host mode (`docs/area/autos.md`, "Going to `main`").
  Production's Vercel scope must therefore have **none of `VITE_APP_CHANNEL` and `VITE_ROBOT_IMPORT`**:
  `VITE_APP_CHANNEL=alpha` there would also put every production player in alpha's matchmaking pool,
  stop their results persisting and switch on autos.
- **Opening production** (owner's word only; its own release, after the merge has reached every
  machine and region CLOSED, which `/api/presence` proves by listing `imports2` and lacking the two
  import words). The commit: `IMPORTER_CHANNELS = ['alpha', 'stable']` (both halves, and desktop LAN
  hosts from a desktop release built after it), the comments in `imported.ts`, `server/channel.ts` and
  `.env.example`, this section, the "ALPHA ONLY" words in `netcode.md`, and the smoke pins that assume
  closed (the importer-gate and `imports/gate:` checks, plus every check that treats a room with no
  `imports` as closed: run `ROBOT_IMPORT=1 npm test` and `ROBOT_IMPORT=1 npm run test:workers` BEFORE
  editing to find them, and give those rooms `imports: false` explicitly). Before it: `npm run build`,
  `npm run bundleaudit`, `npm run bundleaudit:importer`, `npm run costprobe` (snapshot bytes unchanged:
  an import adds none per tick). **Server first** (`DEPLOY_ANY_TREE=1` once for exactly the flip
  commit, `deploy.md`), then main/Vercel: a client first would leave every tab loaded in the gap
  holding cached closed caps (`serverCaps()` lives for the page) and falling back until it reloads; a
  pre-merge server instead drops `spec.imported` silently while the client predicts it, which is why
  the merged-closed roll comes first. Rollback: promote the previous Vercel deployment, then
  redeploy the server from main's previous commit; stored imports stay on devices and in settings (a
  closed build hides them with `withoutImport` and keeps them).

## Layout and the lazy boundary

| file | imports | chunk |
|---|---|---|
| `types.ts` | nothing but types | main-safe |
| `drive.ts` | `src/sim/drivetrain`, `src/config` | main-safe, DOM-free |
| `geometry.ts` | `src/types` | main-safe, DOM-free |
| `shareFile.ts` | `shareModelCheck.ts`, `drive.ts` (the cartridge cap), `geometry.ts` (the hull cap) | main-safe, no three |
| `shareModelCheck.ts` | nothing | the allowlist a share file's model is held to; pure, in `shareFile`'s chunk |
| `library.ts` | `storageKeys`, IndexedDB `decodesim.robots` | main-safe, no three; a READ never creates the database (`dbExists`) |
| `libraryIds.ts` | types only | main-safe (the robot page and the lobby read it) |
| `engineLoader.ts` | one dynamic `import()` | main-safe |
| `engine/**` | three.js, loaders, meshopt, occt | **lazy**: `engine/importerEngine.ts` is the one entry |

- three.js may be imported only under `src/games/biobuzz/scene/` and `src/robotImport/engine/`.
  Every caller reaches the engine through `loadImporterEngine()` (`engineLoader.ts`), the one
  dynamic specifier. The RENDER lane (`scripts/smoke-biobuzz/render.ts`) fails a static import of
  `engine/` from outside it, a second specifier, or three.js anywhere but the two zones.
- `engine/gizmo.ts` (the placement handles in 3D, with three's TransformControls) is reached by its
  own `import()` from `engine/preview.ts` the first time a state carries `gizmo`, so the engine chunk
  does not carry it (bundleaudit's `gizmo` route, 7.8 KB gz; static, it put `importer` at 105.4).
- `engine/stepReader.ts` is reached by its own `import()` from `engine/load.ts` and starts the STEP
  worker (`stepWorker.ts`), which reads the dropped file itself and runs occt in workers of its own
  (`occtWorker.ts`, a worker made inside a worker, which Vite bundles as its own chunk), so the glue
  and its 7.6 MB wasm (a Vite `?url` asset) are fetched only when a STEP file is dropped, and a
  420 MB STEP neither freezes the page nor passes through it. occt-import-js is LGPL-2.1, a
  devDependency like three (bundled, never installed on the server); it needs a credit on the
  Contributors page. See "Real CAD" below for what the STEP worker does with a big file.
- Two lazy zones share three.js, so once both are reachable Rollup hoists three (with GLTFLoader,
  the meshopt decoder and BufferGeometryUtils) into a shared chunk named after one of its modules.
  `bundleaudit` bills it to `scene` by its `WebGLRenderer` marker and routes `renderScene-*.js`,
  `importerEngine-*.js` and the STEP files by filename. Until a screen imports the loader, a
  production build drops the engine; `npm run bundleaudit:importer` builds with the loader as an
  extra entry and audits that.
- **The engine runs two more workers** (see "Workers" below): `importWorker.ts` and
  `measureWorker.ts`, each its own chunk (route `importworker`, by filename, with the import worker's
  lazy `meshoptDecoder-*.js`). A worker is made only as `new Worker(new URL('./x.ts',
  import.meta.url), { type: 'module' })` inside `engine/` (a smoke check pins the form), and what it
  runs touches no DOM (another check).

## Frames — every number is in exactly one of these

1. **Source**: whatever the file says. glTF is metres, +Y up, front +Z (glTF 2.0 §3.4). STEP is
   read by occt in millimetres (`linearUnit: 'millimeter'`). 3MF carries a `unit` attribute.
   STL, OBJ and PLY carry no units.
2. **Model frame**: inches, +x front, +y left, +z up, floor at z = 0, x/y origin at the centre of
   the footprint's bounding box. Independent of the wheels, so it does not move when a wheel is
   dragged. Wheel overrides and mechanism placements made in the editor are stored here.
3. **Robot-local frame** (plan §3.1): the model frame shifted so the origin is the wheelbase
   centre (the mean of the four wheel contacts; the footprint box centre when wheels are unknown).
   `ImportedRobot` is in this frame. `modelToRobot` / `robotToModel` convert.
4. **Stored mesh** (the library GLB and the share file): glTF conventions, so any viewer shows it
   upright, life-size and facing the viewer — metres, +Y up, +Z front, +X left, origin at the
   robot-local origin on the floor. `STORED_MESH_TO_ROBOT` (column-major 4×4, `types.ts`) maps it
   to robot-local inches: x = z/0.0254, y = x/0.0254, z = y/0.0254. It is a pure rotation and
   scale (det > 0), so winding is preserved.
5. **Top image**: 512 px square, transparent, front = image up, robot left = image left.
   `topImageFrame(hull)` gives its centre (the hull's box centre) and inches per pixel (the larger
   box side plus 0.5 in a side, over 512). A pixel (u, v), origin top-left, is robot-local
   x = cx + (256 − v)·s, y = cy + (256 − u)·s. Renderers recompute it from `spec.imported.hull`.

## Detection

- **Units**: the robot's largest extent should be near 15 in. Every candidate unit (mm, cm, m,
  in, ft) is scored by |ln(extent/15 in)|; the format's own unit gets a 0.35 head start. STEP and
  3MF units are read, not guessed. A glTF exported in millimetres is 450 "metres" long and loses.
- **Up axis**: the format default (glTF +Y, everything else +Z) plus a geometric tiebreak over all
  six signed axes. A robot stands on its wheels, so the right "down" has (a) floor contacts that
  spread across the footprint, (b) a centre of mass inside the support polygon, and (c) almost no
  flat, downward-facing area at the very bottom. A robot on its side fails (b) and (c).
  ⚠️ **A SMALL PART BELOW THE WHEELS DECIDES NEITHER THE UP AXIS NOR THE FLOOR** (`standFloor`,
  `geometry.ts`, 2026-11-27). When an axis's lowest point shows no wheels (the same floor-contact search
  `orientParts` runs), the floor is looked for at each body's lowest point up to 3 in higher (levels
  0.05 in apart, at most 60) and taken at the first level where four contacts stand in a rectangle at
  least 4 in a side, EACH WHEEL-LIKE (a body on its own ground there, centred within 0.6 in, 1 to 8 in
  tall and as long as it is tall along a level axis: four posts on a top plate are not), with what lies
  below under 5 % of the surface area and 10 % of the plan box. **The raise is a fallback**: `detectUp`
  scores all six axes as before and takes that winner; if the winner's own lowest point shows wheels
  that is the answer bit for bit, and a lowest point that already shows wheels is never raised. Only
  when it shows none is the FORMAT'S OWN up axis (`formatDefaultUp`: a STEP's +Z) scored from a raised
  floor, and it may then win. **Once the axis is chosen, one rule for the floor**: `orientParts` puts
  z = 0 at the raised floor in ONE shift (so `toModelFrame` stays bit for bit) for whichever axis was
  chosen, by Auto or by hand, because a saved robot re-opens with the axis Auto chose set by hand and
  must measure as it did on its first read; the height is measured from it and floor contacts leave out
  what hangs below. What hangs there is offered for deleting ("Floating parts"). Measured on real team
  assemblies, 2026-11-27; the cost is about 90 ms more per orientation on a 250k copy, in the worker
  (worst case 0.3 s an axis on 20,000 bodies starting at as many heights).
- **Front** (`detectFront`, `FrontDetection` in `types.ts`): the CAD front view (−Y front when Z is
  up, +Z front when Y is up) unless the geometry says otherwise with confidence. Three cues vote
  along the footprint's two axes, weighted 1 / 0.5 / 0.35: an INTAKE (geometry no higher than
  3 in that reaches past the outermost wheel further at one end than the other, ¾ in dead band,
  all of the vote at 2¼ in, scaled by how much of the robot's width its outermost 1.5 in covers),
  the WHEELS set back from one end (wheelbase centre against footprint centre, ½ in dead band),
  and the MASS (surface-area centre) toward the other end. The confidence is the strongest axis's
  vote less the other axis's; at 0.6 and over the front is DETECTED and the editor turns the robot
  to it as the file is read ("Detected from the intake"); under it the front is ASSUMED, the Model
  step says "Assumed: the CAD front view", and Review carries a note (`front-assumed`, Fix → the
  Turn buttons) until the player turns it. A saved robot's stored mesh, and a setup that names a
  yaw, are never re-detected. **A robot drives square to its wheels' axles** (`wheelAxleVotes`,
  2026-10-04): with three or more wheels read about x and none about y, the front is ±y, the votes
  along x are dropped and the confidence is the y votes' alone (silent votes still leave it
  assumed). Offset Robotics' concept robot (axles along the CAD's x, a tubing intake above 3 in):
  assumed at 0.07, now detected at 0.78 facing its intake; the starter bots read exactly as before. Measured: the synthetic robot (4- and 6-wheel, facing either way) is
  found in all 24 orientations; the stress robots in every orientation whose up axis is found;
  goBILDA's BIOBUZZ starter bot (a front roller intake) in all 24, confidence 0.65; goBILDA's
  DECODE and REV's DECODE starter bots (no intake, launcher at the front) are ASSUMED in all 24
  (confidence 0.12, and 0.09–0.30) and their CAD front is their real one. Never wrongly detected
  on any of them (measured on the stored meshes the editor saved, turned through all 24
  orientations).
  **The build's intake settles an assumed front** (`frontFromBuild`, 2026-11-06). The intake cue
  above reads geometry under 3 in past the outermost wheel, so a CAD without drive wheels, or with
  its rollers higher up, stays assumed. When the front is assumed and `readBuild` (below, the
  editor's first read of a new file) finds a CLEAR intake edge (a ramp the file shows deployed
  there, or more roller groups at that edge than at any other: `CadBuild.edges`), the editor turns the
  robot to it once and calls the front detected ("Detected from the intake"); after a turn the build
  is read again in the new frame. A quarter turn only when no detected wheel rolls the other way
  (`wheelAxleVotes`). Never over a detected front, a player's turn, or a saved robot.
- **Floor contacts → wheels**: vertices within 0.15 in of the floor (0.5 in if that finds fewer
  than four wheels), joined when within 1 in of each other OR when a mesh edge runs between them
  inside the slab. The edges matter: a cylinder's contact line is two cap vertices a wheel-width
  apart (one wheel, not two), and an intake roller's is one edge a robot-width long (one long
  contact, not two wheels). Clusters longer than 3.5 in are an intake or a skid. Four or more wheel
  clusters → the four corner ones (extremes of ±x ± y after normalising by the layout's extent);
  fewer → a reason, and the rectangle default. `detectWheels` reports them as found;
  `finishMeasure` lines them up (below).
  ⚠️ **A frame can hang inside the slab** (`WHEEL_THIN_SLAB_IN`): Offset Robotics' concept robot has
  its side plates 0.10 in off the floor, and at 0.15 the four corners were plate ends and a gearbox.
  No four corners, or four that are no rectangle within `WHEEL_SQUARE_TOL_IN`, are looked for again
  at 0.08 in and taken when they are one (Offset: its four mecanum wheels). A robot found square at
  0.15 is measured as before.
  ⚠️ **No wheels found: a guess inside the DRIVE BASE** (`wheelGuessIn`, `OrientedMeasure.wheelGuess`,
  2026-11-06). A CAD exported without its drive wheels stands on whatever is lowest, and the old
  default (1.5 in inside the WHOLE footprint box) put the wheels under a top, a turret or a folded ramp
  that overhangs the base. The guess is 2 in inside the front and back and 1.5 in inside the sides of
  the box of everything within 1 in of the floor. It is `wheelsUsed` (so the origin, the stored
  descriptor's `wheels`, the turn rate and Home use it) with `wheelSource` still `'none'` and
  `wheelsGuessed` set: the Model step says "Placed at the drive base's corners" and Review keeps the
  `few-wheels` note. Wheels placed by hand or detected never read it.
- **Footprint hull**: monotone chain on every vertex's (x, y), reduced to ≤ 16 vertices by a
  MIN-MAX search (binary search on the tolerance; farthest-reach walks from every start), an inner
  approximation whose measured maximum deviation is reported. Greedy removal alone is a local
  optimum (a 64-gon circle cut to 16: 0.26 in, against 0.17 for even spacing). Then quantised to
  1/64 in and re-hulled so `coerceImported` leaves it unchanged.
- **Measured on a simplification.** The engine simplifies once per file, in the source frame
  (simplification commutes with rotation and uniform scale), and measures the result: at Light the
  stored 250k, at Full a copy of about `MEASURE_TRI_BUDGET` (250k) that keeps every body ("Full
  detail" below), so the measurement, the part finders and picking cost what they did while the
  preview, the bake and the match get every triangle. At 100k, against measuring every triangle of the stress robots (0.5,
  1.5 and 3.9 M), that cost at
  most 0.07 in of hull, 0.13 in of wheel centre and 0.01 in of height, with the same units, up axis
  and band count (`stressbench.ts --full`); `npm test` holds the 0.5 M robot to 1/16 in, 0.15 in and
  0.02 in.
- **Two halves, cached** (`measureSession.ts`). `orientParts` (units and up detection, the model
  frame, the raw hull, floor contacts and wheels, bands) depends only on the units, up axis, yaw and
  band switch; `finishMeasure` (the hull cap, manual wheels, the origin, the band shift, the checks)
  on the rest. `measureParts` is the one composed with the other, and the engine keeps one
  orientation per key, so a wheel drag or a drivetrain edit re-runs only the finish (under a
  millisecond) and the model-frame arrays keep their identity (the preview does not rebuild).
- **Colours are linear RGB** everywhere (`MeshPart.color`, three's working space, glTF's
  `baseColorFactor`). occt already returns linear: converting its colours again darkens them.
- **Height bands** (BIOBUZZ 3D, `computeBands`): triangles are clipped into 0.5 in slices, each
  slice hulled, and the slices split into ≤ 5 contiguous bands by DP on the volume a band's hull
  wastes, waste under `LOW_BAND_IN` (2.5 in) counting `LOW_WEIGHT` (8) times. Bands are emitted only
  when they save ≥ 5 % of the single prism's volume. Each band hull ≤ 12 vertices.
  - ⚠️ **A FLOWER's middle plate is a band of its own** (`BAND_OWN_Z`): its heights, 0.1 in clear
    either side and out to the 1/64 grid (3.796875–5.359375), are one slice no band shares. A band
    holding the plate's heights with anything else carries that thing's front: on goBILDA's BIOBUZZ
    bot the cross bar just under the plate reaches 7.81, the frame at the plate 7.69. The 0.1 in is
    for the engine: a 3D prism's edge is rounded (eroded by `r`, a contact skin of `r`), and a band
    ending 0.013 or 0.06 in under the plate caught the plate's edge with it; 0.09 did not.
  - **Cuts** (`bandCuts`, `ImportedBand.cuts`): a band is one convex prism, so it bridges any gap
    in its edge, such as the frame between two side rollers. Each edge of each band reaching the
    plate or above (`CUT_FROM_Z`) is sampled in 16 bins across the hull; a bin's model edge is the
    furthest any triangle, clipped to the band's heights, reaches inside it (± 0.05 in), and runs of
    bins the hull overstates by 0.1 in become a cut at the run's furthest model edge + 1/16 (the
    measured copy is simplified, and its surfaces sat 0.03 in inside the full mesh's on goBILDA's
    BIOBUZZ bot). A cut only ever removes empty space. Two an edge, ranked by width × depth to 1 in, so an empty corner
    cannot crowd out a recess. Lower bands carry none: nothing on the field reaches into a robot
    below the plate, and each cut costs the 3D body convex pieces. The game reads them
    (`bbImportClipReach`, `docs/area/biobuzz.md`).
  - An existing library robot picks both up when it is opened in the importer and saved: the editor
    re-measures the stored mesh.

## Budgets

- **Full** (`FULL_DETAIL`, `triBudget` 0, the default) keeps every triangle the reader makes (less
  the degenerate ones the weld drops); **Light** (`LIGHT_TRI_BUDGET`) simplifies to 250,000 with one
  error bound for the whole robot (`engine/simplify.ts`, "Mesh quality"). A setup from before reads at
  the budget it names (250k was Standard, 400k Maximum); nothing caps a budget from above. One
  material per source colour; textures are dropped.
- Stored GLB ≤ 128 MiB (`MAX_MESH_BYTES`; 4 MiB while every robot was 250k), written by `engine/storedGlb.ts` with
  `KHR_mesh_quantization` and `EXT_meshopt_compression`, both required. Positions are 14 bits per
  axis over each mesh's largest side, dequantised by the mesh's node (a translation and one uniform
  scale). Normals are creased at 40° and stored as 8-bit octahedral. `_BODY` is unsigned 32-bit.
  Indices are 16-bit below 65,535 vertices. The encoder is meshoptimizer's (a lazy chunk, fetched on
  a Save).
- Measured on the REV and goBILDA kits at 250k: 8.5–9.5 bytes a triangle against GLTFExporter's 51,
  so 250k is 2.0–2.3 MiB and 400k about 3.6 MiB. Quantisation moves a vertex 0.022 mm at most;
  normals are off by 0.3° on average, 1.2° at most. Dense CAD packs tighter: at Full, REV's 2.31M
  are 10.2 MB (4.6 bytes a triangle) and goBILDA's BIOBUZZ 5.66M 27.0 MB (5.0). If a bake still
  comes out over the cap, the triangle target drops in proportion and the mesh is simplified again.
  The cap is in BYTES, so the triangle count it admits depends on the detail: about 14M triangles
  at Light's 9 bytes a triangle, but 27 to 29M at the vendors' kits' 4.6 to 5.0 at Full, and 20.7M at
  the dense stress robot's 6.5 (measured 2026-11-26). `SHARE_MAX_TRIANGLES` is derived from it
  (`MAX_MESH_BYTES / 4`, 33.5M; "A share file's model is held to what DSIM writes"), never a guess at
  a robot's size, so the cap cannot refuse a file the editor itself exported.
- Every reader sets three's meshopt decoder: the 3D scene's loader, `parse.ts` (an edit of a saved
  robot, a share file) and `liteMesh`. The scene turns positions and normals back into Float32 on load
  (`floatAttribute`, `renderImported.ts`, straight off the typed array), because ANGLE on D3D11 draws
  quantised attributes slower: four 250k robots took 2.21 ms a frame quantised and 1.31 ms as float
  (RTX 4070 Ti, 1080p). It drops `_body` there as well, which the scene never reads.
- A float stored mesh saved before still loads as it did, and is never re-baked.
- A share file is the stored mesh with the setup in its JSON, so it is compressed too. Every build
  with the importer opens one, since `parse.ts` has set the meshopt decoder from the first engine. A
  glTF viewer needs both extensions; three.js and Babylon.js read them.
- `ImportedRobot` ≤ 6 KB JSON: 16 + 5 × 12 hull vertices and 5 × 8 cuts at their longest is about
  5.2 KB. goBILDA's BIOBUZZ bot is 3.4 KB (1.6 KB with the three bands it had before 2026-10-04).
- The drivetrain numbers shown are `driveParams`/`pushForce` of the spec that will be saved. The
  equivalent rpm is motor free rpm ÷ gearbox ÷ external ratio × (wheel mm / 104), because the sim
  models wheel rpm at a 104 mm wheel (`SPEED_PER_RPM`). Catalogue sources are cited in `drive.ts`.

## Workers: nothing that scales with the triangle count runs on the main thread

A real FTC export is 1–5 M triangles (every screw thread, chain link and gear tooth). Measured
before this rule, a 3.9 M-triangle STL froze the editor for one 3.6 s task and a units click cost
110–200 ms. So, in the editor:

| work | where |
|---|---|
| parse GLB, glTF, STL, OBJ+MTL, PLY, 3MF (and a zip holding one); merge by colour; weld; simplify; crease | `importWorker.ts`, one per import, terminated when it answers |
| STEP (and a zip holding one): read, check, split, occt | `stepWorker.ts` and its `occtWorker.ts` pool, then the parts go to the import worker for the rest |
| 3MF: three's loader | the import worker, with `miniDom.ts` as its `DOMParser` for the length of the parse (a worker has none); the main-thread fallback keeps the page's own |
| a new orientation (units, up axis, turn) | `measureWorker.ts`, one per model in the editor, holding a copy of the prepared model |
| the light half of a measurement, the model-frame arrays | main thread, from the worker's small `OrientedMeasure` (`toModelFrame` rebuilds the arrays bit for bit) |
| the bake's mesh half: the robot-local frame, the split into moving parts, the GLB export and its refits | the import worker (`bakeModelHere`: `bakeScene.ts`, `bakeMesh.ts`, `storedGlb.ts`); the two pictures need WebGL and stay, with `compileAsync` first |
| a share file added to the library | the import worker, at a budget no file reaches (nothing simplified, nothing measured apart); the pictures stay |
| a room's lighter mesh (`liteMesh`) | the import worker (`liteMeshOff`, a lazy `lite-*.js` there); it was on the main thread, 0.3 s from a 69k float mesh and 0.8 s from a 250k one (Node) |
| the moving-part search (`findMoving`, `readBuild`) | `measureWorker.ts` (`find`, on its own copy of the parts the editor would search; see below) |

- ⚠️ **THE MOVING-PART SEARCH RUNS IN THE MEASURE WORKER** (owner, 2026-11-08: "It is so laggy once
  I import and it freezes and i cant click any buttons"). Profiled on Offset's robot (Electron, the
  CDP profiler, long tasks): one 205-s task after the import, 227 s of main-thread work in all, nearly
  all of it `touchingPairs` over every pair of bodies in a big box (the riders pass 104 s, the ring
  test under the intake-stage search 81 s, the turret's piece filter 18 s, each `readBuild`), and the
  search read the whole build again just for the launcher. Fixed in two steps:
  - **Contact is asked pair by pair** (`contactIndex`, memoised on the parts): each body's triangles
    are gridded, with their normals, planes and boxes (`faceFacts`, `onFace` turns most away before
    the exact distance), and its vertices bucketed, only when first asked about; a pair is tested once
    and remembered, and a flood stops at the first contact that settles it. `ridersOf`, `ringsAbout`,
    `onTheRing`, `mountedOn`, `liftPayload` and `findIntakeArm` ask it. The search reads only the
    launcher (`readLauncher`), and the build's turret check skips the piece filter
    (`findTurret(…, pieces = false)`). Offset went to a 2.7-s longest task, 9.8 s in all.
  - **Then the search left the page's thread** (`findMoving.ts`, 2026-11-09). The editor turns its
    build into plain flags (`MotionSearch`, `BuildSearch`: the wheel spots, the intake spans, the
    launcher's point, turret, ramp, an element's size) and asks `findMoving(model, setup, search)`;
    the measure worker builds the parts the editor would search (every triangle at Full, else the
    measured ones; `toModelFrame` in the frame the editor's measurement names, less the deleted
    bodies), keeps them while that frame holds (so the build read and the search after it share one
    contact index), and answers with plain rows. Normals are not sent: no finder reads them.
  - **The editor's side is asynchronous.** One search at a time, keyed by its inputs, so an effect that
    runs again starts no second; an answer lands only if the document is still the one searched (the
    same model, `orientKey` unchanged, and for Find moving parts the rows the player had), else it is
    dropped. Save already waits for the build and the moving parts (`autoDone`). The Moving parts
    panel says "Looking for moving parts…" and holds its Find button meanwhile. A search that fails
    reads no build, finds no rows, or keeps the rows an older finder found, so the editor never waits
    on it.
  - **Fallback:** no `Worker`, or a worker that stopped: the same `runSearch` on this thread, a task
    later, on `normalise`'s own parts. A search that threw IN the worker is not run again here (it
    would throw again, after seconds of this thread). `npm test` holds the worker's copy (no normals,
    its own frame) and the fallback to the editor's answer.
  - **Measured after:** the production build in offscreen Electron (software GL), the commit before
    against this one. Offset: longest task 2972 → 604 ms, 10.7 → 5.4 s blocked in all, Save ready
    10.3 → 9.4 s after the model loads. The team's own robot: 512 ms, 1.6 s, ready in 2 s (1.1 s and
    3.6 s before, measured on the dev server). What is left is
    three.js drawing the preview under software GL and `normalise` rebuilding the model frame, not
    the search. The editor's rows are the headless pipeline's, row for row, on both, and the nine
    vendor STEPs find exactly what they found before.

- **Identical outputs.** Every move is the same code in another thread, and `npm test` holds each to
  the old result bit for bit: the halves against `measureParts`, `toModelFrame` against the arrays
  measured on, the streamed STL reader against three's loader, the weld without its three
  quantised arrays against the weld with them, the direct `partsFromObject` read against
  `Vector3.applyMatrix4`. Arrays cross TRANSFERRED; a buffer listed twice is a `DataCloneError`, so
  `partBuffers` dedupes.
- ⚠️ **THE WELD KEEPS ONE TABLE SLOT PER QUANTISED KEY** (`weld`, `engine/meshOps.ts`; merge audit
  2026-11-26). A vertex whose quantised key is not an int32 (NaN, ±Infinity, past ±2^31) stops at its
  key's slot and becomes a vertex of its own WITHOUT adding a slot, so identical non-finite vertices no
  longer share a cluster that every later one walks to the end of: 80k NaN vertices took 14.6 s
  (quadratic, in an import worker nothing cancels, and a share file can carry them) and take 3 ms. The
  output is the first weld's bit for bit, NaN and far coordinates included (smoke `robot import (scale)`
  pins it against the first version). **Do not "fix" a NaN by dropping it there**: that pin forbids it.
  The simplifier's `extentOf` skips ±Infinity vertices for the same reason (a NaN never passed a
  comparison): one infinite vertex made the weld tolerance infinite and collapsed the whole model into
  one point. Every fixture's simplified output (glb, stl, obj, ply, 3mf and the stress robot, at Light,
  the Full measured copy and 5k) is byte for byte the same as before.
- **The streamed STL reader** (`parseBinaryStlWelded`) reads a binary STL in 3.2 MB slices and merges
  bit-identical vertices as it goes, so a 184 MB file never sits in memory un-indexed; an ASCII STL,
  a colour STL or one whose length disagrees with its count goes to three's loader.
- **Cancel terminates** the import's workers (occt and meshopt cannot be interrupted from inside);
  the promise rejects with an `AbortError`, which the editor shows nothing for. A new drop cancels the
  last one. Measured, the core goes idle within 0.25–2 s of the click.
- **While a new orientation is measured** the editor shows the last measurement of this model and
  holds what would act on it (default placements, a wheel drag, Save, Test drive, Export); past
  300 ms the panel title says "Measuring…".
- **Fallbacks.** No `Worker`, or a worker script that does not load: the same steps on the main
  thread (`load.ts`, `normalise` computing the orientation itself). `npm test` runs those paths,
  which is the same code the workers run. A saved robot's stored mesh (a re-open) and a share file go
  through the import worker like any other file: a Full robot's is tens of MB. The dev harness uses
  the main-thread `loadModel`. ⚠️ **An orientation that THREW in the measure worker is never measured
  again on the page's thread** (`measureSession.ts`, 2026-11-26): `prepare` rejects with its error (now
  and when asked again) and `normalise` throws it, as `find` already did, because the same measurement
  would throw again after seconds of the page's thread. Only a worker that STOPPED or never started
  falls back to measuring here. The editor ends such a state in `measureBroke` ("The importer UI").
- **Memory.** The renderer's peak on the 3.9 M STL went from 1021 MB to 763 MB; what is left is
  meshopt's working set for a 3.9 M-triangle part, in the import worker, returned when it is
  terminated. The main thread holds the prepared model and up to six orientations of its measured
  copy; at Full also every triangle (`PreparedModel.full`) and that in the newest orientation's model
  frame only (`NormalisedModel.shownParts`; an older orientation lets its copy go). The measure worker
  gets the measured copy, and at Full every triangle too (positions, indices and body ids, no normals),
  sent before its first search, with one model-frame copy of what it last searched. Two models keep a
  measure worker (`KEEP_MODELS`), the oldest is released.
- **A GLB is merged as it is read** (`mergedPartsFromObject`): the colours are grouped first, each
  group's arrays allocated at their final size, every mesh instance written straight into its group,
  and a geometry's arrays let go after its last instance; the file's bytes and the loader's buffer
  views go out of scope before the merge starts. The import worker then hands its loaded parts to
  the simplifier to CONSUME (`simplifyModel(…, { consume: true })`): each is released once welded.
  Both are pinned to the old outputs bit for bit (`robot import (real CAD)`). Renderer peak, same
  probe and machine, before → after: 80 MB flat GLB (3.85 M) 937 → 830 MB, 35 MB flat GLB 584 →
  448 MB, 12 MB shared-mesh GLB (3.85 M) 811 → 627 MB, 184 MB STL 763 → 769 MB. What remains on the
  80 MB file is three's GLTFLoader copying every buffer view out of the file while both are held,
  and meshopt.

Measured 2026-10-02 (`scripts/robot-import/stressprobe.cjs`, production build, offscreen Electron,
software GL, Ryzen 9 7950X; the stress robots from `scripts/robot-import/stress.ts`):

| model (file MB) | import: longest task, ms | import: blocked total, ms | first frame, ms | peak renderer MB | Units/Up/Turn: longest task / settled, ms | wheel nudge: longest / settled, ms | drivetrain pick, ms | Save: longest task, ms |
|---|---|---|---|---|---|---|---|---|
| 0.47 M GLB (5.7) | 237 → 0 | 435 → 0 | 752 → 625 | 323 → 260 | 159/198 → 0/198 | 104/131 → 0/32 | 72 → 0 | 0 → 0 |
| 0.47 M GLB flat (14.2) | 236 → 0 | 433 → 0 | 777 → 606 | 340 → 327 | 178/213 → 0/167 | 96/115 → 0/31 | 70 → 0 | 0 → 0 |
| 0.47 M STL (22.5) | 324 → 0 | 570 → 0 | 811 → 798 | 362 → 267 | 109/131 → 0/165 | 121/143 → 0/34 | 77 → 0 | 120 → 0 |
| 0.47 M STEP (8.6) | 108 → 0 | 182 → 0 | 7616 → 7363 | 952 → 965 | 68/90 → 0/115 | 53/66 → 0/33 | 0 → 0 | 0 → 0 |
| 1.55 M GLB (8.1) | 897 → 0 | 1157 → 0 | 1606 → 1260 | 477 → 434 | 172/197 → 0/180 | 111/132 → 0/32 | 74 → 0 | 104 → 0 |
| 1.55 M GLB flat (34.7) | 875 → 0 | 1161 → 0 | 1681 → 1326 | 508 → 510 | 198/233 → 0/233 | 83/115 → 0/34 | 87 → 0 | 94 → 0 |
| 1.55 M STL (74) | 1281 → 50 | 1532 → 50 | 1893 → 1944 | 549 → 430 | 127/150 → 0/183 | 135/164 → 0/33 | 73 → 0 | 103 → 0 |
| 3.85 M GLB (12.4) | 2326 → 0 | 2577 → 0 | 3311 → 2660 | 795 → 811 | 168/198 → 0/197 | 110/128 → 0/34 | 79 → 0 | 118 → 0 |
| 3.85 M GLB flat (79.7) | 2747 → 50 | 3008 → 50 | 3969 → 3347 | 791 → 934 | 137/165 → 0/197 | 104/132 → 0/34 | 71 → 0 | 97 → 0 |
| 3.85 M STL (183.8) | 3569 → 0 | 3843 → 0 | 4408 → 4389 | 1021 → 763 | 120/143 → 0/197 | 152/179 → 0/33 | 79 → 0 | 91 → 0 |

Before → after, per stage (long tasks are the browser's, 50 ms and over). The import's work all left
the main thread: what remains is two 50 ms tasks at the first frame, and the measure worker's
answer, 115–230 ms after a Units, Up or Turn click, with nothing blocked meanwhile. A wheel nudge
or a drivetrain pick re-runs only the light half. A Save no longer blocks either. Cancel: before,
the click waited behind the frozen page (up to the longest task, 3.6 s) and a STEP read ran to its
end; now it is handled at once and the workers are terminated (the core is idle within 0.25–2 s,
the time this Electron takes to stop even a bare busy-loop worker). Memory: the streamed STL reader
cut the STL peaks by a quarter; a GLB's peak was about what it was (18 % higher on the 80 MB flat
one: the worker held the buffers the main thread did) until the GLB was merged as it is read (the
"Memory" bullet above: 937 → 830 MB on that file), and a STEP's is occt's.

**At 250k triangles** (2026-10-03, the same probe with hardware GL, the 1.55 M GLB; ede417c4 at
100k in brackets): the first frame at 4.75 s (4.44); Units, Up and Turn settle in 310–490 ms
(210–290) with two main-thread tasks of 58–80 ms each (none over 50), the measure worker's answer
and the preview rebuilding its mesh; a wheel nudge settles in 30–33 ms with no long task (59–65,
once the moving parts stopped being re-measured on a nudge, `measureSession.ts`); the orbit holds
60 fps; Save settles in 445 ms (874) with one 114 ms task, the two pictures. Real CAD: REV's STEP
gives 247,949 triangles in 85 s (95 s for 81k), goBILDA's BIOBUZZ zip 247,563 in 196 s (195 s);
simplifying to 250k is no slower than to 100k (the error-bound ladder stops sooner). One task grew
that is worth moving: BIOBUZZ's first measurement has a 409 ms main-thread task (160 ms at 100k),
mostly the one-time roller search (`findRollerGroups`, 164 ms in Node at 250k, 43 ms at 72k).

## Real CAD: big STEP files, zips, files cut off

Measured on the vendors' own starter bots (REV's DUO DECODE bot, a 125 MB STEP; goBILDA's DECODE
mecanum and BIOBUZZ bots, 390 and 420 MB STEP published as 58 and 66 MB zips; goBILDA's DECODE
skid-steer STEP, published cut off). The files are not committed (goBILDA publishes no licence,
REV's is CC BY-NC-SA); `scripts/robot-import/realcadprobe.cjs` drives the real editor with them.

- ⚠️ **occt's heap stops at 2 GB, and running out does not fail.** occt-import-js 0.0.23 is built
  with `getHeapMax` = 2 GB, and its STEP reader keeps the whole entity graph there: 23–48 bytes of
  heap per byte of STEP text, measured. On REV's 125 MB file the heap hit 2 GB, 160,811 allocations
  failed inside BRepMesh, each was caught per face, and `ReadStepFile` returned `success: true`
  with 1,334 meshes, 118,734 faces and ZERO triangles. Deflection, units and parameters change
  nothing. So: faces with no triangles is how a read can say it ran out (`stepToParts` counts them),
  but it is not proof of it: see the next rule.
- ⚠️ **A PIECE THAT COMES BACK WITH FACES AND NO TRIANGLES IS NOT OUT OF MEMORY.** One face occt
  cannot mesh blanks every triangle of its read, at any deflection, in a fresh occt. So a blank piece
  is read again (`readPieces`, `retrySplit`, `RETRY_FAN`): root by root, then a blank root by its faces
  in quarters, every read again in a fresh occt (measured on a real team assembly, 2026-11-27).
  - **Bound per piece.** At most `RETRY_READS_PER_PIECE` (64) reads, reading at most
    `RETRY_GEOMETRY_PER_PIECE` (4) times its own geometry. A file of many pieces that each hold one bad
    face therefore never runs out.
  - **File-wide rule, exact** (`RETRY_BATCH_DEFAULT`, `RetryIo.refused`/`batch`). While the blank pieces
    could still hold more than half the geometry, they are read again in key-ordered batches the size of
    the pool, each batch to its end. After every round, if what is already left out (unreadable, or
    stopped by a piece's bound) makes the FINAL refusal's own test (`unreadRefused`) refuse, the file is
    refused then: no later read can put it back. Once what is left out plus every unfinished blank piece
    can no longer refuse, the rest is read again at once. A mostly good file is read to its end; a file
    whose every face fails stops after about one batch of retries (fifteen pieces on eight readers: 15
    plain reads and about 500 read again, where every piece read again was 930). The result does not
    depend on the batch size.
  - **Counting.** Every missing surface is counted once, under its reason: unreadable, or stopped by
    the bound. Only what was READ ALONE and stayed blank (one face, or one solid that does not split)
    is left out as "couldn’t turn into triangles" (`unreadNote`). What a bound stopped is said as that
    (`stoppedNote`, no number), never as unreadable, and a healthy part is never left out of an
    accepted model unless a bound stopped it.
  - **Refusal only when what is left out is more than half the geometry by bytes** (`unreadRefused`).
    It names the parts (`partNames`, decoded, 40 characters at most), or says to check the robot's
    parts when none are named, and offers the other STEP schema. It does NOT end with `EXPORT_HINT`:
    exporting again is how the file was made.
  - Results go together in KEY order (`renumberBodies`), so body ids never depend on which reader
    finished first. "Needs more memory" is said only by a reader that DIED (`occtDied`).
- ⚠️ **ONE SOLID IS ONE BODY, ALSO AFTER A RE-READ.** occt heals an open shell of faces into many
  shells, so a solid read again by its faces came back as dozens of bodies per placement, and the
  rest of the importer assumes one body per solid (the wheel and ball finders, part counts, moving-part
  rows). `mergeSolidReads` joins a solid's kept reads into one, placed where the whole read would have
  been and named as its part, **only when the data proves it**, and for EVERY read of the solid; else
  every read keeps a body per mesh. occt's tree does not separate placements, and the order it writes
  meshes in is checked, never assumed:
  - **Placement count** is trusted only when two sources agree (`trustedPlacements`): the meshes of the
    solid's own blank whole read, and the assembly's occurrences of its part (`placementCount`). One
    mesh for many placements would otherwise merge them all (`StepSolidRead.placements`).
  - **Runs** (`placementRuns`): a face read's meshes are cut into that many runs only when every run is
    the same instance as the first: mesh j of each run has run 0's mesh j's triangle and vertex counts
    and area, and the same distance from its run's first mesh. A rotation or mirror leaves that
    unchanged; meshes written shell by shell fail it.
  - **One placed solid per placement, over ALL the solid's reads** (`placementsJoin`, `JOIN_GAP` 5 %).
    Each placement's meshes, from every kept read together, must join into one group: boxes within 5 %
    of the placement's size join, and placement centres must be distinct. Identical lumps placed by
    translation and written shell by shell pass the runs (one read alone cannot tell the two cuts
    apart), but a placement's lumps then sit a placement apart and do not join, so they fall back; a
    solid of separate lumps falls back too, which is safe. Over all reads because one read's small faces
    do not touch each other (a per-read test refused most reads); 5 % because a face left out leaves
    gaps measured up to 2.3 % of the solid's size and boxes do not turn with a placement.
  - Measured on a real team assembly, 2026-11-27: both re-read solids merged, 36 kept reads became 12,
    one body per placement, with the same 48 retries and the same note. Reads with no re-read solid
    are byte-identical to before.
- **Up to 8 MB a STEP is read whole** (`DIRECT_MAX_BYTES`, `STEP_PARAMS`, bounding-box ratio), in
  one occt worker. A whole read that comes back with faces and no triangles is read again in pieces.
  It was 20 MB: past 8, pieces in parallel are faster (a 12.6 MB file: 10.0 s whole, 4.2 s in pieces).
- **Past 8 MB it is read in PIECES** (`stepSplit.ts`). One pass indexes every entity (its bytes,
  its type, its references and whether each sits in a list): 0.45 s and 1.8 M entities for REV,
  1.1 s and 4.1 M for goBILDA's 390 MB. A ROOT is every non-structural item of a shape
  representation (a solid, a shell model, a curve set); the SKELETON is everything no root reaches
  (products, occurrences, placements, colours: 1.3 and 1.5 MB). Each piece is a complete STEP file:
  the header, the whole skeleton, and about `pieceBytesFor` (3–6 MB, two a reader) of roots, packed in file
  order. A shape representation lists only its piece's roots, and a styled item on something left
  out is left out with it (a presentation list just loses it). A root over half a piece is split
  into its FACES (goBILDA's 99 MB gearbox body has 3,520): the solid and its shell come along as an
  open shell listing the piece's faces (`openUp`), and each face gets a copy of the solid's style,
  because occt heals a shell whose faces do not touch into new shells the colour no longer finds.
  A split solid's faces get pieces of their own (see the colours below).
- ⚠️ **occt does not find a body's colour when the body is not its part's whole shape.**
  occt-import-js looks each solid up at its PLACED location, and that finds only a part made of one
  solid. Every body of a multi-body part placed in an assembly, and every shell occt makes of a split
  solid's faces, came back nameless and grey, in a whole read as in pieces, and the face style copies
  do not help there. Cutting a body list (the size filter, a piece boundary) has nothing to do with
  it: the whole 13-body part reads grey too. Measured: 31 % of goBILDA's BIOBUZZ bot by area (every
  black wheel, the intake rollers), 11 % of REV's. So every occt read gets a colour hint
  (`colourHint`, `wholeHint`; `lostColours` in `stepConvert.ts`): for each multi-body part, its
  bodies' face counts and styled colours in list order (occt meshes a part's solids in that order,
  then its shells, once per placement), and for a piece of one split solid's faces, that solid's
  colour for every mesh left grey. A grey mesh takes a colour only when every best match of the face
  counts gives it the same one, so two parts with the same counts and different colours stay grey.
  A mesh occt named or coloured is never touched, and the colour is converted to linear as occt
  does it (bit for bit). After, both kits read 0 % grey; BIOBUZZ 38 → 45 pieces, REV 11 → 13, read
  time the same within noise (Node, three occt threads: 173 → 160 s and 67 → 69 s).
- **Pieces mesh at an ABSOLUTE 0.5 mm and 0.5 rad** (`STEP_PIECE_PARAMS`): a bounding-box ratio is
  per top-level shape, and a piece's is a share of the robot. Meshing is not the cost: 2 mm and 1 rad
  cut a 24 MB piece's 29.3 s to 27.4 s. occt reads about 1 MB of STEP a second.
- **A pool of occt workers** reads the pieces, biggest first (`poolSize`): every core but two, up to
  six on a device that reports 8 GB (eight with 16 cores), three on 4 GB, two on 2 GB; that is a
  CEILING. Each keeps its occt (and its heap's high-water mark) between pieces. The read is CPU-bound
  and splits evenly (REV: 3 readers 64.6 s, 6 36.0 s, 8 30.5 s, 13 22.6 s, the summed occt time
  unchanged), so memory is the limit, and pieces are 6 MB at most (`STEP_PIECE_BYTES`; 24 MB at first,
  then 12). The skeleton every piece re-reads costs occt ~0.26 s a piece (4–6 % of the read), so it is
  not trimmed per piece.
- **Memory is held READ BY READ by one pure scheduler, `runRound`** (the worker runs it; `npm test`
  drives it with readers of its own). A read reserves its estimate on top of what its reader holds and
  starts while the total fits `readerBudget` (3.0 / 1.1 / 0.75 GB at 8 / 4 / 2 GB). The estimate is
  `pieceHeap`: 34 MB + 24 bytes per byte of STEP text, within 15 % summed over a file's pieces. A reader
  whose heap ends over its share is ended; idle readers are ended when they are all that keeps a read
  out. A read again, a read of a costly solid, and any read priced over a share get a FRESH occt, so the
  same file gives the same model every run. A heap that is not a number counts as none for the gate and
  as the ceiling for the pricing. Not built: a desktop build could pass the machine's real memory
  instead of `deviceMemory`, which stops at 8.
- ⚠️ **A reader's heap is not a constant.** The faces of a few large solids took a fresh occt to its
  2 GB ceiling however they were packed. So the faces of a solid over `COSTLY_ROOT_BYTES` (6 MB) are
  priced by `CostlyPricing`, from that solid's OWN reads only. Nothing another solid took ever lowers
  the price: a cheap solid measured first once let a dear one's six pieces start together, 11.8 GB in
  simulation (2026-11-27).
  - **8 GB or more:** one unmeasured solid's pieces run together, at most `COSTLY_TOGETHER` (4), at
    their own price; another unmeasured solid waits. Promised: two unmeasured solids never overlap, and
    the readers' heap passes the budget by at most `COSTLY_TOGETHER` reads at the ceiling.
  - **Under 8 GB:** one unmeasured costly read at a time, priced at the room the other readers leave.
    Promised: the budget plus at most one read at the ceiling.
  - **Why not a probe read:** a small read cannot predict a solid's cost; the first faces of a solid
    whose pieces reached the ceiling took no more heap than a cheap solid's.
  - **Why 4:** the smallest count at which every robot measured with such a solid read within 15 % of
    the open pool (simulated with `runRound` over measured per-piece heaps and times). One at a time, a
    solid whose biggest piece was slow but cheap held its siblings and the read took twice as long.
  - **The cost:** on a large real team assembly this rule peaks near 5.6 GB of occt heap, against 8.7 GB
    with no gate. A synthetic solid whose every piece is dear can reach the budget plus four ceilings at
    8 GB.
- **Planning is string-light.** `planPieces` sized parts by parsing their points with
  `String.fromCharCode(...bytes)`, a spread through the iterator protocol per byte: 6.7 s of a 420 MB
  file. `fromCharCode.apply` (`chars`) gives the same strings: 1.7 s, the plan bit-identical.
- ⚠️ **Full detail reads every part; Light leaves out parts under 16 mm across** of a file read in
  pieces (`MIN_PART_MM`, `StepRequest.keepSmall`; owner 2026-10-04: "Can you just import it 100%?").
  A skipped part is a DEFINITION, and one screw is placed hundreds of times, so "left out 50" was most
  of the hardware. Kept, measured with another session loading the machine: REV 2.31 → 2.93 M
  triangles, 41 → 53 s; goBILDA BIOBUZZ 5.66 → 6.34 M, 68 → 81 s; goBILDA DECODE 6.24 → 7.36 M,
  71 → 86 s. What Light leaves out: screws, nuts,
  washers. A part's size is the box of the points ON it (B-rep vertices, B-spline control points, a
  whole circle's centre ± radius), not of every point it names: a cylinder's placement can sit
  metres along its axis, and REV's bot has 1,476 arcs of a 2.27 m circle on one 40 cm part. The
  Review step says how many were left out (the reader's notes, `EditorDoc.notes`). Left out: REV
  50 of 203 bodies (12.5 MB of 125), goBILDA DECODE 70 of 192 (14.1 MB), BIOBUZZ 73 of 302 (13.3 MB).
- **Progress**: the bar follows the pieces (bytes read over bytes to read), and once a quarter is
  read the line says how long is left ("Reading …, about 2 min left…"). Any earlier, the pieces still
  in flight in the other workers make the guess run long: "4 min" 20 s into REV's 70 s read.
- **The pieces' triangles are the whole read's.** `npm test` reads the fixture whole and in pieces
  (by whole parts, and with every solid split into faces) and compares the triangles, colours
  included; every piece re-indexes with no dangling reference.
- **The STEP worker reads the FILE** (a `File` is posted, never its bytes), so a 420 MB STEP never
  passes through the page. Caps: a STEP, or a STEP in a zip, up to 1 GB (`MAX_STEP_BYTES`); meshes
  400 MB; a zip 1 GB.
- **A zip is opened through its directory** (`zip.ts`: the end record and the central directory, with
  ZIP64) on the main thread, a few KB from the file's tail, to see which model is inside (the same
  priority as dropped files; a .gltf brings its .bin, an .obj its .mtl). The model is inflated where
  it is read, in 4 MB slices of the compressed data into a buffer of its stated size: in the STEP
  worker for a STEP (390 MB in 1.8 s), in the import worker for the rest. ⚠️ **Every number a zip
  states is held to the file before it is trusted** (`zip.ts`, merge audit 2026-11-26): the ZIP64 end
  record and its locator, the ZIP64 extra values (read from inside their own field), the name, extra and
  comment lengths, a local header's offset, and a stored entry's stated size. The size cap applies to the
  model PLUS every companion inflated with it (`resolveFiles`), not to each file alone.
- ⚠️ **THE STEP INDEX IS LINEAR AND BOUNDED BY THE FILE** (`stepSplit.ts`; a STEP is a stranger's text).
  `findData` is one pass over the header that skips strings (`'…'`, `''` inside) and comments; no regex
  on untrusted STEP text may rescan from every start position (the old `ENDSEC … DATA` pattern was
  quadratic on 16,000 `ENDSEC;/*`s, and `radiusOf` is a linear scan too). **A raw apostrophe in a header
  string** (an author `O'Brien`, which the standard writes `''`) flips the string parity and hides
  `ENDSEC; DATA;`, so when the string-aware pass finds no DATA it runs once more with strings ignored
  (comments only): both passes together are one linear scan. Entity numbers past 2,147,483,647 are
  refused as damaged (`corrupt`, not cut off). The id table is used only while the largest id is under
  `min(2^26, 16 × entities + 1024)`, else a Map with the same answers: a 130-byte file naming `#67108000`
  allocated 256 MB, in the STEP worker and again in `wholeHint`.
- **The editor reads a zip as its STEP.** It takes a zip only when the directory names a `.step` or
  `.stp` (`fileSelection.ts`, through the engine's `zipFileNames`), and reads with
  `ImportOptions.zipFormats: ['step']`, so a zip that also holds a GLB (which the priority would pick)
  is read as its STEP. The dev harness and the engine's own tests read a zip's model of any format.
- **A file cut off is said before occt sees it** (`checkStepText`: a STEP opens with
  `ISO-10303-21;` and ends with `END-ISO-10303-21;`): "Couldn’t read …: the file is cut off …".
  Every STEP failure ends with `EXPORT_HINT` (the one exception is the refusal for most of the robot
  being unreadable, above: exporting again is how the file was made), a fresh STEP export menu by menu for Onshape, Fusion,
  SolidWorks and Inventor (it named a GLB or STL export until the editor stopped taking them).
  `step-reader` (the reader did not load) is the only one with Try again. ⚠️ **An occt worker that DIES
  after it posted `reading` is `step-failed`**, never `step-reader` ("close other tabs and try again",
  plus "or choose Light detail" at Full): it ran out of memory, and Try again on the same file would
  fail the same way. One that never started is `step-reader` ("Reload the page and try again"). **No
  engine sentence may offer a GLB, glTF, STL, OBJ, PLY or 3MF export or drop** (the editor refuses
  them all); smoke `D6:` scans every engine file for one.

| starter bot (file) | read | longest main-thread task | renderer peak | triangles in → kept | footprint (L × W), height | wheels (corner four) | front |
|---|---|---|---|---|---|---|---|
| REV DUO DECODE (125 MB STEP) | 69 s | 0 ms | 2.6–2.7 GB | 2.31 M → 98.7k | 16.81 × 16.53 in, 15.31 in | ±5.67, ±7.1–7.5 in | assumed (CAD front = launcher) |
| goBILDA DECODE mecanum (58 MB zip, 390 MB STEP) | 155 s | 0 ms | 2.7 GB | 6.24 M → 97.6k | 17.25 × 17.77 in, 17.80 in | ±4.70, ±8.15 in | assumed (CAD front = launcher) |
| goBILDA BIOBUZZ (66 MB zip, 420 MB STEP) | 158.9 s | 0 ms | 2.48 GB | 5.66 M → 96.1k | 17.78 × 16.78 in, 12.02 in | ±5.72, ±7.8–7.9 in | detected from the intake |
| goBILDA DECODE skid-steer (36 MB zip) | 1.1 s | 0 ms | 0.53 GB | the file is cut off, said so | | | |

Re-measured 2026-10-03 with the pool, 6 MB pieces and the faster plan (32-thread, 63 GB machine, so
eight readers; offscreen production editor, the whole import from drop to measured): REV 85 → 34.1 s
(renderer peak 3.4 GB), goBILDA BIOBUZZ 170.1 → 53.9 s (unzip 1.9 s, index and plan 2.7, read 43,
simplify 5.2, measure 0.7; peak 3.5 GB, was 2.6).

Also read, 2026-10-04, by the production editor offscreen (moving parts measured on them below):
goBILDA's BIOBUZZ mecanum bot (3200-2627-0004, 70.5 MB zip of a 419.5 MB STEP, 7.15 M triangles,
97 s) and AndyMark's Robits BIOBUZZ bot, base, mecanum and alt flower (126–134 MB STEP, 4.6–5.3 M
triangles, 32–42 s; AndyMark's are Y up, found). Studica's starter-bot page refuses scripted fetches;
REV publishes its BIOBUZZ bot as an Onshape document only.

Units mm (declared), up +Z, four wheels found, Review clean on all three; each test-drives. Against
what the vendors publish: REV's frame is 420 mm extrusions across (measured 420 mm wide) on 408 mm
C-channels (427 mm long overall); goBILDA's DECODE bot has a shortened wheelbase on 104 mm mecanum
wheels (239 mm measured); all three fit the 18 in cube.

## A fixed launcher's facing

`ImportedMech.shooterYawDeg` (plan §3.1) is the direction a TURRETLESS launcher fires, degrees CCW
from robot forward: whole degrees wrapped to (−180, 180], kept only beside `shooter`. A direction,
so the model↔robot frame shift (`mechModelToRobot` / `mechRobotToModel`) copies it unchanged. A
game's handle carries `facingDeg` when the build fires along one (DECODE `launcher: 'fixed'`,
BIOBUZZ's `fixed` kind); the Mechanisms step then draws a ray from the point and a second handle
4 in out along it (`shape: 'aim'`), dragged round the point, plus a Facing field (15° steps). Home
puts the game's pre-fill back (DECODE forward, BIOBUZZ its edge).

## Moving parts

`ImportSetup.motion` (`MotionGroup[]`, `src/robotImport/motion.ts`) says which CAD bodies move in a
match: `wheel`, `roller`, `flywheel` spin about their own axle, `turret` turns about a vertical axis,
`ramp` (BIOBUZZ's deployable intake) and `fold` swing about a hinge, and the GENERIC joints `spin`,
`swing` and `slide` cover what those do not (below). It is FRAME-FREE (body ids and choices, never
positions), so a units or yaw change keeps it. Absent = never looked for: the editor looks once, and
Find moving parts again on demand, among the bodies no row has (each marked `found` until edited):
- the drive wheels (`findWheelGroups`: every body wholly inside each wheel's cylinder at a floor
  contact, of which `turnsWithWheel` keeps what turns, below, and what its shaft carries), and any
  MORE wheels on a side (a 6WD's middle pair: a round wheel-sized body standing on the floor on the
  side's line between its corner wheels), which have no `corner` and turn at their own place's speed.
  The axle is along y, else along x when only that way something round stands at the contact
  (`wheelAxleAt`: a model whose CAD front is not the robot's, below);
- the gears the wheels drive (`findDriveGears`, below), each a `spin` geared to its wheel;
- the intake rollers (`findRollerGroups`: a round body near an intake span's edge, within 4 in of it
  and under 10 in, grown to its axle), its axle ALONG the edge or UPRIGHT (side rollers). A seed is at
  least 3/4 in across (`ROLLER_SEED_R_IN`: nuts, washers and screw heads are round too), round about
  the edge's direction by its own vertices and that thick along it (a flat face drawn as a surface is
  not), no more out of round than a hub (`roundSeeds`, below), never a motor's part, biggest first; the group is dropped when its axle carries a drive wheel
  (goBILDA's DECODE bot: its front axle at the mouth) or turns on no shaft and is under 2 in long (a
  round pattern mount, `onShaft`). A star of spokes seeds one too, however small its hub, and deeper
  than 4 in a spoked axle is the next stage in when it is within 4 in of a roller found there
  (surgical tubing, below);
- any other spoked axle (`findSpokedRollers`: a transfer column of surgical tubing), a `roller`;
- flywheels (`findFlywheelGroups`: round discs with a level axle within 5 in of the placed launcher,
  the two largest axles, never a motor's gearbox face or end cap; on a turreted build none below the
  turret's ring, `findTurretRing`), looked for BEFORE the turret;
- a turret on a turreted build (`findTurretGroup`: the largest round, upright ring under the launcher,
  1.5 to 6 in in radius, and what stands on it, the flywheels left out);
- a part the file shows deployed (`findDeployedGroup` → `findOverhang`: along an axis the model is
  over 18 in, the end that sticks out, the bodies past that line and what is mounted on them), as
  BIOBUZZ's `ramp` at a ramp intake's edge, else a `fold`. The owner's "it says the robot is too big"
  case, found for the player.
`[]` = none.

- **Bodies.** `MeshPart.body` is a per-vertex id: one per mesh instance from a reader, one per STEP
  solid, the connected pieces when a file has only one. Weld never joins two bodies; weld, compact,
  crease, merge and simplify all carry it. The stored GLB writes it as `_BODY` (unsigned 32-bit, one
  per vertex; a float mesh saved before has 16-bit where it fits, and the relay's validator allows
  both), so an edit of a saved robot can pick parts again. The lighter relay mesh drops it.
- ⚠️ **A STEP import keeps its solids** (`stepParsed`, `engine/load.ts`). Until 2026-10-04 the STEP
  worker's parts reached the import worker without `body`, so every STEP import fell back to one body
  per connected piece of one colour: two solids of one colour that touch (a channel and its gear, a
  hub and a motor shield, a gearbox face and a hub) were one part. That was the owner's "combines a
  static channel and a gear into one component" and most of "the motor spins with the wheel"; the
  round-two numbers below were measured in Node, which kept the ids, and so never saw it. A robot
  saved before keeps the bodies its stored mesh was saved with.
- ⚠️ **A body that is several LUMPS gets an id per lump** (`splitLumps`, in the simplifier). An
  exporter can put a channel and the gear beside it in one mesh or one multi-lump solid, and picking
  works on bodies, so they could only move together (owner, 2026-10-03). Lumps are joined across
  colour groups by position (a two-colour wheel stays one); the first keeps the id, so a one-lump body
  keeps its id and a saved robot's rows still name the same parts. Measured: REV 14 of 4,010 solids,
  goBILDA BIOBUZZ 6 of 7,235 (mecanum 8 of 9,909), goBILDA DECODE 11 of 7,905.
- ⚠️ **What turns with a wheel** (`wheelBodies`, `turnsWithWheel`; owner: "the motor or the motor
  cover/shield spins with the wheel sometimes"). The wheel's RADIUS is read off the geometry, the
  axle height of the round bodies standing on the floor at its contact (`wheelRadiusAt`), with
  0.2 in of slack; the drivetrain's catalogue wheel (often the 104 mm default) only when nothing is
  there, with 0.35 in. A 104 mm cylinder on AndyMark's 3-in wheels took in frame pieces over them.
  The wheel's WIDTH is the along-axle span of its ring: bodies CENTRED on the axle near the largest
  radius (a tyre, a rim, a mecanum's side plates); a shield or pulley beside it is centred and big
  too, so the ring is the bodies within 85 % of the largest. A body on the axle must touch that width
  (0.05 in, a screw head on the hub's face) and stand out of it by at most 0.6 in (a hub does; a
  bearing block, a shield do not); its SHAFT (on the axle, within 0.35 in of it, up to 10 in long)
  turns however far it runs. A body off the axle must lie within the width. A motor on the axle never
  turns (below), so a gearbox face against the hub is the motor's. The round-two rule that dropped
  small bodies pointing at the axle (a frame screw) came out: on the seven bots below it never dropped
  a screw, only omni pieces and REV's tread nubs, and which it dropped changed with the triangle count.
- ⚠️ **A MOTOR ON THE AXLE does not turn** (`axleMotors`, 2026-10-04, owner: "You are still combining
  the motor into the wheel"). A goBILDA 5203 is a dozen round bodies on its shaft's line (can, gearbox
  barrel, face, bearings, shield, base, end cap, label), and with the intake gear, the 96 mm Hogback
  flywheel or a drive wheel on its output shaft every one of them is coaxial and round. A motor is a
  CAN (round, 1.1–1.9 in across, at least 1 in long, no shaft out of both its ends) grown along the
  axle through what stacks on it (0.45–1.35 in from the axle, round or a plate no thicker than 0.6 in,
  gaps under 0.3 in: the channel a motor sits in is neither, and runs past it), 1.6–7.5 in long, with
  a FREE end (nothing round carries the axle on within 1 in: its end cap), not alone on its line. The
  part being picked and what overlaps it (its hub, the screws in the hub, `attachedTo`) are never a
  motor's, and the motor never grows past them: a bearing just beyond a wheel's pinion stretched the
  motor over the pinion, and that corner lost its gear row (2026-12-19). Out go its parts, what lies inside its span (bearings), and what lies past its free end; its
  output shaft, coming out toward the part, stays. A shaft that is picked attaches only what grips it
  (its bore within `GRIP_IN` of the shaft): it runs back into its gearbox, and attached the face.
- ⚠️ **SURGICAL TUBING IS A ROLLER** (`spokesAbout`, `spokeStars`, 2026-10-04, owner on Offset
  Robotics' concept robot: "A lot of things are not being detected accurately, especially surgical
  tubing"). A SPOKE is a rod at least twice as long as it is thick (Offset's tubing: 0.89 and 1.48 in
  on 0.37 in tube), square to the axle, its line through it, its inner end at the hub it is pushed
  into, its tip at least 0.8 in out. A STAR is three or more spokes in one plane across the axle with no
  gap over 150° (Offset: six at 60°): that rotational symmetry is what says they turn together. Every
  axle grown by `spinAxle` takes its stars; a star found anywhere is found by crossing its rods' lines
  behind their inner ends. Rod measurements are memoised per model. Before: Offset's front roller was
  its 54 hubs and spacers without its 102 tubes, and its second and third rollers (no round seed, and
  5.1 and 7.1 in from the edge) and its six transfer rollers were not found.
- ⚠️ **WHAT A WHEEL'S SHAFT CARRIES turns with it** (`shaftCarries`, owner: "gears for drivetrain").
  goBILDA's 6WD BIOBUZZ bot has the gear its motor drives and a chain sprocket 0.5 to 1.4 in inboard of
  each driven wheel, across the frame; AndyMark's wheels carry belt pulleys, REV's chain sprockets,
  goBILDA's mecanum a clamping collar. A part ON THE AXLE within 4 in of the wheel GRIPS one of its
  shafts when its bore is within `GRIP_IN` (0.01 in) of the shaft's radius, which only a bore shaped
  to the shaft does (8 mm REX: shaft 0.16, gear and sprocket bores 0.14, a bearing's outer race 0.19;
  3/8 hex: shaft 0.22, pulley 0.19). It must be round or a hub, 0.4 in to 0.85 R from the axle (a
  bearing race is 0.30), no motor's, and in no HOUSING (a bigger round part around it that is not
  turning: REV's UltraPlanetary output stage grips the wheel's hex shaft inside its cartridges, and its
  motor goes unfound where the encoder sits behind a gap). The screws in it come with it.
- ⚠️ **GEARS A WHEEL DRIVES** (`findDriveGears`). Two gears mesh when their outer circles, in one
  plane on parallel axles, cross by a tooth's depth (two solids cannot overlap, teeth can): goBILDA's
  6WD pinion and wheel gear 0.09 in, AndyMark's 40T 20DP pair 0.10 (20DP's addendum is 0.05). The
  meshed gear is grown to its own axle (`spinAxle` with `driven`: the pinion sits 0.16 in off its
  gearbox face, and the motor's growth took it as its own) and becomes a `spin` geared to the wheel,
  `follows.ratio` minus the pitch radii's ratio (outer radius less half the crossing). Two deep, for an
  idler. A belt or chain whose pulley is on another axle is not inferred: none of the eight bots models
  its drive belt (Offset's 25T motor pulleys stand still, its wheels' 25T pulleys turn).
- ⚠️ **A RATIO IS AGAINST ITS LEADER'S SENSE** (`deriveMotion`). A round part's fitted axle comes out
  either way up, so a geared part's ratio changed sign with the fit. A part geared to another within
  20° of parallel is turned about its leader's axle in its leader's sense (then its own flip): −1 is
  "the other way" (meshed gears), +1 "the same way" (a belt). goBILDA's 6WD pinion fitted 13° off its
  shaft and turned wobbling. `roundestAxis` also takes a model axis within 20° of the moments' axle when
  the part is as round about it (within 0.03): a gear's teeth leaned its moments 12°, and a click on it
  took a chain and a gearbox.
- **A wheel click** reads the wheel off the floor: what its shaft carries is read off the biggest
  round part on its line standing on the floor (`wheelOnLine`), a mecanum roller off the floor-standing
  round part whose cylinder holds it (`wheelAround`), with the measured slack (0.2 in): the catalogue's
  0.35 took the frame screws 0.1 in past Offset's rollers.

Measured 2026-10-04 (`motionprobe.ts --budget full`, the editor's drafts; Offset with intake spans on
both sides, as BIOBUZZ's `side` mount from its read build). Groups per role, bodies in each:

| bot | before | after |
|---|---|---|
| goBILDA BIOBUZZ mecanum | wheel 806 × 4; roller 22, 879, 284, 284; flywheel 104 | wheel 810 × 4 (+ collar, its screws); rest the same |
| goBILDA BIOBUZZ 6WD | wheel 141, 141, 99, 99, 99, 99; roller 22, 862, 277, 277; flywheel 101 | wheel 141, 141, 101, 101, 100, 100 (+ drive gear, sprockets); spin 2, 2 (the motors' pinions, × −0.98); rest the same |
| goBILDA DECODE mecanum | wheel 585 × 4; flywheel 197 | wheel 589 × 4 (+ collar, screws); flywheel 197 |
| REV DUO DECODE | wheel 32, 32, 5, 5, 1031, 1031; flywheel 1387 | wheel 33, 33, 6, 6, 1033, 1033 (+ chain sprockets); flywheel 1387 |
| AndyMark Robits base, alt flower | wheel 17, 17, 5, 5; roller 210, 158; flywheel 3, 10 | wheel 21, 21, 9, 9 (+ belt pulley, hex bushings); spin 3, 3 (the NeveRest's 40T gear, × −1); rest the same |
| AndyMark Robits mecanum | wheel 38 × 4; roller 210, 158; flywheel 3, 10 | wheel 42, 42, 40, 40; spin 3, 3; rest the same |
| Offset Robotics concept | wheel 155, 36, 159, 19 (gearbox faces and plates: the wheels unfound); roller 54, 335, 319, 15, 20 (two of them its mecanum wheels); flywheel 13, 23 | wheel 665, 651, 649, 667 (axle along x, each with its 25T pulley and dead axle); roller 156, 68, 35 (its intake: 102, 30 and 12 tubes), 11–13 × 6 (its transfer), 15, 20; flywheel 13, 29 |

No starter bot lost a group or changed a roller or flywheel. A click on every body of every wheel,
roller and gear group takes nothing outside its group on the seven (the roller-pin and omni-roller
clicks that took a static part before no longer do); flywheel clicks are as they were. On Offset,
still wrong in this scope: two slivers of a drive motor's gearbox face (0.26 and 0.39 in, 0.1 in
off the tread) sit in a rear wheel's cylinder and turn with it; the spools of its slides at the other
edge are offered as rollers when BIOBUZZ's `side` mount searches both edges; its odometry pods (goBILDA
4-bar, beside each wheel) are left out. Its CAD front is not its front (its wheels roll along the CAD's
left, its intake is there) and the front is ASSUMED: the player turns it (yaw 3), and then the intake
is the front edge and its three rollers are found there. The finders took 0.6 to 1.5 s in full (Node,
8 bots, 4 at a time); the gears add 20 to 140 ms, the spoked rollers 3 to 30.
- **The axle of a round part** (`fitRound` without a hint) is the axis it is ROUNDEST about, of its
  moments' axle and the three model axes (`roundestAxis`): at full resolution every 48 mm Gecko wheel's
  fins put its moments' axle near vertical, so a click on one picked the wrong line.
- ⚠️ **A NEW IMPORT'S MECHANISMS ARE READ FROM ITS MODEL** (`readBuild` → `buildFromCad`, 2026-10-04,
  owner on goBILDA's BIOBUZZ mecanum bot: "side rollers are not selected by default, single static
  shooter is not selected by default, offset boxtube is selected even though I dont have it"). An
  import starts from the player's current robot, and every finder searched from THAT robot's
  placements. Before anything is placed, the rollers are looked for along all four edges (wheels left
  out): the edge with the most is the intake's, and one standing upright makes them side rollers. The
  launcher is the largest flywheel disc centred above 4 in that is not a motor's part, a turret a ring
  under it. BIOBUZZ takes side rollers or a sweeper on that edge, a fixed shooter or a single turret,
  and NO Box Tube (the model cannot show one; the starter bots have none). DECODE with no roller is
  loaded by hand, a flywheel without a ring a fixed launcher. Chain Reaction is left alone; what the
  model did not show stays. The Mechanisms step says what was set (`EditorDoc.cadBuild`); the
  placements then default in for that build and the moving parts are found from them, the flywheel
  search starting at the flywheel `readBuild` saw. Once per new file: an edit, a re-open and a Detail
  re-read keep the build. Measured: goBILDA BIOBUZZ 6WD and mecanum side rollers at the front and a
  fixed shooter; goBILDA DECODE and REV DUO no intake and a fixed launcher; AndyMark Robits ×3 a
  front sweeper and a fixed shooter.
- ⚠️ **THE SHOT IS READ OFF THE HOOD** (`readShot`, 2026-10-04, owner: "Based on the flywheel, I think it
  should be able to determine what type of shooter it is and where it is"). In a slice through the
  flywheel's tread, square to its level axle, the nearest material round the wheel is found in 3°
  bins; material one element across off the wheel, less the squeeze (0.5–1.15 diameters: POLLEN 2.8
  in, DECODE's artifact 5 in, `launchElementD`), is hood. The longest run whose higher end points up
  is the hood (a turret ring under the wheel is a flat run); the element leaves along it there, half
  a diameter off it. `buildFromCad` puts a BIOBUZZ fixed shooter on the edge it throws toward at that
  angle (30–80), and both games get the shooter placed where it releases, facing that way; a turret
  is placed on its ring's axis at the release height. DECODE keeps its own hood (its kit's 90° guide
  is not the sim's no-spin angle). The placements are kept as `EditorDoc.cadMech`, what Reset puts
  back. Measured: goBILDA BIOBUZZ ×2 out the back at 68° (the 68° the fixed default was hand-measured
  at), goBILDA DECODE straight up (89°), REV forward over the top at 59°; AndyMark ×3 none (the round
  part found there is a gear), so the defaults stay.
- ⚠️ **OFFSET ROBOTICS' CONCEPT ROBOT** (2026-10-04, owner: turret and "boxtubes (plural)" not found).
  Three fixes, `MOTION_FINDER` 2:
  - A flywheel's thickness is read along its own axle (`axleFits`), not off its box: on a turret turned
    22° the box put the wheel's diameter in, and its 1.09-in-radius flywheel read 1.85 in "thick".
  - A turret ring may reach its launcher by its own radius (or 1.5 in): Offset's flywheel stands 2.1 in
    off its 3.17-in turret gear's axis. The seven starter bots still show no turret.
  - **Box tubes** (`findBoxTubes`): long slender square bodies (≥ 6 in, ≤ 2.5 across, 4× as long) that
    NEST, each inside the one round it along the same axis, narrower by ≥ 0.15 in but ≥ half as wide,
    overlapping ≥ 2 in. The widest stage is fixed; the others are `slide` rows (`boxTubeGroups`), the
    first driven by placing (`place`: a FLOWER in the Box Tube's reach, as the standard tube deploys),
    every other stage following it at its stage number (a cascade). A body inside a stage's box (grown
    0.25 in, and 0.6 in past a moving stage's base end, where its insert sits) rides on the innermost
    such stage. BIOBUZZ then builds a Box Tube on the cell the tubes stand in (thirds of the 2nd–98th
    percentile footprint, so a stray part does not move it), placed at their base. Offset: two
    upright slides, outer 1.57 / middle 1.18 / final 0.79 in, travel 9.75 in a stage; none on the
    starter bots.
- ⚠️ **A NEW IMPORT'S MOVING PARTS WAIT FOR ITS PLACEMENTS** (2026-10-04). The build read places only
  the launcher (`cadMech`); the intake spans default in an effect later (`defaultMechFor`). The
  moving parts effect ran in the same render, so on every new import the search saw no intake span:
  no intake rollers, no deployed ramp, and a robot imported with its ramp down stayed "over 18 in"
  until the player pressed Find moving parts. It now returns until `doc.mech` equals what
  `defaultMechFor` would make of it, and `doc.mech` is in its dependencies.
- ⚠️ **A WHEEL STANDS ON THE FLOOR** (`findWheelGroups`, `WHEEL_FLOOR_IN` 0.35): with no wheels found the
  editor guesses spots at the footprint's corners, and the catalogue wheel's outline there took an
  intake roller's ends standing well off the floor as "wheels". A corner none of whose bodies comes
  down to the floor is left out.
- ⚠️ **A WHEEL STANDS AT ITS OWN LEVEL, AND A WHEEL ROW NEEDS A WHEEL** (`wheelGround`, `wheelRim`,
  `rollerOn`, `motion.ts`, `MOTION_FINDER` 11, 2026-11-27). `wheelGround` is the lowest point of what
  stands at the contact when that is 0.35 to 0.5 in above the model floor (a part drawn sprung down can
  be the floor); radius, axle height and "comes down to the floor" are read from there, and under 0.35 in
  the floor is used as before. A row is offered only where `wheelRim` finds a round ring centred on the
  axle at the spot; the ring is never a radial bound (a mecanum's rollers reach past its side plates,
  and bounding by the ring dropped them, and the whole row when the plates stop above 0.35 in). A corner
  whose spot held no wheel takes the drive wheel on its side nearest it. An intake axle carries a drive
  wheel only when a wheel body is centred and round on it (`rollerOn`); wheel pieces merely near the line
  stay the wheel's and the roller is kept. `wheelOnLine` and `wheelAround` (a click) still read the floor
  at z = 0.
- ⚠️ **A BALL IS NO FLYWHEEL AND NO PART TO FOLD** (`dome`, in `flywheelDiscs` and `findDeployedGroup`,
  2026-11-29). A game element modelled as two hollow halves is two discs as thick as their radius, round
  about a level axle: one stood by a team's launcher and was found as its flywheel, and an artifact held
  out past another team's robot was folded up as a deployed part. A body whose points lie in a shell 15 %
  of its radius thick under one sphere (centred at either end of its span or its middle; a hollow ball has
  an inner wall), or on its flat face, for 95 % of them, with some reaching in toward the pole, is part of
  a ball: no flywheel disc, and an overhang made only of such bodies is not folded (the Model step offers
  game pieces for deleting). A flywheel's hub stands inside any such shell, and a plain cylinder's far rim
  is all at its full radius. Smoke holds two halves to no flywheel, a fine and a coarse flywheel to one,
  and a held ball to no fold where a plate folds.
- ⚠️ **A ROLLER ON AN EMPTY WHEEL SPOT'S AXLE IS THAT CORNER'S WHEEL** (`findMoving`, `SPOT_IN` 0.5 in,
  2026-11-29). A CAD can draw a drive wheel without its tyre. Nothing at that corner reaches the floor, so
  the wheel search leaves it empty, and the wheel's core at the robot's edge was found as an intake roller
  that turned with the intake. A roller row whose level axle passes within `SPOT_IN` of an empty corner's
  spot in plan, at the other wheels' mean axle height within `SPOT_IN`, becomes that corner's wheel row.
  Smoke holds a three-wheel robot with a tyre-less core at the fourth spot to four wheel rows.
- ⚠️ **AN ODOMETRY POD IS NO ROLLER** (`findMoving`, `POD_LEN_IN` 1.5, `POD_R_IN` 1, `POD_GAP_IN` 0.75 in,
  2026-12-02). A dead wheel at the robot's edge is a short round part on a level axle, and the edge search
  took one for an intake roller. A found roller row on a level axle, no larger than `POD_R_IN` in radius and
  `POD_LEN_IN` along its axle (its encoder included), whose lowest point is within `POD_GAP_IN` of the drive
  wheels' ground and with no other spinning row on its line, is dropped and stays static; no later finder
  takes its bodies. An intake roller rides clear of the tiles so an element passes under it, and a roller of
  single wheels has its others on the same shaft. Needs drive wheel rows. Smoke holds a pod beside an
  intake roller at the same edge to the roller alone.
- ⚠️ **A LAUNCHER ON A TURRET, AND A RAMP THE FILE SHOWS DOWN** (2026-10-04, `MOTION_FINDER` 4):
  - **The flywheels before the turret.** The turret takes everything standing on its ring, the
    flywheel too, so the editor looked for the turret first and then offered the next disc in reach
    as the flywheel: on Offset, a transfer roller under the ring. Now the flywheels come first (none
    below the ring on a turreted build) and the turret is found without them; the flywheel row rides
    it (`deriveMotion`). The smoke test always called them in this order; only the editor did not.
    A second flywheel must turn on an axle PARALLEL to the first (a double shooter's wheels do): with
    the turret no longer taking them first, a round side plate standing across Offset's flywheel
    came up as the second.
  - **A turret's members by their own reach**: a body whose box pokes past the ring's radius + 3 in is
    read by its vertices. A turret turned in the file has diagonal plates whose box corners stand past
    every point of them, and they stayed behind when it turned.
  - **A turret turns about its ring** (`ringIn`), not the middle of its box: a launcher stands off the
    ring's axis, so it swung wide as it turned. Falls back to the box when no body is ring-shaped.
  - **The deployed part is the end that sticks out** (`findOverhang`), not the intake's edge: per
    over-long axis, the end with FEWER bodies past the line 18 in from the other end, under a quarter
    of the bodies (a model in the wrong units runs past at both ends: nothing), and ATTACHED (a box
    within 0.25 in of the robot's: Offset's stray cube is floating, offered for deleting, not a part
    to fold). A ramp down in front
    moved the front edge out past the roller behind it, so the intake read at the back and the back
    half of the chassis was offered to fold. `findRollerGroups` takes the overhang as `outside` (not
    counted for the edges), in `readBuild` and `findMoving` alike; the overhang's edge wins a roller tie,
    and an overhang at the intake's edge that comes down to within 1 in of the floor makes it BIOBUZZ's
    `ramp` intake ("a ramp at the front").
- **TURNING THE MODEL READS THE BUILD AGAIN** (`EditorDoc.cadReread`): a units, up or front change moves
  the model frame, so placements reset and `cadMech` goes; while the mechanism fields still match what
  the read set (`cadKey`), the build is read again in the new frame. Offset's front is not detected
  (its intake is on a side of the CAD), so turning it is what puts its Box Tube at the back.
- ⚠️ **THE FINDERS AND A CLICK READ EVERY TRIANGLE** (`detectParts`: `shownParts` at Full detail), not the
  ~250k copy measured for the footprint: the copy keeps every body's id but not its shape, and on
  goBILDA's BIOBUZZ mecanum bot 296 bodies sat more than 1 mm off (a gearbox face 7 mm, a motor base
  9.5 mm). Same ids either way, so the stored mesh turns exactly the bodies the editor found. A small
  body inside a turning part's cylinder joins it with radial slack `max(0.05, 0.03 R)`: a Gecko wheel
  modelled fin by fin has its fin tips as 0.09 in slivers standing ~0.03 in past its hub, and at 0.02
  a side roller kept 20 of its 284 bodies (the hub turned, the fins stood still). Measured: main roller
  123 → 879 bodies (all 847 of its Gecko fins), side rollers 46 → 284; no motor or servo body in any
  group on the seven bots; the editor's Play frames change only on the wheels, the gear, the rollers and
  the flywheel.
- **Finder versions** (`MOTION_FINDER`, `ImportSetup.motionFinder`). A draft whose `found` rows came
  from older finders is looked for again when it is opened, its edited rows kept (`keepEditedMotion`):
  drafts started before the STEP body ids were kept still showed motors in their groups. Raise it with
  any change to what the finders find. A saved robot's re-open is left alone. 2: tubing, what a wheel's
  shaft carries, the gears it drives, a wheel's axle along x. 5: the three rules below. 11: a wheel read
  from the level it stands at, a wheel row only where a ring stands, a corner with no wheel takes the wheel
  on its side, an intake roller kept beside a wheel's pieces (2026-11-27; a draft found by 10 is searched
  again on open). 12: a roller's seed no more out of round than a hub, and a part beside an axle turns
  only inside a rotor, a roller on an empty wheel spot's axle is that corner's wheel, a ball is no flywheel and no fold, a hinge may be a spinning part's shaft, an odometry pod is no roller (2026-11-29, 2026-12-02; a draft
  found by 11 is searched again on open). 13: the rules under "A TURRETED ROBOT WITH BELTS" (2026-12-16; a draft found by 12 is
  searched again on open). 15: "A FIELD ROUND OF IMPORTED ROBOTS" (2026-12-19; a draft found by 14 is
  searched again on open).
- ⚠️ **A TURRETED ROBOT WITH BELTS** (2026-12-16, `MOTION_FINDER` 13, `SPIN_LINE` 4). An imported robot
  read wrong almost everywhere. Six general properties caused it.
  - **An upright roller reaches down to the element** (`ROLLER_UPRIGHT_LOW_IN`, 5 in). A side roller grips
    an element on the floor. The turret's drive gears stood upright, round and on posts, high up and near
    the back edge. Together they outvoted the real intake roller, so the build read side rollers at the
    back. An upright group whose lowest point is more than 5 in over the robot's is no roller. 5 in is the
    largest element across.
  - **A disc on a turret is the launcher's** (`readLauncher`). The transfer wheels under the turret were
    larger than the flywheel on it. The largest disc was taken, so the launcher read at the transfer with no
    turret. Now the largest disc that stands over a turret's ring wins. With none, the largest, as before.
    Of the discs on a turret, one with a hood to throw along (`readShot`) wins over a larger one without
    (2026-12-17: another imported robot's turret carried a larger round part across the flywheel's axle,
    over a frame gear; the gear was read as the turret's ring and that part as the flywheel). The flywheel
    row then starts at the disc the launcher was read at (`findFlywheelGroups`), so a larger disc beside it
    is not taken first and the real one refused as not parallel.
  - **The hood's slice is the tread's own span** (`readShot`). The slice along the axle was the disc's box,
    exact only for an axle on a model axis. On a turret turned in the file it took in most of the
    diameter, so the side plates and pulleys beside the wheel filled every bin and no hood was found. It
    is now the disc's own extent along its axle (`axleFits`).
  - **A disc turned in the file grows along its shaft** (`discShaft`, `findFlywheelGroups`). `fitRound` may
    move a part's axle up to 20° onto a model axis. A finned flywheel on a turret turned in the file was moved. Its
    shaft was left out of its group, and the spin leaned a few degrees. A slender body through the disc, within 20° of
    the fit and more than 1° off it, gives the line. `onOwnShaft` takes a shaft within 20° of the fit
    (`OWN_SHAFT_TILT_DEG`, was 10), the same bound. A robot built square is unchanged.
  - **The frame's gear meshed with a turret's ring turns, and stays** (`findTurretGears`). The turret took
    the pinion: its teeth touch the ring gear, and the ring's piece grows through every contact. It swung
    round the turret's axis. Now a gear round about its own upright axle, meshing with a gear on the
    turret's axis (`meshes`, the drive-gear test), is a `spin` geared to the turret and out of it.
    `deriveMotion` never puts a part geared to a turret on it. A turret body centred inside the ring
    gear's tip circle stays the turret's: a large gear is read split into its faces, and its loose teeth
    touch the pinion's. The ratio comes from the pinion: the largest round body on its axle in the ring's
    plane, its pitch circle half a tooth's crossing inside its tips, the ring's the rest of the centre
    distance. The body that met the ring may be a bearing beside the pinion, and a ring's outer radius
    may be a hub's. A gear modelled as surfaces is a face per body with no span along its axle, so
    "in its plane" (spans overlapping by 0.05 in) refused it; a face inside the other gear's span now
    counts when it is a band at least `TOOTH_BAND_IN` (0.05 in) deep, never a bare circle
    (2026-12-17, an imported robot's servo gears on its turret's faces-only gear).
  - **A belt turns the pulley at its other end** (`findBeltDriven`). Every wheel, the transfer and the
    flywheel were driven by modelled timing belts from motors on other axles. The motors' pulleys stood
    still. A belt is a body no wider than 1 in along a row's axle, beside its pulley's plane, with no
    point within half the pulley's radius and points within 0.3 in of its rim in a quarter of the bins
    round it. The other pulley is the round body at its far end, under the belt (their spans along the
    axle overlap: a gear beside the pulley is not), whose rim best meets the belt's farthest point. Every point of the belt must then lie within -0.45 to +0.3 in of the
    run round both rims (`BELT_BAND_IN`), and inside it by no more than 0.6 of the rim's radius
    (`BELT_IN_SHARE`): a guard bent round one pulley is no belt, nor a link plate round a shaft and a
    screw. Its inside must lie on both rims: a belt round a wheel's pulley is not round a spacer on
    the same axle. A belt between two found rows turns nothing more. The pulley becomes a
    `spin` geared to the row, the same way, on its own axle (`axis: 'part'`). The ratio is the belt's
    mid radius at each end, its pitch line; pulley radii are off by a flange. On a motor's shaft only
    the pulley turns (`pulleyOf`). A motor `spinAxle` does not know, a can read as one body or a gearbox
    read in pieces, shows as a round body of a can's radius on the axle (`CAN_R_IN`): the same. A
    pulley in two halves is both. Elsewhere what grows past its rim turns only if round about its axle,
    so a roller it drives does and the bolts round a motor's face do not. A pulley on a turret leaves the
    turret, which carries it. The belt itself does not move.
  - **A belt keeps its pulleys' axles apart.** The motor a belt runs to from a part a turret carries is
    on the turret (`motorBehind`: the run of round bodies no wider than a can along the pulley's
    axle, kept only if one is can-sized). A found gear or pulley rides whatever its leader rides,
    unless it follows that carrier itself (`deriveMotion`). A turret's box can stop short of the motors
    hung off its back.
  - **A found follower turns about its leader's axle** (`deriveMotion`). A meshed gear or a belt's far
    pulley is parallel by construction. A small pulley is as wide as it is round, so its own fit can
    come out square to its shaft; it no longer has to be within 20° of the leader to be aligned.
  - **An intake's mouth is as wide as its rollers** (`SPAN_ROLLER_SHARE`, `readBuild`). It spanned the
    whole roller group, shaft included, which runs on into the side plates. Now it spans the group's
    bodies at least half the roller's radius from the axle.
  - **A stored axle is read again within the shaft rule's own gate** (`restoreSpinLines`). Its gate was 10°
    while `onOwnShaft` took 20°, so a saved flywheel turned 10° to 20° in the file kept its leaned axle.
    Both read `OWN_SHAFT_TILT_DEG`. Past it, the stored axle stands.
- ⚠️ **MOUNTED MEANS TOUCHING** (`mountedOn`, `touchingPairs`, `CONTACT_IN` 0.04 in, 2026-11-06). What
  is mounted on a plate (a click on it, and a deployed part's members, `findOverhang`) was every
  smaller body inside its box. A deployed ramp's arm can be a diagonal truss whose box holds the
  chassis under it: chassis plates and an intake shaft's rollers folded up with the ramp. Now a
  candidate must also TOUCH the seed, or touch another candidate that does (a nut on a screw through
  the plate): a vertex of one within `CONTACT_IN` of a triangle of the other. Mated CAD faces coincide
  in the occt mesh to thousandths of an inch; a part that turns has clearance. `touchingPairs` collects the
  candidates' triangles in one pass, grids them, and tests each body's vertices against the others' in
  its cell.
- ⚠️ **A ROLLER RIDES A FOLDING PART ONLY WHEN IT TOUCHES IT** (`planFolds`, `RIDE_CONTACT_IN` 0.08 in on
  the measured copy). Centre-inside-the-box alone took an intake roller held by the chassis between a
  ramp's arms and folded it up with the ramp.
- ⚠️ **RINGS ROUND A TURNING HUB TURN WITH IT** (`ringsAbout`, in `spinAxle`). A mecanum or omni wheel on
  an intake shaft has its rollers as bodies of their own, standing past the hub, so neither the axle
  nor the cylinder rule took them: the hubs turned and the rollers stood still. Three or more bodies
  ALIKE about the axle (reach in and out, span along it, to `RING_TOL_IN` 0.03) that go round it
  (`goesRound`), within one STACK of touching rotors and reaching into its radius, at most
  `RING_REACH_IN` (0.35) past it, each at least `RING_MIN_IN` (0.15) across, and TOUCHING what turns
  (or a ring that does). A stack ends at a gap: a bearing retainer's bolt circle round the shaft is
  the frame's. The contact rule is what keeps a motor's face screws out: on AndyMark's RoBits bots the
  40T gear's long hub spans the NeveRest's face, whose four screws are alike round its shaft, knurl
  ridge by knurl ridge (248 slivers a gear, before the rule). A flywheel's through-bolts touch it and
  turn with it (goBILDA's DECODE bot: four M4 × 20 that stood still before).
- **Rollers at every edge** (`findEdgeRollers`, from `findMoving`): the intake spans' rollers
  first, then those at the other edges that are as long along the edge as an intake roller (at least
  half the robot, `EDGE_ROLLER_SPAN`), so a robot that takes in at both ends turns both whichever end
  the build places its intake at. Without the length rule Offset's slide spools by its back edge were
  offered as intake rollers.
- **The intake's later stages** (`findStageRollers`, last in `findMoving`, `MOTION_FINDER` 6; owner,
  2026-11-06: "You still missed part of the intake/transfer rollers further inside the robot"). An edge
  roller sits within `ROLLER_DEPTH_IN` of its edge, and deeper only a SPOKED axle chained to one was
  found, so a transfer of compliant wheels on plain shafts inside the frame was found nowhere. Now a
  LEVEL axle (along x or y), seeded by a round body as the edge finder seeds one and under
  `ROLLER_TOP_IN`, is a roller when its axle comes within `ROLLER_STAGE_IN` (4 in) of a roller already
  found. Axle to axle as SEGMENTS over the bodies' length, so a stage square to the one before it counts.
  Each stage found can hand on to the next. It runs last, so a turret, flywheel, slide or ramp has its
  parts first.
  - ⚠️ **NEAR A ROLLER IS NOT ENOUGH.** On Offset's concept robot "within 4 in" took its two transfer
    rollers and twelve other parts: odometry pods, servo-driven spools, a slide's belt spools, a
    pulley and a gear blank. A stage must also satisfy three rules:
    - **On the element's path**: within `STAGE_PATH_SHARE` (1.25) element diameters of the line from
      an intake roller's middle to the launcher (the point the flywheel search uses). No launcher
      means no stages. Offset's transfer rollers stand 0.1–0.5 in off it; its pods and side spools
      4.1–5.3 in.
    - **On a shaft of its own** at least `STAGE_SHAFT_MIN_IN` (1.5 in) long. Servo spools turn on the
      servo's screw (0.66 in) and odometry pods on a pin (0.61); Offset's transfer rollers turn on 5-in shafts.
      `onShaft`'s roller-bar rule alone also takes a single round part with no shaft (a motor can).
    - **Something to grip with**: a rim at least `STAGE_R_MIN_IN` (0.6 in) from the axle. A belt spool
      measured 0.55 and a pulley 0.41; Offset's transfer rollers 0.94.
  - **Tried and dropped**:
    - An element-sized ball clear of structure beside each stage: a real transfer's timing belts and
      guides stand within half an inch of its wheels.
    - A drive link to the intake: a transfer is often driven apart from it, and contact over a few
      thousand bodies takes minutes.
  - **Measured**: on a private team CAD, its transfer found and nothing else. Offset gets its two
    transfer rollers and two belt-driven shafts of the intake's drive.
- ⚠️ **THE PLACEMENTS FOLLOW THE MODEL FRAME** (`EditorDoc.mechAt`, `followFrame`; owner, 2026-11-06:
  "The turret is not turning around the correct point"). A new import's build is read BEFORE its
  moving parts are found. When those include a part the file shows deployed, the measurement folds it,
  the model's box shrinks, and the frame (centred on the box) moves. Every part that does not fold
  stays where the file has it, and the placements did not move with them: a turret read on its ring
  ended inches off it, and the game turned, aimed and launched about that point while the 3D mesh
  turned about the ring. `mechAt` is the `sourceToModel` the placements, the home placements, the
  turret axis and the hand-placed wheels are written in. A measurement with the same linear part
  carries them by the difference in its shift. A frame turned or scaled clears them (`frameMoved`), so
  there it is only recorded. Every effect that reads placements waits until they are in the current
  frame (`sameFrame`), and undo restores the frame WITH them (`restoreDoc`).
- **A two-ended intake reads as one** (`readBuild`'s `spans` and `intake.both`, `buildFromCad`; owner,
  2026-11-06: "There are also two intakes: front and back, but the back intake isnt even intaking
  anything"). `readBuild` scored every edge's rollers but kept only the best. It now records each
  edge's roller span. When the opposite edge also has a roller at least `EDGE_ROLLER_SPAN` of the robot
  long, as the intake's does, the build takes in at both: BIOBUZZ `frontback`, or `side`. A ramp the
  file shows deployed at either end is that end's alone (`rampEdge`, the span's `ramp` flag; the sim's
  side is in `docs/area/biobuzz.md`). The wording says so: "a ramp at the front and rollers at the
  back".
- ⚠️ **A MOUTH SPANS ITS ROLLERS, AND A DEFAULT NOBODY MOVED IS DEFAULTED AGAIN** (`buildFromCad`,
  `withoutDefaults`, `EditorDoc.mechAuto`; owner, 2026-11-06: the ball "does not even go under the
  wheel" at a roller's end).
  - **The bug.** The game's default mouth is the hull's chord at the face line, and a new import is
    measured before its moving parts are found, so unfolded. A hull tapering to a deployed ramp's tip
    gave a mouth inches short each side. It stayed that way after the fold, kept as if placed, which put
    the vector wheels on a roller's ends outside the mouth.
  - **The fix.** The model's own rollers now set each mouth's span (read before anything folds, so
    independent of the hull).
  - **Live defaults.** Every placement the editor defaults in is recorded as written. One still equal
    to that record was never moved, and is defaulted again on the model as it is now. A placement the
    player moved, or one read from the model, no longer matches and stays.
- **A spinning part turns on its own shaft** (`onOwnShaft`, in `deriveMotion`; owner, 2026-11-06:
  "One of the intake rollers are also spinning around the wrong axis"). `fitRound` centres a part on
  the middle of its box across its axle. A part that isn't centrally symmetric has its box off its
  axle: three paddles 120° apart put a roller's box off its shaft, so it orbited. When the group
  carries a shaft (a slender body along the axle, within `OWN_SHAFT_NEAR_IN` of the fit), the axle runs
  down its centreline. An odd-count mecanum wheel had the same error, smaller.
- ⚠️ **...AND ALONG THE SHAFT'S DIRECTION** (`onOwnShaft`, 2026-11-29; owner: a flywheel spinning "at a
  weird point"). The fitted direction is the group's second moments, and those count VERTICES: threaded
  bolts and set screws off the axle are dense mesh, and they lean it. Snapping to a model axis hides that
  on an axle built square, and nothing hides it on a launcher whose turret is turned in the file. On a
  sponsor's concept robot the flywheel's pivot sat on its own axle and its axis was leaned out of level
  and in plan, so its rim wobbled as it spun. Now the axle takes the shaft's own long axis (snapped to a
  model axis within `OWN_SHAFT_SNAP_DEG`, 1°) when that is within `OWN_SHAFT_TILT_DEG` (10°) of the fit,
  and a shaft that does not look slender across a leaned fit is looked for across its own axis. The
  shaft's axis is the line through the middles of its two end sections (`endsLine`), not its vertex
  moments: a groove or a denser end leans those a fraction of a degree, and on the team robots that made
  parts that were right slightly worse. An axle built square whose shaft runs along it comes out bit
  for bit as before.
- ⚠️ **A BOLT CIRCLE IS NOT A SHAFT** (`ownShaft`, 2026-11-29). Bolts or standoffs through a hub, parallel
  to the axle, pass every test a shaft does (slender, long enough, within `OWN_SHAFT_NEAR_IN` of the fit).
  A team robot's mecanum wheel turned about one of its hub bolts instead of its axle. Alike bodies
  (distance from the fit, length and width within `BOLT_CIRCLE_ALIKE_IN`) standing off the line in
  directions at least 30° apart are a pattern round the axle and none of them is taken; with no shaft
  left the box-middle fit stands, and a lone shaft beside a lopsided hub is still taken.
- ⚠️ **A ROLLER'S SEED IS NO MORE OUT OF ROUND THAN A HUB** (`roundSeeds`, in `findRollerGroups` and
  `findStageRollers`, 2026-11-29). The box tests (as wide one way across the axle as the other, no vertex
  past 1.12 of that) pass a servo case seen along its horn: its flange and case make an outline about as
  wide as it is tall, with its corners cut. A servo at an intake's mouth seeded a "roller" that tumbled
  while the intake ran. Now the seed's outline across the axle (its farthest point in each of 72 bins
  round its box centre, every triangle edge sampled 0.02 in apart, so a coarse cylinder or a finned wheel
  is read whole) has no 2nd, 3rd or 4th harmonic over 0.3 of its mean radius. Round parts (wheels,
  pulleys, gears, sprockets, tubes) are near 0, since teeth are harmonics of 10 and up; square and
  two-lobed hubs about 0.2, and goBILDA's BIOBUZZ mecanum bot has a shaft whose only seeds are such hubs,
  which must still be found; three-lobed spacers about 0.4 (a round body on their axle seeds it); a servo
  case over 0.5. Vertices alone do not do: a finned wheel or a coarse tyre has bins with no rim vertex,
  and reads as lobed. Smoke holds a servo case to no roller and a round roller in its place to one.
- ⚠️ **A PART BESIDE THE AXLE TURNS ONLY INSIDE A ROTOR** (`spinAxle`, 2026-11-29). A body within
  `COAXIAL_TOL_IN` of the axle and smaller than a fastener was taken whatever it was. A gearmotor half an
  inch across is no `axleMotors` can, so its gearbox screws and its connector, beside its output axle,
  turned with the pinion it drives and leaned the pinion's fitted axle. Now a body whose box centre is
  over `OFF_AXLE_IN` (0.15 in) off the axle, not round about it, and on one side of it (`wrapsAxle`: a
  half-plane through the axle holds it) turns only when it lies in a ROTOR: the seed, or a body centred on
  the axle that is wider than a shaft, short along it (a collar) or sleeved over the shaft, stacked rotors
  joined within 0.1 in; inside its span with `ROTOR_PROUD_IN` (0.25 in, a cap screw's head) to spare at
  each end, and within its reach plus 0.1 in. Set screws in hubs and collars, a bearing's balls and an
  omni wheel's own screws stay. goBILDA's BIOBUZZ mecanum bot and the other goBILDA kits read here find
  every group body for body as before. Smoke holds a synthetic gearmotor's pinion to its gear and the set
  screw in it, on its own axle.
- **Mesh resolution is the floor.** A STEP read in pieces is meshed at 0.5 mm and 0.5 rad
  (`STEP_PIECE_PARAMS`), so a round part's rim sags up to 0.02 in between its vertices and its own axis is
  known no better than that. An axle or a turret pivot within that of the part's own geometry is on it.
- **Measure an axis against the part, not against the finder.** The check behind the two rules above
  spins a part's vertices about a line and measures how far they land from the part's own surface; the
  line that lands them closest is the part's axis (scripts in `scratch/alpha-audit/imp-flywheel/`,
  gitignored). A least-squares fit to surface normals alone fails on mecanum wheels and tubing stars,
  whose rollers and tubes are revolutions about other lines. No `MOTION_FINDER` change for either rule:
  the rows are the same bodies and the axle is derived again on every measurement, so a draft picks it
  up when opened. A saved robot is read again when it is drawn (next rule).
- ⚠️ **A ROBOT SAVED BEFORE AN AXLE RULE CHANGED TURNS AS A NEW BAKE WOULD** (`spinLine`, `SPIN_LINE`,
  `needsSpinLines` in `renderImported.ts`, `restoreSpinLines` in `renderSpinLines.ts`, 2026-11-29). The
  axle is baked into the stored mesh (the node's place and `extras.dsim`), and the library, a share file and a room keep that
  file as saved, so the two rules above reached a saved robot only when its owner opened it in the
  importer and saved again. `spinLine` (`fitRound`, then `onOwnShaft`) is the one axle rule; the bake
  stamps each wheel, roller and flywheel with `line: SPIN_LINE`. When the scene's `load` parses a mesh
  holding such a part stored below it (`needsSpinLines`), it fetches `renderSpinLines.ts` by `import()`
  (with `motion.ts`, a chunk `bundleaudit` bills to `importer`, so a 3D player with a new mesh never
  downloads the rule) and reads the axle again before `prepareImportedMesh` drops `_body`, off the part's
  own triangles and ids, by the same `spinLine`. The node moves to the new pivot, its meshes and riders
  move back by as much (nothing moves at rest), and it takes the new axis the old one's way round. Left
  as stored: a geared part (`follow`: it keeps its leader's axle), a part whose meshes carry no `_body` (a
  room's lighter copy made before 2026-11-29), and a new axis more than 10° off the stored one. A room's
  lighter copy is cut from a mesh read again ("Relayed to a room", `liteMesh`), so other players see the
  new axles without the owner saving again. **Raise `SPIN_LINE` with any
  change to what `spinLine` returns.** Measured on the sponsor's concept robot and the team robots: every
  round part it moves lands where a fresh bake puts it; it costs a few hundred ms of the page's thread,
  once per load of such a mesh.
- ⚠️ **A TURRET TURNS ON ITS BEARING, NOT ON ITS RING'S BOX** (`ringAxis`, `rimCircle`, in `ringIn`,
  2026-11-29). A turret turned about the box centre of the largest ring among its bodies. A ring's box
  centre is its axis only when the ring is symmetric: a lug or a flat moves the box, and the plate a turret
  is built on need not be round about its bearing at all. The parts that define the axis are the truest
  circles round it: a bearing race, the gear the turret is driven by, turning with it or the frame's. So
  the axis is the centre of the truest circle among the ring and the round, upright bodies within
  `RING_NEAR_IN` of its box centre whose heights meet it: each body's outermost point in 72 bins round it,
  fitted to a circle (trimmed: each fit to the bins nearest the last), at least `RIM_MIN_SHARE` of its bins
  on it, the least spread for its radius winning, its centre within `RING_AXIS_SHIFT_IN` of the ring's
  box centre. No circle: the box stands, as before. Measured on the real models: each turret that was
  off its bearing moved onto it, in line with every other circle round it; a symmetric ring did not move,
  and no turret moved further from its bearing.
  `turretOnRing` then moves the launcher placement onto it (a saved robot when next opened in the
  importer and saved; one left on its ring's box centre is drawn about its bearing at load, below).
- ⚠️ **A STORED TURRET PIVOT IS THE LAUNCHER PLACEMENT; ONE LEFT ON ITS RING'S BOX CENTRE IS DRAWN ABOUT
  ITS BEARING AT LOAD** (`restoreSpinLines`, `turretRingBox`, `turretAxis`, 2026-11-29, corrected 2026-12-02
  and 2026-12-03). The bake turns a turret about the spec's `mech.shooter` (`storedSceneOf`), where the sim
  aims and launches from, not about a measurement. Every build before 2026-12-03 could save that placement
  on the box centre of the turret's largest ring (the rule before the bearing rule, and the editor's read
  order, next rule), stamped or not. So at load, whatever build stamped it, a turret whose pivot sits within
  `TURRET_OLD_IN` (0.02 in, the 1/64 in placement grid) of that box centre (`turretRingBox`) is read onto
  `turretAxis` off its own bodies and every body within 1 in of its box, when the bearing is more than
  `TURRET_OLD_IN` and at most 0.5 in away. A launcher placed anywhere else (by hand), and one already on its
  bearing, keep their pivot; a second read moves nothing. Only the drawing moves; the sim's placement stays
  until a re-save (turned by θ the drawn launcher stands up to 2·d·sin(θ/2) from it). `SPIN_LINE` 3 marks
  the turret rule's change (`LINE_OF`: a stored part is read again below its own role's line, so a raise
  reads again only the roles it changed). Smoke: a stamped turret on its ring's box centre is moved, a
  hand-placed one and one on its bearing are not, and a second read moves nothing.
- ⚠️ **A BUILD READ AGAIN AFTER DELETING PARTS TAKES ITS PLACEMENTS FROM THAT READ** (`buildReadPlacements`,
  `editorModel.ts`, 2026-12-03). Deleting floating parts can move the model frame (`frameMoved`), which
  clears the mechanism and asks for the build to be read again. Before that read lands, the placement
  effect defaults the launcher to the CAD box centre and snaps it onto the ring (`turretOnRing`), recording
  the ring. The read replaced the mechanism but kept `turretRing`, so the snap never ran again and every
  in-app save left the launcher on the box centre, while a headless bake of the same file put it on the
  bearing. The first read and a re-read now set the mechanism, `cadMech`, `cadKey` and `mechAt` and clear
  `turretRing` and `mechAuto` together, so the snap runs on the read's own launcher.
- ⚠️ **IMPORTER MEASUREMENTS ARE TAKEN ON THE IN-APP PATH, AGAINST TRUE GEOMETRY** (2026-12-03). A headless
  pipeline skips the editor's draft, its effects and the order of Fix and Delete floating parts, and a
  distance from another bake only says two bakes agree. The defect above passed two audits that way.
  Measure what a player gets (the real app offscreen and muted, the player's clicks, save, the stored mesh
  read back from the library) against the CAD's own triangles (a bearing's circles, a shaft's line), never
  against another bake.
- ⚠️ **AN UPRIGHT ROLLER'S FACE TOWARD THE CENTRELINE MOVES TOWARD THE ROBOT'S MIDDLE** (`deriveMotion`,
  2026-12-03), as a lying roller's contact face does, so a mirrored pair turns opposite ways; on the
  centreline it points up. It kept whatever sign the fit gave, so a pair could turn the same way. New
  bakes only: a stored axis keeps its sense at load (a
  player's flip is not stored apart from it). Smoke: every corner, either way up in the file.
- ⚠️ **A TURRET IS DRAWN THROWING WHERE THE SIM AIMS IT** (`turretFace`, `ImportedMotionNode.face`,
  2026-11-29). The match turned the turret node by its aim against the chassis, from the pose the file
  has it in. A turret turned in the CAD was drawn that far off its shots for the whole match. `face` is the way its launcher throws at rest: square to its largest
  flywheel's axle, toward the side that flywheel stands off the turret's pivot (the element rises through
  the ring beside the wheel and leaves over it). `poseImportMotion` turns the node by the aim less `face`.
  None (the file's pose, as before) when no flywheel rides the turret, its axle is upright, or it stands
  within `TURRET_FACE_MIN_IN` of the pivot across its throw. Read off the stored parts, so every mesh ever
  stored gets it. `readShot` would be the better witness, but none of the team turrets models a hood it
  can read; the sign was checked on pictures of each.
- ⚠️ **A MOVING PART'S PLACE IS IN THE ROBOT FRAME** (`importedMotionNodes`, 2026-11-29). It was read
  relative to the mesh root, which carries `IMPORTED_MESH_TO_ROBOT`, so `at` came out in the stored frame
  (metres, +Y up): a wheel's contact speed on a spin turn was a few percent of the real one, and the
  back mecanum wheels turned the wrong way strafing.
- **Composed poses hold.** Every spinning part that rides a carrier is a child node of it with its axle
  in the carrier's frame, so it turns about its own axle in any pose of the carrier: measured through the
  bake, the stored GLB and the scene's nodes with the turret at -90 to 90°, a ramp across its swing and a
  slide out, on the real models, the off-axle distance is the rest pose's. Smoke holds it on a synthetic
  turret.
- **A hinged part turns on its rod** (`hingeRod`, in `planFolds`; owner, 2026-11-06: "The flower ramp's
  pivot is incorrect"). The hinge was the part's innermost point, and a ramp's arms reach back past
  their bolts as a lever, so the folded part swung out of its own bolt holes. The hinge is now a slender body along the
  fold axis, in no moving part, that the part is bored round. Its vertices stand in a ring just outside
  the rod's radius in all four quarters. With two such rods, it takes the innermost along `u`; the
  other is a crossbar that belongs to the part (it touches only the part; `ridersOf` adds it).
  ⚠️ **The rod may be a spinning part's shaft** (2026-11-29). The rod was looked for only among bodies in
  no moving part, so a ramp bored round its intake roller's shaft swung on its innermost point instead,
  out of its own bores. A wheel's, roller's or flywheel's
  shaft turns about a fixed line, so it is a rod like any other; a hinge, slide or turret's body is not.
  Measured on the team robots after: each such ramp's arms are bored round the drawn hinge on all sides.
  The bake stamps a ramp or fold with `line: SPIN_LINE`; one stored without it is read again at load
  (`hingeNear`, `restoreSpinLines`): the rod it is bored round nearest its stored hinge, within 0.75 in,
  among its own bodies' surroundings, a spinning part's shaft included. No rod: as stored.
- ⚠️ **WHAT A MOVING PART CARRIES IS ADDED TO IT** (`ridersOf`, in `findMoving` on the found rows; owner,
  2026-11-06: "there are floating parts").
  - **The gap.** Each finder chooses members its own way. A turret takes what stands within reach above
    its ring; a deployed part takes the bodies inside one member's box that touch it. What those rules
    miss stays put and hangs in the air when the part moves: screws hanging under a turret's ring, or a
    ramp's crossbar, which runs between its arms and so lies in neither arm's box.
  - **The rule.** Round each turret, ramp, fold, swing or slide group (its box grown by
    `RIDER_PAD_IN`), the bodies in no group are split into clusters by contact.
    - A cluster with a member reaching out of that box is the robot.
    - A cluster wholly inside the box that touches the group is carried, and joins it.
  - **Cost.** It was the worst of the freeze (104 s on Offset); asked pair by pair through
    `contactIndex` and given up at a cluster's first member out of the box, 0.3 s (2026-11-08).
- **The launcher's feed inside its turret** (`findLauncherFeed`). The flywheel finder takes at most two
  discs within 5 in, and the turret took the rest. Feed rollers inside it turned with it but never
  spun. Now an axle in the turret group parallel to the flywheel's is a `roller` riding the turret when
  it is no motor's, lies wholly in the turret, has a roller's radius and turns on a shaft of at least
  `STAGE_SHAFT_MIN_IN`. `MOTION_FINDER` 7 for all of the above. A feed cannot cut through the
  flywheel (2026-12-17): where the two treads overlap along the axle, the axles stand at least the two
  radii apart, less `FEED_CUT_SLACK_IN` (0.25 in, a squeezed wheel). A tread is the wheel's bodies out
  past 0.8 of its radius, not its shaft: a feed beside the flywheel on a shared long shaft line is still
  a feed. And a feed must reach the element: its tread comes within half an element of the flywheel's
  mid-plane (`elementD`), since the element rides in that plane. A surface-modelled part beside an
  imported robot's flywheel fitted a "roller" nearer its axle than the two radii, its tread a sheet
  beside the flywheel's, out of any ball's reach.
- ⚠️ **WHAT A LIFT CARRIES IS WHAT IT WOULD PUSH UP** (`liftPayload`, in `findMoving` after every other
  finder and before `ridersOf`; owner, 2026-11-07: "Does the Offset robot work FULLY?"). Offset's FLOWER
  chute (15 in of rollers between its Box Tube's columns) hangs from brackets on the last stages' tops
  and reaches the floor. It is in no stage's box, and it stands on the chassis, so `ridersOf` never saw
  it hang. It stayed on the floor while the tubes rose.
  - **The rule.** From each upright moving stage, innermost first, a flood through contacts that push:
    a body touching it through a face looking down, or resting on one of its faces looking up. Faces
    are turned outward by each body's signed volume (a mirrored STEP instance winds the other way).
  - **What it never takes.** Other moving parts; tube stages and anything inside a tube's column (the
    stages' own fittings, by `findBoxTubes`); a body held across faces looking up or down by the fixed
    stage (a belt clamped to it) or by one reaching out of the tubes' box grown by `LIFT_REACH_IN` (a
    guided block on a rail that runs on under the robot). Sideways faces only slide past (the chute's
    front plate beside the transfer plates). A stage whose flood takes half the surroundings gets nothing.
  - **Rollers ride it** (`MotionGroup.rideOn`) when most of what they touch outside themselves is the
    payload; a belt touching only those rollers and the payload joins the payload.
  - **Offset**: chute, roller plates, two servos and their belts, brackets → the last stage; the six
    rollers ride it; the plate under the chute, its guided ramp, the stages' top plates stay. 4–5 s at
    Full detail, contacts worked out only for the bodies the flood reaches (`lazyContacts`).
- **A turret takes only what stands on its ring** (`onTheRing`, 2026-11-07). Its reach (ring radius
  + 3 in, above the ring) also covered the top of Offset's chute beside it. The candidates are split
  into pieces by contact; a piece is kept if it holds the ring or touches nothing else.
- **A Box Tube build takes NECTAR** (`buildFromCad`, 2026-11-07). A FLOWER is owned by the NECTAR on
  top, and the importer has no feed choice, so a single turret's POLLEN-only default left the lift with
  nothing worth placing. A build read with box tubes writes `feed: 'mixed'`, and the found line says
  "for POLLEN and NECTAR". A single turret then launches a NECTAR on top of the hopper as well, which
  Offset's turret (a 3.5-in ring bore) could not; the place buttons are the way to use one.
- `MOTION_FINDER` 8 for the three above, and the final stage's bottom insert (0.600 in under its
  tube) on that stage (`TUBE_BASE_END_IN` 0.65).
- ⚠️ **A FLOWER RAMP THE FILE SHOWS TUCKED IN** (`findIntakeArm`, in `readBuild` and in `findMoving`;
  owner, 2026-11-08: "do they not have a flower ramp? I thought they did"). Offset's front roller rides
  arms on the inner roller's shaft, and a second pair of arms on that shaft (the CAD's "flower arm")
  carries a rod across their tips with the "Flower intake wedge" on it, all raised inside 18 in. Only a
  ramp shown deployed past the frame was read, so this was a Ground intake, which takes nothing from a
  FLOWER (0 of 36 drive-ins; 36 of 36 as a ramp).
  - **The rule.** At an intake edge, the outer roller rides an arm when what holds it, followed through
    contacts that would stop it swinging on an inner roller's shaft (within `ARM_PIVOT_MAX_IN`), never
    reaches a body running back past the pivot (`ARM_BEHIND_IN`). Contacts are counted per point: a point
    across the swing only when every face it is on is (`lazyContacts`' third number), so a plate lying
    flat on the frame beside it, which also touches the frame's edge faces at its own edge, slides.
    The RAMP is whatever else swings alone on that shaft without joining the roller's arm (the flower
    arms), with what `ridersOf` finds hanging from it (the rod and the wedge). No such part: no ramp. A
    roller on an arm alone is a drop-down intake.
  - ⚠️ **THE RAMP DOES NOT CARRY THE INTAKE** (owner, 2026-11-09: "The flower ramp is moving with the
    intake rollers. That should not happen."). The first version made both arm pairs the ramp, so the
    front roller and its arms swung down with it. The roller's arm (`IntakeArm.intake`) now stays with
    the robot: `findMoving` passes it to `ridersOf` as `fixed`, so the riders pass cannot hand it back
    to the ramp, and `planFolds` takes no rider whose bodies hold the ramp's own `axisBody` (the inner
    roller would have turned through the whole deploy angle with it). It is BIOBUZZ's own ramp intake: a
    frame on the sweeper's shaft, the rollers staying put.
  - **The group.** `role: 'ramp'`, `filePose: 'folded'`, `axisBody` the shaft (`planFolds` hinges on a
    named shaft before `hingeRod`), `deployDeg` until its lowest point is 0.4 in off the floor (the
    standard blade's `BB_RAMP_FLOOR_Z`; Offset: 61°, the wedge's bottom edge; under 10° is shown down
    already and is not read). No roller rides it.
  - **Not covered:** a saved robot keeps the intake it was read with (the build is read once); pick Ramp
    in Mechanisms, or import again. A saved robot also keeps its moving parts: Find in Moving parts and
    save again. The wedge is rigid with the arms (measured on Offset at ten angles through the swing: it
    passes in front of the intake's arms and roller, and none of its points is inside them). The deploy angle
    ignores a hard stop on the frame. `MOTION_FINDER` 10.
- **A single turret's launcher is on its ring** (`turretOnRing`, `measuredTurretRing`). The game
  turns an import's turret about its launcher placement (`turretLocal`); the stored mesh turns it
  about the ring it measured (`MotionPart.pivot`). Those must be one point. The placement goes onto
  the measured axis whenever that axis is new to the document (a turret found, its parts changed, a
  saved robot opened, which is what repairs a robot saved before the fix). A later drag is kept until
  the axis moves again. Height is never touched, and a double turret is left alone.
- ⚠️ **THE MOVING PARTS STEP** (2026-10-04, owner: "UI is very unintuitive"). Moving parts were the
  bottom of a long Mechanisms page, every row carried Pick parts / Reverse / Remove and two link
  menus, ten Add and Find buttons sat under them, and the preview tinted every part one colour. Now
  they are a step of their own (Model · Drivetrain · Mechanisms · Moving parts · Review). SELECTING
  a row is editing it: its parts tint blue, a click in the preview adds or takes out parts, and its
  settings open under it (turns the other way, the hinge or joint fields, Geared to, Rides on,
  Remove); hovering a row tints it without selecting. One "Add a moving part" menu replaces the Add
  buttons. Find moving parts looks again for every row still `found` and keeps the edited ones
  (`keepEditedMotion` moves their links; a wheel row the player edited keeps its corner). Each step's
  preview draws only what that step is about, with a legend under the cameras.
- **Picking** (the Moving parts step, a selected row): a click on a wheel takes what lies in its cylinder and
  turns with it (`wheelBodies`, at the clicked body's own radius); on a roller, flywheel or spinning
  part, its axle (`spinAxle`): bodies centred within 0.4 in of the line, as one run along it (0.4 in
  gaps: a part on the far side of the robot that shares the line is another shaft), a body bigger than
  a fastener ROUND about the axle or a hub under 0.7 in (a channel the shaft runs along is centred on
  it too, and has corners), no motor, and every small body lying wholly inside one of the turning
  parts' own cylinder (the screws through a gear, a gear's teeth when it is modelled tooth by tooth);
  a click on a motor's own part takes that part alone. On anything else, the smaller bodies inside its
  box (`mountedBodies`: a plate's hardware). Shift takes one body. A body is in one group at a time.
- **Fast on every triangle.** `BodyStats` keeps each body's vertex runs (`runStart`, `runIdx`), so a
  question about a few bodies reads their vertices only, in the model's own order (a fold's hinge comes
  out bit for bit as before). Seeds are ranked by size to 0.05 in, so the same seed leads at any
  triangle count. On the seven bots below the finders give the same groups at 250k and with every
  triangle (2.3–7.1 M), over the bodies both have, in 62–106 ms at 250k and 234–470 ms in full (Node,
  Ryzen 9 7950X); before, 380–1,075 ms at 250k and 30.2 s on the 7.1 M mecanum bot in full, the roller
  search a full pass over the model per seed.
- **A click** on any body of a found group, all 6,238 of them on the seven bots, takes nothing static
  but in 7 (a click on a mecanum's roller pin, an omni roller, a static bushing): a click on a small
  part is read off the round part it lies in or against (`leadOnAxle`). A click on a mecanum roller
  takes less than its wheel (its own axle is at 45°).

Measured 2026-10-04 with `scripts/robot-import/motion/` (below, "Proving it"): the editor's own
pipeline in Node on the vendors' STEP files, each body labelled with its STEP part name, checked group
for group against the real editor's draft (identical on all seven), pictures rendered offscreen, and
the real editor's Play frames diffed (only the wheels, rollers, gears and flywheels change). Before is
what the 2026-10-03 editor found (no STEP body ids; reproduced body for body), after is this code;
counts are bodies:

| starter bot (STEP, triangles) | before | after |
|---|---|---|
| goBILDA BIOBUZZ mecanum (3200-2627-0004, 7.1 M) | 4 wheels × 45; 6 "rollers": the intake gear with its 5203 motor (8 motor bodies), the Gecko roller, a motor end cap, 2 screws, 2 side rollers; flywheel with its motor (7) | 4 wheels × 46 (with shaft); intake gear 10 (gear, hub, output shaft, screws); Gecko roller 106; side rollers 29, 29; flywheel 58; no motor body |
| goBILDA BIOBUZZ 6WD (3200-2627-0003, 5.7 M) | 4 corner wheels (64, 65, 9, 9), the middle pair not found; gear with motor (8), an end cap, flywheel with motor (6) | 6 wheels (117, 117, 58 × 4); rollers 9, 106, 29, 29; flywheel 58 |
| goBILDA DECODE mecanum (3200-2526-0003, 6.2 M; no intake) | 10 "intake rollers" at the front: its drive axle, the upright drive motors' gearboxes and end caps (17 motor bodies); flywheel with its motor (6) | 4 wheels × 46; flywheel 111; no roller |
| REV DUO DECODE (2.3 M; no intake) | 4 corner wheels (29, 29, 4, 4), the middle grip wheels not found; a 14-body "roller"; flywheel 23 | 6 wheels (32, 32, 5, 5, 1,023, 1,025: the grip wheels' tread nubs); flywheel 1,375; no roller |
| AndyMark Robits BIOBUZZ, base and alt flower (4.6 M) | wheels 11, 15–16, 3, 3–4 (a 104 mm cylinder on 3-in wheels); 4 one- and two-body "rollers"; launcher gear with its NeveRest (4 motor bodies) | wheels 17, 17, 5, 5; the two intake shafts with their gears 203–204, 151–152; launcher gears 3, 10 |
| AndyMark Robits BIOBUZZ mecanum (5.3 M) | wheels 36 × 4; rollers 13, 12; launcher gear with its NeveRest (4) | wheels 38 × 4; rollers 197, 147; launcher gears 3, 10 |

The editor, rebuilt with this code, finds the same groups as the Node probe on all seven.

**2026-12-03: `MOTION_FINDER` 12 on the vendor starter bots.** The eight vendor files above, read at Full,
run through the editor's pipeline with the finder at `08d09364` and at `27cd4a35`, every spinning part
measured against its own true axis (the spin test), then imported, saved and read back in the built
editor offscreen. Groups are bodies per row.

| starter bot | groups before → after | changed |
|---|---|---|
| goBILDA BIOBUZZ mecanum (3200-2627-0004) | 10 → 10 | left side roller turns the other way |
| goBILDA BIOBUZZ (3200-2627-0003) | 14 → 14 | left side roller turns the other way |
| goBILDA DECODE mecanum (3200-2526-0003) | 5 → 5 | none |
| REV DUO DECODE | 7 → 7 | none |
| AndyMark Robits base, mecanum, alt flower | 10 → 10 each | none |
| goBILDA DECODE skid-steer (3200-2526-0001) | not read | the file is cut off, said so as before |

Same bodies, kinds, lines and radii everywhere; no turret. The side-roller change is the upright-roller
sense rule: the pair now counter-rotates, inner faces into the robot, on an unchanged line. Every wheel,
roller and flywheel lies within 0.023 in and 0.4° of its true axis at its ends, the same as before. The
saved robot's groups and stamps equal the headless result on all seven. No product code changed.
In a BIOBUZZ 3D Free drive with both saved goBILDA BIOBUZZ bots, read off the live nodes: while the intake
runs, both side rollers' inner faces move rearward (about 26 rad/s, the drawn cap), as do the front
roller's underside and the transfer roller's; driving forward, every wheel's contact point moves rearward
(Medium; Low draws wheels still, by design). Reverse was drawn as intake that day. Now an eject turns every
intake roller (standard hub, side rollers, an import's roller) the other way, read off the world in
`renderIntakeDir.ts` (`docs/area/biobuzz.md`); the same live read gives the underside and the inner faces
moving forward while ejecting. Standard wheels were drawn rolling backwards (the lowest rim point moved
about twice the robot's speed the wrong way, and strafe and spin did not turn them); they now roll off the
robot's velocity at the contact point (`renderWheelRoll.ts`), and an import's wheels do the same. Checked on
the live nodes for each drivetrain and for a saved six-wheel import.
- **Generic joints** (`JOINT_ROLES`), for a mechanism the named roles do not cover: `spin` turns
  continuously (turns a second), `swing` to an angle and back (an arm, a kicker; degrees), `slide`
  along a line and back (a lift, an extension; inches). Each is moved by one of the robot's signals
  (`MotionDrive`: intake, launcher, each shot as a pulse, ramp, driving speed, always), about or
  along a robot axis or a picked part's (`axis: 'part'`, `axisBody`: its round axle, a slide rail's
  long side), and a swing pivots on that part's axle or, without one, at its own end nearer the
  robot's middle. Any spinning or generic part can be GEARED to another (`follows`: its value times a
  ratio, a gear train, a belt, a cascade's second stage; a negative ratio on a parallel axle turns it
  the other way, above) and RIDE on another (`rideOn`: an arm on a
  slide). A chain or a gearing that comes back on itself is cut where it closes. Measured as
  `MotionPart` (`drive`, `amount` in turns a second, radians or inches, `follows` by part index) and
  stored with an `id` per node and `follow: { id, ratio }`; an older viewer reads a joint's role as
  unknown and draws it where it is. Removing a row renumbers what named the rows after it.
- **A hinged part the file shows DEPLOYED is measured FOLDED.** `planFolds` runs in the measurement's
  rotated frame before the box, hull and contacts: the hinge is level, square to the direction the
  part sits out from the robot, through its innermost point; it folds up until its far end is over
  the hinge (or by `foldDeg`). That is how a robot whose CAD has its ramp out fits the 18-in start.
  A spinning part whose box centre is inside the hinged part's box AND that touches it rides on it and
  folds with it.
  `toModelFrame` re-applies the folds at the same step, so the main thread rebuilds the worker's
  model frame bit for bit. Use the box centre, not the vertex mean, for "inside": a fanned cap puts
  half a cylinder's vertices on one rim point.
- **Saved folded.** The stored mesh is in the starting pose, so Save and Export rewrite a deployed
  hinge as `filePose: 'folded'` with the measured `deployDeg` (`motionAsStored`). A folded part's
  hinge is at its foot (the lowest band), which is where the deployed rule put it, so a reopened
  robot hinges in the same place (smoke: within 0.6 in).
- **Stored GLB.** Each moving part is a node at its pivot, its geometry relative to it, with
  `extras.dsim` (`StoredMotion`: role, unit axis, radius, deploy angle, wheel corner, and for a joint
  its id, drive, amount and follow); a rider is its carrier's child. A viewer that ignores it draws
  the starting pose. `readStoredMotion` validates every field, since a relayed mesh is another
  player's file.
- **Animated** in BIOBUZZ 3D by `poseImportMotion` (`renderImportedRobot.ts`), off the same state the
  standard parts read: a wheel at its contact patch's speed (mecanum through its 45° rollers, swerve
  along its pod), a roller while the intake runs, a flywheel at `flyRpm`, a turret at its yaw less its
  `face`, a
  ramp off `bbRampOut`, a generic joint off its drive (`jointLevel`; a swing eases over 0.3 s, a
  slide over 0.5 s), a geared part as its leader times the ratio. Drawn spin is capped at 26 rad/s,
  past which a spoked wheel strobes. The editor's preview has Play for the same, with fixed rates.
  At the `effects` level `minimal` (the Low preset) an import's wheels stand still, as the standard
  robot's do (`wheelSpin`, the setting's own "no wheel rotation"); a still wheel is at its rest pose, so on
  its axle. The turret, rollers, flywheels and joints are posed the same at every graphics level. A
  wheel's drawn turn agrees in sign with the mecanum contact speed on every frame whose speed kept its
  sign; a sampled disagreement is a reversal inside the sample's interval.
  ⚠️ A SLIDE never follows a part that turns without end (`importedMotionNodes`: "Relayed to a room").
- **A hood that tilts with the shot** (`hood.ts`, `MOTION_FINDER` 14, 2026-12-18, reworked after review
  2026-12-19). A turreted BIOBUZZ launcher solves its pitch per shot (`bbTurretPitch`); the renderer reads
  it off the robot it draws, so there is no sim change and no snapshot byte. Only a turreted import's hood
  moves; a fixed launcher's throws at one angle and stays still. `findHood` proves each piece, else no hood:
  1. **The hood**: the bodies the element rides (`shotAndHood`), grown through contact over the turret's
     parts. A face the hood slides on flat (contact that blocks no turn, `turnsFreely`) is a slide, not a
     fastening. A sheet (a face carried as a body, no thickness) holds nothing and is not grown through.
     Growth stops at a spinning part or a round part on a line parallel to the axle (a joint). Reaching a
     part the turret does not carry, or past three elements off the rim, means it is fastened: no hood.
  2. **The pivot**: a round part on a line parallel to the flywheel's axle (5°) that the hood is bored
     round. On the flywheel's own axle (a bearing on its shaft) that is proof enough; anywhere else a mount
     must be bored round the same line too. Two pins into one mount are standoffs: no hood.
  3. **The actuator**: a pinion beside the hood meshing a toothed sector of the hood's own material at
     the pinion's rim. The pinion turns at −(sector radius / pinion radius) times the hood. A pinion under
     0.15 in or a ratio over 20 is a screw head. No pinion, no hood.
  4. **The travel**: as far as the sector stays under the pinion, cut down where the hood, turned about
     the pivot in 0.5° steps, would pass INTO a part it does not carry (an edge of one through a triangle
     of the other, past 1e-4 in; touching is not a stop). Not where it comes near one: stopped at 0.01 in,
     an imported robot's hood moved under a degree in play, held by a thin body and by rings beside its
     pivot. Left out: the pin and its mount, parts round the pin's own line, the flywheel's row when
     the pin is on its axle, the pinion, the faces it slides on, bodies under 0.03 in thick, and a part
     the file already has passing into the hood (the CAD's own overlap; one that also reaches a face the
     hood slides on is a bolt through it, and there is no hood). Under 3° of travel all told, no hood.
     ⚠️ **A solid read by its faces is one solid here too** (2026-12-19, review). Its faces are bodies, and
     a flat face reads no thickness, so they were left out as sheets and a fixed solid read that way
     stopped nothing (an open-surface test does not tell a face from a sheet: on an imported robot nearly
     every body read open). The read's solid table (`ImportSetup.solids`, `MotionSearch.solids`) groups
     them: a solid with a body in the hood moves with it whole, any other is counted whole whatever its
     faces read (smoke "hood: a fixed solid read a body per face"). The line test uses the plain round
     fit, not `discAxle` (that one searches the part's shaft too: most of the hood's time on an imported
     robot), and the least distance is measured only for a trace.
  The file pose's pitch is the stored shot's (`readShot`); the ride only picks the hood's bodies.
  Drawn as `hoodTilt(info, hoodPitch(r, turret, info))` (`types.ts`, DOM-free): the turret's pitch less
  the file's shot, clamped, times the ratio for the pinion. A remote robot (`withTurret`/`lerpTurret`)
  and a replay frame go through the same function (smoke "hood draw:"). Measured on the imported
  robots: one has one, a hood on bearings on the flywheel's shaft driven by a servo pinion on a sector.
  The rest have none, each for a stated geometric reason: no pin, the hood held to its plate by two
  standoffs, fastened to a part the turret does not carry, or parts beside it that stop it inside 3°
  (a second robot built like the first: with open surfaces no longer left out, two parts beside its hood
  stop it inside 3°).
  ⚠️ **Carried where an older build cannot see it.** The setup keeps it as `ImportSetup.hood`, a field
  beside `motion`, never a row: an older `isMotionList` refuses a whole share file with an unknown role,
  and an older `readStoredMotion` moves an unknown drive on `intake`. The older `isImportSetup` does not
  look at extra fields and `coerceImportSetup` drops it; the stored mesh's node carries
  `extras.dsimHood`, never `dsim`, so an older viewer draws it as a plain node riding its turret. The
  smoke reads a share file with a hood through the reader alpha shipped before it
  (`scripts/robot-import/oldShareFile.ts`, frozen).
- **The turret row carries everything mounted on it** (`mountedPast`, `findTurret`, 2026-12-19). A body over
  the ring but past its reach was left behind: an imported robot's launcher side plates, which carry its
  flywheel and hood, stayed put while the turret turned, with every screw in them. Each such piece that
  touches the turret and nothing else outside it now rides it. No other regression robot's turret row
  changed. Smoke: 'launcher on a turret: a side plate mounted on the turret and reaching past its reach
  rides it; one also bolted to a part off the turret does not'.
- ⚠️ **A FIELD ROUND OF IMPORTED ROBOTS** (2026-12-19, `MOTION_FINDER` 15; a draft found by 14 is searched
  again on open). Each rule is about geometry or names, never one robot.
  - **The up axis and the floor.** A stray decides no axis and no floor (`strayParts`, `withoutFloating`,
    `detectUp`). A stray is small (under 10% of the robot's surface and plan box), at least 1 in clear of it,
    and does not stand over the robot's plan unless it is wholly under it. A lone body needs only the 0.5 in
    float gap. Clear parts' wheel-like discs keep them only if their floor contacts, with the robot's own,
    hold the robot's plan centre where the robot's alone do not: wheel pods clear of the chassis stay, two
    spare small wheels behind the robot do not. A deck drawn clear of the drive base is still the robot.
  - **A shaft that only carries gears is a transmission** (`transmissionShaft`): its shaft is its longest
    body no wider than a shaft, and sizes are read against that shaft's radius. Every other body is a gear
    (`isGear`, 0.75 in long or less, hub included) meshing another body, a gear's own web or hub (0.75 in long
    or less, along its face, no wider), or a collar, hub or bearing (0.75 in long or less,
    under 3 times the shaft's radius and under 0.35 in, a roller's least radius).
    Anything else is a roller, and the row stays. It is no feed row: it
    stays with the turret. A ribbed sleeve or an intake wheel row stays. Only feed rows are tested: an intake
    wheel row elsewhere can read the same (short wheels pressed into a tyre), so placement decides there.
    The lowest point must also look like wheels, or the prior axis is tried. A ground plate under the wheels
    (at most 1.5 in thick, its plan box holding the robot's, the wheels standing on its top within 0.1 in) is
    no floor contact and no size (`StandFloor.plate`). A file's read deletes it, mesh and hull, into the same
    `removed` the Delete button writes (`groundPlateOut`). The Parts block lists it as deleted and Restore
    brings it back. Bodies wholly below the floor that touch only the plate or each other go with it
    (`floorFixture`, touching within 0.02 in). A saved robot reopened is never touched. Other parts below the floor are only offered. A
    Detail change does not carry the plate (`EditorDoc.plateOut`, `handChoices`): the next read deletes it again, unless the player restored it (`plateKept`); a new file starts clean.
  - **A fold is the deployed part alone** (`findOverhang`). The 18 in lines come from the robot's own free
    bodies, less the strays. A body or CAD solid that crosses both lines is the frame: never past,
    never grown into. A solid counts by its box only when its bodies run unbroken along the axis. Where a
    plate crosses both lines, what is deployed reaches 0.5 in past its ends. A fold never takes a drive
    wheel row or the bodies on its axle (`wheelAxleBodies`). Rows count as drive wheels only when the wheels
    were found or placed, four in a rectangle (`driveWheelsKnown`): four contacts in no rectangle are what a
    file with no drive wheels stands on, and a fold there still carries the wheels on its arm.
  - **A part deployed at each end is two folds.** With the first found taken, the search looks once more.
  - **A plate drawn along its axis is no ball** (`dome`). A ball is as wide across its axis as its radius. A
    one-piece ramp past the front read as a held ball and was never folded.
  - **A fold turns on past upright** (`tuckAngle`). Stood straight up, what hangs below the hinge swings out.
    The fold turns on, up to a half turn, until nothing of it reaches past the rest of the robot or above
    18 in (0.1 in slack). If no angle does, it stays upright.
  - **A roller whose shaft runs through the fold's plates rides it** (`shaftThrough`, `planFolds`), clear of
    them or not, unless it sits at the fold's inner end, where the part swings. A drive wheel row never rides
    a fold, unless it was found at guessed spots (`MotionGroup.guessed`) and no wheels are placed. Motion
    saved by an older finder (`motionFinder` under `MOTION_FINDER`) has no flag and reads as guessed. How the
    wheels were set decides, not how many corner rows were found.
  - **A turret ring can stand over the flywheels** (`ringOverExit`): a driven ring over the shot's exit, its
    bore radius at least half the element's diameter. A bare bearing there stays fixed.
  - **What rests on the ring is the ring's piece** (`restingOn`): a body whose bottom is within 0.1 in of
    the ring's top, centred over the ring, whether or not they touch. Not one the frame also holds up: a frame
    part under it, clear of the ring. A hard stop or limit switch touching it from the side or above does not.
  - **The ring's gears mesh about the turret's axis** (`turretAxis`), not the ring's box. A sector gear's
    box is off its axis. Their ratio is whole tooth counts when a standard module gives them.
  - **Gears.** A gear on a wheel's hub is measured against the tyre's reach, not the centred bodies' (mecanum
    side plates stop short of the rollers). It is fitted about its own centre. A pinion may be 0.15 in from
    its axle if it is a gear (`isGear`): at least 8 whole teeth evenly spaced round its outline, read off
    its side walls, as deep as that many teeth are (4.5 / (N + 2) of its radius, within 0.5 to 1.4 of
    it). A round, domed or hex head has none; a finned wheel's fins are too deep. A meshed pair's
    ratio is its whole tooth counts' on the standard module with the least error, the follower within half a
    tooth (`toothRatio`). A pair placed off its centres takes the ratio of the same two gears elsewhere whose
    counts read most whole.
  - **Six wheels in two lines of three are a tank** (`sixWheelTank`). The editor sets it over the default only
    (`driveFromSearch`, which also sets the named motor and the gear ratio), never on a saved robot.
  - **Stacked cartridges count by copies.** A number's cartridge parts make runs along the motor's line. In
    each run every part comes once per cartridge, so the count is the fewest copies of any one part (copies:
    the same length along the line and reach across it, grouped names or suffixed). Two 3:1 stacked are 9:1.
    Counts that are no whole multiple of it give no cartridges. Spans cannot separate them: a cartridge's
    widest parts are its end plates, and its ring reaches into the next cartridge.
  - **A servo's train to the hood is no feed roller.** `findHood` runs before the feed search; a feed row
    holding a hood body or a gear it drives is dropped (`withoutHoodDrive`).
  - **A wheel stands where its lowest point is** (`wheelGround`), even a little off the floor: its plates are
    measured from there. Two of a robot's four mecanums got no row.
  Smoke: the blocks 'THE UP AXIS AND THE FLOOR WITH A FLOOR PLATE', 'A FOLD IS THE DEPLOYED PART ALONE',
  'A TURRET RING OVER THE FLYWHEELS', 'A PLATE DRAWN ALONG ITS AXIS IS NO BALL', and the 'drive gears:'
  and 'drive motor:' checks.
- **2026-12-20, two more real team assemblies** (`MOTION_FINDER` 16). Two owner reports, both general, a second turret, and a size tolerance:
  - **A turret throws where its hood sends the element** ("The shooter points the other direction"). The 3D
    scene guessed a turret's facing from the side its flywheel stands off the pivot (`turretFace`). A wheel
    behind the ring that throws forward over it was drawn backwards. The finder now reads the shot off the
    hood (`readShot`) and stores it on the turret row as `face`: degrees in plan from the way the largest
    flywheel on that turret (the turret nearest it) stands off the axis, so it turns with the model
    (`turretThrow`). `deriveMotion` makes it a model-frame angle (`MotionPart.face`); the bake writes it to
    the stored turret as `StoredMotion.face` (radians, robot plan, from the front). The scene draws by it and
    guesses only when it is absent (a mesh baked before). No flywheel on the turret, one within 0.25 in of the
    axis, or a shot whose plan part is under 0.2 (`turretThrows`, within about 12° of straight up): no face.
    That last limit is measured, not a guess: on real robots whose shots read near vertical, the plan
    direction did not always agree with the stand-off, while the guess matched the drawn truth on every one,
    so none of them stores a face.
    No share-format bump: an older viewer drops the field and guesses as before.
  - **A ramp stood up on a pair of pivots** ("The ramp is just not detected"). Two arms on mirrored round
    outputs low at an intake edge (a servo hub each side), joined at their tips, stowed upright inside 18 in.
    `findOverhang` sees only a deployed part and `findIntakeArm` only a roller's shaft. `findStowedArm` reads
    it: a mirrored pair of hub-sized rounds (0.25 to 1.25 in radius: a hub, horn or bearing, not a screw) in
    the robot's lower half, off any wheel row's axle; the part standing alone round their axle from what is
    fastened outboard of each pivot (what turns it, holding the axle inboard, is the robot); one piece joined
    across the robot (an arm each side with nothing between is not it) of at most 40 bodies, what rides it
    included (`STOWED_MAX_BODIES`: past that it is a mechanism, not an arm); standing taller above the axle
    than the axle is above the floor and taller than it reaches out, so it reaches the floor swung out. File
    pose folded, hinged on the pivot body, deploying until its lowest point is 0.4 in off the floor. The
    lower-half rule is implied by that reach test and only skips a pair before any contact is read.
    The pivots may be the intake roller's own (a ramp's arms often turn on the roller's hub): the edge's
    roller bodies are not excluded from the search, and the ramp row gives them back to their roller row.
    The BUILD READ takes it (`readBuild`): a stowed pair at the intake's edge makes the found intake a ramp
    intake on that edge, as a deployed ramp does, so a new import arrives with the ramp kind, and the motion
    search (which looks for it only on a ramp intake) gives the `ramp` row. A build read never replaces what
    the player picked (`buildFromCad` runs only on a draft with no build read yet, or a re-read after the
    model turned). Side pods, belts, drive shafts and wheel rollers on mirrored axles are left alone.
    Cost: each contact is read once per body pair (counted only as far as the swing test needs), re-read for
    direction per axle line, and kept with the parts for the next read; each pivot's part is flooded once,
    after a box-only reach test. It adds up to about 2 s to a build read on a robot with many small round
    parts low at its intake ends, less elsewhere.
  - **Two turrets.** `readLauncher` reads a second launcher: another flywheel disc with its own hood
    (`readShot`) over a ring of its own, that ring's centre clear of the first ring by both radii and 0.5 in,
    so two gears meshed to turn one turret stay one; on the robot (not in a group drawn apart from it: a spare
    turret beside the robot is not a second); not carried by the first turret (a second hooded wheel on the
    first turret's deck is one turret with two heads) (`CadBuild.launcher.second`). Whether a drive turns the
    second ring is not asked: `ringDriven` reads a gear on the ring's axis meshed with one on another upright
    axle, and a turret can be turned by a drive that test does not read, so a fixed launcher over a round
    plate still reads as a turret, as the first ring always has.
    The build becomes a Double turret: the first is the POLLEN turret at the cell it stands toward from the
    other, the second at that cell's partner, and the handles sit on the rings (`shooter`, `shooter2`). The
    finder looks for the second turret only when the build is a Double turret (`MotionSearch.twin`), so an
    older draft searched again with its build kept, or a build switched back to Turret, gets one turret row;
    and a second head whose ring the first turret took gets no row. Switching the launcher between Turret and
    Double turret in Mechanisms searches the launcher's rows again with the new count (`launcherSwitch`): the
    launcher's found rows go (from the first turret or flywheel found on, every found row but a wheel, ramp,
    fold or slide: the finder lays the launcher out after the wheels and intake rollers, with the feed and
    stage rollers and belts it read from it) and every turret row, edited or not, go; other rows the player edited and every other row stay, and only the
    launcher's rows of the new search are added (`withLauncherRows`), on the same undo step as the switch. Build and rows always agree on the count.
    The turret search runs per turret in build order, each from the bodies the one before left, so no body
    rides two; each row carries what rests on its own race, its own feed rollers, and its own `face` off its
    own hood. The 3D scene turns the rows in order with `shooter` and `shooter2`. A third ring is left on the
    frame: a build holds two turrets at most. The hood read (`ImportSetup.hood`) is still one.
  - **Up to a quarter inch over 18 in is saved** (owner's decision, every game, `ROBOT_TOL_IN`). A side over
    18 in by no more than 0.25 in (shown as 18.1 or 18.2 in) saves: Review shows a note instead of the block
    ("18.1 in long. It drives as 18 in.", sides named long, wide, tall), the Model step's size chip says
    "Drives as 18 in", and `buildDescriptor` clips the footprint and its bands to 18 in about the middle of
    each long side, on the grid (decided on the measured size, as the gate is: the hull snapped to 1/64 in
    can read 18.25 for a side measured 18.249), so the room's `coerceImported` finds it inside the cube and never rescales
    it. The 3D mesh is not scaled, so it may overlap a neighbour by up to that quarter inch. `findOverhang`
    offers a fold only past the tolerance, so a tolerated robot gets no fold-to-fit row. Past it nothing
    changed: the same block, line and Fix, and the footprint scaled to 18 in as before. A robot saved before
    is unchanged: the room code did not move.
  - **A fixed part past the tolerance is not folded.** With each turret carrying what rests on its own race, a
    robot modelled a little past 18.25 in may have no part left that `findOverhang` folds, and Review blocks
    the save with the oversize line and its Fix. That is right: the part that sets the length is fastened
    along its whole face, not hung on a pivot. No rule separates such a part from a real fold by its fastening
    alone (the fasteners round a real fold range from one to dozens), so none was added; leaving the part out
    of the footprint clears the block.
  Smoke: 'turret face:', 'importer turret: ...', 'importer twin turret: ...', 'importer ramp: ...' and
  'importer size: ...'.
- **Stated limits (2026-12-18), left static on purpose.** A servo arm whose job the geometry cannot tell (beside the intake, outside
  its mouth and the element's path) has no signal that truthfully drives it; it stays still
  rather than move on `intake` or `fire`. A belt that stops short of its pulley in the CAD is not
  closed by a tolerance: the one measured stops many belt pitches short, partly off the pulley's
  plane, far past any gap a real belt leaves.

### Editing moving parts by hand (Phase 1, 2026-12-20, with its two review rounds)

The Moving parts step is the player's way to correct what the finder read. Logic in `ui/motionList.ts`
(DOM-free); `MotionPanel.tsx` draws it and `ImportEditor.tsx` calls it. Smoke: 'import moving list:'.
- **Groups.** Rows show under Drive · Intake · Launcher · Other (`sectionOf`, `motionSections`), in storage
  order. A wheel is Drive, a roller or ramp Intake, a flywheel or turret Launcher; a part with no group of its
  own takes the group of what it is geared to, else what it rides, else Other. A roller geared to or riding a
  launcher part is Launcher. Every group folds from its header, which shows its count; Drive starts folded, and
  a group holding the open row cannot fold. Each group's **Add** button opens a menu of its kinds (`addKinds`);
  the same width in every group, opening above itself when there is no room under it. Arrow keys move in the
  menu only; Enter or Space adds one row; Escape closes it and focus returns to the button.
- **Click to select.** Outside a pick mode a part clicked in the 3D view opens its row and scrolls it into
  view; a turret, or its shot arrow, opens its Shot entry (`PreviewState.selectable`, `shotAt`). When Undo,
  Redo, Find moving parts or a launcher switch changes other rows, the open row and the open Shot follow their
  PARTS (an edit of the open row alone, a pick included, keeps it open; `followRow`: the row of the same kind sharing most of its bodies, its own index on a tie), so two rows
  of one kind that swap parts swap with them; a row with no parts yet, or emptied by a pick, keeps its index
  while that row is still of its kind; otherwise it closes.
- **One part runs.** Selecting a row loops that part alone (and what is geared to it or rides it) with its
  axle, hinge or rail drawn as a thin line through its pivot (`PreviewState.focus`). The loop RESTS while the
  pointer is over the view, so a click picks a part where it is drawn; the tints are hidden while the part is
  out of its start pose, and the legend then names only the line. Under prefers-reduced-motion nothing loops:
  hinged, swing and slide rows get Start/End.
- **Hide what is in the way.** While picking parts or a hinge pin, Hide parts then a click (or Alt-click)
  hides the clicked part and what is solid with it; Show all brings them back and hands focus to Hide parts.
  Hidden parts are editor state, not an edit: never undone, never saved, cleared when picking ends
  (`PreviewState.hidden`), and kept with the model they were hidden on (`HiddenParts`, `hiddenOn`); a Detail
  change carries them to the new read by position like the setup (`mapBodies`). Isolate ends with the read.
- **The shot.** A Shot entry follows each turret row; a fixed launcher with a facing gets one first in
  Launcher. Shoots (Front/Left/Back/Right, exactly 0, 90, 180, −90), Angle (the arrow keys step 15°, a
  typed angle is kept to the whole degree; shown to 0.1°, −179.9 to 180, never −180) and Flip (+180°). A turret's turn is `MotionGroup.aimDeg`, degrees from the way it throws AS
  FOUND: its row's `face` when there is one, else `turretGuessFace`, else the front. ONE rule for the guess:
  `turretFace.ts` (`turretFaceFromWheel`, from a pivot to the largest flywheel on the turret), which the
  editor's `turretGuessFace` and the 3D scene's fallback (`renderImported`, for a robot baked before the guess
  was stored) both call. The editor passes the turret's ring pivot, the scene the turret node's place, which
  `turretOnRing` sets on the ring: the two agree while the launcher sits on its ring. `deriveMotion` now
  stores the guess as `MotionPart.face`, so a robot baked from here on draws the editor's own answer.
  With `aimDeg` set the face is found + aim. Aims are kept to 1e-6°, so a Flip and a Flip back are exact and
  a turn of 0 is no `aimDeg` at all. `MotionPart.throwDir` is the found way, editor only and never baked.
  A Shot edit is an OVERLAY (`setAim`): the row stays `found`. A launcher switch and Find moving parts land
  through `carryAims(rows, rememberAims(memo, rows))`. The memory is by turret PARTS (`TurretAim`): a found
  turret takes the turn of the remembered turret sharing most of its bodies, so each turn returns to the
  turret it was set on, also when Double → Turret leaves the second turret rather than the first. Each Shot press is its own undo step (`SHOT_EDIT` has no
  coalescing key). A fixed launcher's Shot writes `mech.shooterYawDeg`, the field Mechanisms' Facing edits.
  `shotArrows` counts only turret rows with parts, as the bake assigns heads. In 2D a turret is drawn by the
  sim's aim, so its Flip shows in the 3D match and in the editor's arrows; a fixed launcher's shot moves the
  sim's shot, 2D and 3D alike.
- **Add a ramp.** BIOBUZZ always offers Ramp under Intake. On a build whose intake is not a ramp, the row
  and the builder's own intake patch (`rampIntakePatch`, written as `Builder.send` writes it, feed and sorter
  kept) land on ONE undo step (`addMotionRow` + `withMotionAdded`); the status says "Intake: Deployable ramp".
  The 2D ramp keeps the game's standard length. Parts are picked by clicking them; Pick hinge pin sets only
  `axisBody` (`pickHingePin`; `planFolds` hinges on that body's box centre); travel is Folds up by / Deploys by.
- **Rides on** lists every other row with parts but a wheel or a flywheel, none that already rides it
  (`rideCarriers`). `planFolds` adds a row whose `rideOn` is the fold, and what rides that row, to the fold's
  riders; a row on another fold is in that fold's plan only, wherever it sits; a hinged row on a fold keeps
  its own fold. `foldKey` carries `rideOn` so it re-plans.
- **Data.** `MotionGroup.edited` means the row differs from what was found: `editRow` keeps the found values
  of the changed fields in `foundAs`, and a row changed back is `found` again with no `edited` or `foundAs`
  (a row saved before `foundAs` stays edited). Removing a row renumbers the row links inside `foundAs` as
  well as the row's own (`removeMotionRow`), then compares again. `MotionGroup.aimDeg`. All optional, checked
  by `isMotionList` (a `foundAs` holds only row fields, each `null` or a value the row itself could hold),
  ignored by an older reader (the baked face still carries the turn). No share-version, `MOTION_FINDER` or
  sim change.
- **Typed numbers.** A `NumberField`'s arrow keys move by `step`; a typed value rounds to `snap`, which
  defaults to `step` (the wheel fields at 1/16 in rely on that) (`numberCommit.ts`). Moving parts: Folds up
  by, Deploys by, Swings by and Angle keep whole degrees (arrows 5° or 15°); Speed, Slides by and Ratio keep
  0.01 (arrows 0.5, 0.25, 0.05). Elsewhere: the external and tank ratios keep 0.01 (arrows 0.05), the fixed
  launcher's Facing whole degrees (arrows 15°). Placement (0.25 in), weight (0.1 lb), free speed (1 rpm),
  wheel diameter (0.5 mm), the tune fields and the wheel fields still snap to their step.
- **Narrow window.** On the Moving parts step below 860px the column is a flex column (a grid item cannot
  stick past its row) and the preview sticks under the app bar (`--ds-bar-h`); its view buttons and legend
  sit over the canvas, and every control in the list carries `scroll-margin-top: var(--ri-stuck)`, so Tab
  focus and scroll-into-view stop under the preview.
- **Probe hooks.** `__dsimImportProbe` (ImportEditor) and `__dsimPreviewProbe` (the preview canvas) exist only
  under `import.meta.env.DEV`, for `cadfieldprobe.cjs --phases edit`; a production build has neither (grep `dist`).

### Trusting the list (Phase 2, 2026-12-20)

Logic in `ui/motionEdits.ts` (DOM-free); the panel draws it, the editor applies each result as ONE undo step
(`setTrust`, `withMotionAdded`). Smoke: 'import moving trust:'.
- **Tags.** Every row's line ends with one tag (`rowTag`): `found` as found, `edited` when it differs from what
  was found (its fields, or a turret's `aimDeg`), `added` for a row the player made. An edited row has Reset
  (`resetMotion`): every field back from `foundAs`, no turn, `found`; parts it takes back leave the row holding
  them and are no longer still.
- **Removed stays removed.** Remove on a found row keeps it in `ImportSetup.removedRows` (`removeRow`): the row as
  it was, its name in the list (`label`, so it never takes a live row's), its place in the list as found (`at`:
  live and removed rows together), and its links both ways BY PARTS (an index goes stale). A removed added row
  just goes. Saved with the robot.
- **Every search lands through `landSearch`** (Find moving parts, a launcher switch, an older draft's re-search):
  a removed row is searched for as usual, and the row found again goes back into its record (place, links, and
  for a row removed as found its fields), so what rides it or is geared to it is still found and stays live. ⚠️
  Passing removed rows to the finder as still parts (the first build) lost those riders for good: remove a turret,
  switch to Double, and its spin rows were in no list. A launcher switch also starts the launcher's rows where a
  removed found turret or flywheel sat (`launcherSwitch(..., removedRows)`): a rider that lost its link can sit
  before any flywheel, and kept as a non-launcher row it changed the search (3 bodies short on a real robot).
  Parts taken out of a found row by a click go back to the live row they were found in, else to
  `ImportSetup.notMoving` (`pickParts`), and reach every search as `MotionSearch.still` (`searchStill`), which no
  finder may take. Records match found rows by the parts they were found with (`foundAs.bodies`), in record order
  (a global most-shared-first rule was tried; no scene in 200,000 long random sequences needed it, so it went); a record not matched whose parts a matched one holds (both turrets of a Double removed, then Single) loses
  them, and one left with none is folded into it.
  ⚠️ **A launcher switch never rewrites what was removed under another launcher** (ROUND D, `RemovedRow.under`,
  `forLauncher`). The two halves of a Double and the one turret of a Single are the same parts, so a removed half
  takes the Single's row, and the way back chose the half with more parts in common: the other one. The record as
  removed is kept with the number of turrets it was removed under (`FoundAsk.turrets`, `turretsOf`), nested once and
  only while the list in use is for another number, and is the record again when a list for that number lands. Halves
  folded into one row are both kept. `underAt` carries it to another Detail, `deleteBodies` takes a deleted part out,
  and both share readers take it (the frozen one ignores it).
  ⚠️ **One cleaning for a record and its copies** (ROUND F, `cleanRecords`: no link list without a part, no copy whose
  row has none). It ran on the record only: a copy kept an empty link once a rider's part was deleted or not at the
  other Detail, the export was refused as damaged and a saved robot reopened without its removed rows. Whatever takes
  parts out of a record ends in it (`tidyEdits`, `deleteBodies`, `carrySetup`), and a link Restore gives to a record
  goes to its copy too (`withCopy`). A new rule for records goes in there. A setup the editor can reach passes both
  share readers: the smoke models ask that after every step, with ridden rows removed and linked parts deleted.
- **The list as found** (`ImportSetup.foundMotion`: rows in `canonRow` order, and the BIOBUZZ intake): what a
  search with NO edits finds for the current build. Every search lands through `edits.land`, and the editor runs
  the same search a second time without `have` and `still` when there are edits (`searchFound`; with none it is one
  search). Find moving parts and the older-draft re-search replace it; a launcher switch replaces it with the new
  count's (a failed second search leaves none). An intake picked on Mechanisms is written into it, so Clear keeps
  it. Clear edits (`edits.clear`) sets the rows to it, no removed row, nothing still, and that intake: exact for
  any history, nothing worked back. With none (a robot saved before 2026-12-20, a share file from a build before,
  a draft before its next search, or a launcher switch whose second search failed) Clear works back from the
  edits (`clearEdits`), as before.
- **The normalising pass** (`tidyEdits`) ends every edit (`edits.remove`, `restore`, `reset`, `pick`, `kind`,
  `set`, `land`; the editor calls only these, and Delete parts runs it too). After it: every body of the list as
  found (without one, every body a row was found with) is in a live row, a removed row or the still list (one in
  none goes back to the live row found with it, else it is set still); no body is in two live rows (it stays in
  the row found with it, else the first); no link names a row that is not there, and no removed row keeps an
  empty link. Idempotent. A removed row's part picked into a live row is in both, by design.
- **Guaranteed, and tested so** (smoke: 400 seeded random sequences; out of smoke 200,000 long ones, 12 to 35
  steps with three launcher switches and picks into and out of turrets): after every step (a) the pass's coverage
  and one-live-row rules hold, (c) the setup passes the share reader and reads back the same, the pass changes
  nothing run again, and (b) Clear gives the list as found byte for byte.
- **Restore** (`restoreRow`) puts a row back at its place in the list as found, links set again to the rows holding
  most of those parts, and the rows that pointed at it point at it again; a link to a row still removed is handed
  to that row's record. So removing any set of rows and restoring them in ANY order gives the found list byte for
  byte (smoke). Parts another row holds now stay there: the row comes back `edited` with its parts in `foundAs`,
  and Reset takes them back. A Reset gives the parts the row gives up back to the live row whose `foundAs` holds
  them, else they stay in a removed record, else they are set still (`release`). Links are kept by the linked row's
  parts AS FOUND (`foundAs?.bodies ?? bodies`), never an empty list (a link to a row with none is not kept): its
  current parts can be empty or another row's, and an empty list is a file every reader refuses. Rows keep one key
  order (`canonRow`), so a reset or restored row equals the found row
  byte for byte. Focus moves to the restored row; after Remove to the next row of its group (or its Add), after
  Reset it stays on the row. Not moving restores the still parts.
- **Caps.** At most `REMOVED_ROWS_MAX` (256) removed rows; past it Remove does nothing and the panel says so. The
  share reader takes exactly that many (and places up to 4x), so the cap never makes the reader refuse an export;
  (c) above checks the rest.
- **Ramps.** A row made a Ramp by Kind remembers the intake it replaced (`rampFrom`); while any ramp row is live the
  intake stays a ramp (`rampBack` is null), and Restore of a ramp row with `rampFrom` makes the intake a ramp again
  in the same undo step (`rampOnRestore`). Found on a hinge pin or axle always clears a picked part and stops
  picking.
- **A Detail change carries them** by position (`carryDetail`, "A Detail change keeps the player's work" below).
- **All settings** (on every row, open state remembered for the session): Kind (not on a wheel or a turret), the axle or pivot, Moved by,
  the travel, Geared to, Rides on. Lists are `PickMenu`s, not selects: arrows move the highlight only, Enter,
  Space or a click commits, Escape closes and focus returns to the button.
- **Kind** (`changeKind`): parts and what still applies kept (`applies`: hinge fields only on a hinge, `drive` on
  a joint, `amount` only within the same kind, gearing on what can be geared, a turret's face and turn only on a
  turret, Flip only about the same kind of axle). Never to or from a wheel (its corner is the drive's) or a turret
  (the launcher on Mechanisms decides it). A Ramp on a BIOBUZZ build without a ramp intake makes it one in the same
  step and remembers the intake before (`rampFrom`, a mark like `found`, never compared); when the last such ramp is
  reset, cleared, removed or changed to another kind, the intake goes back (`rampBack`), unless the player changed
  it on Mechanisms since. Add > Ramp does the same.
- **The axle on every kind** (`axlePatch`): a joint turns about or slides along the picked part (`axis: 'part'`);
  a roller, flywheel or spinning part turns on the picked part's own axle (`fitRound` of that body in
  `deriveMotion`), a turret pivots on its picked bearing's centre in plan, a hinge on its pin. Found puts the
  found axle back; a hinge's pin has the same Found / A part pair. Flip (`MotionGroup.flip`) on a hinge swings it
  the other way about the same hinge (`planFolds`, axis `ẑ×u` negated); for a part the file shows folded this is
  what Flip did in b4d788c6 (it negated the hinge's axis after planning).
- **Isolate** shows only the open row's parts (With its carrier: what it rides on, down the chain;
  `isolateHidden`). View state only, cleared with Hide parts. Show all clears both.
- **Clear edits** asks first, then sets the list as found as one undo step (above). It does not touch the fixed
  launcher's facing or the hood. Restore on Not moving puts each part back in the row it was found in; one with
  none stays still (the pass).
- **Save on another step when only Review's checks block** goes to Review, where they are listed (`leaveGate`
  `review`; title "Fix the checks on Review first."). It used to be disabled with "Fix the checks above first." as
  a tooltip on Moving parts, so Save did nothing visible: one turret row restored on a Double build is one such
  block.
- **Data.** `ImportSetup.removedRows` (`RemovedRow`) and `notMoving`, optional, checked by `isRemovedRows` and
  `isBodyList`; `MotionGroup.rampFrom`, optional, which an older build's row reader takes. An older build drops both (its setup reader is closed); `scripts/robot-import/shareFile1220.ts`
  is that reader, frozen, and the smoke reads a new robot through it. No share-version, `MOTION_FINDER` or sim change.
  `ImportSetup.foundMotion` (`FoundMotion`), optional, checked by `isFoundMotion`, saved with the draft and the
  robot and carried in the share file; the frozen reader ignores it (its setup reader names its fields), so an older
  build reads such a robot and clears the old way. Size: the same as the rows it copies, tens of KB on a
  typical imported robot and a few hundred at most.
- **A launcher switch reads every turret again**, edited or not (one count's turret is not the other's): a part the
  player put in one goes back to the row found with it, else still (the pass). Before, an edited turret was kept,
  blocked the new count's turret rows, and could leave their parts in no row.
- **Next.** Phase 3 and Phase 4 (below).

### Names, the parts list, the hood, two-point axles, the exit point (Phase 3, 2026-12-21)

⚠️ **NAMES FROM THE PLAYER'S FILE STAY ON THE DEVICE.** A part, product or motor name read from a CAD file is the
team's own. They are kept ON THIS DEVICE for the parts list: the draft's model (`PreparedModel.partNames`) and the
saved robot's `LibraryRobot.partNames`, stored beside its record under its own key (`library.ts`, `NAMES`), never in
the record, so nothing that reads records meets them. They are never in a share file, anything sent to a room, the
stored or baked mesh, logs or error reports. The bake names every node and mesh `part_<i>` and every material
`colour_<i>` by its index (`safePartName`, `storedGlb.ts`); `glbNames.ts` (`anonymiseGlb`) renames every node, mesh
and material by its index whatever it is called (a name that only looks generic is not trusted), drops every `uri`,
keeps only DSIM's own extensions (meshopt, quantization) and its own extras (`dsim`, `dsimHood`), and leaves an
absent name absent. It is idempotent, and moving parts are found through `extras.dsim`, never a name. It runs at each
boundary, whatever the stored record holds: the share writer, the room sender (`importVisualsClient` `startUpload`,
every mesh copy), a share file added to the library, and the library itself, which rewrites a mesh stored before
2026-12-21 the first time it is read.
⚠️ **A ROBOT SAVED BEFORE 2026-12-21 KEEPS ITS PART NAMES, ON THE DEVICE.** Its names were in its stored mesh's node
names. On its first read, when it has no `partNames` key yet, `oldPartNames.ts` reads them off the old nodes (each
node's `_BODY` ids, decoded with the engine's meshopt decoder through `loadImporterEngine`, the one door into
`engine/`) and the library stores them under that local key, in the same transaction as the rewritten mesh,
so its Parts list keeps them. ⚠️ **A SAVE MADE MEANWHILE WINS.** The rewrite reads in one transaction and writes in
another, so the write re-reads the record and the file and puts the clean mesh (and the names) only if neither
changed; else it leaves the store alone and hands back the clean copy. Without that check a Save landing during a
first read was overwritten by the old mesh. Smoke: 'import old record:', a fake IndexedDB that lands a Save between
the read and the write. The robot's name defaults to the file's name: the player sees it and can change it before
saving, and it travels like any robot name. A name the player TYPES for a row travels in the share file only (a room
carries no row name: the descriptor and the stored mesh's moving parts hold none); every reader cleans it
(`rowNames.ts` `cleanRowName`: control and direction-override characters out, at most 32): the editor's own
`rowName`, the share reader, and `coerceImportSetup` on the rows, the rows as found and the removed rows. Smoke:
'import names:' and 'import names by index:', searching the bytes of every output for a marker; a scratch run of a
marker file read in pieces and on the main thread found none in the share file, room frames or stored meshes, and
the motor names stayed in the local draft.

Logic in `ui/partsModel.ts`, `ui/motionEdits.ts` and `ui/motionList.ts` (DOM-free); `ui/PartsList.tsx` draws the
list. Smoke: 'import phase 3:', and the seeded random test runs every new edit with the Phase 2 guarantees. Every
search's rows land in `canonRow` order, so the list as read equals the list Clear edits gives, byte for byte.
- **The parts list** (Parts list, on every open row, the hood, and the Shot entry while picking the exit point):
  every part by the name the STEP file gives it (`meshNames`: the mesh's own name, else the assembly holding it,
  never the whole file's top assembly, a solid read again in pieces by the solid's; several parts with one name are
  numbered "Name (2)", never onto a name already taken), else `Part n`. Each name is at most 80 characters with no
  control or direction-override character (`partNameOf`). A filter keeps names holding every word typed. Each part shows In / Out / Hidden for what is being picked. Space or Enter
  (or a click) on a part goes through the SAME handler as a Shift-click in the view (`onPickBody(b, true)`), so it
  picks a row's part, a hinge pin or axle, either point of a two-point axle, a hood part or pin, or the exit point,
  whatever the view would. Enter in the filter moves focus to the list and picks nothing. The active part is tinted
  in the view. ⚠️ Only the rows in view are drawn: fixed 28 px
  rows, the window is a division (`partsWindow`, 4 rows either side), so the list costs the same at 10 parts or
  tens of thousands; the filter is one pass over the names per keystroke. Escape closes it and focus goes back to
  its button; opening it scrolls the whole list into view.
- **A row's name** (`MotionGroup.name`, at most `ROW_NAME_MAX` = 32 characters, stored as typed, cleaned as read;
  blank is none):
  shown in the list, Geared to and Rides on, Removed, and undo labels (`rename the …`). The generated names number
  among the unnamed rows only. Found rows keep the found name in `foundAs` like any field, so Reset takes it back.
- **Fields newer than the frozen reader stay out of its way.** It refuses a row whose `foundAs` names a field it
  does not know, so a stored setup (the library and the share file, `setupAsStored`) keeps the found `name` and
  `axisLine` in `foundAsMore`, and `coerceImportSetup` puts them back (`rowsAsRead`). A row's own `name`,
  `axisLine` and a fold's `drive` are fields its row reader passes. ⚠️ Without this, renaming a found row made the
  robot unreadable by the build before.
- **An axle through two parts** (`MotionGroup.axisLine`, two body ids; Two points under the axle or About): the
  line through the two parts' box centres (`axleLine`), for spinning parts and the joints. A click takes the part's
  centre, not the point hit, so it is body ids: frame-free, kept through Units, Up, a turn and Save with no
  conversion. Found clears it; a part deleted from under it puts the found axle back (`pruneMotion`). Drawn as the
  usual thin axle line.
- **The hood** is a row like the others: its parts (a turret's, or one no other moving part holds; never its last out), its pin (Found or a
  picked part), Tilts from / to, Flip (reverses the tilt), Reset (to the found hood), Remove. `ImportSetup.hood`
  edits drop `found`; the found hood is kept in `foundMotion.hood`, so Reset and Clear edits put it back. A search
  keeps an edited hood while there is a turret (`landHood`); with no turret row the pass drops the hood. ⚠️ It does
  not keep the hood's parts to the turret rows': a found hood holds parts no turret row does, and the first build of
  that rule cut an imported robot's hood down on its first edit.
  The bake writes the hood node from the edited setup (`deriveHood` → `storedSceneOf`), which is what the 3D view
  tilts with the shot. ⚠️ The editor's measurer (`measureSession.ts`) keys its kept moving parts on `setup.hood` too,
  and keeps the hood with them: keyed on the rows alone, a hood edited by hand saved the range first measured.
- **The exit point** (Shot entry, Pick, then a part): a fixed launcher's placement (`mech.shooter`) moves to the
  part's centre; a turret's takes the centre's height only, as it turns about its ring (`exitPatch`). It follows
  everywhere `mech.shooter` already goes: the Shot arrow, the sim's launch point (`mechModelToRobot` →
  `importedMech`), the 2D fixed-launcher lip. It is a Mechanisms placement, one undo step. What it was before the
  first move on this step is kept beside the list as found (`FoundMotion.exit`: was and set, MODEL frame, moved by
  `followFrame`, dropped on a frame turn, never stored or shared, `setupAsStored`), and Clear edits puts it back
  (`exitCleared`) in the same undo step, unless it was changed since on Mechanisms. Without a list as found (a robot
  saved before, or opened again) Clear leaves it.
- **A fold that moves in a match** (Moved by on a fold, Stays folded by default): the stored mesh carries the fold's
  `drive` and the 3D scene eases it toward deployed by the level a swing with that drive reads (`jointLevel`). No
  sim or wire state: the 2D sprite and the sim's footprint stay the start pose.

## The drive motor from its name

A new import's drive motor is read from the CAD's NAMES (`motorNames.ts`, the one table): a goBILDA
Yellow Jacket by part number (`GOBILDA_NAMES`, three series) or by its free speed or ratio in words with
the family or "(GB)"; REV's HD Hex and Core Hex by part number, an HD Hex with an UltraPlanetary ratio as
the stack of that product; a NeveRest Orbital 20 or 3.7 by name; any other motor with "NNN rpm" in its
name as that free speed. A name that says none (a renamed part, a bare part number, "Motors", a NeveRest
with no gearbox named) gives nothing, and the drive keeps its default; Drivetrain says which under the
motor ("Motor: from the model" / "Motor: default").
- **Where the name is.** A mesh's own name, else the nearest assembly holding it that says a motor
  (`motorNamed`, `stepConvert.ts`): a vendor's motor is an assembly of parts named for what they are. A
  CAD that numbers its products (every `PRODUCT` '0') kept its names only on the shape representations
  and placements, and occt names a mesh by its product: such a product is written with its shape
  representation's name (`productRenames`, `stepSplit.ts`; only digit names, so a nameless mesh's colour
  lookup is unchanged), in every piece and in a direct read (`wholeRead`). The worker hands the named
  bodies on (`namedBodies`, `LoadedModel.motorNames`, lumps followed in `simplifyModel`).
- **Which motor drives.** `driveMotorFromNames` (`findMoving.ts`, run with the moving-part search): a
  named motor body centred on a wheel's axle, or on the axle of a part that follows the wheel (its
  belt's or gear's other end), within 8 in along it. Every wheel that has one must name the same motor.
  A motor nearer the wheel but on no such axle (a transfer stage's) is not it. A motor joined to its
  wheel by a coupling the finders do not see (no follower row) reads nothing, so the default stays.
  Only a new import's motor still at the default is replaced, never one the player picked.
- **Cartridges and gears** (2026-12-19). A bare HD Hex takes the UltraPlanetary cartridges named on its
  line: REV-41-1601, 1602 and 1603 are 3:1, 4:1 and 5:1 nominal (`stageFromName`), counted by copies. REV-41-1615 is the output stage, no ratio. A motor that reaches the wheel through gears sets the
  external ratio: the product of the follow ratios along its line (`DriveRead.ratio`). The editor applies it
  with the named motor, over the default ratio only. A belt sets none: its pulleys are read by their radii,
  flanges and all, not their teeth.
- **The review size line** (2026-12-19). "Check the units." (Fix opens Units) when the largest side is over
  36 in, or length and width are both 25.4 in or more: a robot drawn in centimetres and read as inches (a
  13 × 13 × 6 in robot reads 33 × 33 × 15). Otherwise "Mark a deployed ramp or arm under Moving parts, or
  leave it out of the footprint.", and Fix opens Moving parts (`focus: 'ri-moving'`, `checkFix`). With
  parts offered for deleting that do not make it fit, the line gives the size without them and tests that size, so a stray part never reads as the wrong units.
  A side is over 18 in only as shown, to one decimal (`overMax`): 18.04 in shows 18.0 and is not over,
  18.06 in shows 18.1 and is. The size line, the block, the offer and the Model step's badge all use it.
  The sim's hull scaling does not.

## A part is a CAD solid, not a body

2026-12-16, an imported robot: its wheel and turret rows said far too many parts. A solid too big for
a STEP piece is read by its faces (`planPieces`), and occt heals each piece's open shell into many
shells, a body each. The finders keep those bodies apart; a person is shown solids.

- **The table** (`solidTable`, `stepSplit.ts`). A first read of one solid's faces is given the
  assembly's placement count (`placementCount`), so `placementRuns` says which placement each mesh is.
  When every read of that solid has it, with the same count, and the runs join (`placementsJoin`), the
  bodies of one placement are one solid. A read already merged (`mergeSolidReads`) has a body per
  placement. Anything not proven stays a solid a body, as does every body of a whole solid. Nothing
  about the bodies changes: the same bytes, ids and finders.
- **Loose runs.** occt meshes a mirrored or turned placement with slightly different triangles, so
  the mesh-by-mesh run test refused real placements (a team robot: every face-read solid of two
  placements). A first read passes `loose`: each run's whole area within `LOOSE_AREA` (1%) of the
  first's, then `placementsJoin` checks the runs in space. Loose runs only label solids; they never
  merge bodies (`mergeSolidReads` reads only re-reads, which stay strict).
- **Whole runs** (`wholeRuns`, `stepSplit.ts`). occt can also heal ONE whole solid into many meshes (a
  team robot: a few large solids came back as many meshes a placement, and the table said about twice
  the solids). When a whole-root piece's meshes outnumber its placements, the worker finds each of its
  roots' run signature as if read alone (`rootRuns`: a group of roots that gives exactly its placements is
  a mesh a placement, each mesh a run of one placement, so only groups still over are halved and read
  again; reading every root alone cost an imported robot minutes on one large piece). Never sliced a
  root in order: occt does not give a group's meshes in the roots' order, and slices put runs on the
  wrong roots on a team robot. A root of at least a quarter of an over group's text is read alone at
  once and the rest as one group: halving round a large root reads its text again at every level (a
  team robot's import took 642 s). KNOWN COST, measured 2026-12-17 on the editor's own read: a team robot
  386 s against 279 s before whole runs, another imported robot 96 s against 70 s; the robots whose
  pieces never over-count pay nothing. The signature is each mesh's B-rep faces and
  triangles (`meshSig`, from `stepToParts`); the piece's mesh sequence is parsed into those runs. The parse is taken only if it is
  the only one, uses every mesh, and uses each root exactly its placement count (roots with the same run
  are one class); then each run is a solid (`runs` on the read). Anything else stays a body a solid.
- **The direct read is checked too.** A file under `DIRECT_MAX_BYTES` is read whole first; that read is
  kept only when its meshes equal the file's placements (`filePlacements`). Otherwise it is read in
  pieces like a large file, so the table is built the same way at any size. If the read in pieces fails (a
  file the index cannot parse and occt can), the whole read stands, as before the check: a count may be
  off, never a refusal. `placementCount` builds the assembly's links once a plan (`assemblyLinks`), not
  once a root: on a file of tens of thousands of roots that was seconds.
- **Lumps** (`splitLumps`). A body cut into lumps keeps its solid: `lumpOrigin` maps each new id back.
  `solidGroups` turns both into `PreparedModel.solids`, and the read writes it to `ImportSetup.solids`:
  each solid of more than one body as `[from, to)` id ranges. A body in none is a solid of its own. It
  names bodies of the read, so it is `drop` in `REREAD_KEEPS` and written again by each read. A saved
  robot keeps its own (its stored mesh keeps the ids).
- **Counted, picked and tinted by solid** (`SolidIndex`, `solids.ts`). The moving-part summaries, the
  Model step's selected, deleted and left-out counts, the floating offer, the undo labels, Review's
  left-out line and the Detail change's lost-parts line count solids. A click (motion or delete) takes the whole solid;
  hovering tints it. The bake, the stored mesh and the match renderer work on bodies and are unchanged
  (`renderImported` drops `_body` once its axles are read).
- **A solid the finders split is picked a piece at a time.** One CAD solid can be many lumps: on the
  imported robot one solid held pieces of a turret and of its flywheel, and the finders gave them to
  both rows. A click takes the clicked solid's bodies in the clicked body's row (`SolidIndex.peers` with
  the row), so taking the flywheel does not pull the turret's plate out of the turret. Each row counts
  that solid once.
- **One part per CAD solid that has surface** (`surfaceFloor.ts`, `dropSlivers`, 2026-12-19). occt returns
  some one-face solids empty; such a solid is no part. ⚠️ They are NOT read again: reading a piece's
  one-face roots again through occt doubled an imported robot's read time, what came back was mostly
  specks, and which specks hung on the piece size. One floor, on every solid, on every read path
  (`MIN_SURFACE_MM2` = 1e-6 mm²): a solid with less surface is left out, so a sliver occt happened to
  mesh and one it did not count alike. Near zero on purpose: the slivers are faces bounded by coincident
  edges, and the smallest solid any measured robot meshes is over fifty times the floor. A 1 mm² floor
  dropped real paint and LED bodies. Only a part holding a dropped body is rebuilt.
- ⚠️ **A solid read by its faces keeps its voids** (`openUp`, `voidShells`, 2026-12-19). A solid too big
  for one piece is read by its faces, as a surface model of its shells. Its void shells (a cavity inside
  it, `BREP_WITH_VOIDS`) were left out there and kept in a whole read, so the same solid lost them only
  where it was split, and that hangs on the piece size, so on the machine: an imported robot's solid read
  less surface at one piece size than at another. Now every solid meshes the same at any piece
  size (measured: per-solid surface equal within 2e-6 and the same count at two piece sizes, on that
  robot and two other imported robots). A wheel whose rollers carry voids gains those faces, so its row
  grows and its floor contact can move by one 1/64-in step. Smoke: 'V1: a solid with a void read by its
  faces lists the void shell…'.
- **Older imports say no number.** A model read before the table (a draft, a saved robot, a share file
  with no `solids`) does not know its solids: the counts read "Parts" with no number rather than a body
  count. Importing the file again writes the table. In a mesh format a solid is a connected piece, or the
  file's own mesh with its lumps.

## Deleting parts

Owner, 2026-10-04: a team's STEP carried a small part floating beside the robot. `ImportSetup.removed`
lists the bodies the player deleted, as `MeshPart.body` ids of the model as read.

- **Left out of everything.** `orientParts` measures `withoutBodies(parts, removed)` (size, hull,
  height, bands, wheels, front, checks), and `orientKey` names the ids, so each set of deleted bodies
  is an orientation of its own, measured in the worker. The measurer rebuilds the measured copy and
  the full mesh from the same filtered arrays, so the preview does not draw them, a click cannot pick
  them, the finders never see them and the bake stores none of them; the relay's lighter mesh is cut
  from the stored one. Smoke `delete parts:` holds measuring with a body deleted to measuring the file
  without it, field for field.
- **Moving parts.** A deletion takes its bodies out of every row (`pruneMotion`); a row it empties
  goes and the `follows`/`rideOn` indices after it move up. A row added and not yet picked stays.
- **The frame.** The model frame is centred on the model's box, so a deletion that changes the box
  moves it (`removalMovesFrame`): placed wheels and the placements are found again, as after Units,
  Up axis or Turn. A deletion inside the box keeps them.
- **Never saved.** The stored mesh is made without the deleted bodies, so `savedSetup` drops
  `removed` on Save and Export, and a re-open never applies one (`readModel` with `savedModel`). A
  stored mesh's ids are the ones it was saved with, so `keepFloating` still names the same parts.
  A new file clears both. A Detail change carries both by position, never by id: a big STEP is read in
  pieces and Light leaves its small parts out, so an id names another solid at the other detail (measured:
  of goBILDA's BIOBUZZ bot's 7,235 Light ids, 4,585 name the same part at Full; REV 3,522 of 4,010). See
  the next rules.
- ⚠️ **NO BODY ID OUTLIVES THE READ IT WAS MADE ON** (`REREAD_KEEPS`, `editorModel.ts`). Every
  `ImportSetup` field is classified there, `'keep'` or `'drop'`, in a `Record` over every key: a new field
  does not compile until someone decides whether it names bodies. A read starts from `setupForReread`
  (`readSetup` for a new file), so no old id reaches the new model. Measured on a real team assembly,
  2026-11-27: moving parts kept by id across Light to Full named the wrong solids, a deployed part stayed
  unfolded and Review blocked the robot as over 18 in.
- ⚠️ **A DETAIL CHANGE KEEPS THE PLAYER'S WORK, MATCHED BY POSITION** (Phase 4, 2026-12-20/21, `detailCarry.ts`).
  Measured on synthetic geometry and real team assemblies: ids are not stable across Detail, Light has fewer bodies (small solids gone, solids split otherwise)
  and boxes move a little. So bodies are mapped by box in the file's frame (`matchBodies`): one to
  one within 8% of the body's size at the centre and 30% in size, over all pairs by ascending score, then the
  best assignment outright inside each small group of look-alikes (identical parts close together that the
  other Detail shifts by more than half their gap stay each its own); then the pieces a body split into
  (unmatched bodies inside its box that fill it, none half inside bigger pieces, found by a scan along x, not
  a grid over the box); then by CAD solid (`bySolid`: a piece with none takes its
  solid's unmatched pieces; a part that is one body at one Detail and several at the other maps, both ways, to the
  body or piece it lies in, of its own solid only, never a stranger inside a box). The solids' table lists every
  body of the file, the ones a lighter read left out too: the map names only bodies that are in the read.
  - ⚠️ **K1, ONE KEY** (2026-12-24, `foundSearch.ts`). The list as found is a pure function of the find message, and
    that message's key (`findKey`: Detail, orientation, message) is the only thing that caches, compares or discards
    a list. `seekFound` is the one loop every such search runs: it asks for the CURRENT key and lands on the document
    as it is then, so a moving-part edit made meanwhile never discards an answer and a build choice made meanwhile
    is searched next. It ends landed, failed (`landFailed`: one line, Find offered) or with its model gone; a `carry`
    never waits with nothing running. A build choice made at rest (`buildKey`: drivetrain, wheel, mechanisms) that
    changes the key starts it too (`foundBehind`), once per build; not on a saved robot, whose list was found on its
    file and not on its stored mesh (Find looks again there). ⚠️ A landing stamps everything as
    landed, so what the player changed while the search ran is marked theirs first (`ownChanged`): stamped with the
    rest, the edit was put back at the next Detail change. `detailHome` is a memo under that key, written only once a list has landed, so
    a drivetrain changed at the other Detail is not home.
    **It holds at Save** (ROUND B): a list carries the build it was found for (`FoundAsk.build`), and Save, Export and
    Test drive wait while the robot has another one (`listBehind`), search running or about to. A search that fails
    lets go of the wait; that robot is then stored with its rows and without the list (`forItsBuild`), never with
    another build's. ⚠️ **With no list a robot is one saved before the list existed** (`withoutList`, ROUND C): each found
    part belongs to one found row, a row the player made is theirs, and each found link is the list's. Clear then
    removes the player's rows and gives every found row its parts and links, as it does for an old robot; the tags of
    the list called both the emptied row and the one its parts went to found, and Clear left the emptied one. The hood
    a removed turret took with it does not come back, as for an old robot.
    ⚠️ **The wait has a ceiling** (`SEARCH_CEILING_MS`, `Measurer`): a search that takes longer has failed, and what
    waited behind it is asked again of a new worker and timed on its own. Only the request the worker is on is timed,
    and only a search. **The ceiling ends the wait, not the search** (ROUND D): a PC that slept through one finds its
    timer run out the moment it wakes, with the answer still to come. The worker is kept for that answer
    (`SearchStuck.late`; one at most, `LATE_CEILINGS` more ceilings), and the answer lands if it is still the one the
    robot waits for (`lateWanted`, by key: K1), else nowhere. Find asks a new worker (`askOnce`). The build read off a
    new import lands late only if nothing was changed since (`buildAgain`). A build choice that leaves the key alone stamps the list for the new build (`buildSeen`).
  - ⚠️ **I3, A DETAIL YOU COME BACK TO IS AS YOU LEFT IT, PLUS WHAT YOU DID AWAY** (2026-12-25, `awayEdits.ts`).
    The setup of the Detail just left is kept (`detailHome`), rows numbered as the outbound carry paired them, and
    every edit made away is written down as it is made (`DetailNote.log`, by every function of `edits`) and made to
    the copy at once through the same functions, parts taken by position (`foldHome`, after every edit): a field no
    step names is the copy's byte for byte. The earlier way carried the result of the edits back and compared it: one random
    two-level trip in a hundred ended with a link, tag, hood, order or part different in something not touched.
    - ⚠️ **The note is as big as the rows and the parts, never as the clicks** (ROUND C). The log kept a row's whole
      part list per click and ran them all on the way home. `AwayDone` holds what a later step needs of the earlier
      ones (which row each number is, the parked parts, the parts taken by a row of the player's), so the log is empty
      after an edit; it waits only when the other read is not in memory. `readsNamed` keeps that read. The
      smoke test compares it with every step run in order, byte for byte.
    - ⚠️ **The same edits made here and across trips give the same rows, tags and links**, launcher switches included
      (smoke test, two Details that differ in ids only). What broke it: a row changed away and put back stayed Edited
      (`settled`; also when the other Detail lacks
      parts of the row or the axle's: only waiting parts it was not found with keep it Edited), a found link followed a row's number and not its found row, a launcher switch took its rows by
      where they sit and not by their place in the list as found, and a link to a row with no part had no parts to
      name it (`byPlace`). Longer runs found work put back by a later Detail change: a part taken out before a list
      landed (`partsMoved`: once `mine` is written again nothing says the parts changed), a removed turret's turn, and
      a removed row live again because a row since removed had held its part. Not covered (about 1
      random sequence in 10,000, the same before ROUND E): a link that is not the found list's, to a row whose parts
      went back since, goes by the part list written down with it (`CarryWas.back`) and can name the row next to it;
      and a row that held another found row's parts and was then emptied itself.
    - The way home then writes a note of the Detail just left, so both are kept for any number of trips. A note
      never holds a note.
    - ⚠️ **A new edit on the step goes through `edits`.** The note holds a hash of the choices (`trustSeen`); one
      changed any other way makes it unused, and the carry by position runs, with a new search.
    - The copy ends with its build (K1: another key at the landing), with the parts deleted or left out changed
      away, and with Clear, which gives the list as found at home. What follows is the carry by position.
    - Reset away of a row that home cannot reset (only the other Detail's search found it) gives its parts back to
      the rows they were found in there.
    - The note is no edit: `sameDoc` ignores it, so a name typed and put back leaves no undo step.
  - ⚠️ **I1, NOTHING ON MOVING PARTS IS A BUILD CHOICE** (2026-12-25). Add Ramp, a kind changed to Ramp and Restore
    write the ramp intake, which is also the Mechanisms step's field. The search a build choice starts read it, found
    a ramp and stored it, so Clear edits left the ramp. The intake chosen outside the step is kept with the list
    (`FoundMotion.intake`), and the key, the search and the stored list read that one (`chosenIntake`, `chosenSpec`);
    Clear and the last ramp's Remove put it back. An intake picked on Mechanisms is the build's and is searched; a
    feed or sorter picked over a hand-made ramp changes that field only (`pickedIntake`). The exit point and a fixed
    launcher's facing are the other two shared fields: `foundBasis` never reads them. A new control on the step that
    writes a build field goes through the same.
  - ⚠️ **I2, UNDO AND REDO KEEP K1** (`settleUndo`, 2026-12-25). A snapshot taken while a search ran holds the list from
    before it. A list put back stays only if it is the one for the restored build's own key; else the live list, when
    it is that key's, lands under the restored edits as a search does; else it is searched. A step back to an older
    build with its own list keeps that list. A build left and come back to while a search runs is looked at again.
  - ⚠️ **K2, AN EDITED ROW IS ITS FOUND ROW PLUS THE PLAYER'S CHANGES** (`changesOf`, `onFound`, `CarryWas.mine`):
    the fields they changed, the parts they put in and the parts they took out, never the row or its part list whole
    (a row renamed at Light was frozen at Light's parts). Everything else is the new found row's, matched by position
    (`pairFound`, its own kind first); with no counterpart the row stays whole, by its boxes.
    A part taken out is where the player put it: in a row, a removed row or the still list. One in none of these
    stays in the removed row that held it, else is its found row's: a landing never sets a part still. A row the
    player emptied takes a found row only if no other does, and whether it was emptied is asked of it as it was at
    the Detail where it was (a piece only this Detail has is not one the player left in it).
  - ⚠️ **K3, ONE CANONICAL FORM** for a live row against a found row, on both sides (`sigVal`, `posedFound`): a
    default written out (Flip off, deployed) is the default absent, and a found hinge takes the folded pose its
    stored mesh has (`tidied`, on save and open). So a reopened robot's untouched rows are found, naming one row
    changes that row's tag only, and Reset folds nothing twice.
  - **Every map runs from the read where the player named the thing**, not from the last read. Each read's
    ids and boxes are kept in memory (`EditorDoc.reads`, `DetailRead`, only the reads the setup still names);
    each thing the player named (a row, a removed row, the hood, the still list, the deleted, left-out and
    kept-floating parts) carries a `was`: the read it came from, the parts with no body here (`parked`) and
    itself as it was there (`home`). A removed row or a hood with nothing here is parked whole
    (`parkedRows`, `parkedHood`). The parked parts live inside the thing they belong to, so Undo, Redo, Reset,
    Remove, Restore and Clear move them with it and no bookkeeping exists; Clear edits leaves none. A thing
    not changed at the other Detail comes back as it was; A -> B -> A is I3. The editor has two levels. ⚠️ Across a
    third level (A -> B -> C) only this is promised: nothing is lost, every part is in one place, a row named at A
    is one row at C. The order of travel can change which of two look-alikes a row holds, an emptied row's place
    and a tag. **A found link to a row the player emptied is to the row that is its found row now**, the one its parts
    are in, after every edit and landing (ROUND E: `tagRows` on edited rows as on found ones, `on` in `carryRows`; it
    held for found rows only, so a launcher switch kept the emptied row and a trip named the other). A row holding
    another found row's parts and none of its own is that one (`swapped`): its changes are counted from it.
    ⚠️ Clear at a Detail whose list has no hood takes the hood out: a list with a search key looked for one.
  - **Device only.** `was`, the parked things and `detailHome` are editor state and draft; the share writer
    strips them and the share reader drops them (`withoutCarry`), so no share file, room send or stored mesh
    holds them. The smoke test byte-searches a written file for them next to the name checks.
  - **A link survives by parts, not by place.** While the search runs, each kept row carries the parts of the
    rows its links name (`CarryWas.back`); after the landing `settleLinks` points them at the rows holding
    those parts, a link to a row the player emptied at that row. A link whose row is not here is parked like a
    part. A row the search gave and only re-linked is not the player's (`CarryWas.search`): the next Detail
    change searches it again. A found hood the player took out stays out (`hoodOut`). A part in a removed row
    and in a live row as well stays in the live row through a search.
  - **The list as found is a pure function of the geometry at that Detail and the Model, Drivetrain and
    Mechanisms steps.** Every search that fills it (the first read, Find moving parts, a launcher switch, a
    Detail change) runs on `foundBasis`: the setup without anything from the Moving parts step (rows, removed
    rows, still parts, the hood, the exit point, what a Detail change keeps) and the placements without the
    frame shift a flipped hinge made (`measureFree` measures that setup without showing it). A second search
    with the player's rows kept lands as the rows. So Clear equals a fresh import at that Detail.
  - **Tags are worked out, never carried** (`tagRows`, in the one `tidyEdits` pass): a row is found only if
    it holds parts, carries no part of another Detail and equals a row of the current list as found, its
    links included (a found link to a row that is not live counts as none); else edited if it descends from
    a found row (with exactly the found values Reset needs); else the player's. The pass asks twice when a
    carried row is edited: the found values it works out are part of what `settled` compares (ROUND F). A part a live row holds is
    never in the still list.
  - Nothing is asked; the line on Moving parts counts the parked parts in solids ("1,234 parts are not in
    this detail level.") and goes at 0. Undo history is folded at a Detail change (`foldAcrossRead`), as
    before: history entries are not carried. Save waits until the carried search lands (`autoDone`, K1); a draft
    keeps `carry`, so a reload searches again.
  - **The exit point Clear puts back is stored** with the list as found, in the robot's frame
    (`exitToRobot`/`exitFromRobot`), and cleaned on every read path (`cleanExit`); Clear is offered when it
    differs. In the editor it moves with the frame like the placements (`followFrame`), so a Detail change back
    keeps the one moved here and coming home keeps the live one (restoring the copy's moved it twice). A robot saved before the
    list as found was stored (no snapshot) still cannot Clear: a known limit.
- ⚠️ **A MODEL LANDS ON THE DOCUMENT AS IT IS WHEN IT LANDS** (`readModel` re-reads `draftRef` after
  measuring). The step rail stays live during a read, so a rename, a drivetrain change or a moved
  placement made meanwhile must survive it; what names the old read's bodies is carried. A Detail re-read
  keeps the placements, the front as found and the build (`docForRead`, `BUILD_KEYS`); every other read
  (a new file, a share file set up for this game, a saved robot opened) starts without the last model's
  build and placements.
- ⚠️ **ONE GATE FOR EVERY WAY OUT** (`leaveGate`: header Save, Review's Save, Export, Test drive): not
  while a file is read, a bake or measurement runs, Review blocks, or what the editor reads by itself is
  not in (`autoDone`). After a Detail change the rows are absent for a second or more; a robot saved
  then would have no moving parts. Save's reason says "Wait for the moving parts" until they are in, and
  "Fix the checks" only once they are in and measured. Before the search lands, a file that shows a part
  deployed reads its raw size on the Model step and blocks Review; the fold comes with the rows.
- **The UI** (Model step, Parts). Select parts (was Delete parts) turns on a mode in which a click in the preview selects
  a body (Shift adds or takes one out), tinted blue; Delete selected or the Delete or Backspace key
  (not in a field) deletes them. The cap counts what is deleted; Restore all brings every body back.
  The mode ends with the step. A deletion, Restore all and Keep are one undo step each ("delete 5
  parts").

### Box select

From PR 130, 2026-12-28 (`boxPick.ts`, tested without a view; `boxing` in `engine/preview.ts`). A switch in the
preview's tools, shown only where a drag can take parts: Select parts on the Model step, and an open moving part that
is picking its parts (not an axle, a pin, the hood or the exit point).

- A drag to the right takes the CAD solids wholly inside the box, one to the left every solid it touches: a triangle
  against the rectangle, not its corners, so a small box in the middle of a plate takes the plate. Parts behind others
  count. Hidden and isolated-away parts are in no box. Ctrl or Command at the end takes parts out.
- ⚠️ **THERE IS ALWAYS A WAY TO TURN THE VIEW.** While it is on, the right button turns, the middle one pans and two
  fingers turn and zoom; off, the drag turns the view as on every other step. One finger draws the box, and a second
  one lets go of it. Escape lets go of it too. On by default in Select parts with a mouse, where a drag only selects;
  off on a touch screen and on a moving part, where a drag that meant to turn the view would edit the robot.
- On a moving part a box takes no part another row holds (`boxForRow`): a click may, one part at a time, where the
  player sees which. One box is one undo step, through `edits.pick` like a click, so the tags, the still list and the
  Detail carry read it the same. With Hide parts on, a box hides.
- **Left out of the PR, and why.** Its "Mark parts as" palette: the per-section Add menus and click-to-open rows are
  the way to add and open a row, and a second way of doing both is not added. Its Lock (`MotionGroup.locked`): the tags
  are worked out, never carried, and a launcher switch reads every turret again, edited or not; a stored lock breaks
  both, and what it guarded against here (a box stealing a row's parts) cannot happen. Its multi-row Delete: each row
  has Remove with Restore, and Clear edits is all of them.

### Leaving parts out of the footprint

Owner, 2026-11-04: select parts "not part of footprint" (a deployed ramp; a moving part later) and have
the drive base generated again without them. `ImportSetup.apart` lists the bodies (`MeshPart.body` ids).

- **In the mesh, not in the drive base.** `orientParts` keeps them in `modelParts` (so the preview
  draws them, a click picks them, the finders see them and the bake stores them), but the model
  frame's box (centre and floor), `size`, the hull, floor contacts (wheels), the height bands, the
  front vote and the floating-part finder all read `withoutBodies(modelParts, apart)`. Units and the
  up axis still read EVERY part, so leaving a ramp out cannot turn the model. `orientKey` names the
  ids (`|a…`), so each set is an orientation of its own. Smoke `leave out of footprint:` holds a
  measurement with the cube left out to the file without it, field for field (`trisIn` aside).
- **Saved, unlike deleted.** The stored mesh keeps these bodies and their `_BODY` ids, and a re-open
  re-measures it, so `savedSetup` keeps `apart` (it drops `removed`); without it a re-save would put
  the ramp back into the footprint. A new file clears it; a Detail change carries it by position
  (`carryDetail`); an undo across a read keeps the one in memory, like `removed` (`restoreDoc`).
- **The frame.** Same rule as a deletion, asked of the drive base: `removalMovesFrame` over
  `apart` vs `apart + selection` (`leaveOutBodies`, `includeAllBodies`); when the base's box moves,
  placed wheels and placements are found again. Deleting a body drops it from `apart`.
- **The UI** (Model step, Parts). The mode is "Select parts": a click selects, then Leave out of
  footprint or Delete selected. Include all brings them back. They show orange on the Model step
  while left out. One undo step each ("leave 2 parts out of the footprint").
- **Review warns** (`reviewItems`, id `apart`, Fix goes to Parts): a left-out part is not a moving
  part, so it is drawn at the starting pose, outside the collision hull, and the 18 in start check
  does not count it. Marking it a `fold`/`slide` row is the next step.
- **Share files.** "Set it up for …" (a share file from another game) carries `apart`, since it names
  the stored mesh's own bodies. `readShareFile` refuses an `apart` that is not ascending body ids, and a
  `motion` with an unknown role or choice, a number that is not finite, or a `follows`/`rideOn` that is
  not another row (`isBodyList`, `isMotionList`).
- ⚠️ **A SHARE FILE'S MODEL IS HELD TO WHAT DSIM WRITES** (`shareModelCheck.ts`, called by
  `readShareFile`; 2026-11-18). The file is stored byte for byte as the library's mesh and the 3D
  scene hands it to three's GLTFLoader on every match, and only its `asset.extras.dsim` block was
  checked. A CAD goes through the bake, which keeps geometry and colours and nothing else; a share
  file did not, so an image with a `uri` was a request made from this browser each time the robot
  was drawn, and `EXT_mesh_gpu_instancing` or a meshopt view sized past its data were the sender's to
  use. An ALLOWLIST of both writers' output (the compressed stored mesh with its two extensions on
  buffer views and the fallback buffer only; the float one saved before): every object's keys are
  listed, no `uri`, no images, textures, samplers, skins, animations or cameras, compressed views
  decode to exactly their view and to no more than `shareDecodeCap`, the node graph is a forest, and
  at most `SHARE_MAX_TRIANGLES` are drawn. `extras` is not looked into. Refused as `bad-model` with
  the reason in the sentence, and not offered to the editor. ⚠️ **A NEW FEATURE IN EITHER WRITER
  NEEDS ITS KEY HERE**, or every share file made after it is refused; smoke "share model:" reads
  both writers' real output and fails first.
  ⚠️ **THE LIMITS, AND WHY EACH IS WHAT IT IS** (merge audit 2026-11-26). **A mesh may be drawn by ONE
  node at most** (`mesh reused`): both writers give every part its own node, mesh and accessors, so a
  writer change that shares any of them must change this check first. `SHARE_MAX_TRIANGLES` is
  `MAX_MESH_BYTES / 4` (33.5M), derived from the byte cap and not a guess at a robot ("Budgets": the
  stored mesh is 4.6 to 6.5 bytes a triangle at Full, so the 128 MiB cap fills at 20.7 to 29M, and a 20M
  cap refused a file the editor itself exported; it was 50M before that). `SHARE_MAX_VERTICES` is 60M,
  its own number, counted per DRAWING primitive (a POSITION accessor named by many primitives counts
  each time, because the reader flattens every one). Smoke asserts the relationship, never the numbers.
  **A file is judged before it is read** (`SHARE_MAX_FILE_BYTES` = `MAX_MESH_BYTES` + 1 MiB of JSON, in
  `shareFile.ts`, which must not import the engine; IMPUI-08): a dropped `.glb` over it is refused with
  `COPY.shareTooBig` without being read, then `shareHeaderRefusal(file.slice(0, 12), file.size)` refuses
  a missing `glTF` magic as `notStep` and a header length that is not the file's size as `bad-length`
  (stricter than `parseGlb` was: bytes after the declared end are now refused up front; DSIM's own
  exports are exact), and only then `readShareFile(await file.arrayBuffer())`. A multi-GB file named
  `.glb` used to be read whole by whoever dropped it.
  **A stored mesh's `_BODY` ids are used only when they are in bounds** (`storedIdsTrusted`, `parse.ts`):
  every id finite, under 2^20 (`MAX_STORED_BODY_ID`) and under 16 × the model's vertex count. The bound is
  the MODEL's (the tree's top), never the mesh's, because `readStoredScene` calls `partsFromObject` one
  mesh at a time and a small moving part carries ids numbered across the whole robot. Otherwise every
  mesh of the model gets one body per mesh instance. Measurement tables (`bodyStats`) are sized by the
  largest id, so this is what stops a share file from sizing them.
  **A saved setup is opened through `coerceImportSetup`** (`shareFile.ts`; E5): library records added from
  share files before `isImportSetup` existed can hold any setup, and one with no `drive` threw in
  `buildSpec`. It keeps every field `isImportSetup` accepts, replaces a bad `drive` with the default
  drivetrain and drops a bad optional list; the editor applies it when it opens a library record and
  `exportLibraryRobot` applies it before re-exporting. **A new `ImportSetup` field needs a line in it as
  well as in `isImportSetup`, or it is dropped on open.**

### Part colours

From PR 131, 2026-12-28 (`partColors.ts`, `ColorDialog.tsx`). Select parts, then Color: a hue and saturation wheel,
Brightness and a hex field, one undo step. File colors puts every part back.

- **`ImportSetup.colors`: one entry per colour, its bodies.** Drawn and baked (`withColors`), never measured and never
  part of a search's key (`foundBasis`), so a colour moves no wheel and looks for nothing again. A colour on fifty
  parts is one part of the mesh, one material and one draw per moving part, not fifty. At Full the measured copy that
  is clicked keeps the file's colours; only what is drawn is painted. The finish is read off the new colour
  (`finishOf`), as off a file's.
- ⚠️ **The stored mesh is baked in them, so nothing else carries them**: `savedSetup` drops them on Save and Export,
  `withoutCarry` on every read, so a share file's `colors` is never looked at. A robot opened again has its colours in
  its mesh, and no file colour to go back to.
- **A Detail change carries them by position** like the deleted parts (`carryColors`, an entry's own `was`): a part
  gone at the other Detail waits and comes back in its colour. A part that is several bodies at one Detail and one at
  the other takes a colour only when they all have it. They are not in the copy `comeHome` puts back (no search reads
  them): it takes the ones here, carried.
- **Bounded.** `PART_COLORS_MAX` (24) added colours. Each is another mesh on every moving part that has it, and the
  relay takes 256 materials and 256 KiB of JSON, so `liteMesh` holds a lighter copy to 192 meshes (`mergeNearest`:
  each moving part's biggest colours stay, the rest join the nearest). A CAD in many colours was over the caps before
  this, and its robot was never relayed.

### The drop box, before a file is read

The Model step asks **Detail** (Full or Light, the same `triBudget` it shows after reading) BEFORE a
CAD file is read, so a big STEP is read once at the chosen detail. It also stages files dropped on
the robot page's Import card until the player chooses Detail and starts the read. Detail lives
beside the tile rather than inside it: the tile's content still swaps between empty, ready, reading
and failed without moving the page.

- **STEP is the only CAD import** (owner, 2026-11-05). `checkImportFiles` (`fileSelection.ts`) is
  asked for every way in: the picker and a drop, Replace, and files handed from the robot page. It
  takes STEP files, one zip whose directory names a STEP (goBILDA ships its starter bots that way), or
  one `.glb`, which `ImportEditor.tsx` then accepts only as a DSIM share file (a newer share can offer
  its mesh for a fresh setup). Anything else is refused with `COPY.notStep`, a zip without a STEP with
  `COPY.zipNoStep` (it names what the zip holds), a damaged zip with the zip reader's own sentence.
  The engine's other readers remain for stored meshes, share files and the dev harness.
- **Detail on the tile is the Model step's own state**, passed to the read as `opts.setup.triBudget`
  when it starts, never written into the open document. It was, and a Replace staged at Full and then
  left (Drivetrain and back) showed Full over a Light model, and the next Light click re-read the old
  file and lost its deleted and left-out parts. `readSetup`/`readKeepsBuild` (`editorModel.ts`) say
  what a read keeps: a staged file is a new file whatever its detail; only a Detail change on the
  model already read (`keepHistory`) or a saved robot keeps its build.
- **Keep current model**: a file waiting on the tile while a model is loaded (a Replace, or a file
  handed from the robot page) can be put down, back to the model as it was.

### Floating parts

`findFloatingParts` (`floating.ts`) runs in `orientParts`, so in the measure worker, on the measured
copy in the model frame. Two bodies are joined when their boxes come within `FLOAT_GAP_IN` (0.5 in);
the joined group with the most surface is the robot; every other group floats. A box is larger than
its body, so the rule errs toward joining. The Model step offers them ("5 parts float 9.2 in away from
the robot. Delete them?", tinted blue in the preview) with Keep and Delete; Keep adds them to
`keepFloating` and they are not offered again. Nothing is deleted without a click.

⚠️ **What hangs below the floor, and the games' balls, are offered as floating parts are**
(`hangingParts`, `findGamePieces`, `floating.ts`, 2026-11-27). Same Keep and Delete, same
`keepFloating`, never deleted without a click; `FloatingGroup.hangIn` / `pieceIn` say which, and the
Model step says each as what it is. Kept, a hanging part stays below z = 0 and the robot stands on its
wheels. A ball is ONE body within 6 % of a cube, its side within 5 % (or 0.1 in) of a ball the games'
configs define (`GAME_BALL_DIAMETERS_IN`, `measureSession.ts`, passed as
`MeasureOptions.pieceDiameters`), every vertex 0.40 to 0.54 of the side from the centre and some on the
shell in all eight octants. The vertex test is what keeps a wheel with a near-cubic box out. Names never
reach the measurement, and a ball modelled as several bodies is not found.

**Review names the offer when it is why the robot is too big** (`offerCause`, `geometry.ts`; Review's
"oversize"). When parts still offered (floating, hanging, game pieces; not kept) make the robot over
18 in in any dimension and it fits without them, the block says what they are and the size without them,
and its Fix goes to Parts (`ImportCheck.focus`, honoured by `reviewItems`). It is exact:
`OrientedMeasure.offerBoxes` holds the rest's box and each group's, so the size without any subset is
their union. Too big without them too, or the offer answered: the units sentence as before.

Measured 2026-10-04 (Node, the editor's pipeline: `simplifyModel`, `measureParts`):

| model (STEP) | Full: bodies, finder | Light: bodies, finder | flagged |
|---|---|---|---|
| Offset Robotics concept robot (307 MB) | 7,123, 71 ms | 3,498, 38 ms | 5 bodies, 0.69 × 0.59 × 0.59 in, 9.17 in from the robot: an "Expansion Node" part (three bodies) and two M3 screws. With it the robot is 25.71 in long and over 18 in; deleted, 16.52 × 17.66 × 17.56 in |
| goBILDA BIOBUZZ mecanum | 10,992, 100 ms | 1,706, 25 ms | nothing |
| goBILDA BIOBUZZ 6WD | 7,713, 56 ms | 2,012, 20 ms | nothing |
| goBILDA DECODE mecanum | 8,981, 73 ms | 1,576, 7 ms | nothing |
| REV DUO DECODE | 4,912, 36 ms | 3,966, 17 ms | nothing |
| AndyMark Robits BIOBUZZ, mecanum, alt flower | 2,650 / 4,399 / 2,649, 11–27 ms | 1,591–1,721, 7–11 ms | nothing |

Light is the 250k budget; for the six starter bots below goBILDA's mecanum the read also left out the
parts under 16 mm, as the editor's Light read of a big STEP does, and nothing was flagged in the gaps
they leave. Joined only within 0.05 in, every starter bot is still one group. Deleting the Offset
node measures exactly as the model without it; `withoutBodies` on its 7.2 M-triangle full mesh takes
97 ms.

In the production editor, offscreen: the Offset STEP read in 139 s and the Model step offered "5 parts
float 9.2 in away from the robot". Delete took the size from 25.7 × 17.7 × 17.6 in (over 18) to
16.5 × 17.7 × 17.6 in; Undo ("Undo: delete 5 parts") and Redo swapped them; a body picked in the
preview went with the Delete key; Restore all brought the offer back. The saved footprint is
16.53 × 17.66 in, the saved setup names no deleted body, and the re-opened robot offers nothing.

## Mesh quality

Measured 2026-10-03 on the REV and goBILDA starter-bot STEPs (distance from the occt mesh, area
sampled, offscreen renders under the match's lighting):

- **One error bound for the robot, no sloppy pass** (`engine/simplify.ts`). The per-group share
  plus `simplifySloppy` fallback shredded every goBILDA group and 88 % of REV's (holes through
  perforated plates, gears as blobs): p90 2.09 mm, max 15.9 mm at 84k triangles. One absolute bound,
  found by a doubling ladder and five bisection steps, with `Prune`: p90 0.66 mm, max 3.6 mm at the
  same count. The bake's refit and `liteMesh` use it too, over the robot and its moving parts at once
  (`simplifyLists`).
- ⚠️ **One simplifier call per BODY, not per colour.** Touching bodies share positions but never
  vertices (`weld` keeps them apart); in one call the coincident vertices are seams, and a small body
  touching a big one reads as joined to it, so `Prune` cannot take it and the bound climbs until it
  takes everything. Measured at 250k triangles against the full CAD: the goBILDA kit (face-split
  read) went from p90 30.8 mm (63 % of the surface over 3 mm off) to 0.45 mm (none over 3 mm), and
  in ONE colour from p90 44 mm to the same 0.45; REV 0.19 → 0.17 mm; both twice as fast. Bodies under
  64 triangles share one call per part. Smoke: blocks standing on a plate.
- **At a shape cap of 0.2 % of the model's size, small bodies go before the bound climbs**
  (`dropSmallBodies`): smallest first, never one over 8 % of the size. A floor of fasteners no
  longer coarsens every other surface.
- **Detail** (Model step): **Full**, the default, keeps every triangle ("Full detail" below);
  **Light** reads at `LIGHT_TRI_BUDGET` (250k), for a slower computer. Maximum (400k) is gone: Full
  looks better and Light costs less. A new choice re-reads the dropped files, which the editor keeps
  in memory while it is open, with the setup as it is (less what names bodies, and asked first when
  that loses a hand choice: "Deleting parts"), the placements put back and the front as it
  was found (an assumed front stayed "Detected" after a re-read); after a reload, or for a saved robot
  (its stored mesh is what there is), it applies the next time a CAD file is read.
- **Finish by colour** (`robotImport/finish.ts`): light neutral → metal 1 / rough 0.4, mid neutral
  → 0.5 / 0.45, dark → 0 / 0.6, saturated → 0 / 0.45. Every part was 0.05 / 0.55, which turned
  anodised aluminium to chalk. A stored mesh with the old pair is upgraded on load. The editor
  preview has a room environment so a metal has something to reflect.
- **The robot receives shadows** in BIOBUZZ 3D (`prepareImportedMesh`); it read as a flat cut-out.
- **Light: 250k triangles, stored compressed** ("Budgets"). The float GLB held 69k of the REV kit in 4 MiB
  (the bake refit the 81k simplification down). Compressed, REV at 248k is 2.08 MiB and goBILDA's
  BIOBUZZ kit 2.41 MiB. At 250k REV is its CAD to p90 0.17 mm, max 0.74 mm (p90 0.56 mm at 100k);
  400k and 600k gain 0.07 and 0.12 mm more. Rendered offscreen under the match's lighting against
  the old stored meshes: the omni rollers, the hubs' hex pattern, the flywheel's gear teeth and the
  perforated plates come through, and nothing of the quantisation shows. goBILDA's mecanum rollers
  are still faceted at 250k.
- **Not worth it (measured):** finer STEP tessellation (0.25 rad: twice the triangles in, the same
  error out at 250k; at Full, below), another crease angle (40° holds), the 48-colour cap (the kits
  have 12 and 13).

### Full detail

Owner, 2026-10-04: "the CAD import quality looks horrible, even with the best settings. Can you just
import it 100%?" Rendered under the match's lighting, the 250k mesh against all of goBILDA's BIOBUZZ
kit: the intake rollers' perforations, the omni wheels' rollers, the tyre tread and the ramp plate's
grid of holes are gone or broken at 250k and there at Full.

- **What is kept.** `simplifyModel` at `FULL_DETAIL` keeps the reader's every triangle, welded (the
  weld drops degenerate ones: 3,015 of BIOBUZZ's 5.66M) and creased, as `PreparedModel.full`; the
  preview draws it, the bake stores it, BIOBUZZ 3D draws it, the 2D top picture is drawn from it. The
  editor measures, finds moving parts and picks on `parts`: a simplification to about
  `MEASURE_TRI_BUDGET` from the same weld (`keepFull`), so a body id names the same CAD body in both,
  that keeps EVERY body (`keepBodies`: no `Prune`, no small-body drop, and a body that collapses
  anyway comes back whole, 1,152 of BIOBUZZ's 3,930, median 0.7 mm across, 50k triangles). A body the
  measured copy lost could be neither picked nor found moving, and would stand still in the full mesh
  while its wheel turned. The saved footprint, height and wheels of all three kits are the same at
  Full and Light to the 1/64 in.
- **`normalise` hands the full mesh in the model frame** (`shownParts`) for the newest orientation
  only. The preview draws it and tests a click against the measured copy, never drawn (`pickModel`): a
  ray through 6M triangles would cost a hover tens of times what it does.
- **The bake's mesh half runs in the import worker** (`bakeModelHere`): the robot-local frame, the
  split into moving parts (`splitMoving`, typed arrays now: a JS array per attribute and a `Map` per
  vertex took seconds on the static rest) and the GLB. A share file is added through the import
  worker too, and `creasedNormals` writes typed arrays (the same arrays out).
- **Measured** (offscreen production build, `realcadprobe.cjs --gpu --details Full,Light`, a 32-thread,
  63 GB machine shared with other sessions, RTX 4070 Ti SUPER). Frame time is the page's work in each
  animation frame with a one-pixel `readPixels` after it, so the GPU's share is in it: BIOBUZZ 3D test
  drive, the robot driving, 1315 × 703 (Extreme 1972 × 1054), median of each 6 s pass, two passes per
  tier with Full and Light taking turns. Light is the mesh the build before stored as Standard: the
  same GLB byte for byte for BIOBUZZ and REV; goBILDA DECODE's has the same 249,142 triangles and one
  more roller group, found on the Full copy before the switch to Light kept it.

| kit | detail | triangles | import | stored | save | re-open | Low | Medium | High | Ultra | Extreme ms |
|---|---|---|---|---|---|---|---|---|---|---|---|
| goBILDA BIOBUZZ (420 MB) | Full | 5,656,143 | 68 s | 27.0 MB | 2.5 s | 7.4–8.3 s | 2.5–2.8 | 4.0–4.5 | 4.2–5.1 | 4.5–4.8 | 7.3–7.5 |
| | Light | 249,482 | 69 s | 2.44 MB | 0.4 s | 0.9 s | 2.3–2.4 | 2.8–3.8 | 3.6–3.7 | 3.5–4.4 | 5.4–5.8 |
| goBILDA DECODE (390 MB) | Full | 6,236,842 | 71 s | 31.8 MB | 3.2 s | 6.7–8.4 s | 2.7–2.8 | 4.1 | 4.3–5.0 | 4.4–5.7 | 7.3–7.8 |
| | Light | 249,142 | 75 s | 2.44 MB | 0.4 s | 0.9 s | 2.2–2.3 | 3.0–4.3 | 4.1–4.5 | 3.2–3.9 | 6.1–6.4 |
| REV DUO DECODE (125 MB) | Full | 2,311,122 | 41 s | 10.2 MB | 1.4 s | 3.1–4.8 s | 2.4–2.9 | 3.6 | 3.4–4.7 | 3.3–3.7 | 7.5–7.8 |
| | Light | 248,634 | 33 s | 2.08 MB | 0.4 s | 0.9 s | 2.4–2.5 | 3.2–3.7 | 3.1–5.0 | 3.5–4.0 | 6.1–8.1 |

  On this GPU Full costs 0–2 ms a frame more than Light, every p95 under 9 ms. The import's renderer
  peak is occt's either way (3.3–3.6 GB). In the test drive the renderer holds 1.1 (REV) to 2.3 GB
  at Full against about 0.6 GB at Light (the editor's draft stays in memory for the way back), the GPU
  process 0.55–0.84 GB. The editor's orbit holds 1.6–1.8 ms a frame (Light 1.0–1.4); the import's
  longest main-thread task 0.42–0.76 s (0.27–0.83 s before: the roller search), 1.3–2.5 s blocked in all.
  A draft restored after a reload takes 0.9–1.6 s.
- **Re-opening a Full robot re-makes the measured copy** from the stored mesh in the import worker
  (weld, ladder, creases): the ladder's first rung of a `keepBodies` copy starts at the largest power of
  two under half the reduction asked for (8× on these kits), which took BIOBUZZ's preparation from
  8.0 to 4.8 s in Node and its re-open in the editor from 8.3–10.2 to 7.4–8.3 s. Still several
  seconds against Light's one. Reading the stored normals instead of creasing again would save
  another 1.3 s; the readers keep positions only, so that is left.
- **Tessellation: 0.5 rad stays.** BIOBUZZ read at 0.25 rad is 12.8M triangles (2.27×). Rendered 3 in
  across under the match's lighting, only the omni wheels' doubly curved rollers change (less
  faceted); every plate, hole, gear and tyre is the same. Twice the stored size, memory and drawing
  for that.
- **Open:** a slower GPU. Here Full costs at most 2 ms a frame; on an integrated GPU, ten or more
  times slower, the same mesh could cost tens of ms at Medium and up, and only Light helps (no lighter
  copy is stored for the low tiers). The relay's lighter mesh from a Full robot takes ~6 s in the
  import worker the first time a room asks (cached after).

## Practice tuning

`ImportedRobot.tune` (`ImportTuning`, `docs/area/robot-import.md`; coerced by `coerceTune` to
`IMPORT_TUNE`'s ranges and steps) lets a player set the numbers the sim would otherwise derive:
top speed, acceleration, turn rate (`driveParams`), the fixed aim's turn rate (`fixedAimTurn`), time
between shots (DECODE turret and fixed, BIOBUZZ turret and fixed, Chain turret), flywheel spin-up,
intake time (DECODE, BIOBUZZ), dumper reload (BIOBUZZ, Chain), turret slew (BIOBUZZ, Chain) and the
BIOBUZZ ramp swing (`bbRampDeployS`, which every ramp reader asks). Turn rates are stored in °/s.
The editor keeps it in `ImportSetup.tune` and `buildSpec` puts it on the descriptor; the fields and
their calculated values are `ui/tuneFields.ts`.

- **Every read is `tune?.x !== undefined ? tune.x : <the old expression>`**, so a robot without
  tuning steps byte for byte as before (the import pins hold unchanged). A tuned interval that a
  `world.time >= fireReadyAt` test reads is scheduled `FLY_FEED_TIME_EPS` early, or it slips a tick.
- **Practice only.** `Room.beginMatch` strips it from every setup (`stripTune`), custom and LAN
  rooms included: the room is everyone's, and a client without tuning would predict the untuned
  robot. Ranked and records never see an import at all.
- **A replay with tuning is format 4** (`REPLAY_FORMAT_TUNED`), so a build before it calls it
  `future` instead of re-simulating the untuned robot. Untuned imports stay format 3.
- **A retune is the same robot** to the library (`sameImportedRobot` ignores `tune`) and does not
  re-bake the mesh (the bake stamp leaves it out).
- **Settings:** this build sends `caps: ['robotImport', 'importTune', 'zeroPower']`; a save from an
  import build without the second keeps the stored tuning when the robot is otherwise the same
  (`keepTuneFromOlderClient`). The third is coast's (`docs/area/accounts.md`, "Settings sync").

## Relayed to a room (VISUALS RELAY)

The picture and mesh live on the owner's device, so a custom or LAN room relays them (`docs/area/netcode.md`, VISUALS RELAY has the wire, budgets and validation). What the importer owns:

**What a public room enforces, and where** (the index: each rule is written out in the bullets below or in `netcode.md`; a change to one must move every place on its row):

| rule | enforced by | also |
|---|---|---|
| a relayed 3D model is robot-sized, opaque, few draw calls, and the check's own work is bounded by the file | the room's `validateMeshGlb` at the last frame (server) | the viewer runs it again on the bytes it assembled AND measures the parsed template (`importedMeshFits`); the editor's Review blocks a model outside the box (`mesh-reach`). ONE box: `ROBOT_MESH_BOX_M` |
| nothing of a robot's look leaves its owner's device without a yes | the owner's client (`getShareOwnLook`: `ask` / `on` / `off`, fails closed) | the server cannot know; it only ever holds what an owner sent |
| the host may refuse imported robots (Allowed / Not allowed; a Public room starts Not allowed) | the server, every door, through `Room.allowsImportedRobots` | the client hides the cards and sends the standard robot |
| in a Public room only a signed-in owner's look is relayed, and watchers get the picture, never the model | the server relay (`mayShare`, `mayReceive`, `reconcile`) | the client says why (`ownLookTrouble`) |
| turning sharing off withdraws the look | the owner sends `visualDrop`; the server frees the owner's assets | people who already received it keep it until they leave the room |
| one source may not drain the relay: 24 `visualGet` a minute per source, machine-wide | the socket thread (`VisualGetGate`) | the viewer retries a `busy` later (up to 6 times) |
| a viewer may show any robot as an outline, and report a look | the viewer's own screen (Outline); the server names the robot on a `look` report | `ReportDialog` offers `look` only against an imported robot |
| a share file is held to what DSIM writes, and read only after a header check | `readShareFile`, `shareModelCheck` (`SHARE_MAX_*`) | the importer's drop box (`shareHeaderRefusal`, `SHARE_MAX_FILE_BYTES`) |

- **What goes:** the top PNG (every viewer, 2D is the default) and the GLB (BIOBUZZ's 3D view only). Caps: PNG ≤ 256 KiB with a side ≤ 1024 px (the bake is 512), GLB ≤ 1 MiB.
- **`liteMesh`** (`engine/lite.ts`, reached through `loadImporterEngine()`) makes the 1 MiB mesh when the stored one (≤ 128 MiB, tens of MB at Full) is bigger. It does NOT go back through `normalise`/`bake`: a re-measure could re-detect the wheels or the origin and land the mesh a hair off the footprint the sim was told about. It reads the stored GLB, simplifies the same vertices with the importer's simplifier, re-creases the normals and writes it back in the SAME stored mesh frame, so a viewer places it with `STORED_MESH_TO_ROBOT` exactly as the full one. Measured against real GLTFExporter output: 140k triangles, 2.5 MB → 0.9 MB, bounding box unchanged to 0.1 mm, both colours kept. It returns null below 400 triangles, and the relay then sends the picture alone.
- **The relay never gets the compressed stored mesh.** `liteMesh` always writes a FLOAT GLB (`exportStoredScene`, `floatGlb.ts`): a compressed mesh goes through it however small, whole when the float copy fits 1 MiB, else aimed from the float copy's size. From the REV kit's 248k stored mesh it makes 19.8k triangles in 0.97 MB (the old 69k float mesh gave 16k). A mesh that cannot fit the cap by eight times (a Full robot) is aimed from the float writer's usual 46 bytes a triangle instead of writing all of it as float to find out: from goBILDA's BIOBUZZ kit at Full (5.66M, 27 MB) 18.9k triangles in 0.89 MB, 6.3 s in Node (9.1 s writing it whole first), made once and cached (`meshLite`). The owner sends the library's file as it is only when `validateMeshGlb` takes it, which is a float mesh saved before (`libraryOwnAssets.mesh`). So nothing on the wire changed and no server needs a deploy. An older client holding a compressed mesh (from a share file) refuses it at its own validator and sends the picture alone.
- ⚠️ **THE LIGHTER COPY IS CUT FROM A MESH READ AGAIN** (`liteMesh`, 2026-11-29). It carries no `_body`, so
  a viewer cannot read a saved robot's axles again off it, and every other player saw the old ones. The
  owner's `liteMesh` runs `restoreSpinLines` on the stored mesh first (in the import worker, while the ids
  are there) and stamps every wheel, roller, flywheel, turret, ramp and fold `line: SPIN_LINE`, so viewers fetch
  nothing and draw the new bake's axles; an older client reads the same nodes and draws them too. A
  `meshLite` cached before is made again when its stamps are short (`glbLinesCurrent`, read off the GLB's
  JSON on the main thread). Client only: the wire, the relay's validator (`extras` is not looked into)
  and the server are unchanged. Smoke holds a lighter copy of a robot saved before to its turret's
  placement and its flywheel's shaft.
- **`meshLite`** is cached on the library record (`LibraryRobot.meshLite`, `meshLiteFor`, `putMeshLite`; the file key `<id>:meshLite`). `putRobot` drops it unless the save carries one, because the mesh it was cut from may have changed; `deleteRobot` removes it; `getRobot` returns it when present. It is never required.
- **A viewer sees what the owner's device would**: the relayed blobs are lent to the renderers' registry, which prefers a lent blob over the library, and are taken back when the room is left or the viewer turns "Show other players’ imported robots" off. A lent blob carries its LENDER (`registerImportedAssets(id, assets, lender)`): `''` is this device (the editor's draft) and always wins; `relay:<owner>` is a room's, and never replaces another lender's look for that id.
- **The relayed mesh must be what the float exporter writes and nothing more.** The relay's GLB check (`validateMeshGlb`) is an allowlist sized to `exportStoredScene`'s output: no glTF extensions, no images or textures, only POSITION/NORMAL/TANGENT/COLOR_0/TEXCOORD_0-1 and `_BODY` attributes, nodes with a mesh, children and a transform. The bake's own file (quantised, meshopt) is outside it on purpose. To relay that file directly, both extensions need field checks in `VISUAL_GLB_EXTENSIONS` AND a capability every receiver advertises, because older servers and clients run the old check; until then `liteMesh` stays in the path.
- ⚠️ **A RELAYED MESH MUST FIT ONE BOX, AND THE VIEWER MUST NEVER BE STRICTER THAN THE RELAY** (merge audit M-IMP-TRUST-01 and RI-01, 2026-11-26). The relay's GLB validator (`validateMeshGlb`: every drawn vertex, through its node's transforms, inside the box; opaque materials only; at most 1,024 drawn primitives; every position read once, so its work is bounded by the file: `netcode.md`, "Validation, twice"), the viewer (`importedMeshFits`, `renderImported.ts`, called from the slot's `load`) and the editor's Review all hold a model to **`ROBOT_MESH_BOX_M` / `ROBOT_MESH_BOX_IN`** (`robotImport/types.ts`, main-safe; `visualCheck.ts` re-exports them as `VISUAL_MESH_BOX` / `VISUAL_MESH_BOX_ROBOT_IN`): STORED frame x and z ±1 m, y −0.5..2 m, which is ±39.37 in sideways and −19.69..78.74 in vertically, robot-local, converted the way a mesh is. Real meshes span ±0.2 m and 0..0.43 m up. **Any change to the box moves all three.** The viewer measures the PARSED template against it before drawing (`prepareImportedMesh` sizes every geometry's bounds from its positions, `exactBounds`, because GLTFLoader trusts the file's `min`/`max`, and forces every material opaque; then `importedMeshFits`): a finite box inside `ROBOT_MESH_BOX_IN`, total surface at most `IMPORTED_MESH_MAX_AREA_M2` (100 m²; measured 0.85 to 1.49 m² from the 0.47 M to the 3.85 M triangle stress robots, since a mesh's area is its CAD's and finer detail adds none; this is what bounds overdraw, which the validator cannot, because a hostile mesh is random triangles), and no instancing, skinning, morph targets, points or lines. A mesh that fails is the placeholder (`state: 'none'`). It is the only check a share file's mesh and an older room ever meet (the relay's validator never saw them); it costs 5.5 ms on the 0.47 M-triangle stress robot, once per template. ⚠️ **Why the viewer's box is the relay's and not the robot's**: a box grown from the robot's own hull refused the model of a robot with a deployed ramp or a tall lift left out of the footprint (`ImportSetup.apart`) that the room had accepted, stored and served, so every screen drew a placeholder, the owner's drive included. So **Review blocks a model outside the box** (`mesh-reach`, Fix goes to the Parts on the Model step): `OrientedMeasure.reach` (the box of every part, `apart` included, model frame; set only when parts are left out, because nothing else can pass the drive base's own 18 in check) becomes `ImportMeasurement.reach` (robot-local inches) in `finishMeasure`, and `meshReachOver` holds it to the box less `MESH_REACH_MARGIN_IN` (0.1 in: the stored mesh is quantised and the room's copy is cut from it). The sentence names how far and on which side, and says to delete the parts or shorten them in the CAD. Smoke places its cases 0.1 m outside the box faces and asserts the relationship (`ROBOT_MESH_BOX_M`), never fixed numbers; a fixture fed to the relay's validator must be in METRES (a robot-sized box), not inches.
- **A turret's value runs on** (`turretValue`, `renderImported.ts`, 2026-12-17). The aim wraps at ±π; a part geared to the turret at a ratio that is not a whole number jumped by the rest of a turn at each wrap. The turret's value now moves the shortest way from its last, so it never wraps.
- ⚠️ **A SLIDE DOES NOT FOLLOW A PART THAT TURNS WITHOUT END** (`importedMotionNodes`, `renderImported.ts`, RI-06). A follower's travel is its leader's running value times the ratio (capped at ±100; the product was not), and a wheel, roller, flywheel or `spin` only ever adds to its value, so a relayed mesh whose slide followed one could carry a part across the field. `follow` is dropped from a `slide` whose leader is such a part, directly or through other slides. A turn is periodic and harmless, so a swing on a spin and a cascade of slides keep their follow. Still open (`renderRobots.ts`, not clamped): a slide's travel from a slide chain is bounded by the leader's amount times the ratio, up to 100 times; cosmetic (a part flies off), not a GPU cost.
- **A host that draws frames in one burst must wait for them.** The pictures and meshes load
  lazily (a draw asks, a later task delivers), which a live view never notices and the replay
  export did: it draws every frame before the browser gets a turn, so a file made from a viewer
  that had not shown the import yet opened on its silhouette. The export awaits
  `importedTopsSettled` (2D) or the scene's `assetsSettled` (3D, `importedMeshesSettled`),
  raced against `IMPORT_ASSET_WAIT_MS`, before frame 0.
- **Robot ids are unique within a room.** A seat may not hold an id another seat holds (`IMPORT_ID_TAKEN`). An import of a SHARE FILE should therefore mint a new id (`duplicateRobot` does), or two teammates who loaded the same file cannot sit in one room until one duplicates it. The one exception is the account's own active robot arriving on a second device (next section): one player holds one seat.
- ⚠️ **NOTHING OF A PLAYER'S IMPORTED ROBOT'S LOOK LEAVES THE DEVICE UNTIL ITS OWNER SAID YES** (2026-11-26). A robot's outline and measurements always go (the room needs them to play); its top picture and the lighter model are CAD, which FTC teams keep private before events. `getShareOwnLook()` (`importVisualsPref.ts`, key `IMPORT_SHARE_KEY`, per DEVICE and not in the synced settings, so a new device asks for itself) is `'ask'` until answered, then `'on'` or `'off'`, and **fails closed**: absent or unreadable storage, or any value but the exact `'1'`/`'0'`, is `'ask'`. `maybeUpload` and the frame loop both do nothing unless it is `'on'`, on every path (join, reconnect, a robot change, a room going Public or Private, a page that loads with an answer stored); `'ask'` and `'off'` send nothing. Asked once, in `ShareLookDialog` (`Lobby`, when this client is seated with an import on the wire in a room that relays and the answer is `'ask'`): default focus, Escape, a click outside and the pad's B all mean **Keep it private**, and neither button is `.primary` (the pad's Y presses the first primary). Changeable at any time, either way, in `ShareLookRow` ("Share my imported robot’s look in rooms"), drawn in the lobby's Your robot section (where the dialog points), Configure ▸ Network and the importer's Review step; turning it Off in a room withdraws the look (`visualDrop`). The lobby's "isn’t shared" status line is not drawn for Off: the row's own Off line says it. The one `ImportVisualsClient` the app builds passes the real reader; the class's own default is `'on'` for a client a test builds with assets of its own, and smoke pins that `src/` constructs exactly one.
- **Turning sharing off withdraws the look** (`shareChanged`): the upload in flight stops, what the room confirmed is forgotten, and one `{ t: 'visualDrop' }` goes, only when something may be held and only to a server that advertised `'imports2'` (`setDropSupported`, set by `Lobby.wire` from `roomServerHas`). Viewers who already received it keep it until they leave. Turning it on again uploads afresh. Another tab's answer arrives as a `storage` event, so the room this tab is in is withdrawn from as well. A `visualReady` for this seat that arrives after the switch is ignored, so it is not counted as held.
- **The owner's line** (`ownLookTrouble`): a seat that holds an import, in a room that relays, on a device whose answer is `'off'` reads `{ kind: 'top', reason: 'private' }` ("Your robot’s look isn’t shared, so others see its outline."); a Public room's `'signin'` refusal reads "…: sign in to share it here." (it refuses every frame, so no other kind is tried). Both ≤ 64 characters.
- **Outline, per robot, for this room session** (`setHidden`/`isHidden`/`subscribeHidden`, the lobby card's button for another player's imported robot, shown to seats and watchers, absent when "Show other players’ imported robots" is off because everything is an outline then): hiding drops that owner's downloads in flight, takes back what was lent for its robot and asks for nothing more of it; showing asks afresh. It is this screen's alone (nothing is sent), is keyed by client id so a seat that rejoins is a new one, and `reset()` (another room's transport) clears it; a lobby/match hand-off on the same transport keeps it. The button is a `.ds-seg` toggle (`on` and `aria-pressed` together, so the pressed state is drawn and announced; `docs/area/ui.md`, the room card).
- **The host's "Imported robots" setting, as the client sees it** (netcode.md has the wire): `RoomSettings.importedRobots === 'off'` from the roster. `Lobby` then offers no imported cards, sends `standardRobotFor` on the wire (`wireSpec`, which reads a ref because it runs inside handlers registered once) and says "The host turned imported robots off here, so you are using your last standard robot." in "Your robot" (and the bar). A PUBLIC room this client creates starts off on a server that advertises `'imports2'`, so the creator sends the standard robot (an older server never turned it off, so nothing changes there). A joiner refused at the door with `error.code === 'imports_off'` and no seat yet (`lobby.clientId === ''`) remembers the room code for the tab (`hostOffRooms`), disposes the refused client and joins again on a NEW socket with the standard robot, once per room: **never a second `join` on the refused socket (RV-04)**. The host's own row (`RoomHostPanel.imports`: the server has `robotImport` and `imports2`, the importer is open, not a record or LAN room) is Allowed / Not allowed; Not allowed is disabled while any player's spec is imported (the server refuses it anyway).
- **A refusal is retried only where it can change** (`importVisualsClient.ts`). A `busy` answer to a download (the viewer's serve window, shared by every signed-out seat and watcher on one address, or the machine-wide get gate) is held and asked again 20 to 60 s later, jittered, up to 6 times per (owner, kind), counted apart from `MAX_ASKS`; every other download refusal is final. `reset()` and turning the viewer preference off cancel a pending retry. A `'signin'` refusal of this seat's own upload (a Public room, a signed-out owner) is offered again ONCE when the roster shows the room Private (`noteListed`), and not again until the room has been Public in between; an account cannot change on a connection, so signing in is a new seat (`onWelcome`), which forgets both.
- **Reporting a look**: `ReportDialog` offers "Offensive robot picture or model" (`look`) only once the picked driver is imported (`drivers[].imported`, read by `Results` off the match's setups), and clears it if the pick moves to one who is not. An older server drops the reason silently. The SERVER names the robot on the stored report (`Room.resolveReport`, `lookReportDetail`: `[<name> <id>] <detail>`; `docs/area/accounts.md`), never anything the client sent. Accepted gaps, by design: a moderator cannot SEE a reported look (looks are never stored), there is no automated image check, and no per-account "may not share" switch (suspension is the tool); what strangers can be shown is the picture only, and only from a signed-in, reportable account.
- **The owner is told when its look does not reach the room** (`ImportVisualsClient.ownLookTrouble`, `ownLookLine`): a room refusal (out of space, a file it cannot use, an id taken, an upload it never confirmed), a model not on this device, or one out of date here. The custom-room lobby says it in ONE line in place of the robot's build line under "Your robot", so the section does not move; every line is ≤ 64 characters (smoke `visuals/owner`).
- **Only a look made for the robot the seat holds is sent.** The owner compares its library record's descriptor with the seat's (`OwnAssets.describe`) and sends nothing for an out-of-date copy; a VIEWER whose library holds an out-of-date copy of another seat's robot takes the relayed look instead of its own (`has(id, imp)`).
- **The relay client stays in `main`** (it was a candidate for a lazy chunk, lane 8, 2026-10-02 re-measured: 9.0 KB minified, 3.3 KB gzip of its own). Every call into it is synchronous and arrives on the socket's message path (`bind`, `release`, `onWelcome`, `noteRoster`, `handle` from `LobbyClient` and `ServerSession`, `setOffered`/`setGame` from the lobby) and the lobby reads `ownLookTrouble()` while rendering. A lazy chunk needs a stand-in that holds the transport, the offer, the game, the seat and the last roster, queues the frames that arrive while the chunk loads, and replays all of it in order: a SECOND state machine beside the real one, whose bind/release/reset ordering is exactly where this layer's bugs have been (a hand-off between the lobby and the match keeps the state, another transport clears it). About 2 KB of gzip in a ~1 MB entry chunk does not pay for that. Revisit only with a test that drives the stand-in through a lobby-to-match hand-off and a reconnect.

## The active robot across devices (`libraryIds.ts`)

The ACCOUNT syncs the active robot's SPEC (`settings.spec.imported`: id, hull, mechanisms) and never its model; the mesh and pictures live in each DEVICE's library under `ImportedRobot.id`. So device B receives device A's robot as a spec its library cannot answer for ("Model not on this device"), and B's fix is to import the share file A exported. The rule, all of it in `src/robotImport/libraryIds.ts` (types only, main-safe):

1. **A record answers for an id** when it has that id, or failing that, when it was added from a share file that carried it (`sharedFrom`): `libraryEntryFor`. Everything that turns `spec.imported.id` into a library record reads it: the robot page (`Menu.tsx`), the lobby's picker, the library actions (`useImportedActions` takes the list), and the library's own `topFor`/`meshFor`/`meshLiteFor`/`putMeshLite` (`answeringId`), which is what the renderers and the room relay ask.
2. **A share file whose robot IS the account's active robot keeps the active id** (`planShareAdd` → `adopt`). "Is" means the same descriptor whatever its id (`sameImportedRobot`), not the same file id: a teammate's copy of a file has its own id, and their second device must adopt THEIR id, which the file does not carry. The record's spec is the account's active spec (the file brings the model), so the add changes nothing that syncs. An older copy of it here under another id is retired.
3. **Any other share file gets a fresh id per device**, or the replace / keep-both question when this device already has the file's robot. Unchanged since 6035eca6.

   **The name, team name and team number** are fields at the top of the Imported robot panel (2026-11-06; before that a ✎ on the card opened an Edit details dialog, and before that the panel had Rename). Each writes `updateIdentity` and, for the active robot, `settings.spec` in the same step, on Enter or when focus leaves; it never touches `spec.imported`, so `sameImportedRobot` is unaffected and nothing re-syncs a model.

4. **An EDIT saves under the active id when the record answers for it through `sharedFrom`** (`editSaveId`). A copy added from a share file before rule 2 has an id of its own; rule 1 offers it for editing, and saving it under its own id made the edit the active robot under a NEW id, which synced (the ping-pong again, reached by editing). The editor's Save writes it under the active id and deletes the old record.
5. **An OUT-OF-DATE copy is never drawn, sent or re-applied.** Edited on device A, the robot reaches device B as the same id with another descriptor, while B's record still holds the old model. The library says what a record holds (`descriptorFor`); the asset registry keeps the descriptor each picture and mesh came with and answers `null` to a reader that passes another version (`importedTopImage(id, imp)`, `importedTopUrl`, `importedMeshBlob(id, imp)`; the 3D mesh slot is keyed by the descriptor too), so the robot draws as its footprint; the relay's owner sends nothing for it (above). The robot page compares the record with the active robot (`sameImportedRobot`): the hero shows the footprint, ONE line at the top of the panel body (it arrives in the same render as the record's facts) says the model on this device is out of date and to import the robot's newest exported file, and the panel head's "Edit in the importer" becomes "Import the file" in the same place (an edit would save the old version over the new one). Picking the card that answers for the active robot (robot page, lobby) is a no-op, since applying the old record's spec would revert the account. Importing the newest file adopts it (rule 2) and replaces the record.

⚠️ **Never let an add, an edit or a pick on one device change the active id behind the player's back.** Before this rule a share-file add always minted an id and made it active; the new id synced, A's own robot became "not on this device", re-importing on A moved it back, and the id ping-ponged between the devices. Smoke plays the two devices out (`imports/library ids`, and `stale copy:` for rule 5).

⚠️ **AN OLDER CLIENT'S SETTINGS SAVE NO LONGER STRIPS THE IMPORT** (`src/net/settingsKeep.ts`, `docs/area/accounts.md` "Settings sync"). main, and alpha until this branch merges, rebuild the spec field by field in `coerceSettings`, and `/api/user/settings` stored what it was sent, so any save there dropped `spec.imported`, `lastStandardSpec` and imported loadouts. This build sends `caps: ['robotImport']` with the save; a save without it is merged per game with the stored blob: the stored imported robot is kept when the incoming one is it minus what the older build cannot read (every field it sent equal), with its last standard robot; any change made there stands. Measured with the real main and alpha coercers (all three games, archived loadouts, a game switch on the older build). ⚠️ One robot an older build CHANGES rather than strips: a BIOBUZZ fixed launcher reads as a turret there (and its mass moves), so that save is a real change and the import is not re-attached.

**The library is not created by looking.** `indexedDB.open` makes a database that is not there, and the renderers ask the library the first time any imported robot is drawn, so a viewer in a custom room who never imported anything got an empty `decodesim.robots`. Every READ (`listRobots`, `getRobot`, `topFor`/`meshFor`/`thumbFor`/`meshLiteFor`, `descriptorFor`, the drafts) first asks whether it exists (`indexedDB.databases()`, else an unversioned open whose upgrade from version 0 is aborted) and answers "nothing here" when it does not; only a write creates it. Smoke `library:` drives both ways of asking against a stub.

## The importer UI (`src/robotImport/ui/`)

Route `/<game>/configure/robot/import[/<id>]` (`App.tsx` matches it BEFORE the configure section
pattern, or `import` reads as a section name). Four steps: Model, Drivetrain, Mechanisms, Review.

**Two halves, two chunks.** The robot page is in `main`; the editor is lazy.

| main (the robot page, the lobby, Modes) | lazy (`ImportEditor-*.js`, route `importerui`) |
|---|---|
| `pageCopy.ts` (row, panel, dialog strings), `handoff.ts` (files handed to the editor, the one-shot notice, the `dsim-robot-library` BroadcastChannel), `useLibrary.ts`, `ImportedRobots.tsx` (row, panel, actions) | `ImportEditor.tsx` and the five steps, `copy.ts` (every editor string), `editorModel.ts`, `placement.ts`, `draftStore.ts`, `TopDownMap.tsx`, `PreviewPane.tsx`, `useHandleGrab.ts`, `src/ui/importer.css` |
| reached by `import()` on a click: `LibraryDialogs.tsx`, `exportRobot.ts`, `shareFile.ts` | |

- ⚠️ **A main-side file must not import `geometry.ts` or `ui/copy.ts`.** Rollup puts a module
  imported by `main` wholly in `main`, so one static import moved the measurement code (8 KB)
  and the editor's strings into every page load. The robot page uses `polyBounds` from
  `src/sim/imported.ts` and `pageCopy.ts`. A smoke check greps for it.
- ⚠️ **Three more things stay OUT of `main`, and each was in it once** (`npm run bundleaudit` is
  what noticed). (1) `library.ts` (IndexedDB) is reached only by `import()`: the renderers' asset
  seam and the visuals relay's client both do it that way, and its `library` route reading
  `absent` means someone imported it statically. (2) The relay's PNG/GLB validators are
  `src/net/visualCheck.ts`, imported statically by the server (and so by the LAN host worker) and
  by `import()` from the client, which needs them only when a look is uploaded or received; put
  them back into `importVisuals.ts`, which `api.ts` and `protocol.ts` import for a capability
  string, and ~12 KB of minified code is in every page load. (3) The per-game placement checks
  (`<game>/importChecks.ts`) are reached only through `src/games/importMechChecks.ts`, which only
  `placement.ts` (this editor) imports; they are not on `GameSimModule`.
- **The editor works in the MODEL frame** (wheels, handles, the map); `ImportedMech` is stored
  ROBOT-local. `placement.ts` converts (`mechRobotToModel`, and `mechModelToRobot` in
  `geometry.ts` on the way out) and wraps lane 2's `mechHandles` / `defaultImportedMech` /
  `validateImportedMech` (all three from `src/games/importMechChecks.ts`). The mount pickers (`intakeMount` …) still decide WHICH edges exist;
  the map only places them. A player's placement is never moved by a later default.
- **Wheels: two layouts** (`ImportSetup.wheelLayout`, `editorModel.ts`). RECTANGLE: the four
  wheels sit on four lines (front and back axle, left and right side); a drag, a key, the pad or
  a field moves the two lines through a wheel, so the four are always an exact rectangle, and the
  lines stay 1 in apart. Its fields are Wheelbase, Track width, Centre forward and Centre left
  (the wheels' centre from the footprint box centre), step 1/16 in; each sets exactly what was
  typed (`setRectNumber`), size about the centre, centre with the size kept. FREE: one wheel at a
  time, with its Forward and Left. A POINTER drag snaps onto a floor contact within 0.4 in, else
  to the 1/16-in grid; keys stay 1/4 in and Shift 1/16 in. The old Mirror toggle is gone: the
  Track width field changes the track about the wheels' own centre line.
- **Lining up detected wheels** is the measurement's (`finishMeasure`), so every path (a units
  change, Use detected wheels, a re-open) agrees: in `rect` any detected four become the
  rectangle of their averaged lines; with no layout picked yet, only when each line's two wheels
  are within 0.75 in (`WHEEL_SQUARE_TOL_IN`), and the note and the Wheels fact say so; `free`
  never. Squaring an exact rectangle is the identity, so a robot detected square measures bit for
  bit as before. Placed wheels are never moved by it.
- **The layout persists with the setup**; absent (setups from before it, a new file) it is read by
  `wheelLayoutOf`: a rectangle when the wheels are one (placed ones exactly, detected ones within
  the tolerance), else free, so nothing placed by hand moves. A wheel placed writes the layout it
  was placed in. Picking Rectangle lines placed wheels up on their averaged lines; picking Free
  moves nothing placed (detected wheels then show as found). The measurer's light-half cache is
  keyed by the layout too.
- **`NumberField` commits only an edited value.** It shows the value rounded to its step and
  snapped that on every blur, so a Tab through a wheel field moved the wheel.
- **Re-opening a saved robot re-reads its STORED mesh**, not the source file (the library does
  not keep it), so the setup is units `m`, up `+y`, quarter turns 0, and the placements are the
  saved ones converted back to the model frame.
- **Drafts.** `decodesim.robots` v2 adds `drafts` and `draftModels`. Key
  `<game>:<editId | new>`. The document is written 800 ms after the last edit; the parsed model
  once. A draft is deleted on save, on Discard, and with its robot; `listDrafts` prunes any older
  than `DRAFT_MAX_AGE_MS` (30 days). The robot page's add card turns into Resume import while
  one exists.
  ⚠️ **A draft write that fails is said** (`draftStore.ts` `onDraftSaveFailure`). A draft is one
  transaction, so a full device keeps neither the document nor the model, and every later edit fails
  the same way; it used to log and nothing else, so "a reload loses nothing" was false exactly when
  storage was short. The editor is told once per change (failing, then recovered), and on mounting
  while failing (a test drive comes back to a store that is still failing). The status line shows
  `COPY.draftNotSaved` ahead of the step title, once a model is read, until a write lands. The failure
  line is reset when a draft is dropped or a new one is created.
  ⚠️ **`flushDraft(key)` RESOLVES TRUE ONLY WHEN FORGETTING THE IN-MEMORY COPY LOSES NOTHING** (the write
  landed, or nothing is pending and it is already on the device; false while a write is failing or the
  model has not been stored), and every draft with a write pending is also flushed on `visibilitychange`
  to hidden and on `pagehide` (the 800 ms timer alone lost the last edits of a closed tab).
  ⚠️ **A SAVED ROBOT THAT WAS ONLY OPENED IS NOT A DRAFT** (M2, RI-02). `EditorDoc.edited` is set by
  `withEditMark` on the player's own edit (`update` with `how !== 'auto'`) and on a file the player read
  over the document, never by the editor's `'auto'` edits or by opening a saved robot's stored mesh
  (`readModel` with `savedModel`). `draftStore` writes no draft for an edit (`editId`) that has neither
  the mark nor a stored model (`untouched`), and `flushDraft` counts it safe to forget: opening a robot
  used to write the whole document, and at Full detail tens of MB of model, 800 ms later, and every
  later open then said "Restored your unsaved changes" for changes that were none. The line shows only
  for a document with `edited`; `sameDoc` ignores the mark. A draft written before the field has no mark
  and is restored without the line, never discarded (it may hold real edits).
  ⚠️ **FILES HANDED TO THE EDITOR GO OVER THE STORED DRAFT, NEVER IN ITS PLACE** (MIMPUI-14). The boot
  effect reads the stored draft (`restoreDraft`) whether or not files were handed (the robot page's Resume
  card drop) and only STAGES them (`stageHandedFiles`), so the Model step offers Keep current model or
  Start import and nothing is replaced before the player picks. Before, handed files skipped the restore,
  a fresh document was kept, and the 800 ms write replaced the stored draft. The files are held in a ref
  (`handedFiles`) until a boot that was not cancelled has finished, because `takeHandedFiles` is one-shot
  and the boot now awaits IndexedDB (StrictMode's dev rehearsal otherwise cancels the boot that took
  them). `fromDisk` (no draft in memory and no files) still decides the step; `restored` (no draft in
  memory) decides the restore and the note.
  **An edit's restored changes are announced** (MIMPUI-15a): a stored EDIT draft (`doc.editId`) restored
  from this device shows `COPY.draftRestored` in the step panel's status line (not on Review, whose line
  is the to-fix count) until the player's next real edit or a new file read. **`updateIdentity` keeps the
  edit draft in step** (MIMPUI-15b): in the same transaction it rewrites `spec.name`, `teamName` and
  `teamNumber` of the robot's edit draft (`<game>:<id>`, the editor's `draftKey`, written out in
  `library.ts`, which may not import `ui/`) and nothing else of the draft (`updated` included). Any new
  door that changes a saved robot's identity must go through it, or a restored draft puts the old name
  back on the next Save. Known gap: an editor holding the robot's draft in memory (`liveDraft`) is not
  reached; Back releases it, so only a rename made while the editor is mounted could hit it, and the
  robot page is not.
  ⚠️ **PERSISTENT STORAGE IS ASKED FOR ONLY FROM THE SAVE CLICK** (`askPersistentStorage`, `library.ts`,
  MIMPUI-07 and M7). The stored mesh is the only copy of an imported robot (the account syncs the spec,
  never the model), so the editor's `save` asks `navigator.storage.persist()`, synchronously, before the
  bake, never awaited, and NEVER from `putRobot` or `putDraft`: Firefox shows a permission prompt, and it
  used to appear from the draft timer with nothing on screen to explain it. Once per device: `persisted()`
  first, then a marker (`meta:persist-asked` in the library's `files` store) written BEFORE the browser is
  asked, so a prompt closed or a tab shut on it is not shown again. Best effort: no API, a refusal or a
  throw changes nothing. A robot added only from a share file is not asked until the next Save.
- ⚠️ **A share file's `setup` is judged as a whole** (`isImportSetup`, `shareFile.ts`). Only `apart`
  and `motion` were checked, the rest stored as another player's file wrote it, so a file without a
  `drive` was added to the library and then threw in `buildSpec` on every render of the editor, and the
  error boundary replaced the page each time that robot was opened (the wrong-game "set it up for"
  path hands `drive` on from the same payload). The `drive` is REQUIRED (known drivetrain, motor and
  wheel choices, finite positive ratio and mass); the detail, hull vertex count, wheels, layout, bands,
  tuning and body lists are held to what the editor writes when present, and an absent optional one
  stays absent. `units`, `up` and `yaw` are not read: both ways in replace them. A refusal is
  `bad-payload`, and `ImportEditor` shows its own sentence rather than "not a STEP file".
- ⚠️ **Review blocks what `coerceImported` would refuse.** A spec whose import `coerceImported`
  drops (a side under `IMPORT_MIN_SIDE`, an area under `IMPORT_MIN_AREA`, a sliver) saves fine
  and then plays as its parametric fallback with no word said. `reviewItems` blocks whenever the
  built spec has no `imported`, so a new refusal there is covered without a new item.
- ⚠️ **REVIEW BLOCKS WHEELS AT THE FOOTPRINT'S EDGE** (`origin-edge`, E6). The origin (the wheels' mean)
  is the pinned centre of mass. `coerceImported` recentres the hull when the origin is under
  `IMPORT_ORIGIN_MARGIN` (1 in) inside it, but the bake still frames the mesh and the top picture about
  the measurement's origin, so the model would sit off its collision hull. `reviewItems` therefore blocks
  (Fix goes to the Wheels on the Model step) whenever `polyPointDepth` of the origin in the descriptor's
  hull is under the margin: **it fires exactly when the coercer would move the hull, so keep the two
  tests identical.** Review also blocks a model outside the relay's box (`mesh-reach`, "Relayed to a
  room") and carries, under the identity fields in every game, the owner's share switch
  (`ShareLookRow`, the same row as in Configure ▸ Network and the lobby; there is no sharing paragraph).
- ⚠️ **THE EDITOR'S STATES, AND THE WAY OUT OF EACH** (the table is the header comment of
  `ImportEditor.tsx`; keep it true when a state is added, and every row's exits must be real buttons that
  keyboard and pad reach). (E1) **An error over a loaded model is a BANNER above the step, never the
  step**: `ModelStep` draws the drop box in place of the step only when there is no model, a read is
  running or files are staged; an `error` with a model loaded shows Dismiss and the error's own action
  (Try again, Set it up for …) and leaves Units, Up axis, Front, Wheels, Parts and Detail reachable. A new
  state that can put the editor in "error with a model" must clear on leaving the Model step or on a new
  read. (E2) **Leaving stops what runs, then lets the model go**: the unmount cleanup bumps `gen`, aborts
  `importAbort` (the read's worker pool, or a share file's import worker, which has its own
  `AbortController`), flushes the draft and, once it is on the device, calls `forgetLiveDraft` and
  `releaseModel` and unregisters the lent pictures. A test drive is the one exception
  (`leavingForDrive`, which lapses after 10 s in case the App declined the drive): it comes straight back
  to the same document. `mountedEditors` (per draft key) keeps StrictMode's rehearsal remount and a Resume
  that beats the flush from losing the draft. Consequence: after Back, Resume reads the draft from
  IndexedDB like a reload, so the undo history and the source files (a Detail re-read) are gone, which is
  the price of not holding every triangle for the session. (E3) **Nothing stores or drives the old model
  while a file is read**: header Save, Export, Test drive and Review's Save are disabled while `phase` is
  set, with `COPY.waitRead` as their title (the other steps say a read is running in theirs), and a read
  that lands after a save is ignored (`gen` is bumped before the draft is dropped). (E4) **A model that
  cannot be measured has a way out**: `measureBroke` (the measure worker rejected, `normalise` threw, or
  the player cancelled "Measuring…") replaces "Measuring…" with `COPY.measureFailed` and keeps Choose
  another file, Discard (shown whenever a `model` exists), Undo and Back reachable; an engine that never
  loads for a restored draft says so with Try again (`engineDown`). `EditorBoundary` wraps the editor:
  Back to Robot, or Discard this import after a confirm. A draft read back from the device opens on the
  Model step, so a step that crashes does not crash again on resume; a live draft (a test drive's return)
  keeps its step. (E5) **A model with no extent is a failed measurement** (`modelHasNoExtent`, W-2): no
  triangles or no finite vertex (a damaged stored draft) is measured by the engine as `empty`, and the editor
  ends it as E4 does, in the memoised measurement (`freshRes`) and in a fresh read (`readModel`, which then says
  the first read's measurement sentence); never as a 0 x 0 x 0 in robot that "fits". A model the player emptied
  (every part deleted or left out) is not this: it has Undo and Review's block. The panel title must not say
  "Measuring…" over the failure. (E6) **A Detail re-read leaves the player on the step they are on**
  (`stepAfterReread`, W-3): it is the same file at another detail, so Review stays Review; only a model with
  no footprint goes to the Model step. A new file starts on the Model step.
- **A FIRST READ THAT FAILS IN THE MEASUREMENT SAYS SO** (`readFailureText`, M3). The sentence is the
  engine's `ImportError` text, else one line naming the Detail when a Detail change failed (`COPY.detailFailed`; the
  model on screen stays), else, when the file read fine and its MEASUREMENT failed,
  `COPY.readMeasureFailed` ("Couldn’t measure …. Close other tabs and try again, choose Light detail
  (only at Full), or choose another file."), else the generic read failure. Exporting the file again
  cannot fix a measurement failure, so it is never offered. `readModel`'s catch releases the model
  (`held`) first, so the measure worker holding a copy of every triangle does not wait for two more
  models to evict it.
- ⚠️ **`computeBands` gives up above 1.5 × the 18 in cube** (`BAND_MAX_HEIGHT_IN`). Its cost
  grows with the cube of the slice count; a model in the wrong units (381 in tall) took 42 s
  and froze the editor between two clicks on Units. A robot that tall is refused anyway.
- **Undo and redo** (`editorHistory.ts`): Undo and Redo in the editor's header, Ctrl/Cmd+Z, and
  Ctrl/Cmd+Shift+Z or Ctrl+Y. The keys are left to the browser in a text or number field, a select
  or an editable region, which have their own undo. Past and future are stacks of `EditorDoc`
  snapshots, at most 100.
  - `update(fn, how)` is the PLAYER's edit unless `how` is `'auto'`. A player's edit is a step named
    by `how.label` (the button's title), and edits with the same `how.key` each within 600 ms of the
    last are one step: a handle dragged, a slider, a name typed. An edit that changes nothing is no
    step, and a run that ends where it began (a pad grab cancelled) leaves none.
  - ⚠️ **What the editor does by itself is `'auto'`**: the placements defaulting in, the moving-part
    finders and `buildFromCad`, a step change, a Detail change and the re-read's restore. An auto edit
    is never a step and leaves the redo stack alone, so an effect that runs again after an undo (the
    placements re-defaulting once `mech` is null) changes neither stack. A new `update` call records
    by default: pass `'auto'` when no player made the change.
  - An undo restores the setup, the placements and the spec (`restoreDoc`); the measurement follows
    the setup as it does for any edit. The step stays where the player is, and so does what belongs to
    the file (`detected`, `source`, the notes). **Detail is not a step**: it re-reads the file, which
    can take minutes, and the model is not in the document, so the history goes on across the change.
    ⚠️ **UNDO KEYS ON THE READ, NEVER ON THE DETAIL NUMBER** (`EditorDoc.readId`, raised by `readModel`
    each time a model lands; `restoreDoc`). A snapshot of another read gets the body-keyed fields of
    the document in memory; one of the same read is restored whole. The Detail is written when the
    new model LANDS (written as the read started, a read that failed left the choice on a Detail not on screen, and
    choosing it again did nothing), so an edit made while it runs holds the old number and ids, and a Detail change with no files (after a
    test drive) changes the number but not the model. Absent `readId` (an older draft) means no read has
    landed since it was restored. ⚠️ **AN UNDO STEP IS NEVER A NO-OP** (`foldAcrossRead`, applied when a
    re-read lands): every snapshot then belongs to the old read, so a step whose only change was in its
    body-keyed fields (a row edited while the read ran) would undo nothing under a label that names it;
    such steps are folded out of both stacks. Undo and redo are edits: they clear the re-read line.
  - The history is `LiveDraft.history`, in memory only: a test drive keeps it; a reload, a new file
    or another library robot starts it empty. Undo and Redo wait while a file is read or the model
    baked.
  - Proof: the `import UI undo` checks in `npm test`, and `scripts/robot-import/undoeditor.cjs`, which
    drives the production editor offscreen (two edits, two undos, two redos, a units change, a Detail
    change, a handle stepped by keys) and reads the persisted draft after each.
- **Save from any step** (2026-11-06, owner: "as streamlined as possible"). The header carries Save robot
  (Save changes for an edit) on every step but Review, whose footer has it with Test drive and Export.
  A model the importer read right then needs no step walked through: drop the file, look at it, save.
  It waits, like Review's, for no block and no measurement, and for what the editor reads by itself
  (`autoDone`: a new file's build, then its moving parts, each an effect a render after the last), so
  a save from the Model step never stores a robot half-read. ⚠️ It is a plain `.ds-btn`, not `primary`:
  the pad's Y presses the first `.ds-btn.primary` on the page (`PadNavLayer`), which must stay the
  step's Next. It is its own item in the header, after the Undo/Redo/Discard group; under 560 px the
  four do not fit a line, so it moves up beside Back and the group wraps under them whole
  (`.ds-import-headsave`), rather than leaving Save alone on a third line. Checked end to end in the
  production editor: what it saves from the Model step is what the five steps save (wheels, moving
  parts, build).
- **Test drive** passes the draft's spec to `GameView` (`testDrive`), frozen at mount: free
  drive, its own assists, the default start, no other robots, no Zenith auto. Leaving the
  match returns to the editor route, and the draft is flushed first, so nothing is lost.
- **Layout** (owner, 2026-11-05). Where the editor's container is 860 px or wider, the step body and
  its buttons are one column (`.ds-import-dock`, 19 to 24 rem) left of the 3D view, and the step rail is
  its own centred row above both. The page widens by that column (`.ds-main:has(.ds-import)`, 1080 to
  1480 px), so the view keeps its width where the window has room: 435 to 1061 px wide at 1920. Narrower,
  the dock is `display: contents` and the grid stacks as before. Nothing overlaps the view, so the
  model is centred in it (an inset for a dock over the view was always 0, and is gone).
- **Placements in 3D** (Mechanisms). Every placement is a handle over the model (`engine/gizmo.ts`):
  a click picks one, the gizmo's arrows drag it. Keys, while the pointer is on the view or a grab is
  on: G grabs (the handle follows the pointer until a click or Enter); X, Y or Z locks an axis (again:
  unlocks; mid-grab, the grab goes on along it); Esc puts a grab back where G was pressed, else drops
  the lock, else clears the pick. The launcher, else the first point, is picked ONCE on entering the
  step: a pick that came back whenever none was set made Esc jump to the launcher. The map and the 3D
  view both write through `mechMove.ts` (`moveHandle`): a point stays within 12 in of the footprint's
  centre (`REACH_IN`), its height inside `zRange` (the game's window under the robot's top, the height
  slider's own range). The handle list is memoised (`gizmoState`): the preview compares it by
  identity, and a new one every render rebuilt every handle mesh on every render and drag frame.
- **Keyboard and pad reach every control but picking CAD parts** (MIMPUI-16, deliberately left): clicking a part in the 3D view to choose it is mouse-only. Every other control is a real button or field, the file pick is the OS dialog, and CAD import is a desktop workflow. A roving Parts list (arrows move through the bodies, Enter picks) is the fix if it is wanted, about a day's work.
- **The preview takes a fresh `<canvas>` per controller.** Re-using one after `dispose()`
  (which forces a context loss) threw `Cannot read properties of null (reading 'precision')`
  on the next mount. A lost context falls back to the top-down map.
- **The pictures come from the engine**: `bake` on save, and for a shared `.dsim.glb` added as it is,
  `renderTop` / `renderThumb` on its parts moved by `STORED_MESH_TO_ROBOT`. Never a UI-side render.

## Proving it

- **The public-importer rules** are held by `npm test` ("imports/public:", "L2.*:", "L3.*:", "C1:" and the
  engine hardening checks "D*:", "E*:", "M*:"), `npm run test:workers` (the host setting, `visualDrop`,
  the report robot and the get gate across the thread, on both server shapes) and `npm run dbtest`.
  Derived constants are asserted by relationship (`SHARE_MAX_TRIANGLES` against `MAX_MESH_BYTES`, cases 0.1 m
  outside `ROBOT_MESH_BOX_M`), never by a copied number, and a relay-validator fixture is in METRES.
  `scripts/importpad.cjs` drives the editor by gamepad and keys. The public flow in real windows is
  "Window harnesses" below (consent, Outline, the host's setting, a relayed model drawn on a second screen,
  watchers, a report, a dropped connection, the get gate). What no script reaches: a report FILED against
  a stored row (it needs two signed-in accounts; `dbtest` holds the row) and a real vendor CAD.

- **Window harnesses** (`scripts/`, Electron, every window OFFSCREEN and MUTED on an in-memory partition, so a run leaves
  nothing on the machine; one at a time, and the 3D ones at graphics Low). Each says how to run it in its own header.
  - `importflows.cjs`: one window, the editor end to end on the repo fixtures (flows f1 to f8: every step and a test
    drive in each game, a cut-off Replace, Back mid-read, a Detail re-read, a stored draft that cannot be measured, the
    restored-changes line, wheels at the edge, share files). `--gpu` keeps hardware GL for BIOBUZZ's 3D view. Needs an
    alpha-channel dev server: `VITE_APP_CHANNEL=alpha npx vite --config scripts/vite.window.config.ts --port 5194
    --strictPort`, then `env -u ELECTRON_RUN_AS_NODE npx electron scripts/importflows.cjs [--only f1,f4]`.
  - `importflows-boom.ts`: `npx tsx scripts/importflows-boom.ts` writes `scratch/window-pass/boom.step` (a boom past the
    box a room can draw, for f7b) and `ramp.step` (a long reach that stays inside it, for importroom's d7).
  - `importroom.cjs`: several windows in one process against the repo's own server, WebSocket frames read through the
    debugger and asserted by type (d1 to d5 consent, sharing, Outline, the host row, host-off; d7 a relayed model drawn in
    the 3D view; d8 and d8p a watcher of a Private and a Public room; d9 a dropped connection; d10 a report from Results;
    d11 the get gate; d6 a Public room). Server: `ROBOT_IMPORT=1 PORT=8799 npx tsx server/index.ts`, client:
    `VITE_APP_CHANNEL=alpha VITE_GAME_SERVER_URL=ws://localhost:8799` on the config above. `--only d7 --gpu`, `--only d10`;
    `--gate --gpu` against a server started with `VISUAL_GETS_PER_MIN_TEST=1`; `--signedin` (d6, d8p) against
    `scripts/adminharness.ts` with `ROBOT_IMPORT=1` and `VITE_NEON_AUTH_URL=http://localhost:8798` on the client.
  - `importui.cjs`: Play with an import active (the three tiles it cannot play), Controls' Stick axes row, the admin page
    signed out and a replay route with nothing behind it, both themes.
  - `stablecheck.cjs`: the stable channel as production shows it (importer closed): nothing of importing reachable, nothing
    about it in Configure's sidebar or pages, and photographs at 1366x657 and 1920x1080. Needs a build with no channel
    variable: `npx vite build --outDir scratch/dist-stable --emptyOutDir`, `npx vite preview --outDir scratch/dist-stable
    --port 5195 --strictPort`. `--alpha` runs the same probes against the alpha client as a positive control.
  - `vite.window.config.ts`: the repo's config with a watcher that ignores `scratch/` (a download written there killed
    vite's watcher with EBUSY).
  - Things the harnesses taught: a window that is the LAST one closed quits Electron unless `window-all-closed` is
    handled; the signed-out stack files no report row (both accounts must be signed in); BIOBUZZ's 3D view refuses a
    software renderer, so a 3D check without `--gpu` passes in 2D and proves nothing.

- `npm test` runs the DOM-free half (a block at the end of `scripts/smoke.ts`): the catalogue,
  hull/reduction/wheels/bands, units and up axis in every orientation, HANDEDNESS (the synthetic
  robot carries a flag on its left side only), the descriptor's contract shape, the frame
  matrices, and the share file's byte layout. The `robot import (scale)` block after it holds the
  worker moves to the old outputs bit for bit, and the simplified measurement to its tolerance.
- `scripts/robot-import/harness/` is a throwaway Vite page (`npx vite scripts/robot-import/harness
  --port 5191`) that runs every fixture format through the real engine in a browser, re-imports
  each baked GLB to check the stored frame round-trips, and writes the outputs to
  `$ROBOT_IMPORT_OUT`. Fixtures (`scripts/fixtures/robot-import/`) are regenerated by
  `npm run robot-import:fixtures`; each format uses a different unit and up axis on purpose.
- The UI's DOM-free half is the `import UI …` checks in the same smoke block: the copy rules,
  the review list per game (an ordinary robot passes, a 0.5 in one blocks), the draft key, the
  wheel layouts (`import UI wheels:` drags, typed numbers, snapping, lining up, old setups), and
  source pins on the test drive, the route order and the pad rail.
- `scripts/importshots.cjs` photographs every editor state at 1440×900, 1100×720 and 390×844 in
  both themes, in an OFFSCREEN Electron window, into `scratch/importshots/<sha>/` with an
  `index.html` sheet. `scripts/importpad.cjs` walks the editor by stubbed gamepad and then by
  real key events and asserts each step. Every probe seeds with `robot.step` (the editor takes no
  other fixture format), so the first read waits for the occt reader. Both need `npx vite --port 5194 --strictPort` running
  and `env -u ELECTRON_RUN_AS_NODE npx electron scripts/<file>`.
- `scripts/importprobe.cjs` measures the UI's cost against a PRODUCTION build (`npx vite preview
  --port 4173`), cold cache, long tasks observed from before the first script. Measured
  2026-10-01 (desktop, software GL): six imports add no long task to the robot page; the empty
  editor fetches its chunk and `geometry-*.js` (the measurement code it runs) but not the engine;
  the 18 KB GLB fixture reaches its first frame in ~200 ms with no long task; 150k triangles:
  first frame 524 ms, longest task 142 ms (budget 200); re-opening a saved import 147 ms the
  first time, 24 ms warm; ten editor trips: heap flat after GC, no "Too many active WebGL
  contexts".
  Past ~250k triangles the longest task broke 200 ms (368k gave 307 ms, nearly all `simplifyModel`);
  that is what moved into the import worker (see "Workers").
- **At real-CAD scale**: `npx tsx scripts/robot-import/stress.ts` writes the stress robots (0.5, 1.5
  and 3.9 M triangles as shared-mesh GLB, flat GLB and binary STL, and an analytic STEP) to
  `%TEMP%/dsim-robot-stress` (30–190 MB each, never committed). `scripts/robot-import/stressprobe.cjs`
  drives the real editor with them against a production build (import timeline, long tasks, renderer
  memory, each Model-step edit, a preview zoom, Save, Cancel with the CPU after it), and
  `scripts/robot-import/stressbench.ts` times the engine's stages in Node and, with `--full`, the
  accuracy of measuring the simplified mesh against the full one.
- **Real CAD**: the `robot import (real CAD)` smoke block holds what the vendors' starter bots showed
  (see "Real CAD" above): pieces read to the whole read's triangles, complete pieces, the part sizes,
  cut-off and non-STEP files, zips (deflated and stored, a model with its companions, none at all),
  the 3MF small DOM against Chromium's DOMParser (hashes measured in `harness/main.ts`, which parses
  the fixture and `threeMfSample.ts` with both), the glTF merge as it reads and the consumed
  simplification against the old outputs bit for bit, the front in 24 orientations, and the editor's
  Assumed note. The `robot import (STEP colours)` block places the fixture's 10-body part twice in an
  assembly (occt reads it all grey) and holds the hint to occt's own colours, whole, in pieces, split
  into faces and cut by the size filter. `scripts/robot-import/realcadprobe.cjs --files <paths> --out <dir>` imports real
  files through the production editor in an offscreen Electron window, one at a time (timeline,
  long tasks, renderer and total memory, what the Model step says, pictures, Save and the saved
  descriptor, the stored mesh, a test drive). The descriptor is written whole to
  `<out>/<file>-<detail>-imported.json`; the BIOBUZZ IMPORT lane's side-roller fixture
  (`scripts/smoke-biobuzz/fixtures/sideRollerImport.ts`) is one, copied as numbers. It needs a STEP or zip on disk: the vendors' files are
  never committed.
- **Moving parts on real CAD** (`scripts/robot-import/motion/`): `stepnames.ts` reads a STEP as the
  editor does, keeping each body's STEP part name; `motionprobe.ts` runs the editor's pipeline and
  finders on it at 250k or every triangle, names every body of every group, clicks every body
  (`--clickall`), compares two runs (`--compare`) or the editor's own draft (`--cfg`), and renders
  each group offscreen (`softrender.ts`, no GPU); `motioneditor.cjs` drives the production editor
  offscreen to Mechanisms, dumps its draft and pictures each group picked and Play; `framediff.mjs`
  paints what moved between two Play frames. `moving parts 3` in `npm test` holds each case the
  starter bots showed as a synthetic scene, `moving parts 4` Offset's: a tubing roller, its next stage
  on a motor's shaft, a transfer roller, a wheel's carried gear and the pinion meshed with it, a wheel
  on an axle along x, blocks hanging 0.1 in off the floor.
