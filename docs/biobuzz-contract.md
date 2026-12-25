# BIOBUZZ — the lane contract (READ FIRST if you are building the game)

> **BRANCH CHANGE (2026-09-12):** the shared base is **`alpha`**. `biobuzz` was merged into
> `alpha` and deleted on origin. Wherever this file says branch `biobuzz`, read `alpha`: merge
> `alpha` before you commit, land into `alpha`, `alpha` deploys.

Two people build this game in parallel. **Lane A owns the FIELD; Lane B owns the ROBOT.**
This file is the interface between them and the list of who may edit what. If a rule here
is wrong, change it here first, then change the code. Companion: `biobuzz-plan.md`
(why), `biobuzz-reference.md` (the manual, distilled — Lane A writes it on kickoff day).

> ⚠️ **LANE A IS NOW RUN FROM THE MASTER / INTEGRATION CHAT, not from a lane chat of its own**
> (2026-09-12, end of kickoff day). The field and rules lane chats closed with Round 6; their
> branches (`biobuzz-field`, `biobuzz-rules`) are merged into `alpha` and the work continues
> from the chat that does the integrating.
>
> **The ownership map below is unchanged and still binds.** What changes is who is sitting in
> the seat, and that has one real consequence: the master chat can edit both Lane A's files and
> the integration-only row of the table, so the boundary that used to be enforced by being in a
> different chat is now enforced only by reading this table. **Lane B's files are still Lane B's**
> — the **B** rows below, plus `mechs.ts`, `presets.ts` and `coerce.ts`, which are B's and landed
> after the table was written. (A note for anyone working from an older list: there is no
> `launcher.ts`, `turret.ts` or `dumper.ts` in this directory — the launcher archetypes live in
> `mechs.ts` and `robot.ts`.) A one-line fix that obviously belongs in one of them is
> still RELAYED to that lane through the user, exactly as it was when a chat boundary made it
> impossible to do otherwise; see `docs/biobuzz/field-plan.md` §6 request 1 for the one
> currently outstanding.
>
> Whoever picks Lane A up next: read `docs/biobuzz/HANDOFF-field.md` first (it is still the
> lane's log and still gets a dated section per round), then §6 of the field plan for what the
> shared core does and does not yet answer, then the "Still waiting on the owner" list at the
> end of §8. A cross-lane edit still gets written into the handoff, even when the same chat
> could have made it.

Everything BIOBUZZ lives in `src/games/biobuzz/`. Nothing BIOBUZZ goes into `src/sim/`
or `src/config.ts` (repo rule, same as Chain Reaction). The sim code obeys the shared
determinism rule: no DOM, no clock, no `Math.random`, no `Date`; all game state is plain
JSON on `world.biobuzz`.

## 1. Ownership map

| path | owner | notes |
|---|---|---|
| `src/games/biobuzz/config.ts` | **A** | field, element, scoring, timing constants; `mm()`; `APPROX` flag convention |
| `src/games/biobuzz/state.ts` | **A** | `BiobuzzState` + `emptyBiobuzzState()` + field geometry helpers |
| `src/games/biobuzz/colliders.ts` | **A** | `statics`, `bounds`, optional `dynamic` |
| `src/games/biobuzz/spawn.ts` | **A** | `createBiobuzzWorld`; pollen layout; start anchors; calls B's `coerceSpec(…, 'biobuzz')` — never re-clamps a spec |
| `src/games/biobuzz/play.ts` | **A** | pollen lifecycle, scoring, match assessment. **NO BALL INTEGRATOR** — see the note under this table |
| `src/games/biobuzz/elements.ts` | **A** | **the contract surface** (§3). Signatures frozen after the T0+2h sync |
| `src/games/biobuzz/penalties.ts` | **A** | |
| `src/games/biobuzz/drawField.ts`, `draw.ts` | **A** | |
| `src/games/biobuzz/StartEditor.tsx` | **A** | only if the game has start legality |
| `src/games/biobuzz/hud.ts` | **A** | field half of the HUD slice (§5) |
| `scripts/smoke-biobuzz/field.ts` | **A** | |
| `src/games/biobuzz/scenesField.ts` | **A** | gallery scenes: field, elements, pollen physics set (Phase 0.5 is done; the physics set is built and hashed, and there is no constants sign-off to wait for) |
| `docs/biobuzz-reference.md`, `docs/biobuzz/HANDOFF-field.md` | **A** | |
| `src/games/biobuzz/robot.ts` | **B** | archetype geometry: `bbMouths`, `bbLaunchers`, `bbFootprint`, `bbHopperCap` (§4) |
| `src/games/biobuzz/mounts.ts` | **B** | LEAF module — imports only `../../types` (the footprint reader in `src/sim/field.ts` may need it, and anything heavier cycles) |
| `src/games/biobuzz/robotConfig.ts` | **B** | dial ranges, defaults, `BB_PRESETS`, clamp helpers |
| `src/games/biobuzz/drawRobot.ts`, `parts.ts` | **B** | `parts.ts` is a copy of `chain/parts.ts` |
| `src/games/biobuzz/RobotPreview.tsx`, `Builder.tsx` | **B** | rendered through the `GameModule.Preview` / `Builder` slots |
| `src/games/biobuzz/labels.ts`, `hudRobot.ts` | **B** | |
| `src/types.ts` — `RobotSpec.bb*` fields, `RobotCommand.bb*` buttons | **B** | optional fields only; JSDoc says "BIOBUZZ:" like CR's do |
| `src/sim/spawn.ts` — the `game === 'biobuzz'` arms of `coerceSpec` | **B** | every new spec field is clamped/enum-checked here; idempotent |
| `src/sim/field.ts` — `footprintExtents` biobuzz arm | **B** | only if the robot footprint differs from the shared rule |
| `src/input/bindings.ts`, `src/ui/MobileControls.tsx` via module slot | **B** | new actions |
| `scripts/smoke-biobuzz/robot.ts` | **B** | |
| `src/games/biobuzz/scenesRobot.ts` | **B** | gallery scenes: archetype × mount sheets, capture/release mechanism scenes |
| `docs/biobuzz/HANDOFF-robot.md` | **B** | |
| `src/games/biobuzz/scenes.ts` (registry), `Gallery.tsx`, `scripts/shots.cjs` | **frozen** after Phase 0 | lanes register scenes in their own file; the registry imports both |
| `docs/biobuzz/feedback/*.md` | **the human** | Claude appends only below `## Response <sha>`; never edits above it |
| `src/games/biobuzz/step.ts` | **A owns the order.** B does not edit it; robot behaviour enters through `elements.ts` hooks that `play.ts` calls | |
| `src/games/biobuzz/sim.ts`, `index.ts` | **frozen** after Phase 0 (flags flipped at integration) | |
| `src/types.ts` — `World.biobuzz` | **A** | |
| `src/games/types.ts`, `module.ts`, `index.ts`, `sim.ts`, `src/seasons.ts`, `src/net/protocol.ts`, `src/net/sanitize.ts`, `server/**`, `src/ui/Menu.tsx`, `GameView.tsx`, `App.tsx`, `game.ts`, `CLAUDE.md`, root `HANDOFF.md` | **integration chat only** | Phase 0 made these game-agnostic; a lane that needs a change here writes the request into its handoff file |
| `scripts/smoke.ts` | **nobody during the sprint** | biobuzz checks go in `scripts/smoke-biobuzz/` |

The one sanctioned cross-lane edit: a new `RobotCommand` button needs a protocol bitfield
bit (`BTN_*` in `src/net/protocol.ts`) and a `localizeCommand` line. B writes the request in
`HANDOFF-robot.md`; the integration chat lands it the same day.

### ⚠️ `play.ts` CONTAINS NO BALL INTEGRATOR, AND LANE A MAY NOT ADD ONE

A owns the pollen LIFECYCLE — when a pollen is captured, held, released, launched, scored,
what state it is in and what that is worth. A does **not** own where a ground pollen IS.

Ground pollen positions are written by the shared `solveArtifacts` (`src/sim/physicsEngine.ts`)
and by nothing else, because the owner's artifact rework made that function the ONE position
authority for every ground artifact in the repo. BIOBUZZ's whole contribution to it is a
NUMBER: `solveArtifacts(…, BB_POLLEN_R)` and `robotSolids(rob, heldBalls, BB_POLLEN_R)`, a 1.5"
radius where DECODE passes its default 2.5". `play.ts` additionally runs the shared
rolling-friction pass (`stepGroundBall`) and a containment clamp, and `interact()` only
CAPTURES — it writes no pollen position.

So, concretely, Lane A may not add to `src/games/biobuzz/`:

- a ground-ball integrator, however small (a position write per tick IS one);
- a separation / de-overlap / relaxation pass;
- an eviction or un-stick pass that moves a pollen out of a chassis;
- a ground-pollen physics CONSTANT — friction, restitution, rest speed, separation iterations.
  `BB_POLLEN_WALL_REST` survives for FLIGHT only, and `BB_POLLEN_R` is a size, not a dial.

A second writer for the same element is the exact defect the shared rework exists to end, and
it reappears as "the pollen jitters", "the robot gets walked across the field by a pollen", or
"the pile freezes solid" — symptoms that look like physics and are actually two passes taking
turns. `npm run test:bb` guards the consequences: the perimeter is asserted on EVERY tick of
every physics scene, counts are conserved, and a settled pile must reach zero overlap AND zero
speed (that last one fails if the shared rolling pass is ever dropped).

If a pollen behaviour looks physically wrong, it is an **owner question about shared physics**,
not a BIOBUZZ edit. Write it into `docs/biobuzz/feedback/` naming the gallery cell that shows
it; `000-solver-observations.md` is the first such dump and lists what is already known.

## 2. World state (A owns the shape, B reads it)

```ts
// src/games/biobuzz/state.ts — DRAFT, finalized at the T0+2h sync
export interface BiobuzzState {
  /** per-alliance scored counts / points, split by how the manual scores them */
  scored: Record<Alliance, number>;
  points: Record<Alliance, number>;
  /** per-robot end-of-match status if the game has park/climb/etc. */
  endgame: Record<number, string>;
  /** last button state per robot id for edge-triggered actions */
  held: Record<number, Record<string, boolean>>;
  /** monotonic ball-id allocator — deterministic, no module global */
  nextBallId: number;
  /** penalty EDGE state, `${rule}-${offender}-${victim}` keys */
  foulEdge: Record<string, boolean>;
}
```

Pollen live in `world.balls: Artifact[]` exactly as CR's particles do (ground / flight
states; `flight` already carries `target`, `scored`, `staged`). Count is conserved; the sim
never creates or deletes a ball mid-match without A's explicit rule saying so.

## 3. `elements.ts` — what A exports to B (DRAFT; finalized T0+2h)

B's mechanisms never touch `world.balls` or `world.biobuzz` directly. They call these.

```ts
/** ground pollen inside a robot-local rect (B's mouth), oldest-first. Pure. */
export function pollenIn(world: World, r: RobotState, mouth: LocalRect): Artifact[];
/** move ONE element from the ground into r.hopper. Returns false if the hopper is full or
 * the intake refuses it: `bbIntakeAccepts` (mechs.ts) — opponent NECTAR for every build
 * (G408), and any NECTAR for a single turret. A refused element stays on the floor. */
export function capturePollen(world: World, r: RobotState, ball: Artifact): boolean;
/** take ONE held element of `color` out of r: removes the LAST occurrence of `color` from
 * r.hopper and returns this robot's held ball of that colour (highest world.balls index),
 * still `held` — the caller decides where it goes. Changes nothing and returns null if either
 * half is missing. The ONE place hopper and held set are unmirrored (launch AND Box Tube
 * placement use it). */
export function takeHeld(world: World, r: RobotState, color: Artifact['color']): Artifact | null;
/** launch ONE element with a world-frame velocity (+z), born at `origin` (default: chassis
 * centre) at its `bbMuzzleZ`. `color` names which to release (default: the hopper's LIFO
 * top), via `takeHeld`. `target` is unused — the caller has already solved the arc. */
export function releasePollen(
  world: World, r: RobotState, v: Vec3, target?: ScoreTarget, origin?: Vec2, color?: Artifact['color'],
): void;
/** the scoring targets an alliance can aim at, with the geometry a launcher needs
 * (opening centre / normal / height) — replaces CR's accelMouth. */
export function scoreTargets(world: World, a: Alliance): ScoreTarget[];
/** is a start pose legal for this robot (rule-text in biobuzz-reference.md)? */
export function evalStart(spec: RobotSpec, a: Alliance, pose: StartPose): { legal: boolean; reason?: string };
/** any element interaction that is not pollen (a lever, a climb, a gate): one
 * edge-triggered hook per element type, named for the ACT. */
export function actOnElement(world: World, r: RobotState, act: string): boolean;
```

`play.ts` calls B's geometry each tick: `bbMouths(spec)` to know where to look, and B's
`bbLaunch(world, r, cmd)` (in `robot.ts`) to let a mechanism decide when to call
`releasePollen`. The step order is CR's: resolve commands → B's aim override →
drivetrain → Rapier + containment → `updateBiobuzz` (A) → penalties (A) → phase machine.

## 4. Robot geometry — what B exports to A

```ts
// src/games/biobuzz/robot.ts
export function bbMouths(spec: RobotSpec): LocalRect[];          // capture areas, robot-local
export function bbFootprint(spec: RobotSpec): { front: number; rear: number; half: number };
export function bbAimHeading(r: RobotState, target: ScoreTarget): number | null; // dumper aim; null for a turret
export function bbLaunch(world: World, r: RobotState, cmd: RobotCommand, enabled: boolean, shot?: BbShot): void;
export function bbRobotSolids(r: RobotState, held: readonly Artifact[], radius?: number, world?: { simPatch?: number }): RobotSolids;
// the ROLLER: what the intake pulls and what it has drawn to the throat this tick. PURE — the
// caller applies both halves. `play.ts` (2D) and `sim3d/elements3d.ts` (3D) are its only readers,
// which is what keeps one intake model across two physics backends.
export function bbIntakeAct(world: World, r: RobotState, opts?: BbIntakeOpts): BbIntakeAct;
// aim (stage 5b calls these; `which` 0 = a turret / the POLLEN turret, 1 = the NECTAR turret)
export function bbTurretOrigin(r: RobotState, which?: 0 | 1): Vec2;
export function bbTurretSolution(r: RobotState, target: ScoreTarget, which?: 0 | 1):
  { yaw: number; pitch: number; speed: number; reachable: boolean } | null;
export function bbSlewTurret(r: RobotState, wantYaw: number | null, wantPitch: number | null, dt: number, which?: 0 | 1): void;
export function bbDumpSolution(r: RobotState, target: ScoreTarget, n: number): BbThrow[] | null;
export function bbMuzzleZ(spec: RobotSpec, pitch?: number, which?: 0 | 1): number; // the release height, up on the upper body
// Box Tube placement (stage 5c reads these; the sprite + preview draw the marker at the point)
export function bbPlacePointLocal(spec: RobotSpec): Vec2 | null; // null without a Box Tube
export function bbPlacePoint(r: RobotState): Vec2 | null;
export function bbFlowerInReach(world: World, r: RobotState): number | null; // BB_FLOWERS index within BB_PLACE_TOL

// src/games/biobuzz/config.ts
export function bbHopperCap(spec: RobotSpec): number;
export function bbIntakeReach(spec: RobotSpec): number; // THE ONE intake reach — the mouth, the
// footprint, the solids and the roller model are all built from it (3..5 in, per intake preset)
// src/games/biobuzz/play.ts
export function bbPickTarget(world: World, r: RobotState): ScoreTarget | null; // own HIVE cell, open side only
```

`bbPlace` (POLLEN, bit 64) and `bbPlaceNectar` (NECTAR, bit 32, formerly `bbLift`) are consumed
by **stage 5c of `updateBiobuzz`**, edge-triggered through a namespaced latch in
`world.biobuzz.held`. They do NOT go through `actOnElement`.

`bbRobotSolids` is what a ground POLLEN actually collides with, wired to the sim module through
the `GameSimModule.artifactSolids` slot and read by `play.ts` stage 4. It is GEOMETRY, not
physics: the chassis box and the held POLLEN as circles at the pollen radius. A mouth has no solid
ends. (`world` is for a replay recorded before `SIM_PATCH` 16, which had a side plate at each end of
the mounted edge(s).) Without it the game ran on the shared `robotSolids`, which is DECODE's front
funnel — wedges a BIOBUZZ robot does not have, on an edge its roller is not on. The prohibition
in §1 is unaffected: no ground-pollen physics CONSTANT lives here, and the solve is still the
shared one.

The drawn mouths ARE the capture areas: `drawRobot.ts`, `RobotPreview.tsx`, and `play.ts`
all read `bbMouths`. Never a second geometry.

`RobotSpec` additions are optional, prefixed `bb`, defaulted and clamped in `coerceSpec`'s
`game === 'biobuzz'` arm, and listed here as they land:

| field | type | range / enum | since |
|---|---|---|---|
| `bbMech` | `{ launcher: BbLauncherSpec; lift: BbLiftSpec \| null }` | container; absent or a stored `launcher: null` migrates from `scoreMode`/`shooterMount`, which the coercer always mirrors out | 2026-09-12 |
| `bbMech.launcher.kind` | `BbScoreMode` | `turret` · `twinturret` · `dumper` (a stored `drum` folds to `dumper`) | 2026-09-12 night |
| `bbMech.launcher.mount` | `BbMountPos` | a turret: any of 9 cells; a double turret: its POLLEN turret, never `center`; a dumper: folded to one of the 4 edges | 2026-09-12 |
| `bbMech.launcher.mount2` | `BbMountPos?` | `twinturret` only: the NECTAR turret, never `mount`, never a neighbour of it, never `center` (`bbResolveMount2`); deleted for other kinds | 2026-09-12 night |
| `bbMech.launcher.hoodDeg` | number | `BB_HOOD_MIN_DEG`..`BB_HOOD_MAX_DEG` = 70..85, default 75 (APPROX). Read by the dumper only | 2026-09-12 |
| `bbMech.lift` | `BbLiftSpec \| null` | `null` = no Box Tube | 2026-09-12 |
| `bbMech.lift.kind` | `BbLiftKind` | `vslide` (the OFFSET™ Box Tube; `bbLiftKindLabel`) | 2026-09-12 |
| `bbMech.lift.mount` | `BbMountPos` | the 8 perimeter cells (`BB_LIFT_POSITIONS`), clear of every launcher cell (`bbLauncherBlocker`). A `center` request is relocated, and a stored `maxZ` is dropped | 2026-09-12 night |

Per-tick `RobotState` fields B writes (each one ships on every snapshot, so price it with
`npm run costprobe`): `bbTurretPitch` (turret 0 elevation, rad), and, for a double turret only,
`bbTurret2Heading` / `bbTurret2Pitch`. The removed `bbLiftZ` is gone.

Sizing law to build against: **R102** 18 in cube start configuration; **R105** expansion
limits published at kickoff (read the rule before choosing any reach/extension dial).
There is **no weight limit (R104)** — the shared 20–42 lb mass slider stays a sim balance
range, not a rule.

## 5. HUD slice

`GameSimModule.hud(world, robotId)` returns `{ field: A's object, robot: B's object }`;
`game.ts` stores it on `HudSnapshot.gameHud`. A's `hud.ts` builds `field` (scores, counts,
phase extras); B's `hudRobot.ts` builds `robot` (mechanism state, hopper, action prompts).
`GameModule.hudChips` / `resultsRows` / `scoreBar` render them; A owns `scoreBar` and
`resultsRows`, B owns `hudChips`.

## 6. Terminology

DSIM is the app; BIOBUZZ is the season. The scoring element is **POLLEN** (never "ball",
"artifact", or "particle" in user-visible text). Every other element takes the manual's
ALL-CAPS defined term exactly. Foul lines name the ACT, not the place.

## 7. Definition of done, per merge into `biobuzz`

- **Visual proof**: `node scripts/shots.cjs --scene <ids>` run after the change, the PNGs
  Read by the chat that made the change, and the cells to look at named in the handoff.
  A visual change without a gallery cell is not done. A physics change without a scene
  and a human feedback dump acknowledging it is not done.
- `npm test` — no new failures vs the `alpha` baseline; every behaviour change has a check
  in `scripts/smoke-biobuzz/<lane>.ts`; every scene hashes deterministically.
- `npm run build`, `npm run server:check` green.
- `npm run uiaudit` green if any `.tsx`/`.css` changed; `npm run contrast` if any colour.
- Manual-derived numbers cite the figure/rule in a comment; guesses are marked `APPROX`.
- Handoff file updated (state, what landed, next steps, gotchas).
- First PR from a new contributor: `CONTRIBUTORS.md` line + the CLA sentence in the body.
