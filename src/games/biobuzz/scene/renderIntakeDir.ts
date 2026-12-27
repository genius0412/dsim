import { SIM_DT } from '../../../config';
import { BB_REVERSE_PERIOD_S } from '../config';

/**
 * WHICH WAY THE INTAKE ROLLERS ARE DRAWN TURNING, read off the world the scene already gets.
 *
 * The robot state carries no reverse flag (`bbReverse` is a command). The sim does write two things
 * the scene can read:
 *  · The driver's REVERSE (`bbSorterTick`) ejects one element per `BB_REVERSE_PERIOD_S` and stamps
 *    `lastIntakeAt`, and it only fires `BB_REVERSE_PERIOD_S` after the last stamp, whatever wrote it.
 *    The eject takes one off the hopper. A capture stamps the same clock and adds one. A launch takes
 *    one off the hopper and stamps `lastFireAt` and not `lastIntakeAt`.
 *  · A `reverse` sorter keeps `world.biobuzz.sortRev[id]`, the time its intake runs backwards until.
 *
 * So a `lastIntakeAt` that moved while the hopper shrank, with no launch in between, is an eject. This
 * needs the previous frame's values, held in an `IntakeMemo`, and is exact when the two frames are no
 * more than `BB_REVERSE_PERIOD_S` apart: an eject needs that long since the stamp before it, so the
 * stamp it replaced is outside the span and every other write inside it is a capture, which only adds.
 *
 * EVERY OTHER WAY THE HOPPER SHRINKS leaves its own mark in the world, and the rule excludes each one
 * (a shrink counts as an eject only when no other path explains it; all writes to `hopper` in the
 * BIOBUZZ sim were searched):
 *  · a launch (`releasePollen`, every archetype): `lastFireAt` moves in the same tick;
 *  · a Box Tube placement (`placeInFlower` 2D, `flowerPlace3d` 3D, both through `takeHeld`): stamps
 *    nothing, but the element becomes `element` `flower:i`, so the count of such elements rose;
 *  · a sorter's own eject (`bbEject` from the sorter queue): `sorterBusy`, and `sortRev` for a reverse sorter;
 *  · a capture and a flower release only stamp, and a capture only adds.
 * The tutorial's staging drop and the scenes' resets write the hopper in tests and set-up, not in a match.
 *
 * When it cannot tell, the answer is intake, which is how every roller was drawn before:
 *  · the first frame of a robot (a late join, a replay opened mid-match), until its next stamp;
 *  · a span longer than the period (a stalled tab, a scrub forward) or one that runs backwards (a
 *    scrub back, a rollback), when the stamp moved;
 *  · a launch or a placement in the same span as the stamp;
 *  · a sorter holding or having thrown an element (its own ejects stamp nothing).
 * A reverse is drawn for `REVERSE_HOLD_S` after its stamp. A held REVERSE ejects every period, so it
 * reads as continuous. With the hopper empty the sim ejects nothing, and the rollers go back to intake.
 */

/** seconds after an eject's stamp the rollers keep turning backwards: the whole window the scene runs
 *  an intake for after a stamp (`world.time - lastIntakeAt < 0.4` in `renderRobots.ts`), so the rollers
 *  stop turning backwards, not forwards, once the ejecting ends */
export const REVERSE_HOLD_S = 0.4;
/** the longest span between two frames in which an eject can be told from a capture (see above) */
const SPAN_MAX_S = BB_REVERSE_PERIOD_S + SIM_DT / 2;

export interface IntakeMemo {
  seen: boolean;
  time: number;
  intakeAt: number;
  fireAt: number;
  hopper: number;
  placed: number;
  reverse: boolean;
}

/** what the scene reads off one robot, this frame */
export interface IntakeView {
  time: number;
  intakeAt: number;
  fireAt: number;
  hopper: number;
  /** elements standing in a FLOWER's tube, all flowers (`flowerPlacedCount`): a Box Tube placement raises it */
  placed: number;
  /** the robot has an element in a sorter's hands, or one it has thrown (`world.biobuzz.sorter[id]`) */
  sorterBusy: boolean;
  /** a `reverse` sorter's backwards run is on (`world.biobuzz.sortRev[id]` is ahead of the clock) */
  sorting: boolean;
}

export function newIntakeMemo(): IntakeMemo {
  return { seen: false, time: 0, intakeAt: 0, fireAt: 0, hopper: 0, placed: 0, reverse: false };
}

/** `-1` while the rollers are ejecting, else `1` (run once per robot per frame; it updates `m`) */
export function readIntakeDir(m: IntakeMemo, v: IntakeView): 1 | -1 {
  if (!m.seen || v.intakeAt !== m.intakeAt) {
    const span = v.time - m.time;
    m.reverse = m.seen && span >= 0 && span <= SPAN_MAX_S && v.hopper < m.hopper && v.fireAt === m.fireAt && v.placed <= m.placed && !v.sorterBusy;
  }
  m.seen = true;
  m.time = v.time;
  m.intakeAt = v.intakeAt;
  m.fireAt = v.fireAt;
  m.hopper = v.hopper;
  m.placed = v.placed;
  if (v.sorting) return -1;
  return m.reverse && v.time - v.intakeAt < REVERSE_HOLD_S ? -1 : 1;
}

/** how many elements stand in a flower's tube, whoever put them there (once per frame, not per robot) */
export function flowerPlacedCount(balls: readonly { state: { kind: string; el?: string } }[]): number {
  let n = 0;
  for (const b of balls) if (b.state.kind === 'element' && (b.state.el ?? '').startsWith('flower:')) n++;
  return n;
}
