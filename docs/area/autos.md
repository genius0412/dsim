<!-- governs: src/auto/**, scripts/zenith-sim.ts, scripts/zenith-e2e.mjs, scripts/vendor-zenith.mjs, scripts/fetch-zenith.mjs, scripts/zenith-fallback.mjs, scripts/smoke-biobuzz/zenith.ts, packages/biobuzz-physics/** -->
# AUTOS: Zenith `*.auto.json` routines, driven by an auto seat

A Zenith auto is the file a team's robot plays through Zenith's robot runtime, drawn and checked
in **Zenith** (`Horizon-36596/zenith`). DSIM plays the same
file in AUTO by **driving** the robot. The plan and its reasons are in
`docs/plans/zenith-autos.md`; the AUTO smoke lane (`scripts/smoke-biobuzz/autos.ts`) is the
contract. BIOBUZZ only: Zenith has no DECODE or Chain Reaction field, and DECODE's `.pp` path
(`src/sim/pathTraversal.ts`) is a different, older thing that this code never touches.

## The rules

- ⚠️ **NOTHING WRITES A POSE OR A HEADING.** The seat (`seat.ts`) runs Zenith's own Pedro v3
  ForesightV3 follower and command tree (`@horizon36596/zenith-core` `createLiveRun`) against the
  robot's REAL pose and velocity each tick, and turns the robot-frame powers into the sticks
  `updateRobot` reads (`drive.ts`, the exact inverse, field-centric and tank included). The old
  `.pp` follower assigned `robot.heading` every tick, which is the heading teleport the owner
  reported; the AUTO lane checks every tick of every run against the drivetrain's own turn and
  speed limits so that shape fails by name. If a behaviour needs a pose written, it is wrong.
- **THE SEAT IS A BOT SEAT.** `step(world, driverCmd)` once per tick, BEFORE the step, into the
  command map the recorder is handed, through `localizeCommand`. So a replay re-simulates with
  NO seat, and the same code will run in `Room.frameCommands` when autos go online. The seat reads
  the world and never writes it, never reads `world.rngState`, and keeps its memory to itself.
- **IT DRIVES ONLY IN AUTO**, and in Free Drive only when ARMED (`arm()`; the controller arms it
  at every world build, so Restart plays the auto again). Outside those it hands the driver's
  command back unchanged, so TELEOP is the driver's at the buzzer and Free Drive never freezes
  (the `.pp` path froze it, because its flag was set in every mode).
- **THE COMMANDS DSIM RUNS** are `shootAll`, `setIntake`, `launcherIdle`, `relocalize`,
  `cancelAll`, and the conditions `hopperFull`, `hopperEmpty`. A robot repository that registers
  the same names with its Zenith runtime deploys the file it practises. A name DSIM does not run
  ends at once and is listed, never refused: a file must not stall on a future command. Zenith's
  "robot.json does not register" finding for such a name is dropped from `LoadedAuto.findings`:
  `unsupported` already lists it, and as an error it put a red line on Zenith's own starter autos.
  ⚠️ **`setRamp` (`state: DEPLOY | STOW`) IS DSIM-ONLY**: the team's robot has no ramp today, so
  its runtime would list it as unregistered. It presses the driver's own RAMP toggle
  (`RobotCommand.bbRamp`) until the ramp is where the file wants it, then waits out the swing. A
  build without the `ramp` intake ends it at once and the panel lists it as not on this robot
  (`GameAutoAdapter.notOnRobot`), rather than as unknown to DSIM. Its summary says "no ramp" once;
  the `notOnRobot` reason leaves "it ends at once" to the panel.
- ⚠️ **A `shootAll` THAT CANNOT SCORE FIRES ANYWAY, LIKE THE ROBOT** (owner, 2026-10-24). Aim Assist
  is on for every robot (`coerceAssists`; headless too): it steers a chassis-aimed launcher, slews a
  turret, and releases FIRE only when the shot would land. From a pose the build cannot score from
  nothing left, and the auto held FIRE for the rest of AUTO (StarterBot 28 in from the cell; it
  scores from 41 to 46). The team's robot runs its own `shootAll` and fires. So the host first lets
  aim assist aim, and switches to `RobotCommand.bbFireUnaimed` (release without the would-land gate)
  only when BOTH the build's aim window has passed (`bbAimWindowS`: its aim plus one launch beat,
  StarterBot **1.35 s**) AND aiming has SETTLED for 0.25 s (`bbAimSettled`: the chassis within
  `BB_AIM_TOL` of aim assist's heading and not turning, or a turret no longer slewing); past the
  window plus 3 s it switches anyway. The window alone was not enough: a tank making a big turn
  while the follower holds its pose fired its first AIMED shot up to 3.37 s in. Measured over the
  five presets (2D 676 poses each, 3D 196): with the rule, no aimed shot is released early except at
  the 3 s cap (6 of 2626 scoring poses, whose aimed shot would have come at 5.6 to 7.3 s), and every
  pose that cannot score empties its hopper (median switch 1.37 s). The seat reports
  `AutoSeatStatus.outOfRange` for 3 s and the HUD reads `AUTO SHOT OUT OF RANGE ON <STEP>`. If even
  unaimed nothing leaves for `bbShotPatienceS` (window plus 1 s), it gives up as before
  (`cantShoot`, `AUTO COULDN’T SHOOT ON <STEP>`). STUCK wins over both.
  ⚠️ **`bbFireUnaimed` IS A SEAT-ONLY BIT** (protocol bit 2048, `SEAT_ONLY_BUTTONS`): it skips a gate
  every driver has, so `sanitizeQCommand` clears it from every client packet. It rides replays, the
  snapshot's `cmds` and prediction like any button. Read from `SIM_PATCH` 9; a world stamped 7
  ignores it, which an AUTO check holds. So is **`seat`** (bit 16384), which `powersToCommand` sets
  on every auto command: a coast robot's zero from code floats at once, a driver's settles first
  (`docs/area/physics.md`, zero power).
- **FORMAT 4**: a `transfer` is planner-only; the runtime and the live run treat it as a zero-second
  wait (one scheduler tick), so it moves nothing. `envelope` and `rejoinFrom` are planner-only too.
  `mirrorAuto` is called without `mirrorId`, so a running routine's transfer and `expect` ids stay
  as written; nothing DSIM drives reads them.
- **THE ALLIANCE RULE IS THE ROBOT'S**: a file's `alliance` names the alliance its poses are
  written for; it is mirrored iff the robot plays the other one, headings and `facePoint` points
  included (Zenith's `mirrorAuto`). ⚠️ Waypoint `ref`s are INLINED FIRST (`load.ts`), because
  `mirrorAuto` leaves a ref alone and `waypoints.json` is canonical.
  ⚠️ **THE FINDINGS ARE THE FILE'S** (`LoadedAuto.findings`): checked on the routine in its own
  alliance, so DSIM names the elements Zenith names for that file (a RED file on a BLUE robot said
  `flower3Foot` where Zenith said `flower1Foot`). A tank's legs are re-headed in the file's frame
  and then mirrored for the seat; `plan` and `estimate` stay the running routine's.
- **THE ROBOT FILE IS DERIVED, NEVER TYPED** (`src/games/biobuzz/auto/`): speeds, accel and turn
  rate from `driveParams`, the footprint from `bbFootprint` (intake reach INCLUDED: the bare
  chassis parked the intake bar 3 in inside a wall), every number labelled `SET FROM SIM` or
  `SET BY HAND`. The follower runs on Pedro v3's defaults except the heading gain (3, tuned in the
  AUTO lane). ⚠️ **No team's numbers go in it**: this repository is public, and the AUTO lane
  fails a label that is not DSIM's own or a file that names a team repository.
- ⚠️ **A TANK IS A MECANUM FILE, DRIVEN NOSE- OR TAIL-FIRST.** Zenith's follower and robot schema
  are mecanum-only (no drivetrain kind). Pedro puts heading feedback before the drive vector, so
  a tank asked to hold a heading it cannot reach drove NOTHING (StarterBot, the kit preset,
  stalled on garden-cycle's first leg for all 30 s). For `adapter.holonomic(spec) === false`,
  `load.ts` re-plans every path leg `tangent`/`tangentReversed` (`LoadedAuto.reheaded`) and
  `drive.ts` `nonHolonomic` steers the request. The robot file states the forward speed as the
  strafe cap (was 1 in/s: a 155 s estimate); what Zenith cannot price is the turn at a corner.
- **STUCK IS SAID, NOT FIXED** (`seat.ts`): a path step with no `timeoutS` whose follower asks for
  power while the robot stands still for 1.5 s reports `stuck`, and the HUD reads `AUTO STUCK ON
  <STEP>`. Waits, commands and author-bounded shoves into a wall never count.
  ⚠️ "Asks for power" means more than HALF the follower's braking cap (`maxBrakingPower`, read
  from the parameters it runs on). A blocked robot's velocity is noise that flips sign each tick,
  and Pedro caps power against it at that cap, so a blocked leg asks for only the cap on about
  half its ticks. A fixed 0.25 floor over Pedro's default 0.2 reset the count there and nothing
  read stuck (2026-10-10).
- ⚠️ **THE FIELD DSIM HANDS ZENITH HAS DSIM'S WALLS.** Zenith's BIOBUZZ file is the manual's
  nominal 144 in (±72); DSIM is FIRST's CAD (±70.674). Against 72 a path 1.3 in past DSIM's wall
  plans clean and then wedges the robot, so the adapter overrides `sizeIn` and derives the season
  rules (`loadSeason`) from that field. ⚠️ **The positions move with it** (obstacles, zones,
  elements, scaled by DSIM's wall over 72; sizes kept): Zenith stretches its full-bleed picture
  over `sizeIn`, so overriding `sizeIn` alone left every overlay 1.3 in off the art at the walls.
  Nested points move too (`POINT_KEYS`: `pivotIn`, and field format 3's strut ends `fromIn`/`toIn`;
  `zIn` and `radiusIn` kept). The AUTO lane walks Zenith's file beside the handed one, so a new
  point key fails by name. Zenith's HIVE legs are CAD numbers already, so the scale puts them
  0.44 in inboard; they still sit inside DSIM's measured leg footprint (lane tolerance 0.5 in).
- ⚠️ **ZENITH IS A LAZY CHUNK.** Only `types.ts`, `coerce.ts`, `library.ts` and `available.ts` are
  in the main chunk, and none of them may import `@horizon36596/zenith-*` (types excepted). Everything else is
  reached through `import('./auto/zenithAutos')`, a facade NAMED so the chunk is not `index-*`
  (it once was, and `bundleaudit` billed it as main). `bundleaudit` routes it as `autos`.
  The CLIENT imports `src/ui/zenithEditor.ts` instead: the facade plus the editor popup
  (`zenithLaunch.ts`, `zenithHost.ts`, which read `window` and `import.meta.env`, so the server
  must not). The robot builder's Autonomous panel is `React.lazy` too. Both went lazy on
  2026-09-26 because the alpha merge put main over its ceiling; keep new auto UI out of main the
  same way.
- **THE LIBRARY IS NOT IN `GameSettings`.** Settings sync to the account under a 64 KB cap
  (`server/api.ts`) and one auto can be most of that, so it is `ZENITH_AUTOS_KEY` in
  `localStorage`, device-local, registered in `storageKeys.ts`.
- **`setup.zenithAuto` IS BOUNDED BYTES** (`coerceZenithAuto`: 40 KiB auto, 8 KiB waypoints, so one `zenithAuto` message fits the server's 64 KiB frame cap) and
  dropped by `coerceSetup` for a game without `GameSimModule.zenithAutos`.
  ⚠️ **THE REAL LIMIT IS THE FRAME, MEASURED AS THE WIRE SEES IT** (merge audit, 2026-11-26). The server
  reads no frame over 64 KiB, and one `{ t: 'zenithAuto' }` message carries the auto AND its waypoints,
  each as a JSON string (every `"` costs two bytes, a non-Latin character two or three).
  `ZENITH_AUTO_WIRE_MAX_BYTES` (63 KiB, `src/auto/coerce.ts`) is the budget for
  `zenithAutoWireBytes(auto, waypoints)`, the UTF-8 bytes of each as a JSON string, leaving the
  envelope (under 1 KiB). `ZENITH_AUTO_MAX_BYTES` (40 KiB of UTF-16 UNITS) is unchanged, so nothing
  accepted before the wire measure is refused for its text alone: a compact auto is 25 to 30% quotes,
  about 50 KiB on the wire at the text cap, and only a file that cannot fit a frame (40,000 quotes are
  80 KB) is refused. Waypoints that would push the pair over the budget are DROPPED by
  `coerceZenithAuto` (silently, by design: the auto still plays); **`autoTooLarge(text, waypoints?)`
  (library) applies the same two tests and must be GIVEN the waypoints at every call site that stores
  or imports an auto**, or it checks the auto alone and a pair that cannot fit a frame saves and then
  loses its waypoints at the door. The sites: the Autonomous panel's import (the waypoints file
  imported beside the autos, and a waypoints-only import against the selected auto) and Zenith's Save
  (`planHostSave`'s entry waypoints, in `zenithLaunch.ts`). Keep `autoTooLarge` and `coerceZenithAuto`
  in step: its sentence is the one the player reads. The one validator is
  Zenith's schema, in the seat: a bad file makes the seat report an error and drive nothing.
  Every load error is one sentence (`sentence()` folds the detail's own full stop). A file above
  the vendored schema's `FORMAT_VERSIONS` gets DSIM's own line ("saved by a newer Zenith (file
  format N), and this DSIM reads up to format M. Reload DSIM; …"), never Zenith's "this build of
  Zenith".
- ⚠️ **AND BOUNDED PATH: 10,000 in** (`AUTO_PATH_MAX_IN`, `refuseLongPaths` in `load.ts`, 2026-11-18).
  Zenith's schema takes any number for a coordinate and its planner samples every 2 in with no cap,
  so a 70-byte file with a pose 100,000 in away planned for 0.8 s, two million inches for 23 s, and
  `1e999` (Infinity once JSON reads it) never returned: on the room's thread at match start, for
  every room sharing it. The sum of every leg's control polygon (never shorter than the curve) is
  read off `resolve`'s tree BEFORE `planAuto`: in `parseAutoText` for the poses in the file, so the
  lobby refuses it, and again in `loadZenithAuto` with the waypoints inlined. 10,000 in plans in
  0.1 s. A wait's length costs nothing to plan. AUTO lane: "an auto with a pose 100,000 in away",
  "a waypoint far off the field".
- ⚠️ **THE DRIVER TAKES THE ROBOT BACK WHEN THE ROUTINE ENDS** (2026-11-28). `createAutoSeat(..., handover)`: with
  it on, the tick Zenith's run reports `finished` the seat calls `host.release()` (an intake the routine left on lets
  go) and returns the driver's command from then to the buzzer, the `seat` bit clear; `status().handover` says so and
  the HUD line reads `AUTO DONE · YOU DRIVE` (`autoHudLine`; `AUTO DONE` where the seat holds). `done` stays the
  state, the trace stays final, and the buzzer still `stop()`s it. Free Drive's trial hands over the same way.
  The DEFAULT IS FALSE (the seat holds the end pose, which the AUTO lane's older checks read, and which
  `runAutoHeadless` wants). Solo and Free Drive pass true. A ROOM passes it per seat from the cap
  **`'autoHandover'`** (`CLIENT_CAPS` and `SERVER_CAPS`): the server hands over only for a client that advertised it
  (`c.caps`, read in `Room.beginMatch`) and the client predicts the hand-over only when the server advertises it
  (`roomServerHas`, `GameController.loadSessionAuto`), so an older client or server on either side keeps the hold
  and prediction agrees. No sim change, so no `SIM_VERSION` / `BALANCE_VERSION` / `SIM_PATCH`: the seat is a command
  producer, a replay holds its commands (the held pose before, the driver's after) and needs no seat. Boards are
  unaffected: ranked, matchmade and record rooms never play an auto (`playsZenithAutos`), and solo practice is
  device-local. If autos ever reach a record room, a hand-over makes the Auto board's `auto_score` and
  `run_length` dishonest (a driver's points inside AUTO): keep them out.
- **A ROOM'S PICKER** (`RoomAutoPicker.tsx`, lazy, billed `autos`): the Setup drawer's Autonomous section lists `Manual`
  then the player's library autos (`.ds-opts.list`), where the server has `'zenithAuto'`, in a custom room of a game
  with autos, on a build that mentions autos. ROOM-LOCAL: it starts from the Solo choice (`activeZenithAutoId`) and
  never writes the library; the pick (`autoPickRef` in `Lobby.tsx`) outlives a reconnect and goes through the
  existing `{ t: 'zenithAuto' }` (null is Manual), so no new message. It is locked while READY, and the server
  clears READY when the auto sent differs from the one held (the same file again, a reconnect's re-send, does not).
  `disabledReason` (`verdict.ts`) is the one seam that marks a row disabled with its reason.
- ⚠️ **AN AUTO WITH ERRORS CANNOT PLAY** (owner, 2026-11-28; `src/auto/verdict.ts`). One verdict, `AutoVerdict`:
  not ok when the load throws or Zenith has ANY finding of severity `error` for the auto on THIS robot build and
  alliance (a path through a wall, into a flower's foot, an illegal start); warnings, and names DSIM does not run
  (listed apart), still play. Never stored: whoever asks computes it (`autoVerdictOf`, lazy chunk;
  `verdictFromFindings`, main). `reason` is the label, the first error in a few words ("Leaves the field (south
  wall)", "Hits flower 1 · 5 more"; `Can’t load`), `full` is Zenith's sentence for a tooltip. It blocks PLAYING
  only: "Drive it here", Simulate in DSIM and Edit in Zenith keep working on a broken auto, because that is how it
  is fixed. Where: the panel's `Play it in AUTO` row is disabled with the reason (and switched off, with a line, when
  an auto that is on turns bad for a new build or side); `createAutoSeat(..., { refuseErrors: true })` (solo, Free
  Drive, a room's local copy, the server) reports `error` like a file that will not load, so the driver keeps the
  robot, `GameController.zenithAutoStart` does not move it to the auto's start, and the pre-match card's AUTO row reads `Off`
  with the reason as its small text; the room picker lists such an auto disabled; the lobby sends Manual
  for one; and the SERVER decides at match start (`Room.startMatch` loads each seated auto ONCE for the start pose,
  the verdict and the seat, `autoLoaded`): no seat, the normal start, and `Auto off: <reason>` to that
  player. It never refuses READY. No new message or cap: it is the autos' own path, which a production client never
  uses. The starters under `scripts/smoke-biobuzz/fixtures/zenith/starter/` carry such errors on several builds
  (they are Zenith's public examples, copied as TEST fixtures and offered to no player): the AUTO lane drives them
  through the seat that does not refuse, and its play checks use DSIM's own `verdict-leg` / `short-leg` autos.
- **SOLO AND CUSTOM ROOMS; NEVER RANKED OR RECORD** (owner, 2026-09-25). Solo: `GameView` loads
  the chunk for Solo practice and Free Drive (the tutorial never gets a seat). Custom rooms: the
  lobby sends the active auto once in `{ t: 'zenithAuto' }` (never on the roster, which carries
  only `autoName`), gated on the server's `'zenithAuto'` cap; `Room.playsZenithAutos` refuses it
  in a ranked, staged or record room and `beginMatch` strips it there. The server seats the robot
  at the auto's start and runs the seat in `frameCommands` beside the bots; the client runs the
  same seat over its prediction (`GameController.loadSessionAuto`). `room.ts` is also the LAN
  host's room, so LAN rooms play autos too. ⚠️ It is a SERVER change: it needs a deploy (alpha
  has its own server, `./scripts/fly-deploy.sh --alpha`), and the Fly image needs the Zenith
  packages (vendored or published) to build.

## Zenith as the editor: `zenith-host/1`

`src/ui/zenithHost.ts` is DSIM's side of Zenith's host protocol (Zenith `site/docs/host-protocol.md`): "Edit in
Zenith" opens a POPUP (never an iframe: Zenith talks back through `window.opener`, and a gated
Zenith's cookie is `SameSite=Strict`) with this build's robot file, the field and the library.
Save comes back as `save` and is validated with `parseAutoText` before it is stored; "Simulate in
DSIM" is answered with `runAutoHeadless`'s trace. Messages are read only from the popup DSIM
opened and from Zenith's origin (`VITE_ZENITH_URL`, default the public app). `zenithLaunch.ts`
is the one place a screen opens it; `window.open` must run inside the click, so it is synchronous.
⚠️ **THE PROJECT IS BUILT AT EVERY `ready`**, from the library as it is then: a reload in the popup
(or the gate's re-login) used to get the project captured at launch, so saved edits came back old.
A reload reopens the auto the session saved last. ⚠️ **A SAVE NEVER REPLACES AN AUTO THE SESSION
DID NOT SEND**: every New in Zenith names its auto `new-auto`, so a save under a library name the
session never sent is stored under a free one (`new-auto-2`), and a new auto into a full library
(12) is refused with a sentence instead of dropping the oldest, which could be the one AUTO plays.
⚠️ **ONE WAYPOINTS FILE, AND A CLASH IS LEFT OUT** (owner's ruling, option A: merge on DSIM's side,
no protocol change; `src/auto/hostLibrary.ts`). The file sent is the opened auto's, with the other
autos' names merged in, newest first. An auto that names a waypoint the merged file already holds at
a different pose is NOT sent: Zenith would draw and edit it against the other auto's pose while DSIM
plays its own. The Autonomous panel (or the match log) says in one sentence which auto and why; Edit
in Zenith on that auto makes its file the base. Equal poses are not a clash. Zenith's `save` carries
no waypoints, so a save stores the auto's OWN file unchanged plus only the names its text uses that
the own file lacks, from the file the session sent (`waypointsForSave`): a pose it had never moves.
At 12 autos New in Zenith stays in the panel, disabled, with the reason (`LIBRARY_FULL`); Import stays on, because a file named like an auto in the library replaces it (see the panel's rules below).
⚠️ **NEW IN ZENITH SENDS THE LIBRARY WITH `newAuto: true`** (not an empty `autos`), so Zenith names the new
auto clear of every auto sent (`new-auto-2`, …) and DSIM keeps that name; only a left-out auto's name,
which Zenith could not see, is renamed, once. **Every `open` carries `hostBuild: HOST_BUILD`**
(`src/ui/zenithOpen.ts`, with the message builder): Zenith says "DSIM needs an update" and turns Save to
DSIM and Simulate in DSIM off when a page's build is below its DSIM row's `minBuild` (Zenith
`apps/web/src/project/hostOrigins.ts`). ⚠️ Raise `HOST_BUILD` by one in the same commit as any change to
what DSIM sends in `open`. **Build 2** (2026-10-24) is the first that reads auto format 4; Zenith `main`
sets `minBuild: 2`, so alpha's build 1 had Save to DSIM off from the day Zenith wrote format 4.
⚠️ **THE VENDORED ZENITH AND `HOST_BUILD` MOVE TOGETHER**: a Zenith that writes a newer format raises
its `minBuild`, and DSIM re-vendors and raises `HOST_BUILD` in one commit.

- **`newAutoStart`** (Zenith #511): every `open` carries where the player's robot starts
  (`playerStartPose`, `src/ui/zenithProject.ts`): the pose a match world spawns it at for this build,
  alliance and start setting, so an anchor re-seated for the footprint is the pose sent. A new auto in
  that session starts there instead of RED's audience wall (sweep W4-7). A Zenith without #511 ignores it.
- **`runFailed`**: a Simulate in DSIM that throws (the auto does not load, the robot cannot run it) goes
  back with the error's sentence at once; it used to be a console line and Zenith waited out 60 s
  (W4-2). A screen that opened Zenith without `onRun` answers with where to open it from.
- ⚠️ **ONE WINDOW, REUSED** (DSIM-4): a second Edit in Zenith while the window is open hands that window
  the new launch's options and posts a new `open` (or waits for `ready` if it is still loading). It
  used to post `close` and re-navigate the named window, which raised the leave-site prompt over
  unsaved edits. Zenith asks about unsaved edits itself before a new `open` replaces the project.
- **THE WAIT FOR `ready`** (DSIM-7): no `ready` in 12 s puts `ZENITH_NOT_READY` in the panel's notice
  ("…If its window asks you to sign in, sign in there…"): a gated Zenith says nothing until the
  player signs in. It is a sentence, not a failure; `ready` puts the open line back.
- ⚠️ **THE BUILD IS READ WHEN IT IS USED** (`LaunchOptions.liveSettings`, W4-D4): the robot file at every
  `ready` and the robot a Simulate in DSIM drives come from the panel's current settings, not the click
  that opened Zenith. **Zenith's bar names a preset build by its preset** (`hostLabelFor`, W4-D12):
  applying a preset keeps the player's name, so a StarterBot read "My Robot" there.
- **THE BLOCKED POPUP** says only to allow pop-ups (`POPUP_BLOCKED`, DSIM-6): opening Zenith's address
  by hand cannot reach DSIM, so offering it was a dead end.

## The Autonomous panel (`src/ui/AutonomousSetup.tsx`)

The Autonomous tab of Play ▸ Setup (`docs/area/ui.md`). The notes on a ~450px column are from when it sat in Play's right column (`docs/area/ui.md`,
THE MENU STAGE). Everything it decides is DOM-free (`src/auto/library.ts`, `src/ui/autoHud.ts`), and the
`AUTOUI` lane (`scripts/smoke-biobuzz/autosUi.ts`) holds it. From the Zenith UX sweep, 2026-10-20.

- ⚠️ **THE ORDER IS THE REACH.** At 1280x720 that column is ~450px and the preview alone is 300, so
  with the preview first the buttons were a screen and a half down, under the column's fade and the
  pinned Solo / Multiplayer bar (W4-D8). The order is: the library, Import and New in Zenith, the
  notice, the selected auto's verdict, Edit in Zenith and Drive it here, the Play switch, the command
  list, then the preview beside its facts. With a few autos everything but the preview is in the
  first screenful from the section's heading, at 1280x720, 1366x768 and 360x740. Twelve autos need
  ~90px of scroll to reach the Play switch. The AUTOUI lane reads the source for the order. The
  alternatives that were not built: the section above Start position (the auto sets where the
  robot starts anyway), or its own page in the column with a Back, as Solo and Multiplayer have.
- **THE LIBRARY IS A COMPACT LIST** (`.ds-opts.list`, W4-D11): one row per auto, the name left and its
  state right (`Plays in AUTO`, `From Zenith`, `Imported`), `.ds-opt` look, a `.ds-opt-del` on each.
  Twelve card-shaped tiles were ~900px tall. It scrolls inside itself past four rows with the fifth cut
  in half to say so, scrolls the picked row into view after an import or an Undo, and every row is
  still a button, so Tab, Enter and the pad reach it.
- **A NEW NAME INTO A FULL LIBRARY IS REFUSED, NEVER DROPPED** (W4-D2): `importAutos` adds each parsed
  file, and a file whose name is not in the library, with 12 in it, goes to `refused`; the panel says
  "Couldn’t import a.auto.json, b.auto.json. The library is full (12). …" (`libraryFullFor`, three
  names then a count). A name already in the library is replaced and moves to the top, full or not.
  `upsertAuto`'s cap stays as the last line for callers that do not ask, and now drops the oldest
  entry that is NOT the active one: it used to drop the oldest, and when that was the active auto the
  active id moved to the new file with AUTO still on.
- **DELETE HAS AN UNDO** (W4-D10): the notice reads "Deleted <name>." with an Undo button
  (`removeAuto` / `restoreAuto`): the entry goes back at its own index, as the auto AUTO plays and
  switched on again only if nothing else has become the active auto since, and it is refused with a
  sentence if the library has filled up or the name is taken. One level; the next notice replaces
  it. A delete from the keyboard moves focus to Undo, because the row it was on is gone.
- **A COUNT IS PLURAL ONLY WHEN IT IS** (W4-D9): "1 step", "1 problem", "Warning" / "Warnings",
  "It ends" / "These end" (`countOf`, `planVerdict`, `warningsFact`).
- **THE COMMAND LIST IS OPEN FOR AN EMPTY LIBRARY** (DSIM-8) and sits under the Play switch otherwise,
  not below everything, so it is found. Deleting the last auto opens it again.
- **THE PRE-MATCH CARD SHOWS THE AUTO AS A ROW, AND SAYS WHAT WILL NOT RUN** (W4-D13): an `Auto`
  label and the routine's name, `Manual` when none is seated, or `Off` when the seat refused it (`autoPreValue`); no row at all where a
  build or mode cannot seat one. `GameAutoStatus` carries `unsupported`
  (commands DSIM does not run), `unsupportedConditions` and `notOnRobot`, told apart in
  `GameController.seatAuto` because `LoadedAuto.unsupported` joins commands and conditions and they
  fail differently: a command "ends at once", a condition "never reads true" (a wait on it runs to
  its timeout). Under the row `autoPreNotice` adds a note only when there is one: "intakeOn is not in
  DSIM and ends at once." as a warning, Zenith's findings, or an error. A clean auto adds none. The
  panel's facts split the same way ("Not in DSIM", "Conditions not in DSIM").
- **START POSITION SAYS WHEN AN AUTO DECIDES IT**: an auto seats the robot at the file's start, so
  while one plays the Start position section reads "<auto> plays in AUTO, so the robot starts where
  that auto starts…" (`SoloSetup.tsx`, `useActiveAutoName`). A picked start used to be ignored with
  nothing said. `saveAutoLibrary` fires `AUTO_LIBRARY_CHANGED` on `window` so that note follows the
  panel's switch; another tab's write arrives as `storage`.
- **THE BUTTON IS RESET** (W4-D14): the HUD button, the start card's button and this panel's
  help line all say RESET. RESTART was tried and is 14px wider, which pushed the sponsor chip off a
  360px phone's HUD row. Controls still names the action Restart (`controlsLayout.ts`).

## Pedro Pathing files

DSIM plays Zenith autos and converts nothing. A Pedro Pathing Visualizer project (`.pp`, JSON with a
`startPoint` and `lines`) is imported in **Zenith**: New in Zenith (or Edit in Zenith), Ctrl K there,
"Import from another planner", pick the file, Save to DSIM. The command is in Zenith's palette only
(host mode hides no import, but shows no button for it). It replaces the open auto, keeps DSIM's
robot and field, and writes the field's own alliance (RED); the notice's "Import for BLUE" redoes it
for the other one. Poses are the file's inches minus 70.75, so a path drawn on the BIOBUZZ field
lands where it was drawn; another season's file gets a warning only. Proved live against the public
Zenith with `node scripts/zenith-e2e.mjs <zenith-checkout> --pedro` (headless): import, save, the
library entry, a headless run ending within 2 in of the file's last point, and a solo AUTO.
- ⚠️ **A Pedro file carries no commands**, so the robot drives the path and does not shoot or intake
  until the player adds `shootAll` and `setIntake` steps in Zenith. Its `waitAfterMs` and
  `waitBeforeMs` are dropped by Zenith with a warning; only `wait` items in `sequence` are kept.
- ⚠️ **THE 63 KiB LIMIT CAN BE REACHED BY CURVES.** Zenith writes at most three Bézier control
  points to a segment, so a path with four or more is split into cubics (about 5 for four, 8 for
  five or more), each point carrying its own provenance string. Measured: twelve paths of up to three
  control points are 11 to 13 KB; twelve with four are 40 KB; twelve with five or more are 69 KB and
  `autoTooLarge` refuses the save with "Split it into shorter routines", which Zenith shows. Fewer
  control points or fewer paths per auto are the fixes.
- **A RAW `.pp` DROPPED INTO "Import .auto.json"** (the picker takes `.pp`) is recognised by its
  `startPoint` and `lines` (`isPedroFile`, `src/auto/library.ts`, main chunk, no Zenith import) and
  answered with `PEDRO_FILE_SENTENCE` instead of the schema's "needs an integer formatVersion". Nothing
  is converted or stored. The AUTOUI lane holds it.

## Traces

`headless.ts` (`runAutoHeadless`) plays an auto in a real match world for one AUTO period and
returns Zenith's `Trace` (`source: "live"`, capability `dsim`). It backs "Simulate in DSIM",
"Drive it here" and `npm run zenith:sim -- <auto>`, which a robot repository's `zenith.json`
`sim.command` can point at so `zenith sim` and `zenith calibrate` read DSIM. A run on the
alliance the file was not written for is mirrored back (`traceInFileFrame`) before it goes to
Zenith, so it lies over the plan Zenith drew. The run stops at the end of AUTO without stepping into
TELEOP, so it calls `seat.end()` (the buzzer): a step still open ends there, interrupted. Without
it the step kept the `endS` it opened with, and Zenith drew a 30 s run as 0.6 s.

**THE WHOLE EXCHANGE, THROUGH A REAL POPUP:** `node scripts/zenith-e2e.mjs <zenith-checkout>` (headless,
12 checks: New in Zenith at DSIM's start, Save to DSIM, Simulate in DSIM, a reused window, Play it in
AUTO, closing). Run it after any change to `src/ui/zenith*.ts` or a re-vendor; its header lists the two
dev servers it needs. The smoke lanes hold the pure parts; only this sees both windows.

## Building without Zenith

The repository is public and Zenith is not, so an outside contributor's clone has no tarballs. It
must still `npm ci`, `npm run dev`, `npm run build`, `npm run server:check` and `npm test`, with
autonomous simply off (2026-11-04, after a contributor could not build).

- **THE PACKAGES ARE `optionalDependencies`.** `npm ci` skips a missing `file:` tarball with a
  warning and installs everything else; with the tarball present the lockfile still pins its
  sha512. Measured on npm 11: the skip happens only with an empty npm cache, because npm finds the
  tarball by integrity in its cache, so test the no-Zenith path with `npm ci --cache <empty dir>`.
- **EVERY RESOLVER FALLS BACK TO `src/auto/zenith-stub/`**, real package first:
  `tsconfig.json` and `tsconfig.server.json` `paths` (for `tsc`, and for `tsx`, which reads the same
  `paths`), and `vite.config.ts`'s `zenith-fallback` plugin (`scripts/zenith-fallback.mjs`, listed
  again under `worker.plugins` because the LAN host worker imports the room). ⚠️ **The real entry
  in `paths` is `dist/index` with NO extension**: the package directory resolves for `tsc` and not
  for `tsx`, which then loaded the stand-in WITH Zenith installed; `dist/index.js` resolves for `tsx`
  and makes `tsc` read the untyped `.js`. Extensionless gives `tsc` the `.d.ts` and `tsx` the `.js`.
  A re-vendor that moves Zenith's entry breaks this, and the ZENITH lane says so.
- **THE STAND-INS EXPORT EVERY NAME DSIM IMPORTS AND THROW.** Their types are loose, except where
  DSIM hands a callback to something (`flattenSteps(...).map`, the live run's host): a callback on
  an `any` is an implicit-any error under `strict`. The ZENITH lane reads every import of
  `@horizon36596/zenith-*` in `src/` and `scripts/` and fails on a name without a stand-in, because a
  box with Zenith never sees that break. A TYPE break (a callback on a new Zenith structure) only
  `npm run typecheck:nozenith` sees (`tsconfig.nozenith.json`, stand-ins only, ~15 s): run it after
  changing what `src/auto` reads off Zenith. `biobuzz.field.json` is an empty 144 in field:
  `src/games/biobuzz/auto` reads it at import time.
- **ONE FLAG: `ZENITH_AVAILABLE` (`src/auto/available.ts`, main chunk, imports nothing).** In the
  client it is `__DSIM_ZENITH__`, baked in by `vite.config.ts` (true only when the packages resolve
  AND the build's channel is `alpha`: "Going to `main`"); under Node it reads where
  `@horizon36596/zenith-core` resolves, and fails OPEN (anything it cannot check reads true), so the
  production server can never turn autos off by mistake. False means: on an ALPHA build Solo setup
  keeps the Autonomous tab over `AUTOS_UNAVAILABLE` ("Autonomous isn’t included in this build.")
  and never loads the panel; `GameView` seats no auto; the lobby sends none; `parseAutoText` and
  `loadZenithAuto` throw `AutoLoadError` with that sentence, which is what a server without Zenith
  answers a `zenithAuto` with.
- ⚠️ **A BUILD THAT IS NOT ALPHA NEVER MENTIONS AUTONOMOUS, AND ONE HELPER DECIDES.** The sentence above is
  for an alpha developer whose packages are missing. Production, where the feature is not released,
  must show nothing: no heading, no sentence, no gap. `autosMentioned()` (`available.ts`: `ZENITH_AVAILABLE`
  or channel `alpha`) is asked by every screen that names autos: the Setup popup (the tab), the room
  roster's AUTO chip, and the privacy inventory's auto-library row (`YourData.tsx`, count included). A new
  screen that names autos asks it too; the day autos ship to production only that line changes.
  `stablecheck.cjs` holds it in a real window. Known and left to the owner: `contributors.ts` credits a
  contributor for "Autonomous in multiplayer".
- ⚠️ **A DEPLOY NEVER SHIPS THE STAND-INS.** `zenithRequired()` is true under Vercel or
  `ZENITH_REQUIRED=1` (`ZENITH_REQUIRED=0` overrides; plain `CI` does not count, so a contributor's
  own CI builds), and `vite.config.ts` then throws before building if a package does not resolve.
  The Fly image checks after each of its two `npm ci` that all three installed and fails by name.
- **`npm test` SKIPS ONLY ON A CLONE WITHOUT ZENITH**: AUTO, AUTOUI and the one IMPORT check that
  runs Zenith's robot schema, named on one `SKIPPED (Zenith not installed): …` line (`bbshard.mjs`
  merges the shards' lines). `WITHOUT_ZENITH` needs no real package AND no tarball in
  `vendor/zenith/`, so a box whose install skipped present tarballs runs those lanes against the
  stand-ins and fails, and the ZENITH lane's first check names the cause.

## Vendoring

⚠️ **THE TARBALLS ARE NOT IN GIT, AND MUST NOT BE** (`.gitignore`): a packed package is its
compiled source, and it was pushed once while Zenith was private (the branch was rewritten to
take it back out). Zenith 0.1.1 is on npm, but it has NEITHER `createLiveRun` NOR host mode, which
landed after it. So until a release carries them, `vendor/zenith/*.tgz` are `file:` deps packed by
`node scripts/vendor-zenith.mjs ../zenith` from a Zenith checkout holding those commits (it records
the commit in `vendor/zenith/SOURCE.md`, takes the version from Zenith's `package.json`, writes the
three tarballs' sha512 into `package-lock.json` in place, and runs `npm ci`: ⚠️ plain `npm install`
keeps a changed tarball's OLD integrity hash, which `npm ci` then SKIPS with only a "seems to be
corrupted" warning, because the packages are optional (below), and installing the tarballs by path
rewrites unrelated lockfile rows). The Dockerfile copies `vendor/` before `npm ci`.
⚠️ **ON WINDOWS, STOP EVERY DEV SERVER AND TEST RUN IN THAT CHECKOUT FIRST**: `npm ci` deletes
`node_modules` before it installs, a running Vite or tsx holds `esbuild.exe`, and the install stops
half done (`EPERM`). `npm install` puts the missing packages back; then restore `package-lock.json`.
Then copy the three tarballs onto the vendor repository's `dsim-vendor` branch (its README's table
names the Zenith commit) and push that branch right before the DSIM push that carries the lockfile:
in between, every alpha build that fetches refuses the tarballs.

**A BUILD WITH NO ZENITH CHECKOUT** (Vercel alpha, a Fly deploy from a fresh clone) runs
`node scripts/fetch-zenith.mjs` first: `vercel.json`'s `installCommand` and `scripts/fly-deploy.sh`
both do. It downloads each missing tarball from a private repository's branch through the GitHub
contents API and writes it only if its sha512 is the one `package-lock.json` pins, so a stale or
tampered tarball stops the build instead of installing. It needs, in the build's environment:

| variable | value |
|---|---|
| `ZENITH_VENDOR_REPO` | `owner/repo` holding `vendor/zenith/*.tgz` (not named here: this repository is public) |
| `ZENITH_VENDOR_REF` | branch or commit; default `dsim-vendor` |
| `ZENITH_VENDOR_TOKEN` | a fine-grained token with **Contents: read** on that one repository and nothing else |

It is a no-op when every tarball is already present and matching (a dev box that ran
`vendor-zenith.mjs`) or when no Zenith dependency is `file:`. ⚠️ **Re-vendoring changes the
lockfile's hashes**, so the tarballs on that branch must be replaced with the same bytes in the same
push, or every build that fetches will refuse them (which is the point).

**THE DAY A RELEASE CARRIES THEM** (check: `npm view @horizon36596/zenith-core@<v>` and grep its
`dist` for `createLiveRun`):
1. `npm install @horizon36596/zenith-core@^<v> @horizon36596/zenith-schema@^<v>
   @horizon36596/zenith-season-biobuzz@^<v>`, which replaces the `file:` specs and the lockfile rows.
2. Delete `vendor/`, `scripts/vendor-zenith.mjs`, `scripts/fetch-zenith.mjs` (and its lines in
   `vercel.json`'s `installCommand` and `scripts/fly-deploy.sh`), the Dockerfile's `COPY vendor`
   line, the `vendor/zenith/*.tgz` line in `.gitignore`, the three `ZENITH_VENDOR_*` Vercel env vars,
   and this section down to this list; drop both scripts from this guide's `governs:`. Keep
   "Building without Zenith" only if the packages stay optional; if they become plain dependencies,
   delete it with `src/auto/zenith-stub/`, `scripts/zenith-fallback.mjs`, the `paths` in both
   tsconfigs, the plugin and `__DSIM_ZENITH__` in `vite.config.ts`, the Dockerfile's two checks and
   the ZENITH lane, and make `ZENITH_AVAILABLE` a plain `true`.
3. `rm -rf node_modules && npm ci`, then `npm run build`, `server:check`, `npm run test:bb -- --lane
   AUTO`, `npm test`, `bundleaudit`, `docaudit`. Then the branch builds anywhere.

## The physics package (`packages/biobuzz-physics/`)

BIOBUZZ's physics built as a package, so Zenith (or another app) can run an auto itself. Its README is
the API. The app and the server never import it.

- **NO SECOND COPY.** It bundles the live `src/` and steps `createHeadlessRun` (`headless.ts`), the loop
  `runAutoHeadless` is. Fix physics in `src/`, never in the package.
- **THE RECORDER ONLY READS.** `record.ts` and `contacts.ts` look at the world after each tick. A field
  they need is read there or added to the sim for everyone.
- `npm run physics:test` compares the packed tarball with a longhand DSIM run, every tick bit for bit, in
  2D and 3D, on standard and imported robots. Run it after changing `src/auto/`, the BIOBUZZ sim's state
  fields or the package. `npm run physics:check` typechecks it (`npm run build` does not).
- ⚠️ **AN AUTO IS NOT BIT-IDENTICAL ACROSS JS ENGINES, HERE OR IN DSIM.** Zenith's follower calls bare
  `Math.sin`/`atan2`/…, which Node 22 and Chromium 159 round differently, and the runs part at about
  tick 25. The sim is not the cause: with those functions rounded alike the two agree to the bit
  (`npm run physics:browser`). Replays are unaffected, because they record commands.
- 3D contacts count within 0.1 in: pressed shapes rest up to 0.08 in apart by the solver's own distance,
  and near misses start at about 0.16.

## Going to `main`

Autos are on `alpha` only, **and the build enforces it** (`vite.config.ts`): `__DSIM_ZENITH__` is
`ZENITH_MISSING.length === 0 && channel === 'alpha'`, the channel read from `VITE_APP_CHANNEL` exactly
as `appChannel()` reads it (`zenithBuildChannel`, default `stable`; `loadEnv`, so a real process
variable such as Vercel's beats a `.env` file). A production build therefore has the Zenith packages
installed (the Vercel and Fly builds still require them, so Production needs the vendor variables
until step 1 below) but `ZENITH_AVAILABLE` is false: no Autonomous panel, no auto seated, none sent
in a lobby. A dev server or local build that wants autos sets `VITE_APP_CHANNEL=alpha` (also for
`scripts/zenith-e2e.mjs`'s dev server). The server keeps `zenithAutos: true` and fails open
(`available.ts`), which is harmless: a production client never sends `zenithAuto`. The reason is that
production DSIM opens the PUBLIC Zenith (`ZENITH_URL`'s default,
`libraries.horizon36596.org/zenith/app/`), which has no host mode until a release carries it. Do NOT
move the gate into `available.ts`: the ZENITH lane asserts `ZENITH_AVAILABLE` equals "the packages
resolve" on the stable channel. ⚠️ **The day a Zenith release carries host mode and `createLiveRun`**
(Zenith's own rule: its CLAUDE.md, "Releases"; the release notes' step 12), take the channel gate
out of `vite.config.ts` together with the npm switch below, and not before. On that day:

1. Do "THE DAY A RELEASE CARRIES THEM" above on `alpha` (npm versions instead of vendored files), so
   neither Vercel production nor the production Fly image needs the vendor token.
2. `HOST_BUILD` must be at least the released Zenith's DSIM `minBuild`.
3. Production Vercel must NOT set `VITE_ZENITH_URL` (the default is the public app); alpha's Preview
   keeps pointing at the gated beta. It must not set `VITE_APP_CHANNEL` either (that is what keeps
   the importer closed too).
4. It is a SERVER change (custom rooms run the seat), so production needs `./scripts/fly-deploy.sh`
   from a `main` worktree, on the owner's word.
5. Check on production: New in Zenith opens the public Zenith with "Editing for DSIM", Save to DSIM
   lands in the library, Simulate in DSIM draws the trace, and a solo practice plays the auto.
