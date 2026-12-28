import type { Alliance, RobotSpec } from '../types';
import type { GameId } from '../games/types';
import { moduleFor } from '../games';
import { ChainRobotPreview } from '../games/chain/RobotPreview';
import { RobotPreview } from './RobotPreview';

/**
 * The game's 2D schematic of a build. TWO components, not one with a `chain` flag: DECODE's is main's,
 * untouched, and Chain Reaction's is its own. A game with a `Preview` slot draws its own (BIOBUZZ's,
 * without `allow3d`, is 2D).
 */
export function RobotSchematic({ spec, game, alliance, size }: { spec: RobotSpec; game: GameId; alliance: Alliance; size: number }) {
  const { Preview } = moduleFor(game);
  if (Preview) return <Preview spec={spec} size={size} alliance={alliance} caption={false} />;
  return game === 'decode' ? <RobotPreview spec={spec} size={size} caption={false} /> : <ChainRobotPreview spec={spec} size={size} caption={false} />;
}

/** THE PICTURE ON A ROBOT CARD: the game's own render where it makes one (BIOBUZZ in 3D), else the
 *  schematic the hero draws. `onStage` is a card on Play, drawn at the menus' tier. */
export function RobotThumb({ spec, game, alliance, onStage }: { spec: RobotSpec; game: GameId; alliance: Alliance; onStage?: boolean }) {
  const { savedThumb: SavedThumb } = moduleFor(game);
  if (SavedThumb) return <SavedThumb spec={spec} alliance={alliance} onStage={onStage} />;
  return (
    <span className="ds-robot-card-thumb">
      <RobotSchematic spec={spec} game={game} alliance={alliance} size={88} />
    </span>
  );
}
