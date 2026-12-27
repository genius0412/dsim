import type { WrappedData } from '../../wrapped';

/**
 * TWO SAMPLE YEARS, for drawing the page without a database: `full` has every card, `short` is a
 * player under `WRAPPED_MIN_MATCHES`. Read only through `sampleWrapped()` (`source.ts`), which
 * answers on localhost alone. The numbers add up the way the server's do (per-game matches and
 * seconds sum to the totals, months sum to the matches), so a card that sums them is checked too.
 *
 * Pure data, no DOM: `npm test` imports it to pin `wrappedCards`.
 */

const COMMUNITY: WrappedData['community'] = { games: 184_230, players: 3_812, hours: 9_460 };

export const SAMPLE_FULL: WrappedData = {
  year: 2026,
  generatedAt: '2026-12-14T15:02:11Z',
  tz: 'America/New_York',
  handle: 'Ada Rivers',
  username: 'adarivers',
  totals: {
    matches: 312,
    practice: 48,
    seconds: 148_320,
    byGame: {
      decode: { matches: 121, seconds: 52_380 },
      chain: { matches: 48, seconds: 19_740 },
      biobuzz: { matches: 143, seconds: 76_200 },
    },
  },
  top: { game: 'biobuzz', drivetrain: 'mecanum', drivetrainMatches: 118 },
  best: [
    {
      game: 'biobuzz',
      mode: 'solo',
      drivetrain: 'mecanum',
      score: 214,
      at: '2026-11-29T21:14:00Z',
      firstScore: 86,
      firstAt: '2026-09-14T23:02:00Z',
      rank: 4,
      boardSize: 1_203,
      partner: null,
    },
    {
      game: 'decode',
      mode: 'duo',
      drivetrain: 'swerve',
      score: 176,
      at: '2026-10-18T19:40:00Z',
      firstScore: 92,
      firstAt: '2026-08-11T17:20:00Z',
      rank: 12,
      boardSize: 388,
      partner: { username: 'kestrel', handle: 'Kestrel' },
    },
    {
      game: 'chain',
      mode: 'solo',
      drivetrain: 'tank',
      score: 141,
      at: '2026-09-02T00:15:00Z',
      firstScore: 64,
      firstAt: '2026-07-28T22:05:00Z',
      rank: null,
      boardSize: null,
      partner: null,
    },
  ],
  ranked: {
    matches: 59,
    wins: 37,
    losses: 22,
    peak: { rating: 1_648, game: 'decode', mode: '1v1', at: '2026-11-21T01:30:00Z' },
    upset: {
      gap: 212,
      game: 'decode',
      mode: '2v2',
      score: 96,
      opponentScore: 84,
      opponents: [
        { username: 'voltline', handle: 'Voltline' },
        { username: 'mira_k', handle: 'Mira K' },
      ],
      at: '2026-10-30T23:48:00Z',
    },
    series: [
      1500, 1514, 1503, 1521, 1536, 1529, 1544, 1538, 1552, 1547, 1561, 1575, 1566, 1580, 1572, 1589, 1597, 1584, 1601,
      1593, 1608, 1615, 1603, 1619, 1611, 1626, 1634, 1622, 1637, 1629, 1641, 1633, 1645, 1648, 1636, 1640, 1627, 1635,
      1624, 1631,
    ],
    seriesGame: 'decode',
    seriesMode: '1v1',
  },
  rival: { name: { username: 'voltline', handle: 'Voltline' }, matches: 14, wins: 8, losses: 6 },
  partner: { name: { username: 'kestrel', handle: 'Kestrel' }, matches: 27 },
  rhythm: {
    byMonth: [0, 0, 0, 0, 0, 0, 6, 31, 58, 84, 97, 36],
    byHour: [2, 1, 0, 0, 0, 0, 0, 1, 2, 3, 4, 6, 8, 10, 12, 16, 22, 30, 38, 44, 42, 34, 24, 13],
    activeDays: 71,
    longestStreak: 9,
    streakEnd: '2026-11-03',
  },
  badges: [
    { id: 'ranked-silver', reason: 'Act 1 · DECODE 1v1', at: '2026-10-01T00:00:00Z' },
    { id: 'record-holder', reason: 'Season 2 · BIOBUZZ solo', at: '2026-11-15T00:00:00Z' },
    { id: 'record-holder', reason: 'Season 2 · DECODE duo', at: '2026-11-15T00:00:00Z' },
    { id: 'stargazer', reason: 'GitHub star', at: '2026-08-20T00:00:00Z' },
  ],
  standing: { top: 4, population: 3_812 },
  community: COMMUNITY,
};

export const SAMPLE_SHORT: WrappedData = {
  year: 2026,
  generatedAt: '2026-12-14T15:02:11Z',
  tz: 'Europe/London',
  handle: 'Theo',
  username: 'theo_drives',
  totals: {
    matches: 3,
    practice: 6,
    seconds: 1_140,
    byGame: {
      decode: { matches: 3, seconds: 1_140 },
      chain: { matches: 0, seconds: 0 },
      biobuzz: { matches: 0, seconds: 0 },
    },
  },
  top: { game: 'decode', drivetrain: 'mecanum', drivetrainMatches: 3 },
  best: [
    {
      game: 'decode',
      mode: 'solo',
      drivetrain: 'mecanum',
      score: 58,
      at: '2026-12-06T16:10:00Z',
      firstScore: 31,
      firstAt: '2026-12-05T15:40:00Z',
      rank: null,
      boardSize: null,
      partner: null,
    },
  ],
  ranked: { matches: 0, wins: 0, losses: 0, peak: null, upset: null, series: [], seriesGame: null, seriesMode: null },
  rival: null,
  partner: null,
  rhythm: {
    byMonth: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3],
    byHour: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 1, 0, 0, 0, 0, 0, 0, 0],
    activeDays: 2,
    longestStreak: 2,
    streakEnd: '2026-12-06',
  },
  badges: [],
  standing: { top: 88, population: 3_812 },
  community: COMMUNITY,
};

export const WRAPPED_SAMPLES = { full: SAMPLE_FULL, short: SAMPLE_SHORT } as const;
export type WrappedSampleName = keyof typeof WRAPPED_SAMPLES;
