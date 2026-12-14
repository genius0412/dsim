import type { CSSProperties, ReactNode, Ref } from 'react';
import { PLAYTIME_SINCE, type WrappedCardId, type WrappedData } from '../../wrapped';
import { BADGE_LABELS, isBadgeId, type BadgeId } from '../../badges';
import { GAME_IDS } from '../../games/types';
import { BadgeArt } from '../BadgeMark';
import { Logo } from '../Logo';
import { ColumnBars, DotGrid, dotsBeat, HeadToHead, RiseBars, RowBars, Sparkline, SplitBar } from './charts';
import { at, drivetrainName, fmtAt, fmtDay, fmtHM, fmtInt, gameName, gameSplit, MONTHS, MONTHS_LONG, modeName, peakIndex, winLoss } from './format';
import { BLOBS, stampAngle } from './motion';

/**
 * THE CARDS. One per `WrappedCardId`, each a poster: an eyebrow with the card's number, one hero
 * figure, at most one supporting line and one figure. `speech` is what the live region says when
 * the card arrives: the eyebrow, the hero and the line, nothing a sighted reader would not also get
 * first.
 *
 * Each card's colour field is its CSS class (`.wr-card-<id>` in `wrapped.css`); the most-played
 * game's card adds `wr-on-<game>` (`cardClass`). Nothing here names a colour.
 *
 * Every card plays in when it arrives, in three beats: SETUP (the eyebrow and the context line, the
 * background settles), REVEAL (the hero lands: placeholders, a count or a slot roll, a punch) and
 * HOLD (only slow drift). The motion is CSS (`wrapped.css`) and the card script (`stage.ts`); the
 * markup carries only the hooks: `--wr-i` / `--wr-w` are indices a stagger reads, a `Count`'s
 * `data-wr-at`/`-dur` are its beat, `data-wr-src` marks a figure the summary assembles from. A card
 * has a count-up OR a slot roll, never both. Text a screen reader should read is ONE real node, and
 * the moving copy is `aria-hidden` (`K`, `Digits`, `Count`).
 *
 * Copy: labels and values. No sentences, no exclamation marks, no verdicts on the player's year.
 */

/** the title's lit tile (`Tiles`): the right-hand column, level with the mark */
const TITLE_LIT = 17;

/** the day `play_counts` began counting every game (`WrappedData.community.games`) */
const COMMUNITY_GAMES_SINCE = '2026-09-25';

export interface CardView {
  /** the card's name: its progress segment and the start of what a screen reader hears */
  label: string;
  speech: string;
  body: ReactNode;
}

const idx = (i: number): CSSProperties => ({ '--wr-i': i }) as CSSProperties;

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

/**
 * KINETIC TYPE. A line of copy as words that each rise out of a mask, one after another. The words
 * are `aria-hidden` visual copies and the line is ONE real text node (`.ds-sr`), so a screen reader
 * reads the sentence and never the pieces.
 */
export function K({ text }: { text: string }) {
  const words = text.split(' ');
  return (
    <>
      <span className="ds-sr">{text}</span>
      <span className="wr-k" aria-hidden="true">
        {words.map((w, i) => (
          <span key={i}>
            {i > 0 && ' '}
            <span className="wr-kw">
              <span className="wr-kwi" style={{ '--wr-w': i } as CSSProperties}>
                {w}
              </span>
            </span>
          </span>
        ))}
      </span>
    </>
  );
}

/** the cells of one rolling digit: 0–9 twice and a 0, so it can spin a full turn and still overshoot */
const CELLS = '0\n1\n2\n3\n4\n5\n6\n7\n8\n9\n0\n1\n2\n3\n4\n5\n6\n7\n8\n9\n0';

/**
 * A figure as a row of SLOTS: each digit is a column that spins and settles on its value with a
 * small overshoot (`wr-roll`, a `transform`); the rest (commas, dashes, `%`) stand still. Visual
 * only: the caller carries the real text.
 */
function Digits({ text }: { text: string }) {
  let k = 0;
  return (
    <>
      {[...text].map((ch, i) =>
        /\d/.test(ch) ? (
          <span key={i} className="wr-d" style={{ '--wr-v': Number(ch), '--wr-k': k++ } as CSSProperties}>
            <span className="wr-d-col">{CELLS}</span>
          </span>
        ) : (
          <span key={i} className="wr-ch">
            {ch}
          </span>
        ),
      )}
    </>
  );
}

/** a count-up's beat: when it starts and how long it runs, in ms from the card's start, and its punch */
type Beat = readonly [at: number, dur: number, punch?: number];

/**
 * A figure that COUNTS UP when its card arrives (`stage.ts`): dim zero placeholders, then the count,
 * then a punch. It renders its final value, so with no script (reduced motion) it is simply there.
 */
function Count({ text, beat }: { text: string; beat: Beat }) {
  return (
    <span className="wr-cnt" data-wr-text={text} data-wr-at={beat[0]} data-wr-dur={beat[1]} data-wr-punch={beat[2]}>
      <span className="wr-cnt-z" />
      <span>{text}</span>
    </span>
  );
}

/** a time's lines (`41 h`, `12 m`): the figure and the unit set small beside it */
function timeParts(text: string, num: (t: string) => ReactNode): ReactNode {
  return timeLines(text).map((ln, i) => {
    const m = /^([\d,]+)\s*(.*)$/.exec(ln);
    return (
      <span key={i} className="wr-hl">
        {num(m ? m[1] : ln)}
        {m && <span className="wr-u">{m[2]}</span>}
      </span>
    );
  });
}

/**
 * A hero figure: its digits roll in slots and settle (`roll`), or it counts up (`count`); either
 * way it punches as it lands, and the reader gets the final value only. `src` names it for the
 * summary's assembly.
 */
function Hero({ text, unit, units, count, src }: { text: string; unit?: string; units?: boolean; count?: Beat; src?: string }) {
  const width = units ? Math.max(...timeLines(text).map((ln) => heroWidth(ln, true))) : heroWidth(text, false);
  const size = { '--wr-n': width, '--wr-nd': Math.max(0, text.replace(/\D/g, '').length - 1) } as CSSProperties;
  const num = (t: string): ReactNode => (count ? <Count text={t} beat={count} /> : <Digits text={t} />);
  return (
    <p className={`wr-hero${count ? '' : ' roll'}${units ? ' stack' : ''}${units && timeLines(text).length === 1 ? ' one' : ''}`} style={size}>
      <span className="ds-sr">{text}</span>
      <span className="ds-num" aria-hidden="true" data-wr-src={src}>
        {units ? timeParts(text, num) : num(text)}
      </span>
      {unit && (
        <span className="wr-hero-unit">
          <K text={unit} />
        </span>
      )}
    </p>
  );
}

/** a name or a game set as the hero: words, so they wrap, sized so the longest word fills the measure */
const Word = ({ text, handle, src }: { text: string; handle?: boolean; src?: string }) => {
  const size = { '--wr-n': Math.max(4, ...text.split(/\s+/).map((w) => w.length)) } as CSSProperties;
  return (
    <p className={`wr-hero word${handle ? ' wr-handle' : ''}`} style={size} data-wr-src={src}>
      <K text={text} />
    </p>
  );
};

/** `03 · Best run`: the card's place in the run, then its name; the number is not read aloud */
export const Eyebrow = ({ n, children }: { n?: number; children: string }) => (
  <h2 className="wr-eyebrow">
    {n != null && (
      <span className="wr-idx ds-num" aria-hidden="true">
        {String(n).padStart(2, '0')}
        <span className="wr-sep"> · </span>
      </span>
    )}
    <K text={children} />
  </h2>
);
const Line = ({ children, src }: { children: string; src?: string }) => (
  <p className="wr-line" data-wr-src={src}>
    <K text={children} />
  </p>
);

/** label/value pairs under a figure */
function Values({ items }: { items: { label: string; value: ReactNode; src?: string }[] }) {
  return (
    <dl className="wr-values">
      {items.map((it, i) => (
        <div key={it.label} style={idx(i)}>
          <dt>{it.label}</dt>
          <dd className="ds-num" data-wr-src={it.src}>
            {it.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * The FTC mat: 6-wide square tiles that assemble one by one, behind the title and summary. `lit`
 * is one tile drawn solid: on the title it is the shape that becomes the time card's bar.
 */
export const Tiles = ({ lit }: { lit?: number }) => (
  <span className="wr-tiles" aria-hidden="true">
    {Array.from({ length: 78 }, (_, i) => (
      // a tile's turn is its column plus its row counted from the card's foot
      <i key={i} className={i === lit ? 'lit' : undefined} style={{ '--wr-t': (i % 6) + (12 - Math.floor(i / 6)) } as CSSProperties} />
    ))}
  </span>
);

/**
 * DEPTH, behind every card: two to four soft shapes (`BLOBS`) drifting slowly, and one grain layer
 * over them. The grain is one tile drawn once on a canvas (`grain.ts`), never an animated filter;
 * the shapes are radial gradients, so nothing is blurred.
 */
export const Depth = ({ id }: { id: string }) => (
  <span className="wr-depth" aria-hidden="true">
    {(BLOBS[id] ?? []).map(([x, y, s], i) => (
      <i key={i} style={{ '--wr-bx': x, '--wr-by': y, '--wr-bs': s, '--wr-i': i } as CSSProperties} />
    ))}
    <b />
  </span>
);

/** the title's band of game words, two rows running opposite ways behind the year, very faint */
function WordBand() {
  const run = `${GAME_IDS.map(gameName).join(' · ')} · `.repeat(3);
  return (
    <span className="wr-wordband" aria-hidden="true">
      <span>{run}</span>
      <span>{run}</span>
    </span>
  );
}

/** the DSIM mark and wordmark, top left of the title and summary */
export const Mark = ({ logoRef }: { logoRef?: Ref<HTMLSpanElement> }) => (
  <div className="wr-mark">
    <span ref={logoRef} className="wr-logo">
      <Logo size={40} radius={9} />
    </span>
    <span className="wr-wordmark">DSIM</span>
  </div>
);

/** the year as two stacked lines, each rising out of its own mask: it fits the card, nothing runs off it */
function YearStack({ year }: { year: number }) {
  const s = String(year);
  const half = Math.ceil(s.length / 2);
  return (
    <p className="wr-year ds-num">
      <span className="ds-sr">{s}</span>
      <span aria-hidden="true">
        {[s.slice(0, half), s.slice(half)].map((ln, i) => (
          <span key={i} className="wr-yl">
            <span className="wr-yli" style={{ '--wr-w': i } as CSSProperties}>
              {ln}
            </span>
          </span>
        ))}
      </span>
    </p>
  );
}

/** the extra classes a card's poster wears beside `wr-card-<id>`: the game card takes its game's field */
export function cardClass(id: WrappedCardId, d: WrappedData): string {
  if (id === 'game' && d.top) return ` wr-on-${d.top.game}`;
  if (id === 'people') return d.rival ? (d.partner ? ' wr-split-people' : ' wr-only-rival') : ' wr-only-partner';
  return '';
}

/** the standing hero: `Top` set over the percentage, which punches in once the dots have filled */
function TopHero({ top, me }: { top: number; me: number }) {
  const size = { '--wr-n': heroWidth(`${top}%`, false), '--wr-me': me } as CSSProperties;
  return (
    <p className="wr-hero wr-tophero" style={size}>
      <span className="wr-tophero-pre" aria-hidden="true">
        Top
      </span>
      <span className="wr-tophero-n ds-num" aria-hidden="true" data-wr-src="standing">
        {top}%
      </span>
      <span className="ds-sr">Top {top}%</span>
    </p>
  );
}

/** `pos` is the card's 1-based place in this player's run, printed in its eyebrow */
export function cardView(id: WrappedCardId, d: WrappedData, summary: ReactNode, pos = 0): CardView {
  switch (id) {
    case 'title':
      return {
        label: 'Wrapped',
        speech: `DSIM Wrapped ${d.year}. ${d.handle}${d.username ? `, @${d.username}` : ''}.`,
        body: (
          <>
            <Tiles lit={TITLE_LIT} />
            <WordBand />
            <div className="wr-title">
              <Mark />
              <div className="wr-title-mid">
                <Eyebrow n={pos}>Wrapped</Eyebrow>
                <YearStack year={d.year} />
              </div>
              <div className="wr-who">
                <p className="wr-name">
                  <K text={d.handle} />
                </p>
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
              <Hero units text={fmtHM(d.totals.seconds)} count={[650, 1350, 1.12]} src="time" />
            ) : (
              <Hero text={fmtInt(d.totals.matches)} unit="matches" count={[650, 1350, 1.12]} src="matches" />
            )}
            {timed && <Line src="matches">{line}</Line>}
            <div className="wr-fig">
              {parts.length > 0 && <SplitBar parts={parts} top={d.top?.game} label={parts.map((p) => `${p.name} ${p.text}`).join(', ')} />}
              {d.totals.practice > 0 && <Values items={[{ label: 'Practice runs', value: fmtInt(d.totals.practice), src: 'practice' }]} />}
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
            <span className="wr-rings" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <Eyebrow n={pos}>Most played</Eyebrow>
            <Word text={gameName(top.game)} src="top" />
            <Hero text={fmtInt(mine)} unit="matches" />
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
            <Hero text={fmtInt(b.score)} src="best" />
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
            <Hero text={winLoss(r.wins, r.losses)} src="ranked" />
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
                <Depth id="red" />
                <Eyebrow n={pos}>Rival</Eyebrow>
                <Word handle text={at(rv.name)} />
                <Line>{`${winLoss(rv.wins, rv.losses)} · ${fmtInt(rv.matches)} matches`}</Line>
                <div className="wr-fig">
                  <HeadToHead wins={rv.wins} losses={rv.losses} />
                </div>
              </section>
            )}
            {pt && (
              <section className="wr-half wr-half-blue">
                <Depth id="blue" />
                <Eyebrow n={rv ? undefined : pos}>Partner</Eyebrow>
                <Word handle text={at(pt.name)} />
                <p className="wr-together">
                  <span className="ds-sr">{fmtInt(pt.matches)}</span>
                  <span className="wr-together-n ds-num" aria-hidden="true">
                    <Digits text={fmtInt(pt.matches)} />
                  </span>
                  <span className="wr-together-k">
                    <K text="matches together" />
                  </span>
                </p>
              </section>
            )}
            {rv && pt && <span className="wr-flash" aria-hidden="true" />}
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
            <Hero text={fmtInt(rh.activeDays)} unit="active days" count={[600, 1000, 1.12]} src="days" />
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
            <Hero text={fmtInt(d.badges.length)} unit={d.badges.length === 1 ? 'badge' : 'badges'} count={[600, 800, 1.12]} />
            <div className="wr-fig grow">
              <ul className={`wr-badges${list.length === 1 ? ' one' : list.length > 4 ? ' many' : ''}`}>
                {list.map(([id, n], i) => (
                  <li key={id} style={{ '--wr-i': i, '--wr-r': `${stampAngle(id)}deg` } as CSSProperties}>
                    <span className="wr-stamp">
                      <BadgeArt id={id} n={n} size="xl" />
                    </span>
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
      const me = dotsBeat(s.top);
      return {
        label: 'Standing',
        speech: `Standing. Top ${s.top}% of ${fmtInt(s.population)} drivers by matches.`,
        body: (
          <>
            <Eyebrow n={pos}>Standing</Eyebrow>
            <TopHero top={s.top} me={me} />
            <Line>{`of ${fmtInt(s.population)} drivers · by matches`}</Line>
            <div className="wr-fig">
              <DotGrid top={s.top} me={me} label={`Top ${s.top}%`} />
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
            <Eyebrow n={pos}>{`DSIM in ${d.year}`}</Eyebrow>
            <Hero text={fmtInt(c.games)} unit="games" count={[700, 1600, 1.2]} />
            <Line>{`since ${fmtDay(COMMUNITY_GAMES_SINCE)}`}</Line>
            <dl className="wr-stats">
              <div>
                <dt>Players</dt>
                <dd className="ds-num">
                  <span className="ds-sr">{fmtInt(c.players)}</span>
                  <span aria-hidden="true">
                    <Count text={fmtInt(c.players)} beat={[900, 1000, 1.1]} />
                  </span>
                </dd>
              </div>
              <div style={idx(1)}>
                <dt>Hours</dt>
                <dd className="ds-num">
                  <span className="ds-sr">{fmtInt(c.hours)}</span>
                  <span aria-hidden="true">
                    <Count text={fmtInt(c.hours)} beat={[1050, 1000, 1.1]} />
                  </span>
                </dd>
              </div>
            </dl>
            <span className="wr-flash" aria-hidden="true" />
            <ul className="wr-bands" aria-hidden="true">
              {GAME_IDS.map((g, i) => (
                <li key={g} className={`wr-band wr-on-${g}`} style={idx(i)}>
                  <span>{gameName(g)}</span>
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
