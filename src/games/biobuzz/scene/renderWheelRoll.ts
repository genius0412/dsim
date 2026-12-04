/**
 * HOW FAST A DRIVE WHEEL TURNS, from the robot's own motion at the wheel. No THREE, so the smoke lane
 * can run it.
 *
 * A wheel rolls so that its contact point does not slide along the way it grips. The chassis point
 * the axle is on moves at `p = v + ω × at`. A plain wheel grips along its tread, so it turns at
 * `p · t`. A roller wheel also lets the contact slide along the free direction its rollers leave: an
 * omni's is its axle (`cot 90° = 0`, so it turns at `p · t` too) and a mecanum's is the axle
 * leaned by the roller angle, which gives `p · t − hand · (p · s) · cot(α)` for `s` the left of `t`.
 * `hand` is `rollerGeometries`' own (+1 puts the roller at the top along (+1, +1) in the chassis
 * plane, a left-slant wheel at the front-left corner).
 *
 * Positive is rolling toward `t`, which is `+rotation.y` on the wheel node (the top moves toward +x).
 */
export interface WheelMount {
  /** the axle's place on the chassis, in */
  x: number;
  y: number;
  /** the tread's direction on the chassis, radians from the robot's forward (an X-drive's cant) */
  tread: number;
  /** a mecanum's handedness, 0 for a wheel with no slanted roller */
  hand: 0 | 1 | -1;
  /** the roller's angle to the axle, radians (45° for a mecanum) */
  rollerAngle: number;
  /** the corner of a swerve pod, whose steering angle is added to `tread`; -1 for a fixed wheel */
  corner: number;
}

/** the rolling speed of the tread, in per second, for a robot moving `(vx, vy)` in its own frame and turning at `angVel` */
export function wheelRollSpeed(m: WheelMount, vx: number, vy: number, angVel: number, steer: number): number {
  const px = vx - angVel * m.y;
  const py = vy + angVel * m.x;
  const a = m.tread + (m.corner >= 0 ? steer : 0);
  const c = Math.cos(a);
  const s = Math.sin(a);
  const along = px * c + py * s;
  if (m.hand === 0) return along;
  const across = -px * s + py * c;
  return along - m.hand * across / Math.tan(m.rollerAngle);
}
