import type { PlayProps } from './ModeSelect';
import type { GameId } from '../types';
import { visibleGames } from '../seasonVisibility';
import { seasonFor } from '../seasons';
import { backInApp } from './pageScroll';
import { goHome } from './shellState';
import { PhonePage } from './PhonePage';

/** A PHONE'S MODES (owner, approved 2026-12-26): every way to play, each with a line saying what it is */
export function PhoneModes({ settings, onGame, onSetup, onSoloMatch, onFreeDrive }: PlayProps) {
  return (
    <PhonePage<GameId>
      title="Modes"
      className="ph-modes"
      onBack={() => void (backInApp() || goHome())}
      tabs={visibleGames().map((g) => ({ id: g.id, label: seasonFor(g.id).name }))}
      on={settings.game}
      onTab={onGame}
      foot={
        <button className="ds-btn ph-key" onClick={onSetup}>
          Match setup
        </button>
      }
    >
      <button className="ds-tile" onClick={onSoloMatch}>Solo practice</button>
      <button className="ds-tile" onClick={onFreeDrive}>Free drive</button>
    </PhonePage>
  );
}
