import { loadOptionalChunk } from '../optionalChunks';

/**
 * THE RESULTS SCREEN'S CHUNK (`Results.tsx`: the stage, its motion and sound, the report forms). `GameView`
 * asks for it once the match is on the screen, so it has the whole match to arrive in and is never a wait at
 * the end. `ResultsHost.tsx` asks again if it did not come.
 */
export type ResultsModule = typeof import('./Results');
let mod: ResultsModule | null = null;

/** a failure is quiet here: `resultsModule()` is still null, and whoever needs it says so */
export const loadResults = (): Promise<void> =>
  loadOptionalChunk('Results', () => import('./Results')).then(
    (m) => void (mod = m),
    () => {},
  );
/** the module, if it is here now */
export const resultsModule = (): ResultsModule | null => mod;
