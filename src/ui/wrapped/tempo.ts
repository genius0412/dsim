import type { WrappedCardId, WrappedData } from '../../wrapped';

/**
 * EACH CARD'S CUE TIMING: DOM-free, so the smoke test can hold the cards to it. Every card has its
 * own short piece of music (`score.ts`) at its own tempo and metre; the page keeps its clock on that
 * cue's bars whether the sound is on or not. A card's time is a whole number of ITS bars, a change
 * the timer makes starts on one of its bar lines, and a hero figure lands on the downbeat of its
 * `land` bar (`revealAt` in `motion.ts`). The landings sit between 3.4 s and 4.8 s, where the
 * lead-in has handed over to the label.
 */
export interface CueTime {
  /** beats a minute */
  bpm: number;
  /** beats a bar */
  beats: number;
  /** grid steps a beat: 4 where the beat is a quarter (16ths), 2 where it is an eighth (6/8) */
  div: number;
  /** the bar whose downbeat the hero lands on */
  land: number;
  /** bars the card stays up; the summary's 0 never advances */
  bars: number;
}

export const CUES: Record<WrappedCardId, CueTime> = {
  title: { bpm: 80, beats: 4, div: 4, land: 1, bars: 3 },
  time: { bpm: 120, beats: 4, div: 4, land: 2, bars: 6 },
  game: { bpm: 108, beats: 4, div: 4, land: 2, bars: 5 },
  best: { bpm: 150, beats: 4, div: 4, land: 3, bars: 7 },
  ranked: { bpm: 140, beats: 4, div: 4, land: 2, bars: 7 },
  people: { bpm: 104, beats: 4, div: 4, land: 2, bars: 5 },
  rhythm: { bpm: 126, beats: 4, div: 4, land: 2, bars: 6 },
  // 6/8: six eighths at 240 a minute, a dotted quarter at 80
  badges: { bpm: 240, beats: 6, div: 2, land: 3, bars: 7 },
  standing: { bpm: 112, beats: 4, div: 4, land: 2, bars: 6 },
  community: { bpm: 124, beats: 4, div: 4, land: 2, bars: 6 },
  summary: { bpm: 60, beats: 4, div: 4, land: 1, bars: 0 },
};

/** a bar of this card's cue, ms */
export const barMs = (id: WrappedCardId): number => (CUES[id].beats * 60000) / CUES[id].bpm;
/** when this card's hero lands, ms from the card's change: the downbeat of its `land` bar */
export const landMs = (id: WrappedCardId): number => CUES[id].land * barMs(id);

/** how many bars each card stays up; the people card with both a rival and a partner gets one more */
export function dwellBars(id: WrappedCardId, both = false): number {
  return CUES[id].bars + (id === 'people' && both ? 1 : 0);
}

/**
 * The bar grid of the card on screen, in `performance.now()` ms: its bar n starts at
 * `origin + n * bar`. The origin is the card's change (the cold open's is the title's arrival);
 * NaN until the story starts.
 */
export interface Grid {
  origin: number;
  bar: number;
}

/** the first bar line at or after `t` */
export function nextBar(g: Grid, t: number): number {
  return g.origin + Math.ceil((t - g.origin) / g.bar - 1e-9) * g.bar;
}

type Game = NonNullable<WrappedData['top']>['game'];

/** what of the player's year the music plays from: every figure 0 to 1 except the counts */
export interface ScoreData {
  /** the most-played game: the game card's sound */
  game: Game;
  /** hours played, 0 to 1 on a log scale (1 at 100 h and over) */
  hours: number;
  /** matches by local hour, 24, scaled to the busiest */
  hourly: number[];
  /** matches by month, 12, scaled to the busiest */
  monthly: number[];
  /** how big the best run reads: its place on the board, else how far it went past the first */
  best: number;
  /** ranked wins over matches, null with none */
  winRate: number | null;
  rival: boolean;
  partner: boolean;
  /** distinct badges, as the card lists them */
  badges: number;
  /** the standing's "top N %", null with none */
  top: number | null;
  /** DSIM's year, 0 to 1 on a log scale of games played */
  community: number;
}

const clamp01 = (x: number): number => (Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 0);
const scaled = (xs: number[], n: number): number[] => {
  const m = Math.max(0, ...xs);
  return Array.from({ length: n }, (_, i) => (m > 0 ? clamp01((xs[i] ?? 0) / m) : 0));
};

export function scoreData(d: WrappedData): ScoreData {
  const b = d.best[0];
  const best = !b
    ? 0.5
    : b.rank && b.boardSize
      ? clamp01(1 - (b.rank - 1) / Math.max(1, b.boardSize))
      : clamp01(b.firstScore > 0 ? Math.log2(b.score / b.firstScore) / 2 : 0.5);
  return {
    game: d.top?.game ?? 'decode',
    hours: clamp01(Math.log10(1 + d.totals.seconds / 3600) / 2),
    hourly: scaled(d.rhythm.byHour, 24),
    monthly: scaled(d.rhythm.byMonth, 12),
    best,
    winRate: d.ranked.matches > 0 ? d.ranked.wins / d.ranked.matches : null,
    rival: !!d.rival,
    partner: !!d.partner,
    badges: new Set(d.badges.map((x) => x.id)).size,
    top: d.standing?.top ?? null,
    community: clamp01(Math.log10(1 + d.community.games) / 6),
  };
}
