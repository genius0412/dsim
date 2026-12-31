import { useState } from 'react';
import type { FriendsCtx } from './friendsContext';
import { confirmBlock, confirmUnfriend } from './friendsContext';

/**
 * Friend/block controls for a profile you're viewing (not your own). Rendered
 * next to `ShareButton` in the profile header. Reads the shared friends store
 * (`FriendsCtx`) the menu shell already mounts — no new API surface, just
 * contextual buttons over the existing add/accept/decline/cancel/unfriend/block/
 * unblock/challenge mutations, picked by matching this profile's `username`
 * against the caller's friends/incoming/outgoing/blocked lists.
 */
export function ProfileFriendActions({
  username,
  friends,
}: {
  username: string;
  friends: FriendsCtx;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (friends.unavailable) return null;

  const { friends: list, incoming, outgoing, blocked } = friends.data;
  const friendRow = list.find((f) => f.username === username);
  const isFriend = !!friendRow;
  const incomingReq = incoming.find((p) => p.username === username);
  const outgoingReq = outgoing.find((p) => p.username === username);
  const isBlocked = blocked.some((p) => p.username === username);
  // challengeable straight from the profile when they're online + free (not DND,
  // not mid-match)
  const challengeable =
    !!friendRow && friendRow.online && friendRow.status !== 'dnd' && friendRow.activity !== 'match';

  const run = (fn: () => Promise<unknown>): void => {
    setBusy(true);
    setError('');
    void fn()
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'That didn’t work. Try again.'))
      .finally(() => setBusy(false));
  };
  const said = error && (
    <span className="ds-hint" role="alert">
      <span className="err">{error}</span>
    </span>
  );

  if (isBlocked) {
    return (
      <span className="ds-profile-friend-actions">
        <button
          className="ds-btn ghost small"
          disabled={busy}
          onClick={() => run(() => friends.unblock(username))}
        >
          Blocked · Unblock
        </button>
        {said}
      </span>
    );
  }

  if (isFriend) {
    return (
      <span className="ds-profile-friend-actions">
        {/* the status LEADS the row. It sat between the primary action and the two
            destructive ones, which is the one place a badge cannot go: the eye
            groups by distance, so it read as a third button in the middle of a
            strip of buttons rather than as the state they act on. */}
        <span className="ds-chip on">Friends</span>
        {challengeable && (
          <button
            className="ds-btn primary small"
            disabled={busy}
            onClick={() => friends.openChallenge(username)}
          >
            Challenge
          </button>
        )}
        <button className="ds-btn ghost small" disabled={busy} onClick={() => confirmUnfriend(username) && run(() => friends.unfriend(username))}>
          Unfriend
        </button>
        <button className="ds-btn ghost small" disabled={busy} onClick={() => confirmBlock(username) && run(() => friends.block(username))}>
          Block
        </button>
        {said}
      </span>
    );
  }

  if (incomingReq) {
    return (
      // `small`, like every other branch, the `ShareButton` beside it and every other panel
      // header's action: one size, whatever your relationship with the person is.
      <span className="ds-profile-friend-actions">
        <button className="ds-btn primary small" disabled={busy} onClick={() => run(() => friends.accept(username))}>
          Accept
        </button>
        <button className="ds-btn ghost small" disabled={busy} onClick={() => run(() => friends.decline(username))}>
          Decline
        </button>
        {said}
      </span>
    );
  }

  if (outgoingReq) {
    return (
      <span className="ds-profile-friend-actions">
        <button className="ds-btn ghost small" disabled={busy} onClick={() => run(() => friends.cancel(username))}>
          Request sent · Cancel
        </button>
        {said}
      </span>
    );
  }

  return (
    <span className="ds-profile-friend-actions">
      <button className="ds-btn small" disabled={busy} onClick={() => run(() => friends.add(username))}>
        Add friend
      </button>
      <button className="ds-btn ghost small" disabled={busy} onClick={() => confirmBlock(username) && run(() => friends.block(username))}>
        Block
      </button>
      {said}
    </span>
  );
}
