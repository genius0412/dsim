import { useEffect, useState, type ReactNode } from 'react';
import type { GameId } from '../types';
import type { ShellNav } from './AppShell';
import type { PlayProps } from './ModeSelect';
import { authClient, authEnabled } from '../lib/authClient';
import { fetchUserStats, type UserStats } from '../net/api';
import { APP_NAME, seasonFor } from '../seasons';
import { markTutorialSeen, tutorialSeen } from '../tutorial/flag';
import { CloseGlyph } from './CloseGlyph';
import { RobotStrip } from './Menu';
import { SIGN_IN_FIRST, useLastMode, useModeEntries, type ModeEntry } from './playModes';
import { QueueBar } from './QueueBar';
import { SponsorPresents } from './Sponsor';
import { StageRobot } from './StageRobot';

const Icon = ({ children }: { children: ReactNode }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

/** who is playing, and their rating in this game once they have one; or the way to sign in */
function ProfileChip({ handle, game, onOpen }: { handle?: string | null; game: GameId; onOpen: () => void }) {
  const session = authEnabled ? authClient!.useSession() : null;
  const user = session?.data?.user;
  const [stats, setStats] = useState<UserStats | null>(null);
  useEffect(() => {
    setStats(null);
    if (!user?.id) return;
    let alive = true;
    fetchUserStats(user.id, undefined, game)
      .then((s) => alive && setStats(s))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [user?.id, game]);
  const elo = stats?.elo.find((e) => e.games > 0);
  // blank while the session or the name is on its way, never the wrong one
  const name = user ? (handle === undefined ? '' : (handle ?? user.name ?? 'Player')) : session?.isPending ? '' : authEnabled ? 'Sign in' : 'Profile';
  return (
    <button className="ds-btn ph-key ph-chip" onClick={onOpen} aria-label={name || 'Profile'}>
      <span className="ds-avatar" aria-hidden="true">
        {user && name ? name.trim().slice(0, 1).toUpperCase() : '?'}
      </span>
      <span className="ph-chip-name">
        {name}
        {elo && (
          <small>
            {elo.mode} · {elo.rating}
          </small>
        )}
      </span>
    </button>
  );
}

/** the big button, in one place on the lobby and on Modes. Ranked signed out offers the sign-in instead */
export function PlayKey({ mode, onSignIn }: { mode: ModeEntry; onSignIn: () => void }) {
  const signIn = mode.off === SIGN_IN_FIRST;
  return (
    <button className="ds-btn primary ph-playkey" disabled={!!mode.off && !signIn} onClick={signIn ? onSignIn : mode.go}>
      {signIn ? 'Sign in' : 'Play'}
    </button>
  );
}

/**
 * A PHONE'S LOBBY (owner, approved 2026-12-26): Home and Play in one page over the menu stage. The robot stands
 * in the middle, the mode and Play are under the right thumb, and everything else is around the edge. The
 * Friends button is the shell's own panel, placed between Records and Settings by CSS.
 */
export function PhoneLobby({
  ranked,
  onModes,
  onNav,
  handle,
  unseen,
  ...props
}: PlayProps & {
  /** the ranked panel is up, in the mode card's place (App draws it) */
  ranked: boolean;
  /** open the page of modes */
  onModes: () => void;
  onNav: (n: ShellNav) => void;
  handle?: string | null;
  /** the year card, which lives under Settings, has not been opened */
  unseen?: boolean;
}) {
  const { settings, onChange, onEditRobot, activeGame, onRejoin, onTutorial, onQueue } = props;
  const { mode, queued } = useLastMode(settings.game, useModeEntries(props));
  const [taught, setTaught] = useState(false);
  const offer = !!onTutorial && !taught && !tutorialSeen(settings.game);
  return (
    <div className="ph-play ph-lobby">
      <h1 className="ds-sr">{APP_NAME}</h1>
      <StageRobot settings={settings} className="ph-play-view" />
      <div className="ph-play-top">
        <ProfileChip handle={handle} game={settings.game} onOpen={() => onNav('profile')} />
        <SponsorPresents />
      </div>
      <nav className="ph-lobby-nav" aria-label="Pages">
        <button className="ds-btn ph-key" onClick={() => onNav('records')}>
          <Icon>
            <path d="M8 21h8M12 16v5M7 3h10v7a5 5 0 0 1-10 0zM7 5H3v2a4 4 0 0 0 4 4M17 5h4v2a4 4 0 0 1-4 4" />
          </Icon>
          Records
        </button>
        <button className="ds-btn ph-key" onClick={() => onNav('configure')}>
          <Icon>
            <path d="M3 7h9M18 7h3M3 17h3M12 17h9" />
            <circle cx="15" cy="7" r="3" />
            <circle cx="9" cy="17" r="3" />
          </Icon>
          Settings
          {unseen && <span className="ds-wr-dot corner" role="img" aria-label="New" />}
        </button>
      </nav>
      <div className="ph-play-foot">
        <div className="ph-play-row">
          <RobotStrip settings={settings} onChange={onChange} onEdit={onEditRobot} names />
          <button className="ds-btn ph-key" onClick={onEditRobot}>
            Edit robot
          </button>
        </div>
      </div>
      {!ranked && (
        <div className="ph-play-side">
          {/* ONE LINE OVER THE MODE, the most pressing: a match to go back to, a search, or the first-run offer */}
          {activeGame ? (
            <div className="ph-line" role="alert">
              <b>You’re in a match</b>
              <button className="ds-btn primary ph-key" onClick={onRejoin}>
                Rejoin
              </button>
            </div>
          ) : queued ? (
            <QueueBar onOpen={onQueue} />
          ) : (
            offer && (
              <div className="ph-line">
                <b>New here?</b>
                <button className="ds-btn ph-key" onClick={onTutorial}>
                  Tutorial
                </button>
                <button
                  className="ds-btn ghost ph-key"
                  aria-label="Not now"
                  onClick={() => {
                    markTutorialSeen(settings.game);
                    setTaught(true);
                  }}
                >
                  <CloseGlyph size={12} />
                </button>
              </div>
            )
          )}
          <div className="ph-mode">
            <span>
              <small>{queued ? 'While you wait' : seasonFor(settings.game).name}</small>
              <b>{mode.label}</b>
              {mode.off && <small>{mode.off}</small>}
            </span>
            <button className="ds-btn ph-key" onClick={onModes} aria-label="Change mode">
              Change
            </button>
          </div>
          <PlayKey mode={mode} onSignIn={() => onNav('profile')} />
        </div>
      )}
    </div>
  );
}
