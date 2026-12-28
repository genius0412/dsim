import type { RobotSpec } from '../../types';
import {
  BB_DEFAULT_SCORE_MODE,
  BB_FIXED_HOOD_DEFAULT_DEG,
  BB_HOOD_DEFAULT_DEG,
  BB_STORAGE_MAX,
  bbDeployedHeightIn,
  bbMassLimits,
} from './config';
import { sameSandbox } from '../../sim/sandbox';
import { flywheelEq } from '../../sim/flywheelSpec';
import { zeroPowerOf } from '../../sim/zeroPower';
import { type BbIntakeMount, type BbMountPos, bbIntakeMountOf, bbShooterMountOf } from './mounts';
import {
  type BbIntakeSpec,
  type BbLauncherSpec,
  bbIntakeFeedOf,
  bbIntakeKindOf,
  bbLauncherOf,
  bbLiftOf,
  bbNectarRejectOf,
  bbRampEdgeOf,
  bbScoreModeMirror,
} from './mechs';
import { bbIntakeFolds } from './intakeStage';
import { bbCoerceSpec } from './robotConfig';

/**
 * BIOBUZZ PRESET ROBOTS: the StarterBot, then one tuned robot for each way of playing.
 *
 * ── WHY THIS FILE EXISTS SEPARATELY FROM `config.ts` ────────────────────────
 * `config.ts` holds `BB_PRESETS`, the default robot, and it has to: `coerce.ts` reads `BB_PRESETS[0]` to build
 * `BB_DEFAULT_SPEC`, and `coerce.ts` is a LEAF — it is a dependency of `src/sim/spawn.ts`'s
 * `coerceSpec`, so it may not import anything that reaches back to the spawn chokepoint.
 * Everything in THIS file does reach it (the match test and the card lines are UI-side, and
 * `bbCoerceSpec` reaches the spawn chokepoint), so the display list lives here and the
 * coercer's base stays where the leaf can see it.
 *
 * ── ONE STARTERBOT, AND NO VENDOR NAMES ─────────────────────────────────────
 * The card is the robot a rookie kit builds, not any one company's kit: a 6WD drop-centre tank
 * with a chassis-fixed launcher over the front and a sweeper feeding it. Several kits ship that
 * shape, and they differ in details this sim does not model, so one card stands for all of them
 * (owner ruling 2026-09-12: the kit cards collapse into one, and no card, team line or comment
 * here names a vendor). It is the first entry so a player meets an ordinary buildable robot
 * before an invented one — the same ordering Chain Reaction uses (`CHAIN_REAL_PRESETS`).
 *
 * ⚠️ WHAT IS SOURCED AND WHAT IS NOT. Kit documentation publishes drivetrain topology, motors
 * and wheel sizes; it does not publish an overall footprint, a height or a weight. The footprint,
 * the launcher's end and its guide angle below are measured on a kit's CAD (2026-10-02); the mass
 * is the sim's own floor (see `BB_STARTER_BOTS`) — the only card on the list that sits on it,
 * which is the honest answer for a robot nobody publishes a weight for.
 *
 * ── HOW `driveRpm` IS DERIVED (this is not a gearmotor's RPM) ───────────────
 * `RobotSpec.driveRpm` is not a real wheel RPM: `SPEED_PER_RPM` is normalised to a 104 mm
 * reference wheel (`src/config.ts`), so the sim's speed is `SPEED_PER_RPM · driveRpm ·
 * speedMult`. Entering a published RPM directly would overstate a robot that does not run a
 * 104 mm wheel, so the entry converts:
 *
 *     free speed (in/s) = π · (wheel_mm / 25.4) · motor_rpm / 60
 *     driveRpm          = free speed / (SPEED_PER_RPM · speedMult)
 *
 * These are FREE speeds; `SPEED_PER_RPM` already carries a 0.95 loaded-efficiency factor, so
 * they remain a few percent optimistic — the same optimism every other preset in the repo has.
 *
 * ── THE MECHANISM LOADOUT (`bbMech`) ────────────────────────────────────────
 * The StarterBot carries an explicit `bbMech` rather than leaning on `coerceBiobuzzSpec`'s
 * migration from `scoreMode`/`shooterMount`, so its loadout is a fact you can read off the
 * object rather than one you have to trust a coercer to derive.
 */

/** the assists a StarterBot loads with. A rookie build is robot-centric and fully assisted:
 * these are the robots a new player picks, and the point of them is to drive well immediately.
 * Same set every card uses. */
const BB_STARTER_ASSISTS = {
  fieldCentric: false,
  aimAssist: true,
  autoIntake: true,
  autoFire: false, // BIOBUZZ has no auto-fire — Aim Assist gates the driver's own fire
} as const;

/**
 * The hopper is capped at FOUR elements (owner ruling 2026-09-12, `BB_STORAGE_MAX`), and the
 * StarterBot is built to it. The field stages exactly 4 pre-loaded per robot (§10.3.1).
 *
 * Read from `BB_STORAGE_MAX` rather than written as `4` here: two independent spellings of one
 * number is how they drift apart.
 */
const BB_G407_CAP = BB_STORAGE_MAX;

/** The StarterBot, as a BUILD. Mass and the legacy mirrors are filled in below. */
const BB_STARTER_BUILDS: readonly RobotSpec[] = [
  {
    // ── StarterBot: the common rookie kit shape ──────────────────────────────
    // A 6WD drop-centre tank: four driven traction wheels chained per side plus two undriven
    // omni wheels at the dropped centre, one gearmotor a side. A front sweeper and a single
    // chassis-fixed launcher at the BACK, at the opposite end from the intake (the CAD,
    // 2026-10-02). The kit's autonomous starts with its front against the wall, launches all four
    // there and then backs 120 mm away, so its shots go out the back. No Box Tube — the kit has no
    // placement mechanism.
    //   driveRpm: a 96 mm wheel on a ~312 rpm drive gearmotor (19.2:1),
    //             π·(96/25.4)·312/60 = 61.7 in/s ÷ (0.20367 · 1.06 tank) = 286
    // THE LAUNCHER IS A FIXED SHOOTER (2026-10-02 — it used to be modelled as a dumper, which the
    // kit robot is not): one 96-mm wheel under a guide, no turret, so the robot turns to aim, and a
    // wheel sized for a 3-in POLLEN carries no NECTAR. Until 2026-12-25 the card ran the kit's own
    // teleop OpMode, one setpoint (2679 rpm, `BB_FIXED_FLY_DEFAULT`) under one guide angle; a standard
    // robot solves both now (owner: "Fixed just means there is no turret"), and the kit's numbers are
    // a sandbox robot's to set. `hoodDeg` is where the hood rests. Holds 4 (`BB_STORAGE_MAX`).
    name: 'StarterBot', teamName: 'Kit robot · 6WD tank', teamNumber: 0,
    // the CAD: 17.8 in long with the intake (the chassis plus the sweeper's 3-in reach) and 16.8 in
    // wide
    // height: APPROX, the lowest the sim builds; the kit is a flat chassis with the launcher on it
    length: 15, width: 16.75, heightIn: 14,
    intake: 'sloped', massLb: 0, drivetrain: 'tank',
    driveRpm: 286, flywheelInertia: 0, canSort: false,
    scoreMode: 'dumper', // the flat mirror of a FIXED launcher (`bbScoreModeMirror`)
    intakeMount: 'front', shooterMount: 'back',
    ballStorage: BB_G407_CAP,
    bbMech: { launcher: { kind: 'fixed', mount: 'back', hoodDeg: BB_FIXED_HOOD_DEFAULT_DEG }, lift: null },
    assists: { ...BB_STARTER_ASSISTS },
  },
] as const;

/**
 * The StarterBot, with MASS derived rather than typed and the whole build run through the ONE
 * coercion chokepoint.
 *
 * MASS. No kit publishes a weight, so a typed number would be a guess with a decimal point. The
 * mass FLOOR is the honest answer instead: `bbMassLimits` is what the sim already believes this
 * pile of hardware — a 6WD frame, one sweeper edge and a dumper — has to weigh, it moves when
 * those constants move, and it is the same choice Chain Reaction makes for its real robots. The
 * cards below DECLARE their masses instead, because for those the tradeoff between the cards
 * is the point.
 *
 * COERCION. A card must be a fixed point of `coerceSpec` or it can never read as selected —
 * the builder compares against a spec that has been through the coercer, so a card carrying
 * anything the coercer would touch is a card that never lights up. Rather than hand-maintain
 * that property across a dozen fields, the builds are DEFINED as their own coerced form (which
 * also writes the legacy `intakeSide` / `shooterRear` mirrors no literal declares). Idempotence
 * makes this sound, and smoke asserts both halves.
 */
export const BB_STARTER_BOTS: readonly RobotSpec[] = BB_STARTER_BUILDS.map((s) =>
  bbCoerceSpec({ ...s, massLb: bbMassLimits(s).min }),
);

/** what one card is, over what they all share. `over`: pounds above the hardware's own floor (`bbMassLimits`) */
type BbCard = Pick<RobotSpec, 'name' | 'teamName' | 'length' | 'width' | 'heightIn' | 'drivetrain' | 'driveRpm' | 'tankRpm'> & {
  over: number;
  intake: BbIntakeSpec;
  intakeMount: BbIntakeMount;
  launcher: Omit<BbLauncherSpec, 'hoodDeg'>;
  tube?: BbMountPos;
};

/** both elements, and an opponent's NECTAR goes straight back out (`BB_NECTAR_REJECTS`) */
const SORTED = { kind: 'sweeper', feed: 'mixed', reject: 'passthrough' } as const;

/**
 * THE ROBOTS THAT WIN, one for each way of playing. Every one was played by HARD bots before it was written
 * down, and `docs/area/biobuzz.md` ("THE PRESETS") has the scores and what was tried and left out.
 *
 * What the matches said, in order of size: scoring NECTAR as well as POLLEN is worth about half as much again;
 * a turret beats a fixed shooter; a roller drive beats a tank; and 460 rpm beats 500 and up, which arrives sooner
 * and stops longer.
 *
 * EVERY CARD IS RANKED-LEGAL: standard hardware, R102 and R105 on size, eight motors and eight servos
 * (R503). LEGAL lane `legal/presets`.
 */
const BB_CARDS: readonly BbCard[] = [
  {
    // the one to learn on: it aims itself, and takes both elements at one end
    name: 'Honeybee', teamName: 'Turret · one intake, easy to drive',
    length: 15, width: 17, heightIn: 16, drivetrain: 'mecanum', driveRpm: 460, over: 2,
    intake: SORTED, intakeMount: 'front', launcher: { kind: 'turret', mount: 'center' },
  },
  {
    // the only card whose tube puts NECTAR in a FLOWER, and it scores the HIVE all match as well
    name: 'Pollinator', teamName: 'Turret and Box Tube · the HIVE and the FLOWERS',
    length: 15, width: 17, heightIn: 16, drivetrain: 'mecanum', driveRpm: 460, over: 2,
    intake: SORTED, intakeMount: 'front', launcher: { kind: 'turret', mount: 'center' }, tube: 'back',
  },
  {
    // the ramp is at the front, a plain sweeper at the back
    name: 'Trowel', teamName: 'Turret and FLOWER ramp · collects at both ends',
    length: 14, width: 17, heightIn: 16, drivetrain: 'mecanum', driveRpm: 460, over: 2,
    intake: { kind: 'ramp', feed: 'mixed', rampEdge: 'front' }, intakeMount: 'frontback', launcher: { kind: 'turret', mount: 'center' },
  },
  {
    // collects on the strafe, off either side
    name: 'Waggle', teamName: 'Turret · collects on both sides, strafing',
    length: 15, width: 14, heightIn: 16, drivetrain: 'mecanum', driveRpm: 460, over: 2,
    intake: SORTED, intakeMount: 'side', launcher: { kind: 'turret', mount: 'center' },
  },
  {
    // 11 long, so both intakes are bolted on: four steering servos, a turret, its hood and its gate leave one, and
    // two folding intakes would want two (R503). No room for a sorter either
    name: 'Sniper', teamName: 'Turret · small, quick swerve, collects at both ends',
    length: 11, width: 13, heightIn: 17, drivetrain: 'swerve', driveRpm: 480, over: 1,
    intake: { kind: 'sweeper', feed: 'mixed' }, intakeMount: 'frontback', launcher: { kind: 'turret', mount: 'center' },
  },
  {
    // POLLEN out of the right, NECTAR out of the left. No sorter: two hoods, two gates and two
    // folding intakes have spent its servos (R503)
    name: 'Skimmer', teamName: 'Double turret, side by side · x-drive',
    length: 14, width: 16.5, heightIn: 15, drivetrain: 'xdrive', driveRpm: 520, over: 2,
    intake: { kind: 'sweeper' }, intakeMount: 'frontback', launcher: { kind: 'twinturret', mount: 'right', mount2: 'left' },
  },
  {
    // the POLLEN turret at the back, the NECTAR one over the intake
    name: 'Mason', teamName: 'Double turret, front and back · one intake',
    length: 15, width: 15, heightIn: 16, drivetrain: 'mecanum', driveRpm: 460, over: 2,
    intake: SORTED, intakeMount: 'front', launcher: { kind: 'twinturret', mount: 'back', mount2: 'front' },
  },
  {
    // heavy on purpose: 420 on the mecanum set to cross the field, 300 on the traction set to hold a lane
    name: 'Forager', teamName: 'Dumper · collects at both ends, shifts to push',
    length: 14, width: 17, heightIn: 15, drivetrain: 'butterfly', driveRpm: 420, tankRpm: 300, over: 7,
    intake: { kind: 'sweeper' }, intakeMount: 'frontback', launcher: { kind: 'dumper', mount: 'front' },
  },
  {
    // the smallest and the lightest: it fits between a HIVE leg and another robot where a 17 in one goes round
    name: 'Acorn', teamName: 'Dumper · the smallest robot here',
    length: 11, width: 13, heightIn: 14, drivetrain: 'mecanum', driveRpm: 460, over: 1,
    intake: { kind: 'sweeper' }, intakeMount: 'front', launcher: { kind: 'dumper', mount: 'front' },
  },
  {
    // no turret to build: the robot turns to aim
    name: 'Stinger', teamName: 'Fixed shooter · both elements, turns to aim',
    length: 14, width: 17, heightIn: 17, drivetrain: 'mecanum', driveRpm: 460, over: 2,
    intake: SORTED, intakeMount: 'frontback', launcher: { kind: 'fixed', mount: 'front' },
  },
  {
    // six traction wheels, geared low: it holds its ground where a roller drive is shoved off its shot, and the
    // turrets stay on the HIVE when it is turned
    name: 'Beetle', teamName: 'Tank with a double turret · hard to push',
    length: 14, width: 16.5, heightIn: 15, drivetrain: 'tank', driveRpm: 380, over: 2,
    intake: { kind: 'sweeper' }, intakeMount: 'frontback', launcher: { kind: 'twinturret', mount: 'right', mount2: 'left' },
  },
];

/** a card as a robot. Run through the coercer like the StarterBot, and for the same reason */
function bbCardSpec({ over, intake, launcher, tube, ...c }: BbCard): RobotSpec {
  const hoodDeg = launcher.kind === 'fixed' ? BB_FIXED_HOOD_DEFAULT_DEG : BB_HOOD_DEFAULT_DEG;
  const spec: RobotSpec = {
    ...c,
    teamNumber: 0, intake: 'sloped', massLb: 0, flywheelInertia: 0, canSort: false,
    scoreMode: bbScoreModeMirror(launcher.kind), shooterMount: launcher.mount, ballStorage: BB_STORAGE_MAX,
    bbMech: { launcher: { ...launcher, hoodDeg }, lift: tube ? { kind: 'vslide', mount: tube } : null, intake },
    assists: { ...BB_STARTER_ASSISTS },
  };
  return bbCoerceSpec({ ...spec, massLb: bbMassLimits(spec).min + over });
}

/** what the preset picker offers: the cards above, then the kit robot, which scores less than half of what they do */
export const BB_PRESET_LIST: readonly RobotSpec[] = [...BB_CARDS.map(bbCardSpec), ...BB_STARTER_BOTS];

/**
 * Does `spec` carry `preset`'s BUILD?
 *
 * The shared chassis fields plus this game's whole loadout. Identity (name / team / number) is
 * excluded on purpose: applying a card keeps the player's own identity, so comparing it would
 * make every card stop reading as selected the instant it was clicked.
 */
export function bbSpecMatches(spec: RobotSpec, preset: RobotSpec): boolean {
  return (
    spec.length === preset.length &&
    spec.width === preset.width &&
    // resolved, so a robot saved before the cards had heights still reads as the default-height one
    bbDeployedHeightIn(spec) === bbDeployedHeightIn(preset) &&
    spec.massLb === preset.massLb &&
    spec.drivetrain === preset.drivetrain &&
    spec.driveRpm === preset.driveRpm &&
    (spec.tankRpm ?? 0) === (preset.tankRpm ?? 0) &&
    zeroPowerOf(spec) === zeroPowerOf(preset) &&
    spec.intake === preset.intake &&
    (spec.scoreMode ?? BB_DEFAULT_SCORE_MODE) === (preset.scoreMode ?? BB_DEFAULT_SCORE_MODE) &&
    bbIntakeMountOf(spec) === bbIntakeMountOf(preset) &&
    bbShooterMountOf(spec) === bbShooterMountOf(preset) &&
    (spec.ballStorage ?? 0) === (preset.ballStorage ?? 0) &&
    bbMechMatches(spec, preset)
  );
}

/**
 * Does the MECHANISM LOADOUT match — the half of the comparison `scoreMode`/`shooterMount`
 * cannot see: a dumper's HOOD, a double turret's NECTAR-turret cell (`mount2`), the Box
 * Tube, and what the intake is, takes and throws back. None of them has a flat field of its own.
 *
 * Read through the resolvers (`bbLauncherOf`/`bbLiftOf`), never the raw `bbMech` field, so a
 * spec still on the legacy migration path — no container yet, same archetype — reads as
 * matching a preset that has since been given one explicitly; the two describe the same robot.
 */
function bbMechMatches(spec: RobotSpec, preset: RobotSpec): boolean {
  const sl = bbLauncherOf(spec, BB_HOOD_DEFAULT_DEG);
  const pl = bbLauncherOf(preset, BB_HOOD_DEFAULT_DEG);
  // the KIND too: a fixed launcher and a dumper share the flat `scoreMode` mirror, so the mirror
  // alone cannot tell them apart; and a setpoint wheel is part of the build that has one
  const launcherEq =
    sl.kind === pl.kind && sl.hoodDeg === pl.hoodDeg && sl.mount2 === pl.mount2 && flywheelEq(spec.flywheel, preset.flywheel);
  const sf = bbLiftOf(spec);
  const pf = bbLiftOf(preset);
  const liftEq = sf === null || pf === null ? sf === pf : sf.mount === pf.mount;
  const intakeEq =
    bbIntakeKindOf(spec) === bbIntakeKindOf(preset) &&
    bbIntakeFeedOf(spec) === bbIntakeFeedOf(preset) &&
    bbNectarRejectOf(spec) === bbNectarRejectOf(preset);
  return launcherEq && liftEq && intakeEq && sameSandbox(spec, preset) && bbRampEdgeOf(spec) === bbRampEdgeOf(preset) && bbIntakeFolds(spec) === bbIntakeFolds(preset);
}
