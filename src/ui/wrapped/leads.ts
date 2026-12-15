import type { WrappedCardId, WrappedData } from '../../wrapped';

/**
 * THE LEAD-INS: the short line each card opens on, alone and large, before it moves up into the
 * card's label. The line IS the label at rest, so a screen reader hears it once, then the value.
 *
 * Edit freely. Keep each to 2 to 5 words, factual, one phrase. `{year}` is the year.
 * A card missing here (the title) opens without one.
 */
export const LEADS = {
  time: 'You drove for',
  /** the time card when no playtime was recorded, so its hero is a match count */
  timeMatches: 'You played',
  game: 'Your most played',
  best: 'Your best run',
  ranked: 'In ranked',
  rival: 'Your rival',
  partner: 'Your partner',
  rhythm: 'When you played',
  badges: 'You earned',
  standing: 'Among every driver',
  community: 'Across DSIM',
  summary: 'Your {year}',
} as const;

/** a card's lead-in, or null when it opens without one */
export function leadOf(id: WrappedCardId, d: WrappedData): string | null {
  let s: string;
  switch (id) {
    case 'title':
      return null;
    case 'time':
      s = d.totals.seconds > 0 ? LEADS.time : LEADS.timeMatches;
      break;
    case 'people':
      s = d.rival ? LEADS.rival : LEADS.partner;
      break;
    default:
      s = LEADS[id];
  }
  return s.replace('{year}', String(d.year));
}
