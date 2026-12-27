/**
 * THE LAZY ENTRY to Zenith autos (docs/area/autos.md). The client reaches it only through
 * `import('./auto/zenithAutos')` when a setup carries an auto; the server and the smoke suite import it
 * directly. Everything that needs `@horizon36596/zenith-*` is behind this file.
 */
export { autoAdapterFor } from './games';
export { createAutoSeat, type AutoSeat } from './seat';
export { AutoLoadError, autoVerdictOf, autoStartPose, loadZenithAuto, parseAutoText, namesUsed, type LoadedAuto } from './load';
export { powersToCommand } from './drive';
export { runAutoHeadless, traceInFileFrame, type HeadlessOptions, type HeadlessResult } from './headless';
export { autoView, type AutoView } from './view';
export { verdictFromFindings, verdictFromLoadError, AUTO_OK, type AutoVerdict } from './verdict';
