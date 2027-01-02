/**
 * BUNDLE AUDIT — `npm run bundleaudit`. Zero dependencies, same ratchet shape as
 * `scripts/uiaudit.mjs` (see that file's header for why a ratchet rather than a hard cap).
 *
 * Needs a PRIOR `npm run build` — it reads `dist/assets/`, it does not produce it. Run
 *   npm run build && npm run bundleaudit
 * If `dist/assets` is missing this fails immediately with that instruction, rather than
 * silently reporting zero chunks as a clean bill.
 *
 * ── WHY THIS EXISTS (Day 1 seam, `docs/biobuzz/plan-3d.md` §2.5) ────────────────────────
 * BIOBUZZ's 3D physics (`@dimforge/rapier3d-deterministic-compat`, ~1.1 MB gzipped) and its
 * Three.js scene (budgeted ≤ 250 KB gzipped) are both reached only through a dynamic
 * `import()` — a 2D-view player who never steps a 3D world locally must never pay for
 * either chunk. That is a STATEMENT ABOUT THE BUNDLE GRAPH, and the only thing that can
 * check a statement about the bundle graph is something that reads the built bundle. A
 * regression here (a static import that drags the wasm into the main chunk, the way
 * `--ds-font` silently broke a `font:` shorthand for months) would not fail a single test —
 * every game still plays, every check still passes — it would just make the MAIN CHUNK,
 * the one every player of every game downloads, quietly grow by a megabyte.
 *
 * ── ROUTES, BY CONTENT NOT FILENAME ──────────────────────────────────────────────────────
 * Vite hashes every chunk's filename per build, so matching on a hash is a script that
 * breaks the day after it is written. Route by what a chunk actually contains instead:
 *   main       — the entry chunk (`index-*.js` at the top of `dist/assets`)
 *   hostWorker — the LAN host worker (`hostWorker-*.js`, its own Vite worker entry)
 *   paceWorker — the pace worker (`paceWorker-*.js`, `src/ui/pace/`): fetched only while a pace is on
 *   physics3d  — a chunk (or wasm asset) whose bytes carry a rapier3d marker, OR one carrying a
 *                BIOBUZZ `sim3d/` marker: since the implementation moved behind
 *                `initPhysics3d()` (`sim3d/impl.ts`), the 3D physics arrives as THREE lazy
 *                chunks rather than one — the wasm glue (`rapier-*.js`), the client's
 *                implementation barrel (`impl-*.js`), and a shared chunk (`tilt-*.js`: the CAD
 *                collider set + `sim3d/tilt.ts`) that the SCENE and the implementation both
 *                import, so Rollup hoists it out of each. The LAN host worker code-splits the
 *                same way and gets its own `impl-*.js`. All of it is 3D physics the player pays
 *                for only on a 3D world, which is the one thing this route means; bucketing it
 *                as `other` would say the opposite.
 *   scene      — a chunk whose bytes carry a Three.js marker (`WebGLRenderer`). ⚠️ TESTED BEFORE
 *                the sim3d markers, not after: the scene legitimately reads the tray angle and
 *                the CAD geometry, so if a future chunking ever merges some of that INTO the
 *                renderer chunk, "it has three.js in it" is the answer that stays right.
 *   graphics   — the GRAPHICS SETTINGS UI and the Auto detector (Day 3, plan §4.4/§4.6):
 *                `GraphicsSection-*.js`, the shared `settings-*.js` it and the detector both
 *                read, and `auto-*.js` (`Reset to Auto`'s GPU probe). Lazy for the same reason
 *                the two above are: sixteen 3D graphics settings are of no use to somebody
 *                playing 2D DECODE, and `Configure.tsx` `React.lazy`s the section so they are
 *                not in the bundle that player downloads. ⚠️ TESTED AFTER `scene`, because the
 *                renderer chunk carries its own inlined copy of the settings model and
 *                "it has three.js in it" has to keep winning for that one.
 *   gallery    — the BIOBUZZ SCENE GALLERY (`Gallery-*.js`), a dev route. `devRouteFor`
 *                (`src/ui/App.tsx`) never matches `/gallery/*` on a stable build, but a static
 *                import is a bundling fact and not a runtime one: until 2026-09-19 the gallery,
 *                its seventy-scene registry and everything they reach were in `main` for every
 *                player of every game, to be gated at the URL. `GalleryRoute.tsx` `React.lazy`s
 *                it now, so it is its own chunk and this route is where it lands. Matched by
 *                FILENAME, before the content scans — it renders nothing itself.
 *   admin      — the ADMIN CONSOLE (`Admin-*.js` + the `AdminAnalytics-*.js` it lazily loads).
 *                One route, reachable by the accounts in `ADMIN_USER_IDS` and nobody else, and
 *                the fastest-growing thing in this repo: `Admin.tsx` statically pulls in
 *                `AdminLive`, `AdminReports`, `AdminAudit`, `AdminUser`, `AdminStanding` and
 *                `adminBits`, all of which were in `main` for every player until `App.tsx`
 *                `React.lazy`d the console (2026-09-19). Matched by FILENAME, before the
 *                content scans. ⚠️ THIS BUCKET IS WHY THE SPLIT HOLDS: without a route of its
 *                own the console's growth would land in `other`, whose near-zero baseline is
 *                meant to catch a chunk nobody meant to create.
 *   tiles      — THE FIELD MAT'S GEOMETRY (`renderTiles-*.js`, 2026-12-14): the BIOBUZZ soft tiles'
 *                measured outlines, tones and joint weights, shared by the 3D floor and the card page's
 *                poster mat, so Rollup splits it out of both. Pure numbers, no three.js.
 *   reveal     — THE RESULTS SCREEN (`Results-*.js`, 2026-12-26) with the show it opens on: layout, motion, skip and
 *                sound, and its two report forms. `resultsLoader.ts` asks for it once a match is on the screen.
 *   winterpage — THE WINTER DECOR ON THE SITE (`Winter-*.js`, 2026-12-26): the scene's markup and the first-visit card.
 *                `winterKit.ts` fetches it in December and January, unless the player turned the decor off.
 *   credits    — THE CONTRIBUTORS PAGE (`Contributors-*.js`, 2026-12-26) and the arena table it credits from
 *                (`environments-*.js`), which the 3D scene shares. Both were in `main`.
 *   replay     — THE REPLAY VIEWER (`ReplayView-*.js`, 2026-12-26), its phone pages and its video export.
 *   wrapped    — DSIM WRAPPED (`Wrapped-*.js`), the year-in-review page a player opens once or twice
 *                a year. Lazy for the reason `admin` is, matched by FILENAME before the content scans.
 *   score      — THE CARD PAGE'S MUSIC (`score-*.js`, 2026-12-14): eleven synthesized cues, fetched by
 *                `soundtrack.ts`'s `import('./score')` when the page opens, so the page's first paint
 *                does not wait on it. Matched by FILENAME.
 *   postfx     — BIOBUZZ 3D's POST-PROCESSING (`renderPost-*.js`, 2026-09-27): ambient occlusion and
 *                bloom, the Extreme tier's two effects, reached only through `renderScene.ts`'s
 *                `import('./renderPost')` and fetched only when one of them is on. It imports
 *                three.js from the scene chunk rather than carrying it, so it has none of the
 *                `scene` markers and would otherwise land in `other`. Matched by FILENAME.
 *   venuemodel — BIOBUZZ 3D's MODELED VENUE LOADER (`renderModelVenue-*.js` and three's Basis
 *                transcoder, `basis_transcoder-*.js|wasm`, 2026-11-04): KTX2Loader and the
 *                transcoder it fetches from this build's own assets, reached only through
 *                `renderScene.ts`'s `import('./renderModelVenue')` when a modeled venue is picked
 *                from High up. Matched by FILENAME. The venue files themselves are static files
 *                under `public/venues/`, not chunks.
 *   kit        — BIOBUZZ 3D's HIGH KIT (`renderKit-*.js`, 2026-12-26; `bay` before it): the shapes and the
 *                intake hardware only a High robot draws, reached only through `renderRobots.ts`'s
 *                `import('./renderKit')` the first time a High robot is built. It imports three.js from
 *                the scene chunk rather than carrying it, so it has no `scene` marker and would
 *                otherwise land in `other`. Matched by FILENAME.
 *   imported   — AN IMPORTED ROBOT IN THE 3D SCENE (`renderImportedRobot-*.js`, 2026-12-25): its mesh, its
 *                placeholder and its moving parts, reached only through `renderLate.ts`'s `import()`
 *                the first time a scene meets an import. With it, the two small files it shares with the
 *                importer: `turretFace-*.js` (a turret's facing guess) and `finish-*.js` (a stored colour's
 *                finish). Matched by FILENAME.
 *   preview    — THE GARAGE'S TURNTABLE (`renderPreview-*.js`, 2026-12-25), reached only through
 *                `renderScene.ts`'s `loadRobotPreview`. Matched by FILENAME.
 *   shotheads  — THE SANDBOX'S SHOOTER HEADS (`renderShotHeads-*.js`, 2026-12-25): what a flat, a topspin or
 *                a deflector head adds to the standard one, at either detail, reached only through
 *                `renderLate.ts`'s `import()` for a robot with such a head. Matched by FILENAME.
 *   extras     — WHAT ONLY SOME SETTINGS OR ROBOTS DRAW, each a small lazy chunk of the 3D scene
 *                (2026-12-25): the painted domes and the HDRI fetch (`renderEnvMaps-*.js`) with three's room
 *                (`RoomEnvironment-*.js`, shared with the importer), the perforated balls
 *                (`renderElementsGlb-*.js`), the shot path (`renderReticle-*.js`), the GPU timer
 *                (`renderGpuTimer-*.js`), the corner minimap (`renderMinimap-*.js`) and the decals' painter
 *                (`renderDecal-*.js`). Low fetches none of them but the last. Matched by FILENAME.
 *   winter     — THE WINTER DECOR (2026-12-26): what stands round the 3D field (`renderWinter-*.js`) and the
 *                dressing on a 2D board's backdrop (`winterBackdrop-*.js`), each fetched only while the
 *                decor shows: December and January, unless the player turned it off. By FILENAME.
 *   hdri       — three's HDRLoader (`HDRLoader-*.js`, 2026-12-25), reached only through
 *                `renderEnvMaps.ts`'s `import()` the first time the HDRI environment is picked.
 *                Matched by FILENAME.
 *   importer   — THE ROBOT IMPORTER ENGINE (`docs/robot-import-plan.md` §4, `docs/area/robot-import.md`):
 *                `importerEngine-*.js`, the lazy three.js zone `src/robotImport/engine/` behind
 *                `engineLoader.ts`'s one dynamic import — the loaders (glTF, STL, OBJ+MTL, 3MF with
 *                fflate, PLY), meshopt's simplifier with its inlined wasm, GLTFExporter, the bake and
 *                the preview. Matched by FILENAME. ⚠️ IT IMPORTS three.js, and so does the scene, so
 *                once both are reachable Rollup HOISTS three (with the GLTFLoader, the meshopt decoder
 *                and BufferGeometryUtils they share) into a shared chunk. That chunk keeps the
 *                `WebGLRenderer` marker and is billed to `scene` below — a 3D player downloads it
 *                either way — which is why `renderScene-*.js` is routed by FILENAME too: without
 *                three inside it, its own bytes carry no `scene` marker.
 *   gizmo      — the importer's 3D PLACEMENT HANDLES (`gizmo-*.js`: `engine/gizmo.ts` with three's
 *                TransformControls), reached only through `preview.ts`'s `import('./gizmo')` the first
 *                time the Mechanisms step shows placements to drag. Matched by FILENAME: it imports
 *                three from the shared chunk, so it carries no `scene` marker.
 *   step       — STEP support: `stepWorker-*.js` (the worker, with occt-import-js's 97 KB glue
 *                inlined) and `occt-import-js-*.wasm` (OpenCascade, ~7.6 MB raw). Fetched only when
 *                a STEP file is dropped. Matched by FILENAME.
 *   importworker — the importer's two WORKERS (lane 9): `importWorker-*.js` (parse, weld, simplify
 *                off the main thread), `measureWorker-*.js` (a measurement's orientation half and the
 *                moving-part search) and
 *                the import worker's lazy `meshoptDecoder-*.js` and `meshoptEncoder-*.js` (the bake's
 *                stored-mesh writer, fetched on a Save). Fetched when a file is dropped on the
 *                importer. Matched by FILENAME.
 *   library    — the device ROBOT LIBRARY (`library-*.js`, `src/robotImport/library.ts`), reached
 *                by a dynamic import from the renderers' asset seam the first time an imported
 *                robot is drawn, and from the visuals relay's client the first time it reads an
 *                asset the owner uploads. Matched by FILENAME. ⚠️ A STATIC import of it from any
 *                main-side file folds it into `main` and this route reads `absent`: that is the
 *                symptom to look for.
 *   relay      — the VISUALS RELAY's VALIDATORS (`visualCheck-*.js`, `src/net/visualCheck.ts`): the PNG
 *                and GLB structure checks, reached by `import()` from `importVisualsClient.ts` the
 *                first time a look is uploaded or received. The room and the LAN host worker import
 *                the same file statically (their bundles carry it), so only the client's copy is lazy.
 *                Matched by FILENAME.
 *   setup      — first-time setup (`FirstSetup-*.js`), once per device.
 *   physics2d  — RAPIER 2D (`rapier2d-*.js`, 2026-12-30), behind `src/sim/rapier2d.ts` and reached only
 *                by `initPhysics()`'s `import()`. Every page starts it, none waits for it. Matched by
 *                FILENAME, before the 3D engine's content markers. ⚠️ A static import of the package
 *                folds it back into `main`.
 *   other      — everything else. In practice this is empty. CSS/fonts/images are not `.js`/
 *                `.wasm` and are never read here at all.
 * A `.wasm` file's bytes are checked as a byte string (ASCII substrings survive a raw
 * buffer scan regardless of the surrounding binary), and its FILENAME is checked too —
 * wasm-pack/rapier's compat packages name their `.wasm` asset after the source module, so
 * the filename alone is already a strong (and cheap) signal before the content scan runs.
 */
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';
import { zenithMissing } from './zenith-fallback.mjs';

// `BUNDLE_DIST` points the audit at another build: `scripts/robot-import/bundle.mjs` builds one
// with the importer reachable, before the editor that will reach it exists.
const DIST = process.env.BUNDLE_DIST || 'dist';
const ASSETS = join(DIST, 'assets');

if (!existsSync(ASSETS)) {
  console.error(`bundleaudit: ${ASSETS} does not exist.`);
  console.error('Run `npm run build` first — this audit reads a build, it does not produce one.');
  process.exit(1);
}

/**
 * ASCII markers, matched as raw byte substrings so they survive being read out of a
 * minified/mangled JS chunk OR out of a compiled `.wasm` binary's own import/name strings.
 *
 * `rapier_wasm3d` is the deterministic compat build's own wasm-bindgen glue naming its
 * source files (`rapier_wasm3d_bg.wasm` / `.js` — found by inspecting a real built chunk,
 * `dist/assets/rapier-<hash>.js`, which Vite names after the package's own facade module and
 * NOT after "rapier3d" — so a filename match alone would miss it). `rapier3d`/`dimforge` are
 * kept as a fallback in case a future package version renames the wasm-bindgen output; they
 * did NOT fire against the build this was measured on.
 */
const MARKERS = {
  physics3d: ['rapier_wasm3d', 'rapier3d', 'RAPIER3D', 'dimforge'],
  scene: ['WebGLRenderer', 'THREE.Scene', 'three.module'],
  /**
   * BIOBUZZ's own 3D chunks, which carry no `rapier` string of their own — they IMPORT the wasm
   * facade rather than containing it. All three are object PROPERTY names, which esbuild does not
   * mangle, so they survive minification the way a string literal does:
   *   `containmentFixes` / `hiveTrays` — fields of `Engine3d` (`sim3d/engineImpl.ts`)
   *   `refTheta`                        — the tray's reference angle, in `sim3d/fieldColliders.ts`
   *                                       AND in the CAD JSON it reads (`fieldColliders.gen.ts`)
   * Measured against the build that introduced the split: present in all three sim3d chunks,
   * absent from `index-*`, `hostWorker-*` and `renderScene-*`.
   */
  sim3d: ['containmentFixes', 'hiveTrays', 'refTheta'],
  /**
   * The graphics-settings chunks. STRING LITERALS, not identifiers: these chunks are minified
   * and every name in them is mangled, but a string constant is not.
   *   `decodesim.graphics` — the localStorage key (`graphics/settings.ts`)
   *   `Reset to Auto`      — the button (`ui/GraphicsSection.tsx`)
   *   `swiftshader`        — the software-renderer pattern (`graphics/auto.ts`)
   * Measured against the build that introduced the split: one of the three is present in each
   * of the three chunks, and none of them is in `index-*` or `hostWorker-*`.
   */
  graphics: ['decodesim.graphics', 'Reset to Auto', 'swiftshader'],
};

/** does `buf` contain any of `needles`, scanned as raw bytes (works for text OR wasm)? */
function containsAny(buf, needles) {
  for (const needle of needles) {
    if (buf.includes(Buffer.from(needle, 'latin1'))) return true;
  }
  return false;
}

function routeFor(file, buf) {
  const base = file;
  if (/^index-[^/]*\.js$/.test(base)) return 'main';
  if (/^hostWorker-[^/]*\.js$/.test(base)) return 'hostWorker';
  if (/^rapier2d-[^/]*\.js$/.test(base)) return 'physics2d';
  // THE PACE WORKER (`src/ui/pace/paceWorker.ts`): re-simulates a reference replay into the
  // pace curve. It carries the whole server-safe sim, like the LAN host worker, and is fetched
  // only when a pace is on and its curve is not already stored on the device.
  if (/^paceWorker-[^/]*\.js$/.test(base)) return 'paceWorker';
  // the Embedded App SDK, reached only through `src/net/discordSdk.ts` (a facade that
  // exists precisely so this chunk is NOT named `index-*` — the package's own entry is
  // index.js, and without the facade it was billed against main's baseline).
  if (/^discordSdk-[^/]*\.js$/.test(base)) return 'discord';
  if (/^Gallery-[^/]*\.js$/.test(base)) return 'gallery';
  // ZENITH AUTOS (docs/area/autos.md): `@horizon36596/zenith-core` + `-schema` (with zod) and
  // DSIM's auto seat, behind `src/auto/zenithAutos.ts` — a facade named so this chunk is NOT
  // `index-*` (the lazy entry was `src/auto/index.ts` once, and its chunk was then billed as
  // main). Loaded only when a solo run plays an auto, or the Autonomous panel opens. The client's
  // entry is `src/ui/zenithEditor.ts` (the facade plus the editor popup), and the robot builder's
  // Autonomous panel (`AutonomousSetup.tsx`) is lazy beside it, so both count here too.
  if (/^(zenithAutos|zenithEditor|AutonomousSetup|RoomAutoPicker|verdict)-[^/]*\.js$/.test(base)) return 'autos';
  // The admin console's chunks, by FILENAME like the three above — Vite names a lazy chunk
  // after its facade module, so `Admin-*.js` and `AdminAnalytics-*.js` are what it emits, and
  // neither renders anything a content marker would recognise. Before the content scans,
  // because the console imports the SEASONS registry and the standing model and a future
  // marker could otherwise claim it.
  if (/^Admin[A-Za-z]*-[^/]*\.js$/.test(base)) return 'admin';
  // THE COMPETITION PAGES (0059), by FILENAME like the console: `App.tsx` lazy-loads
  // `src/ui/Competitions.tsx` (the list, a competition's page, its editor and the join screen),
  // and Vite names the chunk after it. The call bar and its one read are in main on purpose.
  if (/^Competitions-[^/]*\.js$/.test(base)) return 'competitions';
  // DSIM WRAPPED (`src/ui/wrapped/`), by FILENAME like the console: `App.tsx` lazy-loads
  // `src/ui/wrapped/Wrapped.tsx` (the cards, the figures, the share-image drawer and the two sample
  // years), and Vite names the chunk after it. Main carries the route, `wrappedOpen` and two buttons.
  if (/^Wrapped-[^/]*\.js$/.test(base)) return 'wrapped';
  // the results screen (`src/ui/Results.tsx`), fetched while the match is played
  if (/^Results-[^/]*\.js$/.test(base)) return 'reveal';
  // the winter decor (`src/ui/Winter.tsx`)
  if (/^Winter-[^/]*\.js$/.test(base)) return 'winterpage';
  // the contributors page, and the arena table it shares with the 3D scene
  if (/^(Contributors|environments)-[^/]*\.js$/.test(base)) return 'credits';
  // the replay viewer (`src/ui/ReplayView.tsx`), by FILENAME like the console
  if (/^ReplayView-[^/]*\.js$/.test(base)) return 'replay';
  // the card page's music, split from it (`src/ui/wrapped/score.ts`), by FILENAME
  if (/^score-[^/]*\.js$/.test(base)) return 'score';
  // The field mat's tile geometry, by FILENAME: `renderTiles.ts` is imported by the 3D floor and by
  // the card page's poster mat (`src/ui/wrapped/fieldMat.ts`), so it is its own shared chunk.
  if (/^renderTiles-[^/]*\.js$/.test(base)) return 'tiles';
  // The post-processing chunk (AO + bloom), by FILENAME: Vite names it after `renderPost.ts`, and
  // it imports three.js from `renderScene-*.js` instead of containing it, so no content marker
  // here would recognise it. If a future chunking ever merged it into the scene chunk, the name
  // would change and the `scene` marker below would claim it, which is the right answer.
  if (/^renderPost-[^/]*\.js$/.test(base)) return 'postfx';
  // The physical-materials chunk (the `materials` row), by FILENAME for the same reason: Vite
  // names it after `renderSurfaces.ts`, its `renderSurface*.ts` helpers are merged into it (only
  // it imports them), and it imports three.js from `renderScene-*.js` rather than containing it.
  if (/^renderSurfaces-[^/]*\.js$/.test(base)) return 'surfaces';
  // A High robot's kit, by FILENAME for the same reason (see the route table)
  if (/^renderKit-[^/]*\.js$/.test(base)) return 'kit';
  // What only some settings or robots draw, and the sandbox's heads, by FILENAME for the same reason (route table)
  if (/^(renderEnvMaps|RoomEnvironment|renderElementsGlb|renderReticle|renderGpuTimer|renderMinimap|renderDecal)-[^/]*\.js$/.test(base)) return 'extras';
  if (/^renderShotHeads-[^/]*\.js$/.test(base)) return 'shotheads';
  if (/^(renderWinter|winterBackdrop)-[^/]*\.js$/.test(base)) return 'winter';
  // An imported robot, with the two small files it shares with the importer, and the garage's turntable,
  // by FILENAME for the same reason (see the route table)
  if (/^(renderImportedRobot|turretFace|finish)-[^/]*\.js$/.test(base)) return 'imported';
  if (/^renderPreview-[^/]*\.js$/.test(base)) return 'preview';
  // three's .hdr parser, by FILENAME for the same reason (see the route table)
  if (/^HDRLoader-[^/]*\.js$/.test(base)) return 'hdri';
  // The WebXR driver station, by FILENAME for the same reason (see the route table)
  if (/^renderXR-[^/]*\.js$/.test(base)) return 'xr';
  // The modeled venue loader and the Basis transcoder KTX2Loader fetches, by FILENAME (route table)
  if (/^renderModelVenue-[^/]*\.js$/.test(base) || /^basis_transcoder-[^/]*\.(js|wasm)$/.test(base)) return 'venuemodel';
  // THE ROBOT IMPORTER, by FILENAME (see the route table). `engineLoader-*.js` exists only in the
  // measurement build, where the loader is an entry of its own; in the app it is inlined.
  // `geometry-*.js` is the measurement code (`src/robotImport/geometry.ts`) once the editor and the
  // engine both import it: Rollup splits it into a chunk the two share, fetched with the engine.
  // `fflate.module-*.js` is three's fflate, split out because the engine (the zip reader) and the
  // main build's lazy `threeMf-*.js` share it: fetched with the engine
  // `motion-*.js` is the moving-part code (`src/robotImport/motion.ts`) once the engine and the 3D scene's
  // `renderSpinLines-*.js` both import it: the scene fetches the two by `import()` only for a mesh stored
  // before `SPIN_LINE` (`renderImported.ts`, `needsSpinLines`), never with the scene itself
  // `solids-*.js` is which bodies are one CAD solid (`src/robotImport/solids.ts`), shared by the engine's
  // `prepare` and the editor (2026-12-16)
  // `motorNames-*.js` is the drive motor's name table (`src/robotImport/motorNames.ts`); since the hood's
  // solid table (2026-12-19) Vite splits it out of `solids-*.js` into a chunk of its own, fetched with them
  if (/^(importerEngine|engineLoader|geometry|fflate\.module|motion|renderSpinLines|solids|motorNames|boxPick)-[^/]*\.js$/.test(base)) return 'importer';
  // the placement handles and their move gizmo, fetched when the Mechanisms step first shows them
  if (/^gizmo-[^/]*\.js$/.test(base)) return 'gizmo';
  // `occtWorker-*.js` is the occt instance the STEP worker spawns (one per piece reader): Vite
  // builds a worker made inside a worker as its own bundle too
  if (/^(stepWorker|stepReader|occtWorker)-[^/]*\.js$/.test(base) || /^occt-import-js[^/]*\.wasm$/.test(base)) return 'step';
  // THE RELAY'S VALIDATORS, by FILENAME: `importVisualsClient.ts` reaches them by `import()`, so a
  // client that never uploads or receives an imported robot's look never fetches them
  if (/^visualCheck-[^/]*\.js$/.test(base)) return 'relay';
  // THE IMPORTER'S WORKERS (lane 9), by FILENAME: Vite builds each `new Worker(new URL(…))` entry
  // as its own bundle, named after it. `meshoptDecoder-*.js` is the import worker's lazy chunk for a
  // meshopt-compressed glTF, behind a facade so it is not named like the main build's shared three
  // chunk (`meshopt_decoder.module-*.js`, routed `scene` by its marker).
  // `threeMf-*.js` (three's 3MF loader, fflate's unzip and `miniDom.ts`) and `zip-*.js` (the zip
  // reader) are the import worker's lazy chunks for a 3MF or a zip; the engine's main-thread fallback
  // reaches `threeMf.ts` by the same `import()`, so the main build has one too, billed here as well.
  // `meshoptEncoder-*.js` is meshoptimizer's encoder, which the bake's stored-mesh writer
  // (`storedGlb.ts`) fetches on a Save; the worker and the engine's fallback share the one file
  // `lite-*.js` is the worker's lazy chunk for a room's lighter mesh (`lite.ts` with GLTFExporter)
  if (/^(importWorker|measureWorker|meshoptDecoder|meshoptEncoder|threeMf|zip|lite)-[^/]*\.js$/.test(base)) return 'importworker';
  // THE ROBOT LIBRARY (`src/robotImport/library.ts`, IndexedDB), by FILENAME: the renderers' asset
  // seam (`src/render/importedAssets.ts`) reaches it with a dynamic `import()` the first time an
  // imported robot is drawn, so it is its own small chunk rather than a cost in `main`.
  if (/^library-[^/]*\.js$/.test(base)) return 'library';
  // FIRST-TIME SETUP (`src/ui/FirstSetup.tsx`), by FILENAME
  if (/^FirstSetup-[^/]*\.js$/.test(base)) return 'setup';
  // THE IMPORTER'S UI (lane 4): the editor route, and what the robot page reaches by `import()` on a
  // click (the share-file reader and writer, the export, the library dialogs). By FILENAME, before
  // the content scans: none of them carries three.js, so they would otherwise land in `other`.
  if (/^(ImportEditor|shareFile|draftStore|LibraryDialogs|exportRobot)-[^/]*\.js$/.test(base)) return 'importerui';
  // Vite's preload helper is split out only when a SECOND entry shares it (the measurement
  // build); in the app it is part of the entry chunk, so it is billed there
  if (/^preload-helper-[^/]*\.js$/.test(base)) return 'main';
  // THE SHARED CHUNK of the importer measurement build, by FILENAME (`topFrame-*.js`). With the loader
  // as a second entry, whatever main and the importer both read is hoisted out of `index-*.js` into a
  // chunk named after its first module (`robotImport/topFrame.ts`): the game configs, `sim/imported`,
  // the mounts and `cosmetics`. It is main's own code, loaded with main, and it does not exist in the
  // app build (there it is inside `index-*.js`), so it is billed to `main`. Billed `other`, 26.8 KB of
  // it failed a bucket that is meant to be empty. If a chunk by this name ever carries engine, loader
  // or geometry modules, it is no longer this and the route must change.
  if (/^topFrame-[^/]*\.js$/.test(base)) return 'main';
  // the scene's own chunk, by FILENAME: once three.js is hoisted into a chunk shared with the
  // importer, `renderScene-*.js` no longer carries the `WebGLRenderer` marker itself
  if (/^renderScene-[^/]*\.js$/.test(base)) return 'scene';
  // filename-first for a standalone `.wasm` asset (cheap, and a real one would be named after
  // its source module, e.g. `rapier_wasm3d_bg-<hash>.wasm`), then a content scan for both .js
  // and .wasm alike — content is what actually decided this in the measured build, where the
  // physics chunk landed as `rapier-<hash>.js` (Vite's own facade-module naming, not a
  // "rapier3d" filename at all).
  if (/rapier/i.test(base) && base.endsWith('.wasm')) return 'physics3d';
  if (containsAny(buf, MARKERS.physics3d)) return 'physics3d';
  // THREE.JS FIRST, then sim3d, then the graphics UI — see the route table's notes on both.
  if (containsAny(buf, MARKERS.scene)) return 'scene';
  if (containsAny(buf, MARKERS.sim3d)) return 'physics3d';
  if (containsAny(buf, MARKERS.graphics)) return 'graphics';
  return 'other';
}

const files = readdirSync(ASSETS).filter((f) => f.endsWith('.js') || f.endsWith('.wasm'));
if (files.length === 0) {
  console.error(`bundleaudit: no .js or .wasm files under ${ASSETS}. Run \`npm run build\` first.`);
  process.exit(1);
}

/** route -> [{file, raw, gzip}] */
const byRoute = new Map();
for (const f of files) {
  const p = join(ASSETS, f);
  const buf = readFileSync(p);
  const route = routeFor(f, buf);
  const raw = statSync(p).size;
  const gzip = gzipSync(buf, { level: 9 }).length;
  if (!byRoute.has(route)) byRoute.set(route, []);
  byRoute.get(route).push({ file: f, raw, gzip });
}

// DECIMAL kB (1000 bytes), matching Vite's own build-log units and every budget number in
// `docs/biobuzz/plan-3d.md` §2.5 ("main chunk 903 KB", "physics chunk about 1.1 MB",
// "renderer chunk at most 250 KB") — a binary KiB would silently disagree with every number
// this script is compared against by about 2.4%, which is most of a ratchet's tolerance.
const fmtKB = (bytes) => `${(bytes / 1000).toFixed(2)} KB`;

/**
 * BASELINE, gzip-9 bytes per route — a RATCHET like `uiaudit.mjs`'s: fails when a route's
 * TOTAL gzip exceeds baseline + max(2%, 4 KB), reports "lower the baseline" when it drops by
 * more than 5%.
 *
 * MEASURED on the build this Day 1 seam produces with Lane A's `sim3d/`, Lane B's `scene/`
 * and the wiring all present — `npm run build && npm run bundleaudit`.
 *
 * ── RE-MEASURED 2026-09-18, when `sim3d/` moved behind `initPhysics3d()` ────────────────────
 * Until then `src/games/biobuzz/step.ts` imported `step3d` STATICALLY and `scene/renderField.ts`
 * imported two helpers out of `hive3d.ts`/`bodies.ts`, so the whole 3D implementation was
 * reachable from the entry and sat in the MAIN chunk — every player of every game downloading
 * BIOBUZZ's 3D physics to play a 2D DECODE match, which is precisely the thing this file exists
 * to notice. `sim3d/impl.ts` is the lazy barrel now and `initPhysics3d()` is its only importer.
 *   main        907.88 KB — `dist/assets/index-*.js`. WAS 921.71 against a 904.40 baseline (a
 *               17.3 KB overhang that had crept in under the tolerance); −13.83 KB gz.
 *   hostWorker  700.84 KB — `dist/assets/hostWorker-*.js`. WAS 714.66 and FAILING this audit by
 *               1.29 KB, which is the regression that started this. The worker code-splits too
 *               (`worker.format = 'es'`), so it gets its own lazy `impl-*.js`; −13.82 KB gz.
 *   physics3d  1123.14 KB — now FOUR files, not one: `rapier-*.js` (1089.27, the
 *               `@dimforge/rapier3d-deterministic-compat` wasm glue, UNCHANGED), the client's
 *               `impl-*.js` (10.03), the LAN worker's own `impl-*.js` (16.83, which also carries
 *               its copy of the two below), and the `tilt-*.js` shared chunk (7.01: the CAD
 *               collider set plus `sim3d/tilt.ts`, hoisted because the scene chunk and the
 *               implementation chunk both import it). +33.87 KB on a route nobody loads without
 *               choosing 3D physics — that is the whole trade, and it is the right way round.
 *   graphics      5.60 KB — NEW on Day 3, three lazy chunks: `GraphicsSection-*.js` (2.29, the
 *               section itself), `settings-*.js` (1.64, the sixteen-setting model, hoisted
 *               because the section and the detector both import it) and `auto-*.js` (1.68, the
 *               GPU probe behind `Reset to Auto`). MEASURED, and it is what the §10 budget
 *               ("main +≤ 2 KB for the settings UI") is kept to: statically imported, the
 *               section cost the MAIN chunk 2.82 KB gz (921.26 → 918.44 when `Configure.tsx`
 *               was switched to `React.lazy`); lazy, it costs it nothing.
 *   scene       192.28 KB — `dist/assets/renderScene-*.js`. UNCHANGED (+0.03, noise): the two
 *               helpers it used to reach through `hive3d.ts`/`bodies.ts` are the same two
 *               functions, now in the light `sim3d/tilt.ts`, and the CAD geometry it reads did
 *               not move — it is simply no longer a free ride on the main chunk. RAISED to
 *               187.24 on Day 2 by the reticle (`renderLanding.ts` + `renderReticle.ts`), the
 *               chase and orbit cameras and the `project` hook; the heavy part of this chunk is
 *               three.js itself and everything added since is arithmetic. RAISED AGAIN on Day 3,
 *               187.27 → 192.28 (+5.01), by the graphics lane: `RGBELoader` and the PMREM
 *               environment loader (§4.5), the MSAA render target and its blit, the PiP
 *               minimap, the performance overlay, the quality governor and the settings model
 *               this chunk inlines its own copy of. SMAA and SSAO were NOT taken (see
 *               `GFX_NOT_OFFERED`) and that is most of why this is +5.6 and not +30. Still
 *               57 KB inside the §2.5 spec ceiling, kept below as `budgetCeiling` for context —
 *               the RATCHET binds to the measurement, because a budget is not a target.
 *               RAISED AGAIN 2026-09-19, 192.28 → 199.48 (+7.20), by the field-visuals lane and
 *               the owner's render pass on top of it: the shot-path reticle's arc, the clear-
 *               panel edge outlines, the turret's split yaw/pitch nodes, the swerve module and
 *               the two extra roller stripe textures, the braced shooter plates, and the
 *               am-5706 holding box. `scene/renderLanding.ts` was DELETED in the same lane and
 *               gave some of it back. Every one of those is geometry arithmetic; nothing new is
 *               imported into the chunk, which is why +7 and not +70. 50 KB of ceiling left.
 * `other` has no route in a healthy build (every `.js`/`.wasm` file lands in one of the four
 * above) — baseline near zero, so anything landing here at all is worth a look.
 *
 * ── RE-MEASURED on `feat/privacy-cookies` (roadmap item 8) ────────────────────────────
 * The privacy page's "Your data" panel and the storage registry behind it are MAIN-CHUNK by
 * design: `/privacy` must render for a visitor with no account and for the AdSense review
 * fetch, so nothing on it may sit behind a lazy boundary, and `src/storageKeys.ts` is imported
 * by `settings.ts` and `theme.ts` which are on the entry path anyway.
 *   main        929.04 KB — +10.32 over 918.72. The panel, the registry (most of it PROSE: a
 *               purpose and a retention sentence per key, which is the point of it), the CCPA
 *               paragraph and the rest of the legal-text edits, and `fetchMyExport`.
 *   graphics      4.01 KB — −1.59 from 5.60, and it is the same bytes moving rather than bytes
 *               saved: `graphics/settings.ts` and `graphics/store.ts` used to hold their own key
 *               literals and now import them from the registry, so the three key strings are
 *               counted once in main instead of once in the lazy chunk. Locked in because the
 *               ratchet asked; it is not a win to defend.
 *
 * ── RE-MEASURED 2026-09-19, the pre-publish audit ─────────────────────────────────────
 *   main        927.95 KB — −5.99 from 933.94: the BIOBUZZ scene gallery left the entry chunk
 *               (see the `gallery` route above). The same audit's own additions to main — the
 *               legal-page gate suspension, the auth dialog's a11y, `coerceCaps`, the analytics
 *               query strip — are inside the noise of that.
 *   gallery       7.33 KB — NEW: `Gallery-*.js`, the lazy gallery chunk. Bytes that used to be
 *               counted under main; a stable build never requests it.
 *   hostWorker  706.37, physics3d 1125.26, scene 199.67 — within noise (+0.11, +0.20, +0.19):
 *               the 3D-world disposal, the shared chassis-collider builder and the context-loss
 *               watcher. Baselines left where they were; the ratchet's tolerance covers them.
 *
 * ── RE-MEASURED 2026-09-19, the admin console's verification pass ─────────────────────
 *   main        923.89 KB — −4.06 from 927.95, and −14.70 from the 938.59 the console's own
 *               commit (9162190) had already pushed it to. `App.tsx` imported `Admin`
 *               STATICALLY, which pulled `AdminLive`, `AdminReports`, `AdminAudit`,
 *               `AdminUser`, `AdminStanding`, `adminBits` and `adminCopy` into the chunk every
 *               player downloads to drive a robot — for a route exactly the accounts in
 *               `ADMIN_USER_IDS` can open. One `React.lazy` took all of it out, and took the
 *               moderation features added in the same pass with it.
 *   admin        25.10 KB — NEW (`Admin-*.js` 17.48 + `AdminAnalytics-*.js` 7.61). Bytes that
 *               were counted under `main` until this build, plus suspension, username clearing,
 *               account deletion, the two report lists and the payments panel.
 *   other         1.66 KB — back to just `settings-*.js`. It had been 9.12 and FAILING since
 *               9162190, because `AdminAnalytics-*.js` had no route of its own and fell through
 *               to the bucket whose near-zero baseline exists to catch exactly that.
 *
 * ── RE-MEASURED 2026-09-19, `discord-activity` after pulling alpha (PR #41) ──────────
 *   main        927.11 KB — +3.22 over 923.89, and the split was measured against a clean
 *               `origin/alpha` worktree built the same minute (924.97): **+2.14 is the
 *               activity** — `discordActivity.ts`, the lobby browser, the Lobby "You"
 *               section, the home button and the App/ModeSelect wiring, all MAIN by design
 *               because `inDiscordActivity()` is what decides whether to render them — and
 *               +1.08 is alpha's own tip since the console pass (the URL-state fix in
 *               d64cf19). Under the 4 KB tolerance, which is the overhang this header warns
 *               about, so it is measured here instead.
 *
 * ── RE-MEASURED 2026-09-21, merging PR #41 into alpha ──────────────────────────
 *   main        946.79 KB — RAISED from 927.11, and ⚠️ ALMOST NONE OF THE RISE IS THIS PR.
 *               Measured both trees the same minute, same machine: `origin/alpha` ALONE builds
 *               a 944.61 KB entry chunk, i.e. alpha was ALREADY 20.72 KB over its own 923.89
 *               baseline and this audit was ALREADY RED on it before the merge — the
 *               match-results redesign (5392737..918173b) grew the entry chunk and did not
 *               re-measure here. The merge adds 946.79 − 944.61 = **+2.18 KB**, which is the
 *               activity itself and matches the +2.14 the 2026-09-19 entry above predicted.
 *               Raised to the measured merged value so the ratchet is honest again; the 20.72
 *               is alpha's to explain, and it is called out here rather than folded in
 *               silently, because a baseline raised without an attribution is how a ratchet
 *               stops meaning anything.
 *   discord      44.30 KB — unchanged, and still exactly the SDK: nothing of the activity's
 *               own code leaks into the lazy chunk.
 *   hostWorker 709.94, physics3d 1130.92, scene 203.60 — IDENTICAL to clean alpha to
 *               within 0.05 KB, i.e. alpha's own drift since its last entry (+3.63, +5.86,
 *               +2.16), none of it this branch's. Left where alpha left them, for alpha to
 *               re-measure with whatever moved them.
 *
 * ── RE-MEASURED 2026-09-22, the BIOBUZZ bot rewrite (`src/games/biobuzz/ai/`) ─────────────
 *   Both trees built the same minute, same machine: clean `origin/alpha` (d734a65) against the
 *   rewrite on top of it.
 *   main        963.55 KB — RAISED from 946.79. Clean alpha builds 955.52, so **+8.03 is the
 *               bots** (the new policy, `ai/geom.ts`, the build roster) and +8.73 is alpha's own
 *               drift since 2026-09-21, still under the tolerance and called out here rather than
 *               folded in silently.
 *   hostWorker  720.96 KB — RAISED from 706.26, which it was FAILING by 0.57 KB. Clean alpha
 *               builds 713.37: **+7.59 is the bots** (the LAN host runs a `Room`, and a `Room`
 *               seats bots) and +7.11 alpha's drift. The AI is sim code the server and the worker
 *               both need, so it cannot be lazy the way the 3D chunk is.
 *   Every other route identical to clean alpha to 0.01 KB.
 *
 * ── RE-MEASURED 2026-09-27, FULL PREDICTS EVERYTHING (BIOBUZZ online, `src/game.ts`) ──────────
 *   Both trees built the same minute, same machine: clean `origin/main` (8edbe69c) against the
 *   change on top of it.
 *   main        984.28 KB — RAISED from 963.55. Clean main builds 982.64, so **+1.64 is this
 *               change**: the world-tier routing, the snapshot-agreement digest
 *               (`src/net/worldDigest.ts`) and the world-step probe. It is client prediction the
 *               render loop runs every frame, so it cannot be lazy the way the 3D chunk is; the
 *               engine rewind itself is in the lazy physics3d chunk. The other +19.09 is drift
 *               since 2026-09-22 (the lag fix, contact drawing, Auto, and alpha's own merges),
 *               which had crept to within 0.18 KB of the tolerance; called out here, not folded in
 *               silently.
 *
 * ── RE-MEASURED 2026-10-01, the robot import feature branch (bundle trim) ────────────────────
 *   Built the same hour, same machine: the alpha base it forked from (3834b2a1) against the branch
 *   with its lanes merged, and the main chunk taken apart by sourcemap, file by file.
 *   main        1013.97 KB — RAISED from 984.28. The branch BUILT 1021.60 against alpha's 989.17
 *               (+32.43). Three things that did not belong in the entry chunk moved out first, −7.63:
 *               `robotImport/library.ts` (IndexedDB: the visuals relay's client imported it
 *               statically, which is why its route read `absent`), the relay's PNG/GLB validators
 *               (`net/visualCheck.ts`, ~3.3 KB, fetched on the first look) and the three games'
 *               placement checks (`games/importMechChecks.ts`, ~2.6 KB, in the editor's chunk now).
 *               What is left is +24.84 over alpha and is code a match or the robot page runs for an
 *               imported robot, none of it lazy-able: the footprint polygon and mouth-carve sim
 *               (`sim/imported.ts`, `importedMech.ts`: 5.3, run by prediction every tick), the 2D
 *               sprite and asset seam, the two games' sprite and preview branches, `FootprintSvg`
 *               (5.7), each game's `importMech.ts` (1.0), the robot page's row, panel and notices
 *               (4.3), the sim/net plumbing (physics,
 *               robot, spawn, field, mounts, the spec admission and the replay format: 3.4), the
 *               visuals relay client (2.1) with its wire constants and bridge (0.9), and the app's
 *               route, test-drive and lobby wiring (2.2). The other +4.89 of the distance from the
 *               old 984.28 is alpha's own drift since 2026-09-27 (989.17), called out, not folded in.
 *   hostWorker  797.84 KB — RAISED from 778.01. Alpha base 781.68 (+3.67 drift); the branch is +16.16:
 *               a LAN host runs a `Room`, and a Room steps imported robots (`sim/imported.ts` and
 *               `importedMech.ts`: 5.4) and relays their look (`server/importVisuals.ts` 2.3 and the
 *               validators 2.8, which the room runs synchronously on the last frame, so they cannot
 *               be lazy there as they are in the client). Only a LAN host downloads this worker.
 *   scene       231.54 KB — RAISED from 226.59 (alpha base 226.61): +4.93 = `renderImported.ts` (+2.86,
 *               the imported robot's 3D draw) and +1.98 from three.js now living in a chunk the
 *               importer and the scene share, so the same bytes compress as two files.
 *   relay        3.35 KB — NEW, `visualCheck-*.js` (see the route table).
 *   library      2.26 KB — was 1.85, measured before the relay client reached it: the lite-mesh
 *               cache reads (`meshLiteFor`, `putMeshLite`) are in the one shared chunk now.
 *   importerui  24.18 KB — was 21.55 (+2.63): the placement checks and their shared helpers, which
 *               moved here from `main`.
 *   physics3d   1144.96 KB — NOT raised: alpha's own base already measures 1143.47 against the 1125.06
 *               below (+1.49 is the branch), inside the 2% tolerance either way.
 *
 * RECALIBRATE by running `npm run build && npm run bundleaudit` and copying the printed gzip
 * totals in here, the same way `uiaudit.mjs`'s header describes lowering ITS baseline.
 */
const BASELINE = {
  // 2026-10-08: 1013.97 -> 1034.49, RAISED on purpose and measured, not crept into: alpha's own
  // base (c52b145a) already measures 1030.32 (+16.35 of drift on alpha, inside the 2% tolerance),
  // and the pace line adds +4.17 — the score-bar tag, the Pace setting, the replay viewer's Use as
  // pace, `usePace` and the resolver/curve store it calls, and the live curve solo practice records.
  // The re-simulation itself is the lazy `paceWorker` route, not main.
  // 2026-10-24: 1034.49 -> 1055.46, RAISED on purpose and measured: alpha's own base (2c676c1a)
  // already measures 1052.63 (+18.14 of drift since the last raise, inside the 2% tolerance), and
  // the opponent-NECTAR work adds +2.83 — the intake feed and sorter vocabulary, `nectarReject.ts`,
  // G408, the builder's two new pickers, the NECTAR bar sprite and the REV touch button.
  // 2026-11-04: 1055.46 -> 1080.27, RAISED on purpose and measured: alpha's own base (f1dd6053,
  // built from a clean export) already measures 1079.25, past the tolerance by itself (+23.79 of
  // drift since the last raise, not attributed here), and the plate fonts add +1.02 — the face
  // registry and loader (`src/plateFonts.ts`), the builder's Plate numbers row and the five font
  // credits. The glyph table and the sign's layout are in the scene chunk (+1.17 there), and the
  // fonts themselves are separate files: inlined, Vite's 4 KB default had put +10 KB here.
  // 2026-11-26: 1080.27 -> 1097.36 (+17.09), RAISED on purpose and measured, from a stable build of
  // the merge tree: the go-public controls (the Public/Private and imported-robot rows in the room
  // screen and Configure, Network), the share-your-look consent dialog and the visuals client that
  // sends and withdraws a look, the new input modules (the gamepad picker and stick axes) and the
  // room and lobby wiring that goes with them. Checked against the built files, not assumed:
  // none of the importer's measuring code is in `main` (its check sentences exist only in
  // `geometry-*.js`), and `src/net/visualCheck.ts` takes its two mesh-box constants from
  // `robotImport/types.ts`, a types-and-constants module (its only import is `import type`).
  // 2026-12-26: 1097.36 -> 1120.62 (+23.26), MEASURED. 21.17 of it was already there (drift inside the
  // tolerance, not attributed here); +2.09 is the wide sandbox ranges: the typed dial and its slider, the
  // limits table and the settings merge for a build with the narrow ranges.
  // Later that day: 1120.62 -> 1112.9 (-7.7), MEASURED: the contributors page and the results screen's report
  // forms are fetched when they are wanted.
  // 2026-12-26: 1112.9 -> 1111.3, MEASURED: the results screen left for its own chunk (`reveal`), and `main` keeps
  // the settling line that opens it.
  // 2026-12-28: 1111.3 -> 1134.4, MEASURED: 21.97 of it was already there (alpha @ d54ae4b5 builds at 1133.27, inside
  // the tolerance); the rest is the preset picker, its data and the New robot popup.
  // 2026-12-28: 1134.4 -> 1156.3 (+21.9), MEASURED: the tutorial work, which is both games' lessons, the marker
  // drawn on the field and the card. Against alpha's own two figures above the same build is +21.8 and +21.9, so
  // none of it is drift. Measured on a build without Zenith: measure it again on one that has it.
  // 2026-12-30: 1134.4 -> 504.91 (-629.5), MEASURED: the 2D physics engine left for its own chunk (`physics2d`),
  // fetched behind the page instead of before it.
  // The two together, MEASURED on the merged build: 528.6.
  // 2027-01-02: 528.6 -> 535.44, MEASURED with Zenith: PRs 140 to 148 merged (room links, kick and ban, held seats, ties).
  main: { gzip: 535.44 * 1000 },
  // 2026-12-30: NEW, MEASURED: Rapier 2D (`rapier2d-*.js`). Unchanged bytes keep their name, so a deploy no longer
  // sends it again; the two sim workers import the same file.
  physics2d: { gzip: 626.57 * 1000 },
  // 2026-12-28: NEW, MEASURED: first-time setup, fetched once by a device that has never opened DSIM.
  setup: { gzip: 2.9 * 1000 },
  // 2026-12-26: NEW, MEASURED: the winter decor's components. Its stylesheet is a lazy file beside it (2 KB), and the
  // boot screen's half is in `index.html` (+4.3 KB). `main` grew 0.67 KB for the loader and the wiring, inside
  // the tolerance, so its baseline stays.
  winterpage: { gzip: 0.73 * 1000 },
  // `@discord/embedded-app-sdk` behind `watchDiscordParticipants`'s dynamic import —
  // loaded only inside a real Discord Activity embed (`onDiscordHost()` gates the
  // import), so no ordinary player downloads it. MEASURED 2026-09-18.
  discord: { gzip: 44.30 * 1000 },
  // 2026-09-25: 720.96 -> 778.01 (+57.05), MEASURED. The LAN host runs `server/room.ts` in a
  // tab, and a custom room now plays Zenith autos (docs/area/autos.md), so the room statically
  // imports the auto seat and with it Zenith's planner and follower (the `autos` chunk's content,
  // 55.75 KB). Only a player HOSTING a LAN room downloads this worker; nobody else pays for it.
  // 2026-10-01: 778.01 -> 797.84 (+19.83), MEASURED: the imported robot's sim and the visuals relay,
  // which a LAN host's Room runs (see the RE-MEASURED entry above). Alpha's own drift was +3.67 of it.
  // 2026-10-24: 797.84 -> 841.86 (+44.02), MEASURED: the LAN host's Room imports the auto seat
  // statically, so it carries the same re-vendored Zenith as the `autos` chunk (+35.27 there; see
  // that entry), plus alpha's drift since 2026-10-01. Still only a player hosting a LAN room pays it.
  // 2026-11-26: 841.86 -> 818.82 (-23.04), LOWERED to lock in. Measured on a stable build: autonomous
  // is compiled out of anything but an alpha build (`__DSIM_ZENITH__`, docs/area/autos.md "Going to
  // main"), so the Room's auto seat resolves to its stand-in and Zenith's planner is not carried. An
  // alpha build (`VITE_APP_CHANNEL=alpha`) carries it again and measures about 23 KB higher.
  // 2026-12-28: 818.82 -> 835.38, RAISED: the BIOBUZZ rules it hosts, `SIM_PATCH` 12 to 23 (open intakes, sandbox robots,
  // build limits, folded starts). The last patch is 0.2 KB of it. Nothing new is imported.
  // 2026-12-30: 835.38 -> 207.39 (-627.99), MEASURED without Zenith on both sides (788.63 -> 160.64): the 2D engine is
  // the shared `physics2d` file now.
  // 2027-01-02: 207.39 -> 211.98, RAISED: kick, ban, held seats and the robot door in the shared `room.ts`. Nothing new is imported.
  hostWorker: { gzip: 211.98 * 1000 },
  // 2026-10-07: NEW, MEASURED. `paceWorker-*.js` (see the route table): the server-safe sim and
  // Rapier 2D, the replay player and the curve. The same weight as the LAN host's sim, and like it
  // fetched only by somebody who uses it: a player with a pace on whose curve is not yet stored.
  // 2026-12-26: 725.11 -> 739.65 (+14.54), MEASURED: 13.38 of drift already there, +1.16 the wide sandbox
  // ranges in the sim it carries.
  // 2026-12-30: 739.65 -> 121.35, MEASURED: the 2D engine is the shared `physics2d` file now.
  paceWorker: { gzip: 121.35 * 1000 },
  // 2026-10-04: 1125.06 -> 1147.60 (+22.54), MEASURED. 22.26 of it was already on alpha
  // (e5c3f6a8 builds 1147.32, 0.24 under the tolerance edge); the side-roller import fix
  // (`SIM_PATCH` 6: `bbImportClipReach`, the patch flag threaded through the 3D compound) is the
  // last 0.28, which crossed it.
  // 2026-10-07: 1147.60 -> 1177.08 (+29.48), MEASURED. +29.17 is the PACE WORKER's own copy of the 3D
  // implementation (`impl-*.js`, byte-identical in size to the LAN host worker's): a worker bundle
  // code-splits on its own, so it carries its own chunk. Fetched only to pace against a 3D replay.
  // The other +0.31 is alpha's drift.
  physics3d: { gzip: 1177.08 * 1000 },
  // 2026-09-19: 199.48 -> 201.44 (+1.96). The owner's render pass made three meshes REAL —
  // a swerve pod that is a pod (top plate, azimuth ring, fork, 3-in wheel, belt drive)
  // instead of a squat box, a flywheel motor behind the hood driving through a belt, and a
  // telescoping box tube — plus the in-reach collar. It crept in under the 4 KB tolerance,
  // which is exactly the overhang this header warns about, so it is measured here instead.
  //
  // 2026-09-19, the SECOND owner pass: 201.44 -> 205.83 (+4.39), which crossed the tolerance.
  // ⚠️ ONLY 0.93 OF IT IS THAT PASS. The tree measured 204.90 BEFORE a line of it was written —
  // 3.46 KB had already crept in under the tolerance, which is the overhang this header warns
  // about happening twice in one day. Measured, not inferred: a `npm run build && npm run
  // bundleaudit` on the clean tree printed 204.90.
  // What the pass itself added: the ROBOT SIGN assembly (§12.4 R401–R403 — two plates, the
  // team-number canvas, the basis-built orientation), the AprilTag bleed-through texture and
  // its material, the clear panel's Fresnel shader chunk and its JS twin, the side plate's
  // relief ramp, and the cosmetic top caps. Every one of them is geometry or a texture that a
  // 3D scene has to carry; none of it is reachable from the main chunk.
  //
  // 2026-09-20: 205.83 -> 209.99 (+4.16), just past the 4.12 KB tolerance. The ground-beam
  // winding fix (`fixGroundBeamWinding`, `renderFieldGlb.ts`) — `weldedComponents` grew a zMin/
  // zMax pass, and `shellWindingStats` is a new exported measurement the RENDER lane calls
  // directly against the shipped GLB, the same relationship `sheetFacingBalance` has to the
  // open-sheeting check. Real load-time logic (a `THREE.DoubleSide` material clone + a per-mesh
  // triangle partition), not a comment; scoped to the frame nodes only.
  //
  // 2026-09-21: measured at 213.95, still UNDER the 4.12 KB tolerance, so the number below is
  // deliberately NOT moved — but recorded here, because this is the creep-under-tolerance case
  // the header above warns about and the next pass to cross it should not have to untangle three
  // sessions' work. **+2.15 KB of the +3.96 is the WHOLE-FIELD WINDING REPAIR**
  // (`repairFieldWinding`, `renderFieldGlb.ts`), measured in isolation by bundling that one module
  // at HEAD and with the change (esbuild, minified, `three` external: 15.44 -> 17.59 KB gzip). It
  // REPLACES `fixGroundBeamWinding`, so the net is a shell-topology + orientation-propagation core
  // and a local-frame geometry split, less the world-space partition pass that came out. The
  // remaining ~1.8 KB is concurrent `scene/renderRobots.ts` work that was uncommitted in the tree
  // at the time and is not this change's to claim.
  //
  // 2026-09-21, THE DRIVE WHEELS: 209.99 -> 216.61 (+6.62), which is past the 4.20 KB tolerance,
  // so the number below moves. ⚠️ **ONLY ~2.7 KB OF IT IS THIS PASS.** The note directly above
  // measured the same route at 213.95 earlier the same day and deliberately left the baseline
  // alone — so 3.96 KB of this step is that overhang finally being booked, not new.
  // What the wheel pass itself added, measured in isolation (the new part table + `barrelProfile`
  // / `rollerGeometries` / `plateGeometries` / `tyreGeometries` / `buildDriveWheel` / `WHEEL_LOD`
  // / `bbWheelDetail`, bundled alone with esbuild, minified, `three` external and the file's own
  // helpers stubbed): **1.78 KB gzip**, against roughly 0.35 KB for the `CanvasTexture` stripe
  // generator it REPLACES. The rest is the tier plumbing in `renderScene`/`renderPreview`.
  // It buys real geometry for five drivetrains at two tessellation levels — eleven barrel rollers
  // on 45° axles, two staggered omni rows, a crowned traction tyre — where there was a painted
  // 64×64 canvas of diagonal lines. There is no cheaper way to draw a mecanum that is a mecanum,
  // and the owner's report was that the painted one read as the wrong machine.
  //
  // 2026-09-22, FRONT/BACK MARKS + THE BOX TUBE RIM AIM: 216.61 -> 221.06 (+4.45), just past the
  // 4.20 KB tolerance. All of it is renderRobots.ts/parts.ts geometry: `bbFrontMarks` (the light
  // bar, the deck arrow, the ribbed hazard bar, one emissive material), the tube's smoothstep ease
  // and yaw/pitch/extension slew, and the rim-aim backoff. Nothing new is imported into the chunk;
  // the route list is unchanged. 29 KB of ceiling left.
  //
  // 2026-09-27, THE EXTREME TIER: measured at 223.86, under the 4.42 KB tolerance, so the number
  // is NOT moved; recorded for the next pass that crosses it. Main at 023dc75e, built the same
  // hour with no change, measured 222.62, so +1.56 of the overhang predates this and +1.24 is the
  // tier: the lazy loader for `renderPost` (which carries the passes themselves, see `postfx`),
  // the three.js core classes only those passes use (Rollup keeps three's own module in this
  // chunk, so they are emitted here), the emissive and panel-cap wiring, and the preview clamp.
  //
  // 2026-09-27, PHYSICAL MATERIALS: measured at 224.92, +1.06 over the 223.86 above and still under
  // the 4.42 KB tolerance (225.48), so the number is NOT moved; recorded, and the next pass will
  // cross it. The +1.06 is the two scenes' wiring to the lazy `surfaces` chunk — `syncSurfaces`,
  // the drop path, the probe-capture trigger and the raise/lower around the scene pass in
  // `renderScene.ts`, the robots-only twin of it in `renderPreview.ts` — plus the three.js core
  // classes only that chunk uses (`CubeCamera`, `WebGLCubeRenderTarget`, `DataTexture`), which
  // Rollup emits here with the rest of three. The shaders, the finish table and the generators are
  // in `surfaces`.
  //
  // 2026-09-27, THE ROBOT/FIELD/VENUE APPLIERS: measured at 225.14, +0.22 over the 224.92 above
  // and still under the 4.42 KB tolerance (225.48), so the number is NOT moved. The appliers
  // themselves are counted in `surfaces`, below; what lands here is the wiring `renderScene.ts`
  // and `renderPreview.ts` do around them — the robot shadow row (`setRobotShadows`),
  // `robotsChanged()`'s identity check replacing the old child-count one, and the probe recapture
  // trigger.
  //
  // 2026-09-28, TILE JOINTS AND ROBOT OVERLAPS: 225.14 -> 226.59 (+1.45), which crossed the
  // tolerance, so the baseline moves to it. What was added: the dovetail seam and tile outlines
  // (`renderTiles.ts`), and in `renderRobots.ts` the intake-arm keep-outs, the butterfly traction
  // placement, the top-cap and end-bar pieces and the measured turret rest pose (`restTurretHeads`).
  //
  // 2026-10-01, THE IMPORTED ROBOT: 226.59 -> 231.54 (+4.95), MEASURED. `renderImported.ts` (+2.86) and
  // three.js moving into a chunk the importer shares (+1.98): see the RE-MEASURED entry above. 18 KB of
  // ceiling left.
  //
  // 2026-10-10, AUTO'S EXTREME TRIAL: measured at 234.95 against 234.35 for be3dc944 built the same
  // hour (+0.60: the GPU timer in `renderGpuTimer.ts`, the readiness check, the context-loss
  // verdict), still under the tolerance, so the number is NOT moved. The base itself was already
  // 2.81 over 231.54.
  // The review fixes on the same branch (the trial's bounded end, the size-keyed verdict, the lazy
  // GPU timer) measured 235.13 (+0.18), still under it, not moved.
  //
  // 2026-10-10, THE PHOTOGRAPHED VENUES: 231.54 -> 237.12, MEASURED, which crossed the tolerance, so
  // the baseline moves to it. The base it branched from (be3dc944) builds 234.35, so +2.81 is drift
  // that had crept in under the tolerance and +2.77 is this pass: `renderPhotoVenue.ts` (the
  // projection's two shaders, the backdrop loader and its failure memory, the contact band) and
  // `renderScene.ts`'s venue swap and photo wiring. The photographs themselves are static files
  // under `public/venues/`, not chunks. 12.9 KB of ceiling left.
  //
  // 2026-10-11, the same venues after review: 238.10 (+0.98), inside the 4.74 KB tolerance, so NOT
  // moved — recorded so the creep is visible. The orbit and free cameras held in the photographed
  // room (`renderCameras.ts`), the shadow catcher cut to the sun's footprint and the no-IBL dim
  // (`renderPhotoVenue.ts`), the outdoor stand-in's sky (`renderEnvironment.ts`).
  //
  // 2026-10-10, THE HIGH CHASSIS AND MECHANISMS (gfx/robot-detail): 231.54 -> 237.63, MEASURED,
  // which crossed the tolerance (236.17), so the baseline moves to it. +3.28 is this branch,
  // measured by building its base (be3dc944) the same day: 234.35 there, so the other +2.81 had
  // already crept in under the tolerance before it. What was added, all in `renderRobots.ts`:
  // `chamferBox`, `plateExtrude` and `chamferRing` (the edge breaks), `bbSidePlateCut` and the
  // cut-plate builder, the cap screws, the merge cache's reference counting and eviction (+2.53),
  // then the mechanisms' breaks and `roundSeg` (+0.75). 12.4 KB of ceiling left.
  //
  // 2026-10-11, THE BAY (gfx/robot-detail Stage 2): 237.63 -> 238.70 (+1.07), inside the tolerance,
  // so the number is NOT moved. The bay itself — 7.89 KB, which in the scene chunk took it to 245.49
  // — is its own lazy chunk (`bay`, below); what stays here is the shooter's 5203 profile, the
  // loader and its rebuild keys, and the preview's rebuild on load.
  //
  // 2026-10-11, THE THREE GRAPHICS BRANCHES MERGED (auto-extreme, photo-venues, robot-detail):
  // 243.22, MEASURED on the merge, which is each branch's own growth added together (auto +0.78,
  // venues +3.75, robots +4.35 over be3dc944's 234.35). The baseline moves to it. 6.8 KB of
  // ceiling left: the next renderer feature that is not drawn on every frame belongs in a lazy
  // chunk of its own (`kit`, `surfaces`, `postfx` are the pattern).
  // 2026-12-18: 243.22 -> 246.74, the built size: an import's hood node turned with the turret's pitch
  // (`importedHoodNodes`, `hoodTilt`) and the stored hood's reader, with what this branch carried before.
  // 2026-12-25: 246.74 -> 246.67, MEASURED. The round-three robots took it to 263.67; `imported`, `preview`,
  // `shotheads` and `extras` below were split out of it, and High's shapes and motor went to `bay`.
  // 2026-12-26: 246.67 -> 244.19, MEASURED: the closed body and one set of launcher heads for every tier.
  // The same day: 244.19 -> 249.28, MEASURED: the pocketed side and end plates (`renderPlates.ts`), which Low and Medium
  // draw too, are 1.81 of it; the commit they started from was already 247.47. 0.7 KB of ceiling left.
  // 249.28 -> 249.96, MEASURED: the winter decor's merge and the upper plates' rows of ribs. ⚠️ 0.04 KB of ceiling left:
  // the next thing added here has to move something out first.
  // 2026-12-26: -> 249.94, MEASURED: the redrawn shooter heads, High's bearing and motor can out of this chunk.
  scene: { gzip: 249.94 * 1000, budgetCeiling: 250 * 1000 },
  // 2026-09-21, THE EIGHT PAINTED ENVIRONMENTS: 4.01 -> 5.56 (+1.55), well inside the 4 KB
  // tolerance, so the number below is deliberately NOT moved — recorded here for the same reason
  // the `scene` note above records its own under-tolerance creep. The growth is DATA:
  // `graphics/environments.ts` gained a light rig and a painted-dome recipe per entry, and eight
  // entries. It is the cheap half of the trade — the alternative was eight more 1.6 MB HDRIs,
  // which would have cost this route nothing and the PLAYER 13 MB. The PAINTING lives in
  // `scene/renderEnvironment.ts` and lands in the `scene` route, which did not move (216.61 ->
  // 216.60): a few hundred bytes of canvas calls against a 217 KB chunk.
  //
  // 2026-09-27, THE EXTREME TIER: measured at 6.68, still inside the tolerance, number not moved.
  // Main at 023dc75e measured 6.52, so +0.16 is this pass (the Extreme tile, the AO and bloom rows,
  // the Max shadow tile) and 2.51 was already over the 4.01 before it.
  //
  // 2026-10-10, AUTO'S EXTREME TRIAL: 6.74 at be3dc944 (built the same hour) -> 8.30 (+1.56), which
  // crosses the 8.01 tolerance line, so the baseline moves to it. Almost all of it is `auto-*.js`
  // (1.76 -> 3.29): the trial, the Extreme guard and their constants in `graphics/auto.ts`. That
  // chunk is SHARED: `renderScene-*.js` imports the governor from it, so this route is billed for
  // code every 3D player loads anyway; destructuring the Reset-to-Auto import does not shrink it
  // (tried: 8.33). The section's Auto hint is +0.03. `settings-*.js` (2.34 -> 2.58) routes to
  // `other` on both builds.
  // The review fixes on the same branch measured 8.80 (+0.50: `auto-*.js` 3.29 -> 3.76 for the
  // bounded trial, the size-keyed verdict and the 75/144/165 Hz late line; the hint +0.03), inside
  // the tolerance, so the number is NOT moved.
  graphics: { gzip: 8.3 * 1000 },
  // 2026-09-27: NEW. `renderPost-*.js`, the post-processing chunk: three's GTAO pass (with its
  // shaders and the simplex noise it seeds from) and UnrealBloom, plus `renderPost.ts`'s own
  // subclass, high-pass shader and ping target, measured on the build that introduced it. Lazy:
  // fetched only when ambient occlusion or bloom is on, which is the Extreme column and any Custom
  // that turns one on. SMAA is deliberately not in it (its pass alone is 38 KB of lookup
  // textures; `GFX_NOT_OFFERED`).
  postfx: { gzip: 12.3 * 1000 },
  // 2026-09-27: NEW. `renderSurfaces-*.js`, the physical-materials chunk, measured on the build
  // that introduced it: the finish table (`graphics/finishes.ts`, 38 entries, inlined here because
  // only this chunk reads it), the surface kit (procedural detail generators, the one shader patch,
  // the twin swap), the room probe with its exposure and white balance, and the field, robot and
  // venue appliers (the GLSL strings are most of the field's share). Lazy: fetched only when the
  // `materials` row is `physical` (Extreme, or a Custom that turns it on); a 2D player and a
  // standard-materials 3D player pay nothing.
  surfaces: { gzip: 20.74 * 1000 },
  // 2026-12-26: `bay` (29.71) -> `kit` (7.00), MEASURED on the build that closed the robot's body: the motors, hubs,
  // battery, feed, gears and High-only shooters are gone. What is left is High's broken edges, its intake
  // (`renderKitIntake.ts`), the panels' screws and the Box Tube's string. Lazy: Low and Medium never fetch it.
  // 7.00 -> 19.70 the same day, MEASURED: the owner asked for the pocketed aluminium heads and intake plates back
  // (`renderKitShooter.ts`, `renderKitIntake.ts`). `bay` with those in it was 29.71.
  // 19.70 -> 20.48, MEASURED: the side plates' High-only half (rounded corners, broken edges, pocket walls, screws) came
  // over from `scene`.
  // 2026-12-26: 20.48 -> 16.50, MEASURED: no servo, gears, sector or weights on a head.
  kit: { gzip: 15.64 * 1000 },
  // 2026-12-25: NEW, all four MEASURED on the build that split them out of `scene`.
  imported: { gzip: 8.07 * 1000 },
  preview: { gzip: 4.52 * 1000 },
  shotheads: { gzip: 2.91 * 1000 },
  extras: { gzip: 5.86 * 1000 },
  // 2026-12-26: NEW, MEASURED: the trees, lights, garland and snow round the 3D field (9.61) and the 2D
  // backdrop's dressing (1.72). Neither is fetched outside the season or with the decor off.
  winter: { gzip: 11.4 * 1000 },
  // 2026-12-25: NEW, MEASURED on the build that split it out of `scene` (which went 249.19 -> 247.84).
  hdri: { gzip: 1.61 * 1000 },
  // 2026-11-02: NEW. `renderXR-*.js`, the WebXR driver station (PR #119), measured on the build that
  // made it lazy: the rig, the session hand-off, the venue scoreboard and the page context that
  // keeps MSAA off the flat view. Lazy: fetched by `createBiobuzzScene` only on a browser that can
  // open an `immersive-vr` session. As a static import it took `scene` to 249.12 over its 248.08
  // tolerance line; lazy, `scene` measures 247.99 (alpha was 247.33 before #123 and #119).
  xr: { gzip: 1.77 * 1000 },
  // 2026-11-04: NEW, MEASURED on the build that introduced it: the loader chunk 25.16 KB (KTX2Loader,
  // its worker source and Zstandard decoder) and three's Basis transcoder (wasm 247.62 KB, js ~15 KB).
  // Lazy: fetched only when a modeled venue is drawn (High and up), the wasm only when its first KTX2
  // texture is decoded.
  venuemodel: { gzip: 287.81 * 1000 },
  gallery: { gzip: 7.33 * 1000 },
  // 2026-09-24: the Zenith autos chunk, MEASURED on the build that introduced it — Zenith's
  // planner, follower and schema (zod) plus `src/auto/`. Lazy: see the `autos` route.
  // 51.97 -> 55.77 (+3.80) the same day: the headless runner (`runAutoHeadless`, "Simulate in
  // DSIM" and "Drive it here") and the preview projection (`view.ts`) joined the chunk. Measured
  // rather than left to creep under the 4 KB tolerance. The UI that opens it (Autonomous section,
  // `zenithHost.ts`, the HUD line) is in main: +5.15 KB against alpha @ c4afe65's 973.24.
  // 2026-09-26: 55.77 -> 59.93 (+4.16), MOVED here from main rather than grown. Merging alpha put
  // main at 984.51 against its 982.82 ceiling (alpha alone measures 980.38), so the Autonomous
  // panel (`AutonomousSetup.tsx`, lazy in `SoloSetup`) and the editor popup (`zenithLaunch.ts`,
  // `zenithHost.ts`, behind the client entry `src/ui/zenithEditor.ts`) went lazy. Main is 980.94
  // after it, +0.56 against alpha: the library read, the lobby chip and the HUD line.
  // 2026-10-24: 59.93 -> 95.20 (+35.27), MEASURED. The re-vendor of Zenith `main` 3bb573c (auto
  // format 4) is nearly all of it, and none of it is dead code: Rollup already drops what DSIM does
  // not reach (marking the three packages `sideEffects: false` built byte-identical chunks). What
  // DSIM now reaches is Zenith's own checks, which run the BIOBUZZ ledger (hive tips, LEGAL_APPROACH),
  // the envelope, transfer and strut rules, and `loadAuto`'s parser over the new file kinds. That
  // is what makes DSIM's findings match Zenith's. The rest is this change's `src/auto` work (shot
  // patience, findings in the file's frame, the load sentences) and the panel's helpers.
  // 2026-11-26: 95.20 -> 62.10 (-33.10), LOWERED to lock in. A STABLE build compiles Zenith autonomous
  // out (`zenithBuildChannel` is `alpha` only, `vite.config.ts`; docs/area/autos.md "Going to main"):
  // `zenithEditor-*.js` 58.26 and `AutonomousSetup-*.js` 3.83 are the editor shell and the panel,
  // and Zenith's planner, checks and parser are not in the chunk. ⚠️ This audit reads a stable
  // build. A build with `VITE_APP_CHANNEL=alpha` carries them again (about 95 KB) and will fail here:
  // audit the build that goes to main.
  autos: { gzip: 64.2 * 1000 },
  // 2026-09-19: NEW. The whole admin console, lazily loaded by `App.tsx`. See the route note
  // above and the RE-MEASURED entry below for what moved out of `main` to create it.
  // 2026-09-25: 25.10 -> 29.75, raised on purpose: the Access and Banners tabs, the lockdown
  // scope controls, and the analytics page's sponsor report and imported-history section. Admin
  // only, so no player downloads it.
  // 2026-11-01: 29.75 -> 42.80, raised on purpose, measured against its base (4efd1334, 30.99):
  // `AdminSponsorPdf-*.js` 8.60, NEW, the monthly sponsor report's PDF writer and layout, a lazy
  // chunk fetched only when someone presses Download PDF; `AdminAnalytics-*.js` 9.21 -> 12.30,
  // the UTC ranges, the loader that cancels and caches, and the fixed product charts.
  admin: { gzip: 42.8 * 1000 },
  // 2026-10-04: NEW, the competition pages (0059), MEASURED on the build that introduced them:
  // the list, a competition's page and its tabs (rankings, matches, the bracket, alliance
  // selection, the organizer's desk), the editor, the join screen, the pure rankings/selection/
  // bracket modules they render from, and the competition client. Lazy, so a player who never
  // opens Competitions downloads none of it; what main carries is the call bar and its one read.
  // 2026-10-04: 20.20 -> 26.34, raised on purpose: ranking points per the Competition Manual
  // (`manual.ts` tables, the card/DQ pass, the new copy, the RP columns, the desk's ranking form
  // and the editor's scheme section). Still lazy; no `manual-*.js` chunk of its own.
  competitions: { gzip: 26.34 * 1000 },
  // 2026-12-13: NEW, DSIM Wrapped (`src/ui/wrapped/`), MEASURED on the build that introduced it:
  // `Wrapped-*.js` 11.65, the page, its eleven cards, the HTML/SVG figures, the share-image drawer
  // and the two sample years. Lazy, so a player who never opens it downloads none of it.
  // 2026-12-13: 11.65 -> 12.91, raised on purpose: the poster restyle (per-card layouts, the
  // stacked time hero, the measured rating line, the dot grid, the head-to-head bar, the summary
  // poster with its actions on the stage, and the share image redrawn to match it).
  // 2026-12-13: 12.91 -> 15.2, raised on purpose: the story player (flood transitions, auto-advance
  // and its pauses, swipe), the kinetic type and rolling-digit components, and the per-card entrances
  // in markup. MEASURED 14.47. Lazy, and the stylesheet (5.96 gzip) ships beside it.
  // 2026-12-13: 15.2 -> 12.2, lowered to lock in: the committed tree builds `Wrapped-*.js` at 11.67.
  // 2026-12-13: 12.2 -> 17.6, raised on purpose: the motion pass (`stage.ts` transition controller:
  // exit, flood, colour morph, parallax, match cuts, count-ups, the summary's assembly, the cold
  // open and hold to pause; `grain.ts`; the depth layers). MEASURED 17.05. The stylesheet ships
  // beside it at 7.78 (was 5.92).
  // 2026-12-14: kept at 17.6. The motion rewrite (one stage layer, travelling entrances) MEASURED
  // 17.07, level with the pass it replaced; the stylesheet fell 7.78 -> 5.39.
  // 2026-12-14: 17.6 -> 18.6, raised on purpose: the field mat drawn from the 3D tiles' geometry
  // (`fieldMat.ts`), the lead-in table and hand-off (`leads.ts`, `leadIn`), the paced scripts and the
  // skip-to-rest tap. MEASURED 18.39.
  // 2026-12-14: 18.6 -> 18.4, lowered to lock in: the mat now draws from `renderTiles.ts` (its own
  // chunk, `tiles`) instead of a copy. MEASURED 18.28.
  // 2026-12-14: 18.4 -> 24.1, the page's music: an original score synthesized at load (`score.ts`,
  // the seam `soundtrack.ts`, the bar grid `tempo.ts`), no audio files. MEASURED 23.90.
  // 2026-12-14: 24.1 -> 20.9, lowered: the score moved to its own lazy chunk (`score` below), the page
  // keeps the seam, the cue timings and the per-card grid. MEASURED 20.72.
  wrapped: { gzip: 20.9 * 1000 },
  // 2026-12-26: NEW, the score reveal, with the results screen's report forms. MEASURED 10.75.
  // Later that day: 10.8 -> 11.6, raised on purpose: the whole results screen is in it now, out of `main`.
  // MEASURED 11.56.
  reveal: { gzip: 11.6 * 1000 },
  // 2026-12-26: NEW, the contributors page, out of `main`. MEASURED 7.48.
  credits: { gzip: 7.5 * 1000 },
  // 2026-12-26: NEW, the replay viewer, split out of `main` when its phone pages were added
  replay: { gzip: 17.4 * 1000 },
  // 2026-12-14: NEW, the card page's music (`score.ts`): a cue per card, the game's own sounds as
  // instruments, split out of `wrapped` and fetched when the page opens. MEASURED 10.24.
  score: { gzip: 10.5 * 1000 },
  // 2026-12-14: NEW, the field mat's tile geometry (`renderTiles.ts`), split out when the card page
  // began drawing its poster mat from it. MEASURED 1.29.
  tiles: { gzip: 1.35 * 1000 },
  // 2026-10-01: NEW, the robot importer (lane 3 of `docs/robot-import-plan.md`). MEASURED with
  // `npm run bundleaudit:importer` (the app plus `engineLoader.ts` as an entry, because no screen
  // imports the loader yet; a plain production build reports both routes absent). The engine
  // chunk is 61.61 (loaders for six formats, meshopt's simplifier with its inlined wasm,
  // GLTFExporter, OrbitControls, the bake and the preview) plus the 0.27 loader.
  // What it does to `scene`: three.js, GLTFLoader, the meshopt decoder and BufferGeometryUtils
  // move into a chunk the two zones share (178.86, routed `scene` by its marker) and
  // `renderScene-*.js` drops to 49.67, so the route measures 228.53 against 226.55 without the
  // importer: +1.98 of import/export glue and two separately compressed files, inside tolerance.
  // 2026-10-01 (lane 4, with lanes 2, 6 and 7 merged): 62.81 = `importerEngine-*.js` 54.57 + the
  // shared `geometry-*.js` 8.24 (the measurement code, which the editor imports too). The feature
  // branch alone measured 61.75 with geometry inside the engine chunk; the +1.06 is the preview's
  // camera presets and collision layer.
  // 2026-10-01 (lane 9, importer performance): 62.82 -> 67.06, raised on purpose. The engine now
  // drives two workers (`importSession.ts`, `measureSession.ts` and their protocols, +2.6) and keeps
  // the main-thread fallback they replace (`parse.ts`, with the streamed STL reader, +1.2); the
  // measurement's split into an orientation half and a finish half is +0.2 in `geometry-*.js`.
  // 2026-10-02 (real CAD): 67.06 -> 69.10, raised on purpose. `importerEngine-*.js` 56.42 (the zip
  // directory reader and the zip/STEP routing, the glTF merge as it reads; three's 3MF loader left
  // for the lazy `threeMf-*.js`, billed to `importworker`), `geometry-*.js` 9.61 (+1.1: front
  // detection) and `fflate.module-*.js` 3.07, three's fflate, now split out because the lazy 3MF
  // chunk shares it (it was inside the engine chunk before).
  // 2026-10-02 (moving parts): 69.10 -> 76.94, raised on purpose. `geometry-*.js` 13.62 (+4.0:
  // `motion.ts`, the round-part fit, the wheel and axle finders and the fold planner, which the
  // editor's picking reads too) and `importerEngine-*.js` 60.25 (+3.8: the preview's picking, tints
  // and Play loop, the stored scene's export and read-back, the lighter mesh keeping its nodes).
  // 2026-10-03 (compressed stored mesh): 76.94 -> 79.85, raised on purpose. `importerEngine-*.js`
  // 60.31 -> 62.49 against ede417c4 built the same minute: the stored-mesh writer (`storedGlb.ts`,
  // quantised attributes and the meshopt container) and `liteMesh` re-writing a compressed mesh as
  // float for the relay. The encoder itself is lazy (`meshoptEncoder-*.js`, billed to `importworker`).
  // 2026-10-03 (moving parts, round two): 79.85 -> 84.28, raised on purpose. `geometry-*.js` 16.82
  // (+2.6: `motion.ts`'s flywheel, turret and deployed-part finders, upright side rollers, the wheel's
  // turns-with rules, the generic spin / swing / slide joints and their gearing) and
  // `importerEngine-*.js` 64.39 (+1.9: `splitLumps`, the preview playing joints and gearing).
  // 2026-10-04 (FLOWER plate bands and cuts): 84.28 -> 89.72, raised on purpose. HEAD before it
  // (14f373dd) already measured 88.24, inside tolerance; `geometry-*.js` +1.5: `computeBands`'s own
  // plate band and `bandCuts`, which measures where each band's hull stands proud of the model.
  // 2026-10-04 (moving parts, round four: Offset Robotics' concept robot): 89.72 -> 95.54, raised on
  // purpose. HEAD before it (41396be9) measured 91.44, inside tolerance; `geometry-*.js` 23.04 -> 27.14
  // (+4.1: `motion.ts`'s surgical-tubing spokes and stars, the staged and transfer rollers, what a
  // wheel's shaft carries, the gears a wheel drives, the wheel click's own wheel; `geometry.ts`'s
  // thin floor slab).
  // 2026-11-06 (moving parts by contact, rings, edge rollers, the wheel guess): 95.54 -> 101.74,
  // raised on purpose. HEAD before it (e91f917c) already measured 99.62, over the line: the 2026-11-05
  // STEP-only and placement work grew it without a raise. This change is +2.12: `motion.ts`'s
  // `touchingPairs` and the contact rules built on it, `ringsAbout`, `findEdgeRollers`, and
  // `geometry.ts`'s `wheelGuessIn` (`geometry-*.js` 29.76 -> 31.87).
  // 2026-11-08 (Offset's FLOWER box): 101.74 -> 106.20, raised on purpose: `motion.ts`'s `liftPayload`
  // (what a lift's stage pushes up, the rollers riding it) with the lazy contact pass it needs, the
  // turret's `onTheRing`, and the 11-07 riders, launcher feed and shaft pivots that came in under the
  // tolerance.
  // 2026-11-09 (a flower ramp apart from the intake arm): 106.20 -> 110.24, raised on purpose. HEAD
  // before it (7fc9928d) measured 110.09, inside tolerance by 0.11: the worker's async search and the
  // 11-09 contact index came in under it. This change is +0.15: `findIntakeArm` splits the ramp from the
  // roller's arm, runs the riders pass on it and deploys it from every point.
  // 2026-11-28: 110.24 -> 114.80, raised on purpose. The audit was not run after 7d3d2b5c and f632a971.
  // Measured against f2a432b0 (the 11-09 raise) built the same way: `geometry-*.js` 39.00 -> 42.98
  // (+3.98: `findGamePieces` and `hangingParts` in `floating.ts`, the body statistics and the contact
  // and ring rules in `motion.ts`, the measurement's new checks in `geometry.ts`; f632a971, plus 17
  // lines in 7d3d2b5c), `importerEngine-*.js` 67.30 -> 67.80 (+0.50: the STEP-only and zip reading
  // changes and `measureSession.ts`'s ball diameters), `fflate.module-*.js` 3.11 and the two loader
  // files 1.03 unchanged. The same commits also made `measureSession.ts` import the three games'
  // configs, which is why the measurement build now hoists a shared chunk: see `topFrame` above (main).
  // 2026-11-29 (the importer's moving parts, third pass): 114.80 -> 120.28 (`bundleaudit:importer`; the app build reads 119.27), raised on purpose. HEAD before
  // it (7b9ee454) measured 118.01, inside tolerance. Now: `motion-*.js` 28.22 -> 29.53 (the code the engine
  // and the scene's `renderSpinLines-*.js` share: a roller seed's outline test, what stands beside an axle,
  // a ball found by its shell, the rod a ramp is bored round, `turretAxis` and `hingeNear`),
  // `renderSpinLines-*.js` 1.02 -> 1.61 (a turret's and a ramp's axis read again at load),
  // `importerEngine-*.js` 67.84 -> 68.19. Fetched only by the importer, or by the 3D scene for a mesh
  // stored before.
  // 2026-12-18 (the drive motor from the CAD's names): 120.28 -> 125.46, raised on purpose. 124.03 before it
  // (turret gears and belts, solid counts, inside tolerance); now `solids-*.js` 0.68 -> 1.47 (Vite put the
  // name table, `motorNames.ts`, in the chunk the engine and the editor share) and `importerEngine-*.js`
  // 68.98 -> 69.63 (the named bodies carried through `prepare`). Fetched only by the importer.
  // 2026-12-18: 125.46 -> 130.50, the built size: the hood that tilts with the shot (`hood.ts`, its
  // editor row), in the importer's chunks.
  // 2026-12-19: 130.50 -> 137.87, the built size (review): the hood's travel read by intersection, its
  // pinion test and the ride along the hood that picks its bodies (`rideHood`, `pinchOn`; the stored shot
  // is still `readShot`'s), the surface floor, and `motorNames-*.js` 0.87 now routed here.
  // 2026-12-19: 137.87 -> 145.37, the built size (a field round of imported robots): strays read by size and
  // gap, folds that turn on past upright, gears by whole tooth counts, stacked cartridges, the drive motor's
  // reduction and a six-wheel tank, in `motion-*.js` and `geometry-*.js`. Fetched only by the importer.
  // 2026-12-20: 145.37 -> 148.59, the built size: the turret's facing read off its hood, a second turret,
  // and a ramp stowed on a pair of pivots, in `motion-*.js`. Fetched only by the importer.
  // 2026-12-28: 148.59 -> 154.29, the built size: 152.34 as it stood, and box select in the preview (`boxPick.ts`,
  // the chunk it shares with the editor and `motorNames.ts`). Fetched only by the importer.
  importer: { gzip: 154.29 * 1000 },
  // 2026-11-05: NEW. `gizmo-*.js` 7.78: the placement handles drawn, picked and G-grabbed in the 3D
  // preview (`engine/gizmo.ts`) and three's TransformControls (~5.6 of it). Statically in the engine it
  // put `importer` at 105.4; lazy, the engine keeps 98.7 and only the Mechanisms step fetches this.
  gizmo: { gzip: 7.78 * 1000 },
  // 2026-10-01: NEW (lane 9). `importWorker-*.js` 104.06 (three.js core, the GLB/glTF, STL, OBJ+MTL
  // and PLY loaders, meshopt's simplifier, the weld and the crease: the parse-to-prepared pipeline
  // that used to block the main thread for seconds; and GLTFExporter for the bake's mesh half),
  // `measureWorker-*.js` 6.50 (`geometry.ts`: the orientation half of a measurement) and
  // `meshoptDecoder-*.js` 7.26 (fetched only for a meshopt-compressed glTF). Fetched when a file is
  // dropped on the importer or a robot is saved, never otherwise.
  // 2026-10-02 (real CAD): 117.82 -> 139.68, raised on purpose. `importWorker-*.js` 107.31 (+3.25: the
  // glTF merge as it reads, the consuming simplification, zip requests) and three LAZY chunks it adds:
  // `threeMf-*.js` 7.96 (three's 3MF loader, fflate's unzip and `miniDom.ts`: 3MF moved off the main
  // thread, fetched only for a 3MF), the main build's copy of it for the no-Worker fallback 7.91, and
  // `zip-*.js` 1.56 (fetched only for a zip). A GLB or STL import fetches none of the three.
  // 2026-10-03 (compressed stored mesh): 139.68 -> 140.34 (ede417c4 measured 141.82 the same minute).
  // NEW `meshoptEncoder-*.js` 8.13, meshoptimizer's encoder with its inlined wasm, fetched on a Save
  // by the bake's writer; one file, since the worker's copy and the engine fallback's are the same
  // bytes. `importWorker-*.js` 107.83 -> 99.66: the bake writes with the encoder now, so GLTFExporter
  // left the worker's main chunk. Then 140.34 -> 154.05: NEW `lite-*.js` 12.26, `liteMesh` and the
  // float writer (`floatGlb.ts`, GLTFExporter), lazy in the worker and fetched only when a room asks
  // for the lighter mesh. It ran on the main thread, 0.3 s from the old 69k float mesh and 0.8 s
  // from a 250k one (Node), which froze the lobby the first time a room asked.
  // 2026-10-04 (FLOWER plate bands and cuts): 154.05 -> 159.18, raised on purpose. HEAD before it
  // measured 157.80; `measureWorker-*.js` +1.4, the same `computeBands` / `bandCuts` code.
  // 2026-11-09 (the moving-part search off the main thread): 159.18 -> 182.25, raised on purpose.
  // `measureWorker-*.js` +23: the finders (`findMoving.ts` and the half of `motion.ts` the
  // measurement never called). On the page's thread the search froze the editor for 2.8 s on a big
  // robot. The engine keeps its own copy for the no-Worker fallback, so `importer` is unchanged.
  // 2026-11-27 (the measure worker's new detection): 182.25 -> 186.34, raised on purpose.
  // `measureWorker-*.js` carries the new code: the floor a robot stands on when a part hangs below
  // its wheels, wheels read from their own level, the ring a wheel row needs, the games' balls
  // offered for deleting, and the robot's size without the parts offered. Measured: `measureWorker`
  // 37.68, `importWorker` 103.48, `lite` 12.29, `meshoptEncoder` 8.13, `meshoptDecoder` 7.26,
  // `threeMf` 7.96 + 7.91, `zip` 1.63. Fetched only when a file is dropped on the importer.
  // 2026-11-29 (the importer's moving parts, third pass): 186.34 -> 194.46, raised on purpose. `lite-*.js`
  // 12.29 -> 18.85: a room's lighter copy is cut from a mesh whose axles are read again (`liteMesh` runs
  // `restoreSpinLines`, with the part of `motion.ts` it needs), so other players see a saved robot's new
  // axles; fetched only when a room asks for the lighter mesh. `measureWorker-*.js` 37.68 -> 39.10: the
  // finders' new rules (the same code as `importer`'s).
  // 2026-12-16 (finder 13: a turret's gears and belts): 194.46 -> 198.96, raised on purpose. The finders'
  // new rules (`findTurretGears`, `findBeltDriven`, `motorBehind`) in `measureWorker-*.js` and `lite-*.js`,
  // the same code as `importer`'s. Fetched only when a file is dropped on the importer.
  // 2026-12-18: 198.96 -> 201.56, the built size (review): the drive motor read from the CAD's names, in
  // `measureWorker-*.js` and `importWorker-*.js`.
  // 2026-12-18: 201.56 -> 205.83, the built size: `findHood` and its travel sweep in the measure worker.
  // 2026-12-19: 205.83 -> 213.20, the built size (review): the hood finder (its travel, the ride along the
  // hood that picks its bodies, the solid table it counts whole) in `measureWorker-*.js` and
  // `importWorker-*.js`. The shot read itself is HEAD's.
  // 2026-12-19: 213.20 -> 221.35, the built size: the same field round's rules, measured in the workers.
  // 2026-12-20: 221.35 -> 226.17, the built size: the same finders (turret facing, second turret, stowed
  // ramp), measured in the workers.
  importworker: { gzip: 226.17 * 1000 },
  // 2026-10-01: NEW. `occt-import-js-*.wasm` 3110.91 (OpenCascade, 7.6 MB raw), `stepWorker-*.js`
  // 21.95 (the worker with occt's glue) and `stepReader-*.js` 0.42. Fetched only when a STEP file is
  // dropped; every other import, and every player who never imports a robot, pays nothing.
  // 2026-10-02 (real CAD): 3133.28 -> 3144.41. occt's glue moved into `occtWorker-*.js` 22.02 (one per
  // piece reader, spawned by the STEP worker); `stepWorker-*.js` 10.72 is now the file reader, the
  // zip inflater, the STEP splitter and the pool; `stepReader-*.js` 0.76.
  // 2026-12-19: 3144.41 -> 3157.37, the built size. Against the build before it, only `stepWorker-*.js`
  // grew (51.15 -> 53.34 KB raw: one surface floor on every solid, `dropSlivers`, and a face-split
  // solid's voids kept); `occtWorker-*.js` and the wasm are the same bytes. The rest was the old
  // baseline sitting under the built size, inside tolerance.
  step: { gzip: 3157.37 * 1000 },
  // 2026-10-01: NEW (robot import, rendering lane). `library-*.js` 1.85: the device library behind
  // `importedAssets`' dynamic import; the rest of that lane is +5.60 in `main` (the 2D sprites'
  // import branches, the asset seam, FootprintSvg) and +2.86 in `scene` (`renderImported.ts`),
  // both inside tolerance against the robot-import branch measured the same minute.
  // 2026-10-01: 1.85 -> 2.26: the visuals relay's client reads it too, so `meshLiteFor` and `putMeshLite`
  // are in the shared chunk.
  // 2026-12-19: 2.26 -> 2.99, the built size: this branch's stored-mesh readers (the hood node's extras
  // among them) share the chunk.
  library: { gzip: 2.99 * 1000 },
  // 2026-10-01: NEW. `visualCheck-*.js`, the relay's PNG and GLB validators, behind `importVisualsClient.ts`'s
  // dynamic import (prefetched when a look is asked for or an upload starts). They were in `main` (~3.3 KB
  // of the entry chunk) until this build; the room and the LAN host worker still carry their own copy.
  // 2026-11-26: 3.35 -> 4.68 (+1.33), raised on purpose and measured: the GLB validator now holds a mesh
  // to the stored-mesh box (`VISUAL_MESH_BOX`) and to a drawn-primitive cap, the rules the viewer and
  // Review share. The room and the LAN host worker carry their own copy.
  relay: { gzip: 4.68 * 1000 },
  // 2026-10-01: NEW, the importer's UI (lane 4). `ImportEditor-*.js` 18.75 (the steps, the top-down
  // editor, the preview host, drafts, the review checks), and what the robot page `import()`s on a
  // click: `shareFile-*.js` 1.38, `LibraryDialogs-*.js` 0.75 and `exportRobot-*.js` 0.66. Fetched
  // when a player opens the importer or acts on an imported robot. What the robot page itself
  // carries for imports (the row, the panel, the notice, the test-drive and lobby wiring) is in
  // `main`: +4.53 KB against the feature branch at 5d0e6aa5 (1017.05 -> 1021.58).
  // 2026-10-01: 21.55 -> 24.18 (+2.63): `ImportEditor-*.js` now carries the placement checks
  // (`games/importMechChecks.ts`, the three games' `importChecks.ts` and the shared helpers), which were in
  // `main` as a `GameSimModule` slot and are reached only by the editor. Then +0.53 (lane 9): the
  // editor's two-half measuring (the pending state, the Measuring… notice) and Cancel stopping the
  // import's workers.
  // 2026-10-02: 24.71 -> 28.96, raised on purpose. `ImportEditor-*.js` 26.16: the Moving parts panel
  // and its picking (+3.3) and the rectangle wheel layout with its four fields and snapping (+0.9).
  // 2026-10-04: 28.96 -> 33.14, raised on purpose. The base (alpha 239caa2e) already measured 32.32
  // inside the tolerance (practice tuning, the Detail choice, the generic joints); +0.82 is the
  // Moving parts step of its own (`MotionPanel` rows, Find again, the preview legend).
  // 2026-10-04: 33.14 -> 36.06, raised on purpose. The base (alpha 7fb1d7ba) measured 34.06 inside the
  // tolerance; +2.00 is undo and redo in the editor (`editorHistory.ts`, the edit names in `copy.ts`,
  // the header buttons and the keys).
  // 2026-11-05: 36.06 -> 40.82, raised on purpose and measured. The base (alpha 0e504e80) already
  // measures 38.88 (+2.82 of drift since the last raise, inside the tolerance, not attributed here).
  // PR #126 adds +1.16 (Detail on the drop box before the read, the staged tile, leave parts out of
  // the footprint), and its review +0.78: a zip that holds a STEP (`fileSelection.ts`), the staged
  // Detail kept on the tile with Keep current model, the Review warning for left-out parts, and the
  // share file's `apart`/`motion` validation (`shareFile-*.js` 1.38 -> 1.81).
  // 2026-11-18: 43.01, was 40.82 (+2.19): `shareModelCheck.ts` in `shareFile-*.js` (1.81 -> 4.00),
  // the allowlist a share file's model is held to before it is stored (docs/area/robot-import.md,
  // "A SHARE FILE'S MODEL IS HELD TO WHAT DSIM WRITES"). The route measures 45.00: the other +1.99
  // is drift since the last raise, inside the tolerance and not folded in.
  // 2026-11-26: 43.01 -> 49.67 (+6.66), raised on purpose and measured: `ImportEditor-*.js` 41.19 (the
  // Review item for a model that reaches past the box a room draws, `mesh-reach`, and the draft store
  // and editor work that came with the merge), `shareFile-*.js` 7.17 (was 4.00: the model
  // allowlist now also checks the stored mesh's box and drawn primitives), `exportRobot-*.js` 0.73 and
  // `LibraryDialogs-*.js` 0.58. All of it is fetched only when the importer opens or a robot is acted on.
  // 2026-12-18: 49.67 -> 53.00, the built size: the drive motor read from the CAD's names, the hood's
  // editor row, the share check of `ImportSetup.hood`, and the solid table passed to the hood's search.
  // 2026-12-20: 53.00 -> 58.65, the built size: editing moving parts by hand (groups, the Add menu, the
  // Shot entry and its overlay, click to select, hiding parts while picking).
  // 2026-12-20: 58.65 -> 63.87, the built size: moving parts Phase 2 (tags and Reset, removed rows kept and
  // restored, All settings with the Kind and list menus, the axle on every kind, Isolate, Clear, the share
  // check of the removed rows; the list as found, the normalising pass, the editor's second search).
  // 2026-12-21: 68.80 -> 72.88, the built size: moving parts Phase 3 (the parts list, row names, the hood row's
  // controls, two-point axles, the exit point, the share check of the new row fields).
  // 2026-12-24: 72.88 -> 91.55, the built size: moving parts Phase 4 (a Detail change carries the player's work by
  // position: the body matcher, each named thing's parts and links kept from the read it was named at, the tags
  // worked out from the list as found, one key and one loop for the search that fills it, an edited row kept as the
  // player's changes, the stored exit point).
  // 2026-12-25: 91.55 -> 96.34, the built size: edits made at the other Detail are written down and run again on the
  // setup kept here (`awayEdits.ts`), and Save waits for the list of the build on screen.
  // 2026-12-25: 96.34 -> 100.47, the built size: what was removed is kept per launcher choice, a search that ends after
  // the 60 s wait still lands, and a found link follows its row's parts when the player empties it.
  // 2026-12-28: 100.47 -> 104.51, the built size: Box select and the part colours (`ColorDialog.tsx`, `partColors.ts`).
  importerui: { gzip: 104.51 * 1000 },
  other: { gzip: 1 * 1000 },
};

console.log('BUNDLE AUDIT — docs/biobuzz/plan-3d.md §2.5\n');
console.log('route        file                                              raw        gzip');
console.log('-----        ----                                              ---        ----');
for (const route of Object.keys(BASELINE)) {
  const entries = byRoute.get(route) ?? [];
  for (const e of entries) {
    console.log(
      `${route.padEnd(12)} ${e.file.padEnd(48)} ${fmtKB(e.raw).padStart(9)}  ${fmtKB(e.gzip).padStart(9)}`,
    );
  }
}
// anything that fell through to `other` beyond what BASELINE listed above is still printed —
// `other` is a bucket, not a single file, so list every member.
console.log();

let failed = 0;
let ratcheted = 0;
// without the private Zenith packages these routes build from stand-ins and are smaller: not a
// shrink to lock in, since it would fail every build that has the packages. Growth still fails.
const zenithRoutes = zenithMissing().length ? ['autos', 'hostWorker'] : [];
if (zenithRoutes.length) console.log(`Zenith is not installed: not checking ${zenithRoutes.join(' and ')} for shrinkage.`);
for (const [route, base] of Object.entries(BASELINE)) {
  const entries = byRoute.get(route) ?? [];
  const totalGzip = entries.reduce((sum, e) => sum + e.gzip, 0);
  if (entries.length === 0) {
    // ABSENT is not a failure — a route with no reachable call site in THIS build (e.g.
    // `physics3d` in any build that never reaches `initPhysics3d()`, or `scene` in a build
    // where nothing mounts a 3D view) is correctly absent, not broken. Print the SPEC ceiling
    // when there is one and no measurement to fall back on; otherwise the last baseline.
    console.log(`·  ${route.padEnd(12)} absent (budget ${fmtKB(base.budgetCeiling ?? base.gzip)})`);
    continue;
  }
  const tolerance = Math.max(base.gzip * 0.02, 4 * 1000);
  const over = totalGzip > base.gzip + tolerance;
  const under = totalGzip < base.gzip * 0.95 && !zenithRoutes.includes(route);
  const state = over ? 'FAIL' : under ? 'IMPROVED' : 'ok';
  if (over) failed++;
  if (under) ratcheted++;
  const ceiling = base.budgetCeiling ? `  (spec ceiling ${fmtKB(base.budgetCeiling)})` : '';
  console.log(
    `${state === 'FAIL' ? '✗' : state === 'IMPROVED' ? '↓' : '·'}  ${route.padEnd(12)} ${fmtKB(totalGzip).padStart(9)} / ${fmtKB(base.gzip).padStart(9)} baseline${ceiling}`,
  );
}

console.log();
if (failed) {
  console.log(`${failed} route(s) grew past baseline + tolerance. Find what pulled it in —`);
  console.log('a static import where a dynamic one belongs is the usual cause — or, if the');
  console.log('growth is real and wanted, raise the BASELINE here and say so in the commit.');
  process.exit(1);
}
if (ratcheted) {
  console.log(`${ratcheted} route(s) shrank by more than 5% — lower the BASELINE in`);
  console.log('scripts/bundleaudit.mjs to lock it in, the same way uiaudit.mjs asks.');
  process.exit(1);
}
console.log('ALL ROUTES AT OR UNDER BASELINE');
