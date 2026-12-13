import type { CSSProperties, ReactNode, Ref } from 'react';
import { PLAYTIME_SINCE, type WrappedCardId, type WrappedData } from '../../wrapped';
import { BADGE_LABELS, isBadgeId, type BadgeId } from '../../badges';
import { GAME_IDS } from '../../games/types';
import { BadgeArt } from '../BadgeMark';
import { Logo } from '../Logo';
import { ColumnBars, DotGrid, HeadToHead, RiseBars, RowBars, Sparkline, SplitBar } from './charts';
import { at, drivetrainName, fmtAt, fmtDay, fmtHM, fmtInt, gameName, gameSplit, MONTHS, MONTHS_LONG, modeName, peakIndex, winLoss } from './format';
import { useProgress } from './motion';

/**
 * THE CARDS. One per `WrappedCardId`, each a poster: an eyebrow with the card's number, one hero
 * figure, at most one supporting line and one figure. `speech` is what the live region says when
 * the card arrives: the eyebrow, the hero and the line, nothing a sighted reader would not also get
 * first.
 *
 * Each card's colour field is its CSS class (`.wr-card-<id>` in `wrapped.css`); the most-played
 * game's card adds `wr-on-<game>` (`cardClass`). Nothing here names a colour.
 *
 * Copy: labels and values. No sentences, no exclamation marks, no verdicts on the player's year.
 */

/** the day `play_counts` began counting every game (`WrappedData.community.games`) */
const COMMUNITY_GAMES_SINCE = '2026-09-25';

export interface CardView {
  /** the card's name: its progress segment and the start of what a screen reader hears */
  label: string;
  speech: string;
  body: ReactNode;
}

/**
 * How wide a hero string reads, in digit widths, for `--wr-n` (the CSS sizes the hero so `n`
 * digits fill the card's measure). A small unit (`h`, `m`) and a space count for less than a
 * digit, a comma for about a third; a dash or a `%` for a whole one.
 */
function heroWidth(text: string, units: boolean): number {
  let n = 0;
  for (const ch of text) {
    if (/\d/.test(ch)) n += 1;
    else if (ch === ' ') n += units ? 0.2 : 0.3;
    else if (/[,.]/.test(ch)) n += 0.35;
    else if (units && /[a-z]/i.test(ch)) n += 0.5;
    else n += 1;
  }
  return Math.max(2, n);
}

/** a time as its lines, `41 h` and `12 m`: each a figure and its unit, the unit set small */
const timeLines = (text: string): string[] => text.match(/\d[\d,]*\s*[a-z]+/gi) ?? [text];

function timeParts(text: string): ReactNode {
  return timeLines(text).map((ln, i) => {
    const m = /^([\d,]+)\s*(.*)$/.exec(ln);
    return (
      <span key={i} className="wr-hl">
        {m ? m[1] : ln}
        {m && <span className="wr-u">{m[2]}</span>}
      </span>
    );
  });
}

/** a hero number that counts up from 0 once; the reader gets the final value only */
function Hero({ run, text, unit, units }: { run: boolean; text: (k: number) => string; unit?: string; units?: boolean }) {
  const k = useProgress(run);
  const final = text(1);
  const width = units ? Math.max(...timeLines(final).map((ln) => heroWidth(ln, true))) : heroWidth(final, false);
  const size = { '--wr-n': width } as CSSProperties;
  return (
    <p className={`wr-hero${units ? ' stack' : ''}`} style={size}>
      <span className="ds-num" aria-hidden="true">
        {units ? timeParts(text(k)) : text(k)}
      </span>
      <span className="ds-sr">{final}</span>
      {unit && <span className="wr-hero-unit"> {unit}</span>}
    </p>
  );
}

/** a name or a game set as the hero: words, so they wrap, sized so the longest word fills the measure */
const Word = ({ text, handle }: { text: string; handle?: boolean }) => {
  const size = { '--wr-n': Math.max(4, ...text.split(/\s+/).map((w) => w.length)) } as CSSProperties;
  return (
    <p className={`wr-hero word${handle ? ' wr-handle' : ''}`} style={size}>
      {text}
    </p>
  );
};

/** `03 · Best run`: the card's place in the run, then its name; the number is not read aloud */
const Eyebrow = ({ n, children }: { n?: number; children: ReactNode }) => (
  <h2 className="wr-eyebrow">
    {n != null && (
      <span className="wr-idx ds-num" aria-hidden="true">
        {String(n).padStart(2, '0')}
        <span className="wr-sep"> · </span>
      </span>
    )}
    {children}
  </h2>
);
const Line = ({ children }: { children: ReactNode }) => <p className="wr-line">{children}</p>;

/** label/value pairs under a figure */
function Values({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="wr-values">
      {items.map((it) => (
        <div key={it.label}>
          <dt>{it.label}</dt>
          <dd className="ds-num">{it.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** the FTC mat: square tiles edge to edge, drawn behind the title and summary posters */
export const Tiles = () => <span className="wr-tiles" aria-hidden="true" />;

/** the DSIM mark and wordmark, top left of the title and summary */
export const Mark = ({ logoRef }: { logoRef?: Ref<HTMLSpanElement> }) => (
  <div className="wr-mark">
    <span ref={logoRef} className="wr-logo">
      <Logo size={40} radius={9} />
    </span>
    <span className="wr-wordmark">DSIM</span>
  </div>
);

const count = (n: number) => (k: number) => fmtInt(n * k);
/** a time mid-count in the final value's shape, so the hero keeps its two lines while it counts */
const countHM = (seconds: number, hours: boolean): string => {
  const m = Math.round(seconds / 60);
  return hours ? `${fmtInt(Math.floor(m / 60))} h ${m % 60} m` : `${m} m`;
};

/** the extra classes a card's poster wears beside `wr-card-<id>`: the game card takes its game's field */
export function cardClass(id: WrappedCardId, d: WrappedData): string {
  if (id === 'game' && d.top) return ` wr-on-${d.top.game}`;
  if (id === 'people') return d.rival ? (d.partner ? ' wr-split-people' : ' wr-only-rival') : ' wr-only-partner';
  return '';
}

/** the standing hero: `Top` set over the percentage, which counts down to it once */
function TopHero({ run, top }: { run: boolean; top: number }) {
  const k = useProgress(run);
  const size = { '--wr-n': heroWidth(`${top}%`, false) } as CSSProperties;
  return (
    <p className="wr-hero wr-tophero" style={size}>
      <span className="wr-tophero-pre" aria-hidden="true">
        Top
      </span>
      <span className="wr-tophero-n ds-num" aria-hidden="true">
        {Math.round(100 - (100 - top) * k)}%
      </span>
      <span className="ds-sr">Top {top}%</span>
    </p>
  );
}

/** `pos` is the card's 1-based place in this player's run, printed in its eyebrow */
export function cardView(id: WrappedCardId, d: WrappedData, run: boolean, summary: ReactNode, pos = 0): CardView {
  switch (id) {
    case 'title':
      return {
        label: 'Wrapped',
        speech: `DSIM Wrapped ${d.year}. ${d.handle}${d.username ? `, @${d.username}` : ''}.`,
        body: (
          <>
            <Tiles />
            <div className="wr-title">
              <Mark />
              <div className="wr-title-mid">
                <Eyebrow n={pos}>Wrapped</Eyebrow>
                <p className="wr-year ds-num">{d.year}</p>
              </div>
              <div className="wr-who">
                <p className="wr-name">{d.handle}</p>
                {d.username && <p className="wr-user ds-num">@{d.username}</p>}
              </div>
            </div>
          </>
        ),
      };

    case 'time': {
      const timed = d.totals.seconds > 0;
      const parts = gameSplit(d).map((g) => ({
        game: g.game,
        name: gameName(g.game),
        value: timed ? g.seconds : g.matches,
        text: timed ? fmtHM(g.seconds) : `${fmtInt(g.matches)}`,
      }));
      const line = `${fmtInt(d.totals.matches)} matches${timed ? ` · since ${fmtDay(PLAYTIME_SINCE)}` : ''}`;
      return {
        label: 'Time on the field',
        speech: `Time on the field. ${timed ? fmtHM(d.totals.seconds) : `${fmtInt(d.totals.matches)} matches`}. ${line}.`,
        body: (
          <>
            <Eyebrow n={pos}>{timed ? 'Time on the field' : 'Matches'}</Eyebrow>
            {timed ? (
              <Hero run={run} units text={(k) => (k >= 1 ? fmtHM(d.totals.seconds) : countHM(d.totals.seconds * k, d.totals.seconds >= 3600))} />
            ) : (
              <Hero run={run} text={count(d.totals.matches)} unit="matches" />
            )}
            {timed && <Line>{line}</Line>}
            <div className="wr-fig">
              {parts.length > 0 && <SplitBar parts={parts} label={parts.map((p) => `${p.name} ${p.text}`).join(', ')} />}
              {d.totals.practice > 0 && <Values items={[{ label: 'Practice runs', value: fmtInt(d.totals.practice) }]} />}
            </div>
          </>
        ),
      };
    }

    case 'game': {
      const top = d.top!;
      const mine = d.totals.byGame[top.game]?.matches ?? top.drivetrainMatches;
      const rows = gameSplit(d).map((g) => ({
        key: g.game,
        label: gameName(g.game),
        value: g.matches,
        text: fmtInt(g.matches),
        on: g.game === top.game,
      }));
      return {
        label: 'Most played',
        speech: `Most played. ${gameName(top.game)}. ${fmtInt(mine)} matches. ${drivetrainName(top.drivetrain)}, ${fmtInt(top.drivetrainMatches)} matches.`,
        body: (
          <>
            <Eyebrow n={pos}>Most played</Eyebrow>
            <Word text={gameName(top.game)} />
            <p className="wr-sub">
              <span className="wr-sub-n ds-num">{fmtInt(mine)}</span> matches
            </p>
            <p className="wr-chip">
              <span className="wr-chip-k">Drivetrain</span>
              <span className="ds-num">
                {drivetrainName(top.drivetrain)} · {fmtInt(top.drivetrainMatches)}
              </span>
            </p>
            <div className="wr-fig">{rows.length > 1 && <RowBars rows={rows} />}</div>
          </>
        ),
      };
    }

    case 'best': {
      const b = d.best[0];
      const what = [gameName(b.game), modeName(b.mode), drivetrainName(b.drivetrain)].join(' · ') + (b.partner ? ` · with ${at(b.partner)}` : '');
      const place = b.rank != null && b.boardSize != null ? `No. ${fmtInt(b.rank)} of ${fmtInt(b.boardSize)}` : null;
      return {
        label: 'Best run',
        speech: `Best run. ${fmtInt(b.score)}. ${what}.${place ? ` ${place}.` : ''} First run ${fmtInt(b.firstScore)}.`,
        body: (
          <>
            <Eyebrow n={pos}>Best run</Eyebrow>
            <Hero run={run} text={count(b.score)} />
            <Line>{what}</Line>
            {place && (
              <p className="wr-place ds-num">
                <span className="wr-place-no">No. {fmtInt(b.rank!)}</span> of {fmtInt(b.boardSize!)}
              </p>
            )}
            <div className="wr-fig grow">
              <RiseBars
                label={`First run ${fmtInt(b.firstScore)}, best ${fmtInt(b.score)}`}
                bars={[
                  { key: 'first', label: `First · ${fmtAt(b.firstAt, d.tz)}`, value: b.firstScore, text: fmtInt(b.firstScore) },
                  { key: 'best', label: `Best · ${fmtAt(b.at, d.tz)}`, value: b.score, text: fmtInt(b.score), on: true },
                ]}
              />
              {d.best.length > 1 && (
                <Values
                  items={d.best.slice(1, 3).map((e) => ({
                    label: `${gameName(e.game)} · ${modeName(e.mode)}`,
                    value: fmtInt(e.score),
                  }))}
                />
              )}
            </div>
          </>
        ),
      };
    }

    case 'ranked': {
      const r = d.ranked;
      const peak = r.peak ? `Peak ${fmtInt(r.peak.rating)} · ${gameName(r.peak.game)} ${r.peak.mode}` : `${fmtInt(r.matches)} matches`;
      const up = r.upset;
      const upset = up
        ? `+${fmtInt(up.gap)} · ${winLoss(up.score, up.opponentScore)}${up.opponents.length ? ` vs ${up.opponents.map(at).join(' & ')}` : ''}`
        : null;
      const seriesName = r.seriesGame && r.seriesMode ? `${gameName(r.seriesGame)} ${r.seriesMode}` : 'Rating';
      return {
        label: 'Ranked',
        speech: `Ranked. ${r.wins} wins, ${r.losses} losses. ${peak}.${upset ? ` Biggest upset ${upset}.` : ''}`,
        body: (
          <>
            <Eyebrow n={pos}>Ranked</Eyebrow>
            <Hero run={run} text={(k) => winLoss(Math.round(r.wins * k), Math.round(r.losses * k))} />
            <Line>{peak}</Line>
            <div className="wr-fig grow">
              {r.series.length >= 2 && (
                <>
                  <p className="wr-fig-label">{seriesName} rating</p>
                  <Sparkline series={r.series} label={`${seriesName} rating, from ${fmtInt(r.series[0])} to ${fmtInt(r.series[r.series.length - 1])}`} />
                </>
              )}
              {upset && <Values items={[{ label: 'Biggest upset', value: upset }]} />}
            </div>
          </>
        ),
      };
    }

    case 'people': {
      const rv = d.rival;
      const pt = d.partner;
      const parts: string[] = [];
      if (rv) parts.push(`Rival ${at(rv.name)}, ${rv.wins} wins ${rv.losses} losses in ${rv.matches} matches`);
      if (pt) parts.push(`Partner ${at(pt.name)}, ${pt.matches} matches together`);
      return {
        label: rv ? 'Rival' : 'Partner',
        speech: parts.join('. ') + '.',
        body: (
          <>
            {rv && (
              <section className="wr-half wr-half-red">
                <Eyebrow n={pos}>Rival</Eyebrow>
                <Word handle text={at(rv.name)} />
                <Line>
                  {winLoss(rv.wins, rv.losses)} · {fmtInt(rv.matches)} matches
                </Line>
                <div className="wr-fig">
                  <HeadToHead wins={rv.wins} losses={rv.losses} />
                </div>
              </section>
            )}
            {pt && (
              <section className="wr-half wr-half-blue">
                <Eyebrow n={rv ? undefined : pos}>Partner</Eyebrow>
                <Word handle text={at(pt.name)} />
                <p className="wr-together">
                  <span className="wr-together-n ds-num">{fmtInt(pt.matches)}</span>
                  <span className="wr-together-k">matches together</span>
                </p>
              </section>
            )}
          </>
        ),
      };
    }

    case 'rhythm': {
      const rh = d.rhythm;
      const pm = peakIndex(rh.byMonth);
      const items = [
        ...(pm >= 0 ? [{ label: 'Busiest month', value: `${MONTHS_LONG[pm]} · ${fmtInt(rh.byMonth[pm])}` }] : []),
        {
          label: 'Longest streak',
          value: `${fmtInt(rh.longestStreak)} ${rh.longestStreak === 1 ? 'day' : 'days'}${rh.streakEnd ? ` · to ${fmtDay(rh.streakEnd)}` : ''}`,
        },
      ];
      const hourLabels = rh.byHour.map((_, h) => (h % 6 === 0 ? String(h).padStart(2, '0') : ''));
      return {
        label: 'Rhythm',
        speech: `Rhythm. ${rh.activeDays} active days. ${items.map((i) => `${i.label} ${i.value}`).join('. ')}.`,
        body: (
          <>
            <Eyebrow n={pos}>Rhythm</Eyebrow>
            <Hero run={run} text={count(rh.activeDays)} unit="active days" />
            <Values items={items} />
            <div className="wr-fig grow">
              <p className="wr-fig-label">Matches by month</p>
              <ColumnBars
                className="months"
                values={rh.byMonth}
                labels={MONTHS.map((m) => m[0])}
                label={MONTHS.map((m, i) => `${m} ${rh.byMonth[i]}`).join(', ')}
              />
              <p className="wr-fig-label">By hour</p>
              <ColumnBars
                className="hours"
                values={rh.byHour}
                labels={hourLabels}
                label={`Busiest hour ${String(Math.max(0, peakIndex(rh.byHour))).padStart(2, '0')}:00`}
              />
            </div>
          </>
        ),
      };
    }

    case 'badges': {
      const counts = new Map<BadgeId, number>();
      for (const b of d.badges) if (isBadgeId(b.id)) counts.set(b.id, (counts.get(b.id) ?? 0) + 1);
      const list = [...counts.entries()];
      return {
        label: 'Badges',
        speech: `Badges. ${d.badges.length}. ${list.map(([id, n]) => `${BADGE_LABELS[id]}${n > 1 ? ` times ${n}` : ''}`).join(', ')}.`,
        body: (
          <>
            <Eyebrow n={pos}>Badges</Eyebrow>
            <Hero run={run} text={count(d.badges.length)} unit={d.badges.length === 1 ? 'badge' : 'badges'} />
            <div className="wr-fig grow">
              <ul className={`wr-badges${list.length === 1 ? ' one' : list.length > 4 ? ' many' : ''}`}>
                {list.map(([id, n]) => (
                  <li key={id}>
                    <BadgeArt id={id} n={n} size="xl" />
                    <span className="wr-badge-name">{BADGE_LABELS[id]}</span>
                  </li>
                ))}
              </ul>
            </div>
          </>
        ),
      };
    }

    case 'standing': {
      const s = d.standing!;
      return {
        label: 'Standing',
        speech: `Standing. Top ${s.top}% of ${fmtInt(s.population)} drivers by matches.`,
        body: (
          <>
            <Eyebrow n={pos}>Standing</Eyebrow>
            <TopHero run={run} top={s.top} />
            <Line>of {fmtInt(s.population)} drivers · by matches</Line>
            <div className="wr-fig">
              <DotGrid top={s.top} label={`Top ${s.top}%`} />
            </div>
          </>
        ),
      };
    }

    case 'community': {
      const c = d.community;
      return {
        label: `DSIM in ${d.year}`,
        speech: `DSIM in ${d.year}. ${fmtInt(c.games)} games since ${fmtDay(COMMUNITY_GAMES_SINCE)}. ${fmtInt(c.players)} players. ${fmtInt(c.hours)} hours.`,
        body: (
          <>
            <Eyebrow n={pos}>DSIM in {d.year}</Eyebrow>
            <Hero run={run} text={count(c.games)} unit="games" />
            <Line>since {fmtDay(COMMUNITY_GAMES_SINCE)}</Line>
            <dl className="wr-stats">
              <div>
                <dt>Players</dt>
                <dd className="ds-num">{fmtInt(c.players)}</dd>
              </div>
              <div>
                <dt>Hours</dt>
                <dd className="ds-num">{fmtInt(c.hours)}</dd>
              </div>
            </dl>
            <ul className="wr-bands" aria-hidden="true">
              {GAME_IDS.map((g) => (
                <li key={g} className={`wr-band wr-on-${g}`}>
                  {gameName(g)}
                </li>
              ))}
            </ul>
          </>
        ),
      };
    }

    case 'summary':
      return { label: 'Summary', speech: `Your ${d.year}.`, body: summary };
  }
}
