import type { GameModule } from '../module';
import { CHAIN_SIM } from './sim';
import { CHAIN_HALF_X, CHAIN_HALF_Y } from './config';
import { drawChainField } from './drawField';
import { drawChainBalls } from './draw';
import { drawChainRobot } from './drawRobot';
import { ChainHudChips } from './HudSlots';

/**
 * Chain Reaction as a full (client) `GameModule` — the DOM-free `CHAIN_SIM` plus
 * the field + particle/catalyst renderers and its builder/HUD spec. `showScoreHud`
 * true (CR is scored now); no start editor yet (no G304 model).
 */
export const CHAIN_MODULE: GameModule = {
  ...CHAIN_SIM,
  boardHalf: { halfX: CHAIN_HALF_X, halfY: CHAIN_HALF_Y },
  drawField: drawChainField,
  drawRobot: drawChainRobot,
  drawBalls: drawChainBalls,
  hudChips: ChainHudChips,
  ui: { showScoreHud: true, startEditor: false, intakes: ['sloped'] },
};
