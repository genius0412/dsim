import { useEffect, useMemo, useState } from 'react';
import type { GameSettings } from '../types';
import { QueueCounts } from './QueueCounts';
import { discordInstanceId, inDiscordActivity, roomCodeForInstance } from '../net/discordActivity';
import { RobotStrip } from './Menu';
import { isSolo, SIGN_IN_FIRST, useModeEntries, type ModeEntry } from './playModes';
import { APP_NAME } from '../seasons';
import type { GameId } from '../games/types';
import { StageRobot } from './StageRobot';
import { markTutorialSeen, tutorialSeen } from '../tutorial/flag';

/** what every Play page needs: the desktop's (`ModeSelect`), and a phone's lobby and modes page */
export interface PlayProps {
  settings: GameSettings;
  onChange: (s: GameSettings) => void;
  /** open the builder (Configure ▸ Robot) on the active robot */
  onEditRobot: () => void;
  /** open the presets over Play (App renders `NewRobotDialog`) */
  onNewRobot: () => void;
  /** open the robot importer: a new import, or `id` to edit a library robot. ABSENT where the
   * importer is closed (`importerEnabled`): the Import button is then not drawn. */
  onImport?: (id?: string) => void;
  multiplayer: boolean;
  signedIn: boolean;
  /** show ranked, records and competitions. Off inside a Discord Activity, which has no account
   * (auth is CSP-blocked in the embed) and is meant as a drop-in casual lobby. */
  compete?: boolean;
  onFreeDrive: () => void;
  onSoloMatch: () => void;
  onRecordRun: () => void;
  onDuoRecord: () => void;
  onRanked: () => void;
  onCustomRoom: () => void;
  /** the Public rooms list */
  onBrowse: () => void;
  /** the competitions list (0059). Absent: no entry (an older caller). */
  onCompetitions?: () => void;
  /** host or join a game on this network (docs/lan-selfhost.md) */
  onLan: () => void;
  /** open the Setup popup: Match setup, Practice setup, Autonomous (App renders it) */
  onSetup: () => void;
  /** open the search still running */
  onQueue: () => void;
  onGame: (g: GameId) => void;
  /** a multiplayer game this browser is mid-way through (offer to rejoin it), or null */
  activeGame: { kind: 'ranked' | 'custom' | 'record' } | null;
  onRejoin: () => void;
  /**
   * START THE TUTORIAL — absent when the game has no tutorial. Offered only to a device that has
   * not been through it for THIS game (`tutorialSeen`, per game, fail-open); once played, an offer
   * to be taught is clutter, and Controls keeps an entry that runs it again.
   */
  onTutorial?: () => void;
}

/**
 * THE PLAY PAGE (owner, 2026-10-18, after another simulator's robot select; the right column rebuilt 2026-11-01).
 * It sits over the menu stage, which flew the camera down to the player's robot on the way in: the
 * robot is the picture and the picker row is bottom-left.
 *
 * ⚠️ EVERY MODE IS ON SCREEN, ONE CLICK AWAY (owner, 2026-11-01: "VERY, VERY awkward to navigate
 * the tiny panel on the play page. The current main's navigation is 1000% easier"). The right column
 * is two groups of tiles, Solo and Multiplayer, the way main's "Pick a mode" page lays them out. It
 * used to hold Match setup and Practice setup in a scrolling column with Solo and Multiplayer pinned
 * under them, each of which REPLACED the column with its list and a Back: two clicks and a scroll to
 * any mode, in a column that showed about a card and a half at 1366x768. The two setup cards are now
 * the Solo group's Setup popup (`onSetup`, rendered by App), with a one-line summary under the tiles
 * so a player sees what Solo practice will start with.
 *
 * Every start action is still wrapped in App's `guardStart()` by the caller.
 *
 * The free area over the robot is the drag surface for the 3D orbit (`stageOrbit`): the stage is
 * behind the shell, so the page owns the pointer. On a 2D stage the page draws the robot itself.
 *
 * On a phone the robot is on top and the modes and the picker are two tabs under it, Modes first.
 */

export function ModeSelect(props: PlayProps) {
  const { settings, onChange, onEditRobot, onNewRobot, onImport, multiplayer, activeGame, onRejoin, onTutorial, onSetup } = props;
  const entries = useModeEntries(props);
  // READ PER GAME, and again when the game changes. Not re-read on every render: the flag is set by
  // the tutorial itself, and the card must not vanish mid-interaction.
  const [seen, setSeen] = useState(() => tutorialSeen(settings.game));
  useEffect(() => setSeen(tutorialSeen(settings.game)), [settings.game]);
  /** the phone's two tabs under the robot; ignored from 721px up, where both are on screen */
  const [tab, setTab] = useState<'modes' | 'robot'>('modes');
  /**
   * TWO OF THE ENTRIES BELOW ARE DEAD ENDS INSIDE A DISCORD ACTIVITY, and the embed asks the
   * question itself (`inDiscordActivity()`, host-based, cannot be lost). `activityCode` is the
   * party's MAIN lobby code and needs the instance id, which a storage-blocked reload can lack, so
   * the copy degrades to "you need a room code" rather than printing a code for nothing.
   */
  const inActivity = useMemo(() => inDiscordActivity(), []);
  const activityCode = useMemo(() => {
    const id = discordInstanceId();
    return id ? roomCodeForInstance(id) : '';
  }, []);

  /** a tile's second line: only what the player has to act on. An import's tile is just disabled, since
   *  signing in would not enable it */
  const noteFor = (m: ModeEntry): string | null =>
    m.off === SIGN_IN_FIRST
      ? m.off
      : /* ⚠️ THE LIST CAN NEVER HOLD THIS ACTIVITY'S OWN MATCH: every activity room is a custom
           room, reachable only by its code, so the code is printed where the player looks */
        m.id === 'rooms' && inActivity
        ? activityCode
          ? `This activity’s lobbies aren’t listed. The main one is code ${activityCode}.`
          : 'This activity’s lobbies aren’t listed. You need a room code to watch one.'
        : null;
  /** the mode tiles. A group with an ODD count gives its first tile the whole row (CSS), so the
   *  primary entry is the widest and no group ends on a half-empty row. The sign-in line is
   *  CONDITIONAL, never a reserved blank line, which made every tile a line taller for everybody. */
  const tiles = (solo: boolean) => (
    <div className="ds-play-tiles">
      {entries
        .filter((m) => isSolo(m.id) === solo)
        .map((m) => (
          <button key={m.id} className={`ds-tile${m.id === 'practice' ? ' primary' : ''}`} onClick={m.go} disabled={!!m.off}>
            <span>
              <span className="t">
                {m.label}
                {m.id === 'ranked' && <QueueCounts className="tile" />}
              </span>
              {noteFor(m) && <span className="d">{noteFor(m)}</span>}
            </span>
          </button>
        ))}
    </div>
  );

  const notice = !!activeGame || (!!onTutorial && !seen);
  /* THE ROBOT'S SPACE: the drag surface for the 3D orbit, or the 2D robot on a 2D stage */
  const view = (
    <StageRobot
      settings={settings}
      className={notice ? 'ds-setup-view has-notice' : 'ds-setup-view'}
    />
  );
  /* ONE CARD, TWO LABELLED GROUPS (main's tile sets): a card per group cost a second head, body
      padding and gap, and the column then scrolled at a 1366x768 laptop's 657px viewport */
  const modes = (
    <section className="ds-panel ds-play-modes" aria-label="Modes">
      <div className="ds-play-group">
        <div className="ds-play-head">
          <h2 className="ds-panel-title">Solo</h2>
          <button className="ds-btn small" onClick={onSetup}>
            Setup
          </button>
        </div>
        {tiles(true)}
      </div>
      <div className="ds-play-group">
        <div className="ds-play-head">
          <h2 className="ds-panel-title">Multiplayer</h2>
        </div>
        {tiles(false)}
      </div>
    </section>
  );

  return (
    <div className={`ds-setup tab-${tab}${notice ? ' has-notice' : ''}`}>
      <h1 className="ds-sr">Play</h1>
      {/* THE REJOIN BANNER AND THE TUTORIAL OFFER (owner, 2026-10-18). A SIBLING of the robot's space,
          not inside it, so the layout places it: at the top of the rail beside the robot from 1000px
          (2026-11-02), floating over the robot's space's top-left everywhere else, as before. */}
      {notice && (
        <div className="ds-setup-notice">
          {activeGame && (
            <div className="ds-rejoin" role="alert">
              <b>You’re already in a game.</b>
              <button className="ds-btn primary small" onClick={onRejoin}>
                Rejoin match →
              </button>
            </div>
          )}
          {onTutorial && !seen && (
            <div className="ds-tut-offer">
              <b>New to {APP_NAME}?</b>
              {/* NOT NOW sets the flag that finishing or exiting a run sets (design review 12-13) */}
              <span className="ds-tut-offer-acts">
                <button
                  className="ds-btn ghost small"
                  onClick={() => {
                    markTutorialSeen(settings.game);
                    setSeen(true);
                  }}
                >
                  Not now
                </button>
                <button className="ds-btn primary small" onClick={onTutorial}>
                  Start the tutorial
                </button>
              </span>
            </div>
          )}
        </div>
      )}
      {view}

      {/* THE PHONE'S TABS. Toggle buttons, not a tablist (OptRow's ruling). Hidden from 721px up. */}
      <div className="ds-setup-tabs ds-segs" role="group" aria-label="Show">
        <button className={`ds-seg${tab === 'modes' ? ' on' : ''}`} aria-pressed={tab === 'modes'} onClick={() => setTab('modes')}>
          Modes
        </button>
        <button className={`ds-seg${tab === 'robot' ? ' on' : ''}`} aria-pressed={tab === 'robot'} onClick={() => setTab('robot')}>
          Robot
        </button>
      </div>

      <section className="ds-panel ds-setup-picker">
        <div className="ds-panel-h">
          <h2 className="ds-panel-title">Robot</h2>
          {/* EDIT SAYS WHAT A SECOND CLICK ON THE CARD THAT IS ON DOES (owner, 2026-11-01: "the UI is
              still unintuitive"): the robot page, Configure's Robot section. It is the ONE edit here:
              the cards carry no ✎ (owner, 2026-11-06), and the name and team are fields on that page */}
          <div className="ds-actions">
            <button className="ds-btn small" onClick={onNewRobot}>
              New robot
            </button>
            <button className="ds-btn small" onClick={onEditRobot}>
              Edit
            </button>
            {/* ONLY WHERE THE IMPORTER IS OPEN: the caller passes `onImport` only when
                `importerEnabled()` is true, so on production this button is not drawn at all */}
            {onImport && (
              <button className="ds-btn small" onClick={() => onImport()}>
                Import
              </button>
            )}
          </div>
        </div>
        <div className="ds-panel-body">
          <RobotStrip settings={settings} onChange={onChange} onEdit={onEditRobot} />
        </div>
      </section>

      <div className="ds-setup-side">
        {!multiplayer && (
          <p className="ds-hint ds-setup-offline" role="status">
            Online play is unavailable: this build has no game server.
          </p>
        )}
        {modes}
      </div>
    </div>
  );
}
