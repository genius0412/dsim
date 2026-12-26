import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import type { Check } from './harness';
import { MODEL_FILES, SIGHT_POINTS, sweepMatchEyes } from './render';
import { BB_ENVIRONMENTS, type EnvironmentDef } from '../../src/games/biobuzz/graphics/environments';
import { behindHive, WINTER_FLOOR_Z, WINTER_MODEL_IDS, WINTER_NEAR_EYE_R, winterLayout, type WinterLevel } from '../../src/games/biobuzz/graphics/winterLayout';
import { WINTER_CAPS, buildWinterDecor, syncWinterNear } from '../../src/games/biobuzz/scene/renderWinter';
import { TREE_H, TREE_R } from '../../src/games/biobuzz/scene/renderWinterParts';
import { disposeObject3D } from '../../src/games/biobuzz/scene/renderCore';
import { venueCameraRoom } from '../../src/games/biobuzz/scene/renderVenue';
import { BB_HALF_X, BB_HALF_Y } from '../../src/games/biobuzz/config';

/**
 * THE WINTER DECOR (`docs/area/biobuzz.md`, "WINTER DECOR"). It is dressing, so what is held here is
 * that it never costs the player anything: it is outside the field and out of every sight line an
 * in-match eye can take, it stands on the room it is in, it stays inside its draw and triangle caps,
 * and it does not exist at all in a check, a replay's video or a gallery still. Everything is read off
 * the BUILT triangles, not off the layout's numbers.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const src = (p: string): string => readFileSync(join(root, p), 'utf8');
const LEVELS: readonly WinterLevel[] = ['low', 'medium', 'high'];

/** each venue the decor can meet: every row's generated room, with its stands and without, and the
 * modelled room where the row has one */
const CASES = BB_ENVIRONMENTS.flatMap((def) => [
  { def, model: false, stands: true, name: `${def.id} built` },
  ...(def.venue.stands ? [{ def, model: false, stands: false, name: `${def.id} built, no stands` }] : []),
  ...(def.model ? [{ def, model: true, stands: true, name: `${def.id} model` }] : []),
]);

/** every triangle the group would draw now, as world positions */
function drawn(g: THREE.Object3D, visit: (part: string, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => void): void {
  g.updateMatrixWorld(true);
  const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const m4 = new THREE.Matrix4();
  g.traverse((o) => {
    const m = o as THREE.InstancedMesh;
    if (!m.isMesh || !m.visible) return;
    const at = m.geometry.getAttribute('position');
    const n = Math.min(at.count, m.geometry.drawRange.count);
    for (let k = 0; k < (m.isInstancedMesh ? m.count : 1); k++) {
      if (m.isInstancedMesh) m.getMatrixAt(k, m4);
      else m4.identity();
      for (let i = 0; i + 2 < n; i += 3) {
        for (let j = 0; j < 3; j++) p[j].fromBufferAttribute(at, i + j).applyMatrix4(m4);
        visit(m.name, p[0], p[1], p[2]);
      }
    }
  });
}

/** what is drawn, as the tight box of the triangles whose middle falls in each 44-in cell */
function boxesOf(g: THREE.Object3D): THREE.Box3[] {
  const cells = new Map<string, THREE.Box3>();
  const mid = new THREE.Vector3();
  drawn(g, (_part, a, b, c) => {
    mid.copy(a).add(b).add(c).divideScalar(3 * 44);
    const k = `${Math.floor(mid.x)},${Math.floor(mid.y)},${Math.floor(mid.z)}`;
    let box = cells.get(k);
    if (!box) cells.set(k, (box = new THREE.Box3()));
    box.expandByPoint(a).expandByPoint(b).expandByPoint(c);
  });
  return [...cells.values()];
}

function segHits(a: readonly number[], b: readonly number[], box: THREE.Box3): boolean {
  let t0 = 0, t1 = 1;
  for (let i = 0; i < 3; i++) {
    const d = b[i] - a[i], l = box.min.getComponent(i), h = box.max.getComponent(i);
    if (Math.abs(d) < 1e-9) {
      if (a[i] < l || a[i] > h) return false;
      continue;
    }
    const u = (l - a[i]) / d, v = (h - a[i]) / d;
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
    if (t0 > t1) return false;
  }
  return true;
}

/** every perspective eye of the sweep, once per camera room: most venues share one */
const swept = new Map<string, { label: string; at: THREE.Vector3 }[]>();
function eyesIn(room: Parameters<typeof sweepMatchEyes>[0]): { label: string; at: THREE.Vector3 }[] {
  const key = JSON.stringify(room);
  let out = swept.get(key);
  if (!out) {
    out = [];
    sweepMatchEyes(room, (label, cam) => {
      if (!(cam as THREE.OrthographicCamera).isOrthographicCamera) out!.push({ label, at: cam.getWorldPosition(new THREE.Vector3()) });
    });
    swept.set(key, out);
  }
  return out;
}

const counts = (g: THREE.Object3D): { draws: number; tris: number } => {
  let draws = 0, tris = 0;
  g.traverse((o) => {
    const m = o as THREE.InstancedMesh;
    if (!m.geometry) return;
    draws++;
    if (m.isMesh) tris += (m.geometry.getAttribute('position').count / 3) * (m.isInstancedMesh ? m.count : 1);
  });
  return { draws, tris };
};

export function winterChecks(check: Check): void {
  const build = (c: { def: EnvironmentDef; model: boolean; stands: boolean }, level: WinterLevel, motion = true): THREE.Group => buildWinterDecor(c.def, { level, model: c.model, stands: c.stands, motion })!;

  check('winter: every modelled room has a measured layout, and nothing else claims one',
    JSON.stringify([...WINTER_MODEL_IDS].sort()) === JSON.stringify(BB_ENVIRONMENTS.filter((e) => e.model).map((e) => e.id).sort()));

  {
    let broken = '';
    for (const c of CASES) for (const level of LEVELS) drawn(build(c, level), (part, a, b, d) => {
      if (!Number.isFinite(a.x + a.y + a.z + b.x + b.y + b.z + d.x + d.y + d.z)) broken = `${c.name} ${level}: ${part}`;
    });
    check('winter: every vertex and every instance is a real place', broken === '', broken);
  }

  // ── the budget ──
  for (const level of LEVELS) {
    const over: string[] = [];
    let most = { draws: 0, tris: 0 };
    for (const c of CASES) {
      const n = counts(build(c, level));
      if (n.draws > WINTER_CAPS[level].draws || n.tris > WINTER_CAPS[level].tris) over.push(`${c.name}: ${n.draws} draws, ${n.tris} triangles`);
      most = { draws: Math.max(most.draws, n.draws), tris: Math.max(most.tris, n.tris) };
    }
    check(`winter: ${level} is inside ${WINTER_CAPS[level].draws} draws and ${WINTER_CAPS[level].tris} triangles in every room`, over.length === 0, over[0] ?? `most ${most.draws} draws, ${Math.round(most.tris)} triangles`);
  }

  // ── out of the way ──
  {
    const bad: string[] = [];
    let eyes = 0;
    for (const c of CASES) {
      for (const level of ['high', 'low'] as const) {
        const g = build(c, level);
        g.traverse((o) => {
          const l = o as THREE.Light;
          if (l.isLight || o.castShadow || o.receiveShadow) bad.push(`${c.name}: ${o.name} is a light or in the shadows`);
        });
        // the field and the drive teams' areas, with room to spare
        const clear = new THREE.Box3(new THREE.Vector3(-BB_HALF_X - 90, -BB_HALF_Y - 60, -40), new THREE.Vector3(BB_HALF_X + 90, BB_HALF_Y + 60, 400));
        const near = boxesOf(g);
        const inField = near.find((b) => b.intersectsBox(clear));
        if (inField) bad.push(`${c.name} ${level}: something at ${inField.min.toArray().map(Math.round)} by the field`);
        if (c.model) {
          // the room's box is clear, convex, and holds every eye and the field: outside it is out of sight's way
          const r = c.def.model!.cameraRoom;
          const box = new THREE.Box3(new THREE.Vector3(...r.min), new THREE.Vector3(...r.max));
          const hit = near.find((b) => b.intersectsBox(box));
          if (hit) bad.push(`${c.name} ${level}: ${hit.min.toArray().map(Math.round)}..${hit.max.toArray().map(Math.round)} is in the camera room`);
          continue;
        }
        syncWinterNear(g, new THREE.Vector3(WINTER_NEAR_EYE_R + 1, 0, 60));
        const far = boxesOf(g);
        if (far.length > near.length) bad.push(`${c.name} ${level}: leaving out the near pieces drew more`);
        for (const { label, at } of eyesIn(venueCameraRoom(c.def.venue, c.stands ? 'high' : 'low'))) {
          if (bad.length > 4) break;
          eyes++;
          syncWinterNear(g, at);
          const boxes = Math.hypot(at.x, at.y) < WINTER_NEAR_EYE_R ? near : far;
          if ((g.userData.near as boolean) !== (boxes === near)) bad.push(`${c.name}: the near rule changed`);
          const e = at.toArray();
          for (const b of boxes) if (SIGHT_POINTS.some((p) => segHits(e, p, b))) bad.push(`${c.name} ${level}: ${label} looks through ${b.min.toArray().map(Math.round)}..${b.max.toArray().map(Math.round)}`);
        }
      }
    }
    check('winter: nothing is on the field, or between any in-match eye and it, in any room', bad.length === 0 && eyes > 1000, bad.slice(0, 3).join(' | ') || `${eyes} eyes`);
  }

  {
    const bad = CASES.flatMap((c) => winterLayout(c.def, c.model, c.stands)!.trees.filter((t) => behindHive(t, (t.h / TREE_H) * TREE_R)).map((t) => `${c.name}: ${Math.round(t.x)},${Math.round(t.y)}`));
    check('winter: no tree stands behind the HIVE as either driver sees it', bad.length === 0, bad.join(' | '));
  }

  // ── standing on something ──
  {
    const bad: string[] = [];
    for (const c of CASES.filter((x) => !x.model && x.def.venue.kind !== 'outdoor')) {
      const half = Math.max(c.def.venue.half, 660);
      const b = new THREE.Box3();
      for (const x of boxesOf(build(c, 'high'))) b.union(x);
      if (b.min.z < WINTER_FLOOR_Z - 0.01 || b.min.z > WINTER_FLOOR_Z + 0.6) bad.push(`${c.name}: its lowest point is ${b.min.z.toFixed(2)}`);
      if (Math.max(-b.min.x, b.max.x, -b.min.y, b.max.y) > half || b.max.z > c.def.venue.ceil) bad.push(`${c.name}: past the walls`);
    }
    check('winter: in a generated room it stands on the floor, inside the walls', bad.length === 0, bad[0]);
  }
  for (const c of CASES.filter((x) => x.model)) {
    const tris = MODEL_FILES.get(c.def.id);
    if (!tris) {
      check(`winter: ${c.def.id}'s file is read`, false);
      continue;
    }
    const pos = tris.positions;
    /** the highest surface at or below `top` under (x, y), or null */
    const under = (x: number, y: number, top: number): number | null => {
      let best: number | null = null;
      for (let i = 0; i < pos.length; i += 9) {
        const ax = pos[i], ay = pos[i + 1], bx = pos[i + 3], by = pos[i + 4], cx = pos[i + 6], cy = pos[i + 7];
        const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
        if (Math.abs(d) < 1e-9) continue;
        const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d, v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const z = u * pos[i + 2] + v * pos[i + 5] + (1 - u - v) * pos[i + 8];
        if (z <= top && (best === null || z > best)) best = z;
      }
      return best;
    };
    /** is any of the room within `r` of the point? */
    const tri = new THREE.Triangle(), at = new THREE.Vector3(), near = new THREE.Vector3();
    const touches = (x: number, y: number, z: number, r: number): boolean => {
      for (let i = 0; i < pos.length; i += 9) {
        if (Math.min(pos[i], pos[i + 3], pos[i + 6]) > x + r || Math.max(pos[i], pos[i + 3], pos[i + 6]) < x - r) continue;
        if (Math.min(pos[i + 1], pos[i + 4], pos[i + 7]) > y + r || Math.max(pos[i + 1], pos[i + 4], pos[i + 7]) < y - r) continue;
        if (Math.min(pos[i + 2], pos[i + 5], pos[i + 8]) > z + r || Math.max(pos[i + 2], pos[i + 5], pos[i + 8]) < z - r) continue;
        tri.a.set(pos[i], pos[i + 1], pos[i + 2]);
        tri.b.set(pos[i + 3], pos[i + 4], pos[i + 5]);
        tri.c.set(pos[i + 6], pos[i + 7], pos[i + 8]);
        if (tri.closestPointToPoint(at.set(x, y, z), near).distanceTo(at) < r) return true;
      }
      return false;
    };
    const lay = winterLayout(c.def, true, true)!;
    const bad: string[] = [];
    for (const t of lay.trees) {
      const k0 = t.h / TREE_H, R = k0 * TREE_R * 0.86;
      for (let k = 0; k < 9; k++) {
        const a = (k / 8) * Math.PI * 2, r = k === 8 ? 0 : R;
        const z = under(t.x + r * Math.cos(a), t.y + r * Math.sin(a), t.z + 4);
        if (z === null || Math.abs(z - t.z) > 1.2) bad.push(`tree ${t.x},${t.y}: the floor is ${z?.toFixed(1)} at its ${k === 8 ? 'trunk' : 'skirt'}, not ${t.z}`);
      }
      // and the room keeps out of the tree itself, up its middle and round its widest boughs
      for (const f of [0.1, 0.25, 0.4, 0.55, 0.7, 0.9]) if (touches(t.x, t.y, t.z + t.h * f, Math.min(t.h * f - 2, TREE_R * k0 * (1 - f)))) bad.push(`tree ${t.x},${t.y}: the room is in it at ${Math.round(t.h * f)} in`);
      for (let k = 0; k < 16; k++) if (touches(t.x + (TREE_R * k0 - 5) * Math.cos((k / 8) * Math.PI), t.y + (TREE_R * k0 - 5) * Math.sin((k / 8) * Math.PI), t.z + 9, 5)) bad.push(`tree ${t.x},${t.y}: the room is in its boughs at ${k * 22.5} degrees`);
    }
    for (const r of [...lay.lights, ...lay.garlands]) {
      for (const [x, y, z] of r.at) {
        if (r.postZ !== undefined) {
          const f = under(x, y, r.postZ + 4);
          if (f === null || Math.abs(f - r.postZ) > 1.2) bad.push(`post ${x},${y}: the floor is ${f?.toFixed(1)}`);
        } else if (!touches(x + (r.arm?.[0] ?? 0), y + (r.arm?.[1] ?? 0), z, 4.5)) bad.push(`support ${Math.round(x)},${Math.round(y)},${z}: nothing there holds it`);
      }
    }
    check(`winter: ${c.def.id}: every tree stands on the room's floor clear of its walls, and every line hangs from something`, bad.length === 0, bad.slice(0, 3).join(' | '));
  }

  // ── it does not read as part of the game ──
  {
    const seen = new Map<string, string>();
    const col = new THREE.Color();
    const hsl = { h: 0, s: 0, l: 0 };
    const g = build(CASES.find((c) => c.def.id === 'grb' && c.model)!, 'high');
    g.traverse((o) => {
      const at = (o as THREE.Mesh).geometry?.getAttribute('color');
      for (let i = 0; at && i < at.count; i += 3) {
        // the hue and strength it is seen at, in the display's own space
        col.setRGB(at.getX(i), at.getY(i), at.getZ(i)).getHSL(hsl, THREE.SRGBColorSpace);
        const deg = hsl.h * 360;
        // needles are dark: a FLOWER's stem is a bright green (its lightness is over .4)
        const game = deg < 14 || deg > 330 ? 'red' : deg > 42 && deg < 70 ? 'yellow' : deg > 75 && deg < 165 && hsl.l > 0.4 ? 'stem green' : deg > 195 && deg < 250 ? 'blue' : '';
        if (game && hsl.s > 0.42 && hsl.l > 0.12 && hsl.l < 0.9) seen.set(game, `${col.getHexString()} on ${o.name}`);
      }
    });
    check('winter: no paint on it is an alliance red or blue, a POLLEN yellow or a FLOWER green', seen.size === 0, [...seen].join(' '));
  }

  // ── off, and gone ──
  {
    const night = CASES.find((c) => c.def.id === 'night')!;
    const names = (motion: boolean, level: WinterLevel): boolean => build(night, level, motion).children.some((c) => c.name.endsWith('snowfall'));
    check('winter: snow falls outdoors on High only, and not under reduced motion', names(true, 'high') && !names(false, 'high') && !names(true, 'medium') && !names(true, 'low') && !build(CASES[0], 'high').children.some((c) => c.name.endsWith('snowfall')));

    const g = build(night, 'high');
    const live = new Set<object>();
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      for (const d of [m.geometry, m.material as THREE.Material]) {
        if (!d || live.has(d)) continue;
        live.add(d);
        (d as THREE.EventDispatcher<{ dispose: object }>).addEventListener('dispose', () => live.delete(d));
      }
    });
    const made = live.size;
    disposeObject3D(g);
    check('winter: freeing the decor frees every buffer and material it made', made > 5 && live.size === 0, `${live.size} of ${made} left`);

    const one = build(CASES[0], 'high'), two = build(CASES[0], 'high');
    const flat = (x: THREE.Group): string => x.children.map((c) => (c as THREE.Mesh).geometry.getAttribute('position').array.join()).join('|');
    check('winter: two builds are the same decor', flat(one) === flat(two));
  }

  // ── the wiring ──
  const scene = src('src/games/biobuzz/scene/renderScene.ts');
  const files = ['src/games/biobuzz/scene/renderWinter.ts', 'src/games/biobuzz/scene/renderWinterParts.ts', 'src/games/biobuzz/graphics/winterLayout.ts', 'src/render/winterBackdrop.ts'].map(src);
  check('winter: nothing in it reads a clock or `Math.random`', files.every((f) => !/Math\.random|Date\b|performance\.now/.test(f)));
  check('winter: no check, replay video or gallery still draws it, whatever the date',
    typeof document === 'undefined' && /const winterShows = \(\): boolean => typeof document !== 'undefined' && winterOn\(\);/.test(scene) && scene.includes("if (this.fixedTier || !winterShows()) return '';") && /!canvas\.isConnected \|\| !document\.documentElement\.hasAttribute\('data-winter'\)/.test(src('src/render/renderer.ts')));
  check('winter: its chunks are only ever fetched, never bundled in with what always loads',
    scene.includes("loadOptionalChunk('renderWinter', () => import('./renderWinter'))") && !/^import (?!type).*renderWinter/m.test(scene) && src('src/render/renderer.ts').includes("import('./winterBackdrop')") && !/^import (?!type).*winterBackdrop/m.test(src('src/render/renderer.ts')));
  check('winter: it follows the setting live, stays out of the room probe, and is freed with the scene',
    scene.includes('subscribeWinter(() => this.syncWinter())') && scene.includes('...(this.winter ? [this.winter] : [])') && scene.includes('if (this.winter) freeWinter(this.winter);'));
  const rend = src('src/render/renderer.ts');
  check('winter: the 2D dressing is under everything a game draws', rend.indexOf('winter.drawWinterBackdrop(') > 0 && rend.indexOf('winter.drawWinterBackdrop(') < rend.indexOf('mod.drawField(ctx'));
}
