import type { RobotSpec } from '../../types';
import { BB3_STOW_MAX, BB_PRISM, BB_PRISM_NARROW, bbEnvelopeReach } from './config';
import { bbStageRules } from './intakeStage';
import { bbChassisKeepOuts } from './keepOuts';
import { bbIsTurreted, bbLauncherOf, bbRampMouth } from './mechs';
import type { BbEdge } from './mounts';

/**
 * IS THIS ROBOT A LEGAL SIZE? One answer for the coercer, the builder and the tests (owner, 2026-12-28:
 * "There are still robots that are illegal").
 *
 *  · R102: at the start the whole robot is inside 18 x 18 (its height is `bbStowLegal`'s).
 *  · R105.A: "at all times" it is inside 18 x 24, either way round, with everything out at once (Fig 12-5: two
 *    mechanisms that are not linked count together) and through the whole of a turret's swing (Fig 12-6).
 *
 * ⚠️ THE CHASSIS IS NOT THE ROBOT. Until this file nothing asked R102 of the length and width: over half the builder's
 * range started past 18 in, by a folded intake's last inch or by the whole of one bolted on under a posted turret.
 *
 * A SANDBOX robot is held to R105's prism alone, and an import is its CAD, measured when it is brought in.
 */
export interface BbBox {
  length: number;
  width: number;
}

/** how far a turret's head swings past the chassis over each edge (in). A fixed shooter's does not swing */
function swing(spec: RobotSpec): Record<BbEdge, number> {
  const over: Record<BbEdge, number> = { front: 0, back: 0, left: 0, right: 0 };
  if (!bbIsTurreted(bbLauncherOf(spec, 0))) return over;
  for (const k of bbChassisKeepOuts(spec)) {
    if (k.what !== 'turretHead') continue;
    const r = k.r!;
    over.front = Math.max(over.front, k.cx + r - spec.length / 2);
    over.back = Math.max(over.back, r - k.cx - spec.length / 2);
    over.left = Math.max(over.left, k.cy + r - spec.width / 2);
    over.right = Math.max(over.right, r - k.cy - spec.width / 2);
  }
  return over;
}

const EPS = 1e-6;
/** the box the robot starts the match in, its folding mouths up. A turret whose head does not fit any way round (`bbStartsAimed`) starts facing ahead, where it is inside
 *  the chassis's outline (`deck.ts`) but over a mouth it runs out over (`head`) */
export function bbStartBox(spec: RobotSpec): BbBox {
  const box = { length: spec.length, width: spec.width };
  for (const q of bbStageRules(spec)) box[q.edge === 'front' || q.edge === 'back' ? 'length' : 'width'] += Math.max(q.foldedOut + q.proud.folded, q.head);
  return box;
}

/** may its turret already be aimed at the start? Only where the head stays inside the 18 in cube whichever way it faces */
export function bbStartsAimed(spec: RobotSpec): boolean {
  if (spec.imported || spec.sandbox) return true;
  const s = swing(spec);
  const out: Record<BbEdge, number> = { front: 0, back: 0, left: 0, right: 0 };
  for (const q of bbStageRules(spec)) out[q.edge] = q.foldedOut + q.proud.folded;
  const past = (a: BbEdge, b: BbEdge): number => Math.max(s[a], out[a]) + Math.max(s[b], out[b]);
  return Math.max(spec.length + past('front', 'back'), spec.width + past('left', 'right')) <= BB3_STOW_MAX + EPS;
}

/** ...and the one it fills with everything out */
export function bbFullBox(spec: RobotSpec): BbBox {
  const s = swing(spec);
  const r = bbEnvelopeReach(spec);
  const ramp = bbRampMouth(spec);
  // (a ramp's own mouth is no prouder than the ramp, down in front of it)
  for (const q of bbStageRules(spec)) if (q.edge !== ramp) r[q.edge] += q.proud.out;
  return { length: spec.length + Math.max(s.front, r.front) + Math.max(s.back, r.back), width: spec.width + Math.max(s.left, r.left) + Math.max(s.right, r.right) };
}

/** how far over the rules the robot is, along each axis (in): 0 both ways is legal */
export function bbSizeOver(spec: RobotSpec): BbBox {
  if (spec.imported) return { length: 0, width: 0 };
  const most = (l: number, w: number, L: number, W: number): BbBox => ({ length: Math.max(0, l - L - EPS), width: Math.max(0, w - W - EPS) });
  const { length: l, width: w } = bbFullBox(spec);
  const [a, b] = [most(l, w, BB_PRISM, BB_PRISM_NARROW), most(l, w, BB_PRISM_NARROW, BB_PRISM)];
  const out = a.length + a.width <= b.length + b.width ? a : b;
  if (spec.sandbox) return out;
  const s = bbStartBox(spec);
  const start = most(s.length, s.width, BB3_STOW_MAX, BB3_STOW_MAX);
  return { length: Math.max(start.length, out.length), width: Math.max(start.width, out.width) };
}
export const bbSizeLegal = (spec: RobotSpec): boolean => {
  const o = bbSizeOver(spec);
  return o.length === 0 && o.width === 0;
};
