import { PhonePick } from './PhonePick';
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import type { GameSettings } from '../types';
import type { DrivetrainType, RobotSpec } from '../types';
import { MAX_SAVED_ROBOTS, ROBOT_PRESETS, CHASSIS_COLORS, CHASSIS_COLOR_KEYS, chassisFill } from '../config';
import {
  ACCENT_KEYS,
  DECAL_KEYS,
  PLATE_FONT_KEYS,
  PLATE_KEYS,
  OUTLINE_HALO,
  accentFill,
  clampCosmetics,
  cosmeticAllowed,
  cosmeticTier,
  type CosmeticId,
  type Decal,
  type Plate,
} from '../cosmetics';
import { useAds } from '../ads/AdsProvider';
import { PLATE_FONTS, loadPlateFont } from '../plateFonts';
import { CHAIN_PRESETS } from '../games/chain/config';
import { intakeMountOf, shooterMountOf } from '../games/chain/mounts';
import { butterflyTankRpm, butterflyTankRpmLimits, driveParams, rpmLimits } from '../sim/drivetrain';
import { coerceAssists, PLAYER_ASSISTS } from '../sim/spawn';
import { RobotPreview } from './RobotPreview';
import { ChainRobotPreview } from '../games/chain/RobotPreview';
import { moduleFor } from '../games';
import { DRIVETRAIN_LABELS, teamLine } from './robotLabels';
import { ZERO_POWER_CHOICES, ZERO_POWER_LABEL } from './labelData';
import { zeroPowerOf } from '../sim/zeroPower';
import { BuildLine } from './BuildLine';
import { RobotCard } from './RobotCard';
import { Marquee } from './Marquee';
import { OptRow, ToggleRow } from './OptRow';
import { BuiltinMechRows } from './builderMechs';
import type { BuilderPart } from '../games/module';
import { PhoneBuilder } from './PhoneBuilder';
import { useLibrary } from '../robotImport/ui/useLibrary';
import { importerEnabled } from '../seasonVisibility';
import { answersFor, libraryEntryFor, sameImportedRobot } from '../robotImport/libraryIds';
import { ImportedPanel, ImportedRow, useImportedActions, useRobotNotice } from '../robotImport/ui/ImportedRobots';
import { removeSavedRobot } from './savedRobots';
import { coercePlayerSpec, defaultSpecFor } from '../settings';
import { FootprintSvg } from './FootprintSvg';
import { polyBounds as importBox } from '../sim/imported';
import { handOffFiles } from '../robotImport/ui/handoff';
import { PAGE_COPY as IMPORT_COPY } from '../robotImport/ui/pageCopy';
import { DialField } from './DialField';
import { rangeFill } from './rangeFill';
import { flywheelEq } from '../sim/flywheelSpec';
import { sameSandbox } from '../sim/sandbox';
import { RobotKindRow, SandboxTuneRows, SandboxWheelRow } from './SandboxRows';
import { carrySandboxKept, withAssists } from './sandboxKept';
import { isUnrankedSpec } from '../net/unranked';
import { starPoints } from '../render/drawRobot';

/** does the current spec exactly match a preset? (value compare) */
/** a preset match is about the BUILD only — name/team/number are the player's
 * own identity, never copied from (or compared against) a preset. */
function specMatches(a: RobotSpec, b: RobotSpec): boolean {
  return (
    a.length === b.length &&
    a.width === b.width &&
    a.intake === b.intake &&
    a.massLb === b.massLb &&
    a.drivetrain === b.drivetrain &&
    a.driveRpm === b.driveRpm &&
    (a.tankRpm ?? 0) === (b.tankRpm ?? 0) &&
    zeroPowerOf(a) === zeroPowerOf(b) &&
    a.flywheelInertia === b.flywheelInertia &&
    a.canSort === b.canSort &&
    // the launcher: turret or fixed, its hood and its flywheel (all absent on a turret build)
    (a.launcher ?? 'turret') === (b.launcher ?? 'turret') &&
    a.hoodDeg === b.hoodDeg &&
    flywheelEq(a.flywheel, b.flywheel) &&
    sameSandbox(a, b)
  );
}

/** a saved slot is the active one when the whole robot matches (identity + build) */
function sameRobot(a: RobotSpec, b: RobotSpec): boolean {
  return specMatches(a, b) && a.name === b.name && a.teamName === b.teamName && a.teamNumber === b.teamNumber;
}

/** Chain Reaction preset match: the shared drivetrain/size/mass/rpm build PLUS the
 * CR-specific loadout (archetype, intake design, storage, clearance). Flywheel inertia
 * is ignored (CR doesn't use it). */
function chainSpecMatches(a: RobotSpec, b: RobotSpec): boolean {
  return (
    a.length === b.length &&
    a.width === b.width &&
    a.massLb === b.massLb &&
    a.drivetrain === b.drivetrain &&
    a.driveRpm === b.driveRpm &&
    (a.tankRpm ?? 0) === (b.tankRpm ?? 0) &&
    zeroPowerOf(a) === zeroPowerOf(b) &&
    (a.scoreMode ?? 'turret') === (b.scoreMode ?? 'turret') &&
    (a.chainIntake ?? 'sweeper') === (b.chainIntake ?? 'sweeper') &&
    intakeMountOf(a) === intakeMountOf(b) &&
    shooterMountOf(a) === shooterMountOf(b) &&
    (a.ballStorage ?? 0) === (b.ballStorage ?? 0) &&
    (a.groundClearance ?? 0) === (b.groundClearance ?? 0) &&
    sameSandbox(a, b)
  );
}

interface Props {
  settings: GameSettings;
  onChange: (s: GameSettings) => void;
  /** open the robot importer: a new import (or the draft), or `id` to edit a library robot */
  onImport?: (id?: string) => void;
  /** to the Play page with this robot */
  onPlay?: () => void;
  /** opened over a match that takes a standard robot only (`MatchStrategy`): no Robot type row, and no
   *  saved sandbox or imported robot to load */
  standardOnly?: boolean;
  /** a phone's own page, held sideways (`PhoneBuilder.tsx`) */
  phone?: { onBack: () => void; onDrive: () => void };
}

/**
 * Why a locked swatch is locked, for `title`/`aria-label` — never "supporter perk" on the
 * caption itself (free users have real choices on every axis now), only on the specific
 * options they don't have yet.
 *
 * ⚠️ **AN `earned` KEY SAYS HOW TO EARN IT, BY NAME, WHEREVER THAT IS KNOWABLE.** The
 * generic fallback used to be the only answer and it pointed at Career, which is right for a
 * season award and WRONG for the only earned key that exists: no amount of playing gets you
 * `decal:star`, you star the repo. A hint that sends somebody to the wrong screen is worse
 * than a vague one, because they go and look.
 */
const EARN_HINT: Record<string, string> = {
  'decal:star': 'Star the repo on GitHub, then connect it in Account',
};

function lockReason(id: CosmeticId, supporter: boolean, earned: readonly string[]): string | undefined {
  if (cosmeticAllowed(id, supporter, earned)) return undefined;
  if (cosmeticTier(id) !== 'earned') return 'Supporter perk';
  return EARN_HINT[id] ?? 'Earned. See Achievements';
}

/** one swatch button, shared by all five axis rows below: same size, hover, ring and
 * disabled behavior the chassis row always had (`.chassis-sw`), whatever it paints
 * inside. A swatch with `children` (a decal/plate preview) also gets `.cosmetic-sw`,
 * which clips the SVG to the same rounded square. */
function CosmeticSwatch({
  active,
  locked,
  title,
  label,
  style,
  variant,
  children,
  onClick,
}: {
  active: boolean;
  locked: boolean;
  title?: string;
  label: string;
  style?: CSSProperties;
  /** `font`: the wider plate-font swatch (`.font-sw`), numerals instead of an SVG */
  variant?: 'font';
  children?: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`chassis-sw${children ? ' cosmetic-sw' : ''}${variant === 'font' ? ' font-sw' : ''}${active ? ' on' : ''}`}
      style={style}
      // A locked swatch is `disabled`, not hidden: the browser skips it in the tab
      // order and announces it as unavailable, which is the right story for "you
      // could have this" — and it can't be clicked past.
      disabled={locked}
      aria-label={locked ? `${label} (${title})` : label}
      aria-pressed={active}
      title={locked ? title : undefined}
      onClick={onClick}
    >
      {children}
      {/* LOCKED READS AS A LOCK, not a fade: the fill stays the colour you would get, and the
          dashed edge + this badge say it is not yours yet (the chassis map's rule) */}
      {locked && (
        <svg className="chassis-sw-lock" viewBox="0 0 10 10" aria-hidden="true">
          <path d="M3 4.5V3.2a2 2 0 0 1 4 0v1.3" fill="none" stroke="currentColor" strokeWidth="1.2" />
          <rect x="2" y="4.5" width="6" height="4.5" rx="1" fill="currentColor" />
        </svg>
      )}
    </button>
  );
}

/** the decal's shape, drawn in the ACCENT colour over the swatch's chassis-coloured
 * backdrop — parametric (fractions of a 24x24 footprint), never an image, matching how
 * `drawRobot.ts` draws the real thing over the chassis footprint. */
function decalShape(decal: Decal, accentHex: string): ReactNode {
  switch (decal) {
    case 'none':
      return null;
    case 'stripe':
      return <rect x="10" y="1" width="4" height="22" fill={accentHex} />;
    case 'chevron':
      return <path d="M4 21 L12 3 L20 21 L15.5 21 L12 12 L8.5 21 Z" fill={accentHex} />;
    case 'racing':
      return (
        <>
          <rect x="7" y="1" width="3" height="22" fill={accentHex} />
          <rect x="14" y="1" width="3" height="22" fill={accentHex} />
        </>
      );
    case 'hazard':
      return (
        <g stroke={accentHex} strokeWidth="4">
          <line x1="1" y1="7" x2="7" y2="1" />
          <line x1="1" y1="17" x2="17" y2="1" />
          <line x1="7" y1="23" x2="23" y2="7" />
          <line x1="17" y1="23" x2="23" y2="17" />
        </g>
      );
    case 'checker':
      return (
        <>
          <rect x="0" y="0" width="8" height="8" fill={accentHex} />
          <rect x="16" y="0" width="8" height="8" fill={accentHex} />
          <rect x="8" y="8" width="8" height="8" fill={accentHex} />
          <rect x="0" y="16" width="8" height="8" fill={accentHex} />
          <rect x="16" y="16" width="8" height="8" fill={accentHex} />
        </>
      );
    case 'star': {
      // The one swatch that is NOT parametric off a footprint — this is a fixed 24x24 preview
      // icon, not a robot, so a literal radius is fine here and nowhere else. Still built off
      // the shared `starPoints` (`render/drawRobot.ts`) so this icon is genuinely the same
      // shape the two live renderers draw, not a hand-tuned lookalike. −90° puts the first
      // point at the TOP (r=9 lands its tip at y=3, the same tip height `chevron`'s "L12 3"
      // uses above), matching this file's convention that a decal's forward point reads "up".
      const d =
        starPoints(12, 12, 9, -Math.PI / 2)
          .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`)
          .join(' ') + ' Z';
      return <path d={d} fill={accentHex} />;
    }
  }
}

/** the plate frame around a placeholder placard (`OUTLINE_HALO` fill — a fixed dark
 * chip, since the real placard's fill stays alliance and no alliance is picked here),
 * stroked in the ACCENT colour. `classic` is genuinely no frame, per `PLATE_KEYS`. */
function plateShape(plate: Plate, accentHex: string): ReactNode {
  const sign = <rect x="5" y="7" width="14" height="10" rx="1" fill={OUTLINE_HALO} />;
  if (plate === 'classic') return sign;
  const frame =
    plate === 'bold' ? (
      <rect x="3" y="5" width="18" height="14" rx="1" fill="none" stroke={accentHex} strokeWidth="3" />
    ) : (
      <rect x="3" y="5" width="18" height="14" rx="5" fill="none" stroke={accentHex} strokeWidth="2" />
    );
  return (
    <>
      {sign}
      {frame}
    </>
  );
}

/**
 * ROBOT COSMETICS: five rows — chassis colour, accent, decal, plate, plate numbers (`src/cosmetics.ts`).
 *
 * Shown to EVERYONE, with the options an account isn't entitled to `disabled`. A perk
 * that is invisible until you pay for it sells nothing and, worse, makes the tier feel
 * like a mystery box; a visible locked option is honest about what the membership
 * actually is. Free users get a real palette on every axis now, so the caption always
 * shows the CURRENT key — never a blanket "supporter perk", which used to be the only
 * thing a free player's caption ever said.
 */
function CosmeticsRows({
  spec,
  onPick,
}: {
  spec: RobotSpec;
  onPick: (patch: Partial<RobotSpec>) => void;
}) {
  /**
   * ⚠️ **THIS WAS A HARDCODED EMPTY LIST UNTIL `decal:star` EXISTED, AND THAT MADE THE FIRST
   * EARNED COSMETIC UNSELECTABLE.** The placeholder was honest about itself — "no earned
   * cosmetic exists yet … wiring the real one in later is this one name" — and it was still
   * missed when the GitHub star reward added the first key to fall through to `earned`. The
   * owner had the title, held the decal in `profiles.cosmetics`, and found the swatch locked.
   *
   * Everything either side of this line was already correct, which is what made it quiet:
   * `/api/user/entitlements` has sent `unlockedCosmetics` since 0044, and the server strips
   * an unentitled spec on join and on every re-pick. Only the PICKER believed nobody owned
   * anything, so the one surface where you choose a cosmetic was the one that said no.
   */
  const { supporter, earnedCosmetics: earned } = useAds();
  // the plate-font row shows each face, so this is the one place every face is fetched (about
  // 6.6 KB for all five); everywhere else a face loads only when a robot wears it
  useEffect(() => {
    for (const key of PLATE_FONT_KEYS) void loadPlateFont(key);
  }, []);
  const current = clampCosmetics(spec);
  const chassisHex = chassisFill(current.chassisColor);
  const accentHex = accentFill(current.accent, current.chassisColor);

  return (
    <>
      <div className="ds-field wide">
        <span className="cap">
          Chassis colour <span className="val">{current.chassisColor}</span>
        </span>
        <div className="chassis-swatches">
          {CHASSIS_COLOR_KEYS.map((key) => {
            const id: CosmeticId = `chassisColor:${key}`;
            const locked = !cosmeticAllowed(id, supporter, earned);
            return (
              <CosmeticSwatch
                key={key}
                active={current.chassisColor === key}
                locked={locked}
                title={lockReason(id, supporter, earned)}
                label={`Chassis colour ${key}`}
                style={{ background: CHASSIS_COLORS[key] }}
                onClick={() => onPick({ chassisColor: key })}
              />
            );
          })}
        </div>
      </div>

      <div className="ds-field wide">
        <span className="cap">
          Accent <span className="val">{current.accent}</span>
        </span>
        <div className="chassis-swatches">
          {ACCENT_KEYS.map((key) => {
            const id: CosmeticId = `accent:${key}`;
            const locked = !cosmeticAllowed(id, supporter, earned);
            // 'match' has no fixed hex of its own — a split swatch of the chassis
            // colour against the outline halo is the honest preview: "whatever the
            // chassis is."
            const style: CSSProperties =
              key === 'match'
                ? { background: `linear-gradient(135deg, ${chassisHex} 50%, ${OUTLINE_HALO} 50%)` }
                : { background: CHASSIS_COLORS[key as keyof typeof CHASSIS_COLORS] };
            return (
              <CosmeticSwatch
                key={key}
                active={current.accent === key}
                locked={locked}
                title={lockReason(id, supporter, earned)}
                label={`Accent ${key}`}
                style={style}
                onClick={() => onPick({ accent: key })}
              />
            );
          })}
        </div>
      </div>

      <div className="ds-field wide">
        <span className="cap">
          Decal <span className="val">{current.decal}</span>
        </span>
        <div className="chassis-swatches">
          {DECAL_KEYS.map((key) => {
            const id: CosmeticId = `decal:${key}`;
            const locked = !cosmeticAllowed(id, supporter, earned);
            return (
              <CosmeticSwatch
                key={key}
                active={current.decal === key}
                locked={locked}
                title={lockReason(id, supporter, earned)}
                label={`Decal ${key}`}
                style={{ background: chassisHex }}
                onClick={() => onPick({ decal: key })}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  {decalShape(key, accentHex)}
                </svg>
              </CosmeticSwatch>
            );
          })}
        </div>
      </div>

      <div className="ds-field wide">
        <span className="cap">
          Plate <span className="val">{current.plate}</span>
        </span>
        <div className="chassis-swatches">
          {PLATE_KEYS.map((key) => {
            const id: CosmeticId = `plate:${key}`;
            const locked = !cosmeticAllowed(id, supporter, earned);
            return (
              <CosmeticSwatch
                key={key}
                active={current.plate === key}
                locked={locked}
                title={lockReason(id, supporter, earned)}
                label={`Plate ${key}`}
                style={{ background: chassisHex }}
                onClick={() => onPick({ plate: key })}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  {plateShape(key, accentHex)}
                </svg>
              </CosmeticSwatch>
            );
          })}
        </div>
      </div>

      <div className="ds-field wide">
        <span className="cap">
          Plate numbers <span className="val">{PLATE_FONTS[current.plateFont as keyof typeof PLATE_FONTS].label}</span>
        </span>
        <div className="chassis-swatches">
          {PLATE_FONT_KEYS.map((key) => {
            const id: CosmeticId = `plateFont:${key}`;
            const locked = !cosmeticAllowed(id, supporter, earned);
            const face = PLATE_FONTS[key];
            return (
              <CosmeticSwatch
                key={key}
                active={current.plateFont === key}
                locked={locked}
                title={lockReason(id, supporter, earned)}
                label={`Plate numbers ${face.label}`}
                variant="font"
                // the face's own family, registered by `loadPlateFont`; the UI face stands in for
                // the moment before it lands
                style={{ fontFamily: `"${face.family}", var(--ds-font-ui)` }}
                onClick={() => onPick({ plateFont: key })}
              >
                <span aria-hidden="true">12</span>
              </CosmeticSwatch>
            );
          })}
        </div>
      </div>
    </>
  );
}

/**
 * The robot loadout builder — the ROBOT section of `Configure`, which owns the
 * page heading. Robot-only by design: presets, the custom builder, intake, and
 * driver-preference tuning (drive style, assists, park). Its sibling Configure
 * sections hold the match setup, controls, and audio; the server region and
 * identity stay in Account. Matches start from `ModeSelect` — there is
 * deliberately no "start match" here.
 */
export function Menu({ settings, onChange, onImport, onPlay, standardOnly = false, phone }: Props) {
  const set = (patch: Partial<GameSettings>) => onChange({ ...settings, ...patch });
  // Apply a fully-formed spec. ASSISTS RIDE THE ROBOT, so the ACTIVE assists always
  // re-mirror from the incoming spec — loading a preset or a saved robot (or switching
  // games, via switchGame) brings that robot's own drive frame + automation with it.
  // Used by the drivetrain buttons, the intake/slider edits (via setSpec), and loads.
  const putSpec = (next: RobotSpec) => {
    onChange({
      ...settings,
      spec: next,
      assists: coerceAssists(next.assists, PLAYER_ASSISTS),
    });
  };
  // A LOADED robot (a preset, a saved robot, an import) goes through the same door as an edited one
  // (`coercePlayerSpec`). A preset card is a literal, and one carrying a number a standard robot may
  // not have would play by it until the first edit took it off.
  const applySpec = (next: RobotSpec) => putSpec(coercePlayerSpec(next, undefined, settings.game));
  // any spec edit RE-CLAMPS all coupled values (mass floor moves with drivetrain +
  // flywheel inertia; rpm ceiling with drivetrain; length with the intake preset)
  const setSpec = (patch: Partial<GameSettings['spec']>) => {
    // STRICT: every edit runs through the SAME canonical validator as load / save /
    // server / spawn (coerceSpec), so the live spec can never hold an out-of-range
    // size, mass, speed, or inertia — length is clamped per intake preset, width to
    // the 18" cube, mass to the drivetrain×inertia floor/ceiling, rpm to the
    // drivetrain range, inertia to 0..1. Identity TEXT (name/team) is kept as typed;
    // it is length-capped on save, not mid-keystroke.
    const merged = { ...settings.spec, ...patch };
    const next: GameSettings['spec'] = {
      ...coercePlayerSpec(merged, undefined, settings.game),
      name: merged.name,
      teamName: merged.teamName,
    };
    carrySandboxKept(settings.game, settings.spec, next);
    putSpec(next); // not `applySpec`: that would trim the text mid-keystroke
  };
  const setAssist = (patch: Partial<GameSettings['assists']>) => onChange(withAssists(settings, patch));

  const spec = settings.spec;
  // ---- IMPORTED ROBOTS (the CAD importer, `src/robotImport/`): this device's library for this
  // game, the actions on it, and the one-line notice the importer leaves after a save. None of it
  // where the importer is closed (`importerEnabled`): the library is not read and the row is not
  // drawn, and `App` never hands this page an imported robot there ----
  const importerOn = importerEnabled();
  const library = useLibrary(settings.game, importerOn);
  const importActions = useImportedActions({ settings, applySpec, entries: library.entries });
  const notice = useRobotNotice();
  const importedId = spec.imported?.id ?? null;
  // the record that answers for the active robot HERE: its own id, or a copy added from a share
  // file that carried it (the account syncs the spec, not the model — `libraryIds.ts`)
  const importedEntry = libraryEntryFor(library.entries, importedId);
  // ...and whether that record is an OLDER version of it (the robot was edited on another device and
  // the account synced the new spec): then its model and pictures are not this robot's any more
  const importedStale = !!importedEntry && !!spec.imported && !sameImportedRobot(importedEntry.spec.imported, spec.imported);
  const importedThumb = importedEntry && !importedStale ? library.thumbs[importedEntry.id] : undefined;
  // the shooter-specific build controls (intake preset, flywheel inertia, color
  // sorter) are DECODE concepts — hidden for the Chain Reaction shell, whose real
  // intakes/config arrive with its rules. The shared chassis controls
  // (drivetrain/size/mass/rpm) stay for every game.
  const isDecode = settings.game === 'decode';
  // MODULE UI SLOTS. A game that fills one of these gets its own panel/schematic
  // instead of an `isDecode` arm; both current games fill neither, so every branch
  // below is exactly the one that was there before the slots existed.
  const mod = moduleFor(settings.game);
  const Preview = mod.Preview;
  const Builder = mod.Builder;
  const DrivingRows = mod.DrivingRows;
  // the saved-robot card's THUMBNAIL, when the game draws one: BIOBUZZ renders the build on the
  // 3D view. DECODE and CR draw none, and their cards are the name and the build line.
  const SavedThumb = mod.savedThumb;
  /** the game's 2D schematic of a build — the hero's picture and a saved card's, one spelling. TWO
   * components, not one with a `chain` flag: DECODE's schematic is main's, untouched, and Chain
   * Reaction's is its own, so work on one game's mechanisms can never change how the other's robot
   * looks. A game with a `Preview` slot draws its own (BIOBUZZ's, without `allow3d`, is 2D). */
  const preview2d = (s: RobotSpec, size: number) =>
    Preview ? (
      <Preview spec={s} size={size} alliance={settings.alliance} caption={false} />
    ) : isDecode ? (
      <RobotPreview spec={s} size={size} caption={false} />
    ) : (
      <ChainRobotPreview spec={s} size={size} caption={false} />
    );
  // slider envelopes come from the SAME limit functions coerceSpec clamps with,
  // in the same dependency order (intake → size, drivetrain → rpm, drivetrain ×
  // inertia → mass), so the UI and the validator can never disagree. The SIZE and MASS
  // envelopes moved with the frame sliders into `builderMechs.tsx`.
  const { min: minRpm, max: maxRpm } = rpmLimits(spec.drivetrain, !!spec.sandbox);
  // BUTTERFLY carries two independently geared wheel sets, so it gets a SECOND rpm slider.
  // The traction set runs the torque-biased tank envelope, which tops out lower.
  const isButterfly = spec.drivetrain === 'butterfly';
  const { min: minTankRpm, max: maxTankRpm } = butterflyTankRpmLimits(!!spec.sandbox);
  const tankRpmValue = butterflyTankRpm(spec);
  const dp = driveParams(spec);
  // The builder shows DECODE robot presets or CR archetype presets per the active game —
  // unless the game FILLS THE SLOT, which is the only way a third game gets its own. The
  // two-valued form below is not a safe default for a game that fills neither branch: it is
  // an `else`, so BIOBUZZ was being offered Chain Reaction's robots under Chain Reaction's
  // labels. `mod.presets ? <slot> : <existing branch, unchanged>` — see `games/module.ts`.
  const gamePresets = mod.presets;
  const presets = gamePresets ? gamePresets.list : isDecode ? ROBOT_PRESETS : CHAIN_PRESETS;
  const presetMatches = gamePresets ? gamePresets.matches : isDecode ? specMatches : chainSpecMatches;
  // how many leading cards are real robots rather than archetype demos; each gets a "Real robot"
  // badge. 0 ⇒ none (every current non-slot game is one or the other).
  const realPresets = gamePresets?.realCount ?? 0;
  // THE HERO'S NUMBERS: how this build drives, what it weighs and how big it is. A fixed six,
  // in every game, so the grid is the same shape whatever a season contributes. The build's
  // WORDS (drivetrain, mechanisms) are the line under the team — `BuildLine`, which reads the
  // game's `statTiles` slot before either inline arm, so a third game is described in its own
  // terms and never in Chain Reaction's. Drive rpm is not here: it is a slider with its value
  // printed beside it, and top speed and accel are what it changes.
  const heroTeam = teamLine(spec);
  const heroBox = spec.imported
    ? (() => {
        const b = importBox(spec.imported.hull);
        const r = (v: number): number => Math.round(v * 10) / 10;
        return { w: r(b.maxY - b.minY), l: r(b.maxX - b.minX) };
      })()
    : null;
  const heroStats: readonly (readonly [string, string, string])[] = [
    ['Top speed', dp.maxSpeed.toFixed(0), 'in/s'],
    ['Accel', dp.accel.toFixed(0), 'in/s²'],
    ['Turn', dp.maxTurn.toFixed(1), 'rad/s'],
    ['Turn accel', dp.turnAccel.toFixed(0), 'rad/s²'],
    ['Mass', String(spec.massLb), 'lb'],
    // an import's TRUE footprint box: its parametric `length` is capped per intake for readers that
    // know nothing of imports (DECODE caps an 18-in hull at 15), and that is not the robot
    ['W × L', heroBox ? `${heroBox.w} × ${heroBox.l}` : `${spec.width} × ${spec.length}`, 'in'],
  ];

  // ---- the player's SAVED robot library (their own full robots, up to 3) ----
  const savedRobots = settings.savedRobots;
  const canLoad = (r: RobotSpec): boolean => !standardOnly || !isUnrankedSpec(r);
  const alreadySaved = savedRobots.some((r) => sameRobot(spec, r));
  const onSlot = spec.imported ? -1 : savedRobots.findIndex((r) => sameRobot(spec, r));
  if (onSlot >= 0) editingSaved.set(settings.game, onSlot);
  const editing = editingSaved.get(settings.game);
  /** the saved robot this build is an edit of, or -1 */
  const editIdx = !alreadySaved && editing !== undefined && editing < savedRobots.length ? editing : -1;
  /** why Save is off, or undefined when it is on */
  const saveBlocked = alreadySaved
    ? 'This robot is already saved'
    : savedRobots.length >= MAX_SAVED_ROBOTS
      ? `You have ${MAX_SAVED_ROBOTS} saved robots. Delete one first`
      : undefined;
  const saveCurrentRobot = (): void => {
    if (saveBlocked) return;
    set({ savedRobots: [...savedRobots, { ...spec }] });
  };
  const saveChanges = (): void => {
    if (editIdx < 0) return;
    set({ savedRobots: savedRobots.map((r, j) => (j === editIdx ? { ...spec } : r)) });
  };
  const deleteSavedRobot = (i: number): void => {
    const gone = savedRobots[i];
    // THE ROBOT BEING DRIVEN MOVES OFF IT: the next saved robot, else the default preset's build under
    // a fresh player's name, not under the deleted robot's own.
    // Driving on with the deleted build left it in Play's strip as a card of its own
    const out = removeSavedRobot(savedRobots, i, !spec.imported && !!gone && sameRobot(spec, gone), presetBuildFor(settings, defaultSpecFor(settings.game)));
    const e = editingSaved.get(settings.game);
    if (e === i) editingSaved.delete(settings.game);
    else if (e !== undefined && e > i) editingSaved.set(settings.game, e - 1);
    // ...and no copy of it stays in Play's kept slots
    for (const kept of [keptEdits, keptPresets]) {
      const b = kept.get(settings.game);
      if (b && gone && sameRobot(b, gone)) kept.delete(settings.game);
    }
    if (!out.select) return set({ savedRobots: out.saved });
    if (out.selectedIndex >= 0) editingSaved.set(settings.game, out.selectedIndex);
    else editingSaved.delete(settings.game);
    onChange({ ...settings, savedRobots: out.saved, spec: out.select, assists: coerceAssists(out.select.assists, PLAYER_ASSISTS) });
  };

  // the page's rows, each drawn once here: the desktop page stacks them and a phone puts them in tabs
  const stats = (
    <dl className="ds-hero-stats">
      {heroStats.map(([label, value, unit]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>
            {value}
            <span className="u">{unit}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
  const savedRow = (
    <>
      {/* ONE CARD SYSTEM for both rows (`RobotCard`): a name, a team when there is one, and
          one build line. `.robots` is an auto-FILL grid, so a lone saved robot is one card
          wide, the width of a preset, instead of a slab across the whole panel. */}
      {savedRobots.some(canLoad) && (
        <div className="ds-field">
          <span className="cap">
            Your robots{' '}
            <span className="val">
              {savedRobots.length}/{MAX_SAVED_ROBOTS}
            </span>
          </span>
          <div className="ds-opts robots">
            {savedRobots.map((r, i) => canLoad(r) && (
              <RobotCard
                key={i}
                spec={r}
                game={settings.game}
                on={!spec.imported && sameRobot(spec, r)}
                team={teamLine(r)}
                // A PICTURE ON EVERY SAVED ROBOT, in every game (owner, 2026-09-23): the
                // game's own when it draws one (BIOBUZZ: the 3D render, or its schematic on
                // the 2D view), else the same 2D schematic the hero draws. The card's left
                // column; it never replaces the line.
                thumb={
                  SavedThumb ? (
                    <SavedThumb spec={r} alliance={settings.alliance} />
                  ) : (
                    <span className="ds-robot-card-thumb">{preview2d(r, 88)}</span>
                  )
                }
                // a pick loads it into Build below, whose first fields are its name and team
                onPick={() => applySpec({ ...r })}
                onDelete={() => deleteSavedRobot(i)}
              />
            ))}
          </div>
        </div>
      )}
    </>
  );
  const importRow = (
    <>
      {/* IMPORTED ROBOTS: here wherever the importer is open, because it is where an import
          starts. Empty, it is the "Import a robot" card alone. */}
      {importerOn && !standardOnly && (
        <ImportedRow
          view={library}
          activeId={importedEntry?.id ?? importedId}
          // the card that answers for the active robot IS it: picking it again changes nothing,
          // and applying an out-of-date copy's spec would put the old version back on the account
          onPick={(e) => {
            if (answersFor(e, importedId)) return;
            editingSaved.delete(settings.game);
            applySpec({ ...e.spec });
          }}
          onDelete={importActions.requestDelete}
          onImport={() => onImport?.()}
          onDropFiles={(files) => {
            handOffFiles(files);
            onImport?.();
          }}
        />
      )}
    </>
  );
  const presetRow = (
    <>
      <div className="ds-field">
        <span className="cap">Presets</span>
        {/* ONE ROW that scrolls sideways (owner, 2026-09-23), so every preset card is the
            same width and, sharing the row, the same height. Focusable so the arrow keys
            scroll it. */}
        <div className="ds-opts robots strip" role="group" aria-label="Presets" tabIndex={0}>
          {presets.map((p, i) => (
            <RobotCard
              key={p.name}
              spec={p}
              game={settings.game}
              on={!spec.imported && presetMatches(spec, p)}
              // `real` badges a documented, real-world robot. Marking the CARDS rather than
              // ruling a line between the two groups is what survives `.ds-opts` being an
              // auto-fill grid: a divider "after the fourth card" lands mid-row the moment
              // the grid reflows to three or five columns, but a per-card mark never lies.
              real={i < realPresets}
              // a REAL team's number and name are who built it. A demo's `teamName` is a
              // tagline ("Dumper · sweeps both ends, shifts to push") that the build line
              // under it already says, so it is not printed.
              team={p.teamNumber ? teamLine(p) : undefined}
              onPick={() => {
                // copy the BUILD only — keep the player's own name/team/number.
                // applySpec swaps assists to the preset's drivetrain slot (so the
                // Cypher swerve preset loads field-centric, the rest robot-centric).
                editingSaved.delete(settings.game);
                applySpec({
                  ...p,
                  name: spec.name,
                  teamName: spec.teamName,
                  teamNumber: spec.teamNumber,
                });
              }}
            />
          ))}
        </div>
      </div>
    </>
  );
  const importedPanel = (
    <ImportedPanel
      spec={spec}
      entry={importedEntry}
      loaded={library.entries !== null}
      stale={importedStale}
      error={importActions.error}
      onEdit={() => importedEntry && onImport?.(importedEntry.id)}
      onIdentity={(next) => importedEntry && importActions.rename(importedEntry, next)}
      onDuplicate={() => importedEntry && importActions.duplicate(importedEntry)}
      onExport={() => importedEntry && importActions.exportIt(importedEntry)}
      onDelete={() => importedEntry && importActions.requestDelete(importedEntry)}
      onImportFile={() => onImport?.()}
    />
  );
  const teamFields = (
    <>
      <label className="ds-field">
        <span className="cap">Team name</span>
        <input
          className="ds-input"
          type="text"
          maxLength={48}
          value={spec.teamName}
          onChange={(e) => setSpec({ teamName: e.target.value })}
        />
      </label>
      <label className="ds-field narrow">
        <span className="cap">Team #</span>
        <input
          className="ds-input"
          type="number"
          min={0}
          max={99999}
          value={spec.teamNumber || ''}
          onChange={(e) =>
            setSpec({ teamNumber: Math.max(0, Math.round(Number(e.target.value) || 0)) })
          }
        />
      </label>
    </>
  );
  const drivetrainRows = (
    <>
      <h3 className="ds-subh">Drivetrain</h3>
      <div className="ds-opts five">
        {(Object.keys(DRIVETRAIN_LABELS) as DrivetrainType[]).map((d) => (
          <button
            key={d}
            aria-pressed={spec.drivetrain === d}
            className={`ds-opt mini ${spec.drivetrain === d ? 'on' : ''}`}
            onClick={() => setSpec({ drivetrain: d })}
          >
            <span className="ot">{DRIVETRAIN_LABELS[d]}</span>
          </button>
        ))}
      </div>
      <div className="ds-fields">
        <DialField
          label={isButterfly ? 'Mecanum RPM' : 'Drive RPM'}
          value={spec.driveRpm}
          range={{ min: minRpm, max: maxRpm, step: spec.sandbox ? 1 : 5 }}
          unit="rpm"
          spoken="rpm"
          show={spec.driveRpm}
          typed={!!spec.sandbox}
          onChange={(driveRpm) => setSpec({ driveRpm })}
        />
        {isButterfly && (
          <DialField
            label="Traction RPM"
            value={tankRpmValue}
            range={{ min: minTankRpm, max: maxTankRpm, step: spec.sandbox ? 1 : 5 }}
            unit="rpm"
            spoken="rpm"
            show={tankRpmValue}
            typed={!!spec.sandbox}
            onChange={(tankRpm) => setSpec({ tankRpm })}
          />
        )}
        <SandboxWheelRow spec={spec} setSpec={setSpec} />
      </div>
      <OptRow<'brake' | 'coast'>
        label={ZERO_POWER_LABEL}
        value={zeroPowerOf(spec)}
        cols="two"
        options={ZERO_POWER_CHOICES}
        // brake is stored as no field at all (`coerceSpec`), so a brake spec stays the bytes it was
        onPick={(z) => setSpec({ zeroPower: z === 'coast' ? 'coast' : undefined })}
      />
    </>
  );
  /** the game's mechanism blocks: all of them, or the one a phone's tab shows */
  const mechRows = (part?: BuilderPart) => (
    <>
      {Builder ? (
        <Builder
          spec={spec}
          onChange={setSpec}
          game={settings.game}
          alliance={settings.alliance}
          startIndex={settings.startIndex}
          startPose={settings.startPose}
          part={part}
        />
      ) : (
        <BuiltinMechRows spec={spec} setSpec={setSpec} game={settings.game} part={part} />
      )}
    </>
  );
  const driveRows = (
    <>
      {spec.drivetrain === 'tank' && (
        <OptRow<GameSettings['tankControlMode']>
          label="Tank sticks"
          value={settings.tankControlMode}
          cols="two"
          mini
          onPick={(tankControlMode) => set({ tankControlMode })}
          options={[
            // NO SUB-LINES, and no key names. Both of these said their own label back
            // ("One stick each · Drive on one, turn on the other"), and a key name is a
            // claim that goes stale the moment somebody opens Controls — the same reason
            // the tutorial's hints are functions of the bindings rather than strings.
            { v: 'normal', t: 'One stick each' },
            { v: 'traditional', t: 'One side each' },
          ]}
        />
      )}
    </>
  );
  const parkRows = (
    <>
      <label className="ds-field">
        <span className="cap">
          Park speed cap <span className="val">{settings.parkSpeedPct}%</span>
        </span>
        <input
          className="ds-range"
          type="range"
          min={0}
          max={100}
          step={5}
          value={settings.parkSpeedPct}
          aria-valuetext={`${settings.parkSpeedPct} percent`}
          style={rangeFill(settings.parkSpeedPct, 0, 100)}
          onChange={(e) => set({ parkSpeedPct: Number(e.target.value) })}
        />
      </label>
      {DrivingRows && (
        <DrivingRows
          spec={spec}
          onChange={setSpec}
          game={settings.game}
          alliance={settings.alliance}
          startIndex={settings.startIndex}
          startPose={settings.startPose}
        />
      )}
    </>
  );

  // A PHONE'S BUILDER: the same rows, a tab at a time beside the robot (`PhoneBuilder.tsx`)
  if (phone) {
    const driving = (
      <>
        <h3 className="ds-subh">Driving</h3>
        {driveRows}
        {parkRows}
      </>
    );
    const look = (
      <div className="ds-fields">
        <CosmeticsRows spec={spec} onPick={setSpec} />
      </div>
    );
    const presetsTab = (
      <>
        {notice && (
          <p className="ds-hint" role="status">
            {notice}
          </p>
        )}
        {savedRow}
        {presetRow}
      </>
    );
    // an imported robot's name and team are in its own panel; importing starts here for every robot
    const teamTab = (
      <>
        {!spec.imported && (
          <>
            <div className="ds-fields">{teamFields}</div>
            <RobotKindRow spec={spec} game={settings.game} setSpec={setSpec} />
          </>
        )}
        {importRow}
      </>
    );
    return (
      <>
        <PhoneBuilder
          settings={settings}
          onBack={phone.onBack}
          onDrive={phone.onDrive}
          onName={spec.imported ? undefined : (name) => setSpec({ name })}
          save={spec.imported ? undefined : { saved: alreadySaved, blocked: saveBlocked, onNew: saveCurrentRobot, onChanges: editIdx >= 0 ? saveChanges : undefined }}
          tabs={
            spec.imported
              ? [
                  { id: 'presets', label: 'Presets', body: presetsTab },
                  { id: 'robot', label: 'Robot', body: <>{importedPanel}{stats}{driving}</> },
                  { id: 'look', label: 'Look', body: look },
                  { id: 'team', label: 'Team', body: teamTab },
                ]
              : [
                  { id: 'presets', label: 'Presets', body: presetsTab },
                  { id: 'drive', label: 'Drive', body: <>{drivetrainRows}{driving}</> },
                  {
                    id: 'frame',
                    label: 'Frame',
                    body: (
                      <>
                        {mechRows('frame')}
                        {stats}
                        <SandboxTuneRows spec={spec} game={settings.game} setSpec={setSpec} />
                      </>
                    ),
                  },
                  { id: 'intake', label: 'Intake', body: mechRows('intake') },
                  { id: 'shooter', label: 'Shooter', body: mechRows('shooter') },
                  { id: 'look', label: 'Look', body: look },
                  { id: 'team', label: 'Team', body: teamTab },
                ]
          }
        />
        {importActions.dialogs}
      </>
    );
  }

  return (
    <>
      {/* the page heading is owned by the Configure host */}
      <div className="ds-robot">
        {/* ---------- robot hero ----------
            PINNED AT THE TOP from 1100px up (owner, 2026-09-22), and ONE card at every width: the
            picture, who the robot is, what it is built from, and how it drives. It was a strip of
            nine one-line chips wrapped inside the sprite's 96px, which scrolled in both directions
            between 1100 and 1280 and clipped its top chip; and under 1100 it was a 509px card, 690px
            on a phone. The chips said the build's words and its numbers in one wall. They are two
            things now: the WORDS are one line of tags under the team (`BuildLine`, the same line every robot
            card prints) and the NUMBERS are a fixed grid, so no stat can widen the card. The layout
            follows the CARD's width, not the viewport's — see `.ds-hero` in shell.css. */}
        <div className="ds-hero">
          <div className="ds-hero-in">
            <div className="ds-hero-view">
              {/* NO CAPTION: the dimension line is small type under a picture, and the size is
                  already a stat. */}
              {spec.imported ? (
                // AN IMPORTED ROBOT IS ITS OWN PICTURE: the 3/4 render baked when it was saved (no
                // WebGL on entry), else its footprint when this device does not have the model.
                importedThumb ? (
                  <img className="ds-import-hero-img" src={importedThumb} alt="" />
                ) : (
                  <FootprintSvg imported={spec.imported} drivetrain={spec.drivetrain} size={150} />
                )
              ) : Preview ? (
                // `allow3d`: this is ONE preview on screen and it is the whole point of the
                // screen, so a game with a 3D generator may mount a live scene here. The
                // strategy cards pass no such thing — see `GamePreviewProps`.
                <Preview spec={spec} size={200} alliance={settings.alliance} allow3d caption={false} />
              ) : (
                preview2d(spec, 200)
              )}
            </div>
            <div className="ds-hero-info">
              <div className="ds-hero-name">
                <Marquee text={spec.name || 'Unnamed'} />
                {spec.imported ? <span className="ds-badge">{IMPORT_COPY.badge}</span> : null}
                {spec.sandbox ? <span className="ds-badge">Sandbox</span> : null}
              </div>
              {heroTeam ? (
                <div className="ds-hero-team">
                  <Marquee text={heroTeam} />
                </div>
              ) : null}
              <div className="ds-hero-build">
                <BuildLine spec={spec} game={settings.game} />
              </div>
            </div>
            {/* THE WAY BACK TO PLAY, in the card that stays on screen: the builder is Configure's now,
                and its trail no longer passes through Play. Its own cell (`.ds-hero-play`). */}
            {onPlay && (
              <button className="ds-btn primary small ds-hero-play" onClick={onPlay}>
                Play with this robot
              </button>
            )}
            {stats}
          </div>
        </div>

        {/* ---------- START FROM: the player's own garage, then the presets ----------
            ONE panel, and the garage is in it only when there is something in it. It used to be
            the FIRST section on the page in every state, so a new player's first screen was an
            empty `SAVED ROBOTS 0/3` sitting above the presets that would actually give them a
            robot. Saving moved to where you are when you have finished building — the Build
            panel's header action. */}
        <section className="ds-panel">
          <div className="ds-panel-h">
            {/* A NOTICE FROM THE IMPORTER ("Saved Ironclad.") takes the TITLE's place for a few
                seconds, the Controls screen's pattern: the head keeps its height, nothing moves. */}
            {notice ? (
              <h2 className="ds-panel-title notice" role="status">
                {notice}
                <span className="ds-sr"> Start from</span>
              </h2>
            ) : (
              <h2 className="ds-panel-title">Start from</h2>
            )}
          </div>
          <div className="ds-panel-body stack">
            {savedRow}
            {importRow}
            {presetRow}
          </div>
        </section>

        {/* ---------- builder ----------
            SAVE IS THE PANEL'S ACTION, not a card at the top of the page: you are here when
            you have finished building, and this is the one button on the screen that adds
            something rather than changing something. */}
        {/* AN IMPORTED ROBOT IS EDITED IN THE IMPORTER. Its size, mass and drivetrain come from its
            CAD and its gearing there, so these sliders would rewrite its parametric mirror under it:
            the panel is REPLACED by the import's own facts and actions, not disabled. */}
        {spec.imported ? (
          importedPanel
        ) : (
          <section className="ds-panel">
            <div className="ds-panel-h">
              <h2 className="ds-panel-title">Build</h2>
              {/* THE DISABLED REASON IS SPOKEN, not only hovered: a `title` never reaches a
                  keyboard or a phone. Screen-reader text rather than a visible line, because the
                  reason flips on and off with every edit and a line appearing would move the panel. */}
              {editIdx >= 0 ? (
                // AN EDIT OF A SAVED ROBOT: update it, or keep both (the cap still applies to a copy)
                <div className="ds-actions">
                  <button
                    className="ds-btn small"
                    disabled={!!saveBlocked}
                    title={saveBlocked}
                    aria-describedby={saveBlocked ? 'ds-save-why' : undefined}
                    onClick={saveCurrentRobot}
                  >
                    Save as new
                  </button>
                  <button className="ds-btn primary small" onClick={saveChanges}>
                    Save changes
                  </button>
                </div>
              ) : (
                <button
                  className="ds-btn primary small"
                  disabled={!!saveBlocked}
                  title={saveBlocked}
                  aria-describedby={saveBlocked ? 'ds-save-why' : undefined}
                  onClick={saveCurrentRobot}
                >
                  Save this robot
                </button>
              )}
              {saveBlocked && (
                <span id="ds-save-why" className="ds-sr">
                  {saveBlocked}
                </span>
              )}
            </div>
            <div className="ds-panel-body stack">
              <div className="ds-fields">
                <label className="ds-field">
                  <span className="cap">Robot name</span>
                  <input
                    className="ds-input"
                    type="text"
                    maxLength={24}
                    value={spec.name}
                    onChange={(e) => setSpec({ name: e.target.value })}
                  />
                </label>
                {teamFields}
              </div>

              {!standardOnly && <RobotKindRow spec={spec} game={settings.game} setSpec={setSpec} />}

              {/* ONE SUBSYSTEM PER BLOCK. Each mechanism's picker sits with the sliders that
                  tune THAT mechanism (catapult range/yaw under Catalyst, RPM under Drivetrain,
                  storage under Scoring) instead of the old layout, where every picker came
                  first and every slider was pooled at the bottom — so the catapult sliders sat
                  under the chassis dimensions and read as frame settings.

                  ORDER IS LOAD-BEARING: FRAME (length/width/mass) comes LAST because every
                  block above clamps it — the catalyst and flywheel raise the mass floor, and
                  the drivetrain sets both mass and rpm. Picking
                  a mechanism and watching a slider below re-clamp reads as cause and effect;
                  the reverse reads as the builder fighting you. */}
              {drivetrainRows}
              {/* THE CHROME ABOVE IS EVERY GAME'S, SO IT SITS OUTSIDE THIS TERNARY. A filled
                  `GameModule.Builder` slot replaces only the per-game mechanism blocks below;
                  it used to replace the whole section, and BIOBUZZ lost the identity fields,
                  the drivetrain picker, the RPM sliders and the chassis colour row with it. */}
              {mechRows()}
              <SandboxTuneRows spec={spec} game={settings.game} setSpec={setSpec} />
            </div>
          </section>
        )}

        {/* ---------- LOOK ----------
            ITS OWN PANEL, IN EVERY SEASON. The four rows used to render as `.ds-field wide`
            children of the Frame row, so "what colour is it" was laid out as though it were a
            chassis dimension — and BIOBUZZ put them somewhere else again, because its module
            `Builder` owns the frame and the host appended them after it. One place now. */}
        <section className="ds-panel">
          <div className="ds-panel-h">
            <h2 className="ds-panel-title">Look</h2>
          </div>
          <div className="ds-panel-body stack">
            <div className="ds-fields">
              <CosmeticsRows spec={spec} onPick={setSpec} />
            </div>
          </div>
        </section>

        {/* ---------- DRIVING ----------
            Drive style, tank sticks, the assists and park were four `.ds-sec`s of one or two
            controls each, at the bottom of the longest page in the app. They are one panel:
            every one of them is a fact about how the robot answers the sticks, and all four
            ride `spec.assists` / `GameSettings`, so they save with the build. */}
        <section className="ds-panel">
          <div className="ds-panel-h">
            <h2 className="ds-panel-title">Driving</h2>
          </div>
          <div className="ds-panel-body stack">
            <OptRow<boolean>
              label="Drive style"
              value={settings.assists.fieldCentric}
              cols="two"
              // neither side carries a sub-line any more, so these are chip-height tiles —
              // `ToggleRow`'s rule, for the same reason: two 62px slabs for one pick is a lot
              // of screen for nothing to sit in.
              mini
              onPick={(fieldCentric) => setAssist({ fieldCentric })}
              options={[
                { v: false, t: 'Robot-centric' },
                { v: true, t: 'Field-centric' },
              ]}
            />
            {driveRows}
            {/* AIM ASSIST IS NOT OFFERED — it is always on, in all three games. The flag and
                the sims' manual-aim paths both still exist (`coerceAssists` forces the stored
                value true), so putting the toggle back is one more row here. */}
            <ToggleRow
              label="Auto intake"
              value={settings.assists.autoIntake}
              onPick={(autoIntake) => setAssist({ autoIntake })}
            />
            {mod.offersAutoFire !== false && (
              <ToggleRow
                label="Auto fire"
                value={settings.assists.autoFire}
                onPick={(autoFire) => setAssist({ autoFire })}
              />
            )}
            {parkRows}
          </div>
        </section>
        {importActions.dialogs}
      </div>
    </>
  );
}

/**
 * THE BUILDS PLAY'S STRIP KEEPS, per game, for this page load: the last unsaved edit and the last
 * preset build driven. Each holds its card once it has one, so picking a saved robot or an import
 * neither loses the build nor moves the row under the cursor (the build on used to be a card only
 * while it was on, and picking another took it out: the row slid 332 px left and an unsaved build
 * was gone). Two slots, so "New robot" (a preset's build) never replaces an edit.
 */
const keptEdits = new Map<string, RobotSpec>();
const keptPresets = new Map<string, RobotSpec>();

/**
 * WHICH SAVED ROBOT IS BEING EDITED, per game, for this page load: the slot whose robot was last the
 * one on (picked here or on Play's strip), forgotten when a preset, an import or New robot is picked.
 * Save then UPDATES that slot ("Save changes", with "Save as new" beside it); it used to add a copy
 * every time, which with three saved robots (`MAX_SAVED_ROBOTS`) meant an edit could not be saved at
 * all (a user-perspective audit, 2026-11-01).
 */
const editingSaved = new Map<string, number>();

/**
 * "NEW ROBOT": the first preset's build under the player's own name, then the builder. A BUTTON in
 * Play's robot panel head (owner, 2026-11-01: "i should NOT have to scroll an extreme amount in thr
 * play menu to get to 'new robot'"): it was the strip's LAST card, after every saved robot, import
 * and preset, 1,500–7,100 px of sideways scroll away; as the first card it pushed the robot being
 * driven off a phone's panel. The build it replaces keeps its card in the strip (`keptEdits`).
 */
export function startNewRobot(settings: GameSettings, onChange: (s: GameSettings) => void, onEdit: () => void): void {
  const next = presetBuildFor(settings);
  editingSaved.delete(settings.game);
  if (next) onChange({ ...settings, spec: next, assists: coerceAssists(next.assists, PLAYER_ASSISTS) });
  onEdit();
}

/** the game's first preset's build under a name and team: the player's own (what "New robot" starts
 *  from), or a fresh player's when the robot they had was just deleted */
function presetBuildFor(settings: GameSettings, who: RobotSpec = settings.spec): RobotSpec | null {
  const mod = moduleFor(settings.game);
  const p = (mod.presets ? mod.presets.list : settings.game === 'decode' ? ROBOT_PRESETS : CHAIN_PRESETS)[0];
  return p ? coercePlayerSpec({ ...p, name: who.name, teamName: who.teamName, teamNumber: who.teamNumber }, undefined, settings.game) : null;
}

/**
 * THE PLAY PAGE'S ROBOT PICKER: ONE row that scrolls sideways (owner, 2026-10-18): the unsaved build,
 * the last preset build driven, the saved robots and this device's imports, each the builder's own
 * `RobotCard`. PRESETS ARE NOT LISTED (owner, 2026-11-01): with them the row was up to 24 cards;
 * they are the builder's "Start from". Picking a card is the builder's own pick (the same `applySpec`
 * and the same match rules); picking the card that is ALREADY on opens the robot page, and the panel's
 * Edit button says so.
 *
 * ⚠️ ONE EDIT (owner, 2026-11-06: "kinda weird to have the pencil on each robot be robot name edit
 * but also have a separate edit button to go into the actual edit menu"). A card PICKS; Edit (the
 * panel head) and a second click on the card that is on open the robot page for it, an import
 * included, where the name, team name and team number are fields beside everything else about the
 * robot (Build, or the Imported robot panel). The cards carried a ✎ that renamed in a dialog.
 */
export function RobotStrip({
  settings,
  onChange,
  onEdit,
  names,
}: {
  settings: GameSettings;
  onChange: (s: GameSettings) => void;
  /** open the robot page on the active robot */
  onEdit: () => void;
  /** a phone's Play: the same robots by NAME, in one picker (the 3D scene is the picture) */
  names?: boolean;
}) {
  const spec = settings.spec;
  const applySpec = (raw: RobotSpec) => {
    const next = coercePlayerSpec(raw, undefined, settings.game);
    onChange({ ...settings, spec: next, assists: coerceAssists(next.assists, PLAYER_ASSISTS) });
  };
  const mod = moduleFor(settings.game);
  const isDecode = settings.game === 'decode';
  const Preview = mod.Preview;
  const SavedThumb = mod.savedThumb;
  const preview2d = (s: RobotSpec, size: number) =>
    Preview ? (
      <Preview spec={s} size={size} alliance={settings.alliance} caption={false} />
    ) : isDecode ? (
      <RobotPreview spec={s} size={size} caption={false} />
    ) : (
      <ChainRobotPreview spec={s} size={size} caption={false} />
    );
  const thumbOf = (s: RobotSpec) =>
    SavedThumb ? <SavedThumb spec={s} alliance={settings.alliance} onStage /> : <span className="ds-robot-card-thumb">{preview2d(s, 88)}</span>;
  const presets = mod.presets ? mod.presets.list : isDecode ? ROBOT_PRESETS : CHAIN_PRESETS;
  const presetMatches = mod.presets ? mod.presets.matches : isDecode ? specMatches : chainSpecMatches;
  const importerOn = importerEnabled();
  const library = useLibrary(settings.game, importerOn);
  const importedId = spec.imported?.id ?? null;
  const entries = library.entries ?? [];
  const savedOn = settings.savedRobots.map((r) => !spec.imported && sameRobot(spec, r));
  const importOn = entries.map((e) => answersFor(e, importedId));
  // the build on now when it is neither a saved robot nor an import: a preset's build or an edit
  const loose = !spec.imported && !savedOn.includes(true) && !importOn.includes(true);
  if (loose) (presets.some((p) => presetMatches(spec, p)) ? keptPresets : keptEdits).set(settings.game, spec);
  /** a slot's build, unless it has since been saved (it is that saved card now) */
  const slot = (kept: Map<string, RobotSpec>): RobotSpec | null => {
    const b = kept.get(settings.game);
    if (b && settings.savedRobots.some((r) => sameRobot(b, r))) kept.delete(settings.game);
    return kept.get(settings.game) ?? null;
  };
  const preset = slot(keptPresets);
  // an edit the strip's own match calls the preset build is that card (the default robot is one)
  const edit = slot(keptEdits);
  const unsaved = edit && !(preset && sameRobot(edit, preset)) ? edit : null;
  // ON IS THE BUILD ITSELF: the slot just filled holds this very object, the other an older one
  const unsavedOn = loose && unsaved === spec;
  const presetBuildOn = loose && !unsavedOn && !!preset && (preset === spec || sameRobot(spec, preset));
  /** a card's pick: the one already on opens the robot page (Edit's), any other becomes the robot */
  const pick = (on: boolean, apply: () => void) => (on ? onEdit() : apply());
  // A PLAIN WHEEL SCROLLS THE ROW (owner, 2026-10-24: not only Shift+wheel). Native and non-passive:
  // React's wheel listener is passive, so it cannot stop the page scrolling too.
  const stripRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = stripRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || el.scrollWidth <= el.clientWidth) return;
      el.scrollLeft += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      e.preventDefault();
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);
  const applyUnsaved = (): void => {
    if (unsaved) applySpec({ ...unsaved });
  };
  const applyPreset = (): void => {
    if (!preset) return;
    editingSaved.delete(settings.game);
    applySpec({ ...preset });
  };
  const applySaved = (i: number): void => {
    editingSaved.set(settings.game, i);
    applySpec({ ...settings.savedRobots[i] });
  };
  const applyImport = (i: number): void => {
    editingSaved.delete(settings.game);
    applySpec({ ...entries[i].spec });
  };
  if (names) {
    const list = [
      ...(unsaved ? [{ label: `${unsaved.name} (unsaved)`, on: unsavedOn, apply: applyUnsaved }] : []),
      ...(preset ? [{ label: `${preset.name} (preset)`, on: presetBuildOn, apply: applyPreset }] : []),
      ...settings.savedRobots.map((r, i) => ({ label: r.name, on: savedOn[i], apply: () => applySaved(i) })),
      ...entries.map((e, i) => ({ label: `${e.spec.name} (imported)`, on: importOn[i], apply: () => applyImport(i) })),
    ];
    return (
      <PhonePick
        label="Robot"
        shown={spec.name}
        value={String(list.findIndex((r) => r.on))}
        options={list.map((r, i) => ({ value: String(i), label: r.label }))}
        onChange={(v) => list[Number(v)]?.apply()}
      />
    );
  }
  return (
    <div ref={stripRef} className="ds-opts robots strip" role="group" aria-label="Robots" tabIndex={0}>
      {unsaved && (
        <RobotCard
          spec={unsaved}
          game={settings.game}
          on={unsavedOn}
          unsaved
          team={teamLine(unsaved)}
          thumb={thumbOf(unsaved)}
          onPick={() => pick(unsavedOn, applyUnsaved)}
        />
      )}
      {/* the preset build last driven, unedited (the builder's Start from has every preset). It is
          NOT a saved robot, so it says so: unbadged it read as a fourth saved robot beside the
          builder's "Your robots 3/3" (owner, 2026-11-04). "Preset", not "Unsaved": that word is for a
          build the player made and never saved */}
      {preset && (
        <RobotCard
          spec={preset}
          game={settings.game}
          on={presetBuildOn}
          preset
          team={teamLine(preset)}
          thumb={thumbOf(preset)}
          onPick={() =>
            pick(presetBuildOn, applyPreset)
          }
        />
      )}
      {settings.savedRobots.map((r, i) => (
        <RobotCard
          key={`s${i}`}
          spec={r}
          game={settings.game}
          on={savedOn[i]}
          team={teamLine(r)}
          thumb={thumbOf(r)}
          onPick={() =>
            pick(savedOn[i], () => applySaved(i))
          }
        />
      ))}
      {entries.map((e, i) => (
        <RobotCard
          key={e.id}
          spec={e.spec}
          game={e.game}
          on={importOn[i]}
          imported
          team={teamLine(e.spec)}
          thumb={
            <span className="ds-robot-card-thumb">
              {library.thumbs[e.id] ? (
                <img className="ds-import-thumb" src={library.thumbs[e.id]} alt="" />
              ) : e.spec.imported ? (
                <FootprintSvg imported={e.spec.imported} drivetrain={e.spec.drivetrain} size={88} />
              ) : null}
            </span>
          }
          onPick={() =>
            pick(importOn[i], () => applyImport(i))
          }
        />
      ))}
    </div>
  );
}
