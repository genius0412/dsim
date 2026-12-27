import type { World } from '../../../src/types';

/** 64 bits of FNV-1a over the world as JSON: every field of the final state, unrounded */
export function digestOf(world: World): string {
  const s = JSON.stringify(world);
  let a = 0x811c9dc5;
  let b = 0x9e3779b9;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c ^ (a >>> 13), 0x01000193);
  }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}
