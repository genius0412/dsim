import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useListTop } from './pageScroll';
import {
  type MatchHistoryEntry,
  type MatchHistoryOpts,
  type MatchHistoryPage,
  type MatchHistoryPlayer,
} from '../net/api';
import { SupporterBadge } from './SupporterBadge';
import { BadgeMarks } from './BadgeMark';
import { fmtDay, fmtDayTime } from './fmtDate';
import { PhoneRow, PhoneRows } from './PhoneRows';

export type TypeFilter = NonNullable<MatchHistoryOpts['type']>;
type ResultFilter = NonNullable<MatchHistoryOpts['result']>;

export const TYPE_OPTS: { id: TypeFilter; label: string }[] = [
  { id: 'all', label: 'All types' },
  { id: 'ranked', label: 'Ranked' },
  { id: 'custom', label: 'Custom' },
  { id: 'solo', label: 'Solo runs' },
  { id: 'duo', label: 'Duo runs' },
];
const RESULT_OPTS: { id: ResultFilter; label: string }[] = [
  { id: 'all', label: 'Any result' },
  { id: 'win', label: 'Wins' },
  { id: 'loss', label: 'Losses' },
];
const PAGE_SIZES = [10, 25, 50];

function typeLabel(r: MatchHistoryEntry): string {
  if (r.kind === 'record') return r.mode === 'duo' ? 'Duo run' : 'Solo run';
  return `${r.ranked ? 'Ranked' : 'Custom'} ${r.mode.toUpperCase()}`;
}

/** one clickable @username (plain text if the player has no username yet), with
 * the supporter/staff badge beside it.
 *
 * The badge is a SIBLING of the link, never a child: `.mh-player.link:hover`
 * draws its underline on the element itself, so a badge inside would get
 * underlined along with the name — and a badge decorates a name rather than
 * being part of one. */
function PlayerLink({
  p,
  onOpenProfile,
}: {
  p: MatchHistoryPlayer;
  onOpenProfile?: (username: string) => void;
}) {
  const cls = `mh-player ${p.alliance ? `al-${p.alliance}` : ''}`;
  /* badge THEN title, exactly as `Leaderboard`'s `DriverName` composes them — a row here
     and a row there name the same people, and the two must not disagree about what they
     are wearing. Both are siblings of the link for the underline reason above. */
  const badge = (
    <>
      <SupporterBadge supporter={p.supporter} role={p.role} />
      <BadgeMarks badges={p.badges} />
    </>
  );
  if (p.username && onOpenProfile) {
    return (
      <>
        <button
          className={`${cls} link`}
          onClick={(e) => {
            e.stopPropagation();
            onOpenProfile(p.username!);
          }}
        >
          {p.handle}
        </button>
        {badge}
      </>
    );
  }
  return (
    <>
      <span className={cls}>{p.handle}</span>
      {badge}
    </>
  );
}

/** the players cell — versus shows red vs blue; a record run lists the driver(s) */
function Players({
  r,
  onOpenProfile,
}: {
  r: MatchHistoryEntry;
  onOpenProfile?: (username: string) => void;
}) {
  // an alliance with no signed-in driver (a guest, bots, or nobody) has no rows to name
  const join = (ps: MatchHistoryPlayer[]) =>
    !ps.length ? <span className="ds-muted">—</span> : ps.map((p, i) => (
      <span key={p.userId}>
        {i > 0 && <span className="mh-sep">, </span>}
        <PlayerLink p={p} onOpenProfile={onOpenProfile} />
      </span>
    ));
  if (r.kind === 'versus') {
    const red = r.players.filter((p) => p.alliance === 'red');
    const blue = r.players.filter((p) => p.alliance === 'blue');
    return (
      <span className="mh-players">
        {/* the alliance is named in a FILLED chip, never by the names' ink alone (DESIGN.md) */}
        <span className="mh-side">
          <span className="ds-chip red mh-al">Red</span>
          {join(red)}
        </span>
        <span className="mh-vs">vs</span>
        <span className="mh-side">
          <span className="ds-chip blue mh-al">Blue</span>
          {join(blue)}
        </span>
      </span>
    );
  }
  return <span className="mh-players">{join(r.players)}</span>;
}

/** the score cell — a versus match shows BOTH alliances' final totals (red vs
 * blue, winner emphasised); a record run shows the single run score. */
function ScoreCell({ r }: { r: MatchHistoryEntry }) {
  if (r.kind === 'versus' && r.redScore != null && r.blueScore != null) {
    const redWon = r.redScore > r.blueScore;
    const blueWon = r.blueScore > r.redScore;
    return (
      <span className="mh-vscore">
        <span className={`al-red${redWon ? ' w' : ''}`}>{r.redScore}</span>
        <span className="mh-vscore-dash">–</span>
        <span className={`al-blue${blueWon ? ' w' : ''}`}>{r.blueScore}</span>
      </span>
    );
  }
  return <span>{r.score}</span>;
}

/** one match as a phone's row, from the side of the player whose list it is */
function PhoneMatch({ r, userId, onWatch, onOpenProfile }: { r: MatchHistoryEntry; userId?: string; onWatch?: (replayId: string) => void; onOpenProfile?: (username: string) => void }) {
  const run = r.kind === 'record';
  const side = r.players.find((p) => p.userId === userId)?.alliance;
  const others = r.players.filter((p) => p.userId !== userId && (run || p.alliance !== side)).map((p) => p.handle).join(', ');
  const type = run ? typeLabel(r) : `${r.ranked ? 'Ranked' : 'Custom'} ${r.mode}`;
  const title = run ? type : others ? `vs ${others}` : type;
  const day = fmtDay(r.createdAt);
  const both = r.redScore != null && r.blueScore != null;
  const value = run || !both ? r.score : side === 'blue' ? `${r.blueScore}–${r.redScore}` : `${r.redScore}–${r.blueScore}`;
  return (
    <PhoneRow
      word={run ? 'Run' : r.won == null ? 'Tie' : r.won ? 'Win' : 'Loss'}
      tone={run || r.won == null ? undefined : r.won ? 'win' : 'loss'}
      title={title}
      sub={run ? (others ? `${day} · with ${others}` : day) : others ? `${day} · ${type}` : day}
      value={value}
      actions={
        r.replayId &&
        onWatch && (
          <button className="ds-btn small ph-row-act" aria-label={`Watch the replay, ${title}, ${value}`} onClick={() => onWatch(r.replayId!)}>
            <span aria-hidden="true">▶</span>
          </button>
        )
      }
    >
      <Players r={r} onOpenProfile={onOpenProfile} />
      <span>{fmtDayTime(r.createdAt)}</span>
      {r.eloBefore != null && r.eloAfter != null && (
        <span>
          Rating {r.eloBefore} to {r.eloAfter} <b>({r.eloAfter >= r.eloBefore ? '+' : '−'}{Math.abs(r.eloAfter - r.eloBefore)})</b>
        </span>
      )}
    </PhoneRow>
  );
}

/**
 * Paginated, filterable match history for a player — the core of the Career page
 * and public profiles. Shows every persisted game (ranked + custom versus AND
 * solo/duo record runs) with a timestamp, who played (clickable @usernames),
 * result (WIN green / LOSS red), the final scores of BOTH teams, rating Δ, and a
 * Watch-replay link. Filter by type/result and page through with a "show N"
 * selector — nothing dumps the whole history at once. The SEASON is controlled by
 * the parent Career view (one Act/Season picker drives both the stats panel and
 * this list); `fetchPage` is bound to a user id (Career) or username (profile).
 */
export function MatchHistory({
  fetchPage,
  season,
  seasonLabel,
  onWatch,
  onOpenProfile,
  head,
  type: typeProp,
  slim = false,
  phone = false,
  userId,
}: {
  fetchPage: (opts: MatchHistoryOpts) => Promise<MatchHistoryPage>;
  /** the selected period's balance_version, or null for the live season */
  season: number | null;
  /** "Act X · Season Y" label for the empty-state copy */
  seasonLabel: string;
  onWatch?: (replayId: string) => void;
  onOpenProfile?: (username: string) => void;
  /** the panel header's contents in place of "Match history" (My records puts its type picker here) */
  head?: ReactNode;
  /** the type, when the caller owns the picker (My records); the list's own select is then not drawn */
  type?: TypeFilter;
  /** MY RECORDS' FORM: no Result filter and no page-size select, 20 a page (`docs/records-redesign.md`) */
  slim?: boolean;
  /** a phone's own page: one-line rows (`PhoneRows.tsx`) in place of the table */
  phone?: boolean;
  /** whose history it is, so a phone's row can say who they played and put their score first */
  userId?: string;
}) {
  const [ownType, setType] = useState<TypeFilter>('all');
  const type = typeProp ?? ownType;
  const [result, setResult] = useState<ResultFilter>('all');
  const [pageSize, setPageSize] = useState(slim ? 20 : 25);
  const [offset, setOffset] = useState(0);

  const [page, setPage] = useState<MatchHistoryPage | null>(null);
  const [status, setStatus] = useState<'loading' | 'ok' | 'error'>('loading');
  /** bumped by Try again: re-runs the fetch effect */
  const [retry, setRetry] = useState(0);
  // A FILTER OR A PAGE TURN REPLACES THE ROWS (`pageScroll.ts`, rule 4): the table's own scroller goes to
  // its first row, and the page moves only when the list's top is above the visible area (Next is under
  // the rows, so a long page brings the list back to its top)
  const listRef = useRef<HTMLDivElement>(null);
  useListTop(`${type}|${result}|${pageSize}|${offset}|${season ?? ''}`, listRef);

  // a period switch resets to the first page (the old offset may exceed the count), and so does a
  // type the caller changed
  useEffect(() => {
    setOffset(0);
  }, [season, typeProp]);

  useEffect(() => {
    let alive = true;
    setStatus('loading');
    fetchPage({ season: season ?? undefined, offset, limit: pageSize, type, result })
      .then((p) => {
        if (!alive) return;
        setPage(p);
        setStatus('ok');
      })
      .catch((e: unknown) => {
        if (!alive) return;
        // the raw text ("Failed to fetch", "HTTP 502") is for the console, not the panel (07-04)
        console.warn('[match history] load failed:', e);
        setStatus('error');
      });
    return () => {
      alive = false;
    };
  }, [fetchPage, season, offset, pageSize, type, result, retry]);

  // any filter change resets to the first page
  const changeType = (t: TypeFilter) => {
    setType(t);
    setOffset(0);
  };
  const changeResult = (r: ResultFilter) => {
    setResult(r);
    setOffset(0);
  };
  const changeSize = (n: number) => {
    setPageSize(n);
    setOffset(0);
  };

  const total = page?.total ?? 0;
  const from = total === 0 ? 0 : offset + 1;
  const to = Math.min(offset + pageSize, total);
  const seasonName = seasonLabel;
  /* A FILTER CHANGE OR PAGE TURN KEEPS THE TABLE UP (design review 07-16). Blanking it
     collapsed the panel and moved Prev/Next out from under the pointer; the old page stays,
     faded and `aria-busy`, and `.ds-loading` is the FIRST load's only. */
  const refetching = status === 'loading' && page != null;

  return (
    <div ref={listRef} className="ds-panel">
      <div className="ds-panel-h">{head ?? <h2 className="ds-panel-title">Match history</h2>}</div>
      {!slim && (
      <div className="mh-filters">
          <select className="ds-select" aria-label="Match type" value={type} onChange={(e) => changeType(e.target.value as TypeFilter)}>
            {TYPE_OPTS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
          <select
            className="ds-select"
            aria-label="Result"
            value={result}
            onChange={(e) => changeResult(e.target.value as ResultFilter)}
          >
            {RESULT_OPTS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
          <select className="ds-select" aria-label="Matches per page" value={pageSize} onChange={(e) => changeSize(Number(e.target.value))}>
            {PAGE_SIZES.map((n) => (
              <option key={n} value={n}>
                Show {n}
              </option>
            ))}
          </select>
      </div>
      )}

      {status === 'loading' && !refetching && <div className="ds-loading">Loading…</div>}
      {status === 'error' && (
        <div className="ds-empty">
          <div className="big">Couldn’t load match history</div>
          Check your connection and try again.
        </div>
      )}
      {status === 'error' && (
        <div className="ds-panel-body row">
          <span className="ds-head-spacer" />
          <button className="ds-btn" onClick={() => setRetry((n) => n + 1)}>
            Try again
          </button>
        </div>
      )}
      {(status === 'ok' || refetching) && total === 0 && (
        <div className="ds-empty">
          <div className="big">No matches</div>
          Nothing here for {seasonName}
          {type !== 'all' || result !== 'all' ? ' with these filters' : ''}.
        </div>
      )}
      {(status === 'ok' || refetching) && total > 0 && page && (
        <>
          {phone ? (
            <PhoneRows busy={refetching}>
              {page.rows.map((r) => (
                <PhoneMatch key={`${r.kind}-${r.id}`} r={r} userId={userId} onWatch={onWatch} onOpenProfile={onOpenProfile} />
              ))}
            </PhoneRows>
          ) : (
          <div className="ds-table-scroll tall" aria-busy={refetching}>
            <table className={`ds-table mh-table${slim ? ' slim' : ''}`}>
              <thead>
                <tr>
                  <th className="mh-when">When</th>
                  <th className="mh-type-col">Type</th>
                  <th>Players</th>
                  <th>Result</th>
                  <th className="r">Score</th>
                  <th className="r">Rating Δ</th>
                  <th className="r" />
                </tr>
              </thead>
              <tbody>
                {page.rows.map((r) => {
                  const delta =
                    r.eloBefore != null && r.eloAfter != null ? r.eloAfter - r.eloBefore : null;
                  const watchable = !!r.replayId && !!onWatch;
                  return (
                    <tr key={`${r.kind}-${r.id}`}>
                      <td className="mh-when">{fmtDayTime(r.createdAt)}</td>
                      <td className="mh-type-col">
                        {/* a record run takes the bare chip: `.mh-type.rec` was in the
                            markup with no rule behind it, and the three kinds already
                            read apart — ranked is accent, custom is dimmed, a run says
                            "Solo run" / "Duo run" in the chip itself. */}
                        <span className={`ds-dt mh-type ${r.kind === 'record' ? '' : r.ranked ? 'ranked' : 'custom'}`}>
                          {typeLabel(r)}
                        </span>
                      </td>
                      <td>
                        <Players r={r} onOpenProfile={onOpenProfile} />
                        {/* phones drop When + Type (07-05); they fold in here */}
                        <div className="mh-sub">
                          {fmtDayTime(r.createdAt)} · {typeLabel(r)}
                        </div>
                      </td>
                      <td>
                        {r.kind === 'record' ? (
                          <span className="mh-run">run</span>
                        ) : r.won == null ? (
                          <span className="mh-result">TIE</span>
                        ) : (
                          <span className={`mh-result ${r.won ? 'win' : 'loss'}`}>
                            {r.won ? 'WIN' : 'LOSS'}
                          </span>
                        )}
                      </td>
                      {/* `.sc` carries the accent colour as well as the mono/tabular/
                          right-align typography, and both score cells here want a
                          different colour — so they take a modifier instead of each
                          fighting the class inline. */}
                      <td className="sc ink">
                        <ScoreCell r={r} />
                      </td>
                      <td className={`sc ${delta == null ? 'none' : delta >= 0 ? 'pos' : 'neg'}`}>
                        {delta == null ? '—' : delta >= 0 ? `+${delta}` : `−${-delta}`}
                      </td>
                      <td className="r">
                        {watchable ? (
                          <button className="ds-btn ghost small" onClick={() => onWatch!(r.replayId!)}>
                            Watch
                          </button>
                        ) : (
                          <span className="ds-muted">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          )}
          <div className="mh-pager">
            <span className="mh-count">
              {from}–{to} of {total}
            </span>
            <span className="ds-head-spacer" />
            <button className="ds-btn ghost small" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - pageSize))}>
              ← Prev
            </button>
            <button
              className="ds-btn ghost small"
              disabled={offset + pageSize >= total}
              onClick={() => setOffset(offset + pageSize)}
            >
              Next →
            </button>
          </div>
        </>
      )}
    </div>
  );
}
