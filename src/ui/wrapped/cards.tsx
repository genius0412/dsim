import type { ReactNode } from 'react';
import { PLAYTIME_SINCE, type WrappedCardId, type WrappedData } from '../../wrapped';
import { BADGE_LABELS, isBadgeId, type BadgeId } from '../../badges';
import { BadgeArt } from '../BadgeMark';
import { Logo } from '../Logo';
import { ColumnBars, Percentile, RowBars, Sparkline, SplitBar } from './charts';
import { at, drivetrainName, fmtAt, fmtDay, fmtHM, fmtInt, gameName, gameSplit, MONTHS, MONTHS_LONG, modeName, peakIndex, winLoss } from './format';
import { useProgress } from './motion';

/**
 * THE CARDS. One per `WrappedCardId`, each an eyebrow, one hero figure, at most one supporting line
 * and one figure. `speech` is what the live region says when the card arrives: the eyebrow, the
 * hero and the line, nothing a sighted reader would not also get first.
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

/** a hero number that counts up from 0 once; the reader gets the final value only */
function Hero({ run, text, unit, size }: { run: boolean; text: (k: number) => string; unit?: string; size?: 'word' }) {
  const k = useProgress(run);
  return (
    <p className={`wr-hero${size === 'word' ? ' word' : ''}`}>
      <span className={size === 'word' ? undefined : 'ds-num'} aria-hidden="true">
        {text(k)}
      </span>
      <span className="ds-sr">{text(1)}</span>
      {unit && <span className="wr-hero-unit"> {unit}</span>}
    </p>
  );
}

const Eyebrow = ({ children }: { children: ReactNode }) => <h2 className="wr-eyebrow">{children}</h2>;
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

const count = (n: number) => (k: number) => fmtInt(n * k);

export function cardView(id: WrappedCardId, d: WrappedData, run: boolean, summary: ReactNode): CardView {
  switch (id) {
    case 'title':
      return {
        label: 'Wrapped',
        speech: `DSIM Wrapped ${d.year}. ${d.handle}${d.username ? `, @${d.username}` : ''}.`,
        body: (
          <div className="wr-title">
            <div className="wr-mark">
              <Logo size={40} radius={9} />
              <span className="wr-wordmark">DSIM</span>
            </div>
            <div>
              <Eyebrow>Wrapped</Eyebrow>
              <p className="wr-hero wr-year ds-num">{d.year}</p>
            </div>
            <div className="wr-who">
              <p className="wr-name">{d.handle}</p>
              {d.username && <p className="wr-user ds-num">@{d.username}</p>}
            </div>
          </div>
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
            <Eyebrow>{timed ? 'Time on the field' : 'Matches'}</Eyebrow>
            {timed ? (
              <Hero run={run} text={(k) => fmtHM(d.totals.seconds * k)} />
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
        game: g.game,
      }));
      return {
        label: 'Most played',
        speech: `Most played. ${gameName(top.game)}. ${fmtInt(mine)} matches. ${drivetrainName(top.drivetrain)}, ${fmtInt(top.drivetrainMatches)} matches.`,
        body: (
          <>
            <Eyebrow>Most played</Eyebrow>
            <Hero run={false} size="word" text={() => gameName(top.game)} />
            <Line>{fmtInt(mine)} matches</Line>
            <div className="wr-fig">
              <RowBars rows={rows} />
              <Values items={[{ label: 'Drivetrain', value: `${drivetrainName(top.drivetrain)} · ${fmtInt(top.drivetrainMatches)}` }]} />
            </div>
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
            <Eyebrow>Best run</Eyebrow>
            <Hero run={run} text={count(b.score)} />
            <Line>{what}</Line>
            {place && <p className="wr-place ds-num">{place}</p>}
            <div className="wr-fig">
              <RowBars
                rows={[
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
            <Eyebrow>Ranked</Eyebrow>
            <Hero run={run} text={(k) => winLoss(Math.round(r.wins * k), Math.round(r.losses * k))} />
            <Line>{peak}</Line>
            <div className="wr-fig">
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
              <section className="wr-person">
                <Eyebrow>Rival</Eyebrow>
                <p className="wr-hero word wr-handle">{at(rv.name)}</p>
                <Line>
                  {winLoss(rv.wins, rv.losses)} · {fmtInt(rv.matches)} matches
                </Line>
                <RowBars
                  rows={[
                    { key: 'w', label: 'Wins', value: rv.wins, text: fmtInt(rv.wins), on: true },
                    { key: 'l', label: 'Losses', value: rv.losses, text: fmtInt(rv.losses) },
                  ]}
                />
              </section>
            )}
            {pt && (
              <section className="wr-person">
                <Eyebrow>Partner</Eyebrow>
                <p className="wr-hero word wr-handle">{at(pt.name)}</p>
                <Line>{fmtInt(pt.matches)} matches together</Line>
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
            <Eyebrow>Rhythm</Eyebrow>
            <Hero run={run} text={count(rh.activeDays)} unit="active days" />
            <Values items={items} />
            <div className="wr-fig">
              <p className="wr-fig-label">Matches by month</p>
              <ColumnBars values={rh.byMonth} labels={MONTHS.map((m) => m[0])} label={MONTHS.map((m, i) => `${m} ${rh.byMonth[i]}`).join(', ')} />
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
            <Eyebrow>Badges</Eyebrow>
            <Hero run={run} text={count(d.badges.length)} unit={d.badges.length === 1 ? 'badge' : 'badges'} />
            <div className="wr-fig">
              <ul className="wr-badges">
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
            <Eyebrow>Standing</Eyebrow>
            <Hero run={run} text={(k) => `Top ${Math.round(100 - (100 - s.top) * k)}%`} />
            <Line>of {fmtInt(s.population)} drivers · by matches</Line>
            <div className="wr-fig">
              <Percentile top={s.top} label={`Top ${s.top}%`} />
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
            <Eyebrow>DSIM in {d.year}</Eyebrow>
            <Hero run={run} text={count(c.games)} unit="games" />
            <Line>since {fmtDay(COMMUNITY_GAMES_SINCE)}</Line>
            <div className="wr-fig">
              <Values
                items={[
                  { label: 'Players', value: fmtInt(c.players) },
                  { label: 'Hours', value: fmtInt(c.hours) },
                ]}
              />
            </div>
          </>
        ),
      };
    }

    case 'summary':
      return { label: 'Summary', speech: `Your ${d.year}.`, body: summary };
  }
}
