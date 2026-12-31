import type { Alliance, ScoreBreakdown, World } from './types';
import { recomputeTotal } from './sim/scoring';

/**
 * AN ALLIANCE'S SCORE AS A MATCH STILL BEING PLAYED SHOWS IT: everything earned, a red card's void left off.
 * The sim zeroes the total the moment the card is given. The card is told then, in words; what it takes waits for the results.
 * Display only: the world, the checksum, the wire and the replay keep the voided score.
 */
export function earnedScore(world: World, a: Alliance): ScoreBreakdown {
  const s = world.match.scores[a];
  if (!s.voided) return s;
  const out = { ...s, voided: false };
  if (world.biobuzz) out.total = world.biobuzz.points[a] + s.foulPoints;
  // Chain Reaction gives no card, and its own total never reads the void
  else if (!world.chain) recomputeTotal(out);
  return out;
}
