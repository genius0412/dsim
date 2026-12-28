import { useRef, useState } from 'react';
import type { Vec2 } from '../../types';
import { OptRow } from '../../ui/OptRow';
import { FULL_DETAIL, isFullDetail, isRectangle, LIGHT_TRI_BUDGET, overMax, overTol, WHEEL_SQUARE_TOL_IN } from '../geometry';
import type { FloatingGroup, ImportMeasurement, ImportSetup, LengthUnit, QuarterTurns, UpAxis, WheelLayout } from '../types';
import { LENGTH_UNITS, UP_AXES } from '../types';
import { COPY, FORMAT_LABEL, UNIT_LABEL, sizeLabel, upLabel } from './copy';
import { DropZone, type DropError, type Phase } from './DropZone';
import { ACCEPT } from './fileSelection';
import { floatingOffer, rectNumbers, snapWheel, WHEEL_MIN_SPAN_IN, wheelHomes, type EditorDoc, type RectNumber } from './editorModel';
import { NumberField } from './NumberField';
import { TopDownMap, type MapHandle } from './TopDownMap';

const fmt = (v: number): string => (Math.round(v * 10) / 10).toFixed(1);
/** the wheel number fields' step, inches: every value on it is typed exactly */
const WHEEL_STEP = 1 / 16;

/**
 * The offer's sentence: what floats apart (`facts`, as the editor counts it), what HANGS below the
 * floor the robot stands on (`hangingParts`, `hangIn`) and what looks like a game ball
 * (`findGamePieces`, `pieceIn`), each said as what it is. `offered` is the measurement's offer
 * (`floatingOffer`). Only floating parts: the sentence as it always was.
 */
function offerSentence(facts: { count: number | null; near: number; far: number }, offered: readonly FloatingGroup[], countOf: (bodies: readonly number[]) => number | null): string {
  const hang = offered.filter((g) => g.hangIn !== undefined);
  const balls = offered.filter((g) => g.pieceIn !== undefined);
  if (!hang.length && !balls.length) return COPY.floating(facts.count, facts.near, facts.far);
  const floats = offered.filter((g) => g.hangIn === undefined && g.pieceIn === undefined);
  const count = (gs: readonly FloatingGroup[]): number | null => countOf(gs.flatMap((g) => g.bodies));
  const depth = hang.map((g) => g.hangIn ?? 0);
  return COPY.offer({
    floats: floats.length ? { n: count(floats), near: floats[0].gapIn, far: floats[floats.length - 1].gapIn } : undefined,
    hangs: hang.length ? { n: count(hang), lo: Math.min(...depth), hi: Math.max(...depth) } : undefined,
    balls: balls.length ? { n: count(balls), d: balls.map((g) => g.pieceIn ?? 0) } : undefined,
  });
}

/**
 * DELETING PARTS (`docs/area/robot-import.md`, "Deleting parts"): the mode in which a click in the
 * preview selects bodies, and the offer to delete what floats apart from the robot.
 */
export interface PartsControls {
  /** bodies deleted so far */
  deleted: number;
  /** bodies left out of the footprint (`ImportSetup.apart`) */
  apart: number;
  /** bodies selected while `deleting` */
  selected: number;
  deleting: boolean;
  /** bodies in a colour of the player's (`ImportSetup.colors`) */
  colored: number;
  /** the four above as a person counts them: CAD solids (`SolidIndex.count`), null when not known */
  shown: { deleted: number | null; apart: number | null; selected: number | null; colored: number | null };
  /** how many CAD solids `bodies` are (null: not known) */
  countOf: (bodies: readonly number[]) => number | null;
  /** what floats apart from the robot and has not been kept: its solids, and the nearest and farthest gap */
  floating: { count: number | null; near: number; far: number } | null;
  onDeleting: (on: boolean) => void;
  onDelete: () => void;
  onColor: () => void;
  onResetColors: () => void;
  onLeaveOut: () => void;
  onIncludeAll: () => void;
  onRestore: () => void;
  onDeleteFloating: () => void;
  onKeepFloating: () => void;
}

export function ModelStep({
  doc,
  m,
  phase,
  error,
  wheels,
  selectedWheel,
  layout,
  onFiles,
  onCancel,
  onSetup,
  onWheel,
  onRect,
  onSelectWheel,
  onLayout,
  onDetail,
  canReread,
  pendingFiles,
  onStartPending,
  onKeepPending,
  checkFiles,
  onDismissError,
  parts,
}: {
  doc: EditorDoc;
  m: ImportMeasurement | null;
  phase: Phase | null;
  /**
   * What the last read or drop said. With no model it is the drop box's own state (Choose another
   * file). With a model loaded it is a BANNER over the step, which stays usable: a failed Replace or
   * Detail re-read, a refused file and a wrong-game share file used to replace the whole step, and
   * nothing cleared them, so Units, Up axis, Front, Wheels, Parts and Detail were unreachable.
   */
  error: DropError | null;
  /** FL FR BL BR, MODEL frame, with any drag in flight applied */
  wheels: Vec2[] | null;
  selectedWheel: number;
  /** how the wheels move (`wheelLayoutOf`) */
  layout: WheelLayout;
  /** read these files, at `budget` when the drop box chose one (`ImportSetup.triBudget`) */
  onFiles: (files: File[], budget?: number) => void;
  onCancel: () => void;
  onSetup: (patch: Partial<ImportSetup>) => void;
  onWheel: (i: number, p: Vec2, final: boolean) => void;
  /** one of the rectangle's numbers, typed */
  onRect: (key: RectNumber, v: number) => void;
  onSelectWheel: (i: number) => void;
  onLayout: (layout: WheelLayout) => void;
  /** a new detail for the model already read (`ImportSetup.triBudget`): it re-reads the file */
  onDetail: (budget: number) => void;
  /** the dropped files are still in memory, so a new detail can re-read them */
  canReread: boolean;
  /** files handed from the robot page, waiting for Detail before they are read */
  pendingFiles: File[] | null;
  /** read the handed files at `budget` */
  onStartPending: (budget: number) => void;
  /** put the handed files down (the model already loaded stays) */
  onKeepPending: () => void;
  /** may these files be imported (`checkImportFiles`)? null, or the sentence that refuses them */
  checkFiles: (files: File[]) => Promise<string | null>;
  /** put the banner away (absent: an error that is not the player's to dismiss, shown until it is resolved) */
  onDismissError?: () => void;
  /** deleting parts (`PartsControls`) */
  parts: PartsControls;
}) {
  const replace = useRef<HTMLInputElement>(null);
  const [replaceError, setReplaceError] = useState<string | null>(null);
  const [replaceFiles, setReplaceFiles] = useState<File[] | null>(null);
  // THE DETAIL CHOSEN IN THE DROP BOX is this step's own until a read starts, and goes to the read as
  // its budget. Written into the document, a Replace staged at Full and then put down left a Light
  // model reading Full, and the next Light click re-read the old file and lost its deleted parts.
  const [stagedDetail, setStagedDetail] = useState<number | null>(null);
  const detail = stagedDetail ?? doc.setup.triBudget;
  const stagedFiles = pendingFiles ?? replaceFiles;
  const readFiles = (files: File[]): void => {
    setReplaceFiles(null);
    setStagedDetail(null);
    onFiles(files, detail);
  };
  const startStagedFiles = (): void => {
    if (pendingFiles) {
      setStagedDetail(null);
      onStartPending(detail);
      return;
    }
    if (replaceFiles) readFiles(replaceFiles);
  };
  const keepCurrent = (): void => {
    setReplaceFiles(null);
    setStagedDetail(null);
    if (pendingFiles) onKeepPending();
  };
  // THE ERROR OF A MODEL THAT IS STILL LOADED is a banner, never a replacement for the step (MIMPUI-02).
  // Its way out is on it: Dismiss, and the action the error offers (Try again, Set it up for …); the
  // Replace button is under it. No model, no step to show: the drop box carries the error itself.
  const banner =
    m && error && !phase ? (
      <div className="ds-field" role="alert">
        <p className="ds-hint err">{error.text}</p>
        <div className="ds-import-turns">
          {error.extra ? (
            <button type="button" className="ds-btn small" onClick={error.extra.run}>
              {error.extra.label}
            </button>
          ) : null}
          {onDismissError ? (
            <button type="button" className="ds-btn ghost small" id="ri-dismiss" onClick={onDismissError}>
              {COPY.dismiss}
            </button>
          ) : null}
        </div>
      </div>
    ) : null;
  if (!m || phase || stagedFiles) {
    return (
      <>
        {banner}
        <DropZone
          phase={phase}
          error={m ? null : error}
          onFiles={readFiles}
          onCancel={onCancel}
          detail={detail}
          onDetail={setStagedDetail}
          pendingFiles={stagedFiles}
          onStartPending={startStagedFiles}
          onKeepCurrent={m ? keepCurrent : undefined}
          detailDisabled={!!phase}
        />
        {!phase ? <p className="ds-hint">{COPY.sidecarHint}</p> : null}
      </>
    );
  }
  const s = doc.source;
  const side = Math.max(m.size.length, m.size.width, m.size.height);
  // over the tolerance: over; within it: drives as 18 in (`ROBOT_TOL_IN`)
  const over = overTol(side);
  const tolerated = !over && overMax(side);
  const hint = (v: string): string => (doc.savedModel ? COPY.savedModel : COPY.detected(v));
  const handles: MapHandle[] = (wheels ?? []).map((w, i) => ({
    key: `w${i}`,
    label: COPY.wheelNames[i],
    x: w.x,
    y: w.y,
    shape: 'wheel',
  }));
  const sel = wheels?.[selectedWheel] ?? null;
  const rect = layout === 'rect' && wheels ? rectNumbers(wheels) : null;
  const det = m.wheels.wheels;
  const wheelFact =
    m.wheelSource === 'manual'
      ? COPY.wheelsManual
      : m.wheelsGuessed
        ? COPY.wheelsGuessed
      : m.wheelSource === 'none' || !det
        ? COPY.wheelsNone
        : m.wheelsSquared
          ? COPY.wheelsSquared
          : isRectangle(det, WHEEL_SQUARE_TOL_IN)
            ? COPY.wheelsFound
            : COPY.wheelsUneven;
  const wheelField = (key: RectNumber, label: string, min: number, max: number): JSX.Element => (
    <NumberField label={label} unit="in" value={rect![key]} min={min} max={max} step={WHEEL_STEP} digits={2} onCommit={(v) => onRect(key, v)} />
  );
  const b0 = m.hull.length ? m.hull : [];
  // turned from where the file was read: the detected front, or the CAD front when it was assumed
  const base = doc.detected?.yaw ?? 0;
  const turned = ((((doc.setup.yaw - base) % 4) + 4) % 4) * 90;
  const assumed = doc.detected?.front === 'assumed';
  const frontLabel = doc.savedModel
    ? turned
      ? COPY.frontTurned(turned)
      : COPY.savedModel
    : turned
      ? assumed
        ? COPY.frontTurnedAssumed(turned)
        : COPY.frontTurned(turned)
      : assumed
        ? COPY.frontAssumed
        : doc.detected?.cue
          ? COPY.frontFound[doc.detected.cue]
          : COPY.frontDetected;
  const turn = (by: 1 | 3): void => onSetup({ yaw: (((doc.setup.yaw + by) % 4) as QuarterTurns), wheels: null });
  return (
    <>
      {banner}
      <div className="ds-field">
        <span className="cap">{COPY.fileCap}</span>
        <div className="ds-import-filerow">
          <span>
            {s
              ? COPY.fileVal(s.name, FORMAT_LABEL[s.format] ?? s.format.toUpperCase(), sizeLabel(s.bytes))
              : ''}
            {doc.savedModel ? ` · ${COPY.savedModel}` : ''}
          </span>
          <button type="button" className="ds-btn small" onClick={() => replace.current?.click()}>
            {COPY.replace}
          </button>
          <input
            ref={replace}
            type="file"
            multiple
            accept={ACCEPT}
            hidden
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = '';
              if (!files.length) return;
              void checkFiles(files).then((refused) => {
                setReplaceError(refused);
                if (refused) return;
                setStagedDetail(null);
                setReplaceFiles(files);
              });
            }}
          />
        </div>
        {replaceError ? <span className="od err" role="alert">{replaceError}</span> : null}
      </div>

      <dl className="ds-facts">
        <dt>{COPY.size}</dt>
        <dd>
          {fmt(m.size.length)} × {fmt(m.size.width)} × {fmt(m.size.height)} in{' '}
          <span className={`ds-badge ${over ? 'danger' : tolerated ? 'warn' : 'ok'}`}>{over ? COPY.over : tolerated ? COPY.drivesAs : COPY.fits}</span>
        </dd>
        <dt>{COPY.triangles}</dt>
        <dd>
          {(s?.trisIn ?? m.trisIn).toLocaleString('en-US')} → {(s?.trisOut ?? m.trisIn).toLocaleString('en-US')}
        </dd>
        <dt>{COPY.wheels}</dt>
        <dd>{wheelFact}</dd>
      </dl>

      <div className="ds-field" id="ri-parts">
        <span className="cap">
          {COPY.parts}
          {parts.selected || parts.deleted || parts.apart || parts.colored ? (
            <span>{COPY.partsState(parts.deleting && parts.selected ? parts.shown.selected : 0, parts.deleted ? parts.shown.deleted : 0, parts.apart ? parts.shown.apart : 0, parts.colored ? parts.shown.colored : 0)}</span>
          ) : null}
        </span>
        {parts.floating ? (
          <>
            <p className="ds-hint" role="status">
              {offerSentence(parts.floating, floatingOffer(m, doc?.setup ?? {}), parts.countOf)}
            </p>
            <div className="ds-import-turns">
              <button type="button" className="ds-btn ghost small" onClick={parts.onKeepFloating}>
                {COPY.floatKeep}
              </button>
              <button type="button" className="ds-btn danger small" onClick={parts.onDeleteFloating}>
                {COPY.floatDelete}
              </button>
            </div>
          </>
        ) : null}
        {parts.deleting ? <p className="ds-hint">{COPY.deleteHint}</p> : null}
        <div className="ds-import-turns">
          <button
            type="button"
            id="ri-select"
            className={`ds-btn small${parts.deleting ? ' primary' : ''}`}
            aria-pressed={parts.deleting}
            onClick={() => parts.onDeleting(!parts.deleting)}
          >
            {parts.deleting ? COPY.deleteDone : COPY.deleteParts}
          </button>
          {parts.deleting ? (
            <>
              <button type="button" className="ds-btn small" disabled={!parts.selected} onClick={parts.onColor}>
                {COPY.color}
              </button>
              <button type="button" className="ds-btn small" disabled={!parts.selected} onClick={parts.onLeaveOut}>
                {COPY.leaveOut}
              </button>
              <button type="button" className="ds-btn danger small" disabled={!parts.selected} onClick={parts.onDelete}>
                {COPY.deleteSelected}
              </button>
            </>
          ) : null}
          {parts.apart ? (
            <button type="button" className="ds-btn ghost small" onClick={parts.onIncludeAll}>
              {COPY.includeAll}
            </button>
          ) : null}
          {parts.colored ? (
            <button type="button" className="ds-btn ghost small" onClick={parts.onResetColors}>
              {COPY.colorsReset}
            </button>
          ) : null}
          {parts.deleted ? (
            <button type="button" className="ds-btn ghost small" onClick={parts.onRestore}>
              {COPY.restoreAll}
            </button>
          ) : null}
        </div>
      </div>

      <div id="ri-detail">
        <OptRow<number>
          label={COPY.detail}
          hint={doc.savedModel ? COPY.detailSaved : canReread ? undefined : COPY.detailFile}
          value={isFullDetail(doc.setup.triBudget) ? FULL_DETAIL : LIGHT_TRI_BUDGET}
          cols="two"
          disabled={doc.savedModel}
          options={[
            { v: FULL_DETAIL, t: COPY.detailFull, d: COPY.detailFullNote },
            { v: LIGHT_TRI_BUDGET, t: COPY.detailLight, d: COPY.detailLightNote(LIGHT_TRI_BUDGET) },
          ]}
          onPick={onDetail}
        />
      </div>

      <p className="ds-hint">{COPY.orientHint}</p>
      <div className="ds-field" id="ri-front">
        <span className="cap">
          {COPY.front}
          <span>{frontLabel}</span>
        </span>
        <div className="ds-import-turns">
          <button type="button" className="ds-btn small" onClick={() => turn(1)}>
            {COPY.turnLeft}
          </button>
          <button type="button" className="ds-btn small" onClick={() => turn(3)}>
            {COPY.turnRight}
          </button>
        </div>
      </div>
      <div className="ds-fields">
        <label className="ds-field narrow" id="ri-up">
          <span className="cap">
            {COPY.up}
            {doc.detected ? <span>{hint(upLabel(doc.detected.up))}</span> : null}
          </span>
          <select className="ds-select" value={m.up} onChange={(e) => onSetup({ up: e.target.value as UpAxis, wheels: null })}>
            {UP_AXES.map((a) => (
              <option key={a} value={a}>
                {upLabel(a)}
              </option>
            ))}
          </select>
        </label>
        <label className="ds-field narrow" id="ri-units">
          <span className="cap">
            {COPY.units}
            {doc.detected ? <span>{hint(UNIT_LABEL[doc.detected.units])}</span> : null}
          </span>
          <select className="ds-select" value={m.units} onChange={(e) => onSetup({ units: e.target.value as LengthUnit, wheels: null })}>
            {LENGTH_UNITS.map((u) => (
              <option key={u} value={u}>
                {UNIT_LABEL[u]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="ds-field" id="ri-wheels">
        <span className="cap">{COPY.footprint}</span>
        <TopDownMap
          hull={b0}
          handles={handles}
          contacts={m.wheels.contacts}
          // FL FR BR BL: round the rectangle, not across it
          frame={rect && wheels ? [wheels[0], wheels[1], wheels[3], wheels[2]] : null}
          origin={m.origin}
          selected={`w${selectedWheel}`}
          ariaLabel={COPY.footprintAria}
          status={sel ? COPY.placed(COPY.wheelNames[selectedWheel], sel.x, sel.y) : m.wheels.note}
          onSelect={(k) => onSelectWheel(Number(k.slice(1)))}
          onMove={(k, p, final) => onWheel(Number(k.slice(1)), p, final)}
          onHome={(k) => {
            const i = Number(k.slice(1));
            const home = wheelHomes(m, layout)?.[i];
            if (home) onWheel(i, home, true);
          }}
          snap={(_, p) => snapWheel(p, m.wheels.contacts)}
        />
        <OptRow<WheelLayout>
          label={COPY.wheelLayout}
          value={layout}
          cols="two"
          mini
          options={[
            { v: 'rect', t: COPY.layoutRect },
            { v: 'free', t: COPY.layoutFree },
          ]}
          onPick={onLayout}
        />
        {rect ? (
          <>
            <div className="ds-fields">
              {wheelField('wheelbase', COPY.wheelbase, WHEEL_MIN_SPAN_IN, 24)}
              {wheelField('track', COPY.track, WHEEL_MIN_SPAN_IN, 24)}
            </div>
            <div className="ds-fields">
              {wheelField('forward', COPY.centreForward, -12, 12)}
              {wheelField('left', COPY.centreLeft, -12, 12)}
            </div>
          </>
        ) : sel ? (
          <div className="ds-fields">
            <NumberField
              label={COPY.forward}
              unit="in"
              value={sel.x}
              min={-12}
              max={12}
              step={WHEEL_STEP}
              digits={2}
              onCommit={(x) => onWheel(selectedWheel, { x, y: sel.y }, true)}
            />
            <NumberField
              label={COPY.left}
              unit="in"
              value={sel.y}
              min={-12}
              max={12}
              step={WHEEL_STEP}
              digits={2}
              onCommit={(y) => onWheel(selectedWheel, { x: sel.x, y }, true)}
            />
          </div>
        ) : null}
        {m.wheelSource === 'manual' ? (
          <div>
            <button type="button" className="ds-btn ghost small" onClick={() => onSetup({ wheels: null })}>
              {COPY.useDetected}
            </button>
          </div>
        ) : null}
      </div>
    </>
  );
}
