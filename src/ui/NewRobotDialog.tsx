import type { GameSettings } from '../types';
import { OverlayDialog } from './OverlayDialog';
import { RobotPicker } from './RobotPicker';
import { pickPreset, startOwnBuild } from './Menu';

/**
 * PLAY'S "NEW ROBOT": the presets in a popup over Play, so a player who wants another robot is one click
 * from driving it. It used to put the first preset on and open the builder, the longest form in the app.
 * A pick closes the popup: the robot is on the stage behind it, and the one it replaced keeps its card.
 */
export function NewRobotDialog({
  settings,
  onChange,
  onEditRobot,
  onClose,
}: {
  settings: GameSettings;
  onChange: (s: GameSettings) => void;
  onEditRobot: () => void;
  onClose: () => void;
}) {
  return (
    <OverlayDialog title="New robot" onClose={onClose} page wide>
      <RobotPicker
        spec={settings.spec}
        game={settings.game}
        alliance={settings.alliance}
        onStage
        onPick={(p) => {
          pickPreset(settings, onChange, p);
          onClose();
        }}
      />
      <div className="ds-actions">
        <button className="ds-btn" onClick={() => startOwnBuild(settings, onChange, onEditRobot)}>
          Build your own
        </button>
      </div>
    </OverlayDialog>
  );
}
