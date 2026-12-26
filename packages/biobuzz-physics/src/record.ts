/**
 * THE RECORDER: it looks at the world after every tick and writes nothing to it, so a run that is
 * recorded is the run DSIM makes (`test/equality.ts` compares the two tick by tick).
 */
import { flattenSteps } from '@horizon36596/zenith-core';
import { SIM_DT } from '../../../src/config';
import type { HeadlessRun } from '../../../src/auto/headless';
import type { LoadedAuto } from '../../../src/auto/load';
import type { SimTrace } from '@horizon36596/zenith-core';
import { bbIntakeKindOf } from '../../../src/games/biobuzz/mechs';
import { bbHopperCap, bbRampPose, bbRampSwingProgress } from '../../../src/games/biobuzz/robot';
import { bbScoreWorld } from '../../../src/games/biobuzz/score';
import { wrapAngle } from '../../../src/math';
import { worldHash } from '../../../src/net/checksum';
import { parsePenaltyEvent } from '../../../src/sim/penaltyLog';
import type { Artifact, RobotState, World } from '../../../src/types';
import { touching } from './contacts';
import { PLACES } from './places';
import type {
  Contact,
  Deviation,
  ElementEvent,
  ElementEventType,
  ElementKind,
  ElementTrack,
  FoulCall,
  HopperTrack,
  LegRun,
  PoseTrack,
  Problem,
  RampEvent,
  RampTrack,
  RobotSummary,
  RunResult,
  StepRun,
} from './types';

/** a contact that lets go for less than this (ticks) is one contact, not two */
const CONTACT_GAP = 6;
/** the closing speed is the fastest of this many ticks before the touch: the solver starts braking early */
const APPROACH = 4;
/** an element that left a FLOWER this recently (ticks) was taken from the FLOWER, not the floor */
const FROM_FLOWER = 60;

const kindOf = (color: string): ElementKind => (color === 'red' ? 'red-nectar' : color === 'blue' ? 'blue-nectar' : 'pollen');

function placeOf(b: Artifact): string {
  const s = b.state;
  switch (s.kind) {
    case 'ground':
      return 'floor';
    case 'held':
      return `robot:${s.robot}`;
    case 'element':
      return s.el;
    case 'stock':
      return 'off-field';
    default:
      return 'air';
  }
}

const newPoses = (rows: number): PoseTrack => ({
  t: new Float64Array(rows),
  x: new Float64Array(rows),
  y: new Float64Array(rows),
  heading: new Float64Array(rows),
  vx: new Float64Array(rows),
  vy: new Float64Array(rows),
  omega: new Float64Array(rows),
});

const cutPoses = (p: PoseTrack, rows: number): PoseTrack => ({
  t: p.t.slice(0, rows),
  x: p.x.slice(0, rows),
  y: p.y.slice(0, rows),
  heading: p.heading.slice(0, rows),
  vx: p.vx.slice(0, rows),
  vy: p.vy.slice(0, rows),
  omega: p.omega.slice(0, rows),
});

interface Seen {
  place: string;
  x: number;
  y: number;
  z: number;
}

export interface RecordOptions {
  is3d: boolean;
  elementsEvery: number;
  hashes: boolean;
}

export class Recorder {
  private readonly world: World;
  private row = 0;
  private readonly poses: PoseTrack[];
  private readonly seen = new Map<number, Seen>();
  private readonly shooter = new Map<number, number>();
  private readonly leftFlower = new Map<number, { row: number; from: string }>();
  private readonly events: ElementEvent[] = [];
  private readonly hopperCount: Uint8Array;
  private readonly hopperStart: ElementKind[];
  private readonly hasRamp: boolean;
  private readonly rampProgress: Float32Array;
  private readonly rampEvents: RampEvent[] = [];
  private rampWas: { at: number | undefined; held: boolean; moving: boolean };
  private readonly ids: number[] = [];
  private readonly kinds: ElementKind[] = [];
  private readonly keys: { row: number; xyz: number[]; place: number[] }[] = [];
  private readonly contacts: (Contact & { last: number })[] = [];
  private readonly open = new Map<string, Contact & { last: number }>();
  private readonly fouls: FoulCall[] = [];
  private readonly problems: Problem[] = [];
  private readonly was = { stuck: '', cantShoot: '', outOfRange: '' };
  private readonly hashes: Uint32Array | null;
  private finishedRow: number | null = null;

  constructor(
    private readonly run: HeadlessRun,
    private readonly o: RecordOptions,
  ) {
    this.world = run.world;
    const rows = run.maxTicks + 1;
    const r = this.world.robots[0];
    this.poses = this.world.robots.map(() => newPoses(rows));
    this.hopperCount = new Uint8Array(rows);
    this.hopperStart = r.hopper.map(kindOf);
    this.hasRamp = bbIntakeKindOf(r.spec) === 'ramp';
    this.rampProgress = new Float32Array(this.hasRamp ? rows : 0);
    this.rampWas = { at: r.bbRampAt, held: r.bbRampHeld ?? false, moving: false };
    this.hashes = o.hashes ? new Uint32Array(run.maxTicks) : null;
    for (const b of this.world.balls) this.seen.set(b.id, { place: placeOf(b), x: b.pos.x, y: b.pos.y, z: b.z });
    this.state();
    if (o.elementsEvery > 0) this.keyframe();
  }

  /** after a tick */
  tick(): void {
    this.row++;
    if (this.hashes) this.hashes[this.row - 1] = worldHash(this.world);
    this.state();
    if (this.hasRamp) this.ramp(this.world.robots[0]);
    this.elements();
    this.touch();
    this.calls();
    this.seat();
    if (this.o.elementsEvery > 0 && this.row % this.o.elementsEvery === 0) this.keyframe();
  }

  private get t(): number {
    return this.row * SIM_DT;
  }

  private state(): void {
    const i = this.row;
    this.world.robots.forEach((r, k) => {
      const p = this.poses[k];
      p.t[i] = this.t;
      p.x[i] = r.pos.x;
      p.y[i] = r.pos.y;
      p.heading[i] = r.heading;
      p.vx[i] = r.vel.x;
      p.vy[i] = r.vel.y;
      p.omega[i] = r.angVel;
    });
    const r = this.world.robots[0];
    this.hopperCount[i] = r.hopper.length;
    if (this.hasRamp) this.rampProgress[i] = bbRampPose(r, this.world.time);
  }

  private ramp(r: RobotState): void {
    const was = this.rampWas;
    const now = { at: r.bbRampAt, held: r.bbRampHeld ?? false, moving: bbRampSwingProgress(r, this.world.time) !== null };
    const add = (type: RampEvent['type']): void => {
      this.rampEvents.push({ t: this.t, type, x: r.pos.x, y: r.pos.y, heading: r.heading });
    };
    const out = r.bbRampOut ?? false;
    const swung = now.at !== was.at;
    const blocked = swung && (r.bbRampBlocked ?? false);
    // the press and the block can be the same tick; the press then asked for the other way
    if (swung && now.held && !was.held) add(out !== blocked ? 'deploy' : 'fold');
    if (blocked) add('blocked');
    if (!now.moving && (was.moving || swung)) add(out ? 'deployed' : 'folded');
    this.rampWas = now;
  }

  private elements(): void {
    for (const b of this.world.balls) {
      const place = placeOf(b);
      const was = this.seen.get(b.id);
      if (was && was.place !== place) this.moved(b, was, place);
      if (was) {
        was.place = place;
        was.x = b.pos.x;
        was.y = b.pos.y;
        was.z = b.z;
      } else this.seen.set(b.id, { place, x: b.pos.x, y: b.pos.y, z: b.z });
    }
  }

  private moved(b: Artifact, was: Seen, to: string): void {
    const from = was.place;
    const add = (type: ElementEventType, robot: number | null, source = from): void => {
      this.events.push({ t: this.t, type, element: b.id, kind: kindOf(b.color), from: source, to, robot, x: was.x, y: was.y, z: was.z });
    };
    const robotOf = (place: string): number => Number(place.slice(6));
    const launched = this.shooter.get(b.id);
    if (from.startsWith('flower:')) this.leftFlower.set(b.id, { row: this.row, from });
    if (to.startsWith('robot:')) {
      const flower = this.leftFlower.get(b.id);
      add('taken', robotOf(to), flower && this.row - flower.row <= FROM_FLOWER ? flower.from : from);
      this.leftFlower.delete(b.id);
      this.shooter.delete(b.id);
    } else if (from.startsWith('robot:')) {
      if (to === 'air') {
        add('fired', robotOf(from));
        this.shooter.set(b.id, robotOf(from));
      } else add(to.startsWith('flower:') ? 'placed' : 'lost', robotOf(from));
    } else if (to.startsWith('hive:')) {
      if (launched !== undefined) add('scored', launched);
      this.shooter.delete(b.id);
    } else if (from.startsWith('hive:')) add('spilled', null);
    else if (from.startsWith('flower:')) add('released', null);
    else if (to === 'floor' && launched !== undefined) {
      add('missed', launched);
      this.shooter.delete(b.id);
    }
  }

  private touch(): void {
    this.world.robots.forEach((r, k) => {
      for (const c of touching(this.world, k, this.o.is3d)) {
        const key = `${r.id}|${c.with}|${c.which}`;
        const open = this.open.get(key);
        if (open && this.row - open.last <= CONTACT_GAP) {
          open.last = this.row;
          open.endS = this.t;
          continue;
        }
        const p = this.poses[k];
        let speed = 0;
        for (let i = Math.max(0, this.row - APPROACH); i < this.row; i++) speed = Math.max(speed, p.vx[i] * c.nx + p.vy[i] * c.ny);
        const made = {
          robot: r.id,
          with: c.with,
          which: c.which,
          startS: this.t,
          endS: this.t,
          x: c.x,
          y: c.y,
          speed,
          last: this.row,
        };
        this.open.set(key, made);
        this.contacts.push(made);
      }
    });
  }

  private calls(): void {
    for (const text of this.world.events) {
      const p = parsePenaltyEvent(text);
      if (!p) continue;
      if (p.kind === 'foul') this.fouls.push({ t: this.t, severity: p.severity, by: p.offender, points: p.points, rule: p.rule });
      else if (p.kind === 'card') this.fouls.push({ t: this.t, severity: p.colour === 'red' ? 'red-card' : 'yellow-card', by: p.alliance, points: 0, rule: p.rule });
      else this.fouls.push({ t: this.t, severity: 'warning', by: p.alliance, points: 0, rule: p.rule });
    }
  }

  private seat(): void {
    const s = this.run.seat.status();
    if (s.state === 'done' && this.finishedRow === null) this.finishedRow = this.row;
    const once = (key: 'stuck' | 'cantShoot' | 'outOfRange', type: Problem['type'], step: string): void => {
      if (step && step !== this.was[key]) this.problems.push({ t: this.t, type, stepId: step });
      this.was[key] = step;
    };
    once('stuck', 'stuck', s.stuck ? (s.stepId ?? '') : '');
    once('cantShoot', 'cant-shoot', s.cantShoot ?? '');
    once('outOfRange', 'unaimed', s.outOfRange ?? '');
  }

  private keyframe(): void {
    const at = new Map(this.ids.map((id, i) => [id, i]));
    for (const b of this.world.balls) {
      if (at.has(b.id)) continue;
      at.set(b.id, this.ids.length);
      this.ids.push(b.id);
      this.kinds.push(kindOf(b.color));
    }
    const xyz = new Array<number>(this.ids.length * 3).fill(NaN);
    const place = new Array<number>(this.ids.length).fill(PLACES.indexOf('off-field'));
    for (const b of this.world.balls) {
      const i = at.get(b.id)!;
      xyz[3 * i] = b.pos.x;
      xyz[3 * i + 1] = b.pos.y;
      xyz[3 * i + 2] = b.z;
      place[i] = Math.max(0, (PLACES as readonly string[]).indexOf(placeOf(b)));
    }
    this.keys.push({ row: this.row, xyz, place });
  }

  private elementTrack(): ElementTrack | null {
    if (this.keys.length === 0) return null;
    const n = this.ids.length;
    const xyz = new Float32Array(3 * n * this.keys.length).fill(NaN);
    const place = new Uint8Array(n * this.keys.length).fill(PLACES.indexOf('off-field'));
    this.keys.forEach((k, i) => {
      xyz.set(k.xyz, 3 * n * i);
      place.set(k.place, n * i);
    });
    return { ids: Int32Array.from(this.ids), kinds: this.kinds, rows: Int32Array.from(this.keys, (k) => k.row), xyz, place };
  }

  /** everything the recorder saw, once the run is over */
  finish(trace: SimTrace, summary: RobotSummary): Omit<RunResult, 'versions' | 'physics' | 'seed' | 'alliance' | 'mirrored' | 'auto' | 'robot' | 'partner' | 'trace' | 'digest'> & { partnerPoses: PoseTrack | null } {
    if (this.o.elementsEvery > 0 && this.keys[this.keys.length - 1].row !== this.row) this.keyframe();
    const rows = this.row + 1;
    const poses = cutPoses(this.poses[0], rows);
    const r = this.world.robots[0];
    const score = bbScoreWorld(this.world);
    const hopper: HopperTrack = {
      capacity: bbHopperCap(r.spec),
      count: this.hopperCount.slice(0, rows),
      start: this.hopperStart,
      end: r.hopper.map(kindOf),
    };
    let ramp: RampTrack | null = null;
    if (this.hasRamp && summary.ramp) {
      const progress = this.rampProgress.slice(0, rows);
      const max = summary.ramp.maxAngleRad;
      ramp = { edge: summary.ramp.edge, progress, angle: progress.map((e) => e * max), events: this.rampEvents };
    }
    const steps: StepRun[] = trace.steps.map((s) => ({ id: s.id, kind: s.kind, startS: s.startS, endS: s.endS, interrupted: s.interrupted, timedOut: s.timedOut }));
    return {
      tickS: SIM_DT,
      ticks: this.row,
      poses,
      partnerPoses: this.poses.length > 1 ? cutPoses(this.poses[1], rows) : null,
      steps,
      deviation: deviationOf(poses, steps, this.run.loaded),
      ramp,
      hopper,
      events: this.events,
      elements: this.elementTrack(),
      contacts: this.contacts.map(({ last: _, ...c }) => c),
      score: {
        red: { ...score.red },
        blue: { ...score.blue },
        flowerOwners: [...score.flowerOwners],
        inAir: [...this.shooter.keys()].filter((id) => this.seen.get(id)?.place === 'air').length,
      },
      fouls: this.fouls,
      problems: this.problems,
      end: {
        reason: this.finishedRow === null ? 'time' : 'finished',
        finishedS: this.finishedRow === null ? null : this.finishedRow * SIM_DT,
        pose: { x: r.pos.x, y: r.pos.y, heading: r.heading },
      },
      hashes: this.hashes ? this.hashes.slice(0, this.row) : null,
    };
  }
}

/** how far from each planned path the robot drove while that path step ran */
function deviationOf(poses: PoseTrack, steps: readonly StepRun[], loaded: LoadedAuto): Deviation {
  const rows = poses.t.length;
  const distance = new Float32Array(rows).fill(NaN);
  const heading = new Float32Array(rows).fill(NaN);
  const legs: LegRun[] = [];
  const plans = new Map(flattenSteps(loaded.plan.steps).filter((s) => s.kind === 'path' && s.samples.length > 0).map((s) => [s.id, s]));
  for (const s of steps) {
    const plan = plans.get(s.id);
    if (!plan) continue;
    const n = plan.samples.length;
    const planned = new Float64Array(3 * n);
    plan.samples.forEach((p, i) => planned.set([p.pose.xIn, p.pose.yIn, p.pose.headingRad ?? NaN], 3 * i));
    const from = Math.max(0, Math.round(s.startS / SIM_DT));
    const to = Math.min(rows - 1, Math.round(s.endS / SIM_DT));
    let max = 0;
    let sum = 0;
    let maxHeading = 0;
    for (let row = from; row <= to; row++) {
      const x = poses.x[row];
      const y = poses.y[row];
      let best = Infinity;
      let want = planned[2];
      for (let i = 0; i < Math.max(1, n - 1); i++) {
        const j = Math.min(n - 1, i + 1);
        const ax = planned[3 * i];
        const ay = planned[3 * i + 1];
        const ex = planned[3 * j] - ax;
        const ey = planned[3 * j + 1] - ay;
        const l2 = ex * ex + ey * ey;
        const k = l2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * ex + (y - ay) * ey) / l2)) : 0;
        const d = Math.sqrt((ax + ex * k - x) ** 2 + (ay + ey * k - y) ** 2);
        if (d < best) {
          best = d;
          want = planned[3 * i + 2] + k * wrapAngle(planned[3 * j + 2] - planned[3 * i + 2]);
        }
      }
      const h = Math.abs(wrapAngle(poses.heading[row] - want));
      distance[row] = best;
      heading[row] = h;
      max = Math.max(max, best);
      sum += best;
      if (h > maxHeading) maxHeading = h;
    }
    const ended = Math.max(from, to);
    legs.push({
      id: s.id,
      startS: s.startS,
      endS: s.endS,
      planned,
      maxIn: max,
      meanIn: to >= from ? sum / (to - from + 1) : 0,
      endIn: Math.sqrt((planned[3 * n - 3] - poses.x[ended]) ** 2 + (planned[3 * n - 2] - poses.y[ended]) ** 2),
      maxHeadingRad: maxHeading,
    });
  }
  return { distance, heading, legs };
}
