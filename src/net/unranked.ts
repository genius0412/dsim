import { IMPORT_HOST_OFF_CODE, isImportedSpec, replayHasImported, stripImported } from './imported';
import { isSandboxSpec, replayHasSandbox, stripSandbox } from './sandbox';

/**
 * A ROBOT THAT IS NOT A STANDARD ONE: imported from CAD, or a sandbox robot. Both play in solo practice,
 * Free Drive, custom rooms and LAN rooms, and neither plays ranked or sets a record. Ask this for "may it
 * play here"; ask `isImportedSpec` or `isSandboxSpec` only where the two differ.
 */
export const isUnrankedSpec = (spec: unknown): boolean => isImportedSpec(spec) || isSandboxSpec(spec);

/** `spec` with neither kind's settings; the same object when it is a standard robot already */
export const stripUnranked = <T extends object>(spec: T): T => stripSandbox(stripImported(spec));

/** on every refusal of a robot sent in an `update` patch (`Room.vetImportedPatch`), and of one that does not fit (`fitDoor.ts`) */
export const ROBOT_REFUSED_CODE = 'robot_refused' as const;

/**
 * IS THIS ERROR ABOUT THE ROBOT THIS SEAT ASKED FOR, AND NOT ABOUT THE ROOM? A strategy window reads every
 * other error as the end of its match, and closes the socket, which costs the player a dodge. The seat
 * still has the robot it had, so this one is shown and nothing else happens.
 *
 * Ask it only once the window is open: before that the same sentences are a refused JOIN, which does end
 * it. A server older than the code sends the sentence alone, so the sentence is read too: every import
 * and sandbox refusal names the robot, and no cancellation does (smoke holds both).
 */
export const isRobotRefusal = (message: string, code?: string): boolean =>
  code === ROBOT_REFUSED_CODE || code === IMPORT_HOST_OFF_CODE || /\b(?:imported|sandbox) robot/i.test(message);

/** a replay that is kept on the device it was played on and never uploaded */
export const replayStaysLocal = (replay: unknown): boolean => replayHasImported(replay) || replayHasSandbox(replay);
