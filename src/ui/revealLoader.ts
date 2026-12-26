import { loadOptionalChunk } from '../optionalChunks';

/**
 * THE SCORE REVEAL'S CHUNK (`ScoreReveal.tsx`, its sheet and its sound). `GameView` asks for it once
 * the match is on the screen, so it has the whole match to arrive in and is never a wait at the end. An
 * OPTIONAL chunk: without it the results open on the sheet.
 */
export type RevealModule = typeof import('./ScoreReveal');
let mod: RevealModule | null = null;

/** a failure is quiet, and asked for again at the next match */
export const loadReveal = (): Promise<void> =>
  loadOptionalChunk('ScoreReveal', () => import('./ScoreReveal')).then(
    (m) => void (mod = m),
    () => {},
  );
/** the module, if it is here now */
export const revealModule = (): RevealModule | null => mod;
