import type { Alliance, World } from '../../types';
import { PIN_SECONDS } from '../../config';
import { BB_FLOWER_UNLOCK_S, BB_TIP_POLLEN } from './config';
import { BB_TIP_SWING_S } from './hive';
import { bbNectarLocked } from './penalties';
import { bbKindIndex, bbScoreWorld, type BbAllianceScore, type BbRankPoints } from './score';
import type { BbNectarWhy } from './state';

/**
 * The FIELD half of the BIOBUZZ HUD slice (`docs/biobuzz-contract.md` §5, Lane A).
 *
 * A game's HUD used to mean a per-game bag on the shared `HudSnapshot`, which is how
 * `game.ts` grows a field per season and every reader grows a branch. Instead the sim module
 * exposes ONE `hud(world, robotId)` and the shared chrome renders whatever comes back —
 * so this file is the only place that knows what BIOBUZZ shows.
 *
 * DOM-FREE, and that is a hard requirement rather than a style: the authoritative server
 * computes the same snapshot for its clients, so anything here that touched a document or a
 * clock would either crash the server or desynchronise it.
 *
 * ── WHAT A BIOBUZZ DRIVER CANNOT SEE ON THE FIELD, AND THEREFORE NEEDS HERE ─
 * The field draws STATE and never text: a CELL's contents are a row of discs, a FLOWER's stack
 * is a column of discs outside the wall, and there are no letters or digits anywhere in a
 * match (field-plan §2.5, owner ruling 2026-09-12). That ruling is what makes this slice load
 * bearing rather than decorative — everything a driver has to COUNT rather than SEE lives
 * here:
 *
 *  • `cells` — the up-CELL's contents SPLIT BY TYPE, plus `needed`: how many more POLLEN would
 *    tip it. `BB_TIP_POLLEN` is a measured table indexed by the NECTAR count (reference §4.1),
 *    so "three more pollen" is not derivable from a single total and a driver cannot compute
 *    it from the discs. It is the single most decision-changing number in the game.
 *  • `tipping` — the 4 s swing. The HIVE keeps taking elements through it, but WHICH tray
 *    changes at the release half way (`hiveTakingSide`), so the number the launcher is filling
 *    is about to become a load on the floor and then an empty cell on the other side.
 *  • `nectarLocked` / `nectarIn` — G410. Entering a NECTAR one second early is a MAJOR 20, and
 *    the cue that unlocks it is an audio one on a real field.
 *  • `nectarStock` / `nectarDue` / `nectarWhy` — what the human player still has, what they are
 *    owed, and what a press of the button would actually do. The third is not derivable from
 *    the first two: a full stock with no entitlement looks identical to a full stock with one.
 *  • `flowerOwners` — ownership is the alliance of the TOP-most NECTAR, which the stack shows
 *    but does not announce.
 *  • `score` / `rp` — the whole of Table 10-2 per alliance, so the score bar and the results
 *    rows read one object rather than re-deriving the table.
 *  • `pins` — G421. A PIN bills a MAJOR 20 every three seconds and the clock runs in a
 *    referee's head, so `nextIn` is the only warning either driver gets.
 *  • `warnings` — G407. The owner's ruling makes over-CONTROL a warning worth no points, and a
 *    sanction with no points is invisible on a scoreboard: the chip IS the sanction.
 *
 * BACK-COMPAT: every field is defaulted, never asserted. A snapshot from a build that predates
 * this game arrives without `world.biobuzz`, and a HUD is the last place that should throw.
 */

/** what is in one alliance's upward-facing CELL, by type, and what it would take to tip it. */
export interface BbCellHud {
  /** POLLEN in the up-CELL */
  pollen: number;
  /** NECTAR in the up-CELL, either colour — any alliance may LAUNCH into any cell */
  nectar: number;
  /** POLLEN still needed to TIP, from the measured table indexed by `nectar`. 0 ⇒ it is about
   * to go, or is already going. */
  needed: number;
  /** completed TIPS this match — the SCORED count, so once the match is over it includes a
   * swing that was still moving at the buzzer (`score.ts`) */
  tips: number;
  /** seconds left in the swing, 0 when settled. The CELL accepts nothing while this is > 0. */
  tipping: number;
  /** 0…1 through the swing, for a progress ring. 0 when settled. */
  tipProgress: number;
  /** which end is up — `north` is y > 0 (the rear wall), `south` is the audience side. */
  up: 'north' | 'south';
}

/**
 * ONE PIN, COUNTING (G421). A driver cannot see a clock a referee is running in their head,
 * and the tariff is 20 points every three seconds — so the number that matters is `nextIn`,
 * not the elapsed total: it is how long the pinner has to let go, and how long the victim has
 * to keep trying.
 *
 * `seconds` PAUSES rather than resetting, so a reading that stops climbing does not mean the
 * count went away.
 */
export interface BbPinHud {
  /** the PINNING robot's id — the one whose alliance pays */
  pinner: number;
  pinnerAlliance: Alliance;
  /** the robot being held */
  pinned: number;
  /** seconds this PIN has counted. Pauses, never resets, until criterion A or B ends it. */
  seconds: number;
  /** MAJORs it has already drawn (20 each, to the victim's alliance) */
  billed: number;
  /** seconds until the NEXT MAJOR lands */
  nextIn: number;
  /**
   * is the count RUNNING, rather than paused? A paused pin stays on the books until criterion
   * A or B ends it (3 s of distance), and robots that drift apart by less than 2 ft never end
   * it — so a HUD that drew every entry left a frozen countdown up for the rest of the match.
   */
  counting: boolean;
}

/** how long a pin still reads as counting after its last counted tick, so a single tick of
 * escape does not blink the line off and on */
const PIN_SHOW_HOLD_S = 0.5;

export interface BiobuzzFieldHud {
  /** elements scored per alliance — up-CELL contents + owned FLOWER elements + GARDEN. */
  scored: Record<Alliance, number>;
  /** the full Table 10-2 breakdown per alliance. */
  score: Record<Alliance, BbAllianceScore>;
  /** ranking points earned so far (SWARM, POLLINATOR 1/2). */
  rp: Record<Alliance, BbRankPoints>;
  /** each alliance's HIVE: contents by type, the tip threshold, the swing. */
  cells: Record<Alliance, BbCellHud>;
  /** who owns each FLOWER, in `BB_FLOWERS` order; `null` where no NECTAR is in the volume. */
  flowerOwners: (Alliance | null)[];
  /** elements currently in each FLOWER's stack, same order — what the stack drawing counts. */
  flowerDepth: number[];
  /** NECTAR still in the human player's hands, per alliance (§10.3.1: 5 at setup). */
  nectarStock: Record<Alliance, number>;
  /** entries EARNED by TIPS and not yet made (G426), per alliance. */
  nectarDue: Record<Alliance, number>;
  /**
   * WHAT THE HUMAN PLAYER BUTTON WOULD DO RIGHT NOW, per alliance.
   *
   * The stock and the debt are two numbers and the answer is a THIRD fact neither of them
   * gives: `none-owed` is a full stock the alliance is not yet entitled to spend, and it looks
   * from the outside exactly like `ok`. A driver who presses and sees nothing happen has no way
   * to tell a refusal from a broken button, and the refusal is the common case for most of a
   * match — so the chip says which refusal it was.
   *
   * `locked` here is the FROZEN FIELD (`pre`, the auto→teleop transition, after the buzzer),
   * NOT G410. G410 is `nectarLocked` above and is about NECTAR entering a FLOWER, which is a
   * different rule about a different act; the two must not be folded into one chip.
   */
  nectarWhy: Record<Alliance, BbNectarWhy>;
  /** G410: may a NECTAR legally enter a FLOWER right now? */
  nectarLocked: boolean;
  /** seconds until the 1:00 cue, or 0 once it has passed. `null` outside TELEOP, where the
   * countdown to it is not yet running and a number would be a guess at the remaining AUTO. */
  nectarIn: number | null;
  /** every PIN counting right now (G421), pinner-then-victim ordered. Usually empty. */
  pins: BbPinHud[];
  /**
   * G407 WARNINGS this alliance has drawn this MATCH — CONTROL of a fifth SCORING ELEMENT.
   *
   * A COUNT rather than a flag because the rule counts instances: climbing to five, dropping
   * back and climbing again is two warnings. Worth nothing on the scoreboard by design (the
   * base sanction moves no points), which is exactly why it needs a chip — a sanction with no
   * points is invisible unless the HUD says it happened.
   */
  warnings: Record<Alliance, number>;
  /**
   * G407 MAJORs this alliance has drawn this MATCH — the STRATEGIC escalation (owner ruling
   * 2026-09-19). A COUNT, for the same reason `warnings` is one: every STRATEGIC instance bills
   * (2026-09-22), and as a flag the first one's line stayed up all match and hid the rest.
   */
  controlMajor: Record<Alliance, number>;
  /**
   * G408 WARNINGS this alliance has drawn this MATCH — CONTROL of the OPPONENT's NECTAR, one per
   * instance (`penalties.ts`, `bb.g408`). A count, for the same reason `warnings` is one. The
   * second instance's YELLOW CARD needs nothing here: it is the shared card, and the shared
   * chrome already shows a robot's card.
   */
  opponentNectar: Record<Alliance, number>;
  /** `world.time`: the clock a held line is timed on. The match clock does not run in free drive. */
  time: number;
}

/** an empty slice — the shape a pre-BIOBUZZ snapshot gets, with every count at 0. */
function emptyHud(): BiobuzzFieldHud {
  const cell = (up: 'north' | 'south'): BbCellHud => ({
    pollen: 0,
    nectar: 0,
    needed: BB_TIP_POLLEN[0],
    tips: 0,
    tipping: 0,
    tipProgress: 0,
    up,
  });
  const zero: BbAllianceScore = {
    leaveCount: 0,
    leave: 0,
    parkAutoCount: 0,
    parkAuto: 0,
    parkTeleCount: 0,
    parkTele: 0,
    tips: 0,
    tipPts: 0,
    cellCount: 0,
    cellPts: 0,
    ownedCount: 0,
    ownedPts: 0,
    bottomCount: 0,
    bottomPts: 0,
    gardenCount: 0,
    gardenPts: 0,
    foul: 0,
    total: 0,
    pendingPts: 0,
  };
  const rp: BbRankPoints = { swarm: false, pollinator1: false, pollinator2: false };
  return {
    scored: { red: 0, blue: 0 },
    score: { red: { ...zero }, blue: { ...zero } },
    rp: { red: { ...rp }, blue: { ...rp } },
    cells: { red: cell('south'), blue: cell('north') },
    flowerOwners: [null, null, null, null],
    flowerDepth: [0, 0, 0, 0],
    nectarStock: { red: 0, blue: 0 },
    nectarDue: { red: 0, blue: 0 },
    // an EMPTY world has entered nothing and owes nothing; `none-left` is what `state.ts` seeds
    // the world's own field with, so the empty slice agrees with an empty match.
    nectarWhy: { red: 'none-left', blue: 'none-left' },
    nectarLocked: true,
    nectarIn: null,
    pins: [],
    warnings: { red: 0, blue: 0 },
    controlMajor: { red: 0, blue: 0 },
    opponentNectar: { red: 0, blue: 0 },
    time: 0,
  };
}

/** where a held line has got to: the count last seen, and when (`world.time`) it last went up */
export interface HeldBump {
  count: number;
  at: number;
}

/** has `count` gone up within the last `hold` seconds? Moves `s` on (`useHeldBump`, `HudSlots.tsx`). */
export function heldBump(s: HeldBump, count: number, time: number, hold: number): boolean {
  if (count !== s.count) {
    s.at = count > s.count ? time : -Infinity;
    s.count = count;
  }
  return time - s.at < hold;
}

/** G408 warnings per ALLIANCE, summed off `bb.g408`. Absent on every world that never drew one. */
function opponentNectarWarnings(world: World, bb: NonNullable<World['biobuzz']>): Record<Alliance, number> {
  const out: Record<Alliance, number> = { red: 0, blue: 0 };
  for (const r of world.robots) {
    if (r.passive) continue;
    out[r.alliance] += bb.g408?.[r.id] ?? 0;
  }
  return out;
}

/**
 * G407 warnings per ALLIANCE, summed from the penalty engine's per-robot tally.
 *
 * `world.penalties.controlInstances` for the same reason `pins` reads `world.penalties.pins`:
 * the shared `PenaltyState` already carries a per-robot instance count, already rides every
 * snapshot, and a BIOBUZZ copy on the state bag would be a `state.ts` edit to store what the
 * world already stores. Defaulted at every step — a snapshot from a build that predates this
 * arrives without it, and a HUD is the last place that should throw.
 */
function controlWarnings(world: World): Record<Alliance, number> {
  const out: Record<Alliance, number> = { red: 0, blue: 0 };
  const counts = world.penalties?.controlInstances ?? {};
  for (const r of world.robots) {
    if (r.passive) continue;
    out[r.alliance] += counts[r.id] ?? 0;
  }
  return out;
}

/**
 * G407 MAJORs per ALLIANCE, summed off `bb.g407`. A server from before it sends only the
 * `bb.held[id].g407billed` flag, which reads as one; one from before the rule sends neither, and a
 * HUD is the last place that should throw.
 */
function controlMajors(world: World, bb: NonNullable<World['biobuzz']>): Record<Alliance, number> {
  const out: Record<Alliance, number> = { red: 0, blue: 0 };
  for (const r of world.robots) {
    if (r.passive) continue;
    out[r.alliance] += bb.g407?.[r.id] ?? (bb.held?.[r.id]?.g407billed ? 1 : 0);
  }
  return out;
}

/**
 * THE PINS COUNTING RIGHT NOW, read off the penalty engine's own accumulators.
 *
 * `world.penalties` rather than `world.biobuzz`: `bbUpdatePins` keeps its clocks in the SHARED
 * `PenaltyState.pins`, because that field already exists, is already plain JSON on every
 * snapshot, and already has exactly this shape (`src/types.ts`). A second, BIOBUZZ-flavoured
 * copy on the state bag would be a `state.ts` edit to store what the world already stores.
 *
 * Defaulted at every step — a snapshot from a build that predates the field arrives with
 * neither bag, and a HUD is the last place that should throw. SORTED by pinner then victim,
 * because the map's insertion order is a function of when each pin STARTED and a HUD row that
 * reorders itself mid-pin is a row a driver cannot read.
 */
function livePins(world: World): BbPinHud[] {
  const pins = world.penalties?.pins ?? {};
  const out: BbPinHud[] = [];
  for (const [key, st] of Object.entries(pins)) {
    const [a, b] = key.split('-');
    const pinner = Number(a);
    const pinned = Number(b);
    const by = world.robots.find((r) => r.id === pinner);
    if (!by || !Number.isFinite(pinned)) continue;
    out.push({
      pinner,
      pinnerAlliance: by.alliance,
      pinned,
      seconds: st.seconds,
      billed: st.billed,
      // what the tariff charges NEXT, not what it has charged: one MAJOR lands every
      // `PIN_SECONDS`, so the next one is due at `(billed + 1) × PIN_SECONDS`.
      nextIn: Math.max(0, PIN_SECONDS * (st.billed + 1) - st.seconds),
      // no `at` is a snapshot from a server that predates it: show the pin, as it always did
      counting: st.at === undefined || world.time - st.at < PIN_SHOW_HOLD_S,
    });
  }
  out.sort((p, q) => p.pinner - q.pinner || p.pinned - q.pinned);
  return out;
}

export function biobuzzFieldHud(world: World): BiobuzzFieldHud {
  const bb = world.biobuzz;
  if (!bb) return emptyHud();
  const s = bbScoreWorld(world);
  const kindOf = bbKindIndex(world);
  const out = emptyHud();

  for (const a of ['red', 'blue'] as Alliance[]) {
    const hive = bb.hives[a];
    let pollen = 0;
    let nectar = 0;
    for (const id of hive.contents) {
      if (kindOf(id) === 'pollen') pollen++;
      else nectar++;
    }
    // the measured table, clamped at its last row: past 5 NECTAR it is 0 POLLEN, and five
    // nectar tip a cell on their own (reference §4.1). `needed` is what is STILL required, so
    // it never goes negative — a cell over the threshold is one that is already swinging.
    const want = BB_TIP_POLLEN[Math.min(nectar, BB_TIP_POLLEN.length - 1)];
    out.cells[a] = {
      pollen,
      nectar,
      needed: Math.max(0, want - pollen),
      // the SCORE's count, not the raw counter: at the buzzer a swing still in progress is
      // already being paid as a TIP (`score.ts`), and a chip reading one fewer than the points
      // beside it is the kind of disagreement a driver reports as a scoring bug.
      tips: s[a].tips,
      tipping: hive.tipping,
      tipProgress: hive.tipping > 0 ? 1 - hive.tipping / BB_TIP_SWING_S : 0,
      up: hive.up,
    };
    out.scored[a] = s[a].cellCount + s[a].ownedCount + s[a].gardenCount;
    out.score[a] = s[a];
    out.rp[a] = s.rp[a];
    out.nectarStock[a] = bb.nectarStock[a];
    out.nectarDue[a] = bb.nectarDue[a];
    out.nectarWhy[a] = bb.nectarWhy[a];
  }
  out.flowerOwners = s.flowerOwners;
  out.flowerDepth = bb.flowers.map((f) => f.stack.length);
  out.nectarLocked = bbNectarLocked(world);
  out.nectarIn =
    world.match.phase === 'teleop' ? Math.max(0, world.match.phaseTimeLeft - BB_FLOWER_UNLOCK_S) : null;
  out.pins = livePins(world);
  out.warnings = controlWarnings(world);
  out.controlMajor = controlMajors(world, bb);
  out.opponentNectar = opponentNectarWarnings(world, bb);
  out.time = world.time;
  return out;
}
