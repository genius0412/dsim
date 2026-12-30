/** thrown by `spendFit` when a robot needs a longer search than its caller allows */
class FitSearchTooLong extends Error {}
let left = Infinity;
/**
 * `fn`, with at most `most` tries of the nearest-fit search (`nearest`, BIOBUZZ `deck.ts`), or null where it needs more.
 * Only the server's doors call this (`src/net/fitDoor.ts`, `sanitizeReplay`): the builder, a match and a replay being
 * played search as far as they need, so a limit changes who is let in and never which robot the search answers with.
 */
export function boundedFit<T>(most: number, fn: () => T): T | null {
  left = most;
  try {
    return fn();
  } catch (e) {
    if (e instanceof FitSearchTooLong) return null;
    throw e;
  } finally {
    left = Infinity;
  }
}
/** one placing tried */
export function spendFit(): void {
  if (--left < 0) throw new FitSearchTooLong();
}
