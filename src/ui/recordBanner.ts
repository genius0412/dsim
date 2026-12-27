import type { RecordRankInfo } from '../net/protocol';

/**
 * WHAT THE TAG ON A RECORD RUN'S SCORE CARD SAYS.
 *
 * The versus card puts WINNER there. A record run has no opponent to beat, so the same slot
 * carries what the run was worth: a world record, a personal best, or where it placed.
 *
 * ── THE TAG HEADLINES, THE LINE UNDER THE SCORE QUALIFIES ───────────────────
 * `RecordStanding` prints the category and the rank, so nothing here repeats a fact that line
 * already carries. A world record's tag does not also say `#1`; a plain placing has no headline
 * to give, so the rank IS its tag and the line drops to the category alone.
 *
 * ── AN EMPTY STRING IS "RESERVED BUT BLANK", NOT "NO BANNER" ────────────────
 * The rank arrives after the score does, and for a signed-out run or an alpha build it never
 * arrives at all. The slot still has to hold its height through all of that, or the driver row
 * under it jumps when the server answers. The caller keeps the element and prints nothing in
 * it, exactly as the losing half of a versus board does.
 *
 * A LEAF MODULE, and DOM-free, for one reason: `npm run test:bb` imports it. `Results.tsx`
 * pulls in React, the ad slot and two dialogs, and `net/env`'s `appChannel` reads
 * `import.meta.env` at load — neither survives the headless `tsx` suite. Nothing here needs
 * either. The alpha / signed-in / still-computing distinction belongs to the LINE, not the
 * banner: all three are simply "no rank yet", and all three are blank here.
 */
export type BannerTone = 'gold' | 'quiet';

export interface ResultBanner {
  /** empty means the slot is reserved and prints nothing — see above. */
  text: string;
  /** absent is the ordinary light banner, the same one WINNER uses. */
  tone?: BannerTone;
}

/**
 * `info` is null until the server's `recordResult` lands, and forever for an anonymous run.
 */
export function recordBanner(info: RecordRankInfo | null): ResultBanner {
  // `gold` is the PODIUM gold (`--ds-podium-gold`, the placement family), not `--ds-gold`,
  // which means SUPPORTER — see "THE THREE REWARD HUES" in shell.css. A personal best takes the ordinary banner: it is the player's own
  // best, not the board's, and spending the loudest treatment on it leaves nothing for a WR.
  if (!info) return { text: '' };
  // no glyph: the podium-gold fill is already the loudest treatment on the stage and an emoji beside
  // it says the same thing twice, in a face that is not the UI's.
  if (info.isWR) return { text: 'WORLD RECORD', tone: 'gold' };
  // and no ★ on a PB either: ★ is the OWNER mark (docs/area/accounts.md), design review 06-18
  if (info.isPB) return { text: 'PERSONAL BEST' };
  return { text: `#${info.rank} OF ${info.total}`, tone: 'quiet' };
}
