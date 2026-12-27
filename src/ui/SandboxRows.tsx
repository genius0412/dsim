import type { ReactNode } from 'react';
import type { GameId, RobotSpec, SandboxHood, SandboxShot, SandboxSpec, SandboxTuning, SandboxTurret } from '../types';
import { WHEEL_DIAMETER_MM } from '../config';
import { SANDBOX_SHOTS, SANDBOX_TURRET_SPAN, sandboxHoodTravel } from '../sim/sandbox';
import { SANDBOX_LIMITS } from '../sim/sandboxLimits';
import { TunePanel } from '../robotImport/ui/TunePanel';
import { driveTuneFields, mechTuneFields } from '../robotImport/ui/tuneFields';
import { SANDBOX_SHOT_LABELS } from './labelData';
import { OptRow } from './OptRow';
import { DialField } from './DialField';
import { keepSandbox, sandboxKeptFor } from './sandboxKept';

/**
 * THE SANDBOX ROBOT'S CONTROLS (`RobotSpec.sandbox`, `src/sim/sandbox.ts`). One switch at the top of the
 * Build panel turns them on; everything else is the same builder, with these rows in the block each one
 * belongs to. A standard robot shows none of them.
 */

type SetSpec = (patch: Partial<RobotSpec>) => void;

export function RobotKindRow({ spec, game, setSpec }: { spec: RobotSpec; game: GameId; setSpec: SetSpec }) {
  return (
    <OptRow<'standard' | 'sandbox'>
      label="Robot type"
      value={spec.sandbox ? 'sandbox' : 'standard'}
      cols="two"
      options={[
        { v: 'standard', t: 'Standard', d: 'Plays every mode, ranked included' },
        { v: 'sandbox', t: 'Sandbox', d: 'More settings, to match your real robot. Practice and custom rooms' },
      ]}
      onPick={(k) => {
        if (k === 'sandbox' && !spec.sandbox) setSpec(sandboxKeptFor(game, spec) ?? { sandbox: { shot: 'backspin' } });
        else if (k === 'standard' && spec.sandbox) {
          keepSandbox(game, spec);
          setSpec({ sandbox: undefined });
        }
      }}
    />
  );
}

const SHOT_BLURBS: Record<SandboxShot, string> = {
  backspin: 'Wheel under the ball, hood over it. The shot floats',
  flat: 'Backspin wheel, with rollers in the hood that take the spin off',
  topspin: 'Wheel over the ball, guide under it. The shot dips',
  deflector: 'The wheel sits in the robot and throws straight up. A plate on top aims it',
};

/** each launcher from the side, shooting right: its wheel, what holds the ball on it, and which way the
 *  ball turns in the air (backspin counter-clockwise, topspin clockwise). The line across a deflector is
 *  the robot's upper deck */
function ShotSketch({ shot }: { shot: SandboxShot }) {
  const wheel = (cx: number, cy: number): ReactNode => (
    <>
      <circle cx={cx} cy={cy} r={8} />
      <circle cx={cx} cy={cy} r={1.5} fill="currentColor" stroke="none" />
    </>
  );
  /** the ball in the air, its spin round it and its flight ahead of it */
  const ball = (cx: number, cy: number, flight: string, spin = 0): ReactNode => {
    const at = (deg: number, r: number): string => `${(cx + r * Math.cos((deg * Math.PI) / 180)).toFixed(1)} ${(cy - r * Math.sin((deg * Math.PI) / 180)).toFixed(1)}`;
    const [from, to] = spin > 0 ? [70, 215] : [215, 70];
    const back = to - 28 * Math.sign(spin);
    return (
      <>
        <circle cx={cx} cy={cy} r={4} fill="currentColor" stroke="none" />
        {spin !== 0 && <path strokeWidth={1.5} d={`M${at(from, 7)} A7 7 0 0 ${spin > 0 ? 0 : 1} ${at(to, 7)} M${at(back, 9.5)} L${at(to, 7)} L${at(back, 4.8)}`} />}
        <path d={flight} />
      </>
    );
  };
  return (
    <svg className="ds-shot-sketch" viewBox="0 0 80 40" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      {shot === 'backspin' && (
        <>
          {wheel(26, 30)}
          <path d="M9 32 A17 17 0 0 1 19 14.5" />
          {ball(38, 12, 'M48 8 L64 3 M58 1.5 L64 3 L60.5 8', 1)}
        </>
      )}
      {shot === 'flat' && (
        <>
          {wheel(28, 30)}
          <path d="M6 34 A22 22 0 0 1 19 10" />
          <circle cx={10.9} cy={26.4} r={2.3} fill="currentColor" stroke="none" />
          <circle cx={13.7} cy={20} r={2.3} fill="currentColor" stroke="none" />
          <circle cx={18.7} cy={15.2} r={2.3} fill="currentColor" stroke="none" />
          {ball(40, 14, 'M48 11 L64 5.5 M58 4 L64 5.5 L60.5 10.5')}
        </>
      )}
      {shot === 'topspin' && (
        <>
          {wheel(17, 14)}
          <path d="M23 38 C23 33 25 30 29 27.5 L35 24" />
          {ball(37, 15, 'M47 11 C55 8 62 11 66 18 M60.5 15.5 L66 18 L67.5 12', -1)}
        </>
      )}
      {shot === 'deflector' && (
        <>
          {wheel(29, 30)}
          <path d="M3 18.5 H10 M22 18.5 H58" />
          <path d="M16 37 V15 M12.5 18.5 L16 15 L19.5 18.5" strokeWidth={1.5} />
          <path d="M8.5 14 L13 2.5" strokeWidth={3} />
          {ball(35, 9.5, 'M44 7 L60 3 M54 1.5 L60 3 L56.5 7.5')}
        </>
      )}
    </svg>
  );
}

/** a whole-degree number */
function Degrees({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return <DialField label={label} value={value} range={{ min, max, step: 1 }} unit="°" spoken="degrees" typed onChange={onChange} />;
}

/** the drive wheel's own size: with the rpm, how fast and how hard the robot drives */
export function SandboxWheelRow({ spec, setSpec }: { spec: RobotSpec; setSpec: SetSpec }) {
  const sb = spec.sandbox;
  if (!sb) return null;
  return (
    <DialField
      label="Drive wheel size"
      value={sb.wheelMm ?? WHEEL_DIAMETER_MM}
      range={SANDBOX_LIMITS.wheelMm}
      unit="mm"
      spoken="millimetres"
      typed
      onChange={(wheelMm) => setSpec({ sandbox: { ...sb, wheelMm } })}
    />
  );
}

/** the travel seen from above: the chassis, nose up, and the sweep the turret can point through */
function TravelDial({ turret }: { turret: SandboxTurret }) {
  // degrees CCW from the nose → a point on the dial (robot-left is screen-left)
  const at = (deg: number, r: number): string => {
    const a = (deg * Math.PI) / 180;
    return `${(48 - Math.sin(a) * r).toFixed(2)} ${(48 - Math.cos(a) * r).toFixed(2)}`;
  };
  const from = turret.face - turret.right;
  const to = turret.face + turret.left;
  const span = to - from;
  const sweep = span <= 0 ? '' : `M48 48 L${at(from, 42)} A42 42 0 ${span > 180 ? 1 : 0} 0 ${at(to, 42)} Z`;
  return (
    <svg className="ds-turret-dial" viewBox="0 0 96 96" role="img" aria-label={`Turret travel ${span} degrees`}>
      <circle cx={48} cy={48} r={42} className="ring" />
      <path d={sweep} className="sweep" />
      <rect x={30} y={30} width={36} height={36} rx={3} className="frame" />
      <path d="M43 36 L48 31 L53 36" className="nose" />
      <path d={`M48 48 L${at(turret.face, 42)}`} className="mid" />
    </svg>
  );
}

const FACES: readonly { deg: number; label: string }[] = [
  { deg: 0, label: 'Front' },
  { deg: 90, label: 'Left' },
  { deg: -90, label: 'Right' },
  { deg: 180, label: 'Back' },
];

/** a turret that turns for ever, or one with a stop at each end of its travel */
export function SandboxTurretRows({ spec, setSpec }: { spec: RobotSpec; setSpec: SetSpec }) {
  const sb = spec.sandbox;
  if (!sb) return null;
  const t = sb.turret;
  const send = (turret: SandboxTurret | undefined): void => setSpec({ sandbox: { ...sb, turret } });
  // one stop dragged past the span takes the travel off the other
  const stop = (side: 'left' | 'right', v: number): void => {
    if (!t) return;
    const other = side === 'left' ? 'right' : 'left';
    send({ ...t, [side]: v, [other]: Math.min(t[other], SANDBOX_TURRET_SPAN - v) });
  };
  return (
    <>
      <OptRow<'free' | 'stops'>
        label="Turret travel"
        value={t ? 'stops' : 'free'}
        cols="two"
        options={[
          { v: 'free', t: 'Continuous', d: 'Turns past 360°' },
          { v: 'stops', t: 'Limited', d: 'Stops at each end' },
        ]}
        onPick={(k) => send(k === 'stops' ? (t ?? { face: 0, left: 90, right: 90 }) : undefined)}
      />
      {t && (
        <div className="ds-turret-travel">
          <TravelDial turret={t} />
          <div className="ds-turret-travel-rows">
            <OptRow<number> label="Middle faces" value={t.face} cols="four" mini options={FACES.map((f) => ({ v: f.deg, t: f.label }))} onPick={(face) => send({ ...t, face })} />
            <div className="ds-fields">
              <Degrees label="Middle" value={t.face} min={-179} max={180} onChange={(face) => send({ ...t, face })} />
              <Degrees label="Left stop" value={t.left} min={0} max={SANDBOX_TURRET_SPAN} onChange={(v) => stop('left', v)} />
              <Degrees label="Right stop" value={t.right} min={0} max={SANDBOX_TURRET_SPAN} onChange={(v) => stop('right', v)} />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/**
 * HOW THE LAUNCHER SPINS THE SHOT, AND ITS HOOD. `travel` is the hood the game gives this launcher when
 * the player has not set one, which is what the dials show until they do. A counter-roller has its own
 * (`SANDBOX_FLAT_HOOD`), whatever the game's is.
 */
export function SandboxShotRows({ spec, setSpec, travel, oneAngle }: { spec: RobotSpec; setSpec: SetSpec; travel: SandboxHood; oneAngle: number }) {
  const sb = spec.sandbox;
  if (!sb) return null;
  const send = (patch: Partial<SandboxSpec>): void => setSpec({ sandbox: { ...sb, ...patch }, hoodDeg: undefined });
  const HOOD = SANDBOX_LIMITS.hood;
  const hood = sandboxHoodTravel(spec) ?? travel;
  const held = !!sb.hood && sb.hood.min === sb.hood.max;
  const plate = sb.shot === 'deflector';
  return (
    <>
      <div className="ds-field">
        <span className="cap">Shot</span>
        <div className="ds-opts card4">
          {SANDBOX_SHOTS.map((s) => (
            <button key={s} className={`ds-opt ${sb.shot === s ? 'on' : ''}`} aria-pressed={sb.shot === s} onClick={() => send({ shot: s })}>
              <ShotSketch shot={s} />
              <span className="ot">{SANDBOX_SHOT_LABELS[s]}</span>
              <span className="od">{SHOT_BLURBS[s]}</span>
            </button>
          ))}
        </div>
      </div>
      <OptRow<'moves' | 'held'>
        label={plate ? 'Deflector plate' : 'Hood'}
        value={held ? 'held' : 'moves'}
        cols="two"
        options={[
          { v: 'moves', t: 'Adjustable', d: 'Sets its angle for the range' },
          { v: 'held', t: 'One angle', d: 'Built at one launch angle' },
        ]}
        onPick={(k) => send({ hood: k === 'held' ? { min: oneAngle, max: oneAngle } : undefined })}
      />
      <div className="ds-fields">
        {held ? (
          <Degrees label="Launch angle" value={hood.min} min={HOOD.min} max={HOOD.max} onChange={(v) => send({ hood: { min: v, max: v } })} />
        ) : (
          <>
            {/* one end pushes the other along, a degree apart: equal is "One angle", its own choice */}
            <Degrees
              label="Lowest launch angle"
              value={hood.min}
              min={HOOD.min}
              max={HOOD.max - 1}
              onChange={(min) => send({ hood: { min, max: Math.max(hood.max, min + 1) } })}
            />
            <Degrees
              label="Highest launch angle"
              value={hood.max}
              min={HOOD.min + 1}
              max={HOOD.max}
              onChange={(max) => send({ hood: { min: Math.min(hood.min, max - 1), max } })}
            />
          </>
        )}
      </div>
    </>
  );
}

/** the numbers a team can measure on its real robot, over the ones the build works out to */
export function SandboxTuneRows({ spec, game, setSpec }: { spec: RobotSpec; game: GameId; setSpec: SetSpec }) {
  const sb = spec.sandbox;
  if (!sb) return null;
  return (
    <TunePanel
      id="ds-sandbox-tune"
      title="Measured numbers"
      hint="Type what you measured. Anything you leave alone is calculated from the build."
      fields={[...driveTuneFields(spec), ...mechTuneFields(game, spec)]}
      tune={sb.tune}
      onTune={(tune: SandboxTuning | undefined) => setSpec({ sandbox: { ...sb, tune } })}
    />
  );
}
