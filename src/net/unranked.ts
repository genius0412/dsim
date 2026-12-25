import { isImportedSpec, replayHasImported, stripImported } from './imported';
import { isSandboxSpec, replayHasSandbox, stripSandbox } from './sandbox';

/**
 * A ROBOT THAT IS NOT A STANDARD ONE: imported from CAD, or a sandbox robot. Both play in solo practice,
 * Free Drive, custom rooms and LAN rooms, and neither plays ranked or sets a record. Ask this for "may it
 * play here"; ask `isImportedSpec` or `isSandboxSpec` only where the two differ.
 */
export const isUnrankedSpec = (spec: unknown): boolean => isImportedSpec(spec) || isSandboxSpec(spec);

/** `spec` with neither kind's settings; the same object when it is a standard robot already */
export const stripUnranked = <T extends object>(spec: T): T => stripSandbox(stripImported(spec));

/** a replay that is kept on the device it was played on and never uploaded */
export const replayStaysLocal = (replay: unknown): boolean => replayHasImported(replay) || replayHasSandbox(replay);
