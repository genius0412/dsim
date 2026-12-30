import type { RobotCommand, RobotState, Vec2, World } from '../../types';
import { PENALTY_CLEAR, simPatchAtLeast } from '../../config';
import { hyp } from '../../math';
import { driveIntent, robotCorners, robotHullWorld } from '../../sim/physics';
import { polySatGap } from '../../sim/imported';
import { runsInto } from '../../sim/penalties';
import { awardFoul } from '../../sim/scoring';
import { accelSide } from './state';
import { CHAIN_DIAMOND_R, CHAIN_ENDGAME_S, CHAIN_FOUL_REPEAT_S, CHAIN_FOUL_SLOP } from './config';

/**
 * Chain Reaction penalty engine (manual §3.3). Runs each tick AFTER `updateChain` (so endgame
 * state is current). Only the runtime, contact rules are modeled — all MAJORs per the manual,
 * awarded to the VICTIM alliance via `awardFoul`:
 *  • G06 — during AUTONOMOUS, contacting an opponent that is COMPLETELY within its own Alliance
 *    Section (its half, excluding the neutral Particle Zone) → MAJOR on the aggressor. Nobody pays when both
 *    are at home, and a robot that neither goes for the other (its stick, its momentum or its spin) nor stands in its half did nothing.
 *  • G05 — during END GAME, contacting an opponent that is ASCENDING (on a Ring Stand) → MAJOR.
 * One contact is one foul, and it ends once the two have been apart for `PENALTY_CLEAR`. A robot that keeps driving at
 * the other is billed again every `CHAIN_FOUL_REPEAT_S`. (Before `SIM_PATCH` 30 a foul fired on each false→true edge
 * of `chain.foulEdge`.) G01–G04 (control/expansion/start) are structurally enforced; G07 (de-score)
 * is legal; G02 plowing + G08 "prolonged restriction" + G09 (accelerator-exit obstruction) are
 * intentionally not modeled.
 */
export function updateChainPenalties(world: World, commands: Map<number, RobotCommand>): void {
  const chain = world.chain;
  if (!chain) return;
  const phase = world.match.phase;
  const isAuto = phase === 'auto';
  const isTeleop = phase === 'teleop';
  const isEndgame = isTeleop && world.match.phaseTimeLeft <= CHAIN_ENDGAME_S;
  if (!isAuto && !isTeleop) {
    chain.foulEdge = {}; // no fouls outside the played periods (pre / transition / post / free)
    return;
  }

  const v30 = simPatchAtLeast(world, 30);
  const eps = world.penalties.episodes; // `key`: last contact. `key:billed`: last foul
  const inContact = (key: string): boolean => world.time - (eps[key] ?? -Infinity) <= PENALTY_CLEAR;
  /** does it drive at the other, or run into it on its own momentum or spin while the other is not driving at it? */
  const wentFor = (by: RobotState, victim: RobotState): boolean =>
    drivesAt(by, victim, commands) || (!drivesAt(victim, by, commands) && runsInto(world, by, victim, commands));
  const seen: Record<string, boolean> = {};
  const fire = (rule: 'g05' | 'g06', by: RobotState, victim: RobotState, text: string): void => {
    const key = `${rule}-${by.id}-${victim.id}`;
    if (v30) {
      const again = wentFor(by, victim) && world.time - (eps[`${key}:billed`] ?? -Infinity) >= CHAIN_FOUL_REPEAT_S;
      if (!inContact(key) || again) {
        awardFoul(world, by.alliance, 'major', text, by);
        eps[`${key}:billed`] = world.time;
      }
      eps[key] = world.time;
      return;
    }
    if (!chain.foulEdge[key]) awardFoul(world, by.alliance, 'major', text, by);
    seen[key] = true;
  };

  // robot-robot contact fouls (need OPPOSING alliances in contact)
  for (let i = 0; i < world.robots.length; i++) {
    for (let j = i + 1; j < world.robots.length; j++) {
      const A = world.robots[i];
      const B = world.robots[j];
      if (A.alliance === B.alliance) continue;
      if (!robotsContact(A, B)) continue;
      // a billed contact is the same one until they part, whoever is driving now (G06), and though the hit knocks the
      // robot out of 'ascended' for a moment (G05)
      const rule = isAuto ? 'g06' : 'g05';
      for (const key of [`${rule}-${A.id}-${B.id}`, `${rule}-${B.id}-${A.id}`]) if (v30 && inContact(key)) eps[key] = world.time;
      if (isAuto) {
        // G06: whoever contacts a protected (fully-in-own-section) opponent is the offender
        const homeA = protectedInAuto(A);
        const homeB = protectedInAuto(B);
        const pays = (by: RobotState, victim: RobotState): boolean =>
          !v30 || (!(homeA && homeB) && (inOpponentSection(by) || wentFor(by, victim)));
        if (homeB && pays(A, B)) fire('g06', A, B, 'G06 contact in the opponent’s section');
        if (homeA && pays(B, A)) fire('g06', B, A, 'G06 contact in the opponent’s section');
      }
      if (isEndgame) {
        if (chain.endgame[B.id] === 'ascended') fire('g05', A, B, 'G05 contact with an ascending robot');
        if (chain.endgame[A.id] === 'ascended') fire('g05', B, A, 'G05 contact with an ascending robot');
      }
    }
  }

  chain.foulEdge = seen;
}

/** is `a`'s own stick taking it toward `b`? */
function drivesAt(a: RobotState, b: RobotState, commands: Map<number, RobotCommand>): boolean {
  const v = driveIntent(a, commands.get(a.id));
  const dx = b.pos.x - a.pos.x;
  const dy = b.pos.y - a.pos.y;
  return v.x * dx + v.y * dy > 0.05 * hyp(dx, dy);
}

/** is its centre in the opponent's half, outside the neutral Particle Zone? */
function inOpponentSection(r: RobotState): boolean {
  return r.pos.x * accelSide(r.alliance) < 0 && Math.abs(r.pos.x) + Math.abs(r.pos.y) >= CHAIN_DIAMOND_R;
}

/** a robot is protected in AUTO when its whole footprint is inside its OWN alliance section
 * (its half of the field) and it is NOT in the neutral Particle Zone. */
function protectedInAuto(r: RobotState): boolean {
  const side = accelSide(r.alliance); // red −x half, blue +x half
  // an IMPORT is "completely within" by its hull's vertices, not its bounding box's corners
  const corners = r.spec.imported ? robotHullWorld(r) : robotCorners(r);
  const inOwnHalf = corners.every((c) => (side < 0 ? c.x < 0 : c.x > 0));
  const inParticleZone = Math.abs(r.pos.x) + Math.abs(r.pos.y) < CHAIN_DIAMOND_R;
  return inOwnHalf && !inParticleZone;
}

/** OBB–OBB contact (SAT) between two robot footprints, with a little bumper slack. */
function robotsContact(A: RobotState, B: RobotState): boolean {
  // a pair with an IMPORT in it: the shared hull SAT over every edge direction of both
  if (A.spec.imported || B.spec.imported) return polySatGap(robotHullWorld(A), robotHullWorld(B)).gap <= CHAIN_FOUL_SLOP;
  const ca = robotCorners(A);
  const cb = robotCorners(B);
  const axes = [edgeNormal(ca[0], ca[1]), edgeNormal(ca[1], ca[2]), edgeNormal(cb[0], cb[1]), edgeNormal(cb[1], cb[2])];
  for (const ax of axes) {
    const a = projectExtent(ca, ax);
    const b = projectExtent(cb, ax);
    if (a.max + CHAIN_FOUL_SLOP < b.min || b.max + CHAIN_FOUL_SLOP < a.min) return false; // a separating axis
  }
  return true;
}

function edgeNormal(p: Vec2, q: Vec2): Vec2 {
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const l = hyp(dx, dy) || 1;
  return { x: -dy / l, y: dx / l };
}

function projectExtent(corners: Vec2[], ax: Vec2): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (const c of corners) {
    const d = c.x * ax.x + c.y * ax.y;
    if (d < min) min = d;
    if (d > max) max = d;
  }
  return { min, max };
}
