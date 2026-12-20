/**
 * A TURRET'S FACING FROM ITS FLYWHEEL, when no hood was read: square to its largest flywheel's axle, toward
 * the side that flywheel stands off the turret's pivot, radians counter-clockwise in plan from +x. Null when
 * the axle is upright or the wheel stands within `TURRET_FACE_MIN_IN` of the pivot across its throw. One rule
 * for the editor (`deriveMotion`, which stores the answer as the turret's `face`) and for the 3D scene's
 * fallback on a mesh stored without one (`turretFace` in `renderImported.ts`). DOM-free, no three.js.
 */

/** a turret's flywheel must stand this far off its pivot, across its throw, to say which way it throws, in */
export const TURRET_FACE_MIN_IN = 0.25;

export function turretFaceFromWheel(pivot: { x: number; y: number }, wheel: { x: number; y: number }, axis: { x: number; y: number }): number | null {
  const px = axis.y;
  const py = -axis.x;
  const l = Math.hypot(px, py);
  if (l < 0.5) return null;
  const side = ((wheel.x - pivot.x) * px + (wheel.y - pivot.y) * py) / l;
  if (Math.abs(side) < TURRET_FACE_MIN_IN) return null;
  return side > 0 ? Math.atan2(py, px) : Math.atan2(-py, -px);
}
