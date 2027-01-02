<!-- governs: src/sim/**, src/config.ts, src/math.ts, src/types.ts, src/cosmetics.ts, src/plateFonts.ts, src/plateLayout.ts -->
# Shared physics, determinism and drive feel

The Rapier solve, the two-solve round loop, pins, artifact contact, the wall square-up, `RobotSpec` + `coerceSpec`, and the real-motor drivetrain model. Almost every number here was settled by a measurement that is quoted beside it — change one and re-read the paragraph that explains why it is that value.

*Split out of `CLAUDE.md` on 2026-09-16, **verbatim** — CLAUDE.md is loaded into every
session and this is not needed by most of them. The `governs:` line above is read by
`scripts/docaudit.mjs` and by the editor hook, so keep it accurate when paths move.*

---

## Physics

- **ROBOT collision is Rapier 2D** (`@dimforge/rapier2d-compat`). `src/sim/physicsEngine.ts`
  `solveRobots()` rebuilds a fresh Rapier world each `step()` (stateless → reconcile/
  determinism safe, no WASM leak), owns robot translation, velocity AND ROTATION (field
  colliders from the active module + mass-weighted robot-robot + velocity-kill), and writes
  `pos`/`vel`/`heading`/`angVel` back into the canonical `RobotState`. The drive reaches it as
  a FORCE + TORQUE (`DriveWrench`, built by `updateRobot`), so the angular half of every
  contact — an off-centre ram, a flank drag, a held pair bearing itself flush — is the
  solver's own answer from the same normal and friction impulses. The wall SQUARE-UP and
  `rrContacts` stay in `physics.ts`. `RAPIER.init()` is async → **`initPhysics()` must be
  awaited** in smoke, the server, the two sim workers, and every screen that steps (`GameView`, `ReplayView`,
  `RecordRun`, the gallery, an auto rehearsal). `main.tsx` starts it at boot and waits for nothing.
  - **EVERY robot gets a body, including one on an AUTO PATH** — a KINEMATIC one, so it is
    solid to everybody and pushed by nobody while `updatePathTraversal` keeps owning its pose.
    It used to get no body at all, i.e. a 30-second ghost you could drive straight through.
    It needs the **SWEEP VELOCITY** too (`world.ts` derives it from the pose delta, reporting
    none when the displacement exceeds what the robot could have driven — an init teleport or a
    segment jump is not a sweep): a kinematic body the solver believes is stationary has only
    the soft positional correction acting on whatever is in its way, and that cannot keep up
    with a teleport. The whole STATIC pass is skipped for a path robot, because the gate
    handle writes `vel`/`heading`/`angVel` straight onto the chassis and bypasses `applyAcc`.
  - **ROTATION IS NOT LOCKED, AND NOTHING BESPOKE ADDS YAW ON TOP OF THE SOLVER'S.** It was
    locked once, and a hand-rolled two-body impulse (`CONTACT_PAIR_SPIN`), a settling nudge and
    a slip relief put the yaw back; with both running, an off-centre ram spun its victim 26.3°
    where the solver alone gives 12.6. All of that is gone. Measured with the two halves split
    (Sept 2026): the impact flick (`CONTACT_IMPACT_SPIN`) was pure double-counting and is
    ZERO; the settling align is capped at `CONTACT_ALIGN_RATE_MAX` 0.015 rad/tick, under a
    degree a tick, where the old 0.05 added 2.9°/tick to a wall ram. Rapier's own wall-ram
    peak (2.6 rad/s at 85 in/s and 20°) is exactly the corner pivot v·sin θ / half-diagonal,
    and an off-centre robot-robot ram turns the victim 0.7/1.5/3.9/7.9° at 2/4/8/12in off
    centre — graded by the lever arm, with the victim's yaw motor braking harder while it is
    being shoved (`MOTOR_SHOVE_BRAKE`), because a drivetrain resists being spun. **The smoke
    thresholds for these are the solver's physical numbers**; a test that wants "more turn" is
    asking for the double-count back.
- **`squareUpPair` (`physics.ts`) RECORDS AND TRANSMITS; IT DOES NOT TURN.** Two things
  survive there, and neither is a rotation:
  1. **`rrContacts` is recorded on geometric overlap alone** — before any press test. Every
     protected-zone rule in both games reads it (G424/G425/G426/G427/G402/G422/G408 and CR's
     G05/G06) and touching an opponent in their zone fouls whether or not anyone is pressing.
  2. **The transmitted PUSH** (`ContactAcc.ext`, scaled by the pair's CLOSING velocity along
     the contact normal — an absolute velocity is a load reading that does not need the other
     robot to exist), which is how a robot held against a wall by an opponent feels that
     opponent's load in the STATIC pass. Rapier resolves the contact but does not tell the
     bespoke wall aligner who is leaning on whom.
- **A PERSISTENT SOLVER TAKES THE WALL SQUARE-UP AS SPIN, NOT AS A WRITTEN HEADING.**
  `squareUpTurnsWalls` returns the turn `squareUpRobotsWalls` would write, without writing it, and
  `recordRobotContacts` is the record half. BIOBUZZ 3D uses the pair (`SIM_PATCH` 3): its Rapier
  world persists, and a heading written after the solve came back as a rotation teleport the solver
  fought every tick — the online wall bump, `docs/area/biobuzz.md`. The 2D solves rebuild their
  world each tick and keep the post-solve write; DECODE and Chain Reaction step byte-identically.
- **THE PAIR PASS ACCUMULATES; IT DOES NOT WRITE** (`ContactAcc`). It used to rotate both chassis
  before the walls / goal faces / classifier / gate arm were asked anything, so those surfaces
  worked out their geometry against a robot an opponent had already turned — the exact
  path-dependence `sumTurn` exists to kill, with the robot-robot half left outside it. Now every
  surface reads the pose the solve left and each robot is turned ONCE. (Rapier's own body order
  still follows `world.robots`, which is inherent to the solver and stays deterministic.)
- **THE PERIMETER IS A HARD INVARIANT** (`FieldColliders.bounds` + `outsideBy`/`grewOut` in
  `solveRobots`), because a collider alone stopped being enough once one body in the solve could
  not yield: a chassis crushed between the far wall and an AUTO-PATH robot was driven 15.2in
  past it and, on a longer path, out of the field entirely — with its `r.vel` reading 0.00 the
  whole time, so no speed guard can see it. It clamps **GROWTH, past a slop**: a robot that began
  the tick inside cannot be pushed out, one already outside is left alone (DECODE's outflow
  mouth is at x=−69 and the drain probes park a chassis past the wall plane on purpose), and
  `PHYS_CONTAIN_SLOP` keeps it clear of ordinary resting penetration — without that it fights
  the wall square-up, which is the two-passes-taking-turns failure the ball solve was rebuilt to
  avoid. `PHYS_MAX_ROBOT_SPEED` is the velocity half of the same guard, and is **absolute**: as
  a multiple of the robot's own top speed it fired on ordinary shoves of a slow chassis by a fast
  one, because what sets a shoved robot's velocity is the PUSHER's.
- **`pressOn` = max(own drive-in, load transmitted through the chassis)**. `pressAlong` reads only
  the robot's own drive, which is the whole story for a robot leaning on a wall by itself and none
  of it for one held there by an opponent — measured, a rammed robot sat at its arrival angle for
  four seconds. `ContactAcc.ext` carries the pair's push into the static pass.
- **GROUND ARTIFACTS ARE RAPIER TOO, AND THE TWO SOLVES RUN AS ROUNDS** (`solveArtifacts` +
  the loop in `world.ts` `step`). The rule the engine was rebuilt to (Sept 2026): **every
  element ends the tick somewhere it is allowed to be, with ONE position authority per
  element.** There used to be some forty bespoke position-writing passes taking turns — robot
  solve, ball solve, chassis eviction, wall clamp, jam freeze, settle freeze, a final
  relaxation — and every "nowhere to go" report (an artifact squished into a wall, a chassis
  walked across the field by its own artifact, a pair frozen 2.76in interpenetrated for 92
  seconds) was two of them disagreeing. Now a robot's position is written by `solveRobots`
  and nothing else, and a ground artifact's by `solveArtifacts` plus the containment clamp.
  - **ORDER WITHIN A TICK**: commands/auto-path (recording `sweepFrom`) → ground-ball
    integration, the bounce of every impact that will land this tick (`bounceFirstContacts`,
    VELOCITY only — see below), the coincident-pair kick (`scatterBalls`), `clumpDrag`, `intakeSuction`
    (VELOCITY only, and BEFORE the solve — G408 reads artifact velocity, so a post-solve
    nudge herded 120in for 0 fouls) → drive wrenches → snapshot robots + balls → the ROUND
    LOOP (`PHYS_PIN_ROUNDS`): `solveRobots` with the currently PINNED artifacts as KINEMATIC
    circles carrying the artifact's own velocity (`PinnedCircle`) → `solveArtifacts` with every robot a KINEMATIC sweep from `sweepFrom` to where
    the robot solve put it → containment clamp → `pinnedArtifacts`; if the pin set GREW,
    restore the snapshot and run the round again. Then `world.pinnedArtifacts` (carried tick
    to tick in the world JSON, so the pin has hysteresis across ticks), buried eviction +
    `placeGroundArtifact`, `squareUpRobots`, actions, penalties, flight, goals.
  - **ONE GEOMETRY AUTHORITY** — `src/sim/artifactSolids.ts` (`robotSolids`,
    `robotPenetration`) says what on a robot is SOLID to an artifact: the chassis box, the
    funnel's wedge quads with a compliant lip (`INTAKE_LIP`), the vector preset's flank rails
    (`INTAKE_RAIL_T`), and the balls it is holding. The artifact solve builds its robot
    colliders from these, the robot solve builds the same shapes (`R_CSOL`) to meet a pinned
    artifact (`R_PIN`), and the pin test measures against them, so nothing can disagree about
    where an artifact may be. The old engine had three descriptions of that surface and they
    disagreed by a roller radius — exactly the band where artifacts were frozen by one rule
    and released by another. **The intake MOUTH is open in all three** by design (#10); a
    convex hull of the funnel filled the notch and turned the outer corner into a forward
    wall, so the wedge is an explicit quad. **A GAME MAY SUPPLY ITS OWN SHAPES**
    (`GameSimModule.artifactSolids`, see the seam section in `CLAUDE.md`) — the authority is still ONE per
    game, it just is not always DECODE's: `robotSolids` describes DECODE's hardware, and a game
    whose intake is not a front funnel (BIOBUZZ's edge-mounted sweeper) returns its own chassis
    + plates + held-element circles instead. An absent slot is the shared function, so DECODE
    and CR are byte-identical.
  - **A PIN IS A ROBOT PROBLEM, NOT AN ARTIFACT PROBLEM.** `pinnedArtifacts` calls an artifact
    pinned when a robot solid penetrates it AND it is against something that cannot yield —
    the field (`inField`, measured with `clampBallPosToStatics`, which knows the walls, the
    goal faces AND the classifier channel), or, transitively through touching artifacts
    (`supported`), a static or another robot. Entry past `ARTIFACT_PIN_SLOP`, release only
    once it has come clear by `ARTIFACT_PIN_RELEASE` — without the hysteresis an artifact
    ratcheted into the wall under a leaning robot — and a free clump is NOT support (it froze
    solid when it was). **A free artifact, however deep it sits inside a chassis for a tick,
    is never pinned** — a full-speed ram can leave the first ball of a clump a fraction inside
    while the solve is still propagating the push, and a robot that stopped for that was
    stalled by 0.2 lb of artifact. **No direction test and no "escaping" exemption**: both were
    tried (Sept 2026) and both failed the same way — a heuristic cannot tell a corner hit that
    would slide a wall ball along from a wall ball boxed in by the wedge and its neighbours
    (the direction cone let a chassis drive 2.9in into the second), and a jammed pile jiggles
    above any speed threshold without going anywhere (the exemption let a robot crush one, 3.1in
    ball in ball). What is left inside a robot with something behind it is pinned, whatever the
    angle. **The pinned circle MOVES** (`PinnedCircle`): it is a kinematic body in the robot
    solve, at the position the artifact began the tick in and carrying the velocity the artifact
    solve gave it, so a ball that cannot move is the wall it always was and a ball squirting out
    of a squeeze along a wall at 100+ in/s is a wall the robot follows into the space it
    vacates. **A pin may undo the robot's OWN advance and nothing more**: the circle is sized
    against the robot's START pose and every one of its solids — tangent to the nearest solid,
    plus `PHYS_PIN_INFLATE` only for a robot DRIVING into it (the inflation is what the robot
    world's soft contact compresses under the drive force; re-tangenting each tick to the
    compressed pose let a driving robot creep 0.14in a tick), capped at the full inflated ball —
    and it moves only when that robot is DRIVING into the ball (`ARTIFACT_PIN_DRIVE` of stick
    along the pin normal — intent, not measured advance: a robot stopped on its pin advances
    nothing and is still pushing), and then only across or away from the robot's centre. A 0.2 lb
    artifact rolling down the gate onto a parked intake cannot shove 30 lb of robot; the full
    inflated moving circle did, 0.8in per drain ("when gate intaking, the balls that come down
    should not be pushing the robot away"). A pinned artifact under a robot that is NOT pushing it is put back where it began
    the tick, at rest: squeezed between a kinematic chassis and the field the solver has no
    answer it can settle on, and a column under an idle robot parked 1.25in onto it jittered
    0.19in a tick at 40 Hz. And **a re-run round restores artifact POSITIONS but keeps their
    velocities** —
    restoring the velocity too threw away the squirt the round had just found, the re-solve with
    a stopped robot gave the ball 5 in/s instead, and the robot sat on a creeping ball tick after
    tick ("artifacts act like they are fixed in place"). **NOTHING A ROBOT PUSHES ENDS UP
    FASTER THAN THE ROBOT** (the clump speed cap after the loop): two equal masses with
    restitution `e <= 1` hand the struck body `((1+e)/2)*v`, never more than the striker's own
    `v`, and the solve broke that whenever the striker was an artifact pressed against a
    KINEMATIC chassis — unable to recoil, it read as infinite mass and delivered `(1+e)*v`. A
    full-speed ram put the artifact beyond the pushed one at exactly `BALL_MAX_SPEED` against a
    robot doing 85, and a ball faster than the robot is one it can never catch ("if I drive in
    full speed, third ball bumps with the second ball and doesn't get intaked"). So a ground
    artifact's speed is bounded by what could have driven it: its own start-of-tick speed, the
    start speed of everything in its start-of-tick contact CLUMP, and the speed of any robot
    touching that clump. A clump and not one hop, because a chassis pushes a chain in ONE pass
    by design and a one-hop cap froze the back of a pile for a tick. Every velocity pre-pass
    runs BEFORE the snapshot, so `bounceFirstContacts`, `scatterBalls`, `clumpDrag` and
    `intakeSuction` are already inside the bound and only the SOLVER's excess is clipped; the
    bisection is unambiguous that the excess is the solver's restitution on a SUSTAINED contact
    and NOT the pre-solve bounce (disabling `bounceFirstContacts` changes nothing, zeroing the
    artifact collider's restitution fixes it). A PINNED artifact is EXEMPT — a wedge a few
    degrees off square has to throw it `1/tan(theta)` times the robot's own advance just to keep
    it clear, and capping that shuts the wedge and parks the robot on the ball. **An artifact on
    the field has no velocity INTO it** (the clip beside the containment clamp): a ball squeezed between a
    kinematic chassis and a static wall is between two things the solver cannot move, and the
    compromise it leaves is a velocity into the wall (58 in/s measured) on a ball the clamp has
    just put back on it — carried into the circle it told the robot solve the ball was leaving,
    carried into the next tick it read as an impact and bounced ball and robot apart. The
    sideways part, the squirt, is kept; the circle's velocity is zeroed under `BALL_REST_SPEED`
    (the solver's jitter carried into it walked a stalled robot 13° in two seconds). The circle is inflated
    (`PHYS_PIN_INFLATE`) so the chassis stops ON it instead of creeping through the solver's
    allowed error, and keeps a little friction (`PHYS_PIN_FRICTION` 0.15): the artifact contacts
    are frictionless because a free ball rolls, but this is the ball that could NOT move, and at
    zero a robot stalled square on a wall ball yawed 12° on numerical asymmetry alone. A robot
    then stalls on a dead-centre artifact and an off-centre one squirts out of the squeeze, from
    the geometry, with no pin rule written by hand. Only a DEAD-SQUARE hit on a wall ball stops
    the robot: at 8° or 15° off square the ball is squeezed out along the wall and the robot
    drives on, whether it meets the flat back of the chassis or a funnel intake with a full
    hopper (the ball slides across the wedge and pops out the far side).
  - **THE CONTAINMENT CLAMP RUNS INSIDE THE LOOP** (`BALL_CONTAIN_SLOP`), so the pin test sees
    an artifact where it will actually end the tick; a pin was missed on its forming tick when
    the solver split the squeeze into the wall and the clamp ran after the test. Anything
    solid an artifact can be pinned against belongs in `clampBallPosToStatics`, or the pin
    test cannot see it.
  - **THE STALL IS HONEST FRICTION, NOT A SCRIPT.** The lateral velocity clip after the robot
    solve distinguishes STOPPED BY A CONTACT from SLUNG SIDEWAYS — it used to restore the
    commanded strafe a contact had just refused, creeping a stationary robot into pinned
    artifacts while reporting −34 in/s. Two artifacts left COINCIDENT (a test parking balls
    off-field, a spawn on a spawn) get a hashed-direction kick (`BALL_COINCIDENT_KICK`),
    because the solver has no normal between two circles at one point, and a doorway buzz was
    exactly that pair. `lastTickRounds` (world.ts) says how many rounds the last tick ran — a
    test hook, not state.
  - **ARTIFACTS COLLIDE LIKE BALLS** (the second pass, Sept 2026 — "artifacts feel stuck to
    each other and to the wall; they don't leave the line they form coming out of the gate";
    "the artifacts do not behave like a 2d collision"). Two defects in the artifact world's
    CONTACT MODEL, neither in any pass:
    1. **In-plane friction on a rotation-locked circle is a drag that on a real rolling ball
       would be spin.** At `PHYS_BALL_FRICTION` 0.7 a glancing hit sent the struck ball off at
       3° where the contact normal was at 30°, a 45° wall bounce kept a quarter of its
       along-wall speed, and 70% of the moving contacts in a gate drain were pairs travelling
       together. Ball-ball, ball-wall and ball-bumper friction are ZERO now (0.05 still jammed a
       squeezed ball: the solver's penetration recovery puts an enormous normal impulse into a
       squeeze, and a twentieth of that as friction cancelled 165 in/s of sideways speed);
       rolling resistance with the floor (`BALL_ROLL_FRICTION`) is a separate term and unchanged.
    2. **Rapier applies NO restitution on a speculative contact.** The gap is closed as a
       velocity clip and the bounce is computed from whatever approach is left, so with the
       artifact world looking 3.5in ahead every hit landed at ~0.14 for a set 0.68 (ball) and
       0.5 (wall), at every speed, stiffer contacts making it worse (0.03) and CCD changing
       nothing. A ball rear-ending the one ahead merged with it instead of shoving it on —
       that is the train. The look-ahead STAYS (it is what lets a chassis push a chain of
       artifacts in one pass without burying the first, and what makes "still inside after the
       solve" mean "could not move" — a day at Rapier's default with a bumper skin brought the
       bounce back and a tick-by-tick chain of burials with it, 0.6in in the chassis and 1.7in
       ball in ball) and the bounce of an IMPACT is computed BEFORE the solve, exactly, by
       `bounceFirstContacts`: a pair not yet touching (`BALL_FIRST_CONTACT_GAP`) that will meet
       within `BALL_FIRST_CONTACT_LOOKAHEAD` ticks gets the equal-mass restitution impulse
       along the normal where they meet; against the field the predicted position is asked of
       `clampBallPosToStatics`. 1.5 ticks, not one, because the speculative constraint starts
       clipping a closing pair the tick BEFORE they touch (0.49 for a set 0.68 at one tick).
       Touching pairs are sustained contacts and the solver's; the solver's own restitution
       stays set and acts only on a contact this pass did not see. Measured 0.67 / 0.47.
    Consequences that had to follow: the pin needs something behind the artifact and moves with
    it (above); a CLAIMED artifact meets the chassis face like any other (the claim used to drop
    the chassis from its filter and a pile behind pushed a claimed ball 2.6in through the face
    while its capture timer ran — and the chassis must list `A_CLAIMED` in ITS filter, or the
    pair never collides); `clumpDrag` measures contact through the same `artifactSolids`
    (`BALL_PUSH_CONTACT`); and the per-contact scatter kick in `scatterBalls` is GONE — it was
    standing in for collisions that did not work, and with them honest it made the drain's
    spread WORSE (minor/major axis ratio 0.53 with it, 0.73 without) and kept four balls
    jittering at ten seconds where without it every ball came to rest. The nine-ball drain
    went from a 5in-pitch line on the wall (ratio 0.01, 9 on the wall, 8 touching pairs) to
    ratio 0.73, 4 on the wall, 3 touching. Smoke pins the restitution, the glancing-hit
    normal, the wall bounce, the drain's spread (a 2D pile in the corner now, not a line), a
    ram into a free clump not stalling, a parked robot not being shoved by a fast artifact, an
    empty robot taking three from a pile of eight and shoving the rest at full speed, and a
    wall ball caught by the flat back a few degrees off square squirting out.
- Wall/structure contacts apply **TORQUE** (summed over touching corners) so a tilted robot
  squares up flush. Torque is PRESSURE-SCALED (`CONTACT_PRESS_GAIN`); flat-face alignment is
  capped at the REMAINING TILT (`flushErr` in `pushRobotAt`) so the heading never steps past
  flush and buzzes, and at `CONTACT_ALIGN_RATE_MAX` so it can only ever ADD a little to the
  solver's own pivot, never out-turn it. The impact flick is zero — see the rotation note above.
- **FRICTION IS TWO WORLDS, AND THE ROBOT ONE IS BUMPER-REALISTIC.** `PHYS_FRICTION` 0.45 is
  the ROBOT collider and `PHYS_WALL_FRICTION` 0.35 the field statics in the robot solve
  (`statics()` must set it — it once ran on Rapier's default 0.5 while the constant's comment
  claimed to cover walls); the artifact world runs `PHYS_BALL_FRICTION` and
  `PHYS_BALL_WALL_FRICTION` at ZERO, because in-plane friction on a rotation-locked circle is a
  drag that on a real rolling ball would be spin (see ARTIFACTS COLLIDE LIKE BALLS above); only
  the PINNED circle in the robot solve keeps some (`PHYS_PIN_FRICTION`), being the ball that
  could not roll. The robot values came DOWN from 0.7/0.5 with the rewrite, and that is an OWNER-VISIBLE calibration: with honest Coulomb
  friction a stalled motor pushes with full stall force at any throttle, so at 0.7 a
  full-throttle press by an equal or heavier robot held a strafing victim outright. Relevant
  when someone reports "I cannot escape a push": a robot pressed into a wall sticks by COULOMB
  stick/slip (friction ∝ the normal force, which the victim's own into-wall command adds to),
  so escape collapses sharply once it presses in. Lowering wall friction only MOVES that
  threshold, it does not remove it; G422's `held()` smoke scene uses the weakest legal holder
  for exactly that reason.
- `robotIntersectsRect` (SAT) exists because thin zones can be fully covered by a robot body
  with no corner inside.

## Imported robots (`RobotSpec.imported`, `src/sim/imported.ts`)

Contract: `docs/robot-import-plan.md` §3.1 and §4.

- **Every imported-robot branch runs only when `spec.imported` is present.** Standard robots step
  byte-identically, and smoke pins it (`IMP_STANDARD_PINS`: `worldHash` plus an FNV of the whole
  world's JSON, a four-robot contact run in all three games and BIOBUZZ 3D, recorded before the
  branches existed). Never send a standard robot down a hull path: edge normals taken from corner
  differences round differently from `rot(…, heading)` and move `step()` for everybody.
- `coerceImported` is the sanitiser: hull recomputed (monotone chain, CCW), 1/64-in grid, ≤ 16
  vertices, bounding box ≤ 18 in (uniform scale), origin ≥ 1 in inside the hull (else recentred),
  idempotent. `coerceSpec` resolves it in step 1, from the RAW input only (absent means a
  standard robot, never `base`'s import), and sets `length`/`width` from the hull's bounding box
  before the game's clamps. Those two are the parametric fallback, not the shape: DECODE's sloped
  intake caps `length` at 15 while the hull stays 18.
- ⚠️ **`coerceImported` runs on hostile input at a server's door, so its cost is bounded, not just
  its output.** It reads 64 points a polygon (`IMPORT_MAX_INPUT_POINTS`) and the points of at most 6
  bands (`IMPORT_MAX_BAND_INPUTS`); `pullInside` skips the candidates its edges prove are outside
  and classifies the rest by their largest edge excess, calling `polyFeature` only within 1e-6 of an
  edge line. Its answer is the old 65-step walk's BIT FOR BIT (smoke `imports/pull` compares them
  over 50,000 points); the old walk with 16 × 256 band points cost 70 ms a message. Smoke
  `imports/cost` holds the worst 64 KiB `update` under 1 ms. Any new loop over input points needs
  the same bound.
- The shape is `robotHullLocal(spec)` / `robotHullWorld(r)` (convex, CCW).
  `footprintExtents` / `robotExtents` return the hull's bounding box with NO intake reach (the
  hull includes the intake); treat them as a bound. `robotCorners` stays the four clockwise
  corners of that box for every robot, because standard code indexes it and sums over it in order.
- Collider: Rapier `convexHull`, stated `shoveMass`, centre of mass at the origin, inertia of a
  uniform lamina in the hull's shape (`chassisInertia`). Turn rate comes from the wheelbase
  (`importedHalfDiag`): wheels where a standard chassis puts them turn it exactly as fast.
  `importedWheels` speaks FL, FR, BL, BR; `wheelLocals`/`wheelContacts` speak FL, FR, BR, BL.
- The wall square-up's flush is the hull edge facing the surface (`importedFlushRel`), not
  `mod π/2`. Contacts, SAT, start legality and every zone/contact foul read hull vertices and
  edge normals (`polySatGap`, `polyGap`, `polysOverlap`, `polyFeature`).
- BIOBUZZ 2D has no pin round, so a POLLEN pressed into a wall is squeezed into any chassis;
  smoke pins that an import does exactly what a standard chassis does.

### Imported robots: mechanisms (`src/sim/importedMech.ts`, each game's `importMech.ts`)

- **`imported.mech` holds POSITIONS; the game's mount fields still say WHICH edge or direction**
  (`intakeMount`, a turretless `shooterMount`, `bbMech.lift.mount`, `catalystMount`). A span on an
  edge the mount does not use is ignored; DECODE reads `front` only. `coerceImported`'s mech rule
  is game-blind (points moved inside the hull, z in `[0, heightIn]`, one span per edge in a fixed
  order); each game's ranges are applied where it READS them, never written back.
- **Import geometry reads `imported.hull`, never `spec.length/width`** (the clamped fallback), and
  never assumes the hull's box is centred on the origin. The integration review (2026-10-02) found
  four game rules that still measured an import as a box about its origin, each wrong by the
  offset: BIOBUZZ G402's depth, Chain's beam block, Chain's start extents, and the BIOBUZZ 3D
  LIGHT predictor. A one-sided question (how far toward THIS beam, wall or line) reads the hull
  turned to the heading on THAT side (`rotatedPolyBounds`, or the deepest vertex); a symmetric
  `max(front, rear, half)` over-reaches on the short side and teleports.
- **A mouth is resolved, not stored** (`resolveImportMouth`): the roller line is where the hull ends
  inside the span (less archetype hardware that stands past it inside the CAD — BIOBUZZ side
  rollers), the face is the PRESET's reach behind it (the nip, lid, held slots and flower windows
  are calibrated on that reach), the span is fitted to the hull's chord on the face line. EXACTLY
  TWO PASSES, NO TOLERANCE. A mouth carries a lateral centre `vc` (BIOBUZZ `mouthAxes().vc`, DECODE
  `yc`) that is exactly 0 for every standard mouth; every `v` read off mouth axes subtracts it.
- **The artifact solids are the hull CARVED by the mouth** (`carveImportPlates`; DECODE funnels:
  `decodeImportSolids`, the standard wedge quad clipped by the hull grown by the lip). Pieces under
  0.05 in² are dropped BEFORE either solve or the pin test sees them. An import shaped like the
  standard footprint carves exactly the standard solids, and smoke pins that for every DECODE
  preset and the BIOBUZZ/Chain end mounts.
- DECODE with NO intake (`intake: 'none'`, hand loaded): no mouth is resolved, the whole hull is
  chassis (`decodeImportSolids`), and the held slots run along the robot's centreline behind the
  hull's front there (`decodeImportHeldSlot`). See `docs/area/decode.md`, "NO INTAKE".
- DECODE: a launch height under `4R + 0.5` is raised to it (`DECODE_IMPORT_LAUNCH_MIN`): flight
  artifacts under `4R` run through the robot contact pass, so a lower shot would be pushed out of
  its own hull on the release tick.
- Placers (`importPlacePoint`) reach from their base along the mount direction to where the hull
  ends, then the game's reach: "flush on the foot = dead centre" survives because the hull's edge
  is what meets the field.
- `IMP_STANDARD_PINS`' mechanism twin is `L2_MECH_PINS`: an intake/fire/place run per game (BIOBUZZ
  2D and 3D), recorded before the mechanism branches existed.
- **The renderers read these accessors and nothing else** (docs/area/ui.md, docs/area/biobuzz.md).
  Two exist for them alone, beside the sim's own: `decodeImportGrabRect` (the nip about the axle,
  across the mouth — the terms `updateIntake` captures with) and BIOBUZZ's `bbDumperFrame` (the
  release line `launchLine` uses, in its edge's frame). A renderer that needs a position the sim
  does not expose gets an accessor here, gated on `spec.imported`, rather than its own arithmetic.

## Standard robots and sandbox robots (`src/sim/standard.ts`, `src/sim/sandbox.ts`, 2026-12-25)

Owner: "ranked robots should not really have that many complicated options", and "a sandbox where there
are less limits to robot configuration ... so that teams can configure a robot that is as close to their
real robot as possible". So there are two kinds the builder makes:

- **STANDARD** (no `RobotSpec.sandbox`): a handful of picks, plays everything. `standardizeSpec` takes off
  what it may not have (`hoodDeg`, `flywheel`, a second FLOWER ramp). It runs where a PLAYER's robot is
  read (`coercePlayerSpec` in settings, `sanitizePlayer` on the wire), **never in `coerceSpec`**: a replay
  or a fixture that names a kit wheel must still fly it.
- **SANDBOX** (`RobotSpec.sandbox`): `shot` (backspin, `flat` = "No spin", topspin, deflector), `hood` {min,max} (equal =
  one angle), `turret` {face,left,right} (absent = continuous, both stops ≤ 350° together), `wheelMm` (the drive
  wheel, absent = 104), `tune` (the importer's numbers and `shotSpeed`), and its own range on every shared
  dial ("Sandbox limits", below). Never beside `imported`. Read from the RAW input only, so leaving it out is
  how a robot goes back to standard.

Rules that bind:
- **Read a robot's own numbers through `tuneOf(spec)`**, never `spec.imported?.tune`: an import and a sandbox
  robot both carry one. `withoutTune` is the calculated robot.
- **Spin is one function, `spinStep`, straight after gravity**, in every flight stage (2D, 3D stage 4b,
  DECODE's `stepFlightBall`) and in every run-forward that predicts one. Add a flight path and it calls it,
  or the fire gate promises shots that miss. The launcher solves for it with `solveSpun`, which is the
  spinless solve exactly at spin 0. The rates are APPROX and marked so.
- **A turret with stops is slewed unwrapped from the middle of its travel** (`turretRange`): between the stops
  it goes back through the middle, never across the gap.
- **Backspin lifts, topspin dips** (`spinStep`): a wheel under the element throws backspin, one over it topspin.
- **`flat` is one flywheel and rollers that turn against it** (APPROX), so spin 0.02 and `wheel` 1.3. A hood
  that only rubs lets an element leave at half the wheel's surface speed; rollers that take the spin off let
  it leave at what one wheel's energy gives without the rolling share, √(1 + 2/3) = 1.29 times that for a
  thin shell. It is not the 1.9 of two driven wheels. A replay from before `SIM_PATCH` 17 keeps the old pair
  (`FLAT_BEFORE_17`, on `RobotSpec.bbLowDeck`); the SANDBOX lane pins two of its shots.
- Otherwise the sandbox needed no `SIM_PATCH`: it is on the spec and absent on every robot from before.
- **A turret with stops gets the chassis's help** (`turretStopTurn`, each game's aim assist): held fire on a
  goal past a stop turns the robot until the turret reaches it. Without it a DECODE robot at its default
  start, facing away from its goal with ±90° of turret, held its shot for ever and nothing said why. In
  BIOBUZZ it turns to what the turret is on (`bbTurretStopAssist`): a held pass before fire, the turret's own
  led solution rather than the chassis centre's bearing (standing still they score the same; driving past, the
  centre's lost about one shot in eight), and for a double turret one answer, never two in turn.
- **A Balanced client predicts the shot itself** (`createFullPredictor`), so it calls `spinStep` too: without it
  a spun shot was drawn 1.7 in off after 20 ticks.
- Where one may play, its capability and its replay format: netcode.md, SANDBOX ROBOTS.
- **`flat` has its own hood travel, 45 to 70°** (`SANDBOX_FLAT_HOOD`, `sandboxHoodTravel`), until the player sets
  one. Measured, it scores all from 24 to 100 in in DECODE and from 30 to 72 in in BIOBUZZ; closer it does not fire.

### Sandbox limits (`src/sim/sandboxLimits.ts`, 2026-12-26, `SIM_PATCH` 19)

Owner: "The limits need to be even more lenient for sandbox. Like rpm and stuff are still the same. It shouldnt
be." A sandbox dial stops where the SIMULATION stops holding, or at an FTC rule about the robot itself: the
18-in starting cube (R102) and four elements at a time (G407). ⚠️ **There is no weight rule (R104)**: a standard
robot's 42 lb is our balance, so mass is a measured cap too.

| dial | standard | sandbox | what sets the end |
|---|---|---|---|
| drive rpm (any drivetrain) | 200–600 by type | 20–2000 | bare motor on a wheel; the top speed cap is what binds |
| drive wheel | 104 mm | 30–250 mm | fits under a robot |
| top speed | from the drivetrain | 5–250 in/s | at 300 the 3D chassis pops 6 in up a wall and overlaps 4 in |
| mass | build floor to 42 lb | 5–150 lb | the pin measurement below |
| length, width | 10–18 in by intake | from 8 in to the same top | the 18-in cube with the intake's reach in it |
| BIOBUZZ height | 14–18 in | 12–18 in | a launcher needs the room |
| flywheel rpm, wheel | 500–6000, 48–140 mm | 50–15000, 20–250 mm | the shot speed cap binds |
| shot speed | 260 (BIOBUZZ), 320 (DECODE) | 40–600 in/s | 1500 stepped clean; past 600 it leaves the picture |
| hood | the head's own | 0–90° | flat to straight up |
| turn rate, acceleration | from the drivetrain | 10–1200°/s, 20–3000 in/s² | under the solver's 1432°/s guard |

- ⚠️ **NOTHING OUTSIDE THE SANDBOX READS THAT FILE.** The limit functions take `sandbox` as an argument, the coercer
  passes the robot's own, and a standard robot claiming a sandbox number is clamped (SANDBOX lane, every dial).
- **The shove is bounded** (`SANDBOX_SHOVE` 2–320, `shoveMass`). It goes with mass SQUARED over the motor's pull,
  so 5 lb against 150 is 1700 to 1 and the 2D solver drove the heavy robot clean through the light one (14.5 in of
  overlap). So a robot past about 85 lb pushes no harder, and it still weighs and accelerates as it says.
- **...and the contact is stiffer when it has to be** (`SANDBOX_CONTACT`, `robotContactFreq`): on a tick where the
  hardest push over the lightest shove passes 500 in/s² and a sandbox robot is on the field, 45 Hz instead of 12.
  At 12 Hz a contact gives 2.6 in at 40 to 1 and 9 in at 80 to 1; at 45 Hz 0.4 in at 160 to 1. More solver
  iterations changed nothing.
- **Measured with both in place**, 150 on 5 lb pinned on a wall, head on and in a corner, three games, both steps:
  overlap ≤ 0.15 in. Random ramming at 250 in/s: no NaN, nothing through a wall, robot overlap ≤ 4 in for a few
  ticks (a standard robot reaches 1.9). Straight into the HIVE, a beam and a wall at 250 in/s it stops where a standard
  robot does. The 12-tick 3D prediction error: p95 0.45 in at 250 in/s against 0.04 standard.
- **Nothing on the wire quantises a speed**: commands are stick axes and snapshots are JSON, so no cap comes from it.
- **`RobotSpec.sandbox.pre19`** (`beforePatch19`) marks a robot of an older replay: old hood, shove and stiffness.
  `stampReplayRules` sets it AFTER `createWorld`, since the coercer drops it. 32 old scenes step identically;
  the lane pins three.
- Not opened: turret travel past 350° with stops (the angle is stored wrapped; Continuous is the pick past that),
  hopper size, a height under 12 in, turret acceleration, swerve steering speed. Chain Reaction models no hood or
  shot speed.

## Robot spec, builder, and drive feel

- ⚠️ **TOGGLE BUTTONS ARE DEBOUNCED** (`debouncedPress`, `src/sim/robot.ts`; `TOGGLE_DEBOUNCE_S`
  2.5 ticks). A release shorter than that is a dropout: replay 1dc6eb8f held a toggle through a
  one-tick all-zero input frame, and it flipped twice. Butterfly `driveMode` and the BIOBUZZ ramp
  both use it; a new toggle should too. The latch keeps `…UpAt` while it waits.

`RobotSpec` is shared by both games; some fields are game-specific and optional.

Shared: `name`/`teamName`/`teamNumber`, `length`, `width`, `intake` (`IntakeStyle`), `massLb`
(20–42), `drivetrain`, `driveRpm` (200–600; a sandbox robot's ranges are above), `flywheelInertia` (0–1), `canSort`.
Chain-only (optional, defaulted in `coerceSpec`): `ballStorage`, `groundClearance`,
`scoreMode`, `chainIntake`, `intakeMount`, `shooterMount` (+ two deprecated mirrors).

- **`coerceSpec` (`src/sim/spawn.ts`) is the single sanitizing chokepoint** and is
  IDEMPOTENT — run at settings load, server ingress (`net/sanitize.ts`), AND `createWorld`.
  Its clamp order is deliberate and mirrors the builder's dependency graph:
  intake+drivetrain → size, drivetrain → rpm, inertia → 0..1, drivetrain×inertia → mass.
  Specs arrive from hand-editable localStorage AND untrusted clients — people have spoofed
  oversized/NaN robots. **Every new spec field must be clamped/enum-checked here.**
- The builder's slider envelopes come from the SAME limit functions (`massLimits`,
  `rpmLimits`, `lengthLimits`, `widthLimits` in `drivetrain.ts`), so the UI can't offer an
  illegal value the coercer would then rewrite.
- **`chassisColor`/`accent`/`decal`/`plate`/`plateFont` (`src/cosmetics.ts`) are the five cosmetic axes**,
  clamped here by `clampCosmetics` exactly like every other enum field — SHAPE only, an
  unrecognised key falls back to `base`'s own value if that is itself legal, else the hard
  default. Deliberately **NO entitlement check in `coerceSpec`**: this function also runs over
  REPLAY RE-SIMULATION, and baking a tier check in here would downgrade an old replay's look
  to whoever is watching it TODAY the first time a membership lapses or a key is re-tiered.
  Entitlement (`stripUnentitledCosmetics`) is a separate step the server's live ingress runs
  AFTER this clamp — `server/index.ts` (join, ranked queue) and `server/room.ts` (`update`) —
  see `docs/area/accounts.md` and `docs/cosmetics-plan.md` §3.3. Never touches physics: a
  smoke check pins `worldHash` bit-identical across every cosmetic combination.
  `plateFont`'s faces and their loader are `src/plateFonts.ts` (in the main chunk, for the
  builder's picker; a face is fetched only when a sign or the picker shows it); the measured glyph
  table and the sign's number layout are `src/plateLayout.ts` (scene chunk and `npm test` only).
  The table is generated by `scripts/plate-fonts.py` from the subset files; re-run it if a face changes.

### Drivetrain feel — REAL-MOTOR model (`BALANCE_VERSION` 2)

ALL drivetrain/motor knobs live in ONE documented `DRIVETRAIN & MOTOR BALANCE` block in
`config.ts` (edit there; `npm test` prints the `driveSummary` table so a tweak's effect is
visible). Grounded in real hardware: `SPEED_PER_RPM` is DERIVED from a **104 mm goBILDA
wheel** free-speed geometry × `DRIVE_EFFICIENCY` 0.95 → **~89 in/s at 435 wheel-rpm**. The
modeled motor is the **MATRIX / goBILDA 5000-series 12VDC** brushed motor (5800 rpm free,
20.45 oz-in stall) — its LINEAR torque–speed curve IS the `motorStep` model.

- **PEAK accel is TRACTION-limited (μ·g), NOT motor-limited** — stall torque could give
  ~460 in/s² but the wheels slip first, so `BASE_DRIVE_ACCEL` 240 × accelMult lands each
  drivetrain at its μ·g ceiling (tank μ≈0.9 → 348 … x-drive omni μ≈0.45 → 175).
- **MOTORS follow a torque–speed curve** (`motorStep`, used for fwd/strafe/turn): full stall
  accel off the line, falling ~linearly to `MOTOR_MIN_TORQUE_FRAC` at free speed
  (`MOTOR_TORQUE_CURVE` 1.0 = physically real), so speed approaches the top asymptotically
  (~0.5–0.8 s to 95%); braking pulls harder (`MOTOR_BRAKE_MULT`).
- **Mecanum is realistically LOSSY** (per GM0 rollers): speed 0.87 / strafe 0.80 / accel 0.88 /
  **push 0.65** — it loses straight-line speed AND gets shoved by tank. Realistic orders:
  speed tank>swerve>mecanum>xdrive · push tank>swerve≫mecanum>xdrive · accel
  tank>swerve>mecanum>xdrive (@435 rpm: speed 89/84/77/74 in/s; peak accel 348/312/211/175).
- Four wheel-saturation models: mecanum/xdrive `|f|+|s|+|ω|`, tank `|f|+|ω|` (strafe DEAD —
  left stick/W-S left side, right stick/Up-Down right side), swerve `hypot(f,s)+|ω|`.
  `maxTurn = wheelSpeed / halfDiagonal`, capped at `TURN_MAX_SPEED`. The mecanum
  wheel-saturation model is correct physics — keep it.
- **SWERVE = FOUR INDEPENDENT modules** (`RobotState.moduleAngles[4]`, FL/FR/BL/BR): real
  per-module inverse kinematics (target vel = translation + ω×r), WPILib-style module
  optimization (a >90° change FLIPS the pod + REVERSES drive, `MODULE_SLEW_RATE` 7), and
  forward kinematics of the pods for the achieved chassis motion.
  **ONE WHEEL ORDER: `WHEEL_CORNERS` (`config.ts`) — FL, FR, BL, BR, +x forward, +y left.**
  Pod i is the wheel at `WHEEL_CORNERS[i]`, and every site that pairs a pod with a position gets
  the position from `wheelLocals` (or the constant): the IK/FK and the traction loop in
  `updateRobot`, the three canvas `drawWheels` and BIOBUZZ 3D's `buildWheels`. Never index
  `moduleAngles` against a hand-written corner list. `wheelLocals` used to walk the perimeter
  (FL, FR, BR, BL), so the traction loop resisted the two REAR wheels' contact slip along each
  other's pod axes (fixed in `SIM_VERSION` 5; measured, a swerve spinning off a wall took 2.05 s
  to clear it where the bug took 1.6, and an X-locked swerve shoved off-centre from the side
  yawed 7.9° where the bug gave 13.1°). Free-space drift and wobble did not move — they come from
  the IK/FK, which was always consistent. `wheelContacts` is a polygon and still walks the
  PERIMETER (`WHEEL_PERIMETER`); never pair its index with a pod. Smoke pins where each pod's
  angle acts (read back out of the traction force) and where each sprite draws it.
  **Balancing weakness is
  WOBBLE, not weight** (a heavy-swerve nerf was tried and reverted): each module's control
  loop is imperfect (`SWERVE_WOBBLE_AMP`/`_FREQ`, INDEPENDENT phase per pod) → real path
  drift + yaw wobble driving straight. **X-drive renders as a DIAMOND, not an X**: the omnis
  are at ±45° but lie ACROSS their corners, not along the diagonals. Both renderers had them
  radial — every wheel aimed at the centre, which is a machine with no moment arm and so no
  yaw at all — and that is what read as an X. Fixed in BOTH `src/render/drawRobot.ts` (which
  DECODE's builder preview also uses, since it renders a real `RobotState`) and
  `src/games/chain/parts.ts`; CR's builder preview was already correct. Keep the two in step.
- **NICHES:** tank raw power/no-strafe · swerve strongest-but-imprecise · mecanum
  light/instant/precise but weaker · x-drive deliberately-weak novelty.
- **PUSHING POWER IS A FORCE, and the collider mass is DERIVED from it** (`drivetrain.ts`):
  `pushForce = massLb · BASE_DRIVE_ACCEL · pushMult · rpmPush · (1−powerDraw)` (traction-
  limited, so weight is a real term), `rpmPush = clamp(REF_DRIVE_RPM/driveRpm, PUSH_RPM_MIN,
  PUSH_RPM_MAX)`. **`shoveMass = pushForce / accel`** is what `physicsEngine.setMass` gets.
  The division is the whole point: the sim pushes by SETTING VELOCITY, so the delivered force
  is `mass × accel`, and `driveParams().accel` already carries `REF_MASS_LB/massLb`,
  `REF_DRIVE_RPM/rpm` and `1−powerDraw`. Writing the shove straight in as a mass therefore
  cancelled weight entirely (20 lb and 42 lb both delivered 5591) and applied gearing and
  power draw twice (7.45× rpm spread instead of 2.48×, ×0.64 instead of ×0.80) — a 250 rpm
  minimum-weight mecanum out-pushed a 42 lb 435 rpm tank. **Never add a factor to `pushForce`
  without checking whether `accel` already has it.** `driveParams.accel` still uses REAL mass,
  so the shove never touches linear accel.
  **ONE NUMBER, THREE JOBS**: Rapier reads `shoveMass` for the sustained shove, for a ram's
  momentum split, and for the positional split of an overlap, and the pair impulse reads it
  for rotational inertia. It is push AUTHORITY, not weight — and because `accel ∝ 1/massLb`,
  it comes out ∝ massLb², so a 2:1 weight difference separates ~4:1 on a seeded overlap. That
  is the price of `accel` staying motor-limited (heavy = sluggish) while push stays
  traction-limited (heavy = stronger); one Rapier mass cannot be both, so it is the pushing one.
  `driveSummary()`'s `push` column prints the real force, not `pushMult`.
- **Per-drivetrain CLAMPS** live in `DRIVETRAIN_LIMITS`; the mass FLOOR is raised by flywheel
  inertia (`INERTIA_MASS_FLOOR` 14) via `massLimits(dt, inertia)`.

### Zero power: brake or coast (`RobotSpec.zeroPower`, `src/sim/zeroPower.ts`, 2026-11-04)

FTC's `DcMotor.ZeroPowerBehavior`, chosen per robot in the builder and the importer's drivetrain
step, all three games, allowed in ranked.

- **BRAKE IS THE MODEL AS IT ALWAYS WAS, AND THE FIELD IS ABSENT FOR IT.** `coerceSpec` stores
  only `'coast'` and reads it from the RAW input only (like `imported`: a client switching back
  sends no field). `updateRobot` never reaches the coast code without it, so saved robots, DB
  rows, replays and older clients step bit for bit as before. Smoke pins 15 brake scenes (stop
  from top speed, head-on and side-on shoves, every drivetrain) at the hashes and distances they
  had before the setting existed, plus `IMP_STANDARD_PINS`. The FIRST shipment took no
  `SIM_VERSION`/`SIM_PATCH`, because nothing an old replay contains can reach the coast branch.
  ⚠️ **THAT STOPPED BEING TRUE THE DAY IT SHIPPED** (merge audit, 2026-11-26): coast was changed three
  times on 2026-11-04 (977a65ae, 6ddaaf41, 00a8e481) with `SIM_PATCH` still 13, so a coast robot
  recorded earlier that day (alpha, about 08:47Z to 19:40Z) replays under the later model and reads as
  exact. Contained: `zeroPower` exists only on alpha's database (`src/config.ts`, ledger notes).
  **From here, any change to `zeroPower.ts`, the coast branch of `updateRobot`, `DISABLED_CMD` /
  `ZERO_CMD` or `settleCoast` takes a `SIM_PATCH` gate (the next is `simPatchAtLeast(…, 15)`),
  never a version bump**: a replay already holds coast robots, so a silent change re-plays them as
  something they never did. It is spec, not per-tick state, so no snapshot
  bytes. A server without the field drops it in `coerceSpec`, so on an old deploy a coast robot
  drives as brake online (its client predicts from the roster spec, which is the server's).
- **ZERO POWER IS EXACT**: a wheel is off when its command is under one count of the hub's 16-bit
  power (`ZERO_POWER_EPS`). A wheel with any power drives the same in both modes, as on the hub,
  and the existing model already agrees: `MOTOR_BRAKE_MULT` is chosen by "the command opposes the
  motion", which is the motor driven against itself, not the zero-power state. The hub's PWM decay
  at partial power is not modeled; both modes treat partial power alike.
- **...AND A WHEEL FLOATS WHEN THE DRIVER LETS GO (`floatingWheels`), NOT WHEN TWO KEYS CANCEL.**
  A motor on any voltage, 0 V included, is damped by its own back-EMF; BRAKE is that damping at
  0 V and FLOAT is the only state without it. A stick puts a mecanum wheel at an exact zero
  mid-drive only if two analog axes cancel to 1/32767; DSIM's keys land on the cancellation every
  time (W + a turn key zeroes the inner pair, W + D a diagonal pair). Floating those wheels, a
  coaster at speed given a full turn barely turned: in half a second mecanum 113° braked / 21°
  coasting, x-drive 76 / 32, butterfly 102 / 25, tank 132 / 0. That was the "hard to control".
  So a mecanum, x-drive, swerve or butterfly floats only when its WHOLE drive command is zero. A
  tank side can be a stick of its own ("Traditional"), where a released stick is a real zero, so
  a tank side floats alone unless the command is the arcade mix (`arcadeTank`, `arcadeCancel`).
  ⚠️ The one real case this gives up: a gamepad with BOTH sticks pegged gives exactly ±1 and the
  usual mix cancels to an exact 0, which floats on a real robot. DSIM cannot tell that from a key.
- **HOW THE SETTING WORKS INSIDE, AND WHY REVERSING STOPS A COASTER LIKE A BRAKED ROBOT.** The SDK's
  `setZeroPowerBehavior` reaches the hub as `LynxSetMotorChannelModeCommand`, whose payload is the
  motor, the run mode and one byte, `floatAtZero` (0 for BRAKE, 1 for FLOAT; SDK source,
  `com.qualcomm.hardware.lynx.commands.core`). The flag is named for the zero-power state and the
  `DcMotor` javadoc says the same: the behavior "when a power level of zero is applied". With any
  power the H-bridge drives the motor. REV publishes nothing on the hub's PWM decay at partial
  power (firmware closed, no doc or forum statement found), so whether FLOAT changes it is
  unknown; DSIM treats partial power alike in both modes. Physics: driven in reverse the winding
  sees −V against back-EMF +E, current (−V−E)/R, against BRAKE's shorted −E/R: plugging brakes up
  to twice as hard and an FTC drive is traction-limited either way (stall torque at the wheel
  exceeds μ·g; `BASE_DRIVE_ACCEL`). DSIM's `motorStep` already brakes at one rate,
  `MOTOR_BRAKE_MULT`, whenever the command opposes the motion, zero or reverse. So the owner's
  real-robot observation holds and held in DSIM: forward at top speed then straight to full
  reverse stops bit-identically in both modes, every drivetrain (mecanum 11.2 in, tank 12.0,
  swerve 8.7, x-drive 11.7, butterfly 11.2).
- **...EXCEPT THROUGH AN EXACT ZERO, SO A LET-GO WHEEL BRAKES FOR `COAST_SETTLE_S` (2 ticks) FIRST**
  (`settleCoast`, per-wheel `RobotState.coastIdle`, coast robots only). DSIM reads input once per
  frame and steps every tick of the frame on it, so a flick through centre sampled inside the
  deadzone holds an exact zero for a frame, two ticks at 30 fps; a released stick springs back
  through powered values first, which a key cannot (no measured return time exists anywhere we
  found; deliberate full stick motions take 9-45 ms). Before the settle, a coaster reversing
  through one tick of zero stopped 1.0-1.7 in long; keyboard gaps of 50 / 100 / 150 ms cost
  +3-5 / +6-10 / +9-15 in. After: 0-2 ticks identical; 50 ms +0.7-1.4; 100 ms +2.9-5.6; 150 ms
  +5.1-9.7 (mecanum +1.2 / +4.7 / +8.1). ⚠️ The settle cannot cover a key's own release-to-press
  gap: braking every release for 150 ms stops a released median robot from 66 in/s in 4.7 in,
  exactly brake (measured: 17 ms 49 in, 33 ms 38, 50 ms 29, 100 ms 10). A gap that long is a
  stick held at centre, and it floats. The cost of the two ticks: a driver's release from speed
  loses one settle of brake first — the median robot rolls 38 in (61 without it), the default
  mecanum about 104 (131).
- **THE SETTLE IS FOR A DRIVER'S HANDS ONLY (`RobotCommand.seat`, protocol bit 16384).** Code sets
  power 0 at once on a real robot, and that is what the Pedro FLOAT data measured, so a command a
  SEAT produced floats from its first zero tick: a Zenith auto (`powersToCommand` marks it), a bot
  (`fromSeat` where solo practice and `Room.frameCommands` step one), and the field disabling a
  robot before the start or after the buzzer (`DISABLED_CMD`, all four steps). The median robot
  let go by code rolls the 61 in again. Seat-only like `bbFireUnaimed`: `sanitizeQCommand` clears
  it from every client packet, so it is deterministic and server-decided; the replay track and
  the snapshot's `cmds` carry it on the same lattice, and a plain command never grows the field,
  so old replays and digests are untouched. An older server ignores the bit (bits to 0xffff pass
  its door) and settles everything.
- **THE WHEELS ARE RECOVERED FROM THE CHASSIS MODEL.** The drive is chassis-level, so `coastStep`
  splits the brake answer across wheel rows in normalised chassis coordinates (each axis over its
  own free speed, where a wheel's power is a row of signs times the command). It keeps the powered
  wheels' roll parts, drops the unpowered wheels' roll parts (no electrical torque), and adds each
  unpowered wheel's friction as a force along its roll. TRACTION wheels (tank, swerve, butterfly's
  traction set) have a TYRE row too, kept only where it stops that tyre sliding, never where it
  would drive motion: a coasting tank or swerve is held sideways exactly as a braked one, and a
  coasting tank stops spinning on its tread scrub (`scrub`, capped at brake's answer). ROLLER
  wheels (mecanum, omni, butterfly's mecanum set) roll every way once the hub is free, so a
  coasting roller wheel has no tyre grip sideways (traction loop and cornering force), only
  FRICTION every way: its hub's and its rollers' (`rollerForce`, below).
  ⚠️ The tyre row's rank test failed first: with swerve pods almost parallel, sideways counted as
  "rollable" and a coasting swerve kept a 2 in/s sideways creep. Explicit tyre rows fixed it.
- **THE FRICTION, HUB (`coastDecel`)**: motor friction from goBILDA's 5203 datasheet (0.25 A
  no-load of 9.2 A stall, i.e. `kt · I0`) back-driven through the reduction `MOTOR_FREE_RPM / rpm`,
  four motors, over the robot's weight; plus rolling resistance `COAST_ROLL_TRACTION` 0.03 /
  `COAST_ROLL_ROLLER` 0.05 of weight. At 26 lb and 435 rpm: 25.0 in/s² on traction wheels, 32.7 on
  rollers; `DRIVE_EFFICIENCY` 0.95 independently implies 24.7. Coulomb above
  `COAST_STICTION_SPEED` 2 in/s, fading to zero below it.
- **THE EVIDENCE: REAL ROBOTS' FLOAT ROLL-OUT.** Pedro Pathing's Forward/Lateral Zero Power
  Acceleration tuners set the drive motors to FLOAT, drive at full power to 30 in/s, `setPower(0)`
  and average the deceleration to rest — exactly this setting. Teams commit the results; a GitHub
  code search (2026-11-04) gave 498 distinct pairs once the library defaults (−41.278 / −59.7819)
  and copies were dropped:
  | | median | quartiles |
  |---|---|---|
  | forward decel, in/s² | 35.2 | 30.1 / 43.8 |
  | lateral decel, in/s² | 67.1 | 60.0 / 76.0 |
  | lateral ÷ forward | 1.87 | 1.54 / 2.15 |
  | robot mass (committed), kg | 12.0 | |
  | measured top speed `xVelocity`, in/s | 71.9 | |
  | roll-out from that top speed, v²/2a, in | 68 | 49 / 98 |

  The datasheet-and-estimate model above gives the median robot (mecanum, 26.5 lb, 353 rpm ≈ 72
  in/s) 34.2 forward: it stands, unfitted. Sideways it gave 43.4 against 67.1: a free mecanum
  strafing turns its ROLLERS as well as its hubs (driving straight turns no roller), and that
  friction was missing, so a coasting mecanum skated sideways. Upper bound, a different
  measurement: Road Runner's tuned static friction `kS`, 321 distinct robots, median 1.24 V of 12
  (about 10% of stall, 50-70 in/s² at FTC gearings), is the breakaway of a DRIVEN drivetrain.
  No data exists for tank or swerve coast; their traction rolling stays an estimate.
- **THE FRICTION, ROLLERS (`rollerForce`, `COAST_ROLLER_FRICTION` 0.0416 of each free wheel's share
  of the weight)**, fitted to the lateral median. A mecanum's rollers turn at √2·(the wheel's
  sideways speed) whatever the hub does, so by virtual work their friction is a pure sideways
  force of √2 times the roller's; an x-drive's omnis roll square to their hubs, so theirs acts
  along the roll line (1, ±1)/√2 and also slows it driving straight. Spinning engages both.
- **MEASURED BEFORE THE SETTLE** (2026-11-04, the float itself; a release now brakes for
  `COAST_SETTLE_S` first, above. Open floor, brake / coast from loaded top speed, coast unchanged
  forward except x-drive): default 500 rpm builds — mecanum 12 / 131 in (2.9 s), tank 13 / 228
  (longer than the field: 106 in/s on the least friction), swerve 10 / 150, x-drive 15 / 63 (was
  85), butterfly 13 / 121; at 435 rpm and 26 lb — mecanum 9 / 101, tank 9 / 176, swerve 7 / 108,
  x-drive 11 / 49 (was 66). The median robot rolls 62 in
  from its 66 in/s, against the data's 68. STRAFE from top speed, mecanum: default 8 / 43 in (was
  67), 435 rpm 6 / 33 (was 52). STOP ON A MARK (let go where the braked robot stops on it),
  default mecanum: full forward 81 in past, half stick 29, full strafe 35 (was 59). Let go
  spinning at full turn: mecanum 45° / 235° (was ~315°), x-drive 41 / 126, butterfly 43 / 190,
  tank 46 / 46 (scrub), swerve 48 / 624 (pods tangent, nothing but rolling friction). PUSH, an
  idle robot shoved head-on by its identical twin for 1.5 s from touching: mecanum 33 → 69 in,
  tank 40 → 80, swerve 32 → 69, x-drive 22 → 34, butterfly 30 → 61; side-on by a tank: a tank
  3.9 → 3.9 (treads), a mecanum 10 → 65 (was 80). A "Traditional" tank releasing one side at
  speed for 0.5 s turns 135° braked, 17° coasting; W + a turn key now turns every coaster exactly
  as braked. Smoke pins the median-robot decels (±5%, wheels already settled: the tuner's own
  code-set zero), the ratio's quartiles, reversal equality at 0-2 ticks of zero and the 50 ms gap
  within 1.5 in, and 15 coast scenes at hash + distance, settle included.

