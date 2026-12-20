import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { GameId } from '../../types';
import type { HoodSetup, JointAxis, MotionDrive, MotionGroup, MotionPart, MotionRole } from '../types';
import { HINGE_ROLES, JOINT_DEFAULT_AMOUNT, JOINT_ROLES, MOTION_DRIVES, SPIN_ROLES } from '../types';
import { COPY } from './copy';
import { motionNames } from './editorModel';
import { addKinds, editMotion, motionSections, rideCarriers, SHOOTS, shootsKey, shotShown, removeMotionRow, type MotionSection } from './motionList';
import { NumberField } from './NumberField';

/** what a click in the preview does while a row is being picked: add its parts, name its axle, or name a
 *  ramp's or fold's hinge pin */
export type PickTarget = 'bodies' | 'axis' | 'pivot';

/** a launcher's shot entry: a turret row's (its index) or the fixed launcher's (`'fixed'`) */
export type ShotKey = number | 'fixed';

/** the roles a part can be geared to another part's motion */
const LINKABLE: readonly MotionRole[] = ['roller', 'flywheel', 'spin', 'swing', 'slide'];

/**
 * THE MOVING PARTS STEP (`docs/area/robot-import.md`, "Moving parts" and "Editing moving parts by hand"): what
 * turns, folds or slides in a match, grouped Drive · Intake · Launcher · Other (`motionSections`), with a Shot
 * entry for each launcher. Selecting a row runs that part alone in the preview with its axle or hinge drawn, and
 * a click in the preview adds or takes out its parts (for a wheel, roller or flywheel, everything on its axle);
 * its settings open under it. Hovering a row shows its parts. Every group folds from its header; Drive starts
 * folded. A part clicked in the preview opens its row (a turret: its Shot). Each group adds its own kinds (`AddMenu`);
 * a ramp on a build without a ramp intake makes the intake one, in the same edit (`addMotionRow`). The logic is
 * in `motionList.ts`: this draws it and calls it.
 */
export function MotionPanel({
  game,
  groups,
  parts,
  active,
  target,
  playing,
  onHover,
  onActive,
  onChange,
  onAdd,
  onRefind,
  finding,
  onPlay,
  countOf,
  hood,
  onHood,
  shots,
  shot,
  onShotOpen,
  onShot,
  onFlip,
  reduced,
  pose,
  onPose,
  hidden,
  hideMode,
  onHideMode,
  onShowAll,
}: {
  game: GameId;
  /** the hood that tilts with the shot (`HoodSetup`), and taking it out */
  hood?: HoodSetup;
  onHood: (next: HoodSetup | undefined) => void;
  /** how many CAD solids `bodies` are (`SolidIndex.count`); null: not known */
  countOf: (bodies: readonly number[]) => number | null;
  groups: readonly MotionGroup[];
  /** the moving parts as measured (`MotionPart.group` names the row) */
  parts: readonly MotionPart[];
  /** the selected row, or null, and what a click in the preview does for it */
  active: number | null;
  target: PickTarget;
  playing: boolean;
  /** a row under the pointer (null: none), shown in the preview while nothing is selected */
  onHover: (i: number | null) => void;
  onActive: (i: number | null, target?: PickTarget) => void;
  onChange: (next: MotionGroup[]) => void;
  /** add a row of `role` (`addMotionRow`): true when that also made the intake a ramp */
  onAdd: (role: MotionRole) => boolean;
  /** look again for every moving part, keeping the rows the player has edited */
  onRefind: () => void;
  /** the search is running (in the measure worker): its rows land when it ends */
  finding: boolean;
  onPlay: (on: boolean) => void;
  /** each launcher's shot at rest, degrees counter-clockwise from the front; the fixed launcher's first when there is one */
  shots: { key: ShotKey; deg: number }[];
  /** the open Shot entry, or null */
  shot: ShotKey | null;
  onShotOpen: (key: ShotKey | null) => void;
  /** turn a shot to `deg` from the front */
  onShot: (key: ShotKey, deg: number) => void;
  /** turn a shot 180° */
  onFlip: (key: ShotKey) => void;
  /** how many parts are hidden in the preview (so a part behind them can be clicked), and a click hiding one */
  hidden: number;
  hideMode: boolean;
  onHideMode: (on: boolean) => void;
  onShowAll: () => void;
  /** prefers-reduced-motion: the selected part does not loop; its two end poses are shown on demand */
  reduced: boolean;
  pose: 'start' | 'end';
  onPose: (pose: 'start' | 'end') => void;
}) {
  const [hoodOpen, setHoodOpen] = useState(false);
  // the folded groups: Drive starts folded, four wheels are rarely what is being edited
  const [closed, setClosed] = useState<ReadonlySet<MotionSection>>(() => new Set<MotionSection>(['drive']));
  // the open row's Hide parts (one row is open at a time): where focus goes when Show all disables itself
  const hideBtn = useRef<HTMLButtonElement>(null);
  // what opens from outside (a part clicked in the preview, Add) is scrolled into view
  useEffect(() => {
    const id = shot !== null ? `ri-mv-s${shot}` : active !== null ? `ri-mv-r${active}` : null;
    if (!id) return;
    const raf = requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: 'nearest' }));
    return () => cancelAnimationFrame(raf);
  }, [active, shot]);
  /** what the last Add changed besides the rows (the intake made a ramp), said until the next change */
  const [note, setNote] = useState<string | null>(null);
  // the measured part for each group (a group with no parts, or none it could fit, has none)
  const measured = new Map(parts.map((p) => [p.group, p]));
  const names = motionNames(groups);
  const change = (next: MotionGroup[]): void => {
    setNote(null);
    onChange(next);
  };
  // an edit is the player's: the row is no longer "found" (`editRow`)
  const set = (i: number, patch: Partial<MotionGroup>): void => change(editMotion(groups, i, patch));
  const remove = (i: number): void => {
    onActive(null);
    onHover(null);
    change(removeMotionRow(groups, i));
  };
  const add = (role: MotionRole): void => {
    onShotOpen(null);
    const ramp = onAdd(role);
    setNote(ramp ? COPY.motionRampIntake : null);
    onActive(groups.length, 'bodies');
  };
  const anyParts = groups.some((g) => g.bodies.length);
  const sections = motionSections(groups, shots.some((s) => s.key === 'fixed'));
  const turretRows = groups.filter((g) => g.role === 'turret').length;
  const shotOf = (key: ShotKey): number => shots.find((s) => s.key === key)?.deg ?? 0;
  const sideName = (deg: number): string => {
    const k = shootsKey(deg);
    return k ? COPY.motionSides[k] : COPY.motionDeg(shotShown(deg));
  };

  const rowEntry = (i: number): ReactNode => {
    const g = groups[i];
    const p = measured.get(i);
    const on = active === i;
    const spin = SPIN_ROLES.includes(g.role);
    const hinge = HINGE_ROLES.includes(g.role);
    const joint = JOINT_ROLES.includes(g.role) ? (g.role as 'spin' | 'swing' | 'slide') : null;
    const filePose = g.filePose ?? 'deployed';
    const geared = groups.map((_, j) => j).filter((j) => j !== i && LINKABLE.includes(groups[j].role));
    const carriers = g.role === 'wheel' ? [] : rideCarriers(groups, i);
    const axis: JointAxis = g.axis ?? (joint === 'swing' ? 'left' : joint === 'slide' ? 'up' : 'part');
    const summary = g.bodies.length ? COPY.motionSummary(g.role, countOf(g.bodies), p, !!g.found) : COPY.motionEmpty;
    const ends = reduced && !!p && (hinge || joint === 'swing' || joint === 'slide');
    return (
      <li key={`r${i}`} id={`ri-mv-r${i}`} className={on ? 'on' : undefined} onMouseEnter={() => onHover(i)}>
        <button
          type="button"
          className="ds-import-moving-row"
          aria-expanded={on}
          onClick={() => {
            onShotOpen(null);
            onActive(on ? null : i, 'bodies');
          }}
        >
          <span className="what">
            {names[i]}
            <small>{summary}</small>
          </span>
          {on ? null : <span className="go">{COPY.motionEdit}</span>}
        </button>
        {on ? (
          <div className="ds-import-moving-edit">
            <p className="ds-hint">{target === 'axis' ? COPY.motionPickAxisHint : target === 'pivot' ? COPY.motionPivotHint : COPY.motionPickHint}</p>
            {target !== 'axis' ? (
              <div className="ds-import-turns">
                <button ref={hideBtn} type="button" className={`ds-btn small${hideMode ? ' primary' : ' ghost'}`} aria-pressed={hideMode} onClick={() => onHideMode(!hideMode)}>
                  {COPY.motionHide}
                </button>
                {/* pressed, it disables itself: focus goes to Hide parts, not to the page */}
                <button
                  type="button"
                  className="ds-btn ghost small"
                  disabled={!hidden}
                  onClick={() => {
                    onShowAll();
                    hideBtn.current?.focus();
                  }}
                >
                  {COPY.motionShowAll}
                </button>
              </div>
            ) : null}
            {ends ? (
              <div className="ds-segs" role="group" aria-label={COPY.motionPose}>
                {(['start', 'end'] as const).map((v) => (
                  <button key={v} type="button" className={`ds-seg${pose === v ? ' on' : ''}`} aria-pressed={pose === v} onClick={() => onPose(v)}>
                    {COPY.motionPoses[v]}
                  </button>
                ))}
              </div>
            ) : null}
            {spin || g.role === 'turret' || joint ? (
              <label className="ds-checkline">
                <input type="checkbox" checked={!!g.flip} onChange={(e) => set(i, { flip: e.target.checked })} />
                {COPY.motionReverse(g.role)}
              </label>
            ) : null}
            {hinge ? (
              <div className="ds-import-moving-hinge">
                <div className="ds-segs" role="group" aria-label={COPY.motionFileAria}>
                  {(['deployed', 'folded'] as const).map((v) => (
                    <button key={v} type="button" className={`ds-seg${filePose === v ? ' on' : ''}`} aria-pressed={filePose === v} onClick={() => set(i, { filePose: v })}>
                      {COPY.motionFile[v]}
                    </button>
                  ))}
                </div>
                {filePose === 'deployed' ? (
                  <NumberField label={COPY.motionFoldBy} unit="°" value={g.foldDeg ?? Math.round(((p?.deploy ?? 0) * 180) / Math.PI)} min={0} max={180} step={5} snap={1} onCommit={(v) => set(i, { foldDeg: v })} />
                ) : (
                  <NumberField label={COPY.motionDeployBy} unit="°" value={g.deployDeg ?? Math.round(((p?.deploy ?? 0) * 180) / Math.PI)} min={0} max={180} step={5} snap={1} onCommit={(v) => set(i, { deployDeg: v })} />
                )}
                <button type="button" className={`ds-btn small${target === 'pivot' ? ' primary' : ' ghost'}`} aria-pressed={target === 'pivot'} onClick={() => onActive(i, target === 'pivot' ? 'bodies' : 'pivot')}>
                  {g.axisBody !== undefined ? COPY.motionPivotAgain : COPY.motionPivotPick}
                </button>
              </div>
            ) : null}
            {joint ? (
              <div className="ds-import-moving-hinge">
                <label className="ds-field narrow">
                  <span className="cap">{COPY.motionDriveLabel}</span>
                  <select
                    className="ds-select"
                    value={g.follows ? '' : (g.drive ?? (joint === 'spin' ? 'always' : 'intake'))}
                    disabled={!!g.follows}
                    onChange={(e) => set(i, { drive: e.target.value as MotionDrive })}
                  >
                    {g.follows ? <option value="">{COPY.motionGearedShort}</option> : null}
                    {MOTION_DRIVES.map((d) => (
                      <option key={d} value={d}>
                        {COPY.motionDrives[d]}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="ds-field">
                  <span className="cap">{joint === 'slide' ? COPY.motionAlong : COPY.motionAbout}</span>
                  <div className="ds-segs" role="group" aria-label={joint === 'slide' ? COPY.motionAlong : COPY.motionAbout}>
                    {(['forward', 'left', 'up', 'part'] as const).map((a) => (
                      <button
                        key={a}
                        type="button"
                        className={`ds-seg${axis === a ? ' on' : ''}`}
                        aria-pressed={axis === a}
                        onClick={() => (a === 'part' ? onActive(i, 'axis') : set(i, { axis: a, axisBody: undefined }))}
                      >
                        {a === 'part' && g.axis === 'part' && g.axisBody !== undefined ? COPY.motionAxisPicked : COPY.motionAxes[a]}
                      </button>
                    ))}
                  </div>
                </div>
                {g.follows ? null : (
                  <NumberField
                    label={COPY.motionAmount[joint].label}
                    unit={COPY.motionAmount[joint].unit}
                    value={g.amount ?? JOINT_DEFAULT_AMOUNT[joint]}
                    min={0}
                    max={joint === 'spin' ? 50 : joint === 'swing' ? 720 : 60}
                    step={joint === 'spin' ? 0.5 : joint === 'swing' ? 5 : 0.25}
                    snap={joint === 'swing' ? 1 : 0.01}
                    onCommit={(v) => set(i, { amount: v })}
                  />
                )}
              </div>
            ) : null}
            {(LINKABLE.includes(g.role) && geared.length) || carriers.length ? (
              <div className="ds-import-moving-hinge">
                {LINKABLE.includes(g.role) && geared.length ? (
                  <label className="ds-field narrow">
                    <span className="cap">{COPY.motionGeared}</span>
                    <select
                      className="ds-select"
                      value={g.follows ? String(g.follows.group) : ''}
                      onChange={(e) => set(i, { follows: e.target.value === '' ? undefined : { group: Number(e.target.value), ratio: g.follows?.ratio ?? 1 } })}
                    >
                      <option value="">{COPY.motionNone}</option>
                      {geared.map((j) => (
                        <option key={j} value={String(j)}>
                          {names[j]}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                {g.follows ? (
                  <NumberField label={COPY.motionRatio} unit="×" value={g.follows.ratio} min={-100} max={100} step={0.05} snap={0.01} onCommit={(v) => set(i, { follows: { group: g.follows!.group, ratio: v } })} />
                ) : null}
                {carriers.length ? (
                  <label className="ds-field narrow">
                    <span className="cap">{COPY.motionRides}</span>
                    <select className="ds-select" value={g.rideOn !== undefined ? String(g.rideOn) : ''} onChange={(e) => set(i, { rideOn: e.target.value === '' ? undefined : Number(e.target.value) })}>
                      <option value="">{COPY.motionNone}</option>
                      {carriers.map((j) => (
                        <option key={j} value={String(j)}>
                          {names[j]}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
              </div>
            ) : null}
            <div className="ds-import-turns">
              <button type="button" className="ds-btn small primary" onClick={() => onActive(null)}>
                {COPY.motionDone}
              </button>
              <button type="button" className="ds-btn ghost small" aria-label={COPY.motionRemoveAria(names[i])} onClick={() => remove(i)}>
                {COPY.motionRemove}
              </button>
            </div>
          </div>
        ) : null}
      </li>
    );
  };

  const shotEntry = (key: ShotKey): ReactNode => {
    const on = shot === key;
    const deg = shotOf(key);
    const title = key !== 'fixed' && turretRows > 1 ? COPY.motionShotOf(names[key]) : COPY.motionShot;
    const k = shootsKey(deg);
    return (
      <li key={`s${key}`} id={`ri-mv-s${key}`} className={on ? 'on' : undefined}>
        <button
          type="button"
          className="ds-import-moving-row"
          aria-expanded={on}
          onClick={() => {
            onActive(null);
            onShotOpen(on ? null : key);
          }}
        >
          <span className="what">
            {title}
            {/* open, the pressed side says it */}
            {on ? null : <small>{sideName(deg)}</small>}
          </span>
          {on ? null : <span className="go">{COPY.motionEdit}</span>}
        </button>
        {on ? (
          <div className="ds-import-moving-edit">
            <div className="ds-field">
              <span className="cap">{COPY.motionShoots}</span>
              <div className="ds-segs" role="group" aria-label={COPY.motionShoots}>
                {SHOOTS.map((s) => (
                  <button key={s.key} type="button" className={`ds-seg${k === s.key ? ' on' : ''}`} aria-pressed={k === s.key} onClick={() => onShot(key, s.deg)}>
                    {COPY.motionSides[s.key]}
                  </button>
                ))}
              </div>
            </div>
            <div className="ds-import-shot-row">
              <NumberField label={COPY.motionAngle} suffix="°" value={shotShown(deg)} min={-180} max={180} step={15} snap={1} digits={1} normalize={shotShown} onCommit={(v) => onShot(key, v)} />
              <button type="button" className="ds-btn ghost small" onClick={() => onFlip(key)}>
                {COPY.motionFlipShot}
              </button>
              <button type="button" className="ds-btn small primary" onClick={() => onShotOpen(null)}>
                {COPY.motionDone}
              </button>
            </div>
          </div>
        ) : null}
      </li>
    );
  };

  const hoodEntry = (): ReactNode =>
    hood ? (
      <li key="hood" className={hoodOpen ? 'on' : undefined}>
        <button type="button" className="ds-import-moving-row" aria-expanded={hoodOpen} onClick={() => setHoodOpen(!hoodOpen)}>
          <span className="what">
            {COPY.hoodRow}
            <small>{COPY.hoodSummary(countOf(hood.bodies), hood.lo, hood.hi)}</small>
          </span>
          {hoodOpen ? null : <span className="go">{COPY.motionEdit}</span>}
        </button>
        {hoodOpen ? (
          <div className="ds-import-moving-edit">
            <div className="ds-import-turns">
              <button type="button" className="ds-btn small primary" onClick={() => setHoodOpen(false)}>
                {COPY.motionDone}
              </button>
              <button
                type="button"
                className="ds-btn ghost small"
                aria-label={COPY.motionRemoveAria(COPY.hoodRow)}
                onClick={() => {
                  setHoodOpen(false);
                  onHood(undefined);
                }}
              >
                {COPY.motionRemove}
              </button>
            </div>
          </div>
        ) : null}
      </li>
    ) : null;

  const section = (id: MotionSection, entries: ReturnType<typeof motionSections>[number]['entries']): ReactNode => {
    const kinds = addKinds(id, game);
    const label = COPY.motionSections[id];
    const holds = entries.some((e) => (e.kind === 'row' ? e.index === active : (e.turret ?? 'fixed') === shot));
    const open = !closed.has(id) || holds;
    const hoodHere = id === 'launcher' && !!hood;
    const rows = entries.filter((e) => e.kind === 'row').length + (hoodHere ? 1 : 0);
    if (!entries.length && !kinds.length && !hoodHere) return null;
    const toggle = (): void => {
      const next = new Set(closed);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      setClosed(next);
    };
    return (
      <div key={id} className="ds-import-moving-sec" role="group" aria-label={label}>
        <div className="ds-import-moving-sec-h">
          <button type="button" className="ds-import-moving-sec-t" aria-expanded={open} disabled={holds || (!entries.length && !hoodHere)} onClick={toggle}>
            {label}
            <small>{rows}</small>
          </button>
          {kinds.length ? <AddMenu label={label} kinds={kinds} onPick={add} /> : null}
        </div>
        {open && (entries.length || hoodHere) ? (
          <ul className="ds-import-moving" onMouseLeave={() => onHover(null)}>
            {entries.map((e) => (e.kind === 'row' ? rowEntry(e.index) : shotEntry(e.turret ?? 'fixed')))}
            {hoodHere ? hoodEntry() : null}
          </ul>
        ) : null}
      </div>
    );
  };

  return (
    <>
      <p className="ds-hint ds-import-moving-status" role="status">
        {finding ? COPY.motionFinding : (note ?? (groups.length ? '' : COPY.movingNone))}
      </p>
      <div className="ds-import-turns" id="ri-moving">
        {anyParts ? (
          <button type="button" className={`ds-btn small${playing ? ' primary' : ''}`} aria-pressed={playing} onClick={() => onPlay(!playing)}>
            {playing ? COPY.motionStop : COPY.motionPlay}
          </button>
        ) : null}
        <button type="button" className="ds-btn ghost small" disabled={finding} onClick={onRefind}>
          {COPY.motionFind}
        </button>
      </div>
      {sections.map((s) => section(s.id, s.entries))}
    </>
  );
}

/**
 * A GROUP'S ADD: a button that opens a menu of the kinds it can add (the `.ds-listbox-*` look of `Select.tsx`).
 * Enter or Space opens it, the arrows move, Enter adds, Escape closes. Nothing is added until a kind is chosen:
 * a native select added a row on every arrow key.
 */
function AddMenu({ label, kinds, onPick }: { label: string; kinds: readonly MotionRole[]; onPick: (role: MotionRole) => void }) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent): void => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);
  // no room under the button in the list's own scroll box (the last group): the menu opens above it
  const [up, setUp] = useState(false);
  useLayoutEffect(() => {
    if (!open || !list.current || !btn.current) return;
    let box: HTMLElement | null = root.current?.parentElement ?? null;
    while (box && !/(auto|scroll|hidden)/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
    const bottom = Math.min(box ? box.getBoundingClientRect().bottom : innerHeight, innerHeight);
    const b = btn.current.getBoundingClientRect();
    const h = list.current.offsetHeight + 4;
    setUp(b.bottom + h > bottom && b.top - h >= (box ? Math.max(box.getBoundingClientRect().top, 0) : 0));
  }, [open]);
  useEffect(() => {
    if (open) (list.current?.children[hi] as HTMLElement | undefined)?.focus({ preventScroll: true });
  }, [open, hi]);
  const close = (): void => {
    setOpen(false);
    btn.current?.focus();
  };
  const pick = (i: number): void => {
    close();
    const r = kinds[i];
    if (r) onPick(r);
  };
  const name = COPY.motionAddTo(label);
  return (
    <div className="ds-import-add" ref={root}>
      <button
        ref={btn}
        type="button"
        className="ds-btn ghost small"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={name}
        onClick={() => {
          setHi(0);
          setOpen(!open);
        }}
      >
        {COPY.motionAdd}
      </button>
      {open ? (
        <ul
          ref={list}
          className={`ds-listbox-pop${up ? ' up' : ''}`}
          role="menu"
          aria-label={name}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              setHi((i) => (i + (e.key === 'ArrowDown' ? 1 : kinds.length - 1)) % kinds.length);
            } else if (e.key === 'Home' || e.key === 'End') {
              e.preventDefault();
              setHi(e.key === 'Home' ? 0 : kinds.length - 1);
            } else if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              pick(hi);
            } else if (e.key === 'Escape') {
              e.preventDefault();
              close();
            } else if (e.key === 'Tab') setOpen(false);
          }}
        >
          {kinds.map((r, i) => (
            <li key={r} role="menuitem" tabIndex={-1} className={`ds-listbox-opt${i === hi ? ' hi' : ''}`} onMouseEnter={() => setHi(i)} onClick={() => pick(i)}>
              {COPY.motionAddKind(r)}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
