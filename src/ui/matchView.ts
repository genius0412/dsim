import type { CameraPref } from '../games/biobuzz/graphics/store';

/**
 * MATCH VIEW: the Camera pick under Graphics, in the few answers setup and a phone need. Driver perspective stands at
 * the side of the field and needs the 3D one, so a 2D game leaves it out and plays that pick as the whole field.
 *
 * ⚠️ `auto` IS NOT ONE VIEW: the whole field on a touch screen, the driver's place on a computer (`game.ts`,
 * `sceneCameraFor`). On a computer "Whole field" is therefore `overhead`; written as `auto` it opened the driver view.
 */
export type MatchView = 'auto' | 'driver' | 'overhead' | 'chase';

export const matchViewOf = (camera: CameraPref, has3d: boolean, touch = true): MatchView => {
  if (touch || !has3d) return camera === 'chase' || (camera === 'driver' && has3d) ? camera : 'auto';
  return camera === 'chase' || camera === 'overhead' ? camera : 'driver';
};

/** empty where there is nothing to pick: a computer plays a 2D game with the whole field on screen */
export const matchViews = (has3d: boolean, touch = true): { v: MatchView; t: string }[] => {
  if (!touch && !has3d) return [];
  return [
    { v: touch ? 'auto' : 'overhead', t: 'Whole field' },
    ...(has3d ? [{ v: 'driver' as const, t: 'Driver perspective' }] : []),
    { v: 'chase', t: 'Follow robot' },
  ];
};
