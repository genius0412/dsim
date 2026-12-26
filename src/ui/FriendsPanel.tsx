import { useEffect, useMemo, useRef, useState } from 'react';
import { useEscape } from './useEscape';
import {
  fetchUserMatches,
  searchUsers,
  type FriendRow,
  type MatchHistoryEntry,
  type PresenceStatus,
  type PublicProfile,
  type RoomInvite,
} from '../net/api';
import type { FriendsApi } from './useFriends';
import { confirmBlock, confirmUnfriend, useFriendsCtx } from './friendsContext';
import { challengeLine, formatLabel, isRetired } from './challenge';
import { Select, type SelectOption } from './Select';
import { SupporterBadge } from './SupporterBadge';
import { BadgeMarks } from './BadgeMark';
import { FriendPreview, type PreviewPresence } from './FriendPreview';
import { PhoneFriends } from './PhoneFriends';
import { useIsPhone } from './device';
import type { GameId } from '../games/types';
import { SITE_HOST } from '../lib/authFlows';
import { inDiscordActivity } from '../net/discordActivity';
import { seasonFor } from '../seasons';
import type { RoomKind } from '../net/protocol';

/** compact game name for an activity line ("In a match · DECODE") — the season
 * registry is the one place a game's display name lives. */
function gameShort(game: GameId | null): string {
  return game ? seasonFor(game).name : '';
}

/** the chess.com-style activity line for an ONLINE friend: what they're doing,
 * not just "Online". DND wins (they asked not to be shown as available). */
export function presenceLine(f: FriendRow): string {
  if (f.status === 'dnd') return 'Do not disturb';
  const g = gameShort(f.game);
  if (f.activity === 'match') return g ? `In a match · ${g}` : 'In a match';
  if (f.activity === 'lobby') return g ? `In a lobby · ${g}` : 'In a lobby';
  return 'Online';
}

/** may this online friend be challenged right now? Not while DND (asked not to be
 * disturbed) or mid-match (busy — the invite would just pile up unseen). */
export function canChallenge(f: FriendRow): boolean {
  return f.online && f.status !== 'dnd' && f.activity !== 'match' && !!f.username;
}

/** the dot an ONLINE friend carries: red for DND, amber while in a lobby or match, green otherwise */
export function presenceDot(f: FriendRow): 'dnd' | 'busy' | 'online' {
  return f.status === 'dnd' ? 'dnd' : f.activity === 'match' || f.activity === 'lobby' ? 'busy' : 'online';
}

/** the preview's status line: a friend's presence, nothing for someone who is not (yet) one */
function previewPresence(p: PublicProfile | FriendRow): PreviewPresence | null {
  if (!('online' in p)) return null;
  return p.online
    ? { line: presenceLine(p), dot: presenceDot(p) }
    : { line: offlineFor(p.offlineSeconds), dot: null };
}

/** how long after a press that dismissed the preview the scrim's click is still that press's */
const SCRIM_SWALLOW_MS = 700;

/** The room currently open beside this panel. Its region is the hosting region,
 * which may be different from the sender's currently preferred server. */
export interface RoomInviteTarget {
  code: string;
  game: GameId;
  kind: RoomKind;
  record?: 'solo' | 'duo';
  region?: string | null;
}

/** "just now" / "5m" / "3h" / "2d" — the server already rounds to these buckets,
 * so this only has to pick a unit. */
export function offlineFor(seconds: number | null): string {
  if (seconds === null) return 'Offline';
  if (seconds < 60) return 'Offline · just now';
  if (seconds < 3600) return `Offline for ${Math.round(seconds / 60)}m`;
  if (seconds < 86400) return `Offline for ${Math.round(seconds / 3600)}h`;
  return `Offline for ${Math.round(seconds / 86400)}d`;
}

/**
 * The friends list: a small toggle card at the right edge (a flex sibling inside `.ds-body`, so it
 * is in the layout) and, when opened, an OVERLAY sheet over the page (`.ds-friends-overlay`,
 * `position: fixed`) that closes on Escape or a click outside. Opening it never moves the page.
 *
 * Closed by default, every time: a new account has no friends, so an open panel would be a sheet of
 * empty state over every screen. The incoming-request badge on the toggle is what earns the open,
 * without it a request would be invisible until someone happened to open the panel.
 */
export function FriendsPanel({
  signedIn,
  onOpenProfile,
  onJoinInvite,
  onSpectate,
  myUserId,
  room,
  allowProfileNavigation = true,
  openSignal,
}: {
  signedIn: boolean;
  onOpenProfile: (username: string) => void;
  /** a friend invited you to a room and you clicked Join */
  onJoinInvite: (invite: RoomInvite) => void;
  /** watch a friend's match read-only (their `watch` room + hosting region) */
  onSpectate: (room: string, region?: string) => void;
  /** the signed-in account's user id — drives "Recently played" suggestions */
  myUserId?: string | null;
  /** Active room: online rows invite to it instead of starting a new challenge. */
  room?: RoomInviteTarget;
  /** Keep links inert when leaving this surface would abandon a live room. */
  allowProfileNavigation?: boolean;
  /** bumped by a room's Invite button: the panel opens (0 or absent: nothing) */
  openSignal?: number;
}) {
  // AN OVERLAY, NOT A COLUMN (owner, 2026-10-10: "pressing friends should open friends as an overlay
  // instead of pushing everything to the side"). The button stays where it is and the panel opens over
  // the page, so nothing reflows. It always starts CLOSED: a stored "open" would put a sheet over every
  // screen on load, which is the opposite of what an overlay is for.
  const [open, setOpen] = useState(false);
  const expanded = open;
  // a phone has a list of its own (`PhoneFriends`), with its own Escape
  const phone = useIsPhone() && !inDiscordActivity();
  useEffect(() => {
    if (openSignal) setOpen(true);
  }, [openSignal]);
  useEscape(() => setOpen(false), open && !phone);
  // THE PROFILE PREVIEW a press on a row opens. Its own Escape is consumed before the sheet's sees it, and
  // it goes with the sheet: a preview left in state would reopen over the next visit.
  const [preview, setPreview] = useState<{ person: PublicProfile | FriendRow; anchor: HTMLElement } | null>(null);
  useEffect(() => {
    if (!open) setPreview(null);
  }, [open]);
  // An outside press that dismissed the preview on the scrim is the preview's alone: the click that
  // follows it must not also close the sheet. A time, not a flag: the click is the same gesture's
  // release, so a drag that never clicks cannot leave the next real click swallowed. (Not reset by the
  // scrim's own pointerdown either: React re-renders between that listener and the preview's.)
  const scrimSwallowAt = useRef(0);
  // THE SHEET STOPS AT THE FOOTER (owner, 2026-10-12). It is `position: fixed`, the footer scrolls with
  // `.ds-app` and wraps (no fixed height), so the part of the footer on screen is measured, not
  // assumed. A room screen has no footer and reads 0.
  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    const measure = (): void => {
      const foot = document.querySelector('.ds-foot');
      const top = foot ? foot.getBoundingClientRect().top : window.innerHeight;
      root.style.setProperty('--fr-foot', `${Math.max(0, window.innerHeight - top)}px`);
    };
    measure();
    const scroller = document.querySelector('.ds-app');
    scroller?.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      scroller?.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
      root.style.removeProperty('--fr-foot');
    };
  }, [open]);

  const toggle = (): void => setOpen((o) => !o);

  const friends = useFriendsCtx();
  const [invited, setInvited] = useState<Record<string, 'sending' | 'sent'>>({});
  const { incoming, outgoing, blocked, invites, friends: list } = friends.data;
  // challenges I sent that are still live (absent on an older server)
  const sent = friends.data.sent ?? [];
  const waiting = incoming.length + invites.length;

  const [online, offline] = useMemo(() => {
    const on: FriendRow[] = [];
    const off: FriendRow[] = [];
    for (const f of list) (f.online ? on : off).push(f);
    return [on, off];
  }, [list]);

  // These acknowledgements belong to the current room only. A newly-created or
  // rejoined room starts with fresh Invite buttons.
  useEffect(() => setInvited({}), [room?.code]);

  const inviteToRoom = (username: string): void => {
    if (!room) return;
    setInvited((current) => ({ ...current, [username]: 'sending' }));
    void friends
      .inviteToRoom(username, room.code, room.game, room.kind, room.record, undefined, room.region)
      .then(() => setInvited((current) => ({ ...current, [username]: 'sent' })))
      .catch(() =>
        setInvited((current) => {
          const { [username]: _, ...rest } = current;
          return rest;
        }),
      );
  };

  const openProfile = allowProfileNavigation ? onOpenProfile : undefined;

  /** a row's press: its preview opens, a second press on the same row closes it. Focus is set by hand
   * because Safari does not focus a button on click, and the dialog returns focus to what had it. */
  const previewOf = (person: PublicProfile | FriendRow) => (anchor: HTMLElement) => {
    anchor.focus();
    setPreview((cur) => (cur?.person.userId === person.userId ? null : { person, anchor }));
  };
  // the live row, so the status line follows the poll; a person who is not a friend keeps the snapshot
  const previewPerson = preview ? (list.find((f) => f.userId === preview.person.userId) ?? preview.person) : null;

  const toggleCard = (
      <aside className="ds-friends collapsed" aria-label="Friends">
        {/* LABELLED. Collapsed, this was a bare 38px glyph floating in a 56px column
            with nothing to say what it opened — and the only thing naming it was a
            `title`, which a touch device never shows. The label is sentence case to
            match `.ds-rail`'s own nav items directly opposite it, not the expanded
            panel's uppercase title. It is also the button's accessible name now, so
            the tooltip that duplicated it is gone. */}
        <button className="fr-toggle" onClick={toggle} aria-expanded={expanded}>
          <span className="fr-toggle-icon">
            <PeopleGlyph />
            {waiting > 0 && (
              <span className="ds-badge count fr-badge" aria-label={`${waiting} friend requests and invites`}>
                {waiting}
              </span>
            )}
          </span>
          <span className="fr-toggle-label">{phone && online.length > 0 ? `Friends, ${online.length}` : 'Friends'}</span>
        </button>
      </aside>
  );

  if (!expanded) return toggleCard;
  if (phone)
    return (
      <>
        {toggleCard}
        <PhoneFriends
          signedIn={signedIn}
          myUserId={myUserId}
          inRoom={!!room}
          invited={invited}
          onInvite={inviteToRoom}
          onOpenProfile={openProfile}
          onJoinInvite={onJoinInvite}
          onSpectate={onSpectate}
          onClose={toggle}
        />
      </>
    );

  return (
    <>
    {toggleCard}
    {/* a click anywhere outside closes it; the scrim is transparent, so the page stays readable behind the panel */}
    <div
      className="fr-scrim"
      onClick={() => {
        if (performance.now() - scrimSwallowAt.current < SCRIM_SWALLOW_MS) scrimSwallowAt.current = 0;
        else toggle();
      }}
      aria-hidden="true"
    />
    <aside className="ds-friends-overlay" aria-label="Friends">
      <div className="fr-head">
        {/* the heading the section h3s below nest under */}
        <h2 className="fr-title">Friends</h2>
        <button className="fr-collapse" onClick={toggle} aria-expanded aria-label="Hide friends">
          <CloseGlyph />
        </button>
      </div>

      {!signedIn ? (
        /* ⚠️ "Sign in" IS NOT AN INSTRUCTION ANYONE CAN FOLLOW INSIDE A DISCORD ACTIVITY.
           The embed's CSP admits only Discord's own URL mappings, the auth host is not one,
           and so every participant is permanently signed out — the panel would be telling
           four people in a voice call to do a thing their client refuses before it reaches
           a network. The panel itself STAYS (rather than being hidden with the rail's
           Profile item) precisely because this is where somebody notices their friends list
           is missing, and one sentence is the cheapest place to answer that; hiding it would
           leave the question with nowhere to land. The address is plain text on purpose:
           `target="_blank"` is unreliable in Discord's frame and a bare anchor would
           navigate the activity away from itself. */
        <p className="fr-empty">
          {inDiscordActivity()
            ? `Friends aren’t available inside Discord. Open ${SITE_HOST} in a browser to add friends and see who’s online.`
            : 'Sign in to add friends and see who’s online.'}
        </p>
      ) : friends.unavailable ? (
        // the server predates this client build (one Fly app serves every client
        // version) — a plain explanation, never an error boundary
        <p className="fr-empty">Friends aren’t available on this server yet.</p>
      ) : (
        <>
          <StatusPicker value={friends.data.status} onChange={friends.setStatus} />

          {friends.error && <p className="fr-error">{friends.error}</p>}

          {/* ABOVE the lists. Adding somebody is the one thing you come to an empty
              friends panel to do, and it was the last element in a scrolling column
              under everything else. */}
          <AddFriend onAdd={friends.add} known={friends.data} />

          {invites.length > 0 && (
            <Section title="Challenges" count={invites.length}>
              {invites.map((inv) => (
                <PersonRow key={inv.id} p={inv.from} sub={challengeLine(inv.format)}>
                  {isRetired(inv.format) ? (
                    <button className="ds-btn small ghost" onClick={() => void friends.dismissInvite(inv.id)}>
                      Dismiss
                    </button>
                  ) : (
                    <>
                      <button className="ds-btn small primary" onClick={() => onJoinInvite(inv)}>
                        Accept
                      </button>
                      {/* Decline TELLS them; the row is only marked so their client
                          can say so once. Dismissing silently would leave them
                          watching a challenge that is never going to be answered. */}
                      <button className="ds-btn small ghost" onClick={() => void friends.declineInvite(inv.id)}>
                        Decline
                      </button>
                    </>
                  )}
                </PersonRow>
              ))}
            </Section>
          )}

          {sent.length > 0 && (
            <Section title="Sent challenges" count={sent.length}>
              {sent.map((s) => (
                <PersonRow
                  key={s.id}
                  p={s.to}
                  sub={`${s.declined ? 'declined' : 'waiting'} · ${formatLabel(s.format)}`}
                >
                  <button className="ds-btn small ghost" onClick={() => void friends.cancelInvite(s.id)}>
                    {s.declined ? 'Clear' : 'Cancel'}
                  </button>
                </PersonRow>
              ))}
            </Section>
          )}

          {incoming.length > 0 && (
            <Section title="Requests" count={incoming.length}>
              {incoming.map((p) => (
                <PersonRow key={p.userId} p={p} onPreview={previewOf(p)}>
                  <button
                    className="ds-btn small primary"
                    onClick={() => void friends.accept(p.username ?? '')}
                  >
                    Accept
                  </button>
                  <button
                    className="ds-btn small ghost"
                    onClick={() => void friends.decline(p.username ?? '')}
                  >
                    Decline
                  </button>
                </PersonRow>
              ))}
            </Section>
          )}

          {online.length > 0 && (
            <Section title="Online" count={online.length}>
              {online.map((f) => (
                // the status is spelled out in the sub-line, not carried by the
                // dot's hue alone: a red DND dot and a green online dot are the
                // same dot to a red-green colourblind player. The @username stays
                // reachable via the row's title and the click-through.
                <PersonRow
                  key={f.userId}
                  p={f}
                  onPreview={previewOf(f)}
                  sub={presenceLine(f)}
                  // ANCHORED to the start of the row. As the first child of
                  // `.fr-actions` its x position was decided by however many buttons
                  // happened to follow it, so the dot sat in three different places
                  // down one list and MOVED when a friend's presence flipped
                  // mid-poll. A status indicator has to hold still.
                  lead={<span className={`fr-dot${presenceDot(f) === 'online' ? '' : ` ${presenceDot(f)}`}`} aria-hidden />}
                >
                  {/* WATCH replaces Challenge rather than joining it: the two are
                      mutually exclusive by construction (`canChallenge` excludes a
                      friend already in a match, which is exactly when `watch` is
                      set), and the row has space for one action beside the menu. */}
                  {room && f.username ? (
                    <InviteButton
                      username={f.username}
                      room={room}
                      status={invited[f.username]}
                      onInvite={() => inviteToRoom(f.username!)}
                    />
                  ) : f.watch ? (
                    <button
                      className="ds-btn small ghost"
                      onClick={() => onSpectate(f.watch!.room, f.watch!.region)}
                    >
                      Watch
                    </button>
                  ) : (
                    canChallenge(f) &&
                    f.username && (
                      <ChallengeButton username={f.username} onChallenge={friends.openChallenge} />
                    )
                  )}
                  <RowMenu username={f.username} friends={friends} />
                </PersonRow>
              ))}
            </Section>
          )}

          {/* FOLDED. An offline friend is not someone you are about to do anything
              with, and on a long list they pushed everything actionable off screen.
              Same reasoning as the Blocked fold below. */}
          {offline.length > 0 && (
            <FoldSection title="Offline" count={offline.length}>
              {offline.map((f) => (
                <PersonRow key={f.userId} p={f} onPreview={previewOf(f)} sub={offlineFor(f.offlineSeconds)}>
                  <RowMenu username={f.username} friends={friends} />
                </PersonRow>
              ))}
            </FoldSection>
          )}

          {outgoing.length > 0 && (
            <Section title="Sent requests" count={outgoing.length}>
              {outgoing.map((p) => (
                <PersonRow key={p.userId} p={p} onPreview={previewOf(p)}>
                  <button
                    className="ds-btn small ghost"
                    onClick={() => void friends.cancel(p.username ?? '')}
                  >
                    Cancel
                  </button>
                </PersonRow>
              ))}
            </Section>
          )}

          {/* Only when there IS one. This used to render unconditionally, on the
              reasoning that a standing setting should stay answerable — but an empty
              fold is a control that opens onto nothing, and it carried a paragraph
              defining what blocking does just to give the empty state something to
              say. Nobody comes to this panel to read that. */}
          {blocked.length > 0 && (
            <FoldSection title="Blocked" count={blocked.length}>
              {blocked.map((p) => (
                <PersonRow key={p.userId} p={p} onPreview={previewOf(p)}>
                  <button
                    className="ds-btn small ghost"
                    // A blocked row can only exist if you named that account by
                    // username to block it, so this is unreachable — but sending
                    // '' would ask the server to look up the empty string, which
                    // is how `accept` used to fail with an opaque error.
                    disabled={!p.username}
                    onClick={() => {
                      if (p.username) void friends.unblock(p.username);
                    }}
                  >
                    Unblock
                  </button>
                </PersonRow>
              ))}
            </FoldSection>
          )}

          <RecentlyPlayed
            myUserId={myUserId}
            known={friends.data}
            onAdd={friends.add}
            previewOf={previewOf}
          />
        </>
      )}
    </aside>
    {previewPerson && preview && (
      // keyed by person: pressing another row remounts it, so focus return and placement start over
      <FriendPreview
        key={previewPerson.userId}
        person={previewPerson}
        presence={previewPresence(previewPerson)}
        game={friends.game}
        anchor={preview.anchor}
        onClose={(outside) => {
          if (outside?.classList.contains('fr-scrim')) scrimSwallowAt.current = performance.now();
          setPreview(null);
        }}
        onOpenProfile={
          openProfile &&
          ((username) => {
            setPreview(null);
            openProfile(username);
          })
        }
      />
    )}
    </>
  );
}

/** the non-self players with a public username from a page of match history,
 * deduped, freshest-first — everyone you've recently shared a match with. */
function recentPeople(rows: MatchHistoryEntry[], myUserId: string): PublicProfile[] {
  const seen = new Set<string>([myUserId]);
  const out: PublicProfile[] = [];
  for (const row of rows) {
    for (const p of row.players) {
      if (seen.has(p.userId) || !p.username) continue; // no username ⇒ can't friend them
      seen.add(p.userId);
      out.push({
        userId: p.userId,
        handle: p.handle,
        username: p.username,
        supporter: p.supporter,
        role: p.role,
      });
    }
  }
  return out;
}

/**
 * "Recently played": opponents and teammates from your recent matches you aren't
 * already connected to, each one-click friendable. chess.com's "add the person you
 * just played" — the highest-intent moment to send a request — surfaced as a
 * standing list so it isn't lost the instant the results screen closes. Renders
 * nothing until there's at least one addable person (a new/solo player sees no
 * empty section).
 */
export function RecentlyPlayed({
  myUserId,
  known,
  onAdd,
  previewOf,
  lead,
}: {
  lead?: (person: PublicProfile) => React.ReactNode;
  myUserId?: string | null;
  known: { friends: FriendRow[]; incoming: PublicProfile[]; outgoing: PublicProfile[]; blocked: PublicProfile[] };
  onAdd: (username: string) => Promise<'sent' | 'accepted'>;
  previewOf: (person: PublicProfile) => (anchor: HTMLElement) => void;
}) {
  const [people, setPeople] = useState<PublicProfile[]>([]);
  const [added, setAdded] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!myUserId) {
      setPeople([]);
      return;
    }
    let alive = true;
    // a page of recent matches is plenty — recentPeople dedupes to the handful of
    // distinct people in them. Silent on failure (server asleep/older): the
    // section just doesn't appear.
    void fetchUserMatches(myUserId, { limit: 25 })
      .then((page) => {
        if (alive) setPeople(recentPeople(page.rows, myUserId));
      })
      .catch(() => {
        if (alive) setPeople([]);
      });
    return () => {
      alive = false;
    };
  }, [myUserId]);

  // hide anyone already a friend / pending either direction / blocked — the only
  // ones worth suggesting are people you have no relationship with yet
  const connected = useMemo(() => {
    const s = new Set<string>();
    for (const f of known.friends) if (f.username) s.add(f.username);
    for (const p of [...known.incoming, ...known.outgoing, ...known.blocked]) if (p.username) s.add(p.username);
    return s;
  }, [known]);

  const suggestions = people.filter((p) => p.username && !connected.has(p.username)).slice(0, 6);
  if (suggestions.length === 0) return null;

  return (
    <Section title="Recently played">
      {suggestions.map((p) => (
        <PersonRow key={p.userId} p={p} lead={lead?.(p)} onPreview={previewOf(p)}>
          <button
            className="ds-btn small"
            disabled={!!(p.username && added[p.username])}
            onClick={() => {
              const u = p.username;
              if (!u) return;
              void onAdd(u)
                .then(() => setAdded((m) => ({ ...m, [u]: true })))
                .catch(() => {
                  /* the hook surfaces the message in friends.error */
                });
            }}
          >
            {p.username && added[p.username] ? 'Added' : 'Add'}
          </button>
        </PersonRow>
      ))}
    </Section>
  );
}

/**
 * A titled stack of rows — the ONE construction for a section anywhere in the
 * friends surfaces. Keeping the heading construction in one place prevents
 * variants of the same four-line pattern from drifting in element or count-chip
 * behavior.
 *
 * `count` is OPTIONAL: a suggestion list ("Recently played") and a search box
 * ("Add a friend") are not tallies of anything, and printing a number there would
 * read as a count of people you have rather than of people offered.
 */
export function Section({
  title,
  count,
  children,
}: {
  title: string;
  count?: number;
  children: React.ReactNode;
}) {
  return (
    <section className="fr-section">
      <h3 className="fr-sec-h">
        {title} {count !== undefined && <span className="fr-sec-n">{count}</span>}
      </h3>
      {children}
    </section>
  );
}

/**
 * A section that starts FOLDED. Used for the blocked list: it's something you go
 * looking for once in a while, not something to keep in view. Rendering it open
 * would hand the people you muted permanent real estate in a panel that is
 * otherwise entirely about people you want to see — while still leaving them
 * reachable, which an unblock flow buried in a settings page would not.
 */
export function FoldSection({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    // NOT `.fr-section` — that is `display: flex`, and a flex <details> has a
    // history of leaking its closed content in some engines. Plain block box,
    // with the column layout on an inner wrapper instead.
    <details className="fr-fold">
      <summary className="fr-sec-h">
        {title} <span className="fr-sec-n">{count}</span>
      </summary>
      <div className="fr-fold-body">{children}</div>
    </details>
  );
}

/**
 * handle + @username, with the row's actions on the right — the same shape
 * `Leaderboard`'s player cell uses, so every friend/request/result/search row
 * behaves identically to a name anywhere else in the app.
 *
 * THE ONE construction, exported for `UserSearchBar`. It replaced several
 * hand-written copies of this block, and each one had to
 * re-assert by hand that `SupporterBadge` is a SIBLING of `.fr-name` rather than a
 * child (CLAUDE.md; the name ellipsises on overflow and would truncate a nested
 * badge with it). The seventh copy is the one that forgets.
 *
 * `onOpenProfile` and `onPreview` both omitted ⇒ the STATIC variant: a name with
 * nowhere to click through to, which is all the old `.fr-who.static` ever meant.
 * `onPreview` wins over `onOpenProfile`: the press opens the profile preview (which
 * carries the link to the full page) and is handed the pressed button.
 */
export function PersonRow({
  p,
  sub,
  lead,
  onOpenProfile,
  onPreview,
  children,
}: {
  p: PublicProfile | FriendRow;
  sub?: string;
  /** a status indicator pinned to the START of the row, before the name */
  lead?: React.ReactNode;
  onOpenProfile?: (username: string) => void;
  onPreview?: (anchor: HTMLElement) => void;
  children?: React.ReactNode;
}) {
  const username = p.username;
  const body = (
    <>
      <span className="fr-nameline">
        <span className="fr-name">{p.handle}</span>
        <SupporterBadge supporter={p.supporter} role={p.role} />
        {/* the equipped title rides along, on the same terms as the badge: a sibling of
            `.fr-name`, which ellipsises and would truncate anything nested in it. Both
            `FriendRow` and `PublicProfile` extend `BadgeFields`, so it is already here. */}
        <BadgeMarks badges={p.badges} />
      </span>
      <span className="fr-sub">{sub ?? (username ? `@${username}` : '')}</span>
    </>
  );
  return (
    <div className="fr-row">
      {lead}
      {onPreview || onOpenProfile ? (
        <button
          className="fr-who"
          data-uid={p.userId}
          onClick={(e) => {
            if (!username) return;
            if (onPreview) onPreview(e.currentTarget);
            else onOpenProfile?.(username);
          }}
          disabled={!username}
          aria-haspopup={onPreview ? 'dialog' : undefined}
          title={username ? `${onPreview ? 'Preview' : 'View'} @${username}` : undefined}
        >
          {body}
        </button>
      ) : (
        <span className="fr-who static">{body}</span>
      )}
      {children ? <span className="fr-actions">{children}</span> : null}
    </div>
  );
}

/** the chess.com "play a friend" affordance: opens the format picker (1v1 / 2v2 /
 * co-op record). The picker itself sends the invite + hosts the room. */
function ChallengeButton({
  username,
  onChallenge,
}: {
  username: string;
  onChallenge: (username: string) => void;
}) {
  return (
    <button className="ds-btn small primary fr-challenge" onClick={() => onChallenge(username)}>
      Invite
    </button>
  );
}

/** Invite an online friend into the room already open beside this panel. This
 * deliberately replaces Challenge in that state: starting another room while
 * connected to one is both confusing and likely to abandon the current room. */
function InviteButton({
  username,
  room,
  status,
  onInvite,
}: {
  username: string;
  room: RoomInviteTarget;
  status?: 'sending' | 'sent';
  onInvite: () => void;
}) {
  return (
    <button
      className="ds-btn small primary fr-challenge"
      title={`Invite @${username} to room ${room.code}`}
      disabled={!!status}
      onClick={onInvite}
    >
      {status === 'sending' ? 'Inviting…' : status === 'sent' ? 'Invited' : 'Invite'}
    </button>
  );
}

/** unfriend / block, tucked behind a details disclosure so a destructive action
 * is never one stray click away in a dense list */
function RowMenu({
  username,
  friends,
}: {
  username: string | null;
  friends: FriendsApi;
}) {
  if (!username) return null;
  return (
    <details className="fr-menu">
      <summary aria-label="More">⋯</summary>
      <div className="fr-menu-body">
        <button className="ds-btn small ghost" onClick={() => confirmUnfriend(username) && void friends.unfriend(username)}>
          Unfriend
        </button>
        <button className="ds-btn small ghost" onClick={() => confirmBlock(username) && void friends.block(username)}>
          Block
        </button>
      </div>
    </details>
  );
}

type StatusChoice = 'auto' | PresenceStatus;
export const STATUS_OPTIONS: SelectOption<StatusChoice>[] = [
  { value: 'auto', label: 'Automatic' },
  { value: 'dnd', label: 'Do not disturb' },
  { value: 'invisible', label: 'Invisible' },
];

function StatusPicker({
  value,
  onChange,
}: {
  value: PresenceStatus | null;
  onChange: (s: PresenceStatus | null) => Promise<void>;
}) {
  return (
    <div className="fr-status">
      <span className="cap">Status</span>
      <Select
        ariaLabel="Status"
        value={value ?? 'auto'}
        options={STATUS_OPTIONS}
        onChange={(v) => void onChange(v === 'auto' ? null : v)}
      />
    </div>
  );
}

/**
 * THE PLAYER SEARCH both boxes run — `AddFriend` below and `UserSearchBar`. Debounced ~250ms
 * and sequence-guarded: every keystroke would otherwise fire a request at a machine that may be
 * cold-starting, and a slow early response could overwrite the results for a longer query.
 *
 * `searching` runs from the keystroke until THIS query's answer lands. Without it an empty list
 * read "No players found." for the whole debounce and round trip (seconds, on a cold machine),
 * a false negative that then flipped to results (design review 08-08).
 * ponytail: no error state — `searchUsers` answers [] on a failure by design (api.ts), so an
 * outage still reads as no matches; give it a distinct rejection if that ever matters.
 */
export function useUserSearch(query: string): { results: PublicProfile[]; searching: boolean } {
  const [results, setResults] = useState<PublicProfile[]>([]);
  const [searching, setSearching] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    const q = query.trim();
    // bumped for a short query too, so an answer still in flight cannot land after a clear
    const mine = ++seq.current;
    if (q.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const t = window.setTimeout(() => {
      void searchUsers(q).then((users) => {
        if (seq.current !== mine) return;
        setResults(users);
        setSearching(false);
      });
    }, 250);
    return () => window.clearTimeout(t);
  }, [query]);

  return { results, searching };
}

/** Username search + send request, over `useUserSearch`. */
export function AddFriend({
  onAdd,
  known,
  lead,
}: {
  lead?: (person: PublicProfile) => React.ReactNode;
  onAdd: (username: string) => Promise<'sent' | 'accepted'>;
  known: { friends: FriendRow[]; outgoing: PublicProfile[] };
}) {
  const [query, setQuery] = useState('');
  const { results, searching } = useUserSearch(query);
  const [note, setNote] = useState<string | null>(null);

  const already = (u: string | null): boolean =>
    !!u && (known.friends.some((f) => f.username === u) || known.outgoing.some((p) => p.username === u));

  return (
    <Section title="Add a friend">
      <input
        className="ds-input"
        value={query}
        placeholder="Search name or @username"
        aria-label="Search for a player by display name or username"
        onChange={(e) => {
          setQuery(e.target.value);
          setNote(null);
        }}
      />
      {note && <p className="fr-note">{note}</p>}
      {results.map((p) => (
        <PersonRow key={p.userId} p={p} lead={lead?.(p)}>
          <button
            className="ds-btn small"
            disabled={already(p.username)}
            onClick={() => {
              const u = p.username;
              if (!u) return;
              void onAdd(u)
                .then((outcome) =>
                  setNote(
                    outcome === 'accepted'
                      ? `You and ${p.handle} are now friends.`
                      : `Request sent to ${p.handle}.`,
                  ),
                )
                .catch(() => {
                  /* the hook surfaces the message in friends.error */
                });
            }}
          >
            {already(p.username) ? 'Added' : 'Add'}
          </button>
        </PersonRow>
      ))}
      {query.trim().length >= 2 && results.length === 0 && (
        <p className="fr-empty">{searching ? 'Searching…' : 'No players found.'}</p>
      )}
    </Section>
  );
}

/** THE ONE DISMISS GLYPH, `currentColor`. A `✕` character renders in whatever the UI font
 * makes of it, at a different optical size on every OS (design review 08-22). */
export function CloseGlyph({ size = 14 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true" style={{ verticalAlign: 'middle' }}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

/** monoline people glyph, `currentColor` — the one people-icon this app uses,
 * so every friends control avoids platform emoji (colourful, off-theme, and
 * inconsistent across operating systems). */
export function PeopleGlyph({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true">
      <path d="M16 11a4 4 0 1 0-4-4 4 4 0 0 0 4 4Zm-8 1a3 3 0 1 0-3-3 3 3 0 0 0 3 3Zm0 2c-2.33 0-7 1.17-7 3.5V20h7v-2.5c0-.98.5-1.86 1.3-2.55A11.6 11.6 0 0 0 8 14Zm8 0c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4Z" />
    </svg>
  );
}
