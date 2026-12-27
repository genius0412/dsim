import type { Artifact, RobotState, Vec2, World } from '../../../types';
import { shoveMass } from '../../../sim/drivetrain';
import { chassisInertia } from '../../../sim/robot';
import { intakeReachPre18 } from '../robot';
import { elementMass } from './bodies';
import { setRobotMotion, type Engine3d } from './engineImpl';

/**
 * ⚠️ **WHAT A GRIP GIVES AN ELEMENT IT TAKES FROM THE ROBOT** (`SIM_PATCH` 18; owner, 2026-12-26: "the robot
 * would start spinning by itself with no input very slowly... with ramp down"). A pull is a velocity
 * written on the element. Written on the element alone it is momentum from nowhere, and whenever
 * something of the robot's own stops the element (its body, a ramp rail, a side roller) the solver hands
 * that momentum to the robot: a parked robot was pushed back and turned, for as long as the intake ran.
 * MEASURED, a NECTAR held on a deployed ramp's deck: 0.064 rad/s and 0.54 in/s, with no input at all.
 * The equal and opposite push here makes the pair cancel, and leaves a robot drawing in a free element
 * slower by what the element gained, which is a fraction of an inch per second.
 *
 * 2D has nothing to give back: there an element never pushes a robot (`solveArtifacts`).
 */
export function gripPush(world: World, engine: Engine3d, rob: RobotState, pull: readonly { ball: Artifact; vel: Vec2 }[]): void {
  if (pull.length === 0 || intakeReachPre18(world)) return;
  const m = shoveMass(rob.spec, rob.butterflyTank, rob.powerDraw);
  const inertia = chassisInertia(m, rob.spec);
  let jx = 0;
  let jy = 0;
  let spin = 0;
  for (const { ball, vel } of pull) {
    const em = elementMass(ball.color !== 'yellow');
    const px = em * (vel.x - ball.vel.x);
    const py = em * (vel.y - ball.vel.y);
    jx += px;
    jy += py;
    spin += (ball.pos.x - rob.pos.x) * py - (ball.pos.y - rob.pos.y) * px;
  }
  rob.vel.x -= jx / m;
  rob.vel.y -= jy / m;
  rob.angVel -= spin / inertia;
  setRobotMotion(engine, rob);
}
