import { useEffect, useState, type ReactNode } from 'react';
import {
  fetchSeasons,
  type MatchHistoryOpts,
  type MatchHistoryPage,
  type SeasonInfo,
  type UserStats,
} from '../net/api';
import { periodLabel } from '../seasons';
import { CareerPanel } from './CareerPanel';
import { MatchHistory, TYPE_OPTS, type TypeFilter } from './MatchHistory';
import { PhonePick } from './PhonePick';
import { PeriodPicker } from './PeriodPicker';
import type { GameId } from '../types';

/** what a profile hands its career body: where a replay, another profile or a competition opens */
export interface CareerNav {
  onWatch?: (replayId: string) => void;
  onOpenProfile?: (username: string) => void;
  /** open a competition's page (the profile's placements list) */
  onOpenCompetition?: (slug: string) => void;
  /** which game's boards to show (DECODE default) — its own periods/records */
  game?: GameId;
}

/**
 * The career body of the public profile page (My records has its own, slimmer one: `MyRecords.tsx`). Owns ONE
 * Act/Season period picker that drives BOTH the stats panel and the match-history
 * list, so selecting a PAST period shows that season's FINAL standings + its
 * matches (historical stats). Callers inject how to load stats (by user id or by
 * username) and a bound match-history fetcher; a 404 from `loadStats` renders the
 * `notFound` slot (the profile page's "no such player").
 */
export function CareerView({
  loadStats,
  fetchPage,
  nameFallback,
  head,
  headerAction,
  nav = {},
  notFound,
  phone = false,
}: {
  loadStats: (season?: number) => Promise<UserStats>;
  fetchPage: (opts: MatchHistoryOpts) => Promise<MatchHistoryPage>;
  /** display name when the loaded stats carry no handle */
  nameFallback: string;
  /** page heading rendered above the picker (may use the loaded stats) */
  head?: (stats: UserStats | null) => ReactNode;
  /** header control (e.g. a Share button), may use the loaded stats */
  headerAction?: (stats: UserStats | null) => ReactNode;
  nav?: CareerNav;
  /** shown instead of the panels when `loadStats` 404s (unknown profile) */
  notFound?: ReactNode;
  /** a phone's own page (owner, approved 2026-12-26): who and the four tiles at the left, recent matches at the right */
  phone?: boolean;
}) {
  const [seasons, setSeasons] = useState<SeasonInfo[]>([]);
  const [current, setCurrent] = useState<number | null>(null);
  const [season, setSeason] = useState<number | null>(null); // null = live period
  // a period belongs to ONE game: switching game drops the selection before anything fetches
  // with it (the same derived-state reset `Leaderboard` makes, for the same reason)
  const [periodGame, setPeriodGame] = useState(nav.game);
  if (periodGame !== nav.game) {
    setPeriodGame(nav.game);
    setSeason(null);
    setSeasons([]);
    setCurrent(null);
  }

  /** a phone picks the history's type in its header (no result filter or page size there) */
  const [type, setType] = useState<TypeFilter>('all');
  const [stats, setStats] = useState<UserStats | null>(null);
  const [status, setStatus] = useState<'loading' | 'ok' | 'error' | 'notfound'>('loading');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let alive = true;
    fetchSeasons(nav.game)
      .then((r) => {
        if (!alive) return;
        setSeasons(r.seasons);
        setCurrent(r.current);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [nav.game]);

  // Keyed on WHETHER there is a not-found slot, never on the element itself: Profile builds a
  // fresh `notFound` every render and re-renders on every friends poll, so depending on the
  // element re-fetched the stats and flashed "Loading…" each time.
  const hasNotFound = notFound != null;
  useEffect(() => {
    let alive = true;
    setStatus('loading');
    loadStats(season ?? undefined)
      .then((s) => {
        if (!alive) return;
        setStats(s);
        setStatus('ok');
      })
      .catch((e: unknown) => {
        if (!alive) return;
        const msg = e instanceof Error ? e.message : String(e);
        if (/404/.test(msg) && hasNotFound) {
          setStatus('notfound');
        } else {
          console.warn('career: load failed', e);
          setStatus('error');
        }
      });
    return () => {
      alive = false;
    };
  }, [loadStats, season, hasNotFound, retry]);

  const viewing = season ?? current;
  const info = seasons.find((s) => s.season === viewing);
  const archived = viewing != null && current != null && viewing < current;
  const seasonLabel = info ? periodLabel(info) : 'Current period';
  const name = stats?.handle ?? nameFallback;

  if (phone) {
    if (status === 'notfound') return <>{notFound}</>;
    return (
      <div className="ph-over">
        <div className="ph-over-who">
          {head?.(stats)}
          <CareerPanel stats={stats} status={status} onRetry={() => setRetry((n) => n + 1)} name={name} archived={archived} phone />
          {seasons.length > 1 && (
            <PhonePick
              label="Period"
              value={String(viewing ?? '')}
              options={seasons.map((s) => ({ value: String(s.season), label: periodLabel(s) }))}
              onChange={(v) => setSeason(current != null && Number(v) === current ? null : Number(v))}
            />
          )}
          {headerAction?.(stats)}
        </div>
        <MatchHistory
          fetchPage={fetchPage}
          season={season}
          seasonLabel={info ? periodLabel(info) : 'this period'}
          onWatch={nav.onWatch}
          onOpenProfile={nav.onOpenProfile}
          head={
            <>
              <h2 className="ds-panel-title">Matches</h2>
              <span className="ds-head-spacer" />
              <PhonePick label="Match type" value={type} options={TYPE_OPTS.map((o) => ({ value: o.id, label: o.label }))} onChange={(v) => setType(v as TypeFilter)} />
            </>
          }
          type={type}
          slim
          phone
          userId={stats?.userId}
        />
      </div>
    );
  }

  return (
    <>
      {head?.(stats)}
      {status === 'notfound' ? (
        notFound
      ) : (
        <>
          {/* the SAME period heading the Leaderboard tab prints (design review 07-08) — the
              period used to live only in the panel title, beside a second FINAL chip */}
          <h2 className="ds-h2 ds-period-head">
            {seasonLabel}
            {archived ? ' · final' : ''}
          </h2>
          <PeriodPicker seasons={seasons} current={current} value={season} onChange={setSeason} label="Period" />
          <CareerPanel
            stats={stats}
            status={status}
            onRetry={() => setRetry((n) => n + 1)}
            name={name}
            archived={archived}
            headerAction={headerAction?.(stats)}
          />
          <MatchHistory
            fetchPage={fetchPage}
            season={season}
            seasonLabel={info ? periodLabel(info) : 'this period'}
            onWatch={nav.onWatch}
            onOpenProfile={nav.onOpenProfile}
            userId={stats?.userId}
          />
        </>
      )}
    </>
  );
}
