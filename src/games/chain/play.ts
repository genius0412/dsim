import { slewLimitedTurret, tuneOf, turretStopTurn } from '../../sim/sandbox';
import { fixedAimTurn } from '../../sim/aimTurn';
import type { Alliance, Artifact, RobotCommand, RobotState, Vec2, World } from '../../types';
import * as C from '../../config';
import { clamp, datan2, dcos, dsin, hyp, nextRandom, rot, wrapAngle } from '../../math';
import { robotExtents, robotIntersectsRect } from '../../sim/physics';
import { polyFeature } from '../../sim/imported';
import { autoOnly, clockExpired } from '../../sim/match';
import { chainImportLaunchLine, chainImportLaunchZ } from './importMech';
import {
  CHAIN_ACCEL_DEPTH,
  CHAIN_ACCEL_HALF_Y,
  CHAIN_PTS,
  CHAIN_EJECT_SPEED,
  CHAIN_EJECT_SPREAD,
  CHAIN_EJECT_VZ,
  CHAIN_FIRE_INTERVAL,
  CHAIN_TWIN_FIRE_MULT,
  CHAIN_TWIN_BARREL_OFFSET,
  CHAIN_HALF_X,
  CHAIN_HALF_Y,
  chainHopperCap,
  chainCatalystGeom,
  CHAIN_CATALYST_OD,
  CHAIN_WALL_H,
  CHAIN_WALL_RESTITUTION,
  CHAIN_NET_RESTITUTION,
  CHAIN_NET_VZ_KEEP,
  CHAIN_RING_SLIDE_MIN,
  CHAIN_FLING_SPEED_VAR,
  CHAIN_FLING_VZ,
  CHAIN_FLING_SPREAD,
  CHAIN_FLING_FRICTION,
  chainCatapultRange,
  chainCatapultYaw,
  catapultSpeedFor,
  catapultCycleFor,
  CHAIN_DEFAULT_SCORE_MODE,
  CHAIN_TURRET_SLEW,
  CHAIN_AIM_TOL,
  CHAIN_AIM_GAIN,
  CHAIN_LAUNCH_LINE_FRAC,
  CHAIN_LAUNCH_Z0,
  CHAIN_LAUNCH_T_MAX,
  CHAIN_DRUM_INTERVAL,
  CHAIN_DRUM_JITTER,
  CHAIN_DRUM_SPEED,
  CHAIN_DUMP_RANGE,
  CHAIN_DUMP_INTERVAL,
  CHAIN_DUMP_SPEED,
  CHAIN_DUMP_SIDE_VAR,
  CHAIN_FUNNEL_S,
  CHAIN_FUNNEL_MIN,
  CHAIN_GOAL_REST,
  CHAIN_GOAL_FRICTION,
  CHAIN_FUNNEL_DRIFT_ACC,
  CHAIN_LAUNCHER_MARGIN,
  CHAIN_THROWBACK_SPEED,
  CHAIN_THROWBACK_SPREAD,
  CHAIN_PARTICLE_R,
  CHAIN_PARTICLE_SIM,
  CHAIN_PART_FRICTION,
  CHAIN_PART_REST_SPEED,
  CHAIN_PART_SEP_ITERS,
  CHAIN_PART_WALL_REST,
  CHAIN_SHOT_SPEED,
  CHAIN_ENDGAME_S,
  CHAIN_PRELAUNCH_PER_TICK,
  CHAIN_PRELAUNCH_SPEED,
  CHAIN_PRELAUNCH_VZ,
  CHAIN_DEFAULT_CATALYST,
  CHAIN_RAIL_RATE,
} from './config';
import {
  accelMultiplier,
  accelSide,
  catalystCanReach,
  catalystDist,
  catalystGrabReach,
  catalystMouth,
  catalystRailTarget,
  catalystTrackTarget,
  chainIntakeMouths,
  mouthContains,
  type ChainIntakeMouth,
  hookPos,
  labAreas,
  onRingStand,
  CHAIN_HOOKS_PER_GOAL,
  type ChainState,
} from './state';
import { EDGE_ANGLE, EDGE_DIR, EDGE_PERP, edgeGeom, shooterEdgeOf, turretLocal } from './mounts';

/**
 * Chain Reaction gameplay step (called from `chainStep` after the robots move).
 *
 * Particles: bespoke integrator + a spatial-hash SEPARATION pass so they never
 * overlap (scales to 300). Shooter: launch held particles into the alliance
 * ACCELERATOR; a scored particle visibly flies INTO the accelerator, is counted,
 * then the auto-score system EJECTS it back onto the field (same ball — count stays
 * conserved at 300). Catalysts: a BUTTON picks up a nearby ring / places a carried
 * ring on a hook. Endgame park/ascend. Deterministic (commands + world.rngState).
 */
export function updateChain(
  world: World,
  dt: number,
  cmds: Map<number, RobotCommand>,
  enabled: boolean,
): void {
  const chain = world.chain!;
  const r2 = CHAIN_PARTICLE_R;

  const rand = (): number => {
    const n = nextRandom(world.rngState);
    world.rngState = n.state;
    return n.value;
  };

  // FLUNG catalysts: a real ballistic arc, then a ground slide to rest. Never a teleport to
  // a landing spot — the landing emerges from the throw, which is exactly why it is imprecise.
  for (const c of chain.catalysts) {
    if (c.carriedBy !== null || c.hook) continue;
    if (c.z <= 0 && c.vel.x === 0 && c.vel.y === 0) continue; // at rest, nothing to do
    c.pos.x += c.vel.x * dt;
    c.pos.y += c.vel.y * dt;
    if (c.z > 0) {
      c.z += c.vz * dt;
      c.vz -= C.GRAVITY * dt;
      if (c.z <= 0) {
        c.z = 0;
        c.vz = 0;
      }
    } else {
      const sp = hyp(c.vel.x, c.vel.y);
      const next = Math.max(0, sp - CHAIN_FLING_FRICTION * dt);
      c.vel = next <= 0.01 ? { x: 0, y: 0 } : { x: (c.vel.x / sp) * next, y: (c.vel.y / sp) * next };
    }
    // PERIMETER: rigid wall below CHAIN_WALL_H, NETTING above it. Nothing ever leaves play —
    // a high throw hits the net and drops back in. The net is slack, so it soaks up most of
    // the energy (and most of the ring's climb) where the wall gives a real rebound; a wild
    // long throw therefore ends up dead against the perimeter rather than escaping.
    const limX = CHAIN_HALF_X - CHAIN_CATALYST_OD / 2;
    const limY = CHAIN_HALF_Y - CHAIN_CATALYST_OD / 2;
    const hitNet = c.z > CHAIN_WALL_H;
    const rest = hitNet ? CHAIN_NET_RESTITUTION : CHAIN_WALL_RESTITUTION;
    let hit = false;
    if (Math.abs(c.pos.x) > limX) {
      c.pos.x = Math.sign(c.pos.x) * limX;
      c.vel.x = -c.vel.x * rest;
      hit = true;
    }
    if (Math.abs(c.pos.y) > limY) {
      c.pos.y = Math.sign(c.pos.y) * limY;
      c.vel.y = -c.vel.y * rest;
      hit = true;
    }
    // caught by the net: it stops climbing and drops rather than sailing on
    if (hit && hitNet && c.vz > 0) c.vz *= CHAIN_NET_VZ_KEEP;
  }

  // A ring that comes down ON a robot must not perch there. Once it is at floor level and
  // inside a robot's footprint, push it out along the shallowest axis and let it SLIDE off
  // with friction, so it ends up on the tiles beside the robot instead of riding around on
  // the chassis (where nothing could ever pick it up). Runs for every loose ring, not just
  // flung ones — a robot can also simply drive onto a ring lying on the floor.
  for (const c of chain.catalysts) {
    if (c.carriedBy !== null || c.hook || c.z > 0.5) continue;
    for (const rob of world.robots) {
      const e = robotExtents(rob);
      const rel = rot({ x: c.pos.x - rob.pos.x, y: c.pos.y - rob.pos.y }, -rob.heading);
      const rr = CHAIN_CATALYST_OD / 2;
      if (rob.spec.imported) {
        // an IMPORT: off its hull, along the hull's own nearest-feature normal
        const f = polyFeature(rob.spec.imported.hull, rel);
        if (f.depth <= -rr) continue;
        const push = rot({ x: f.nx, y: f.ny }, rob.heading);
        c.pos.x += push.x * 0.9;
        c.pos.y += push.y * 0.9;
        const shove = Math.max(CHAIN_RING_SLIDE_MIN, hyp(rob.vel.x, rob.vel.y) * 0.25);
        c.vel = { x: push.x * shove, y: push.y * shove };
        break;
      }
      if (rel.x > e.front + rr || rel.x < -e.rear - rr || Math.abs(rel.y) > e.half + rr) continue;
      // shallowest way out (robot-local), then convert back to the world
      const penFwd = e.front + rr - rel.x;
      const penBack = rel.x + e.rear + rr;
      const penSide = e.half + rr - Math.abs(rel.y);
      let nx = 0;
      let ny = 0;
      if (Math.min(penFwd, penBack) < penSide) nx = penFwd < penBack ? 1 : -1;
      else ny = rel.y >= 0 ? 1 : -1;
      const push = rot({ x: nx, y: ny }, rob.heading);
      c.pos.x += push.x * 0.9;
      c.pos.y += push.y * 0.9;
      // give it a nudge so it slides clear and settles under CHAIN_FLING_FRICTION rather
      // than teleporting out — the ring visibly rolls off the side of the robot
      const shove = Math.max(CHAIN_RING_SLIDE_MIN, hyp(rob.vel.x, rob.vel.y) * 0.25);
      c.vel = { x: push.x * shove, y: push.y * shove };
      break;
    }
  }

  // carried catalysts ride their robot
  for (const c of chain.catalysts) {
    if (c.carriedBy === null) continue;
    const rob = world.robots.find((x) => x.id === c.carriedBy);
    if (!rob) {
      c.carriedBy = null;
      continue;
    }
    c.pos = catalystMouth(rob); // the ring rides in the claw, not at the chassis centre
  }

  // ── robots: aim, fire/dump, catalyst button ────────────────────────────────
  for (const r of world.robots) {
    if (r.passive) continue; // inert dummy: no turret slew / fire / catalyst work
    const mouth = { x: accelSide(r.alliance) * CHAIN_HALF_X, y: 0 };
    const cmd = cmds.get(r.id);
    const wantsFire = enabled && (r.autoFire || (cmd?.fire ?? false));
    const mode = r.spec.scoreMode ?? CHAIN_DEFAULT_SCORE_MODE;
    const distMouth = hyp(mouth.x - r.pos.x, mouth.y - r.pos.y);

    if (mode === 'turret' || mode === 'twinturret') {
      // TURRET single-shooter: auto-aim + index ONE particle per cadence, from ANY range.
      // SHOOTING ON THE MOVE: the turret leads (aims where muzzle + inherited chassis velocity
      // heads at the mouth), BUT it SLEWS toward that solution at a finite rate — it can't snap.
      // Driving steadily, it tracks perfectly; a SUDDEN velocity change (a robot shoves it) makes
      // the lead solution jump faster than the turret can follow, so shots fired mid-correction
      // fly along the STALE heading and miss. The launch reads r.turretHeading (physical).
      // solved FROM the turret's own position (see turretOrigin), not the chassis centre
      const desiredTurret = leadDir(turretOrigin(r), mouth, CHAIN_SHOT_SPEED, r.vel);
      const tunedSlew = tuneOf(r.spec)?.turretSlew;
      const maxStep = (tunedSlew !== undefined ? (tunedSlew * Math.PI) / 180 : CHAIN_TURRET_SLEW) * dt;
      r.turretHeading = r.spec.sandbox?.turret
        ? slewLimitedTurret(r.spec, r.heading, r.turretHeading, desiredTurret, maxStep)
        : slewAngle(r.turretHeading, desiredTurret, maxStep);
      // a sandbox turret resting on its stop is not on the goal, and may never be
      const onGoal = !r.spec.sandbox?.turret || Math.abs(wrapAngle(desiredTurret - r.turretHeading)) <= CHAIN_AIM_TOL;
      if (wantsFire && onGoal && r.hopper.length > 0 && world.time >= r.fireReadyAt) {
        const twin = mode === 'twinturret';
        r.hopper.shift();
        // TWIN: alternate the two muzzles. `twinBarrel` flips every shot, so the stream
        // visibly leaves from both barrels rather than one point — and it is plain state,
        // so snapshots/replays reproduce which barrel fired.
        const lat = twin ? (r.twinBarrel ? CHAIN_TWIN_BARREL_OFFSET : -CHAIN_TWIN_BARREL_OFFSET) : 0;
        if (twin) r.twinBarrel = !r.twinBarrel;
        launchToAccel(world, chain, r, mouth, CHAIN_SHOT_SPEED, 0, lat);
        // ACCUMULATE the interval (don't re-anchor to world.time) so the sub-tick remainder
        // carries and the cadence averages EXACTLY its nominal rate; clamp forward when the
        // hopper has been idle so a resumed burst can't catch up on accumulated debt.
        // A twin divides the interval by CHAIN_TWIN_FIRE_MULT — two barrels, one indexer.
        // an import's practice tuning names the time between shots, both barrels together
        const tunedShot = tuneOf(r.spec)?.shotInterval;
        r.fireReadyAt += tunedShot !== undefined ? tunedShot : twin ? CHAIN_FIRE_INTERVAL / CHAIN_TWIN_FIRE_MULT : CHAIN_FIRE_INTERVAL;
        if (r.fireReadyAt < world.time) r.fireReadyAt = world.time;
        r.lastFireAt = world.time;
      }
    } else {
      // TURRETLESS (drum / dumper): no turret — the barrel is the chassis, so the robot
      // AIMS BY TURNING to face the goal (the fire button steers it, see chainAimAssist in
      // step.ts) and fires a PARALLEL LINE of particles across its width. Only fires once
      // ALIGNED; drum from any range, dumper only within its (generous) stand-off range.
      r.turretHeading = r.heading;
      const aligned = Math.abs(wrapAngle(chainGoalAimHeading(r) - r.heading)) <= CHAIN_AIM_TOL;
      const inRange = mode === 'drum' ? true : distMouth <= CHAIN_DUMP_RANGE;
      if (wantsFire && aligned && inRange && r.hopper.length > 0 && world.time >= r.fireReadyAt) {
        if (mode === 'drum') {
          // flywheel drum: stream ONE particle at a time from a RANDOM lateral position across
          // the full-width rollers (never a uniform line), at a naturally JITTERED cadence.
          // Uniform launch SPEED — only the position + timing vary, so the pattern flows.
          r.hopper.shift();
          launchAt(world, chain, r, rand() - 0.5, CHAIN_DRUM_SPEED, 0);
          // SYMMETRIC jitter around the nominal interval ⇒ the drum AVERAGES ~24 balls/s while the
          // cadence varies naturally (never a rigid uniform stream).
          r.fireReadyAt = world.time + CHAIN_DRUM_INTERVAL * (1 - CHAIN_DRUM_JITTER + rand() * 2 * CHAIN_DRUM_JITTER);
        } else {
          // catapult: fling the WHOLE hopper at once, side-to-side velocity variance
          const n = r.hopper.length;
          r.hopper.length = 0;
          launchLine(world, chain, r, n, CHAIN_DUMP_SPEED, CHAIN_DUMP_SIDE_VAR);
          const reload = tuneOf(r.spec)?.reload;
          r.fireReadyAt = world.time + (reload !== undefined ? reload : CHAIN_DUMP_INTERVAL);
        }
        r.lastFireAt = world.time;
      }
    }

    /**
     * RAIL CARRIAGE TRAVERSE. A rail catalyst's claw is not bolted in one spot — the
     * carriage runs along the mounted side to put the claw where the work is, which is the
     * entire reason to build one instead of a fixed turret. It tracks whatever the claw is
     * working at (a carried ring stows it centred) and moves at a FINITE rate, so it reads
     * as a machine repositioning rather than the claw appearing wherever it is needed.
     *
     * `catalystRail` is plain state on the robot, so snapshots and replays carry it and the
     * renderer draws the carriage exactly where the sim put it.
     */
    if ((r.spec.catalystType ?? CHAIN_DEFAULT_CATALYST) === 'rail') {
      // `catalystTrackTarget` already knows whether this robot is carrying (it tracks empty
      // HOOKS when it is, rings when it is not) and answers null when there is nothing worth
      // tracking, which stows the carriage centred. It used to be stowed here whenever the
      // robot was carrying — refusing to traverse at exactly the moment a placement needed it.
      const want = catalystRailTarget(r, catalystTrackTarget(r, world));
      const step = CHAIN_RAIL_RATE * dt;
      // `?? 0` is the centred carriage: the field is optional on `RobotState` (it is CR
      // hardware) and absent reads as 0 everywhere, including an old snapshot's robot.
      const at = r.catalystRail ?? 0;
      const d = want - at;
      r.catalystRail = Math.abs(d) <= step ? want : at + Math.sign(d) * step;
    }

    // catalyst pick-up / place-down — EDGE-triggered (acts once per press) AND rate-limited
    // by the mechanism's CYCLE time: an arm has to extend and retract, a catapult has to
    // re-cock, a rail turret just indexes. That cooldown is what stops the reach-heavy
    // archetypes from also being the fastest.
    const held = chain.catalystHeld[r.id] ?? false;
    const now = enabled && (cmd?.catalyst ?? false);
    const ready = world.time >= (chain.catalystReadyAt[r.id] ?? 0);
    if (now && !held && ready) {
      chain.catalystReadyAt[r.id] = world.time + chainCatalystGeom(r.spec).cycle;
      catalystAction(world, chain, r);
    }
    chain.catalystHeld[r.id] = now;
    // CATAPULT THROW — its own button, its own edge, sharing the one mechanism cooldown
    // (you cannot claw and throw in the same instant; it is one mechanism).
    const fHeld = chain.flingHeld[r.id] ?? false;
    const fNow = enabled && (cmd?.fling ?? false);
    // READ THE COOLDOWN AGAIN. `ready` was sampled before the pick-up branch above, which
    // sets `catalystReadyAt` when it fires — so pressing both bits on one tick used a stale
    // `true` here and threw the ring the claw had just closed on, in the same update. One
    // mechanism, one cooldown: it has to be the CURRENT one.
    const fReady = world.time >= (chain.catalystReadyAt[r.id] ?? 0);
    if (fNow && !fHeld && fReady) flingCatalyst(world, chain, r, rand);
    chain.flingHeld[r.id] = fNow;
  }

  // ── flight particles: fly at the goal → score + FUNNEL down → wall-side launcher
  //    flings them back out; a MISS is thrown back into the field by a human ──────
  // pre-match: the goal launchers fling STAGED particles onto the field to randomize it
  prematchRandomize(world, chain, rand);

  const survivors: Artifact[] = [];
  for (const b of world.balls) {
    if (b.state.kind !== 'flight') {
      survivors.push(b);
      continue;
    }
    const st = b.state;
    if (st.staged) {
      survivors.push(b); // held inside the goal until the launcher ejects it
      continue;
    }
    const a = st.target;
    const side = accelSide(a);
    const wall = side * CHAIN_HALF_X;

    if (!st.scored) {
      // ballistic flight toward the goal
      b.pos.x += b.vel.x * dt;
      b.pos.y += b.vel.y * dt;
      b.z += b.vz * dt;
      b.vz -= C.GRAVITY * dt;
      const beyond = side < 0 ? b.pos.x <= wall : b.pos.x >= wall;
      if (beyond && Math.abs(b.pos.y) <= CHAIN_ACCEL_HALF_Y) {
        // ENTERED the tall opening → score. It KEEPS its momentum and bounces around inside
        // the goal box (below) before the wall-side launcher flings it back out.
        chain.scored[a]++;
        chain.particlePoints[a] += accelMultiplier(chain, a);
        st.scored = true;
        st.funnelT = CHAIN_FUNNEL_S;
        survivors.push(b);
      } else if (beyond) {
        // missed the opening (hit the perimeter wall) → a human throws it back in
        survivors.push(throwBack(b, side, rand));
      } else if (b.z <= 0) {
        survivors.push(landed(b, { x: b.pos.x, y: b.pos.y })); // fell short, into the field
      } else {
        survivors.push(b);
      }
      continue;
    }

    // SCORED. Bounce/jumble around inside the goal box (real containment + restitution),
    // funnel toward the wall-side launcher, then get flung back onto the field.
    if ((st.funnelT ?? 0) > 0) {
      st.funnelT = (st.funnelT ?? 0) - dt;
      b.pos.x += b.vel.x * dt;
      b.pos.y += b.vel.y * dt;
      b.z += b.vz * dt;
      b.vz -= C.GRAVITY * dt;
      // floor bounce
      if (b.z <= 0) {
        b.z = 0;
        if (b.vz < 0) b.vz = -b.vz * CHAIN_GOAL_REST;
        if (Math.abs(b.vz) < 12) b.vz = 0;
      }
      // back wall of the goal box (the outer face)
      const backWall = side * (CHAIN_HALF_X + CHAIN_ACCEL_DEPTH);
      if (side * b.pos.x > side * backWall - CHAIN_PARTICLE_R) {
        b.pos.x = backWall - side * CHAIN_PARTICLE_R;
        if (side * b.vel.x > 0) b.vel.x = -b.vel.x * CHAIN_GOAL_REST;
      }
      // side walls (goal width in y)
      if (b.pos.y > CHAIN_ACCEL_HALF_Y - CHAIN_PARTICLE_R) {
        b.pos.y = CHAIN_ACCEL_HALF_Y - CHAIN_PARTICLE_R;
        b.vel.y = -Math.abs(b.vel.y) * CHAIN_GOAL_REST;
      } else if (b.pos.y < -CHAIN_ACCEL_HALF_Y + CHAIN_PARTICLE_R) {
        b.pos.y = -CHAIN_ACCEL_HALF_Y + CHAIN_PARTICLE_R;
        b.vel.y = Math.abs(b.vel.y) * CHAIN_GOAL_REST;
      }
      // horizontal friction (jumble settles) + a drift toward the wall-side launcher
      const sp = hyp(b.vel.x, b.vel.y);
      if (sp > 0) {
        const ns = Math.max(0, sp - CHAIN_GOAL_FRICTION * dt);
        b.vel.x *= ns / sp;
        b.vel.y *= ns / sp;
      }
      b.vel.x -= side * CHAIN_FUNNEL_DRIFT_ACC * dt;
      // funneled back to the wall-side launcher (near the wall, drifting fieldward) after at
      // least the min dwell — OR the max dwell expired → FLING it back onto the field
      const elapsed = CHAIN_FUNNEL_S - (st.funnelT ?? 0);
      const atLauncher = side * (b.pos.x - wall) <= CHAIN_LAUNCHER_MARGIN && side * b.vel.x < 0;
      if ((atLauncher && elapsed > CHAIN_FUNNEL_MIN) || (st.funnelT ?? 0) <= 0) {
        st.funnelT = 0;
        const spd = CHAIN_EJECT_SPEED * (0.8 + rand() * 0.5);
        b.pos.x = wall - side * CHAIN_PARTICLE_R;
        b.vel.x = -side * spd;
        b.vel.y = (rand() - 0.5) * CHAIN_EJECT_SPREAD;
        b.vz = CHAIN_EJECT_VZ * (0.8 + rand() * 0.5);
        b.z = Math.max(b.z, 5);
      }
      survivors.push(b);
    } else {
      // ejecting back onto the field — integrate + land as a ground particle
      b.pos.x += b.vel.x * dt;
      b.pos.y += b.vel.y * dt;
      b.z += b.vz * dt;
      b.vz -= C.GRAVITY * dt;
      if (b.z <= 0) survivors.push(landed(b, { x: b.pos.x, y: b.pos.y }));
      else survivors.push(b);
    }
  }
  world.balls = survivors;

  // ── ground particles: friction, integrate, robot plow/intake ───────────────
  const out: Artifact[] = [];
  const ground: Artifact[] = [];
  // everything `interact` needs from a robot, worked out ONCE per robot rather than once per
  // particle per robot (see `InteractFrame`)
  const frames = world.robots.map((rob) => interactFrame(rob, cmds.get(rob.id), enabled));
  for (const b of world.balls) {
    if (b.state.kind !== 'ground') {
      out.push(b);
      continue;
    }
    const sp = hyp(b.vel.x, b.vel.y);
    if (sp > 0) {
      const ns = sp - CHAIN_PART_FRICTION * dt;
      if (ns <= CHAIN_PART_REST_SPEED) {
        b.vel.x = 0;
        b.vel.y = 0;
      } else {
        b.vel.x *= ns / sp;
        b.vel.y *= ns / sp;
      }
    }
    b.pos.x += b.vel.x * dt;
    b.pos.y += b.vel.y * dt;

    let absorbed = false;
    for (let i = 0; i < world.robots.length; i++) {
      const rob = world.robots[i];
      if (interact(b, rob, frames[i]) === 'absorbed') {
        rob.hopper.push('green');
        rob.lastIntakeAt = world.time;
        absorbed = true;
        break;
      }
    }
    if (!absorbed) ground.push(b);
  }

  // never overlap: spatial-hash separation, then clamp inside the walls
  separateParticles(ground);
  const lim = CHAIN_HALF_X - r2;
  const limY = CHAIN_HALF_Y - r2;
  for (const b of ground) {
    if (b.pos.x > lim) {
      b.pos.x = lim;
      if (b.vel.x > 0) b.vel.x = -b.vel.x * CHAIN_PART_WALL_REST;
    } else if (b.pos.x < -lim) {
      b.pos.x = -lim;
      if (b.vel.x < 0) b.vel.x = -b.vel.x * CHAIN_PART_WALL_REST;
    }
    if (b.pos.y > limY) {
      b.pos.y = limY;
      if (b.vel.y > 0) b.vel.y = -b.vel.y * CHAIN_PART_WALL_REST;
    } else if (b.pos.y < -limY) {
      b.pos.y = -limY;
      if (b.vel.y < 0) b.vel.y = -b.vel.y * CHAIN_PART_WALL_REST;
    }
    out.push(b);
  }
  world.balls = out;

  // ── scoring + endgame ──────────────────────────────────────────────────────
  // AUTO DESCENT (manual: descend a Ring Stand in auto = 100 pt): a robot that STARTED
  // perched on a stand (armed at spawn) earns the descent ONCE when it comes down off
  // the stand during auto. Latched in `chain.descended` so it survives the per-tick total
  // recompute below. `descentArmed`/`descended` default to {} for an old-server snapshot.
  const descended = (chain.descended ??= {});
  const descentArmed = (chain.descentArmed ??= {});
  if (world.match.phase === 'auto') {
    for (const rob of world.robots) {
      if (descentArmed[rob.id] && !descended[rob.id] && !onRingStand(rob.pos)) {
        descended[rob.id] = true;
        world.events.push(`DESCENT +${CHAIN_PTS.ringStandDescend}`);
      }
    }
  }
  // LAB LEAVE (5 pt): judged once, on the last tick of AUTO, for a robot with no part of it in its Lab
  // Area. The whole rule is this block and the two `leftLab` reads (the total below, `rankFacts.ts`).
  if (C.simPatchAtLeast(world, 30) && world.match.phase === 'auto' && clockExpired(world.match.phaseTimeLeft - dt)) {
    for (const rob of world.robots) {
      if (labAreas(rob.alliance).some((lab) => robotIntersectsRect(rob, lab))) continue;
      (chain.leftLab ??= {})[rob.id] = true;
      world.events.push(`LEAVE +${CHAIN_PTS.labLeave}`);
    }
  }

  const isEndgame =
    (world.match.phase === 'post' && !autoOnly(world)) || // an auto-only run has no endgame: no PARK / ASCEND credit

    (world.match.phase === 'teleop' && world.match.phaseTimeLeft <= CHAIN_ENDGAME_S);
  for (const rob of world.robots) {
    chain.endgame[rob.id] = isEndgame ? endgameOf(rob) : 'none';
  }
  for (const a of ['red', 'blue'] as Alliance[]) {
    let eg = 0;
    for (const rob of world.robots) {
      if (rob.alliance !== a) continue;
      const st = chain.endgame[rob.id];
      eg += st === 'ascended' ? CHAIN_PTS.ringStandAscend : st === 'parked' ? CHAIN_PTS.labPark : 0;
      if (descended[rob.id]) eg += CHAIN_PTS.ringStandDescend; // auto descent (latched)
      if (chain.leftLab?.[rob.id]) eg += CHAIN_PTS.labLeave; // AUTO Lab leave (latched)
    }
    world.match.scores[a].total = chain.particlePoints[a] + eg + world.match.scores[a].foulPoints;
    world.goals[a].classifiedCount = chain.scored[a]; // surfaces in worldHash
  }
}

// ── helpers ───────────────────────────────────────────────────────────────────

/**
 * WHERE THE TURRET IS BOLTED, in world space. For a turreted archetype `shooterMount` is a
 * POSITION, not a facing (the turret aims itself), so this is the point the Particle is
 * actually born at — a back-mounted turret visibly shoots off the back of the robot, a
 * corner-mounted one off that corner. The pivot rotates with the chassis, so the local offset
 * is rotated into the world frame.
 *
 * The AIM solution and the LAUNCH both read this. Solving the lead from the chassis centre
 * while firing from an offset muzzle would leave a systematic miss that grows with how far
 * off-centre the turret is — the shot would be aimed from somewhere the ball never leaves.
 */
export function turretOrigin(r: RobotState): Vec2 {
  const off = rot(turretLocal(r.spec), r.heading);
  return { x: r.pos.x + off.x, y: r.pos.y + off.y };
}

/** launch one particle from robot `r` toward its accelerator `mouth` at a fixed
 * horizontal speed, with an optional lateral velocity (a dump fans several out). Aims
 * at the mouth center and solves the vertical velocity so the ballistic arc lands
 * mid-box at ANY distance (so a shot never falls short). Pushes a 'flight' ball. */
function launchToAccel(
  world: World,
  chain: ChainState,
  r: RobotState,
  mouth: { x: number; y: number },
  horizSpeed: number,
  latVel: number,
  /** lateral muzzle offset (in) from the turret centreline — the twin turret's two
   * barrels. Shifts where the Particle is BORN, not where it is aimed: both barrels
   * share the one aim solution, exactly as they share the one turret. */
  muzzleLat = 0,
): void {
  const o = turretOrigin(r);
  const px0 = o.x;
  const py0 = o.y;
  const distMouth = Math.max(1, hyp(mouth.x - px0, mouth.y - py0));
  // PHYSICAL launch: the ball leaves along the turret's ACTUAL heading (`r.turretHeading`, which
  // SLEWS toward the lead solution and lags a sudden velocity change — see the turret branch) plus
  // the inherited chassis velocity. It is NOT re-solved to guarantee a hit — if the turret is
  // mid-correction (e.g. just got shoved), muzzle·speed + velocity no longer points at the mouth
  // and the shot MISSES the opening (→ thrown back). Aim is a physical state, not a promise.
  const dir = { x: dcos(r.turretHeading), y: dsin(r.turretHeading) };
  const perp = { x: -dir.y, y: dir.x }; // lateral spread axis
  const netx = dir.x * horizSpeed + perp.x * latVel + r.vel.x;
  const nety = dir.y * horizSpeed + perp.y * latVel + r.vel.y;
  const netSpeed = Math.max(1, hyp(netx, nety));
  const z0 = r.spec.imported ? chainImportLaunchZ(r.spec, 8) : 8; // an IMPORT: its placed height
  const land = distMouth + CHAIN_ACCEL_DEPTH * 0.5; // arc timing: sized to the goal distance
  const t = land / netSpeed;
  const vz = 0.5 * C.GRAVITY * t - z0 / t; // solve z(t)=0 for the landing point
  world.balls.push({
    id: chain.nextBallId++,
    color: 'green',
    state: { kind: 'flight', target: r.alliance },
    // leaves from the barrel tip of the turret AT ITS MOUNT, offset across for a twin's
    // two muzzles
    pos: {
      x: px0 + dir.x * 4 + perp.x * muzzleLat,
      y: py0 + dir.y * 4 + perp.y * muzzleLat,
    },
    vel: { x: netx, y: nety },
    z: z0,
    vz,
  });
}

/** rotate `cur` toward `target` by at most `maxStep` radians (shortest way around). Used to
 * SLEW the turret so it can't instantly snap to a jumped aim solution. */
function slewAngle(cur: number, target: number, maxStep: number): number {
  const d = wrapAngle(target - cur);
  if (Math.abs(d) <= maxStep) return wrapAngle(target);
  return wrapAngle(cur + Math.sign(d) * maxStep);
}

/** The muzzle heading (radians) to hit stationary `target` with a projectile of speed `speed`
 * that ALSO inherits `vel` (the shooter's own velocity) — the classic projectile-lead solve:
 * pick the muzzle direction so muzzle·speed + vel points from the shooter straight at target. */
function leadDir(
  from: { x: number; y: number },
  target: { x: number; y: number },
  speed: number,
  vel: { x: number; y: number },
): number {
  const gx = target.x - from.x;
  const gy = target.y - from.y;
  const gd = Math.max(1e-6, hyp(gx, gy));
  const ghx = gx / gd;
  const ghy = gy / gd; // unit direction to the target
  const vg = vel.x * ghx + vel.y * ghy; // v · ĝ
  const v2 = vel.x * vel.x + vel.y * vel.y;
  const k = vg + Math.sqrt(Math.max(0, vg * vg - v2 + speed * speed)); // net speed along ĝ
  return datan2(k * ghy - vel.y, k * ghx - vel.x); // muzzle = (k·ĝ − v), normalized by speed
}

/**
 * The heading a turretless launcher should face to MAXIMIZE particles into the goal: aim the
 * launch-line center at the goal-opening CENTER from the robot's position (so an off-axis robot
 * turns DIAGONALLY toward the goal). SHOOTING ON THE MOVE: it LEADS by turning the whole CHASSIS
 * — `leadDir` returns the heading where the muzzle (chassis-forward) speed + the inherited
 * chassis velocity heads straight at the mouth, so a turretless robot can also stay accurate
 * while moving. The MOUNT then offsets the chassis heading so it is the SHOOTER'S EDGE that
 * ends up pointed at the goal: a REAR shooter turns its back to it (+π), a LEFT/RIGHT shooter
 * presents that flank (±π/2) — i.e. it drives PAST the goal sideways and fires broadside.
 */
export function chainGoalAimHeading(r: RobotState): number {
  const mouth = { x: accelSide(r.alliance) * CHAIN_HALF_X, y: 0 }; // opening center (±72, 0)
  const mode = r.spec.scoreMode ?? CHAIN_DEFAULT_SCORE_MODE;
  const speed = mode === 'dumper' ? CHAIN_DUMP_SPEED : CHAIN_DRUM_SPEED;
  const lead = leadDir(r.pos, mouth, speed, r.vel);
  // heading = the direction the MUZZLE must point, minus where the muzzle sits relative to
  // forward — so muzzle world angle (heading + EDGE_ANGLE) lands exactly on the lead solution.
  return wrapAngle(lead - EDGE_ANGLE[shooterEdgeOf(r.spec)]);
}

/**
 * TURRETLESS AIM ASSIST (drum / dumper). While the MANUAL fire button is held, steer the
 * whole robot to FACE the goal opening — the fire button turns the robot, THEN it shoots
 * (see the fire gate in updateChain). Returns a `rotate` command override, or null to leave
 * the player's rotation alone (turret, or auto-fire, which fires opportunistically without
 * hijacking the driver's heading). Called from `chainStep` BEFORE the drivetrain model.
 *
 * This is BUILT IN, not an option. `aimAssist` is forced on for every robot in both games
 * (`coerceAssists` in sim/spawn.ts), so the `!r.aimAssist` early-out below is unreachable
 * through any configuration — it stays, and stays tested (the smoke check sets the flag on
 * the spawned robot), for if the toggle ever comes back. What it would mean: the fire button
 * no longer hijacks the heading and the driver lines the shot up by hand, with the fire gate
 * still requiring the mounted edge within `CHAIN_AIM_TOL` so a manual shot has to be aimed.
 * A CR TURRET ignores the flag entirely — it always tracks, because there is no manual turret
 * control to fall back on and gating it would leave that archetype unable to aim at all.
 */
export function chainAimAssist(r: RobotState, cmd: RobotCommand | undefined, enabled: boolean): number | null {
  const mode = r.spec.scoreMode ?? CHAIN_DEFAULT_SCORE_MODE;
  const turret = mode !== 'drum' && mode !== 'dumper';
  if (turret && !r.spec.sandbox?.turret) return null;
  if (!r.aimAssist) return null; // manual aiming: the driver turns the robot themselves
  if (!enabled || !(cmd?.fire ?? false)) return null; // only the manual button steers
  if (turret) {
    // a sandbox turret with stops, and the goal is past one
    const past = turretStopTurn(r.spec, r.heading, leadDir(turretOrigin(r), { x: accelSide(r.alliance) * CHAIN_HALF_X, y: 0 }, CHAIN_SHOT_SPEED, r.vel));
    return past === 0 ? null : fixedAimTurn(r, past);
  }
  const err = wrapAngle(chainGoalAimHeading(r) - r.heading);
  return clamp(err * CHAIN_AIM_GAIN, -1, 1);
}

/**
 * Fire a PARALLEL LINE of `count` particles across the robot's width toward its goal.
 * The launcher is fixed to the chassis (no turret), so every ball leaves along the robot's
 * FORWARD heading (aim comes from the robot turning to face the goal) — they travel
 * parallel, NOT converging on a point. `speed` is the base horizontal launch speed;
 * `sideVar` (dumper catapult) makes balls stored on opposite sides leave at ± that
 * fraction of the speed ⇒ scatter. The arc is solved so each is still airborne crossing
 * the wall plane (the tall over-field opening). Deterministic (no RNG).
 */
function launchLine(
  world: World,
  chain: ChainState,
  r: RobotState,
  count: number,
  speed: number,
  sideVar: number,
): void {
  if (count <= 0) return;
  for (let i = 0; i < count; i++) {
    launchAt(world, chain, r, count > 1 ? i / (count - 1) - 0.5 : 0, speed, sideVar);
  }
}

/** Launch ONE particle toward the goal from lateral fraction `frac` (−0.5..0.5 across the
 * launcher's edge). It leaves along the MOUNTED EDGE's outward normal (aim = the robot turning
 * that edge to the goal); `sideVar` scales the speed by its lateral position (dumper catapult
 * scatter). The launch line spans the mounted edge — the chassis WIDTH on a front/back mount,
 * its LENGTH on a left/right one, so a long narrow robot gets a wider broadside than nose-on.
 * The arc is solved so it is still airborne crossing the wall plane (the tall opening). */
function launchAt(
  world: World,
  chain: ChainState,
  r: RobotState,
  frac: number,
  speed: number,
  sideVar: number,
): void {
  const side = accelSide(r.alliance);
  const edge = shooterEdgeOf(r.spec); // turretless: a launch LINE spans a side
  const { dist, span } = edgeGeom(r.spec, edge);
  // the muzzle points along the mounted edge's outward normal, in the WORLD frame
  const muzzle = wrapAngle(r.heading + EDGE_ANGLE[edge]);
  const fwd = { x: dcos(muzzle), y: dsin(muzzle) };
  const wall = side * CHAIN_HALF_X;
  // launch point: out to the edge along its normal, then `frac` across it (edge perpendicular)
  const dir = EDGE_DIR[edge];
  const perp = EDGE_PERP[edge];
  // an IMPORT's line is centred on its placed lip, no wider than its hull there
  const line = r.spec.imported ? chainImportLaunchLine(r.spec, edge, span) : null;
  const across = frac * 2 * (line ? line.half : span) * CHAIN_LAUNCH_LINE_FRAC;
  const w = line
    ? rot({ x: line.origin.x + across * perp.x, y: line.origin.y + across * perp.y }, r.heading)
    : rot({ x: dist * dir.x + across * perp.x, y: dist * dir.y + across * perp.y }, r.heading);
  const px = r.pos.x + w.x;
  const py = r.pos.y + w.y;
  const spd = speed * (1 + sideVar * (frac * 2)); // frac*2 ∈ [−1,1] — catapult side variance
  // shooting on the move: the shot inherits the FULL chassis velocity (turretless is fixed to
  // the chassis) — the robot compensates by turning its heading (chainGoalAimHeading leads).
  const netx = fwd.x * spd + r.vel.x;
  const nety = fwd.y * spd + r.vel.y;
  const vhx = Math.max(1, Math.abs(netx));
  // (capped from `SIM_PATCH` 30: a shot almost along the wall never reaches it, and flew hundreds of feet up)
  const tWall = Math.min(C.simPatchAtLeast(world, 30) ? CHAIN_LAUNCH_T_MAX : Infinity, Math.max(0.05, Math.abs(wall - px) / vhx));
  world.balls.push({
    id: chain.nextBallId++,
    color: 'green',
    state: { kind: 'flight', target: r.alliance },
    pos: { x: px, y: py },
    vel: { x: netx, y: nety },
    z: r.spec.imported ? chainImportLaunchZ(r.spec, CHAIN_LAUNCH_Z0) : CHAIN_LAUNCH_Z0,
    vz: 0.5 * C.GRAVITY * tWall,
  });
}

/** a HUMAN retrieves a missed particle at the wall and throws it back into the field
 * (tossed inward from where it hit; FOR NOW — this rule may change). */
function throwBack(b: Artifact, side: -1 | 1, rand: () => number): Artifact {
  b.state = { kind: 'ground' };
  b.z = 0;
  b.vz = 0;
  b.pos.x = side * (CHAIN_HALF_X - CHAIN_PARTICLE_R);
  b.pos.y = clamp(b.pos.y, -(CHAIN_HALF_Y - CHAIN_PARTICLE_R), CHAIN_HALF_Y - CHAIN_PARTICLE_R);
  const spd = CHAIN_THROWBACK_SPEED * (0.7 + rand() * 0.6);
  b.vel.x = -side * spd;
  b.vel.y = (rand() - 0.5) * CHAIN_THROWBACK_SPREAD;
  return b;
}

/**
 * PRE-MATCH FIELD RANDOMIZATION (manual auto-score/reject). Each alliance goal holds a stack of
 * STAGED particles; the wall-side launcher flings `CHAIN_PRELAUNCH_PER_TICK` of them PER GOAL
 * each tick out onto the field with a randomized ballistic arc (so they scatter across the
 * playing area), until the goals empty (~2.5 s). The launched ball drops its `staged` flag,
 * keeps `scored` (never re-counted), and flies out on the existing eject path → lands as a
 * ground particle. Deterministic (world RNG). Runs every tick; a no-op once all staged.
 */
function prematchRandomize(world: World, chain: ChainState, rand: () => number): void {
  void chain;
  const left: Record<Alliance, number> = { red: CHAIN_PRELAUNCH_PER_TICK, blue: CHAIN_PRELAUNCH_PER_TICK };
  for (const b of world.balls) {
    if (b.state.kind !== 'flight' || !b.state.staged) continue;
    const a = b.state.target;
    if (left[a] <= 0) continue;
    left[a]--;
    const side = accelSide(a);
    // launch from the wall-side launcher, just inside the field, out toward the field
    b.state = { kind: 'flight', target: a, scored: true, funnelT: 0 };
    b.pos.x = side * (CHAIN_HALF_X - CHAIN_PARTICLE_R);
    b.pos.y = clamp(b.pos.y, -(CHAIN_ACCEL_HALF_Y - CHAIN_PARTICLE_R), CHAIN_ACCEL_HALF_Y - CHAIN_PARTICLE_R);
    b.z = 5;
    b.vel.x = -side * CHAIN_PRELAUNCH_SPEED * (0.55 + rand() * 0.95); // scatter near → far
    b.vel.y = (rand() - 0.5) * CHAIN_EJECT_SPREAD;
    b.vz = CHAIN_PRELAUNCH_VZ * (0.7 + rand() * 0.7);
  }
}

/** convert a flight ball to a resting ground particle at `pos` */
function landed(b: Artifact, pos: { x: number; y: number }): Artifact {
  b.state = { kind: 'ground' };
  b.pos = pos;
  b.vel = { x: 0, y: 0 };
  b.z = 0;
  b.vz = 0;
  return b;
}

/**
 * THE SEPARATION GRID — a flat CELL LIST, reused across ticks, in place of a `Map` of arrays
 * rebuilt twice a tick. It was the single largest cost in a Chain Reaction room (a third of a
 * solo tick: nine `Map.get`s per particle per pass, plus a fresh array per occupied cell).
 *
 * ⚠️ IT MUST VISIT PAIRS IN EXACTLY THE ORDER THE MAP DID, because the pass moves particles as
 * it goes and so the order is part of the answer. It does: each cell's list is appended in
 * `ground` order (a tail pointer, never a push-front), the neighbour cells are walked in the
 * same ox/oy order, a particle is bucketed from where it stood at the START of the pass and
 * looked up from where it stands NOW, exactly as before. The dense grid covers
 * |x|,|y| < `SEP_GRID_HALF`, which is the field plus the goals with room to spare; a particle
 * outside it (one that landed past a wall this tick, before the clamp below runs) goes in a
 * `Map` keyed the way the old grid keyed everything, so nothing is ever dropped.
 */
const SEP_CELL = 2 * CHAIN_PARTICLE_R;
const SEP_GRID_HALF = 96;
const SEP_OFF = Math.ceil(SEP_GRID_HALF / SEP_CELL) + 1;
const SEP_N = 2 * SEP_OFF + 1;
const sepHead = new Int32Array(SEP_N * SEP_N);
const sepTail = new Int32Array(SEP_N * SEP_N);
let sepNext = new Int32Array(CHAIN_PARTICLE_SIM);
/** the old grid's key — used now only for the rare particle outside the dense grid */
const sepKey = (cx: number, cy: number): number => (cx + 128) * 512 + (cy + 128);

/** push overlapping ground particles apart (position-based) using a uniform grid so
 * 300 particles never rest on top of each other. A few passes settle a pile. */
function separateParticles(ground: Artifact[]): void {
  const cell = SEP_CELL;
  const minD = 2 * CHAIN_PARTICLE_R;
  const minD2 = minD * minD;
  const n = ground.length;
  if (sepNext.length < n) sepNext = new Int32Array(n);
  for (let iter = 0; iter < CHAIN_PART_SEP_ITERS; iter++) {
    sepHead.fill(-1);
    let outside: Map<number, number[]> | null = null;
    for (let i = 0; i < n; i++) {
      const p = ground[i].pos;
      const cx = Math.floor(p.x / cell);
      const cy = Math.floor(p.y / cell);
      const gx = cx + SEP_OFF;
      const gy = cy + SEP_OFF;
      sepNext[i] = -1;
      if (gx >= 0 && gx < SEP_N && gy >= 0 && gy < SEP_N) {
        const c = gx * SEP_N + gy;
        if (sepHead[c] < 0) sepHead[c] = i;
        else sepNext[sepTail[c]] = i;
        sepTail[c] = i;
      } else {
        outside ??= new Map();
        const k = sepKey(cx, cy);
        const list = outside.get(k);
        if (list) list.push(i);
        else outside.set(k, [i]);
      }
    }
    for (let bi = 0; bi < n; bi++) {
      const b = ground[bi];
      const cx = Math.floor(b.pos.x / cell);
      const cy = Math.floor(b.pos.y / cell);
      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          const gx = cx + ox + SEP_OFF;
          const gy = cy + oy + SEP_OFF;
          const dense = gx >= 0 && gx < SEP_N && gy >= 0 && gy < SEP_N;
          const list = dense ? undefined : outside?.get(sepKey(cx + ox, cy + oy));
          if (!dense && !list) continue;
          let at = dense ? sepHead[gx * SEP_N + gy] : -1;
          let li = 0;
          for (;;) {
            let oi: number;
            if (dense) {
              if (at < 0) break;
              oi = at;
              at = sepNext[at];
            } else {
              if (li >= list!.length) break;
              oi = list![li++];
            }
            const o = ground[oi];
            if (o.id <= b.id) continue;
            const dx = o.pos.x - b.pos.x;
            const dy = o.pos.y - b.pos.y;
            const d2 = dx * dx + dy * dy;
            if (d2 >= minD2 || d2 < 1e-9) continue;
            const d = Math.sqrt(d2);
            const push = (minD - d) / 2;
            const nx = dx / d;
            const ny = dy / d;
            b.pos.x -= nx * push;
            b.pos.y -= ny * push;
            o.pos.x += nx * push;
            o.pos.y += ny * push;
          }
        }
      }
    }
  }
}

/**
 * What `interact` needs from one robot, computed ONCE per robot per tick. It used to be
 * recomputed for every particle against every robot — `robotExtents`, `chainIntakeMouths` (a
 * fresh array of fresh objects), `chainHopperCap`, the heading's sine and cosine twice and two
 * `rot` objects — 300 × robots times a tick, about a fifth of a 2v2 room's tick. Every value
 * here is a pure function of the robot's pose and spec, neither of which the particle loop
 * changes; the one thing that DOES change mid-loop, the hopper's length, is still read live.
 *
 * `reach2` is a squared bounding circle around everything a particle can touch — the chassis
 * box and every intake mouth, each padded by the particle radius exactly as the tests below
 * pad them — so a particle outside it can answer 'none' without the rotation. It is a strict
 * superset: nothing that the full test would have captured or plowed is outside it.
 */
interface InteractFrame {
  e: { front: number; rear: number; half: number };
  /**
   * `rot(v, -heading)` and `rot(v, heading)`'s own sine and cosine, kept as TWO pairs: `dcos`
   * is `dsin(x + π/2)`, so `dcos(-h)` is not bitwise `dcos(h)` and `dsin(-h)` is not bitwise
   * `-dsin(h)`, and the output has to be the same bits `rot` produced.
   */
  lc: number;
  ls: number;
  wc: number;
  ws: number;
  intakeActive: boolean;
  cap: number;
  mouths: ChainIntakeMouth[];
  reach2: number;
  speed: number;
}

function interactFrame(rob: RobotState, cmd: RobotCommand | undefined, enabled: boolean): InteractFrame {
  const e = robotExtents(rob);
  const pad = CHAIN_PARTICLE_R;
  const mouths = chainIntakeMouths(rob.spec);
  let reach = hyp(Math.max(e.front, e.rear) + pad, e.half + pad);
  for (const m of mouths) {
    const mx = Math.max(Math.abs(m.x0), Math.abs(m.x1)) + pad;
    const my = Math.max(Math.abs(m.y0), Math.abs(m.y1)) + pad;
    reach = Math.max(reach, hyp(mx, my));
  }
  reach += 1e-6; // a particle exactly on the circle still takes the full test
  return {
    e,
    lc: dcos(-rob.heading),
    ls: dsin(-rob.heading),
    wc: dcos(rob.heading),
    ws: dsin(rob.heading),
    intakeActive: enabled && (rob.autoIntake || (cmd?.intake ?? false)),
    cap: chainHopperCap(rob.spec),
    mouths,
    reach2: reach * reach,
    speed: hyp(rob.vel.x, rob.vel.y),
  };
}

/**
 * Resolve one ground particle against one robot: intake it (front zone + active +
 * room) ⇒ 'absorbed'; else plow it out of the chassis (impart the robot's velocity).
 */
function interact(b: Artifact, rob: RobotState, f: InteractFrame): 'absorbed' | 'none' {
  const rx = b.pos.x - rob.pos.x;
  const ry = b.pos.y - rob.pos.y;
  if (rx * rx + ry * ry > f.reach2) return 'none';
  const e = f.e;
  // `rot(rel, -heading)`, term for term
  const lx = rx * f.lc - ry * f.ls;
  const ly = rx * f.ls + ry * f.lc;
  const r2 = CHAIN_PARTICLE_R;

  const inBox = lx < e.front + r2 && lx > -e.rear - r2 && Math.abs(ly) < e.half + r2;

  // CR intake: capture every particle inside an intake MOUTH (`chainIntakeMouths` — the SAME
  // band the renderer draws, so the grab area is exactly the visible intake). It reaches the
  // collision front (the intake tip), so a particle at the intake is captured BEFORE the frame
  // would plow it forward — driving into a cluster collects fast instead of shoving them away.
  if (f.intakeActive && rob.hopper.length < f.cap) {
    // ANY mounted edge grabs: one mouth for front/back, two for side (both flanks) and
    // frontback (both ends). The particle radius pads only each mouth's outward lip.
    for (const m of f.mouths) {
      if (mouthContains(m, lx, ly, r2)) return 'absorbed';
    }
  }

  // plow (not intaking, or no room, or particle outside the mouth): only inside the footprint.
  // An IMPORT plows with its hull, along the hull's nearest-feature normal — its bounding box
  // would shove particles from corners the robot does not have.
  if (rob.spec.imported) {
    const f = polyFeature(rob.spec.imported.hull, { x: lx, y: ly });
    if (f.depth <= -r2) return 'none';
    const n = rot({ x: f.nx, y: f.ny }, rob.heading);
    b.pos.x += n.x * 0.6;
    b.pos.y += n.y * 0.6;
    const rv = hyp(rob.vel.x, rob.vel.y);
    b.vel.x = n.x * rv * 0.9;
    b.vel.y = n.y * rv * 0.9;
    return 'none';
  }
  if (!inBox) return 'none';

  // push out along the min-penetration axis (robot-local), impart robot vel
  const penX = e.front + r2 - lx;
  const penXneg = lx + e.rear + r2;
  const penY = e.half + r2 - Math.abs(ly);
  let nx = 0;
  let ny = 0;
  if (Math.min(penX, penXneg) < penY) nx = penX < penXneg ? 1 : -1;
  else ny = ly >= 0 ? 1 : -1;
  // `rot({nx, ny}, heading)`
  const wx = nx * f.wc - ny * f.ws;
  const wy = nx * f.ws + ny * f.wc;
  b.pos.x += wx * 0.6;
  b.pos.y += wy * 0.6;
  b.vel.x = wx * f.speed * 0.9;
  b.vel.y = wy * f.speed * 0.9;
  return 'none';
}

/**
 * CATAPULT THROW (launcher archetype only). Flings the carried ring downfield to reposition
 * it — transport, not scoring.
 *
 * The catapult is NOT turreted: it fires along the chassis heading plus its fixed build
 * YAW (`catapultYaw`), so aiming means pointing the robot. How far it throws is the build's
 * `catapultRange`, converted to a launch speed by `catapultSpeedFor` so the slider is a
 * distance rather than a raw velocity. Where it actually lands is scattered on purpose —
 * ±SPEED_VAR on the speed (which moves both the airborne leg and the ground slide) plus a
 * lateral kick — so it can never be used as a placer.
 */
function flingCatalyst(world: World, chain: ChainState, rob: RobotState, rand: () => number): boolean {
  if (!chainCatalystGeom(rob.spec).fling) return false;
  const mine = chain.catalysts.find((c) => c.carriedBy === rob.id);
  if (!mine) return false;
  const range = chainCatapultRange(rob.spec);
  const dir = wrapAngle(rob.heading + chainCatapultYaw(rob.spec));
  const spd = catapultSpeedFor(range) * (1 + (rand() * 2 - 1) * CHAIN_FLING_SPEED_VAR);
  const lat = (rand() * 2 - 1) * CHAIN_FLING_SPREAD;
  mine.carriedBy = null;
  mine.pos = catalystMouth(rob);
  mine.vel = { x: dcos(dir) * spd - dsin(dir) * lat, y: dsin(dir) * spd + dcos(dir) * lat };
  mine.z = 6;
  mine.vz = CHAIN_FLING_VZ;
  // re-cocking scales with the energy stored, i.e. with the range it was built for
  chain.catalystReadyAt[rob.id] = world.time + catapultCycleFor(range);
  return true;
}

/** every empty hook on either goal (yours OR the opponent's — seating on either is legal) */
function emptyHooks(chain: ChainState): { alliance: Alliance; index: number; pos: Vec2 }[] {
  const out: { alliance: Alliance; index: number; pos: Vec2 }[] = [];
  for (const a of ['red', 'blue'] as Alliance[]) {
    for (let i = 0; i < CHAIN_HOOKS_PER_GOAL; i++) {
      if (chain.catalysts.some((o) => o.hook && o.hook.alliance === a && o.hook.index === i)) continue;
      out.push({ alliance: a, index: i, pos: hookPos(a, i) });
    }
  }
  return out;
}

/** edge action: place a carried ring on a reachable empty hook (else drop it), or pick
 * up the nearest reachable ring if not carrying one. Reach is the MECHANISM's — its
 * mouth on the mounted edge, its radius, and its cone (see `catalystCanReach`). */
function catalystAction(world: World, chain: ChainState, rob: RobotState): void {
  const g = chainCatalystGeom(rob.spec);
  const mine = chain.catalysts.find((c) => c.carriedBy === rob.id);
  if (mine) {
    // seat on the NEAREST REACHABLE empty hook of either goal, using the CLAW's reach —
    // the same claw that grabs. (The catapult is not a placing tool; see the fling below.)
    let bestHook: { alliance: Alliance; index: number } | null = null;
    let bestHookD = Infinity;
    for (const h of emptyHooks(chain)) {
      if (!catalystCanReach(rob, h.pos, g.reach)) continue;
      const d = catalystDist(rob, h.pos);
      if (d < bestHookD) {
        bestHookD = d;
        bestHook = { alliance: h.alliance, index: h.index };
      }
    }
    if (bestHook) {
      mine.hook = bestHook;
      mine.carriedBy = null;
      return;
    }
    // No hook in claw reach → the claw simply puts the ring down. Throwing is a SEPARATE
    // action on its own button (`flingCatalyst`), so a press is never ambiguous.
    mine.carriedBy = null;
    mine.pos = catalystMouth(rob); // the ring leaves from the claw, not the chassis centre
    return;
  }
  // not carrying → take the nearest reachable ring: a FREE ring on the field, OR a
  // SEATED ring off a hook — either your OWN goal or the OPPONENT's (de-scoring).
  let best: (typeof chain.catalysts)[number] | null = null;
  let bestD = Infinity;
  for (const c of chain.catalysts) {
    if (c.carriedBy !== null) continue;
    // a SEATED ring is taken off its hook (de-scoring, legal on either goal) and so uses
    // the hook-reach radius; a loose ring on the floor uses the grab radius.
    const target = c.hook ? hookPos(c.hook.alliance, c.hook.index) : c.pos;
    const radius = c.hook ? g.reach : catalystGrabReach(rob.spec, world);
    if (!catalystCanReach(rob, target, radius)) continue;
    const d = catalystDist(rob, target);
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  if (best) {
    best.hook = null; // if it was seated, this removes it from the goal (de-score)
    best.carriedBy = rob.id;
    best.vel = { x: 0, y: 0 }; // catching it mid-slide stops it dead
    best.z = 0;
    best.vz = 0;
  }
}

/**
 * What catalyst action is AVAILABLE to `rob` right now (for the HUD/render prompt) — mirrors
 * `catalystAction`'s range checks without mutating: 'place' when carrying a ring near an empty
 * own hook, 'pickup' when a free/seated ring is reachable, else null. Also returns the target
 * position so the renderer can highlight it. */
export function chainCatalystPrompt(
  world: World,
  chain: ChainState,
  rob: RobotState,
): { action: 'pickup' | 'place' | 'fling'; target: { x: number; y: number } } | null {
  // the SAME reach rules the action uses (`catalystCanReach`), so the prompt can never
  // promise something the button then refuses to do
  const g = chainCatalystGeom(rob.spec);
  const mine = chain.catalysts.find((c) => c.carriedBy === rob.id);
  if (mine) {
    let best: { x: number; y: number } | null = null;
    let bestD = Infinity;
    for (const h of emptyHooks(chain)) {
      if (!catalystCanReach(rob, h.pos, g.reach)) continue;
      const d = catalystDist(rob, h.pos);
      if (d < bestD) {
        bestD = d;
        best = h.pos;
      }
    }
    if (best) return { action: 'place', target: best };
    // carrying, nothing seatable in reach — a CATAPULT build can still throw it downfield,
    // and the driver has no way to know that without being told which button does it
    if (chainCatalystGeom(rob.spec).fling) return { action: 'fling', target: { ...rob.pos } };
    return null;
  }
  let best: { action: 'pickup'; target: { x: number; y: number } } | null = null;
  let bestD = Infinity;
  for (const c of chain.catalysts) {
    if (c.carriedBy !== null) continue;
    const target = c.hook ? hookPos(c.hook.alliance, c.hook.index) : c.pos;
    const radius = c.hook ? g.reach : catalystGrabReach(rob.spec, world);
    if (!catalystCanReach(rob, target, radius)) continue;
    const d = catalystDist(rob, target);
    if (d < bestD) {
      bestD = d;
      best = { action: 'pickup', target };
    }
  }
  return best;
}

/** a robot's endgame status: ascended (near a ring stand, slow) > parked (center in a
 * lab-area corner) > none */
function endgameOf(rob: RobotState): 'none' | 'parked' | 'ascended' {
  const slow = hyp(rob.vel.x, rob.vel.y) < 12;
  if (slow && onRingStand(rob.pos)) return 'ascended';
  const cx = rob.pos.x;
  const cy = rob.pos.y;
  for (const lab of labAreas(rob.alliance)) {
    if (cx >= lab.x0 && cx <= lab.x1 && cy >= lab.y0 && cy <= lab.y1) return 'parked';
  }
  return 'none';
}
