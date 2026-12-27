import type { GameId } from '../types';
import type { PlayProps } from './ModeSelect';
import { seasonFor } from '../seasons';
import { visibleGames } from '../seasonVisibility';
import { backInApp } from './pageScroll';
import { PlayKey } from './PhoneLobby';
import { PhonePage } from './PhonePage';
import { isSolo, useLastMode, useModeEntries, type ModeEntry } from './playModes';
import { QueueBar } from './QueueBar';
import { QueueCounts } from './QueueCounts';
import { goHome } from './shellState';

/** alone or with one partner: the first group */
const small = (m: ModeEntry): boolean => isSolo(m.id) || m.id === 'duo';

/**
 * A PHONE'S MODES (owner, approved 2026-12-26): every way to play, each with a line saying what it is. A tap
 * chooses, and Play stays exactly where it is in the lobby.
 */
export function PhoneModes({ onSignIn, ...props }: PlayProps & { onSignIn: () => void }) {
  const { settings, onGame, onSetup, onQueue } = props;
  const entries = useModeEntries(props);
  const { mode, queued, choose } = useLastMode(settings.game, entries);
  const group = (title: string, list: ModeEntry[]) => (
    <section aria-label={title}>
      <h2>{title}</h2>
      <div style={{ '--n': Math.max(4, list.length) } as React.CSSProperties}>
        {list.map((m) => (
          <button
            key={m.id}
            className="ds-tile"
            aria-pressed={m === mode}
            // the search is already running: Ranked opens it
            onClick={() => (queued && m.id === 'ranked' ? onQueue() : choose(m.id))}
          >
            <span className="t">{m.label}</span>
            <span className="d">{m.off ?? m.line}</span>
            {m.id === 'ranked' && <QueueCounts className="tile" />}
          </button>
        ))}
      </div>
    </section>
  );
  const game = seasonFor(settings.game).name;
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
      <div className="ph-modes-list">
        {group('Solo', entries.filter(small))}
        {group('With other people', entries.filter((m) => !small(m)))}
      </div>
      <div className="ph-modes-foot">
        {queued ? (
          <QueueBar onOpen={onQueue} />
        ) : (
          <p>
            <small>
              {game} · {settings.spec.name}
            </small>
            <b>{mode.label}</b>
          </p>
        )}
        <PlayKey mode={mode} onSignIn={onSignIn} />
      </div>
    </PhonePage>
  );
}
