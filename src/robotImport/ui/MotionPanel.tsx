import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { GameId } from '../../types';
import type { HoodSetup, JointAxis, MotionDrive, MotionGroup, MotionPart, MotionRole, RemovedRow } from '../types';
import { HINGE_ROLES, JOINT_DEFAULT_AMOUNT, JOINT_ROLES, MOTION_DRIVES } from '../types';
import { COPY } from './copy';
import { motionNames } from './editorModel';
import { axleKind, canReset, flips, foundAxlePatch, kindsFor, rowTag } from './motionEdits';
import { addKinds, editMotion, motionSections, rideCarriers, SHOOTS, shootsKey, shotShown, type MotionSection } from './motionList';
import { NumberField } from './NumberField';

/** what a click in the preview does while a row is being picked: add its parts, name its axle (a turret's
 *  bearing, a joint's axle or rail), or name a ramp's or fold's hinge pin */
export type PickTarget = 'bodies' | 'axis' | 'pivot';

/** a launcher's shot entry: a turret row's (its index) or the fixed launcher's (`'fixed'`) */
export type ShotKey = number | 'fixed';

/** the roles a part can be geared to another part's motion */
const LINKABLE: readonly MotionRole[] = ['roller', 'flywheel', 'spin', 'swing', 'slide'];

/**
 * THE MOVING PARTS STEP (`docs/area/robot-import.md`, "Moving parts" and "Editing moving parts by hand"): what
 * turns, folds or slides in a match, grouped Drive · Intake · Launcher · Other (`motionSections`), with a Shot
 * entry for each launcher and, at the bottom, the found rows the player removed (Restore). Each row says whether it
 * was found, edited or added (`rowTag`); an edited one has Reset. Selecting a row runs that part alone in the preview
 * with its axle or hinge drawn, and a click in the preview adds or takes out its parts; its everyday settings open
 * under it, the rest (kind, axle, drive, gearing, what it rides on) under All settings. The logic is in
 * `motionList.ts` and `motionEdits.ts`: this draws it and calls it.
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
  onRemove,
  onReset,
  onKind,
  removedRows,
  onRestore,
  notMoving,
  onRestoreStill,
  clearable,
  onClear,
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
  isolated,
  onIsolate,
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
  /** Remove on a row (`removeRow`: a found one stays removed), Reset on an edited one, and a change of kind */
  onRemove: (i: number) => boolean;
  onReset: (i: number) => void;
  onKind: (i: number, role: MotionRole) => void;
  /** the found rows the player removed (`ImportSetup.removedRows`), and Restore on one (the row it put back, or null) */
  removedRows: readonly RemovedRow[];
  onRestore: (k: number) => number | null;
  /** the parts set still (`ImportSetup.notMoving`), and Restore on them */
  notMoving: readonly number[];
  onRestoreStill: () => void;
  /** Clear: something to clear (`anyEdits`), and asking to (the editor confirms first) */
  clearable: boolean;
  onClear: () => void;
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
  /** Isolate on the open row: off (null), or on, with what it rides on or without */
  isolated: { carrier: boolean } | null;
  onIsolate: (v: { carrier: boolean } | null) => void;
  /** every part shown again: none hidden, none isolated */
  onShowAll: () => void;
  /** prefers-reduced-motion: the selected part does not loop; its two end poses are shown on demand */
  reduced: boolean;
  pose: 'start' | 'end';
  onPose: (pose: 'start' | 'end') => void;
}) {
  const [hoodOpen, setHoodOpen] = useState(false);
  // the folded groups: Drive starts folded, four wheels are rarely what is being edited; so does Removed
  const [closed, setClosed] = useState<ReadonlySet<MotionSection | 'removed'>>(() => new Set<MotionSection | 'removed'>(['drive', 'removed']));
  // All settings, once opened, stays open for every row this session
  const [allOpen, setAllOpen] = useState(false);
  // the open row's Hide parts (one row is open at a time): where focus goes when Show all disables itself
  const hideBtn = useRef<HTMLButtonElement>(null);
  // Find moving parts: where focus goes when the control that had it goes (Clear disabled by the Clear it made)
  const findBtn = useRef<HTMLButtonElement>(null);
  const [wasClearable, setWasClearable] = useState(clearable);
  useEffect(() => {
    if (wasClearable && !clearable && (document.activeElement === document.body || (document.activeElement as HTMLButtonElement | null)?.disabled)) findBtn.current?.focus();
    setWasClearable(clearable);
  }, [clearable, wasClearable]);
  /** after a frame or two (the list re-renders), focus the first of `picks` that is there, else Find moving parts */
  const focusSoon = (picks: (() => HTMLElement | null)[]): void => {
    requestAnimationFrame(() => requestAnimationFrame(() => (picks.map((f) => f()).find(Boolean) ?? findBtn.current)?.focus()));
  };
  /** Found on the axle or pin: picking stops, and a picked part goes (both, whichever there is) */
  const foundAxle = (i: number, g: MotionGroup, picking: boolean): void => {
    if (picking) onActive(i, 'bodies');
    if (g.axisBody !== undefined || (JOINT_ROLES.includes(g.role) && g.axis === 'part')) set(i, foundAxlePatch(g.role));
  };
  /** Reset pressed: its button goes, so focus stays on the row */
  const resetHere = (i: number): void => {
    onReset(i);
    focusSoon([() => document.querySelector<HTMLElement>(`#ri-mv-r${i} .ds-import-moving-row`)]);
  };
  /** Remove pressed: focus goes to the next entry in its group (renumbered, as the rows after it move up one), else
   *  the group's Add, else its header. When nothing can be removed (`REMOVED_ROWS_MAX`), the status line says so */
  const removeHere = (i: number, from: HTMLElement): void => {
    const li = from.closest('li');
    const sec = from.closest('.ds-import-moving-sec');
    const next = li?.nextElementSibling as HTMLElement | null;
    const m = next?.id.match(/^ri-mv-([rs])(\d+)$/);
    const nextId = m ? `ri-mv-${m[1]}${Number(m[2]) > i ? Number(m[2]) - 1 : Number(m[2])}` : null;
    const label = sec?.getAttribute('aria-label') ?? '';
    if (!onRemove(i)) {
      setNote(COPY.motionRemovedFull);
      return;
    }
    const inSec = (sel: string): HTMLElement | null => [...document.querySelectorAll<HTMLElement>('.ds-import-moving-sec')].find((s) => s.getAttribute('aria-label') === label)?.querySelector<HTMLElement>(sel) ?? null;
    focusSoon([() => (nextId ? document.querySelector<HTMLElement>(`#${nextId} .ds-import-moving-row`) : null), () => inSec('.ds-import-add > button'), () => inSec('.ds-import-moving-sec-t')]);
  };
  /** Restore pressed: its entry goes, so focus goes to the row put back (or the Removed group, or Find moving parts) */
  const restored = (index: number | null): void => {
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const to =
          (index !== null ? document.querySelector<HTMLElement>(`#ri-mv-r${index} .ds-import-moving-row`) : null) ??
          document.querySelector<HTMLElement>('.ds-import-moving-out button') ??
          findBtn.current;
        to?.focus();
      }),
    );
  };
  // what opens from outside (a part clicked in the preview, Add) is scrolled into view
  useEffect(() => {
    const id = shot !== null ? `ri-mv-s${shot}` : active !== null ? `ri-mv-r${active}` : null;
    if (!id) return;
    const raf = requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: 'nearest' }));
    return () => cancelAnimationFrame(raf);
  }, [active, shot]);
  /** what the last Add or kind change did besides the rows (the intake made a ramp), said until the next change */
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
    const hinge = HINGE_ROLES.includes(g.role);
    const joint = JOINT_ROLES.includes(g.role) ? (g.role as 'spin' | 'swing' | 'slide') : null;
    const filePose = g.filePose ?? 'deployed';
    const geared = groups.map((_, j) => j).filter((j) => j !== i && LINKABLE.includes(groups[j].role));
    const carriers = g.role === 'wheel' ? [] : rideCarriers(groups, i);
    const axis: JointAxis = g.axis ?? (joint === 'swing' ? 'left' : joint === 'slide' ? 'up' : 'part');
    const tag = rowTag(g);
    const summary = g.bodies.length ? COPY.motionSummary(g.role, countOf(g.bodies), p, tag) : COPY.motionEmpty(tag);
    const ends = reduced && !!p && (hinge || joint === 'swing' || joint === 'slide');
    const ak = axleKind(g.role);
    const hint = target === 'axis' ? COPY.motionAxleHint[ak] : target === 'pivot' ? COPY.motionPivotHint : COPY.motionPickHint;
    const kinds = kindsFor(game, g.role);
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
            <p className="ds-hint">{hint}</p>
            {target !== 'axis' ? (
              <div className="ds-import-turns">
                <button ref={hideBtn} type="button" className={`ds-btn small${hideMode ? ' primary' : ' ghost'}`} aria-pressed={hideMode} onClick={() => onHideMode(!hideMode)}>
                  {COPY.motionHide}
                </button>
                <button type="button" className={`ds-btn small${isolated ? ' primary' : ' ghost'}`} aria-pressed={!!isolated} disabled={!g.bodies.length} onClick={() => onIsolate(isolated ? null : { carrier: false })}>
                  {COPY.motionIsolate}
                </button>
                {isolated && g.rideOn !== undefined && groups[g.rideOn] ? (
                  <button type="button" className={`ds-btn small${isolated.carrier ? ' primary' : ' ghost'}`} aria-pressed={isolated.carrier} onClick={() => onIsolate({ carrier: !isolated.carrier })}>
                    {COPY.motionWith(names[g.rideOn])}
                  </button>
                ) : null}
                {/* pressed, it disables itself: focus goes to Hide parts, not to the page */}
                <button
                  type="button"
                  className="ds-btn ghost small"
                  disabled={!hidden && !isolated}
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
            {flips(g.role) ? (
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
                <div className="ds-field">
                  <span className="cap">{COPY.motionPin}</span>
                  <div className="ds-segs" role="group" aria-label={COPY.motionPin}>
                    <button type="button" className={`ds-seg${g.axisBody === undefined && target !== 'pivot' ? ' on' : ''}`} aria-pressed={g.axisBody === undefined && target !== 'pivot'} onClick={() => foundAxle(i, g, target === 'pivot')}>
                      {COPY.motionFound}
                    </button>
                    <button type="button" className={`ds-seg${g.axisBody !== undefined || target === 'pivot' ? ' on' : ''}`} aria-pressed={g.axisBody !== undefined || target === 'pivot'} onClick={() => onActive(i, target === 'pivot' ? 'bodies' : 'pivot')}>
                      {g.axisBody !== undefined ? COPY.motionAxisPicked : COPY.motionAxes.part}
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
            <button type="button" className="ds-import-moving-all" aria-expanded={allOpen} onClick={() => setAllOpen(!allOpen)}>
              {COPY.motionAllSettings}
            </button>
            {allOpen ? (
              <div className="ds-import-moving-more">
                {/* no Kind on a wheel (its corner is the drive's) or a turret (the launcher on Mechanisms decides it) */}
                {kinds.length ? (
                <div className="ds-import-moving-hinge">
                  <PickMenu
                    label={COPY.motionKind}
                    value={g.role}
                    options={[{ value: g.role, label: COPY.motionAddKind(g.role) }, ...kinds.map((r) => ({ value: r, label: COPY.motionAddKind(r) }))]}
                    onPick={(r) => {
                      if (r === g.role) return;
                      setNote(r === 'ramp' ? COPY.motionRampIntake : null);
                      onKind(i, r as MotionRole);
                    }}
                  />
                </div>
                ) : null}
                {ak === 'axle' || ak === 'pivot' ? (
                  <div className="ds-field">
                    <span className="cap">{COPY.motionAxleLabel[ak]}</span>
                    <div className="ds-segs" role="group" aria-label={COPY.motionAxleLabel[ak]}>
                      <button type="button" className={`ds-seg${g.axisBody === undefined && target !== 'axis' ? ' on' : ''}`} aria-pressed={g.axisBody === undefined && target !== 'axis'} onClick={() => foundAxle(i, g, target === 'axis')}>
                        {COPY.motionFound}
                      </button>
                      <button type="button" className={`ds-seg${g.axisBody !== undefined || target === 'axis' ? ' on' : ''}`} aria-pressed={g.axisBody !== undefined || target === 'axis'} onClick={() => onActive(i, target === 'axis' ? 'bodies' : 'axis')}>
                        {g.axisBody !== undefined ? COPY.motionAxisPicked : COPY.motionAxes.part}
                      </button>
                    </div>
                  </div>
                ) : null}
                {joint ? (
                  <div className="ds-import-moving-hinge">
                    {g.follows ? (
                      <div className="ds-field narrow">
                        <span className="cap">{COPY.motionDriveLabel}</span>
                        <span className="ds-import-moving-fixed">{COPY.motionGearedShort}</span>
                      </div>
                    ) : (
                      <PickMenu
                        label={COPY.motionDriveLabel}
                        value={g.drive ?? (joint === 'spin' ? 'always' : 'intake')}
                        options={MOTION_DRIVES.map((d) => ({ value: d, label: COPY.motionDrives[d] }))}
                        onPick={(d) => set(i, { drive: d as MotionDrive })}
                      />
                    )}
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
                      <PickMenu
                        label={COPY.motionGeared}
                        value={g.follows ? String(g.follows.group) : ''}
                        options={[{ value: '', label: COPY.motionNone }, ...geared.map((j) => ({ value: String(j), label: names[j] }))]}
                        onPick={(v) => set(i, { follows: v === '' ? undefined : { group: Number(v), ratio: g.follows?.ratio ?? 1 } })}
                      />
                    ) : null}
                    {g.follows ? (
                      <NumberField label={COPY.motionRatio} unit="×" value={g.follows.ratio} min={-100} max={100} step={0.05} snap={0.01} onCommit={(v) => set(i, { follows: { group: g.follows!.group, ratio: v } })} />
                    ) : null}
                    {carriers.length ? (
                      <PickMenu
                        label={COPY.motionRides}
                        value={g.rideOn !== undefined ? String(g.rideOn) : ''}
                        options={[{ value: '', label: COPY.motionNone }, ...carriers.map((j) => ({ value: String(j), label: names[j] }))]}
                        onPick={(v) => set(i, { rideOn: v === '' ? undefined : Number(v) })}
                      />
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
            <div className="ds-import-turns">
              <button type="button" className="ds-btn small primary" onClick={() => onActive(null)}>
                {COPY.motionDone}
              </button>
              {canReset(g) ? (
                <button type="button" className="ds-btn ghost small" aria-label={COPY.motionResetAria(names[i])} onClick={() => resetHere(i)}>
                  {COPY.motionReset}
                </button>
              ) : null}
              <button type="button" className="ds-btn ghost small" aria-label={COPY.motionRemoveAria(names[i])} onClick={(ev) => removeHere(i, ev.currentTarget)}>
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

  const toggle = (id: MotionSection | 'removed'): void => {
    const next = new Set(closed);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setClosed(next);
  };

  const section = (id: MotionSection, entries: ReturnType<typeof motionSections>[number]['entries']): ReactNode => {
    const kinds = addKinds(id, game);
    const label = COPY.motionSections[id];
    const holds = entries.some((e) => (e.kind === 'row' ? e.index === active : (e.turret ?? 'fixed') === shot));
    const open = !closed.has(id) || holds;
    const hoodHere = id === 'launcher' && !!hood;
    const rows = entries.filter((e) => e.kind === 'row').length + (hoodHere ? 1 : 0);
    if (!entries.length && !kinds.length && !hoodHere) return null;
    return (
      <div key={id} className="ds-import-moving-sec" role="group" aria-label={label}>
        <div className="ds-import-moving-sec-h">
          <button type="button" className="ds-import-moving-sec-t" aria-expanded={open} disabled={holds || (!entries.length && !hoodHere)} onClick={() => toggle(id)}>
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

  // the found rows removed (they stay removed through a search) and the parts set still: each with Restore
  const removedSection = (): ReactNode => {
    const n = removedRows.length + (notMoving.length ? 1 : 0);
    if (!n) return null;
    const open = !closed.has('removed');
    // each keeps the name it had in the list when it was removed, so it never takes a live row's
    const fallback = motionNames(removedRows.map((r) => r.row));
    const outNames = removedRows.map((r, k) => r.label ?? fallback[k]);
    return (
      <div className="ds-import-moving-sec" role="group" aria-label={COPY.motionRemoved}>
        <div className="ds-import-moving-sec-h">
          <button type="button" className="ds-import-moving-sec-t" aria-expanded={open} onClick={() => toggle('removed')}>
            {COPY.motionRemoved}
            <small>{n}</small>
          </button>
        </div>
        {open ? (
          <ul className="ds-import-moving">
            {removedRows.map((r, k) => (
              <li key={`x${k}`} className="ds-import-moving-out">
                <span className="what">
                  {outNames[k]}
                  <small>{r.row.bodies.length ? COPY.motionParts(countOf(r.row.bodies)) : COPY.motionNoParts}</small>
                </span>
                <button type="button" className="ds-btn ghost small" aria-label={COPY.motionRestoreAria(outNames[k])} onClick={() => restored(onRestore(k))}>
                  {COPY.motionRestore}
                </button>
              </li>
            ))}
            {notMoving.length ? (
              <li className="ds-import-moving-out">
                <span className="what">
                  {COPY.motionStill}
                  <small>{COPY.motionParts(countOf(notMoving))}</small>
                </span>
                <button
                  type="button"
                  className="ds-btn ghost small"
                  aria-label={COPY.motionRestoreAria(COPY.motionStill)}
                  onClick={() => {
                    onRestoreStill();
                    restored(null);
                  }}
                >
                  {COPY.motionRestore}
                </button>
              </li>
            ) : null}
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
        <button ref={findBtn} type="button" className="ds-btn ghost small" disabled={finding} onClick={onRefind}>
          {COPY.motionFind}
        </button>
        <button type="button" className="ds-btn ghost small" disabled={!clearable || finding} onClick={onClear}>
          {COPY.motionClear}
        </button>
      </div>
      {sections.map((s) => section(s.id, s.entries))}
      {removedSection()}
    </>
  );
}

/**
 * NO ROOM UNDER IT: a menu opens above its button when the list's own scroll box (or the window) has no room for
 * it below and room above. Measured once it is open, before it paints.
 */
function useOpensUp(open: boolean, root: React.RefObject<HTMLElement | null>, btn: React.RefObject<HTMLElement | null>, list: React.RefObject<HTMLElement | null>): boolean {
  const [up, setUp] = useState(false);
  useLayoutEffect(() => {
    if (!open || !list.current || !btn.current) return;
    let box: HTMLElement | null = root.current?.parentElement ?? null;
    while (box && !/(auto|scroll|hidden)/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
    const bottom = Math.min(box ? box.getBoundingClientRect().bottom : innerHeight, innerHeight);
    const b = btn.current.getBoundingClientRect();
    const h = list.current.offsetHeight + 4;
    setUp(b.bottom + h > bottom && b.top - h >= (box ? Math.max(box.getBoundingClientRect().top, 0) : 0));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  return up;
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
  const up = useOpensUp(open, root, btn, list);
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

/**
 * A SETTING PICKED FROM A LIST (Kind, Moved by, Geared to, Rides on): a field whose button shows the value and opens
 * a listbox (`Select.tsx`'s look and keys). The arrows only move the highlight; Enter, Space or a click commits, so
 * no setting changes, and no undo step is made, while a player looks through the list. Escape closes it and focus
 * returns to the button. Opens above itself with no room under it, like Add.
 */
function PickMenu({ label, value, options, onPick }: { label: string; value: string; options: readonly { value: string; label: string }[]; onPick: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const at = Math.max(0, options.findIndex((o) => o.value === value));
  const [hi, setHi] = useState(at);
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
  const up = useOpensUp(open, root, btn, list);
  useEffect(() => {
    if (open) (list.current?.children[hi] as HTMLElement | undefined)?.focus({ preventScroll: true });
  }, [open, hi]);
  const close = (): void => {
    setOpen(false);
    btn.current?.focus();
  };
  const pick = (i: number): void => {
    close();
    const o = options[i];
    if (o && o.value !== value) onPick(o.value);
  };
  const current = options[at]?.label ?? '';
  return (
    <div className="ds-field narrow">
      <span className="cap">{label}</span>
      <div className="ds-import-pick" ref={root}>
        <button
          ref={btn}
          type="button"
          className="ds-listbox-btn"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={`${label}: ${current}`}
          onClick={() => {
            setHi(at);
            setOpen(!open);
          }}
          onKeyDown={(e) => {
            if (!open && e.key === 'ArrowDown') {
              e.preventDefault();
              setHi(at);
              setOpen(true);
            }
          }}
        >
          <span>{current}</span>
          <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
            <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        {open ? (
          <ul
            ref={list}
            className={`ds-listbox-pop${up ? ' up' : ''}`}
            role="listbox"
            aria-label={label}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                setHi((i) => (i + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length);
              } else if (e.key === 'Home' || e.key === 'End') {
                e.preventDefault();
                setHi(e.key === 'Home' ? 0 : options.length - 1);
              } else if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                pick(hi);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                close();
              } else if (e.key === 'Tab') setOpen(false);
            }}
          >
            {options.map((o, i) => (
              <li
                key={o.value}
                role="option"
                aria-selected={o.value === value}
                tabIndex={-1}
                className={`ds-listbox-opt${o.value === value ? ' on' : ''}${i === hi ? ' hi' : ''}`}
                onMouseEnter={() => setHi(i)}
                onClick={() => pick(i)}
              >
                {o.label}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
