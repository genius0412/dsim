import { useState } from 'react';
import type { Alliance, RobotSpec } from '../types';
import type { GameId } from '../games/types';
import { RobotCard } from './RobotCard';
import { RobotThumb } from './RobotThumb';
import { teamLine } from './robotLabels';
import { presetsOf, usefulFilters } from './robotPresets';

/**
 * THE PRESETS, SIDE BY SIDE (owner, 2026-12-28: "Robot configuring is really hard. Give people a better
 * way to select presets"). They were one row of text cards that scrolled sideways: four in view, no
 * picture, no way to ask for a kind of robot. A grid with a picture on every card, and a filter per
 * thing a player chooses by. The builder, Play's New robot and first-time setup all draw this one.
 *
 * `spec` is the robot being driven, or absent where none of these is it (an imported one).
 */
export function RobotPicker({
  spec,
  game,
  alliance,
  onStage,
  onPick,
}: {
  spec?: RobotSpec;
  game: GameId;
  alliance: Alliance;
  /** over Play or before the first match: drawn at the menus' tier */
  onStage?: boolean;
  onPick: (preset: RobotSpec) => void;
}) {
  const set = presetsOf(game);
  const filters = usefulFilters(set);
  const [picked, setPicked] = useState<string | null>(null);
  const filter = filters.find((f) => f.id === picked);
  return (
    <div className="ds-robot-picker">
      {filters.length > 1 && (
        <div className="ds-segs" role="group" aria-label="Show">
          <button type="button" className={`ds-seg${filter ? '' : ' on'}`} aria-pressed={!filter} onClick={() => setPicked(null)}>
            All
          </button>
          {filters.map((f) => (
            <button key={f.id} type="button" className={`ds-seg${f === filter ? ' on' : ''}`} aria-pressed={f === filter} onClick={() => setPicked(f.id)}>
              {f.label}
            </button>
          ))}
        </div>
      )}
      <div className="ds-opts robots" role="group" aria-label="Presets">
        {set.list.map(
          (p) =>
            (!filter || filter.has(p)) && (
              <RobotCard
                key={p.name}
                spec={p}
                game={game}
                tall
                on={!!spec && !spec.imported && set.matches(spec, p)}
                // a documented, real-world robot: marked on the CARD, which survives any reflow of the grid
                real={set.real?.(p)}
                first={p === set.first}
                // who built it, for a real team's robot. A demo's `teamName` is a tagline and is not printed
                team={p.teamNumber ? teamLine(p) : undefined}
                thumb={<RobotThumb spec={p} game={game} alliance={alliance} onStage={onStage} />}
                onPick={() => onPick(p)}
              />
            ),
        )}
      </div>
    </div>
  );
}
