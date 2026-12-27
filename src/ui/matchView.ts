import type { CameraPref } from '../games/biobuzz/graphics/store';

/**
 * MATCH VIEW on a touch screen: the Camera pick under Graphics, in the answers a phone needs. Driver
 * perspective stands at the side of the field and needs the 3D one, so a 2D game leaves it out and
 * plays that pick as the whole field.
 */
export type MatchView = 'auto' | 'driver' | 'chase';

export const matchViewOf = (camera: CameraPref, has3d: boolean): MatchView =>
  camera === 'chase' || (camera === 'driver' && has3d) ? camera : 'auto';

export const matchViews = (has3d: boolean): { v: MatchView; t: string }[] => [
  { v: 'auto', t: 'Whole field' },
  ...(has3d ? [{ v: 'driver' as const, t: 'Driver perspective' }] : []),
  { v: 'chase', t: 'Follow robot' },
];
