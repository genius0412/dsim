/** Rapier 2D behind a file of its own: `physicsEngine.ts` imports it dynamically, and the built chunk
 *  takes this name (`rapier2d-*.js`), apart from the 3D engine's `rapier-*.js`. */
export { default } from '@dimforge/rapier2d-compat';
