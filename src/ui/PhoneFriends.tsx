import { CloseGlyph } from './CloseGlyph';
import { useEffect, useState, type ReactNode } from 'react';
import { fetchUserStatsByUsername, type FriendRow, type PresenceStatus, type PublicProfile, type RoomInvite, type UserStats } from '../net/api';
import { AuthPanel } from './AuthPanel';
import { formatLabel, isRetired } from './challenge';
import { TILES, useSendChallenge } from './ChallengePicker';
import { confirmBlock, confirmUnfriend, useFriendsCtx } from './friendsContext';
import {
  AddFriend,
  canChallenge,
  FoldSection,
  offlineFor,
  PersonRow,
  presenceDot,
  presenceLine,
  RecentlyPlayed,
  Section,
  STATUS_OPTIONS,
} from './FriendsPanel';
import { PhonePick } from './PhonePick';
import { PhoneSheet } from './PhoneRoom';
import { useDialog } from './useDialog';

type Person = PublicProfile | FriendRow;

const initials = (name: string | null | undefined): string => name?.trim().slice(0, 2).toUpperCase() || '?';

function Avatar({ name, dot }: { name: string | null | undefined; dot?: 'online' | 'busy' | 'dnd' | null }) {
  return (
    <span className="ds-avatar md ph-ava" aria-hidden="true">
      {initials(name)}
      {dot && <span className={dot === 'online' ? 'fr-dot' : `fr-dot ${dot}`} />}
    </span>
  );
}
const face = (p: Person): ReactNode => <Avatar name={p.handle} dot={'online' in p && p.online ? presenceDot(p) : null} />;

/** what the status button says: your own state, not the setting's name */
const MY_STATUS: Record<PresenceStatus | 'auto', string> = {
  auto: 'You’re online',
  online: 'You’re online',
  dnd: 'Do not disturb',
  invisible: 'You look offline',
};

/**
 * THE FRIENDS LIST ON A PHONE (owner, approved 2026-12-26): the whole screen upright, a panel on the right
 * sideways. What waits for you is first, then who is online. A row has one button, the likeliest thing to
 * do with that person, and a tap on the person opens a sheet with the rest. `FriendsPanel` opens it and
 * owns the state both share.
 */
export function PhoneFriends({
  signedIn,
  myUserId,
  inRoom,
  invited,
  onInvite,
  onOpenProfile,
  onJoinInvite,
  onSpectate,
  onClose,
}: {
  signedIn: boolean;
  myUserId?: string | null;
  /** in a room: a friend is invited to it, and no other room is started */
  inRoom: boolean;
  invited: Record<string, 'sending' | 'sent'>;
  onInvite: (username: string) => void;
  /** absent while leaving this screen would abandon a live room */
  onOpenProfile?: (username: string) => void;
  onJoinInvite: (invite: RoomInvite) => void;
  onSpectate: (room: string, region?: string) => void;
  onClose: () => void;
}) {
  const friends = useFriendsCtx();
  const { incoming, outgoing, blocked, invites, friends: list, status, sent = [] } = friends.data;
  const [adding, setAdding] = useState(false);
  const [auth, setAuth] = useState(false);
  const [picked, setPicked] = useState<Person | null>(null);
  // the live row, so the sheet follows the poll
  const person = picked && (list.find((f) => f.userId === picked.userId) ?? picked);
  const ref = useDialog(adding ? () => setAdding(false) : onClose);
  const online = list.filter((f) => f.online);
  const offline = list.filter((f) => !f.online);
  const open = (p: Person) => (anchor: HTMLElement) => {
    anchor.focus();
    setPicked(p);
  };
  const usable = signedIn && !friends.unavailable;

  const inviteKey = (username: string, wide = false): ReactNode => (
    <button className={`ds-btn primary ph-key${wide ? ' wide' : ''}`} disabled={!!invited[username]} onClick={() => onInvite(username)}>
      {invited[username] === 'sending' ? 'Inviting…' : invited[username] === 'sent' ? 'Invited' : wide ? 'Invite to this room' : 'Invite'}
    </button>
  );
  const watchKey = (f: FriendRow, wide = false): ReactNode =>
    f.watch && (
      <button className={`ds-btn ph-key${wide ? ' wide' : ''}`} onClick={() => onSpectate(f.watch!.room, f.watch!.region)}>
        {wide ? 'Watch the match' : 'Watch'}
      </button>
    );
  const action = (f: FriendRow): ReactNode =>
    f.watch
      ? watchKey(f)
      : !canChallenge(f)
        ? null
        : inRoom
          ? inviteKey(f.username!)
          : (
              <button className="ds-btn ph-key" onClick={() => setPicked(f)}>
                Challenge
              </button>
            );

  return (
    <>
      <div className="fr-scrim" onClick={onClose} aria-hidden="true" />
      <div ref={ref} className="ph-friends" role="dialog" aria-modal="true" aria-label="Friends" tabIndex={-1}>
        <div className="ph-friends-h">
          {adding ? (
            <button className="ds-btn ph-key" onClick={() => setAdding(false)} aria-label="Back to friends">
              <span aria-hidden="true">←</span>
            </button>
          ) : (
            usable && <Avatar name={friends.me} dot={status === 'invisible' ? null : status === 'dnd' ? 'dnd' : 'online'} />
          )}
          <div className="ph-friends-t">
            <h2>{adding ? 'Add friends' : 'Friends'}</h2>
            {usable && !adding && (
              <PhonePick
                label="Status"
                shown={MY_STATUS[status ?? 'auto']}
                value={status ?? 'auto'}
                options={STATUS_OPTIONS}
                onChange={(v) => void friends.setStatus(v === 'auto' ? null : (v as PresenceStatus))}
              />
            )}
          </div>
          {usable && !adding && (
            <button className="ds-btn ph-key" onClick={() => setAdding(true)} aria-label="Add friends">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
                <path d="M10 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4Zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4Zm10-7V4h-2v3h-3v2h3v3h2V9h3V7Z" />
              </svg>
            </button>
          )}
          <button className="ds-btn ph-key" onClick={onClose} aria-label="Close friends">
            <CloseGlyph size={18} />
          </button>
        </div>

        {!signedIn ? (
          <div className="ph-friends-none">
            <p>Sign in to add friends and see who’s online.</p>
            <button className="ds-btn primary ph-key" onClick={() => setAuth(true)}>
              Sign in
            </button>
          </div>
        ) : friends.unavailable ? (
          <p className="ph-friends-none">Friends aren’t available on this server yet.</p>
        ) : (
          <>
            {friends.error && (
              <p className="fr-error" role="alert">
                {friends.error}
              </p>
            )}
            {adding ? (
              <>
                <AddFriend onAdd={friends.add} known={friends.data} lead={face} />
                <RecentlyPlayed myUserId={myUserId} known={friends.data} onAdd={friends.add} previewOf={open} lead={face} />
              </>
            ) : (
              <>
                {invites.length + incoming.length > 0 && (
                  <div className="ph-friends-wait">
                    <Section title="Waiting for you" count={invites.length + incoming.length}>
                      {invites.map((inv) => (
                        <PersonRow
                          key={inv.id}
                          p={inv.from}
                          lead={face(inv.from)}
                          sub={isRetired(inv.format) ? formatLabel(inv.format) : `Challenged you, ${challengeName(inv.format)}`}
                        >
                          {!isRetired(inv.format) && (
                            <button className="ds-btn primary ph-key" onClick={() => onJoinInvite(inv)}>
                              Accept
                            </button>
                          )}
                          <button
                            className="ds-btn ph-key"
                            aria-label={isRetired(inv.format) ? 'Dismiss' : `Decline ${inv.from.handle}’s challenge`}
                            onClick={() => void (isRetired(inv.format) ? friends.dismissInvite : friends.declineInvite)(inv.id)}
                          >
                            <CloseGlyph />
                          </button>
                        </PersonRow>
                      ))}
                      {incoming.map((p) => (
                        <PersonRow key={p.userId} p={p} lead={face(p)} sub="Friend request" onPreview={open(p)}>
                          <button className="ds-btn primary ph-key" onClick={() => void friends.accept(p.username ?? '')}>
                            Accept
                          </button>
                          <button
                            className="ds-btn ph-key"
                            aria-label={`Decline ${p.handle}’s request`}
                            onClick={() => void friends.decline(p.username ?? '')}
                          >
                            <CloseGlyph />
                          </button>
                        </PersonRow>
                      ))}
                    </Section>
                  </div>
                )}
                {friends.ready && list.length === 0 && (
                  <div className="ph-friends-none">
                    <p>No friends yet. Add someone to play with them and see when they’re online.</p>
                    <button className="ds-btn primary ph-key" onClick={() => setAdding(true)}>
                      Add friends
                    </button>
                  </div>
                )}
                {online.length > 0 && (
                  <Section title="Online" count={online.length}>
                    {online.map((f) => (
                      <PersonRow key={f.userId} p={f} lead={face(f)} sub={presenceLine(f)} onPreview={open(f)}>
                        {action(f)}
                      </PersonRow>
                    ))}
                  </Section>
                )}
                {offline.length > 0 && (
                  <Section title="Offline" count={offline.length}>
                    {offline.map((f) => (
                      <PersonRow key={f.userId} p={f} lead={face(f)} sub={offlineFor(f.offlineSeconds)} onPreview={open(f)} />
                    ))}
                  </Section>
                )}
                {sent.length + outgoing.length > 0 && (
                  <Section title="Sent" count={sent.length + outgoing.length}>
                    {sent.map((s) => (
                      <PersonRow
                        key={s.id}
                        p={s.to}
                        lead={face(s.to)}
                        sub={`${s.declined ? 'Declined' : 'Waiting'}, ${challengeName(s.format)}`}
                      >
                        <button className="ds-btn ph-key" onClick={() => void friends.cancelInvite(s.id)}>
                          {s.declined ? 'Clear' : 'Cancel'}
                        </button>
                      </PersonRow>
                    ))}
                    {outgoing.map((p) => (
                      <PersonRow key={p.userId} p={p} lead={face(p)} sub="Friend request sent" onPreview={open(p)}>
                        <button className="ds-btn ph-key" onClick={() => void friends.cancel(p.username ?? '')}>
                          Cancel
                        </button>
                      </PersonRow>
                    ))}
                  </Section>
                )}
                {blocked.length > 0 && (
                  <FoldSection title="Blocked" count={blocked.length}>
                    {blocked.map((p) => (
                      <PersonRow key={p.userId} p={p} lead={face(p)}>
                        <button
                          className="ds-btn ph-key"
                          disabled={!p.username}
                          onClick={() => p.username && void friends.unblock(p.username)}
                        >
                          Unblock
                        </button>
                      </PersonRow>
                    ))}
                  </FoldSection>
                )}
              </>
            )}
          </>
        )}
      </div>
      {person && (
        <PersonSheet
          key={person.userId}
          person={person}
          friend={list.find((f) => f.userId === person.userId)}
          play={(f) =>
            f.watch ? watchKey(f, true) : !canChallenge(f) ? null : inRoom ? inviteKey(f.username!, true) : <Formats username={f.username!} />
          }
          onOpenProfile={onOpenProfile}
          onClose={() => setPicked(null)}
        />
      )}
      {auth && <AuthPanel onClose={() => setAuth(false)} />}
    </>
  );
}

/** the picker's formats with a room first: the one button that is filled leads */
const ORDER: readonly string[] = ['casual1v1', 'casual2v2', 'ranked2v2', 'duorecord'];
/** "1v1" for a room, the format's own name for the rest */
const challengeName = (format: string | null): string =>
  format === 'casual2v2' ? '2v2' : format === null || format === 'casual1v1' ? '1v1' : formatLabel(format);

/** the four ways to play with a friend. Sending goes to the room or the queue, which closes all of this */
function Formats({ username }: { username: string }) {
  const friends = useFriendsCtx();
  const { busy, error, pick, state } = useSendChallenge((f) => friends.challenge(username, f));
  const formats = [...TILES].sort((a, b) => ORDER.indexOf(a.format) - ORDER.indexOf(b.format));
  return (
    <>
      <div className="ph-sheet-list two">
        {formats.map((t) => (
          <button
            key={t.format}
            className={`ds-btn ph-key${t.format === 'casual1v1' ? ' primary' : ''}`}
            disabled={!!busy || state(t) !== 'ok'}
            onClick={() => pick(t.format)}
          >
            {busy === t.format ? 'Sending…' : t.short}
          </button>
        ))}
      </div>
      {TILES.some((t) => state(t) === 'unsupported') && <p className="fr-note">Ranked 2v2 isn’t available on this server.</p>}
      {error && (
        <p className="ds-form-err" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

function PersonSheet({
  person,
  friend,
  play,
  onOpenProfile,
  onClose,
}: {
  person: Person;
  friend: FriendRow | undefined;
  play: (f: FriendRow) => ReactNode;
  onOpenProfile?: (username: string) => void;
  onClose: () => void;
}) {
  const friends = useFriendsCtx();
  const { username } = person;
  const [stats, setStats] = useState<UserStats | 'loading' | 'error'>('loading');
  useEffect(() => {
    if (!username) return;
    let alive = true;
    fetchUserStatsByUsername(username, undefined, friends.game)
      .then((s) => alive && setStats(s))
      .catch(() => alive && setStats('error'));
    return () => {
      alive = false;
    };
  }, [username, friends.game]);
  const s = typeof stats === 'string' ? null : stats;
  const rating = (mode: '1v1' | '2v2'): number | string => s?.elo.find((e) => e.mode === mode)?.rating ?? '—';
  const playing = friend && play(friend);
  return (
    <PhoneSheet
      title={person.handle ?? 'Player'}
      head={
        <div className="ph-person">
          {face(person)}
          <div>
            <h2>{person.handle ?? 'Player'}</h2>
            <p>
              {username && `@${username}`}
              {friend && ` · ${friend.online ? presenceLine(friend) : offlineFor(friend.offlineSeconds)}`}
            </p>
          </div>
        </div>
      }
      onClose={onClose}
    >
      <div className="ph-sheet-list" aria-busy={stats === 'loading'}>
        {stats === 'error' ? (
          <p className="fr-note">Couldn’t load their stats.</p>
        ) : (
          <dl className="ph-person-stats">
            {(
              [
                ['1v1 rating', rating('1v1')],
                ['2v2 rating', rating('2v2')],
                ['Ranked W–L', s && s.match.played > 0 ? `${s.match.wins}–${s.match.losses}` : '—'],
              ] as const
            ).map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd className="ds-num">{v}</dd>
              </div>
            ))}
          </dl>
        )}
        {playing && (
          <>
            <h3 className="fr-sec-h">Play together</h3>
            {playing}
          </>
        )}
        {username && (
          <div className="ph-sheet-list two ph-person-more">
            {onOpenProfile && (
              <button className="ds-btn ph-key" onClick={() => onOpenProfile(username)}>
                View profile
              </button>
            )}
            {friend && (
              <button
                className="ds-btn ph-key"
                onClick={() => {
                  if (!confirmUnfriend(username)) return;
                  onClose();
                  void friends.unfriend(username);
                }}
              >
                Unfriend
              </button>
            )}
            <button
              className="ds-btn ph-key ph-person-block"
              onClick={() => {
                if (!confirmBlock(username)) return;
                onClose();
                void friends.block(username);
              }}
            >
              Block
            </button>
          </div>
        )}
      </div>
    </PhoneSheet>
  );
}
