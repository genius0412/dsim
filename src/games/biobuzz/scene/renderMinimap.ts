import * as THREE from 'three';
import { BB_HALF_X, BB_HALF_Y, BB_VIEW_MARGIN } from '../config';

/** the minimap's size as a fraction of the canvas's short edge, its margin and its limits, CSS px */
const PIP_FRACTION = 0.26;
const PIP_MARGIN = 12;
const PIP_MIN_PX = 120;
const PIP_MAX_PX = 260;

/** NOT `cameras.overhead`, which carries the main shot's `setViewOffset` window and would render the
 *  minimap through the HUD's safe rect */
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 4000);

/**
 * THE PiP MINIMAP (§4.4's last-but-one row) — the overhead shot, in a corner, over the main
 * one. Drawn straight to the CANVAS (never through the MSAA target): it goes on top of the
 * finished image, and a second pass through the target would mean a second blit.
 *
 * It is a second full pass over the scene, so the row is off on every preset. `top` is the height a modeled
 * room's ceiling is cut at (`Infinity` without one). The caller puts the viewport back.
 */
export function drawMinimap(r: THREE.WebGLRenderer, scene: THREE.Scene, short: number, top: number, viewAngle: number): void {
  const size = Math.max(PIP_MIN_PX, Math.min(PIP_MAX_PX, short * PIP_FRACTION));
  /**
   * ⚠️ CSS PIXELS, NOT DRAWING-BUFFER PIXELS — and the origin is BOTTOM-left (the GL
   * convention), not the top-left the rest of the app measures in.
   *
   * `WebGLRenderer.setViewport`/`setScissor` store what they are given and multiply by the
   * renderer's own pixel ratio when they reach `gl.viewport`. Passing a figure that was
   * already multiplied therefore squares the ratio: at Low (render scale 75 %) the whole
   * scene rendered into 56 % of the canvas, tucked into the bottom-left corner with the rest
   * of the frame left as backdrop — and it looked like a CAMERA bug, because the field was
   * small and low, which is exactly what a bad fit looks like. It was this line.
   */
  const w = size;
  const h = size;
  const x = PIP_MARGIN;
  const y = PIP_MARGIN;

  // the fit: the whole field plus its view margin, squared off so a round minimap window shows
  // the same extent on both axes whatever the main camera is doing
  const ext = Math.max(BB_HALF_X, BB_HALF_Y) + BB_VIEW_MARGIN;
  camera.left = -ext;
  camera.right = ext;
  camera.top = ext;
  camera.bottom = -ext;
  camera.position.set(0, 0, 300);
  // the near plane cuts at a modeled room's ceiling, like the overhead camera's (`renderCameras.ts`)
  camera.near = Number.isFinite(top) ? Math.max(1, 300 - top) : 1;
  // `up` is the driver's own screen-up in world space (`rot({0,1}, -viewAngle)`), so the
  // minimap is oriented exactly like the 2D map the same player sees when they press `t`
  const theta = -viewAngle;
  camera.up.set(-Math.sin(theta), Math.cos(theta), 0);
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();

  r.setScissorTest(true);
  r.setScissor(x, y, w, h);
  r.setViewport(x, y, w, h);
  // clear only inside the scissor — `clear()` respects it, which is what makes this an inset
  // rather than a wipe of the frame that was just drawn
  r.autoClear = false;
  r.clear(true, true, false);
  r.render(scene, camera);
  r.setScissorTest(false);
  r.autoClear = true;
}
