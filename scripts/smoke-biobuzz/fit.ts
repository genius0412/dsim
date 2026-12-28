import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import type { RobotSpec } from '../../src/types';
import { bbCoerceSpec } from '../../src/games/biobuzz/robotConfig';
import { BB_DEFAULT_SPEC } from '../../src/games/biobuzz/coerce';
import { BB_DECK_Z, BB3_NECTAR_TURRET_R, BB3_NECTAR_TURRET_TOP_Z, BB3_TURRET_R, BB3_TURRET_TOP_Z, bbBoxTubeEnvelopes, bbMechEnvelopes, bbSizeLimits, bbUpperBody, bbUpperDeckZ } from '../../src/games/biobuzz/config';
import { BB_DECK_MARGIN, BB_HEAD_REACH, BB_TUBE_FLANGE, bbDeck, bbDumperStand, bbNoFit, bbPickCell, bbTubeBase, turretLocal, turretRadius, type BbPart } from '../../src/games/biobuzz/deck';
import { bbPartsLegal } from '../../src/games/biobuzz/hardware';
import { bbChassisKeepOuts } from '../../src/games/biobuzz/keepOuts';
import { BB_LIFT_POSITIONS, bbHeadSize, bbLauncherOf, bbLiftOf } from '../../src/games/biobuzz/mechs';
import { BB_INTAKE_MOUNTS, BB_MOUNT_POSITIONS, bbShooterEdgeOf, EDGE_DIR } from '../../src/games/biobuzz/mounts';
import { bbTopPlate, type BbPt } from '../../src/games/biobuzz/scene/renderBody';
import { BB_NO_FIT, type BbCellWhy } from '../../src/games/biobuzz/labels';
import { buildRobotGroup, disposeRobotGroup, poseHood } from '../../src/games/biobuzz/scene/renderRobots';
import { BB_PRESET_LIST } from '../../src/games/biobuzz/presets';
// the build kit High draws with, loaded up front: `buildRobotGroup` is the plain robot without it
import '../../src/games/biobuzz/scene/renderKit';
import type { Check } from './harness';

/**
 * EVERY PART STANDS ON WHAT IT IS BOLTED TO (owner, 2026-12-26: "nothing is hanging over the edge (especially the
 * turrets and the boxtube)"). `deck.ts` has the rules; this asks for every build the builder can make, and
 * measures what comes back against the DRAWN top panel's own outline, not against `deck.ts`'s.
 */
const KINDS = ['turret', 'twinturret', 'fixed', 'dumper'] as const;
const J = JSON.stringify;

/** how far inside an outline a disc is: negative is over its edge */
function inside(P: readonly BbPt[], x: number, y: number, r = 0): number {
  let d = Infinity;
  let within = false;
  P.forEach((a, i) => {
    const b = P[(i + 1) % P.length];
    const [ux, uy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.min(1, Math.max(0, ((x - a[0]) * ux + (y - a[1]) * uy) / (ux * ux + uy * uy || 1)));
    d = Math.min(d, Math.hypot(x - a[0] - ux * t, y - a[1] - uy * t));
    if (a[1] > y !== b[1] > y && x < a[0] + ((y - a[1]) / uy) * ux) within = !within;
  });
  return (within || d < 1e-9 ? d : -d) - r;
}

export function fitChecks(check: Check): void {
  const ask = (length: number, width: number, intakeMount: string, intake: string, launcher: object, lift: string | null, heightIn = 16): RobotSpec =>
    ({ ...BB_DEFAULT_SPEC, length, width, heightIn, intakeMount, ...(length < 10 ? { sandbox: {} } : {}), bbMech: { launcher: { hoodDeg: 70, ...launcher }, lift: lift && { kind: 'vslide', mount: lift }, intake: { kind: intake } } }) as unknown as RobotSpec;
  const name = (s: RobotSpec): string => {
    const l = bbLauncherOf(s, 0);
    return `${s.length}x${s.width} ${s.intakeMount} ${s.bbMech?.intake?.kind} ${l.kind}@${l.mount}${l.mount2 ? `+${l.mount2}` : ''} tube ${bbLiftOf(s)?.mount ?? 'none'}`;
  };

  // ---- THE SWEEP: every launcher in every cell, with and without a Box Tube in every cell ----------
  const seen = new Set<string>();
  const drawn: RobotSpec[] = [];
  const bad: Record<string, string[]> = { ring: [], head: [], feet: [], flange: [], tube: [], sweep: [], pair: [], lost: [], again: [], nofit: [] };
  let asked = 0;
  for (const [L, W] of [[8, 8], [10, 10], [13.5, 13.5], [15, 17], [17.5, 13.5], [18, 18]] as const)
    for (const im of BB_INTAKE_MOUNTS)
      for (const ik of ['sweeper', 'ramp'])
        for (const kind of KINDS)
          for (const mount of BB_MOUNT_POSITIONS)
            for (const mount2 of kind === 'twinturret' ? BB_MOUNT_POSITIONS : [undefined])
              for (const lift of [null, ...BB_LIFT_POSITIONS]) {
                // (a request with no room on its chassis searches for one that has it, up to 0.4 s, so a double's pairs
                // are asked for whole at one size and thinned at the rest, and 8 by 8 is thinned throughout)
                const at = BB_MOUNT_POSITIONS.indexOf(mount) + 2 * BB_MOUNT_POSITIONS.indexOf(mount2 ?? 'center') + 3 * BB_LIFT_POSITIONS.indexOf(lift ?? 'front');
                if (lift && ((mount2 && L < 18 && at % 24) || (L < 10 && (ik === 'ramp' || at % 4)))) continue;
                asked++;
                const raw = ask(L, W, im, ik, mount2 ? { kind, mount, mount2 } : { kind, mount }, lift);
                const s = bbCoerceSpec(raw);
                const key = J([s.length, s.width, s.intakeMount, s.bbMech]);
                const l = bbLauncherOf(s, 0);
                const t = bbLiftOf(s);
                // (a Box Tube goes only where it would be a ninth motor or servo, R503)
                const ninth = !t && lift && !bbPartsLegal({ ...s, bbMech: { ...s.bbMech!, lift: raw.bbMech!.lift } });
                if (l.kind !== kind || (!t !== !lift && !ninth)) bad.lost.push(`${name(raw)} -> ${name(s)}`);
                if (seen.has(key)) continue;
                seen.add(key);
                if (seen.size % 71 === 0) drawn.push(s);
                const n = name(s);
                if (bbNoFit(s)) bad.nofit.push(`${n}: ${bbNoFit(s)}`);
                if (J(bbCoerceSpec(s)) !== J(s)) bad.again.push(n);
                const P = bbTopPlate(s, 'low').outline;
                const [hl, hw] = [s.length / 2, s.width / 2];
                const heads = l.kind === 'turret' || l.kind === 'twinturret' ? [l.mount, ...(l.mount2 ? [l.mount2] : [])].map((m) => turretLocal(s, m)) : [];
                heads.forEach((p, i) => {
                  const on = inside(P, p.x, p.y, turretRadius(s) + BB_DECK_MARGIN);
                  if (on < -1e-6) bad.ring.push(`${n}: ${on.toFixed(3)}`);
                  // a single head turns inside the outline on every chassis that has the room across for it
                  const S = bbHeadSize(s, i as 0 | 1) ? BB3_NECTAR_TURRET_R : BB3_TURRET_R;
                  const past = Math.max(hl > S + 1.8 ? Math.abs(p.x) + S - hl : -1, hw > S + 1 ? Math.abs(p.y) + S - hw : -1);
                  if (l.kind === 'turret' && past > 1e-6) bad.head.push(`${n}: ${past.toFixed(3)}`);
                });
                if (l.kind === 'dumper') {
                  const e = bbShooterEdgeOf({ shooterMount: l.mount });
                  const d = EDGE_DIR[e];
                  const { pivot, half, foot } = bbDumperStand(s, e);
                  for (const u of [pivot - foot, pivot + foot]) for (const v of [half, -half]) {
                    const on = inside(P, d.x * u - d.y * v, d.y * u + d.x * v);
                    if (on < 0) bad.feet.push(`${n}: ${on.toFixed(3)}`);
                  }
                }
                if (heads.length === 2 && Math.hypot(heads[0].x - heads[1].x, heads[0].y - heads[1].y) < BB3_TURRET_R + BB3_NECTAR_TURRET_R - 1e-6) bad.pair.push(`${n}: ${J(heads)}`);
                if (!t) continue;
                const b = bbTubeBase(s, t.mount);
                for (const u of [BB_TUBE_FLANGE, -BB_TUBE_FLANGE]) for (const v of [BB_TUBE_FLANGE, -BB_TUBE_FLANGE]) if (inside(P, b.x + u, b.y + v) < -1e-6) bad.flange.push(`${n}: ${inside(P, b.x + u, b.y + v).toFixed(3)}`);
                const boxes = bbBoxTubeEnvelopes(s, 99);
                for (const k of boxes) if (Math.abs(k.cx) + k.hx > hl + 1e-6 || Math.abs(k.cy) + k.hy > hw + 1e-6) bad.tube.push(`${n}: ${k.what}`);
                for (const [i, p] of heads.entries()) for (const k of boxes) {
                  // (the flange is 0.16 high, under any head's table, and its clamp is no wider than the mast's box)
                  if (k.what === 'liftBase') continue;
                  const gap = Math.hypot(Math.max(0, Math.abs(p.x - k.cx) - k.hx), Math.max(0, Math.abs(p.y - k.cy) - k.hy)) - (bbHeadSize(s, i as 0 | 1) ? BB3_NECTAR_TURRET_R : BB3_TURRET_R);
                  if (gap < 0) bad.sweep.push(`${n}: ${k.what} ${gap.toFixed(3)}`);
                }
              }
  const none = (k: string, what: string): void => check(`fit: ${what}`, bad[k].length === 0, bad[k].length ? `${bad[k].length}: ${bad[k].slice(0, 3).join(' | ')}` : `${seen.size} builds from ${asked} asked for`);
  none('ring', `every turret's whole bearing is on the drawn top panel, ${BB_DECK_MARGIN} in from its edge, both of a double's`);
  none('head', "a single turret's head turns inside the chassis outline wherever it has room across to");
  none('pair', "a double turret's two heads are clear of each other whichever way each one faces");
  none('feet', "a dumper's four feet are on the drawn top panel");
  none('flange', "the Box Tube's flange is whole on the drawn top panel");
  none('tube', 'the folded Box Tube is inside the chassis outline, its arm and claw too');
  none('sweep', 'no turret head turns through the folded Box Tube');
  none('lost', 'nothing is ever taken off a robot for room: a part with none moves, or the chassis grows');
  none('nofit', 'every coerced build fits by its own rule');
  none('again', 'coercing a coerced build changes nothing');

  // ---- THE DRAWING: what touches the deck is on it, and nothing over it leaves the outline ----------
  {
    const over: string[] = [];
    const past: string[] = [];
    const v = new THREE.Vector3();
    let n = 0;
    for (const s of drawn.slice(0, 90)) for (const detail of ['low', 'high'] as const) {
      const g = buildRobotGroup(s, 1, 'red', detail);
      g.updateMatrixWorld(true);
      const deck = bbUpperBody(s) ? bbUpperDeckZ(s) : BB_DECK_Z;
      const P = bbTopPlate(s, 'low').outline;
      const single = bbLauncherOf(s, 0).kind !== 'twinturret';
      n++;
      g.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !/^bb-(turret|fixed)|robot:dumper|robot:1:(tube|kit:tube)/.test(m.name)) return;
        const at = m.geometry.getAttribute('position');
        let [a, b] = [Infinity, -Infinity];
        for (let i = 0; i < at.count; i++) {
          v.fromBufferAttribute(at, i).applyMatrix4(m.matrixWorld);
          if (v.z > deck - 0.05 && v.z < deck + 0.1) a = Math.min(a, inside(P, v.x, v.y));
          if (v.z > deck) b = Math.max(b, Math.abs(v.x) - s.length / 2, Math.abs(v.y) - s.width / 2);
        }
        if (a < -0.01) over.push(`${name(s)} ${detail} ${m.name}: ${a.toFixed(2)}`);
        if (b > 0.01 && single && s.length > 9.9) past.push(`${name(s)} ${detail} ${m.name}: ${b.toFixed(2)}`);
      });
      disposeRobotGroup(g);
    }
    check('fit/drawn: every launcher and Box Tube part that touches the deck is on it, on Low and High', over.length === 0 && n > 60, over.length ? `${over.length}: ${over.slice(0, 4).join(' | ')}` : `${n} robots`);
    check('fit/drawn: ...and at rest nothing over the deck is outside the chassis outline', past.length === 0, past.length ? `${past.length}: ${past.slice(0, 4).join(' | ')}` : `${n} robots`);
  }

  // ---- THE BUILDER: an offered cell is kept, a refused one could not be, and the dials stop in time --
  {
    const kept: string[] = [];
    const refused: string[] = [];
    const dial: string[] = [];
    const why = new Set<BbCellWhy>();
    let cells = 0;
    let no = 0;
    const cellOf = (s: RobotSpec, part: BbPart): string | undefined => (part === 'lift' ? bbLiftOf(s)?.mount : part === 'launcher' ? bbLauncherOf(s, 0).mount : bbLauncherOf(s, 0).mount2);
    for (const im of BB_INTAKE_MOUNTS) for (const kind of KINDS) for (const lift of [null, 'back', 'left']) for (const [L, W] of [[11, 11], [13, 15], [15, 17], [17, 16]] as const) {
      const s = bbCoerceSpec(ask(L, W, im, 'sweeper', { kind, mount: 'back', mount2: 'front' }, lift));
      for (const part of ['launcher', ...(kind === 'twinturret' ? ['launcher2'] : []), ...(bbLiftOf(s) ? ['lift'] : [])] as BbPart[]) {
        for (const m of kind === 'fixed' || kind === 'dumper' ? (['front', 'back', 'left', 'right'] as const) : part === 'lift' ? BB_LIFT_POSITIONS : BB_MOUNT_POSITIONS) {
          cells++;
          const got = bbPickCell(s, part, m);
          const size = (q: RobotSpec): string => `${q.length}x${q.width} ${q.intakeMount}`;
          if ('mech' in got) {
            const q = bbCoerceSpec({ ...s, bbMech: got.mech, shooterMount: got.mech!.launcher.mount });
            if (cellOf(q, part) !== m || size(q) !== size(s) || J(q.bbMech?.launcher) !== J(got.mech!.launcher)) kept.push(`${name(s)} ${part} ${m} -> ${name(q)}`);
          } else {
            no++;
            why.add(got.why);
            const l = bbLauncherOf(s, 0);
            const q = bbCoerceSpec({ ...s, bbMech: { ...s.bbMech!, launcher: part === 'lift' ? l : { ...l, [part === 'launcher' ? 'mount' : 'mount2']: m }, ...(part === 'lift' ? { lift: { kind: 'vslide', mount: m } } : {}) } } as RobotSpec);
            if (cellOf(q, part) === m && size(q) === size(s) && (part !== 'lift' || J(bbLauncherOf(q, 0)) === J(l))) refused.push(`${name(s)} ${part} ${m}: ${got.why}`);
          }
        }
      }
      const lim = bbSizeLimits(s);
      for (const k of ['length', 'width'] as const) {
        const least = k === 'length' ? lim.minLength : lim.minWidth;
        const q = bbCoerceSpec({ ...s, [k]: least });
        if (q[k] !== least || bbLauncherOf(q, 0).kind !== kind || !bbLiftOf(q) !== !bbLiftOf(s) || q.intakeMount !== s.intakeMount) dial.push(`${name(s)} ${k} ${least} -> ${name(q)}`);
      }
    }
    check('fit/builder: a cell the map offers is where the part goes, at the same size', kept.length === 0, kept.length ? `${kept.length}: ${kept.slice(0, 3).join(' | ')}` : `${cells - no} of ${cells} cells`);
    check('fit/builder: ...and one it greys out could not be', refused.length === 0 && no > 100, refused.length ? `${refused.length}: ${refused.slice(0, 3).join(' | ')}` : `${no} of ${cells} cells`);
    // owner, 2026-12-27: "Stuff like this is ai slop description text"
    const wordy = Object.values(BB_NO_FIT).filter((l) => l.split(' ').length > 6 || /[.\u00b7\u2013\u2014]/.test(l));
    const under = readFileSync(join(import.meta.dirname, '../../src/games/biobuzz/Builder.tsx'), 'utf8').match(/ds-hint/g)?.length ?? 0;
    check('fit/builder: a greyed spot says why in a few words on itself, and nothing is written under the map', [...why].every((w) => BB_NO_FIT[w]) && wordy.length === 0 && under === 0, `${wordy.join(' | ')} ${under} hints`);
    check('fit/builder: the size dials stop where the build still fits, with everything on it', dial.length === 0, dial.slice(0, 3).join(' | '));
  }

  // ---- A HEAD'S REACH, every shot style and tier through its whole travel, against what `deck.ts` and the sim take it to be --
  {
    const V = new THREE.Vector3();
    const bad: string[] = [];
    const most = [0, 1].map(() => ({ nose: 0, tail: 0, side: 0, r: 0, top: 0 }));
    for (const shot of ['backspin', 'topspin', 'flat', 'deflector'] as const) for (const detail of ['low', 'high'] as const) for (const kind of ['turret', 'twinturret', 'fixed'] as const) {
      const s = bbCoerceSpec({ ...ask(15, 17, 'front', 'sweeper', { kind, mount: 'back', ...(kind === 'twinturret' ? { mount: 'left', mount2: 'right' } : {}) }, null), sandbox: { shot, hood: { min: 0, max: 80 } } } as RobotSpec);
      const g = buildRobotGroup(s, 1, 'red', detail);
      const heads: THREE.Object3D[] = [];
      g.traverse((o) => void (o.userData.head && o.userData.pitch && heads.push(o)));
      if (heads.length !== (kind === 'twinturret' ? 2 : 1)) bad.push(`${shot} ${kind}: ${heads.length} heads`);
      heads.forEach((h, i) => {
        const { head, pitch } = h.userData as Record<string, THREE.Object3D>;
        head.rotation.z = 0;
        const M = most[i];
        for (const deg of [22, 45, 60, 80]) {
          poseHood(pitch, (deg * Math.PI) / 180);
          g.updateMatrixWorld(true);
          const o = h.getWorldPosition(new THREE.Vector3());
          head.traverse((c) => {
            const m = c as THREE.Mesh;
            if (!m.isMesh) return;
            const at = m.geometry.getAttribute('position');
            // (a single turret's table is its bearing's, which has its own rule)
            const table = m.name === 'bb-turret-plate';
            for (let k = 0; k < at.count; k++) {
              V.fromBufferAttribute(at, k).applyMatrix4(m.matrixWorld).sub(o);
              if (!Number.isFinite(V.x + V.y + V.z)) {
                bad.push(`${shot} ${detail} ${kind} ${i}: ${m.name} has a corner that is not a number`);
                break;
              }
              M.r = Math.max(M.r, Math.hypot(V.x, V.y));
              if (shot !== 'topspin') M.top = Math.max(M.top, V.z + BB_DECK_Z);
              if (table && kind !== 'twinturret') continue;
              M.nose = Math.max(M.nose, V.x);
              M.tail = Math.max(M.tail, -V.x);
              M.side = Math.max(M.side, Math.abs(V.y));
            }
          });
        }
      });
      disposeRobotGroup(g);
    }
    most.forEach((M, i) => {
      const [r, top] = i ? [BB3_NECTAR_TURRET_R, BB3_NECTAR_TURRET_TOP_Z] : [BB3_TURRET_R, BB3_TURRET_TOP_Z];
      const want = { ...BB_HEAD_REACH[i], r, top };
      for (const k of ['nose', 'tail', 'side', 'r', 'top'] as const) if (M[k] > want[k] + 1e-6 || M[k] < want[k] - 0.1) bad.push(`${i ? 'NECTAR' : 'POLLEN'} ${k}: drawn ${M[k].toFixed(3)}, taken as ${want[k]}`);
    });
    check("fit: a drawn head fills the reach the rules and the sim take it to have, to a tenth of an inch, in every shot style (a topspin wheel's top aside)", bad.length === 0, bad.slice(0, 6).join(' | '));
  }

  // ---- DOUBLES ON THE SIZES REAL ONES ARE BUILT AT, and one head for both elements --------------------
  // (owner, 2026-12-27: "There are existing robots that are single intake double turret front and back but ours can't fit?")
  {
    const lost: string[] = [];
    const over: string[] = [];
    let least = Infinity;
    const wide = (im: string, a: string, b: string, L: number, W: number): void => {
      const q = ask(L, W, im, 'sweeper', { kind: 'twinturret', mount: a, mount2: b }, null);
      const s = bbCoerceSpec(q);
      const l = bbLauncherOf(s, 0);
      if (bbNoFit(q) || s.length !== L || s.width !== W || l.mount !== a || l.mount2 !== b) lost.push(`${im} ${a}+${b} at ${L}x${W}: ${bbNoFit(q)}, coerced to ${name(s)}`);
      const [p, o] = [turretLocal(s, l.mount), turretLocal(s, l.mount2!)];
      least = Math.min(least, Math.hypot(p.x - o.x, p.y - o.y) - BB3_TURRET_R - BB3_NECTAR_TURRET_R);
      const D = bbDeck(s);
      const P = bbTopPlate(s, 'low').outline;
      for (const h of [p, o]) if (inside(P, h.x, h.y, turretRadius(s) + BB_DECK_MARGIN) < -1e-6) over.push(name(s));
      if (D.x1 > L / 2 + 1e-9 || -D.x0 > L / 2 + 1e-9 || D.y1 > W / 2 + 1e-9 || -D.y0 > W / 2 + 1e-9) over.push(`${name(s)}: the deck is past the chassis`);
    };
    wide('front', 'back', 'front', 15, 14);
    wide('back', 'front', 'back', 15, 14);
    wide('front', 'left', 'right', 14, 16);
    wide('frontback', 'frontleft', 'backright', 14, 16);
    wide('frontback', 'left', 'right', 14, 16);
    wide('side', 'front', 'back', 17, 14);
    check('fit/double: a double turret stands front and back over one intake at 15 in, 18 with the intake out, side by side at 16, and over two intakes at 17 or less', lost.length === 0, lost.join(' | '));
    // (owner, 2026-12-28, naming Droid Force's robot: the layout stays front and back at any size it is asked for, the
    // POLLEN head opposite the intake)
    const spun: string[] = [];
    for (const im of ['front', 'back'] as const) for (const [a, b] of [['front', 'back'], ['back', 'front']]) for (const [L, W] of [[14.5, 14], [15, 17], [16, 16], [18, 18]] as const) {
      const s = bbCoerceSpec(ask(L, W, im, 'sweeper', { kind: 'twinturret', mount: a, mount2: b }, null));
      const l = bbLauncherOf(s, 0);
      if (l.mount !== (im === 'front' ? 'back' : 'front') || l.mount2 !== im || s.length !== 15 || s.width !== W) spun.push(`${im} ${a}+${b} at ${L}x${W}: ${name(s)}`);
    }
    check('fit/double: ...and front and back stays front and back whatever size and order it is asked for in', spun.length === 0, spun.join(' | '));
    check('fit/double: ...both bearings whole on the drawn panel, no panel past the chassis, and the two heads never meet', over.length === 0 && least >= -1e-6, `${least.toFixed(3)} in between; ${over.join(' | ')}`);

    const small: string[] = [];
    for (const kind of ['turret', 'fixed'] as const) for (const im of BB_INTAKE_MOUNTS) for (const mount of ['front', 'back', 'left', 'right'] as const) for (const feed of ['pollen', 'mixed']) {
      const q = ask(14, 14, im, 'sweeper', { kind, mount }, null);
      (q.bbMech!.intake as { feed?: string }).feed = feed;
      const s = bbCoerceSpec(q);
      if (s.length !== 14 || s.width !== 14 || bbLauncherOf(s, 0).mount !== mount) small.push(`${feed} ${name(s)}`);
      if (bbHeadSize(s, 0) !== (feed === 'mixed' ? 1 : 0)) small.push(`${feed} head ${name(s)}`);
      const disc = bbMechEnvelopes(s, 16).find((e) => e.what === 'turret' || e.what === 'fixedShooter')!;
      const sweep = bbChassisKeepOuts(s).find((k) => k.what === 'turretHead')!;
      if (disc.r !== (feed === 'mixed' ? BB3_NECTAR_TURRET_R : BB3_TURRET_R) || sweep.r !== disc.r) small.push(`${feed} sweep ${disc.r} ${sweep.r}`);
    }
    check('fit/two-size: one head for POLLEN and NECTAR is the NECTAR one to every rule, and still fits any edge of a 14 in robot', small.length === 0, small.slice(0, 4).join(' | '));
  }

  // ---- WHAT SHIPS, and that a height dial moves nothing sideways -----------------------------------
  {
    const moved = BB_PRESET_LIST.filter((p) => { const s = bbCoerceSpec({ ...BB_DEFAULT_SPEC, ...p }); return s.length !== p.length || s.width !== p.width || bbNoFit(s) !== null || s.intakeMount !== (p.intakeMount ?? 'front') || bbLauncherOf(s, 0).mount !== bbLauncherOf({ ...BB_DEFAULT_SPEC, ...p }, 0).mount; });
    check('fit: every preset fits as it is written', moved.length === 0, J(moved.map((p) => p.name)));
    const at = [14, 16, 18].map((h) => { const s = bbCoerceSpec(ask(15, 17, 'front', 'sweeper', { kind: 'turret', mount: 'backleft' }, 'right', h)); return J([turretLocal(s, 'backleft'), bbTubeBase(s, 'right'), s.bbMech]); });
    check('fit: no part moves along the deck when the height does', new Set(at).size === 1, at[0]);
  }
}
