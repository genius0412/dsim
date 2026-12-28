/**
 * THE CLOSED BODY (owner, 2026-12-26: "looks very unprofessional to users if the internals are shown AND
 * they look off ... I would figure out a way to hide the internals with panels"). `scene/renderBody.ts`,
 * held here on the built meshes:
 *  (1) IT IS THE SIZE THE SIM SAYS: inside the chassis' plan and the box `bbUpperBody` gives the solids,
 *      its top at `bbUpperDeckZ`;
 *  (2) IT IS SHUT: a level ray at any side, and one straight down, meets a panel or the dark behind an
 *      opening, never the far side of the robot;
 *  (3) THE PLATES (owner, the same day: "why are the wheels fully exposed? what happened to the old plates that
 *      actually looked cool?"), `scene/renderPlates.ts`: metal stands outboard of every wheel and over a stated share of
 *      it, the wheel is still glimpsed through the pockets, and no line of sight through a pocket gets inside the robot;
 *  (4) THE FINISH: the plates are bare metal whatever the chassis colour, and the sign lies on one flat backing.
 */
import * as THREE from 'three';
import { bbMouths } from '../../src/games/biobuzz/robot';
import { BB_POST_R, bbDeck, bbNoFit, bbPlatePosts } from '../../src/games/biobuzz/deck';
import type { RobotSpec } from '../../src/types';
import type { Check } from './util';
import { BB_DEFAULT_SPEC, coerceBiobuzzSpec } from '../../src/games/biobuzz/coerce';
import { BB_DECK_Z, bbUpperBody, bbUpperDeckZ } from '../../src/games/biobuzz/config';
import {
  BB_RAKE_X,
  BB_RAKE_Z,
  BB_SIDE_PLATE_Z,
  BB_SIGN_H,
  BB_SIGN_W,
  type BbPt,
  bbBodyLayout,
  bbEndPlates,
  BB_PLATE_MIN_CUT,
  bbPodPlate,
  BB_POD_T,
  bbRakes,
  bbSignPlace,
  buildBody,
  buildRobotGroup,
  buildWheels,
  disposeRobotGroup,
  pocketSize,
  sidePlates,
} from '../../src/games/biobuzz/scene/renderRobots';
import { bbMark, bbSkin } from '../../src/games/biobuzz/scene/renderBody';

const mk = (extra: Record<string, unknown>): RobotSpec => coerceBiobuzzSpec({ ...BB_DEFAULT_SPEC, ...extra } as RobotSpec);
const FILL = '#23272d';
const body = (spec: RobotSpec, detail: 'low' | 'high'): THREE.Mesh[] => {
  const parts = buildBody(spec, detail, FILL, '#cc2222');
  for (const p of parts) p.updateMatrixWorld(true);
  return parts;
};
/** how far along a ray it goes into a box, or Infinity */
const enters = (o: THREE.Vector3, d: THREE.Vector3, box: THREE.Box3): number => {
  if (box.isEmpty()) return Infinity;
  const at = new THREE.Ray(o, d).intersectBox(box, new THREE.Vector3());
  return at ? at.distanceTo(o) : Infinity;
};

export function closedBodyChecks(check: Check): void {
  const hadDoc = 'document' in globalThis;
  const stubCtx = new Proxy({}, { get: () => () => ({ addColorStop(): void {}, width: 10 }) });
  if (!hadDoc) (globalThis as { document?: unknown }).document = { createElement: () => ({ width: 0, height: 0, getContext: () => stubCtx, style: {} }) };
  const v = new THREE.Vector3();
  const say = (l: string[]): string => `${l.length}: ${[...new Set(l)].slice(0, 5).join('; ')}`;
  try {
    // ── (1) + (2), over the builder's whole range ──────────────────────────────────────────────
    const launchers = [
      ...(['front', 'left', 'center', 'backright'] as const).map((mount) => ({ kind: 'turret', mount })),
      { kind: 'dumper', mount: 'back' },
      { kind: 'fixed', mount: 'front' },
      { kind: 'twinturret', mount: 'right', mount2: 'left' },
      { kind: 'twinturret', mount: 'front', mount2: 'back' },
      { kind: 'twinturret', mount: 'back', mount2: 'front' },
    ];
    const outside: string[] = [];
    const top: string[] = [];
    const open: string[] = [];
    const four: string[] = [];
    /** panels run out over an intake, and what is wrong with the posts under them */
    let shelves = 0;
    const held: string[] = [];
    let builds = 0;
    let rays = 0;
    const DT = ['mecanum', 'tank', 'swerve', 'xdrive', 'butterfly'] as const;
    let k = 0;
    for (const [length, width] of [[10, 10], [13.5, 14.5], [15, 17], [18, 14.5], [18, 18]] as const)
      for (const heightIn of [14, 16, 18])
        for (const intakeMount of ['front', 'back', 'side', 'frontback'] as const)
          for (const launcher of launchers) {
            k++;
            const lift = [null, 'back', null, 'left', 'frontright'][k % 5];
            const spec = mk({ drivetrain: DT[k % 7 % 5], length, width, heightIn, intakeMount, bbMech: { launcher: { hoodDeg: 45, ...launcher }, lift: lift ? { kind: 'vslide', mount: lift } : null, intake: { kind: ['sweeper', 'ramp', 'siderollers'][k % 3] } } });
            const tag = `${spec.drivetrain} ${spec.length}x${spec.width}x${heightIn} ${intakeMount} ${launcher.kind}@${launcher.mount} ${lift ?? ''}`;
            const U = bbUpperBody(spec);
            const detail = k % 2 ? 'high' : 'low';
            const parts = body(spec, detail);
            builds++;
            if (parts.map((p) => p.name.slice(12)).join() !== 'chassis,skin,trim,inside' || !U) {
              four.push(tag);
              continue;
            }
            const lay = bbBodyLayout(spec);
            // (a panel run out over an intake to carry a turret's bearing has its trim round the lip)
            const D = bbDeck(spec);
            const lip = Object.values(D.lip).some((l) => l > 0) ? 0.2 : 0.1;
            /** ...or one of the posts such a panel stands on */
            const posts = (['front', 'back', 'left', 'right'] as const).flatMap((e) => bbPlatePosts(spec, e) ?? []);
            const post = (q: THREE.Vector3): boolean => posts.some((p) => Math.hypot(q.x - p.x, q.y - p.y) < BB_POST_R + 0.3);
            /** the panel's own tongue, and the two ribs and the folded edge that hold it up: nothing hangs lower */
            const tongue = (q: THREE.Vector3): boolean => q.z > U.z1 - 0.85 && q.x > D.x0 - 0.02 && q.x < D.x1 + 0.02 && q.y > D.y0 - 0.02 && q.y < D.y1 + 0.02;
            let z1 = -Infinity;
            for (const m of parts) {
              const pos = m.geometry.getAttribute('position');
              for (let i = 0; i < pos.count; i++) {
                v.fromBufferAttribute(pos, i);
                // (the dark lines a turret's bore)
                const lobe = lay.discs.some((d) => Math.hypot(v.x - d.x, v.y - d.y) < d.r + 0.1);
                if (m.name !== 'robot:frame:inside' || !lay.discs.some((d) => Math.hypot(v.x - d.x, v.y - d.y) < d.bore + 0.1)) z1 = Math.max(z1, v.z);
                const past = Math.max(U.x0 - v.x, v.x - U.x1, U.y0 - v.y, v.y - U.y1);
                if (Math.abs(v.x) > spec.length / 2 + 1e-4 || Math.abs(v.y) > spec.width / 2 + 1e-4 || v.z < 0.3 || (v.z > BB_DECK_Z + 0.05 && past > lip && !lobe && !tongue(v) && !post(v))) {
                  outside.push(`${tag}: ${m.name} (${v.toArray().map((c) => c.toFixed(2)).join(', ')}) past ${past.toFixed(2)}`);
                  break;
                }
              }
            }
            for (const e of ['front', 'back', 'left', 'right'] as const) {
              if (D.lip[e] < 1.4) continue;
              shelves++;
              const own = bbPlatePosts(spec, e) ?? [];
              const pos = parts[0].geometry.getAttribute('position');
              const stands = own.filter((p) => {
                let [lo, hi] = [Infinity, -Infinity];
                for (let i = 0; i < pos.count; i++) if (Math.abs(Math.hypot(pos.getX(i) - p.x, pos.getY(i) - p.y) - BB_POST_R) < 1e-3) [lo, hi] = [Math.min(lo, pos.getZ(i)), Math.max(hi, pos.getZ(i))];
                const r = BB_POST_R + 0.28;
                return lo < BB_DECK_Z + 1e-3 && hi > U.z1 - 0.3 && p.x - r > D.x0 && p.x + r < D.x1 && p.y - r > D.y0 && p.y + r < D.y1;
              });
              if (stands.length !== 2) held.push(`${tag}: ${e} ${stands.length} of ${own.length}`);
            }
            if (Math.abs(z1 - bbUpperDeckZ(spec)) > 1e-3) top.push(`${tag}: ${z1.toFixed(3)} vs ${bbUpperDeckZ(spec).toFixed(3)}`);
            // LEVEL rays at the upper body, in from each side, and PLUMB ones over all of it
            const cast = (from: THREE.Vector3, dir: THREE.Vector3): void => {
              rays++;
              // (a ray along the edge two triangles share can miss both, so it has a second try beside it)
              const shut = [0, 0.02].some((d) => new THREE.Raycaster(new THREE.Vector3(from.x + d, from.y - d, from.z + d / 3), dir).intersectObjects(parts).length > 0);
              if (!shut) open.push(`${tag}: ${from.toArray().map((c) => c.toFixed(1)).join(', ')}`);
            };
            // (a Box Tube's mast fills its hole in the top panel, and is what a ray meets there)
            const T = lay.tube;
            const N = 7;
            for (let i = 1; i < N; i++)
              for (let j = 1; j < 5; j++) {
                                const [x, y] = [U.x0 + ((U.x1 - U.x0) * i) / N, U.y0 + ((U.y1 - U.y0) * i) / N];
                const z = BB_DECK_Z + 0.1 + ((U.z1 - 0.3 - BB_DECK_Z - 0.1) * j) / 5;
                for (const s of [1, -1]) {
                  cast(new THREE.Vector3(x, s * 30, z), new THREE.Vector3(0, -s, 0));
                  cast(new THREE.Vector3(s * 30, y, z), new THREE.Vector3(-s, 0, 0));
                }
                const w = U.y0 + ((U.y1 - U.y0) * j) / 5;
                if (!T || x < T.x0 || x > T.x1 || w < T.y0 || w > T.y1) cast(new THREE.Vector3(x, w, 40), new THREE.Vector3(0, 0, -1));
              }
          }
    check(`robot/body: four meshes and no more: plates, body, printed trim and the dark behind an opening (${builds} builds)`, four.length === 0 && builds > 400, say(four));
    check(`robot/body: a turret's panel run out 1.4 in or more over an intake stands on two posts, chassis to panel (${shelves} panels)`, shelves > 10 && held.length === 0, say(held));
    check("robot/body: drawn inside the chassis' plan and the box the sim gives the upper body, to 0.1 in, and clear of the tile", outside.length === 0, say(outside));
    check('robot/body: ...its top panel at `bbUpperDeckZ`', top.length === 0, say(top));
    check(`robot/body: SHUT: no level or plumb ray gets through the upper body (${rays} rays)`, open.length === 0 && rays > 40_000, say(open));

    // ── (3) the wheels ───────────────────────────────────────────────────────────────────────────
    const proud: string[] = [];
    const thin: string[] = [];
    const rake: string[] = [];
    const share: Record<string, number[]> = { metal: [], seen: [] };
    let raked = 0;
    for (const drivetrain of ['mecanum', 'tank', 'swerve', 'xdrive', 'butterfly'] as const)
      for (const intakeMount of ['front', 'frontback', 'side'] as const)
        for (const [length, width] of [[13.5, 14.5], [15, 17], [18, 18]] as const) {
          const spec = mk({ drivetrain, length, width, intakeMount });
          const tag = `${drivetrain} ${spec.length}x${spec.width} ${intakeMount}`;
          const wh = buildWheels(spec);
          for (const n of wh.nodes) n.updateMatrixWorld(true);
          const parts = body(spec, 'high');
          const hl = spec.length / 2;
          const along = drivetrain !== 'swerve' && drivetrain !== 'xdrive';
          const chassis = parts[0];
          const pod = bbPodPlate(spec, 'high');
          const z0 = BB_SIDE_PLATE_Z[0];
          for (const n of wh.nodes) {
            const b = new THREE.Box3().setFromObject(n);
            const c = b.getCenter(new THREE.Vector3());
            const s = Math.sign(c.y);
            if (Math.max(b.max.y, -b.min.y) > pod.y - pod.t) proud.push(`${tag}: a wheel out to ${Math.max(b.max.y, -b.min.y).toFixed(2)}, the plate's back at ${(pod.y - pod.t).toFixed(2)}`);
            let [metal, wheel, m] = [0, 0, 0];
            for (let i = 0; i < 12; i++)
              for (let j = 0; j < 12; j++) {
                const at = new THREE.Vector3(b.min.x + ((b.max.x - b.min.x) * (i + 0.5)) / 12, s * 30, z0 + ((Math.min(BB_DECK_Z, b.max.z) - z0) * (j + 0.5)) / 12);
                m++;
                const hit = new THREE.Raycaster(at, new THREE.Vector3(0, -s, 0)).intersectObjects([...parts, ...wh.nodes], true)[0];
                // (a tank's middle wheel is behind the sign set in the plate)
                if (hit && (hit.object === chassis || (hit.object as THREE.Mesh).name === 'robot:frame:trim')) metal++;
                else if (hit && !parts.includes(hit.object as THREE.Mesh)) wheel++;
              }
            if (metal / m < 0.25) thin.push(`${tag}: ${((100 * metal) / m).toFixed(0)} % at ${c.toArray().map((q) => q.toFixed(1))}`);
            share.metal.push(metal / m);
            if (bbSignPlace(spec).high || Math.abs(c.x) > 3) share.seen.push(wheel / m);
          }
          const [f, r] = bbRakes(spec);
          if ((f || r) && (intakeMount === 'side' || !along)) rake.push(`${tag}: raked`);
          if (r && intakeMount === 'front') rake.push(`${tag}: raked at the back`);
          if (f || r) {
            raked++;
            const wx = Math.max(...wh.spin.map((w) => w.node.position.x));
            const wr = wh.spin[0].r;
            // the fender's underside, 0.2 under the line from (hl - X, deck) to (hl, deck - Z)
            const d = ((BB_DECK_Z - 0.2 - wr) * BB_RAKE_X - (wx - (hl - BB_RAKE_X)) * BB_RAKE_Z) / Math.hypot(BB_RAKE_X, BB_RAKE_Z) - wr;
            if (d < 0.05) rake.push(`${tag}: a fender ${d.toFixed(2)} from the wheel`);
          }
        }
    const low = (l: number[]): string => `least ${(Math.min(...l) * 100).toFixed(0)} %, mean ${((l.reduce((a, b) => a + b, 0) / l.length) * 100).toFixed(0)} %`;
    const mean = (l: number[]): number => l.reduce((a, b) => a + b, 0) / l.length;
    check('robot/wheels: a plate stands outboard of every wheel', proud.length === 0, say(proud));
    check(`robot/wheels: ...and its metal is over at least a quarter of each from the side (${low(share.metal)})`, thin.length === 0 && share.metal.length > 150, say(thin));
    check(`robot/wheels: ...with the wheel glimpsed through its pockets (${low(share.seen)})`, Math.min(...share.seen) > 0.12 && mean(share.seen) > 0.25);
    check(`robot/wheels: a fender only at an intake end, clear of the wheel under it (${raked} builds)`, rake.length === 0 && raked > 8, say(rake));
    check('robot/body: the pod plates stand off the tile and stop at the low deck', BB_SIDE_PLATE_Z[0] >= 0.4 && BB_SIDE_PLATE_Z[1] === BB_DECK_Z, BB_SIDE_PLATE_Z.join());

    // through every pocket, level and from above, below and both sides: nothing but a wheel, the closed body or the dark
    // wall of a wheel's well, and never past them
    const leak: string[] = [];
    const cuts: string[] = [];
    let looks = 0;
    for (const drivetrain of ['mecanum', 'tank', 'swerve', 'xdrive', 'butterfly'] as const)
      for (const [length, width, heightIn] of [[8, 8, 14], [11, 18, 16], [13.5, 14.5, 14], [15, 17, 17], [18, 18, 18]] as const)
        for (const intakeMount of ['front', 'back', 'side', 'frontback'] as const)
          for (const detail of ['low', 'high'] as const) {
            const kind = ['sweeper', 'ramp', 'siderollers'][looks % 3];
            const spec = mk({ drivetrain, length, width, heightIn, intakeMount, ...(length < 12 ? { sandbox: {} } : {}), bbMech: { ...BB_DEFAULT_SPEC.bbMech, intake: { kind }, lift: looks % 2 ? { kind: 'vslide', mount: 'left' } : null } });
            const tag = `${detail} ${drivetrain} ${length}x${width}x${heightIn} ${kind} ${intakeMount}`;
            const { box: B, wall, run, tube } = bbBodyLayout(spec);
            const hl = spec.length / 2;
            const wh = buildWheels(spec);
            for (const n of wh.nodes) n.updateMatrixWorld(true);
            const solid = [...body(spec, detail), ...wh.nodes];
            const rooms = [new THREE.Box3(new THREE.Vector3(0.6 - hl, 0.1 - wall, 1.2), new THREE.Vector3(hl - 0.6, wall - 0.1, BB_DECK_Z - 0.4))];
            if (B) rooms.push(new THREE.Box3(new THREE.Vector3(B.x0 + run[1] + 0.3, B.y0 + 0.4, BB_DECK_Z + 0.2), new THREE.Vector3(B.x1 - run[0] - 0.3, B.y1 - 0.4, B.z1 - 0.9)));
            const look = (at: THREE.Vector3, n: THREE.Vector3): void => {
              if (tube && Math.abs(at.y) > 1 && at.x > tube.x0 - 1 && at.x < tube.x1 + 1) return;
              for (const [yaw, tilt] of [[0, 0], [0.7, 0], [-0.7, 0], [0, -0.6], [0, 0.35], [0.5, -0.4], [-0.5, -0.4]]) {
                looks++;
                const d = n.clone().negate().applyAxisAngle(new THREE.Vector3(0, 0, 1), yaw);
                d.z = Math.tan(tilt);
                d.normalize();
                const from = at.clone().addScaledVector(d, -0.01);
                const hit = new THREE.Raycaster(from, d).intersectObjects(solid, true)[0];
                const into = Math.min(...rooms.map((r) => enters(from, d, r)));
                if (into < (hit?.distance ?? Infinity)) leak.push(`${tag}: at ${at.toArray().map((c) => c.toFixed(1))} looking ${yaw}, ${tilt}`);
              }
            };
            const mid = (P: readonly BbPt[]): BbPt => [P.reduce((q, p) => q + p[0], 0) / P.length, P.reduce((q, p) => q + p[1], 0) / P.length];
            for (const { s, p } of sidePlates(spec, detail)) {
              // (a sandbox robot's upper plate can be too small for one, and so can the two posts of a side ramp's doorway)
              if (!p.pockets.length && !p.window && ((length > 12 && !(kind === 'ramp' && intakeMount === 'side')) || p.t === BB_POD_T)) cuts.push(`${tag}: a blank plate`);
              for (const P of p.pockets) {
                if (pocketSize(P) < BB_PLATE_MIN_CUT * 0.7) cuts.push(`${tag}: a pocket ${pocketSize(P).toFixed(2)} across`);
                look(new THREE.Vector3(mid(P)[0], s * p.y, mid(P)[1]), new THREE.Vector3(0, s, 0));
              }
            }
            for (const s of [1, -1] as const) for (const { pockets } of bbEndPlates(spec, s)) for (const P of pockets) look(new THREE.Vector3(s * hl, mid(P)[0], mid(P)[1]), new THREE.Vector3(s, 0, 0));
          }
    // one spacing of ribs at every height, and a butterfly's sign in the middle of them, not of a blank
    const even: string[] = [];
    for (const drivetrain of ['mecanum', 'swerve', 'butterfly'] as const)
      for (const [length, width] of [[13.5, 14.5], [15, 17], [18, 18]] as const)
        for (const heightIn of [14, 15, 16, 17, 18]) {
          const spec = mk({ drivetrain, length, width, heightIn });
          const up = sidePlates(spec, 'low').find(({ p }) => p.t !== BB_POD_T)!.p;
          const tag = `${drivetrain} ${length}x${width}x${heightIn}`;
          for (const P of up.pockets) {
            const h = Math.max(...P.map((q) => q[1])) - Math.min(...P.map((q) => q[1]));
            if (h > 3.65) even.push(`${tag}: a pocket ${h.toFixed(1)} tall`);
          }
          const at = bbSignPlace(spec);
          if (at.k !== 1) even.push(`${tag}: a sign under the legal size`);
          if (drivetrain !== 'butterfly' || heightIn < 18) continue;
          const over = up.pockets.filter((P) => P.every((q) => q[1] > at.z + BB_SIGN_H / 2));
          const under = up.pockets.filter((P) => P.every((q) => q[1] < at.z - BB_SIGN_H / 2));
          if (over.length < 3 || under.length < 3) even.push(`${tag}: ${over.length} pockets over the sign and ${under.length} under it`);
        }
    check('robot/plates: no pocket is over 3.65 in tall on any robot up to 18 in, and the ribs go round a butterfly\'s full-size sign too', even.length === 0, say(even));
    check(`robot/plates: no line of sight through a pocket gets inside the robot (${looks} looks)`, leak.length === 0 && looks > 15_000, say(leak));
    check('robot/plates: every plate is pocketed, and no pocket is too small to draw', cuts.length === 0, say(cuts));

    // ── (4) the finish and the number plate ──────────────────────────────────────────────────────
    const metal: string[] = [];
    const sign: string[] = [];
    let signs = 0;
    for (const detail of ['low', 'high'] as const) {
      const color = (chassisColor: string | undefined, n: string): string => {
        const g = buildRobotGroup(mk(chassisColor ? { chassisColor } : {}), 1, 'red', detail);
        const m = g.getObjectByName(n) as THREE.Mesh;
        const out = `${m.userData.bbFamily} ${(m.material as THREE.MeshStandardMaterial).color.getHexString()}`;
        disposeRobotGroup(g);
        return out;
      };
      const [a, b] = [color('red', 'robot:frame:chassis'), color('lime', 'robot:frame:chassis')];
      if (a !== b || !a.startsWith('alu')) metal.push(`${detail}: ${a} | ${b}`);
      if (color(undefined, 'robot:frame:inside') !== color('lime', 'robot:frame:inside')) metal.push(`${detail}: the inside`);
      for (const intakeMount of ['front', 'side', 'frontback'] as const)
        for (const [length, width, heightIn] of [[8, 8, 14], [8, 18, 12], [10, 10, 14], [13.5, 14.5, 14], [15, 17, 16], [18, 18, 18]] as const)
          for (const lift of [null, 'left']) {
            const spec = mk({ intakeMount, length, width, heightIn, bbMech: { ...BB_DEFAULT_SPEC.bbMech, lift: lift ? { kind: 'vslide', mount: lift } : null } });
            const s = bbSignPlace(spec);
            const parts = body(spec, detail);
            // its four corners and its middle lie on one panel, at the depth the plate is mounted at
            const mouth = bbMouths(spec).some((m) => m.edge === 'left' || m.edge === 'right');
            const h = s.high ? (s.k * BB_SIGN_H) / 2 : 0.9;
            for (const side of [1, -1] as const) {
              signs++;
              const at = [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]].map(([i, j]) => {
                const hit = new THREE.Raycaster(new THREE.Vector3(s.x + (i * s.k * BB_SIGN_W) / 2.02, side * 30, s.z + j * h), new THREE.Vector3(0, -side, 0)).intersectObjects(parts)[0];
                return hit ? Math.abs(hit.point.y) : -1;
              });
              if (Math.max(...at) - Math.min(...at) > 0.02 || Math.abs(at[0] - s.y) > 0.02) sign.push(`${detail} ${intakeMount}${mouth ? ' (side mouth)' : ''} ${length}x${width}x${heightIn} ${lift ?? ''}: ${at.map((d) => d.toFixed(2))} vs ${s.y.toFixed(2)}`);
            }
          }
    }
    check('robot/body: the plates are bare aluminium and the inside is dark, whatever the chassis colour, on Low and High', metal.length === 0, say(metal));
    check(`robot/body: the number plate lies on one flat panel, corner to corner (${signs} plates)`, sign.length === 0, say(sign));

    // ── (5) owner's second look, 2026-12-26: a butterfly's plate off its inboard wheels, a body that shows in a dark
    // room, and whatever the sandbox builds ──────────────────────────────────────────────────
    const inboard: string[] = [];
    for (const [length, width] of [[12, 12], [15, 17], [18, 18]] as const) {
      const spec = mk({ drivetrain: 'butterfly', length, width });
      const parts = body(spec, 'high');
      const wh = buildWheels(spec);
      for (const n of wh.nodes) n.updateMatrixWorld(true);
      if (!bbSignPlace(spec).high) inboard.push(`${length}x${width}: the plate is low`);
      for (const w of wh.spin) {
        const n = w.node;
        const c = new THREE.Box3().setFromObject(n).getCenter(new THREE.Vector3());
        if (Math.abs(c.x) > 3.6) continue;
        let on = 0;
        for (let i = 0; i < 25; i++) {
          const from = new THREE.Vector3(c.x + (((i % 5) - 2) / 2) * w.r * 0.8, Math.sign(c.y) * 30, 0.4 + Math.floor(i / 5) * 0.45);
          const hit = new THREE.Raycaster(from, new THREE.Vector3(0, -Math.sign(c.y), 0)).intersectObjects([...parts, ...wh.nodes], true)[0];
          if (hit && !parts.includes(hit.object as THREE.Mesh)) on++;
        }
        if (on < 8) inboard.push(`${length}x${width}: ${on} of 25`);
      }
    }
    check("robot/wheels: a butterfly's number plate is on the upper body and its inboard wheels are in sight", inboard.length === 0, say(inboard));

    const luma = (h: string): number => 0.3 * parseInt(h.slice(1, 3), 16) + 0.59 * parseInt(h.slice(3, 5), 16) + 0.11 * parseInt(h.slice(5, 7), 16);
    const apart = (a: string, b: string): number => Math.abs(luma(a) - luma(b));
    check('robot/body: a very dark chassis colour is drawn as a charcoal of it, any other as picked, and the graphic shows on a body in its own colour',
      ['#000000', '#1f242c', '#0a0a30'].every((c) => luma(bbSkin(c)) >= 50 && luma(bbSkin(c)) < 75) && ['#b6ff2e', '#808080', '#ffffff'].every((c) => bbSkin(c) === c) &&
        ['#b6ff2e', '#b81f2b', '#ffffff', '#101010'].every((c) => apart(bbMark(c, c), c) > 30) && bbMark('#1f242c', '#b81f2b') === '#b81f2b');

    const small: string[] = [];
    let smalls = 0;
    for (const drivetrain of ['mecanum', 'tank', 'swerve', 'xdrive', 'butterfly'] as const)
      for (const kind of ['turret', 'twinturret', 'fixed', 'dumper'] as const)
        for (const [length, width, heightIn] of [[8, 8, 12], [8, 18, 14], [18, 8, 18], [10, 10, 12], [11, 18, 12]] as const)
          for (const wheelMm of [30, 104, 250]) {
            smalls++;
            const tag = `${drivetrain} ${kind} ${length}x${width}x${heightIn} ${wheelMm} mm`;
            try {
              const spec = mk({ drivetrain, length, width, heightIn, sandbox: { wheelMm }, bbMech: { launcher: { kind, mount: kind === 'turret' ? 'center' : 'back', mount2: 'front', hoodDeg: 60 }, lift: null, intake: { kind: 'sweeper' } } });
              // (a double turret takes a chassis that holds two)
              if (kind === 'twinturret' ? spec.length < length || spec.width < width || bbNoFit(spec) : spec.length !== length || spec.width !== width) small.push(`${tag}: built ${spec.length}x${spec.width}`);
              const g = buildRobotGroup(spec, 1, 'red', 'low');
              g.updateMatrixWorld(true);
              const box = new THREE.Box3();
              for (const p of body(spec, 'low')) box.expandByObject(p);
              if (![...box.min.toArray(), ...box.max.toArray()].every(Number.isFinite) || box.max.x > spec.length / 2 + 0.1 || box.max.y > spec.width / 2 + 0.1) small.push(`${tag}: body ${box.max.toArray().map((c) => c.toFixed(2))}`);
              if (!bbPodPlate(spec, 'low').pockets.length) small.push(`${tag}: a blank pod plate`);
              disposeRobotGroup(g);
              const spin = buildWheels(spec).spin.map((w) => ({ p: w.node.getWorldPosition(new THREE.Vector3()), r: w.r }));
              if (wheelMm === 30 && spin.some((w) => w.r > 1.1)) small.push(`${tag}: a 30 mm wheel ${Math.max(...spin.map((w) => w.r)).toFixed(2)} in radius`);
              if (drivetrain !== 'xdrive' && drivetrain !== 'swerve')
                for (const a of spin) for (const b of spin) if (a !== b && a.p.y * b.p.y > 0 && Math.abs(a.p.y - b.p.y) < 0.5 && Math.abs(a.p.x - b.p.x) < a.r + b.r) small.push(`${tag}: two wheels in one place`);
            } catch (e) {
              small.push(`${tag}: ${String(e).slice(0, 80)}`);
            }
          }
    // a launcher on a robot too short for an upper body still stands ON something
    const afloat: string[] = [];
    let short = 0;
    for (const kind of ['turret', 'twinturret', 'fixed', 'dumper'] as const)
      for (let heightIn = 12; heightIn < 14; heightIn += 0.25) {
        const spec = mk({ length: 14, width: 15, heightIn, sandbox: {}, bbMech: { launcher: { kind, mount: kind === 'turret' ? 'center' : 'back', mount2: 'front', hoodDeg: 60 }, lift: null, intake: { kind: 'sweeper' } } });
        const box = new THREE.Box3();
        for (const p of body(spec, 'low')) if (p.name === 'robot:frame:skin') box.expandByObject(p);
        short++;
        if (Math.abs(box.max.z - bbUpperDeckZ(spec)) > 0.02) afloat.push(`${kind} ${heightIn}: the body stops at ${box.max.z.toFixed(2)}, the launcher stands at ${bbUpperDeckZ(spec).toFixed(2)}`);
      }
    check(`robot/body: a launcher stands on the body at every sandbox height, never over it (${short} builds)`, afloat.length === 0 && short === 32, say(afloat));
    check(`robot/body: every small sandbox robot is drawn, inside its own plan, behind pocketed plates, its wheels no bigger than asked and clear of each other (${smalls} builds)`, small.length === 0 && smalls === 300, say(small));
  } finally {
    if (!hadDoc) delete (globalThis as { document?: unknown }).document;
  }
}
