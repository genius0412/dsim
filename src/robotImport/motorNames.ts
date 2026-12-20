/**
 * A DRIVE MOTOR FROM ITS NAME IN THE CAD (2026-12-18). Vendors name their motor models with the part
 * number, and often the free speed or the gearbox ratio ("Yellow Jacket 435 rpm",
 * "5203-2402-0019"). Geometry cannot tell those gearboxes apart (two stages of a planetary look
 * alike from outside), so the name is the only place the CAD says which one a team used. A name that
 * says nothing of it gives null, and the drive keeps its default. The one table of what a name can say.
 * DOM-free and dependency-free: the STEP reader's workers use it (`motorNamed`).
 */
import type { MotorChoice } from './types';

/**
 * goBILDA Yellow Jacket gearboxes: the part number's last block (5202-0002-, 5203-2402-, 5204-8002-),
 * the `GOBILDA_RATIOS` key and its free speed as goBILDA names it (smoke checks the rpm against `drive.ts`)
 */
export const GOBILDA_NAMES: readonly { code: string; ratio: string; rpm: number }[] = [
  { code: '0001', ratio: '1', rpm: 6000 },
  { code: '0003', ratio: '3.7', rpm: 1620 },
  { code: '0005', ratio: '5.2', rpm: 1150 },
  { code: '0014', ratio: '13.7', rpm: 435 },
  { code: '0019', ratio: '19.2', rpm: 312 },
  { code: '0027', ratio: '26.9', rpm: 223 },
  { code: '0051', ratio: '50.9', rpm: 117 },
  { code: '0071', ratio: '71.2', rpm: 84 },
  { code: '0100', ratio: '99.5', rpm: 60 },
  { code: '0139', ratio: '139', rpm: 43 },
  { code: '0188', ratio: '188', rpm: 30 },
];

/** REV part numbers of a whole gearmotor */
const REV_PART: Readonly<Record<string, MotorChoice>> = {
  'REV-41-1291': { kind: 'revHdHex', cartridges: [] },
  'REV-41-1300': { kind: 'revCoreHex' },
};

/**
 * REV UltraPlanetary cartridges by part number, as their nominal stage (REV's product pages: 3:1, 4:1, 5:1;
 * `drive.ts` maps each to its actual ratio). A cartridge is a part of its own in a CAD, beside the bare
 * HD Hex motor it is stacked on (`stageFromName`, `driveMotorFromNames`)
 */
const REV_STAGE: Readonly<Record<string, 3 | 4 | 5>> = { 'REV-41-1601': 3, 'REV-41-1602': 4, 'REV-41-1603': 5 };

/** the UltraPlanetary stage a part's name says (its part number, or a cartridge named by its ratio), or null */
export function stageFromName(name: string | null | undefined): 3 | 4 | 5 | null {
  if (!name) return null;
  const up = name.toUpperCase();
  for (const [pn, k] of Object.entries(REV_STAGE)) if (up.includes(pn)) return k;
  if (!/cartridge/i.test(name) || !/ultra\s*planetary/i.test(name)) return null;
  const r = /\b([345])\s*:\s*1\b/.exec(name);
  return r ? (Number(r[1]) as 3 | 4 | 5) : null;
}

/** a name the drive reads: a motor's (`motorFromName`) or a cartridge's (`stageFromName`) */
export const drivePartNamed = (name: string | null | undefined): boolean => motorFromName(name) !== null || stageFromName(name) !== null;

/** UltraPlanetary stacks by nominal ratio, one per product (3, 4, 5, 9, 12, 15, 16, 20, 25, 27 ... 125) */
const HD_STACKS: readonly (3 | 4 | 5)[][] = (() => {
  const out: (3 | 4 | 5)[][] = [];
  const seen = new Set<number>();
  const C = [5, 4, 3] as const;
  const add = (c: (3 | 4 | 5)[]): void => {
    const p = c.reduce((t: number, x) => t * x, 1);
    if (!seen.has(p)) (seen.add(p), out.push(c));
  };
  for (const a of C) add([a]);
  for (const a of C) for (const b of C) if (b <= a) add([a, b]);
  for (const a of C) for (const b of C) for (const c of C) if (b <= a && c <= b) add([a, b, c]);
  return out;
})();

/** a name that is a motor's: the word, or a motor family */
const MOTOR_WORD = /motor|yellow\s*jacket|neverest|hd\s*hex|core\s*hex|ultra\s*planetary/i;
/** goBILDA's own: the family, its part-number series, or the "(GB)" its files carry */
const GOBILDA = /yellow\s*jacket|gobilda|\(gb\)|\b520[234]-/i;

/** the motor a part's name says, or null when it says none */
export function motorFromName(name: string | null | undefined): MotorChoice | null {
  if (!name) return null;
  const gb = /\b(?:5202-0002|5203-2402|5204-8002)-(\d{4})\b/.exec(name);
  const byCode = gb ? GOBILDA_NAMES.find((g) => g.code === gb[1]) : undefined;
  if (byCode) return { kind: 'gobilda', ratio: byCode.ratio };
  for (const [pn, m] of Object.entries(REV_PART)) if (name.toUpperCase().includes(pn)) return m;
  if (!MOTOR_WORD.test(name)) return null;
  // a REV HD Hex with an UltraPlanetary stack: the nominal ratio is its cartridges' product
  const hd = /hd\s*hex/i.test(name) ? /(\d{1,3})\s*:\s*1\b/.exec(name) : null;
  if (hd) {
    const stack = HD_STACKS.find((c) => c.reduce((t, x) => t * x, 1) === Number(hd[1]));
    if (stack) return { kind: 'revHdHex', cartridges: [...stack] };
  }
  if (/orbital\s*20\b/i.test(name)) return { kind: 'neverest', model: 'orbital20' };
  if (/orbital\s*3\.7\b/i.test(name)) return { kind: 'neverest', model: 'orbital3.7' };
  const rpm = /(\d{2,4}(?:\.\d+)?)\s*-?\s*rpm\b/i.exec(name);
  const ratio = /(\d{1,3}(?:\.\d)?)\s*:\s*1\b/.exec(name);
  if (GOBILDA.test(name)) {
    const g = GOBILDA_NAMES.find((x) => (rpm && x.rpm === Number(rpm[1])) || (!rpm && ratio && x.ratio === ratio[1]));
    if (g) return { kind: 'gobilda', ratio: g.ratio };
  }
  if (rpm && Number(rpm[1]) > 0) return { kind: 'custom', freeRpm: Number(rpm[1]) };
  return null;
}

/** a motor choice as a key (equal choices, equal keys) */
export const motorKey = (m: MotorChoice): string => JSON.stringify(m);

