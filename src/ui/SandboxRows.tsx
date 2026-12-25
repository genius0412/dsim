import type { ReactNode } from 'react';
import type { GameId, ImportTuning, RobotSpec, SandboxHood, SandboxShot, SandboxSpec, SandboxTurret } from '../types';
import { SANDBOX_HOOD, SANDBOX_SHOTS, SANDBOX_TURRET_SPAN } from '../sim/sandbox';
import { TunePanel } from '../robotImport/ui/TunePanel';
import { driveTuneFields, mechTuneFields } from '../robotImport/ui/tuneFields';
import { SANDBOX_SHOT_LABELS } from './labelData';
import { OptRow } from './OptRow';
import { rangeFill } from './rangeFill';

/**
 * THE SANDBOX ROBOT'S CONTROLS (`RobotSpec.sandbox`, `src/sim/sandbox.ts`). One switch at the top of the
 * Build panel turns them on; everything else is the same builder, with these rows in the block each one
 * belongs to. A standard robot shows none of them.
 */

type SetSpec = (patch: Partial<RobotSpec>) => void;

/** what a robot had as a sandbox one, per game, so switching to Standard and back loses nothing this visit */
const kept = new Map<GameId, Pick<RobotSpec, 'sandbox' | 'massLb' | 'flywheel'>>();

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
        if (k === 'sandbox' && !spec.sandbox) setSpec(kept.get(game) ?? { sandbox: { shot: 'backspin' } });
        else if (k === 'standard' && spec.sandbox) {
          kept.set(game, { sandbox: spec.sandbox, massLb: spec.massLb, flywheel: spec.flywheel });
          setSpec({ sandbox: undefined });
        }
      }}
    />
  );
}

const SHOT_BLURBS: Record<SandboxShot, string> = {
  backspin: 'Wheel under the ball, hood over it',
  flat: 'Wheels on both sides, almost no spin',
  topspin: 'Wheel over the ball. The shot dips',
  deflector: 'Launches up into a plate that turns it',
};

/** each launcher from the side: its wheels, its hood or plate, and the way the ball leaves */
function ShotSketch({ shot }: { shot: SandboxShot }) {
  const wheel = (cx: number, cy: number, r = 7): ReactNode => (
    <>
      <circle cx={cx} cy={cy} r={r} />
      <circle cx={cx} cy={cy} r={1.5} fill="currentColor" stroke="none" />
    </>
  );
  const ball = (cx: number, cy: number): ReactNode => <circle cx={cx} cy={cy} r={5} fill="currentColor" stroke="none" />;
  return (
    <svg className="ds-shot-sketch" viewBox="0 0 80 40" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      {shot === 'backspin' && (
        <>
          {wheel(24, 29)}
          <path d="M8 26 A17 17 0 0 1 26 11" />
          {ball(33, 17)}
          <path d="M43 14 L62 7 M56 6 L62 7 L59 12" />
        </>
      )}
      {shot === 'flat' && (
        <>
          {wheel(22, 11)}
          {wheel(30, 31)}
          {ball(27, 21)}
          <path d="M42 17 L62 10 M56 9 L62 10 L59 15" />
        </>
      )}
      {shot === 'topspin' && (
        <>
          {wheel(24, 11)}
          <path d="M8 16 A18 18 0 0 0 28 32" />
          {ball(34, 23)}
          <path d="M44 20 C52 14 60 14 66 22 M60 20 L66 22 L67 16" />
        </>
      )}
      {shot === 'deflector' && (
        <>
          {wheel(15, 32, 6)}
          {wheel(37, 32, 6)}
          {ball(26, 25)}
          <path d="M26 16 L26 13" />
          <path d="M16 13 L36 3" strokeWidth={3} />
          <path d="M42 11 L63 9 M57 6 L63 9 L58 13" />
        </>
      )}
    </svg>
  );
}

/** a caption, its value and a slider over a whole-degree range */
function Degrees({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <label className="ds-field">
      <span className="cap">
        {label} <span className="val">{value}°</span>
      </span>
      <input
        className="ds-range"
        type="range"
        min={min}
        max={max}
        step={1}
        value={value}
        aria-valuetext={`${value} degrees`}
        style={rangeFill(value, min, max)}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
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
 * the player has not set one, which is what the sliders show until they do.
 */
export function SandboxShotRows({ spec, setSpec, travel, oneAngle }: { spec: RobotSpec; setSpec: SetSpec; travel: SandboxHood; oneAngle: number }) {
  const sb = spec.sandbox;
  if (!sb) return null;
  const send = (patch: Partial<SandboxSpec>): void => setSpec({ sandbox: { ...sb, ...patch }, hoodDeg: undefined });
  const hood = sb.hood ?? travel;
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
          <Degrees label="Launch angle" value={hood.min} min={SANDBOX_HOOD.min} max={SANDBOX_HOOD.max} onChange={(v) => send({ hood: { min: v, max: v } })} />
        ) : (
          <>
            {/* one end pushes the other along, a degree apart: equal is "One angle", its own choice */}
            <Degrees
              label="Lowest launch angle"
              value={hood.min}
              min={SANDBOX_HOOD.min}
              max={SANDBOX_HOOD.max - 1}
              onChange={(min) => send({ hood: { min, max: Math.max(hood.max, min + 1) } })}
            />
            <Degrees
              label="Highest launch angle"
              value={hood.max}
              min={SANDBOX_HOOD.min + 1}
              max={SANDBOX_HOOD.max}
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
      onTune={(tune: ImportTuning | undefined) => setSpec({ sandbox: { ...sb, tune } })}
    />
  );
}
