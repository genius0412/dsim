import type { PlayProps } from './ModeSelect';
import type { HomeMenu } from './HomeMenu';
import type { ShellNav } from './AppShell';
import type { ComponentProps } from 'react';
import { APP_NAME } from '../seasons';
import { StageRobot } from './StageRobot';
import { RobotStrip } from './Menu';
import { QueueBar } from './QueueBar';

/**
 * A PHONE'S LOBBY (owner, approved 2026-12-26): Home and Play in one page over the menu stage. The robot stands
 * in the middle, the mode and Play are under the right thumb, and everything else is around the edge.
 */
export function PhoneLobby({
  settings,
  onChange,
  onEditRobot,
  onQueue,
  onSoloMatch,
  ranked,
  covered,
  onModes,
  onNav,
}: PlayProps & {
  /** the ranked panel is up, in the mode card's place (App draws it) */
  ranked: boolean;
  /** a popup lies over the whole lobby */
  covered: boolean;
  /** open the page of modes */
  onModes: () => void;
  onNav: (n: ShellNav) => void;
  handle?: string | null;
  /** the year card, inside its window */
  wrapped?: ComponentProps<typeof HomeMenu>['wrapped'];
}) {
  return (
    <div className="ph-play ph-lobby">
      <h1 className="ds-sr">{APP_NAME}</h1>
      <StageRobot settings={settings} className="ph-play-view" />
      <div className="ph-play-top">
        <button className="ds-btn ph-key" onClick={() => onNav('profile')}>Profile</button>
        <button className="ds-btn ph-key" onClick={() => onNav('records')}>Records</button>
        <button className="ds-btn ph-key" onClick={() => onNav('configure')}>Settings</button>
        {!covered && <QueueBar onOpen={onQueue} />}
      </div>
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
          <button className="ds-btn ph-key" onClick={onModes}>Change mode</button>
          <button className="ds-btn primary ph-key" onClick={onSoloMatch}>Play</button>
        </div>
      )}
    </div>
  );
}
