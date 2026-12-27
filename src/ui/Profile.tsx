import { useCallback, useEffect, useState } from 'react';
import {
  fetchUserStatsByUsername,
  fetchUserMatchesByUsername,
  type MatchHistoryOpts,
  type UserStats,
} from '../net/api';
import { gameServerConfigured } from '../net/env';
import { CareerView } from './CareerView';
import { ShareButton } from './ShareButton';
import { SupporterBadge } from './SupporterBadge';
import { BadgeMarks } from './BadgeMark';
import { ProfileFriendActions } from './ProfileFriendActions';
import { useFriendsCtx } from './friendsContext';
import type { CareerNav } from './CareerView';
import { PhonePage } from './PhonePage';
import { PhoneProfile, type PhoneProfileNav } from './ProfileTabs';
import { PhoneRow, PhoneRows } from './PhoneRows';
import { fetchPlacements, type Placement } from '../net/myCompetitions';
import { ordinal } from '../notices';
import { seasonFor } from '../seasons';
import { fmtDay } from './fmtDate';

/**
 * Public player profile at `/profile/<username>` — anyone can view any player's
 * competitive stats by their unique username (no sign-in needed). Reuses the
 * shared `CareerView`, so it gets the same Act/Season period picker (a past
 * season shows that player's final standings + matches). A 404 (unknown username)
 * renders a first-class "player not found" state.
 */
export function Profile({
  username,
  signedIn = false,
  viewerUsername = null,
  nav = {},
  phone: phoneNav,
}: {
  username: string;
  /** is *some* account signed in right now (any account, not necessarily this
   * profile's) — gates whether friend/block actions render at all */
  signedIn?: boolean;
  /** the signed-in account's own username, so viewing your own profile doesn't
   * show "Add friend"/"Block" pointed at yourself */
  viewerUsername?: string | null;
  nav?: CareerNav;
  /** A PHONE'S OWN PAGE (owner, approved 2026-12-26): your own is Profile's Overview, another player's
   * is Back, the same content and friend buttons */
  phone?: PhoneProfileNav;
}) {
  const phone = !!phoneNav;
  const configured = gameServerConfigured();
  // the shared menu-shell friends store (one poll for the whole shell) — Profile
  // is always rendered inside AppShell's FriendsProvider
  const friends = useFriendsCtx();
  const isOwnProfile = signedIn && viewerUsername != null && viewerUsername === username;
  // THE GAME GOES ON BOTH FETCHES, as it does on My Stats: without it the server falls back to
  // DECODE, so a BIOBUZZ profile showed the player's DECODE career
  const game = nav.game;
  const loadStats = useCallback(
    (season?: number) => fetchUserStatsByUsername(username, season, game),
    [username, game],
  );
  const fetchPage = useCallback(
    (opts: MatchHistoryOpts) => fetchUserMatchesByUsername(username, { ...opts, game }),
    [username, game],
  );

  /** a phone's frame: your own page is one of Profile's three, another's is Back and Share */
  const frame = (body: JSX.Element) => {
    if (!phoneNav) return body;
    if (isOwnProfile)
      return (
        <PhoneProfile on="overview" {...phoneNav} username={username}>
          {body}
        </PhoneProfile>
      );
    return (
      <PhonePage title="Profile" onBack={phoneNav.onBack} foot={<ShareButton phone username={username} />}>
        {body}
      </PhonePage>
    );
  };

  const head = (stats: UserStats | null) => phone ? (
    <div className="ph-who">
      <h2>{stats?.handle ?? username}</h2>
      <span>@{stats?.username ?? username}</span>
      <SupporterBadge supporter={stats?.supporter} role={stats?.role} />
      <BadgeMarks badges={stats?.badges} />
    </div>
  ) : (
    <>
      <h1 className="ds-h1">
        {stats?.handle ?? `@${username}`}
        <SupporterBadge supporter={stats?.supporter} role={stats?.role} size="md" />
        {/* the equipped title, beside the badge and never inside it — the same composition
            the leaderboard uses, so the row that sent you here and the header you land on
            say the same thing about the same person. */}
        <BadgeMarks badges={stats?.badges} />
      </h1>
      {/* the @name only (design review 08-24): the role word repeated the badge in the h1 just
          above, and "Public profile" restated the URL. The route's own name stands in until
          the stats land, so the line never appears late. */}
      <p className="ds-sub">@{stats?.username ?? username}</p>
    </>
  );

  if (!configured) {
    return frame(
      <>
        {head(null)}
        <div className="ds-panel">
          <div className="ds-empty">
            <div className="big">Profiles are unavailable</div>
            This build has no game server.
          </div>
        </div>
      </>,
    );
  }

  const notFound = (
    <div className="ds-panel">
      <div className="ds-empty">
        <div className="big">No such player</div>
        Check the spelling, or search under Records.
      </div>
    </div>
  );

  return frame(
    <>
    <CareerView
      loadStats={loadStats}
      fetchPage={fetchPage}
      nameFallback={`@${username}`}
      head={head}
      headerAction={(stats) => phone ? (
        !isOwnProfile && signedIn && <div className="ph-acts"><ProfileFriendActions username={username} friends={friends} /></div>
      ) : (
        <>
          <ShareButton username={stats?.username ?? username} />
          {!isOwnProfile && signedIn && <ProfileFriendActions username={username} friends={friends} />}
        </>
      )}
      nav={nav}
      notFound={notFound}
      phone={phone}
    />
    <Placements username={username} onOpen={nav.onOpenCompetition} phone={phone} />
    </>,
  );
}

/**
 * THE COMPETITIONS A PLAYER FINISHED, and where they placed (0059). Every season's, newest first:
 * a placement is an account's history, not a season's board. Absent when there are none, so a
 * profile with no competitions shows nothing new.
 */
function Placements({ username, onOpen, phone }: { username: string; onOpen?: (slug: string) => void; phone?: boolean }) {
  const [rows, setRows] = useState<Placement[]>([]);
  useEffect(() => {
    let alive = true;
    void fetchPlacements(username).then((r) => alive && setRows(r));
    return () => {
      alive = false;
    };
  }, [username]);
  if (!rows.length) return null;
  return (
    <div className="ds-panel">
      <div className="ds-panel-h">
        <h2 className="ds-panel-title">Competitions</h2>
      </div>
      {phone ? (
        <PhoneRows>
          {rows.map((r) => (
            <PhoneRow
              key={r.slug}
              title={r.name}
              sub={`${seasonFor(r.game).name}${r.completedAt ? ` · ${fmtDay(r.completedAt)}` : ''}${r.official ? ' · Official' : ''}`}
              value={r.place ? `${ordinal(r.place)} of ${r.entrants}` : 'Unplaced'}
              actions={
                onOpen && (
                  <button className="ds-btn small ph-row-act" aria-label={`Open ${r.name}`} onClick={() => onOpen(r.slug)}>
                    <span aria-hidden="true">›</span>
                  </button>
                )
              }
            />
          ))}
        </PhoneRows>
      ) : (
      <div className="ds-table-scroll">
        <table className="ds-table">
          <tbody>
            {rows.map((r) => (
              <tr key={r.slug}>
                <td className="rk">{r.place ? ordinal(r.place) : '—'}</td>
                <td>
                  {onOpen ? (
                    <button className="mh-player link" onClick={() => onOpen(r.slug)}>
                      {r.name}
                    </button>
                  ) : (
                    r.name
                  )}
                  {r.official && (
                    <>
                      {' '}
                      <span className="ds-badge staff">Official</span>
                    </>
                  )}
                </td>
                <td className="ds-muted">
                  {seasonFor(r.game).name} · of {r.entrants}
                </td>
                <td className="ds-muted">{r.completedAt ? fmtDay(r.completedAt) : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
}
