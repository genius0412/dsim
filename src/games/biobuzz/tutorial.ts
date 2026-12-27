import type { Alliance, Artifact, RobotSpec, RobotState, Vec2, World } from '../../types';
import type { TutorialSpec, TutorialStep, TutorialTarget } from '../../tutorial/types';
import { control, driveHint, holdControl, say, withHeld } from '../../tutorial/hints';
import type { TutorialHintCtx, Hint } from '../../tutorial/types';
import { robotIntersectsRect } from '../../sim/physics';
import { datan2, dcos, dsin, hyp } from '../../math';
import {
  BB_FLOWERS,
  BB_GARDEN,
  BB_HIVE_CELL_DY,
  BB_HIVE_X,
  BB_LZ,
  BB_TIP_POLLEN,
  bbMirror,
  bbSideRollerY,
} from './config';
import { bbFootprint, bbHopperCap, bbMouths, bbPlacePointLocal, mouthAxes } from './robot';
import { bbSideRollerOffsets } from './importMech';
import { bbCarriesNectar, bbIntakeKindOf, bbLiftOf } from './mechs';
import { bbIndexElements } from './spawn';
import { capturePollen } from './elements';
import { bbParkedNow } from './score';
import { bbKindOf } from './play';
import { hiveLoad, hiveWillTip } from './hive';

/**
 * THE BIOBUZZ TUTORIAL, hung on `GameModule.tutorial` (`src/games/biobuzz/index.ts`).
 *
 * ── ONE RUN, NOT SIX POSES ────────────────────────────────────────────────────
 * The first five steps are ONE staged world driven end to end: drive, collect, reach the garden,
 * score until the hive tips, park. That is the route of a real match, and each step after the
 * first `continues` the one before, so the player is never moved. A step's own `stage` is used
 * only when it is reached by Skip or Reset. The flower step is a second world, entered through
 * the fade.
 *
 * Every step marks its target ON THE FIELD (`target`) and says what the action scores when it
 * is done (`why`). The measured failure of the first version was that it did neither: the card
 * described places in words, and a step was cut on the tick it succeeded.
 *
 * Read `src/tutorial/types.ts` before changing anything here. The rule that shapes every
 * `stage` below is that a step's situation goes into a world AT CONSTRUCTION, at tick 0,
 * before the robot may move — never into a running world, because solo practice is recorded
 * and a replay rebuilds from `{seed, setups, commands}` alone. Moving to the next step
 * rebuilds the world; `GameController` owns that.
 *
 * ── WHY IT RUNS AS FREE DRIVE ─────────────────────────────────────────────────
 * `GameController` puts the tutorial in `mode: 'free'`, and three separate things follow from
 * that, all of them wanted:
 *   • the robot is drivable from tick 0 — no four-second countdown and no thirty-second AUTO
 *     to sit through six times;
 *   • `updateBiobuzzPenalties` bills NOTHING outside the played periods, so a step that asks
 *     for a NECTAR in a FLOWER cannot hand the player a G410 MAJOR for doing as they were
 *     told (entry is locked until 1:00 of TELEOP remains);
 *   • free drive is never recorded (`startMatch` returns on a phase that is not `pre`), which
 *     is the honest answer to "could a replay reproduce a staged world" — it could not, so
 *     none is kept.
 *
 * ── THE POSES ARE CANONICAL, IN THE BLUE FRAME ────────────────────────────────
 * This field is POINT-SYMMETRIC (180° about the origin), not mirrored: red's LOADING ZONE is
 * at y > 0 and its GARDEN is the audience-left corner, and blue's are the diagonal opposites
 * (`docs/biobuzz-reference.md` §2.1). So every pose below is written once, for BLUE, and red
 * gets `bbMirror` — the same discipline `BB_START_POSES` and `gardenLine` follow. Writing a
 * second set of numbers for red is how one alliance's tutorial silently ends up staged on the
 * other alliance's half.
 */

/**
 * Point the robot at a canonical (BLUE-frame) pose, mirrored onto red.
 *
 * Velocity is zeroed: this runs at tick 0 on a world nothing has stepped, and a staged robot
 * that is already moving is a robot the player did not put in motion. `startWalls` is zeroed
 * with it — LEAVE is measured against the walls a robot STARTED against, free drive never runs
 * a `pre` tick to re-read them, and a staged pose clear of the perimeter has no start wall.
 */
function place(world: World, robotId: number, x: number, y: number, heading: number): void {
  const r = world.robots.find((q) => q.id === robotId);
  if (!r) return;
  const p = r.alliance === 'blue' ? { x, y, heading } : bbMirror({ x, y, heading });
  r.pos = { x: p.x, y: p.y };
  r.heading = p.heading ?? heading;
  r.vel = { x: 0, y: 0 };
  r.angVel = 0;
  if (world.biobuzz) world.biobuzz.startWalls[r.id] = 0;
}

/** the robot this tutorial is about, or null in a world that has lost it. */
function me(world: World, robotId: number): RobotState | null {
  return world.robots.find((r) => r.id === robotId) ?? null;
}

/**
 * DROP held elements until the hopper has `want` free slots, onto the tiles in the alliance's
 * own GARDEN — a legal, tidy place for them that also keeps `world.balls` conserved.
 *
 * Deleting them would be simpler and wrong: `world.balls` is the ONE conservation authority
 * this game is checked against (`scripts/smoke-biobuzz/field.ts`), and a tutorial that made
 * four POLLEN vanish would be the only thing in the repo that does.
 */
function freeHopper(world: World, r: RobotState, want: number, dropAt?: (k: number) => Vec2): void {
  const g = BB_GARDEN[r.alliance];
  let k = 0;
  while (bbHopperCap(r.spec) - r.hopper.length < want) {
    const ball = [...world.balls]
      .reverse()
      .find((b) => b.state.kind === 'held' && b.state.robot === r.id);
    if (!ball) break;
    ball.state = { kind: 'ground' };
    // counted from the garden's own inboard end, so red's row is the point-mirror of blue's
    ball.pos = dropAt?.(k) ?? { x: r.alliance === 'blue' ? g.x0 + 4 + k * 4 : g.x1 - 4 - k * 4, y: (g.y0 + g.y1) / 2 };
    ball.z = 0;
    ball.vel = { x: 0, y: 0 };
    ball.vz = 0;
    // the hopper MIRRORS the held set: dropping a ball without dropping its colour leaves a
    // pip the driver can never fire (`stageBiobuzz`'s own note about the same disagreement).
    const at = r.hopper.lastIndexOf(ball.color);
    if (at >= 0) r.hopper.splice(at, 1);
    else r.hopper.pop();
    k++;
  }
}

/**
 * Put one of the alliance's off-field NECTAR into the robot's hopper, dropping a POLLEN to make
 * room. Returns it, or null when the alliance has none left in stock.
 *
 * THROUGH `capturePollen`, never by writing `state` here, and it is worth saying why: a `held`
 * ball carries `lx/ly/side` as well as `robot/slot`, and a hand-written state that omits them
 * puts `undefined` through `rot()` on the first tick `positionHeldBalls` runs. That is a NaN
 * position, which reaches Rapier as a collider translation and throws out of the solve — measured,
 * while writing this file. The real capture path is also the one that enforces the rules a preload
 * has to obey (the hopper cap, G408, and whether this launcher carries NECTAR at all), which is
 * exactly what `stageBiobuzz` uses it for.
 */
function giveNectar(world: World, r: RobotState): Artifact | null {
  const ball = world.balls.find((b) => b.state.kind === 'stock' && b.state.alliance === r.alliance);
  if (!ball) return null;
  freeHopper(world, r, 1);
  ball.state = { kind: 'ground' };
  ball.pos = { x: r.pos.x, y: r.pos.y };
  ball.z = 0;
  ball.vel = { x: 0, y: 0 };
  ball.vz = 0;
  if (!capturePollen(world, r, ball)) {
    // refused (no NECTAR capacity, or a full hopper): put it back off-field rather than
    // leaving a loose NECTAR under the robot that the solve will shove out through the frame.
    ball.state = { kind: 'stock', alliance: r.alliance };
    return null;
  }
  return ball;
}

/**
 * CAN THIS BUILD PLACE A NECTAR IN A FLOWER AT ALL? Two pieces of hardware, and both are
 * required:
 *  · a BOX TUBE — `placeInFlower` refuses at its first line without one; and
 *  · an intake that CARRIES NECTAR (`bbCarriesNectar`: a POLLEN-only intake refuses one), or
 *    the intake refuses the NECTAR the step would have to hand it.
 *
 * It is ONE predicate used by both FLOWER steps, negated for the second, so the two are exactly
 * complementary: every build is offered exactly one of them, and no build is offered neither.
 */
function canPlaceNectar(spec: RobotSpec): boolean {
  return !!bbLiftOf(spec) && bbCarriesNectar(spec);
}

/** does any FLOWER hold a NECTAR of this alliance? The staged FLOWERS hold POLLEN only, so a
 *  nectar in a stack can only be one the player put there — which is what makes this
 *  predicate self-contained rather than a comparison against a remembered baseline. */
function nectarPlaced(world: World, a: Alliance): boolean {
  const bb = world.biobuzz;
  if (!bb) return false;
  const kind = new Map<number, string>();
  for (const b of world.balls) kind.set(b.id, bbKindOf(b));
  return bb.flowers.some((f) => f.stack.some((id) => kind.get(id) === a));
}

/**
 * HOW MANY ELEMENTS THE FOUR FLOWERS HOLD WHEN THE FIELD IS STAGED — 4 POLLEN each (§10.3.1).
 *
 * The retrieve step's predicate is a drop BELOW this, which is the only self-contained way to
 * ask "did this robot pull one out": the count cannot rise during that step (nothing there can
 * place), so a lower number is an element in the hopper that used to be in a FLOWER.
 */
const BB_FLOWER_POLLEN = 16;

/** how many elements are in the four FLOWERS right now. */
function flowerCount(world: World): number {
  const bb = world.biobuzz;
  if (!bb) return 0;
  return bb.flowers.reduce((n, f) => n + f.stack.length, 0);
}

/**
 * THE TUTORIAL'S FLOWER — F3, on the right wall, the one nearest BLUE.
 *
 * Canonical like every pose here: `bbMirror` maps it onto F1 on the left wall, which is the one
 * nearest RED. The wall's OUTWARD direction in the blue frame is therefore +x, and that is the
 * axis both FLOWER steps back the robot off along.
 */
const FLOWER = BB_FLOWERS[2];

/**
 * Stage the robot short of the FLOWER with the named MECHANISM POINTED AT IT — a few inches
 * short, so the last of the approach is the player's.
 *
 * ⚠️ THE POSE IS DERIVED FROM THE BUILD, NOT TYPED. Both FLOWER steps act through a mechanism
 * whose position is a builder choice: a Box Tube may be bolted to any of the eight perimeter
 * cells, and a sweeper to any edge. A staged pose that assumed the front of the chassis put the
 * mechanism on the wrong side of the robot for every other mount — measured, with a dumper build
 * whose Box Tube the coercer had relocated to a flank: the tube pointed at open floor 10 in from
 * the ring and the step was impossible.
 *
 * So the caller hands in WHERE THE MECHANISM IS in the robot frame, and this turns the chassis
 * until that offset points along the wall's outward axis and backs it off by its own length plus
 * `standoff`. It works out because `bbPlacePointLocal` and `bbMouths` both reach to the
 * COLLISION footprint: a robot pressed against the FLOWER's foot has its mechanism exactly on the
 * ring, whichever edge that mechanism is on.
 */
function stageAtFlower(world: World, robotId: number, local: Vec2, standoff: number, normal: Vec2 = local): void {
  // the direction that must face the wall, in the robot's own frame; the chassis turns by the
  // negative of it so that direction becomes the blue frame's +x (the right wall's outward normal).
  //
  // ⚠️ `normal` IS THE MECHANISM'S FACING, NOT THE LINE TO IT. A side roller sits off the centreline,
  // so turning the chassis until the roller itself pointed at the flower left the mouth 33° askew,
  // and driving forward slid past the opening (measured by the TUTORIAL lane: never completed).
  // With the edge's normal the mouth is square to the wall and the robot is shifted sideways.
  const ang = datan2(normal.y, normal.x);
  const c = dcos(-ang);
  const s = dsin(-ang);
  place(world, robotId, FLOWER.x - (local.x * c - local.y * s) - standoff, FLOWER.y - (local.x * s + local.y * c), -ang);
}

/** which way a build's FIRST intake mouth faces, in the robot frame. */
function mouthNormal(spec: RobotSpec): Vec2 {
  const m = bbMouths(spec)[0];
  if (spec.imported && m) return mouthAxes(m, 0, 0).n;
  const edge = m?.edge ?? 'front';
  return edge === 'front' ? { x: 1, y: 0 } : edge === 'back' ? { x: -1, y: 0 } : { x: 0, y: edge === 'left' ? 1 : -1 };
}

/** where a build's FIRST intake mouth reaches, in the robot frame — the `local` `stageAtFlower`
 *  wants for the retrieval step. An edge's outward direction times that edge's own footprint
 *  extent, so a side-mounted sweeper is staged on the side.
 *
 * ⚠️ **SIDE ROLLERS ARE `edgeGrip`, NOT THE CENTRELINE** (owner, 2026-09-20: "situated on the
 * edges of the robot, not near the center"). This step always ends up with a `siderollers` build
 * (its own, or lent — see `stage`, this function's one caller), so the staged point is offset by
 * `bbSideRollerY` along the mouth's LATERAL axis so the lesson's pose actually has a wheel on the
 * opening rather than resting on a line neither wheel reaches. */
function mouthPoint(spec: RobotSpec): Vec2 {
  const f = bbFootprint(spec);
  const m = bbMouths(spec)[0];
  if (spec.imported && m) {
    // an IMPORTED robot: on ITS mouth's roller line and off its own centre (`mouthAxes`' `vc`)
    const ax = mouthAxes(m, 0, 0);
    const v = ax.vc + (bbIntakeKindOf(spec) === 'siderollers' ? bbSideRollerOffsets(spec, ax)[0] : 0);
    return { x: ax.n.x * ax.uOut + ax.p.x * v, y: ax.n.y * ax.uOut + ax.p.y * v };
  }
  const edge = m?.edge ?? 'front';
  const lateral = m && bbIntakeKindOf(spec) === 'siderollers' ? bbSideRollerY(mouthAxes(m, spec.length / 2, spec.width / 2).half) : 0;
  if (edge === 'front') return { x: f.front, y: lateral };
  if (edge === 'back') return { x: -f.rear, y: lateral };
  return { x: lateral, y: edge === 'left' ? f.half : -f.half };
}

/** the staged `seedWorld`-level set-up every step of the first world shares: three hopper slots
 *  opened, their pollen dropped in the garden where the collect step finds them. */
const COLLECT_N = 3;

/** how many POLLEN the tip needs: the field stages 3 NECTAR in the up CELL, and the measured tip
 *  table (`docs/biobuzz-reference.md` §4.1) tips that cell at 3 POLLEN. */
const TIP_POLLEN = 3;

/** a canonical (BLUE-frame) point in the robot's own alliance frame. */
function own(r: RobotState, x: number, y: number): Vec2 {
  return r.alliance === 'blue' ? { x, y } : bbMirror({ x, y });
}

/** the first marker: straight ahead of the opening pose, on open tiles. */
const FIRST_SPOT = { x: 40, y: 14 };

/**
 * WHERE TO STAND TO SHOOT: on the OUTBOARD side of the up CELL, the side it is open on.
 *
 * Read off the live `up` side rather than typed, so it is right for both alliances and stays
 * right if the hive has already tipped (a Skip into this step, or a tip mid-step).
 */
function standSpot(world: World, r: RobotState): Vec2 {
  const up = world.biobuzz?.hives[r.alliance].up ?? (r.alliance === 'blue' ? 'north' : 'south');
  const sy = up === 'north' ? 1 : -1;
  const sx = r.alliance === 'blue' ? 1 : -1;
  return { x: sx * (BB_HIVE_X + 6), y: sy * (BB_HIVE_CELL_DY + 38) };
}

/**
 * WHAT THE UP CELL HOLDS AND WHAT IT STILL NEEDS, off the game's own tip table.
 *
 * POLLEN is counted, not `contents.length`: the field STAGES three NECTAR in every up CELL (§10.3.1),
 * so a bare length was already true on the staged world and the card flashed past.
 *
 * Not a constant: the staged cell holds 3 NECTAR and tips at 3 POLLEN, but a player who tipped the
 * hive before the shoot step opened is shooting into the OTHER cell, which is empty and needs 8.
 * A tally and a coach line that still said 3 told that player the hive was tipping when it was not.
 */
function cellNeeds(world: World, a: Alliance): { pollen: number; need: number; tipping: boolean } {
  const hive = world.biobuzz?.hives[a];
  if (!hive) return { pollen: 0, need: TIP_POLLEN, tipping: false };
  const kind = new Map<number, ReturnType<typeof bbKindOf>>();
  for (const b of world.balls) kind.set(b.id, bbKindOf(b));
  const load = hiveLoad(hive.contents, (id) => kind.get(id) ?? 'pollen');
  return {
    pollen: load.pollen,
    need: BB_TIP_POLLEN[Math.min(load.nectar, BB_TIP_POLLEN.length - 1)],
    tipping: hive.tipping > 0 || hiveWillTip(load),
  };
}

/** how many POLLEN this robot is carrying. */
function heldPollen(world: World, r: RobotState): number {
  let n = 0;
  for (const b of world.balls) if (b.state.kind === 'held' && b.state.robot === r.id && bbKindOf(b) === 'pollen') n++;
  return n;
}

/** the loose POLLEN nearest the robot, as a marker; null when the floor has none. */
function nearestPollen(world: World, r: RobotState): TutorialTarget | null {
  let best: Artifact | null = null;
  let bestD = Infinity;
  for (const b of world.balls) {
    if (b.state.kind !== 'ground' || bbKindOf(b) !== 'pollen') continue;
    const d = hyp(b.pos.x - r.pos.x, b.pos.y - r.pos.y);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best ? { kind: 'spot', x: best.pos.x, y: best.pos.y, r: 5, label: 'Pollen' } : null;
}

const zone = (rect: { x0: number; y0: number; x1: number; y1: number }, label: string): TutorialTarget => ({
  kind: 'zone',
  x0: rect.x0,
  y0: rect.y0,
  x1: rect.x1,
  y1: rect.y1,
  label,
});

/** the intake line: a hold, or nothing to hold when Auto-intake runs it. */
function intakeHint(c: TutorialHintCtx, lead: string): Hint {
  return c.autoIntake ? [`${lead}. Your intake runs by itself.`] : say`${lead} ${withHeld(c, 'intake', 'intake')}.`;
}

/**
 * EMPTY the hopper on a staged world (so the collect step counts from zero), and lay the pollen in a row on
 * open tiles straight ahead of the first marker, not in the garden.
 *
 * In the garden they sat where the garden step parks the robot, so with Auto-intake on the
 * collect step was done on its first tick (measured by the TUTORIAL lane).
 */
function openHopper(w: World, id: number): void {
  const r = me(w, id);
  if (r) freeHopper(w, r, bbHopperCap(r.spec), (k) => own(r, POLLEN_ROW.x, POLLEN_ROW.y + k * POLLEN_ROW.dy));
}

/**
 * The collect step's pollen, canonical (BLUE frame): a line straight on from the first marker.
 *
 * ALONG the approach, not across it: a mecanum robot strafing into a row laid sideways pushed the
 * pollen along the floor instead of collecting it (TUTORIAL lane, 2D: 2 of 3, then a 118 s chase).
 */
const POLLEN_ROW = { x: 40, y: 30, dy: 6 };

/** CAN THIS BUILD TAKE A POLLEN OUT OF A FLOWER WITH ITS OWN INTAKE? Side rollers reach the
 *  opening as built (`bbFlowerReachOf`). A ramp reaches it only once deployed, which is a second
 *  control, and a ground intake never does, so neither is asked. Nothing is lent: the first
 *  version gave a ground-intake build side rollers for the lesson, and players left believing
 *  their own robot could do it. */
function canRetrieve(spec: RobotSpec): boolean {
  return !canPlaceNectar(spec) && bbIntakeKindOf(spec) === 'siderollers';
}

const steps: TutorialStep[] = [
  // ── 1. DRIVE ────────────────────────────────────────────────────────────────
  // Staged in the middle of the alliance's own half, facing its GARDEN. The first goal is a
  // marker two tiles straight ahead, so the first thing learned is which control is forward.
  {
    id: 'drive',
    title: 'Drive to the marker',
    touchCue: 'sticks',
    hint: (c) => say`${driveHint(c)}.`,
    why: 'That is driving. Next, pick up pollen.',
    stage: (w, id) => {
      place(w, id, 40, -10, Math.PI / 2);
      openHopper(w, id);
    },
    target: (w, id) => {
      const r = me(w, id);
      if (!r) return null;
      const p = own(r, FIRST_SPOT.x, FIRST_SPOT.y);
      return { kind: 'spot', x: p.x, y: p.y, r: 9, label: 'Drive here' };
    },
    done: (w, id) => {
      const r = me(w, id);
      if (!r) return false;
      const p = own(r, FIRST_SPOT.x, FIRST_SPOT.y);
      return hyp(r.pos.x - p.x, r.pos.y - p.y) < 9;
    },
    nudgeS: 40,
  },

  // ── 2. COLLECT ──────────────────────────────────────────────────────────────
  // Three, with a tally: the first version asked for one, staged eight inches away, and it was
  // over in a third of a second.
  {
    id: 'capture',
    title: 'Pick up 3 pollen',
    touchCue: 'intake',
    continues: true,
    hint: (c) => intakeHint(c, 'Drive over the yellow balls'),
    why: 'Pollen is what you score with.',
    stage: (w, id) => {
      place(w, id, FIRST_SPOT.x, FIRST_SPOT.y, Math.PI / 2);
      openHopper(w, id);
    },
    target: (w, id) => {
      const r = me(w, id);
      return r ? nearestPollen(w, r) : null;
    },
    // HELD POLLEN, counted from an empty hopper (`openHopper`), so the tally is what the player
    // picked up. "Hopper full" read 2 / 3 after three pickups for anyone who had fired one first.
    progress: (w, id) => {
      const r = me(w, id);
      const need = r ? Math.min(COLLECT_N, bbHopperCap(r.spec)) : COLLECT_N;
      return { have: r ? Math.min(need, heldPollen(w, r)) : 0, need };
    },
    done: (w, id) => {
      const r = me(w, id);
      return !!r && heldPollen(w, r) >= Math.min(COLLECT_N, bbHopperCap(r.spec));
    },
  },

  // ── 3. THE GARDEN ───────────────────────────────────────────────────────────
  // After the pollen, not before it: the field stages four pollen IN the garden, and a robot with
  // Auto-intake that reached them first had finished the collect step before it was shown.
  {
    id: 'garden',
    title: 'Drive into your garden',
    continues: true,
    hint: () => ['Follow the marker to the corner.'],
    why: 'Anything left in your garden scores 1.',
    stage: (w, id) => {
      place(w, id, 30, 44, Math.PI / 2);
    },
    target: (w, id) => {
      const r = me(w, id);
      return r ? zone(BB_GARDEN[r.alliance], 'Garden') : null;
    },
    done: (w, id) => {
      const r = me(w, id);
      return !!r && robotIntersectsRect(r, BB_GARDEN[r.alliance]);
    },
    settleS: 0.25,
  },

  // ── 4. SCORE, UNTIL IT TIPS ─────────────────────────────────────────────────
  // The CELL is left as the field stages it (3 NECTAR), so three POLLEN tip it. The player lands
  // all three: the first version put two in for them and called the third a tip.
  {
    id: 'shoot',
    title: 'Shoot pollen into your hive',
    touchCue: 'shoot',
    continues: true,
    hint: (c) => say`Stop on the marker and ${holdControl(c, 'fire', 'fire')}. The turret aims for you.`,
    why: 'A tip scores 20. Each pollen left in the hive scores 2.',
    stage: (w, id) => place(w, id, 50, 52, Math.PI),
    target: (w, id) => {
      const r = me(w, id);
      if (!r) return null;
      // dry, but the cell already holds enough to tip: the hive takes 2-4 s to go over, and sending
      // the player off for more pollen in that time is wrong
      if (heldPollen(w, r) === 0 && !cellNeeds(w, r.alliance).tipping) return nearestPollen(w, r);
      const p = standSpot(w, r);
      return { kind: 'spot', x: p.x, y: p.y, r: 11, label: 'Shoot from here' };
    },
    // A TIP SINCE THIS STEP OPENED, not a tip ever: the five steps share one world, and a player who
    // tipped the hive during the collect step found this one done before its card was shown.
    baseline: (w, id) => {
      const r = me(w, id);
      return r ? (w.biobuzz?.hives[r.alliance].tips ?? 0) : 0;
    },
    progressKeeps: true,
    progress: (w, id, base = 0) => {
      const r = me(w, id);
      if (!r) return { have: 0, need: TIP_POLLEN };
      const tipped = (w.biobuzz?.hives[r.alliance].tips ?? 0) > base;
      // once it has gone over, the cell is the other one: the tally is simply full
      if (tipped) return { have: TIP_POLLEN, need: TIP_POLLEN };
      const cell = cellNeeds(w, r.alliance);
      return { have: Math.min(cell.need, cell.pollen), need: Math.max(1, cell.need) };
    },
    coach: (w, id, c) => {
      const r = me(w, id);
      if (!r) return null;
      if (cellNeeds(w, r.alliance).tipping) return ['Wait for it. The hive is tipping.'];
      if (heldPollen(w, r) === 0) return intakeHint(c, 'Out of pollen. Drive over more');
      const p = standSpot(w, r);
      if (hyp(r.pos.x - p.x, r.pos.y - p.y) > 26) return ['Drive to the marker first. Your hive is open on that side.'];
      return null;
    },
    done: (w, id, base = 0) => {
      const r = me(w, id);
      return !!r && (w.biobuzz?.hives[r.alliance].tips ?? 0) > base;
    },
    nudgeS: 75,
  },

  // ── 5. PARK ─────────────────────────────────────────────────────────────────
  // PARK is "at least partially in the LOADING ZONE", its OWN one (Table 10-2, Fig 10-7): 5 at
  // the end of AUTO and 5 again at the end of the MATCH.
  {
    id: 'park',
    title: 'Park in your loading zone',
    continues: true,
    hint: () => ['Drive any part of your robot onto the marked zone.'],
    why: 'Parked when the match ends scores 5.',
    stage: (w, id) => place(w, id, 28, -35, 0),
    target: (w, id) => {
      const r = me(w, id);
      return r ? zone(BB_LZ[r.alliance], 'Loading zone') : null;
    },
    done: (w, id) => {
      const r = me(w, id);
      return !!r && bbParkedNow(r);
    },
    settleS: 0.4,
  },

  // ── 6a. PLACE A NECTAR (Box Tube builds) ────────────────────────────────────
  // `placeInFlower` refuses at its first line without a Box Tube, so this step is only OFFERED
  // to a build that has one. Its own world: the robot is handed a NECTAR, which is staging.
  {
    id: 'nectar',
    title: 'Place a nectar in a flower',
    touchCue: 'nectar',
    applies: canPlaceNectar,
    hint: (c) => say`Drive up to the flower and press ${control(c, 'bbPlaceNectar', 'bbPlaceNectar')}.`,
    why: 'Your nectar at the bottom of a flower scores 5. Flowers open in the last minute.',
    stage: (w, id) => {
      const r = me(w, id);
      if (!r) return;
      stageAtFlower(w, id, bbPlacePointLocal(r.spec) ?? { x: bbFootprint(r.spec).front, y: 0 }, 14);
      giveNectar(w, r);
      bbIndexElements(w);
    },
    target: (w, id) => {
      const r = me(w, id);
      if (!r) return null;
      const p = own(r, FLOWER.x, FLOWER.y);
      return { kind: 'spot', x: p.x, y: p.y, r: 7, label: 'Flower' };
    },
    done: (w, id) => {
      const r = me(w, id);
      return !!r && nectarPlaced(w, r.alliance);
    },
  },

  // ── 6b. TAKE A POLLEN OUT OF A FLOWER (side-roller builds without a Box Tube) ─
  // G418.B: a ROBOT may only remove POLLEN from the BOTTOM of a FLOWER, through the retrieval
  // opening at the foot.
  {
    id: 'retrieve',
    title: 'Take a pollen from a flower',
    touchCue: 'intake',
    applies: canRetrieve,
    hint: (c) => intakeHint(c, 'Drive a side roller onto the opening at the flower’s foot'),
    why: 'Robots take pollen from the bottom of a flower, never the top.',
    stage: (w, id) => {
      const r = me(w, id);
      if (!r) return;
      stageAtFlower(w, id, mouthPoint(r.spec), 8, mouthNormal(r.spec));
      freeHopper(w, r, 1);
    },
    target: (w, id) => {
      const r = me(w, id);
      if (!r) return null;
      const p = own(r, FLOWER.x, FLOWER.y);
      return { kind: 'spot', x: p.x, y: p.y, r: 7, label: 'Flower' };
    },
    done: (w) => flowerCount(w) < BB_FLOWER_POLLEN,
  },
];

export const BIOBUZZ_TUTORIAL: TutorialSpec = {
  game: 'biobuzz',
  steps,
  recap: [
    'Pollen in your hive: 2 each',
    'Tip the hive: 20',
    'Parked at the end: 5',
    'Your nectar at the bottom of a flower: 5',
  ],
};
