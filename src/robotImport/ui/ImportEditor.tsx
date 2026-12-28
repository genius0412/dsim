import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { GameSettings } from '../../game';
import type { GameId, ImportedMech, RobotSpec, Vec2 } from '../../types';
import { coerceSpec } from '../../sim/spawn';
import { bbIntakeKindOf, bbIsTurreted, bbLauncherOf } from '../../games/biobuzz/mechs';
import { BB_HOOD_DEFAULT_DEG } from '../../games/biobuzz/config';
import { decodeFixedLauncher } from '../../sim/fixedShot';
import { seasonFor } from '../../seasons';
import { FOCUSABLE } from '../../ui/PadNavLayer';
import { usePageTop } from '../../ui/pageScroll';
import { useCoarsePointer } from '../../ui/useCoarsePointer';
import { loadImporterEngine, type ImporterEngine } from '../engineLoader';
import type { ImportProgress, NormalisedModel, PreparedModel } from '../engine/importerEngine';
import type { LoadStage } from '../engine/load';
import { wheelDiameterMm } from '../drive';
import { defaultImportSetup, FULL_DETAIL as FULL_READ, isFullDetail, LIGHT_TRI_BUDGET as LIGHT_READ, orientKey, removalMovesFrame, transformParts, type MeshPart } from '../geometry';
import { coaxialBodies, isSpin, MOTION_FINDER, motionAsStored, mountedBodies } from '../motion';
import { drivePartNamed, motorKey } from '../motorNames';
import type { Found, MotionSearch, Search, WheelInputs } from '../findMoving';
import { askPersistentStorage, deleteRobot, getRobot, listRobots, newRobotId, putRobot } from '../library';
import { anonymiseGlbBlob } from '../glbNames';
import { editSaveId, planShareAdd } from '../libraryIds';
import { coerceImportSetup, readShareFile, setupAsStored, SHARE_MAX_FILE_BYTES, shareHeaderRefusal, type SharePayload } from '../shareFile';
import { STORED_MESH_TO_ROBOT, type HoodSetup, type ImportSetup, type LibraryRobot, type MotionGroup, type QuarterTurns, type WheelLayout } from '../types';
import { defaultMechFor, mechHandlesFor, mechRobotToModel, validateMechFor } from './placement';
import { invalidateImportedAssets, registerImportedAssets, unregisterImportedAssets } from '../../render/importedAssets';
import { COPY } from './copy';
import { boxForRow } from '../boxPick';
import { bodyColor, colorsFull, PART_COLORS_MAX, withColors } from '../partColors';
import { SolidIndex } from '../solids';
import { DrivetrainStep } from './DrivetrainStep';
import { dropDraft, flushDraft, forgetLiveDraft, keepDraft, liveDraft, onDraftSaveFailure, restoreDraft, type LiveDraft } from './draftStore';
import type { DropError, Phase } from './DropZone';
import {
  baseName,
  blocks,
  buildSpec,
  draftKey,
  frontAssumed,
  frontFromBuild,
  driveNumbers,
  layoutPatch,
  motionNames,
  moveWheel,
  rectangleWheels,
  buildFromCad,
  buildReadPlacements,
  buildReread,
  colorBodies,
  deleteBodies,
  frameMoved,
  floatingOffer,
  includeAllBodies,
  launchElementD,
  leaveOutBodies,
  followFrame,
  keepEditedMotion,
  launcherSwitch,
  withLauncherRows,
  measuredTurretRing,
  sameFrame,
  turretOnRing,
  withoutDefaults,
  defaultsIn,
  resetColors,
  restoreBodies,
  reviewItems,
  reviewSummary,
  savedSetup,
  driveFromSearch,
  groundPlateOut,
  plateKept,
  handChoices,
  setRectNumber,
  stepOf,
  wheelLayoutOf,
  type EditorDoc,
  type RectNumber,
  modelHasNoExtent,
  readFailureText,
  readKeepsBuild,
  stepAfterReread,
  readSetup,
  setupForReread,
  docForRead,
  foundRowsRemoved,
  autoDone as autoDoneOf,
  leaveGate,
  type ReadOpts,
  type ReviewItem,
  type StepIndex,
  MOVING_STEP,
  REVIEW_STEP,
} from './editorModel';
import {
  applyEdit,
  driveEdit,
  historyShortcut,
  lowerFirst,
  mechEdit,
  motionEdit,
  nextRedo,
  nextUndo,
  ownsUndo,
  redoDoc,
  setupEdit,
  undoDoc,
  foldAcrossRead,
  withEditMark,
  type EditHow,
} from './editorHistory';
import { downloadBytes, shareBytes, shareFileName } from './exportRobot';
import { checkImportFiles } from './fileSelection';
import { libraryChanged, postRobotNotice, takeHandedFiles } from './handoff';
import { ColorDialog } from './ColorDialog';
import { ConfirmDialog, DuplicateDialog } from './LibraryDialogs';
import { MechanismsStep } from './MechanismsStep';
import { ModelStep } from './ModelStep';
import { MotionPanel, type PickTarget, type ShotKey } from './MotionPanel';
import { addMotionRow, carryAims, editMotion, flipAim, flipFixedYaw, exitCleared, exitFromRobot, exitMemo, exitToRobot, exitPatch, exitWhich, followRow, partCentre, pickHingePin, rememberAims, setAim, setFixedYaw, SHOT_EDIT, shotArrows, turretAimFor, turretShotDeg, withMotionAdded, hiddenOn, hideMore, NO_HIDDEN, type HiddenParts, type TurretAim } from './motionList';
import { anyEdits, axlePatch, canonRows, chosenSpec, editHood, edits, hoodEdited, linePatch, pickHood, isolateHidden, resetHood, tidyEdits, trustOf, type Trust } from './motionEdits';
import { partEntries, partState, type PartState } from './partsModel';
import { cameHome, carryDetail, detailMap, foldHome, mapBodies, parkedParts, readHere, type DetailRead } from './detailCarry';
import { askOnce, basisIn, basisKey, buildAgain, buildKey, buildSeen, clearDoc, findKey, foundBasis, forItsBuild, foundBehind, foundOf, hashOf, keptReads, kindDoc, landFailed, landFound, lateWanted, listBehind, restoredDoc, seekFound, settleUndo, specDoc, tidied, tidyTrust, trustDoc, withTrust, type Ask, type MotionAnswer, type SeekIO } from './foundSearch';
import { TunePanel } from './TunePanel';
import { driveTuneFields, mechTuneFields } from './tuneFields';
import { PreviewPane } from './PreviewPane';
import { AIM, buildHandles, firstHandle, moveHandle, splitKey } from './mechMove';
import { ReviewStep } from './ReviewStep';
import { TopDownMap } from './TopDownMap';
import './../../ui/importer.css';

/**
 * THE ROBOT IMPORT EDITOR — `/<game>/configure/robot/import[/<id>]`, a lazy chunk (lane 4 spec §2).
 *
 * One screen: a step rail (Model · Drivetrain · Mechanisms · Moving parts · Review), the step's panel, and a
 * persistent preview. The document it edits (`EditorDoc`) lives in the draft store, not in this
 * component: a test drive unmounts the editor and the way back remounts it, and a reload restores it
 * from IndexedDB, so neither loses a thing.
 *
 * The engine (three.js, the loaders) is fetched on the first file, a draft resume or a re-open —
 * never on an empty editor.
 *
 * THE STATES A PLAYER CAN BE IN, and the way out of each (all of them a real button: mouse, keyboard
 * and pad reach every one). `phase` = a file is being read, `error` = what the last read or drop said,
 * `model` = a model is in the draft, `m` = it has been measured.
 *
 *   no model, no phase ........ the drop box. Out: choose a file (button), Back.
 *   phase ..................... the drop box's progress. Out: Cancel (stops the workers), Back (stops them
 *                               too, and leaves no draft behind), and, once a model exists, Discard.
 *   no model, error ........... the drop box with the sentence. Out: Choose another file, the error's own
 *                               action (Try again, Set it up for …), Back.
 *   model, error .............. the Model step as usual under a banner (`ModelStep`). Out: Dismiss, the
 *                               banner's own action, any step button; the error also clears when the player
 *                               leaves the Model step, and when a new read starts.
 *   model, not measured ....... "Measuring…" while the measure worker answers. A measurement that fails (the
 *                               worker threw, `normalise` threw, the engine never loaded) ends it: the error
 *                               says so, with Choose another file, Try again for the engine, Undo, Discard
 *                               and Back. Cancel on "Measuring…" is the same exit, not a dead button.
 *   model, no extent .......... a model with no triangles or no finite vertex (a damaged stored draft) is
 *                               measured but is not a robot (`modelHasNoExtent`): it ends like a measurement
 *                               that failed, with the same sentence and the same exits; a file read fresh that
 *                               comes out so says the first read's measurement sentence over the drop box. A
 *                               model the player emptied (every part deleted or left out) is not this.
 *   a read in flight .......... Save, Export and Test drive wait (their title says why); everything else is
 *                               live, and a read that lands after the editor left, or after a save, is ignored.
 *                               A Detail re-read (the same file again) lands on the step the player is on
 *                               (`stepAfterReread`: the Model step only if the new model has no footprint);
 *                               a new file starts on the Model step, and so does a draft read back from disk.
 *   a render throws ........... `EditorBoundary`: Back to Robot (the draft is kept and resumes on the Model
 *                               step) or Discard this import.
 *
 * LEAVING (Back, a route change, a save, a discard) stops what is running: the read is aborted (its worker
 * pool, up to six occt readers, otherwise ran on for minutes and then wrote a draft nobody asked for) and
 * the draft is written. Once it is on this device the in-memory copy and the engine's measure worker are
 * let go (`forgetLiveDraft`, `releaseModel`): the whole prepared model, every triangle at Full detail,
 * stayed in memory for the session after Back. A TEST DRIVE is the one exception: it comes straight back
 * to this document, so nothing is stopped and nothing is let go.
 */
export interface ImportEditorProps {
  settings: GameSettings;
  /** the library robot being edited, or null for a new import */
  editId: string | null;
  onBack: () => void;
  /** saved (or added from a share file): the App makes it active and goes back to the robot page */
  onSaved: (spec: RobotSpec) => void;
  onTestDrive: (spec: RobotSpec) => void;
}


/** focus to restore when the editor comes back from a test drive */
let focusOnReturn: string | null = null;
/** the engine module once loaded, so a remount (the way back from a test drive) has it on its
 *  first render instead of flashing the empty Model step while `import()` resolves again */
let engineCache: ImporterEngine | null = null;
/** editors mounted per draft key: an editor that leaves lets its draft's memory go only when no other has
 *  taken the key over (StrictMode's rehearsal remount, a Resume that beat the flush) */
const mountedEditors = new Map<string, number>();

const STAGE_LABEL = (stage: LoadStage, file: string): string => {
  const p = COPY.phase[stage];
  return typeof p === 'function' ? p(file) : p;
};

/** an error for a share file that cannot be used as it is: told apart from a failure of this device's own */
function fileProblem(message: string): Error {
  const e = new Error(message);
  e.name = 'ShareFileProblem';
  return e;
}

/** is this build's launcher ONE turret (its placement is the turret's centre, `turretOnRing`)? */
function singleTurret(game: GameId, spec: RobotSpec): boolean {
  if (game === 'biobuzz') return bbLauncherOf(spec, BB_HOOD_DEFAULT_DEG).kind === 'turret';
  if (game === 'chain') return spec.scoreMode === 'turret';
  return !decodeFixedLauncher(spec);
}

/** does this build's launcher sit on a turret (so a turret is worth looking for in the model)? */
function turretBuild(game: GameId, spec: RobotSpec): boolean {
  if (game === 'biobuzz') return bbIsTurreted(bbLauncherOf(spec, BB_HOOD_DEFAULT_DEG));
  if (game === 'chain') return spec.scoreMode === 'turret' || spec.scoreMode === 'twinturret';
  return !decodeFixedLauncher(spec);
}

/** the drop box's line for an import stage reported by the engine (worker or not); at Full detail
 *  nothing the player sees is simplified, so that stage says it is preparing the triangles */
const progressLabel = (p: ImportProgress, file: string, full: boolean): string =>
  p.stage === 'simplify'
    ? (full ? COPY.phase.prepare : COPY.phase.simplify)((p.tris ?? 0).toLocaleString('en-US'))
    : p.stage === 'measure'
      ? COPY.phase.measure
      : STAGE_LABEL(p.stage, file);

/** a measurement still running after this long says so; a shorter one would only flicker */
const MEASURING_NOTICE_MS = 300;

/** prefers-reduced-motion, kept current: the Moving parts step then shows a part's two end poses on demand
 *  instead of looping it */
function useReducedMotion(): boolean {
  const q = '(prefers-reduced-motion: reduce)';
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(q).matches);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(q);
    const on = (): void => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduced;
}

/** the shortcuts the Undo and Redo titles name: ⌘ on a Mac, Ctrl elsewhere */
const MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

function freshDoc(settings: GameSettings, key: string, editId: string | null): EditorDoc {
  const base: RobotSpec = { ...settings.spec };
  delete base.imported;
  return {
    v: 1,
    key,
    game: settings.game,
    id: editId ?? newRobotId(),
    editId,
    step: 0,
    setup: defaultImportSetup({ massLb: settings.spec.massLb }),
    detected: null,
    mech: null,
    spec: base,
    source: null,
    savedModel: false,
    created: null,
    sourceName: null,
    updated: Date.now(),
  };
}

/**
 * A THROW WHILE THE EDITOR DRAWS must not strand the draft (MIMPUI-10). The shell's boundary offers only
 * Home, the draft restored on the next visit at the step it was left on, and Discard lives inside the
 * editor, so a draft that crashed its step crashed again each time. This one is inside the editor: it says
 * so, offers the robot page (a draft resumes on the Model step, the one a crash in another step does not
 * reach) and Discard, which asks first, because it removes minutes of reading. A different draft key
 * draws the editor again.
 */
class EditorBoundary extends Component<
  { resetKey: string; onBack: () => void; children: ReactNode },
  { failed: boolean; key: string; confirm: boolean; busy: boolean }
> {
  state = { failed: false, key: this.props.resetKey, confirm: false, busy: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: { resetKey: string }, state: { key: string }): { failed: boolean; key: string; confirm: boolean } | null {
    return props.resetKey === state.key ? null : { failed: false, key: props.resetKey, confirm: false };
  }

  componentDidCatch(err: unknown): void {
    console.warn('[import] Couldn’t draw the editor.', err);
  }

  private discard = async (): Promise<void> => {
    const k = this.props.resetKey;
    this.setState({ busy: true });
    // whatever of the draft is still in memory, and the engine's copy of its model, go with it
    const gone = liveDraft(k);
    try {
      await dropDraft(k);
      if (gone?.model) engineCache?.releaseModel(gone.model);
      if (gone) unregisterImportedAssets(gone.doc.id);
    } catch (e) {
      console.warn('[import] discard failed', e);
    }
    this.props.onBack();
  };

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    const { confirm, busy } = this.state;
    return (
      <>
        <div className="ds-head">
          <button type="button" className="ds-back" onClick={this.props.onBack}>
            {COPY.back}
          </button>
        </div>
        <div className="ds-empty" role="alert">
          <p className="big">{COPY.crashBig}</p>
          <p>{confirm ? (this.props.resetKey.endsWith(':new') ? COPY.discardBodyNew : COPY.discardBodyChanges) : COPY.crashText}</p>
          {confirm ? (
            <>
              <button type="button" className="ds-btn danger" disabled={busy} onClick={() => void this.discard()}>
                {COPY.discard}
              </button>
              <button type="button" className="ds-btn" disabled={busy} onClick={() => this.setState({ confirm: false })}>
                {COPY.cancel}
              </button>
            </>
          ) : (
            <>
              <button type="button" className="ds-btn" onClick={this.props.onBack}>
                {COPY.backToRobot}
              </button>
              <button type="button" className="ds-btn danger" onClick={() => this.setState({ confirm: true })}>
                {COPY.discardThis}
              </button>
            </>
          )}
        </div>
      </>
    );
  }
}

export default function ImportEditor(props: ImportEditorProps) {
  return (
    <EditorBoundary resetKey={draftKey(props.settings.game, props.editId)} onBack={props.onBack}>
      <ImportEditorInner {...props} />
    </EditorBoundary>
  );
}

function ImportEditorInner({ settings, editId, onBack, onSaved, onTestDrive }: ImportEditorProps) {
  const game = settings.game;
  const key = draftKey(game, editId);
  const [draft, setDraftState] = useState<LiveDraft | null>(() => liveDraft(key));
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const [eng, setEng] = useState<ImporterEngine | null>(engineCache);
  const engRef = useRef<ImporterEngine | null>(engineCache);
  const [notFound, setNotFound] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [phase, setPhase] = useState<Phase | null>(null);
  const [error, setError] = useState<DropError | null>(null);
  /** files handed from the robot page; kept here until Detail is chosen in the editor */
  const [pendingFiles, setPendingFiles] = useState<File[] | null>(null);
  const [wheelDrag, setWheelDrag] = useState<Vec2[] | null>(null);
  const [selWheel, setSelWheel] = useState(0);
  const [selHandle, setSelHandle] = useState<string | null>(null);
  /** the files the model was read from, while the editor is open: a new detail re-reads them */
  const sourceFiles = useRef<File[] | null>(null);
  /** the moving part being picked in the preview, or null; and whether the preview runs them */
  const [activeMotion, setActiveMotion] = useState<number | null>(null);
  /** the moving part whose row is under the pointer, shown while none is selected */
  const [hoverMotion, setHoverMotion] = useState<number | null>(null);
  const [pickTarget, setPickTarget] = useState<PickTarget>('bodies');
  const [playing, setPlaying] = useState(false);
  /** the open Shot entry on the Moving parts step, and, under reduced motion, which end the selected part is shown at */
  const [openShot, setOpenShot] = useState<ShotKey | null>(null);
  // the hood entry open (its parts are what a click picks), the first part of an axle through two, and the part
  // active in the parts list (tinted in the view)
  const [hoodOpen, setHoodOpen] = useState(false);
  const [lineFirst, setLineFirst] = useState<number | null>(null);
  const [listFocus, setListFocus] = useState<number | null>(null);
  const [motionPose, setMotionPose] = useState<'start' | 'end'>('start');
  const reducedMotion = useReducedMotion();
  /** parts hidden in the preview while a row is picked, so a part behind or inside them can be clicked, kept
   *  with the model they were hidden on (`hiddenOn`); and whether a click hides a part (Alt-click always does) */
  const [hiddenSet, setHiddenSet] = useState<HiddenParts>(NO_HIDDEN);
  const [hideMode, setHideMode] = useState(false);
  /** Isolate: only the open row's parts shown (`isolateHidden`), with what it rides on (`carrier`); kept with the
   *  model and the row it was asked on, and cleared with the hidden parts. View state, never in the document */
  const [isolate, setIsolate] = useState<{ of: unknown; row: number; carrier: boolean } | null>(null);
  /** each turret's turn as last seen, by its parts (`rememberAims`), so a search carries it to the same turret */
  const aimMemo = useRef<TurretAim[]>([]);
  /** the rows the open row and Shot entry were opened on (`followRow`) */
  const motionSeen = useRef<MotionGroup[] | undefined>(undefined);
  /** the Model step's Delete parts mode, and the bodies selected in it */
  const [deleting, setDeleting] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
  /** Box select, per place it is offered: on where the drag only selects and a mouse has a second button to turn the
   *  view with, off where it edits a moving part */
  const coarse = useCoarsePointer();
  const [boxOn, setBoxOn] = useState({ model: !coarse, moving: false });
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<
    | { kind: 'discard' }
    | { kind: 'dup'; name: string; replace: () => void; keepBoth: () => void }
    | { kind: 'clear' }
    | { kind: 'color' }
    | null
  >(null);
  const gen = useRef(0);
  /** the import in flight: aborting it terminates its workers (Cancel, a new drop, leaving) */
  const importAbort = useRef<AbortController | null>(null);
  const pendingFocus = useRef<string | null>(null);
  /** set when the editor leaves for a test drive, which comes straight back to this document: nothing is
   *  stopped and nothing let go on that way out */
  const leavingForDrive = useRef(false);
  /** the files the robot page handed over, held while the boot reads the stored draft (see the boot effect) */
  const handedFiles = useRef<File[] | null>(null);
  /** the model whose measurement was given up on (the worker threw, or the player cancelled "Measuring…") */
  const [failedFor, setFailedFor] = useState<unknown>(null);
  /** an EDIT's unsaved changes came back from this device (MIMPUI-15): said in the status line until the next edit */
  const [restoredNote, setRestoredNote] = useState(false);
  /** the importer engine would not load, with a draft restored: there is nothing to measure it with */
  const [engineDown, setEngineDown] = useState(false);

  const setDraft = useCallback((d: LiveDraft | null) => {
    draftRef.current = d;
    setDraftState(d);
    if (d) keepDraft(d);
  }, []);
  /**
   * Edit the document (and keep the draft). An edit is the PLAYER's unless it says `'auto'`: it goes
   * on the undo history (`editorHistory.ts`), named by `how.label`, and quick repeats with the same
   * `how.key` are one step. `'auto'` is what the editor does by itself (placements defaulting in, the
   * moving parts found, a step change, a re-read putting back what it kept): applied, never recorded,
   * and the redo stack is left alone, so an effect that runs again after an undo changes neither stack.
   */
  const update = useCallback(
    (fn: (d: EditorDoc) => EditorDoc, how: EditHow = {}) => {
      const cur = draftRef.current;
      if (!cur) return;
      const r = applyEdit(cur.doc, cur.history, fn, how, Date.now());
      if (r) {
        // the player changed something: what the restore said is no longer news (the editor's own edits are 'auto'),
        // and the document is now worth keeping as a draft (`EditorDoc.edited`)
        if (how !== 'auto') setRestoredNote(false);
        // what was changed since a Detail change is made to the choices kept for the Detail before at once (`foldHome`)
        const [mdl, at] = [cur.model as PreparedModel | null | undefined, r.doc.readAt];
        const setup = mdl && at !== undefined ? foldHome(r.doc.setup, () => readHere(mdl, at), r.doc.reads) : r.doc.setup;
        if (setup !== r.doc.setup) r.doc = { ...r.doc, setup };
        setDraft({ ...cur, doc: withEditMark(r.doc, how), history: r.history });
      }
    },
    [setDraft],
  );

  const ensureEngine = useCallback(async (): Promise<ImporterEngine> => {
    if (engRef.current) return engRef.current;
    const e = await loadImporterEngine();
    engineCache = e;
    engRef.current = e;
    setEng(e);
    return e;
  }, []);

  // ---- reading files ---------------------------------------------------------------------

  /** read dropped files into a prepared model and a fresh measurement. A new file starts the undo
   *  history empty; `keepHistory` (a new Detail, the same file read again) keeps it */
  const readModel = useCallback(
    async (
      files: File[],
      opts: ReadOpts & { spec?: RobotSpec; keepSource?: EditorDoc['source']; partNames?: LibraryRobot['partNames'] } = {},
    ) => {
      const my = ++gen.current;
      // one import at a time: a new drop stops the last one's workers
      importAbort.current?.abort();
      const abort = new AbortController();
      importAbort.current = abort;
      const name = files[0]?.name ?? '';
      setError(null);
      setActionError(null);
      setRestoredNote(false); // a file read over the draft replaces what was restored
      setPhase({ title: name, label: COPY.phase.engine });
      let e: ImporterEngine;
      try {
        e = await ensureEngine();
      } catch (err) {
        console.warn('[import] engine failed to load', err);
        if (my === gen.current) {
          setPhase(null);
          setError({ text: COPY.engineFailed, extra: { label: COPY.tryAgain, run: () => void readModel(files, opts) } });
        }
        return;
      }
      let stepStart = 0;
      // the model once it is read, and whether the step now running is its measurement: the catch below
      // lets the model (and the measure worker holding a copy of it) go, and says which of the two failed
      let held: PreparedModel | null = null;
      let measuring = false;
      try {
        // read, weld and simplify in the import worker; the main thread only paints the progress
        const budget = opts.setup?.triBudget ?? draftRef.current?.doc.setup.triBudget ?? defaultImportSetup().triBudget;
        const full = isFullDetail(budget);
        const prepared = await e.importModel(files, {
          budget,
          // a zip is a CAD import for its STEP (`fileSelection.ts`), whatever else is in it
          zipFormats: ['step'],
          signal: abort.signal,
          onProgress: (p) => {
            if (my !== gen.current) return;
            // a big STEP reads for minutes: once a quarter of it is read, say how long is left (any
            // earlier, the pieces still in flight make the guess run long: 4 min for a 70 s read)
            if (p.stage === 'step-parse' && !stepStart) stepStart = performance.now();
            const elapsed = stepStart ? (performance.now() - stepStart) / 1000 : 0;
            const left = p.stage === 'step-parse' && p.frac && p.frac >= 0.25 && p.frac < 1 && elapsed >= 10 ? (elapsed * (1 - p.frac)) / p.frac : null;
            setPhase({ title: name, label: left === null ? progressLabel(p, name, full) : COPY.phase.stepLeft(name, left), frac: p.frac });
          },
        });
        if (my !== gen.current) return;
        held = prepared;
        measuring = true;
        // a saved robot's stored mesh names no part: the parts list reads the names kept on this device (its
        // library record's, `LibraryRobot.partNames`; on a Detail re-read, the model's it replaces)
        // ⚠️ A DETAIL RE-READ CARRIES THE PLAYER'S WORK BY POSITION (`detailCarry.ts`): the old read's bodies to this
        // one's (ids name other solids at another Detail), from the boxes of every body in the file's own frame
        const oldModel = opts.keepHistory ? ((draftRef.current?.model as PreparedModel | null | undefined) ?? null) : null;
        // the reads the setup names (`DetailRead`): the one replaced, each kept for what was named at it, and this one;
        // each thing is matched from the read it was named at (`carryDetail`), so A -> B -> A gives A back
        const was0 = draftRef.current?.doc;
        const atOld = was0?.readAt ?? (oldModel?.fullDetail ? FULL_READ : LIGHT_READ);
        const readNew: DetailRead | null = oldModel ? readHere(prepared, budget) : null;
        const reads = new Map<number, DetailRead>((was0?.reads ?? []).map((r) => [r.at, r]));
        if (oldModel) reads.set(atOld, readHere(oldModel, atOld));
        const mapOf = (at: number): ReadonlyMap<number, readonly number[]> | null => {
          const r = reads.get(at);
          return r && readNew ? detailMap(r, readNew) : null;
        };
        const carryMap = oldModel ? mapOf(atOld) : null;
        // the way back too, for the changes made after it (`foldHome`): not on the first of them
        if (readNew && carryMap) detailMap(readNew, reads.get(atOld)!);
        const keptNames = opts.partNames ?? (opts.keepHistory ? oldModel?.partNames : undefined);
        if (!prepared.partNames?.length && keptNames?.length) {
          prepared.partNames = keptNames.map((n) => ({ name: n.name, bodies: carryMap ? mapBodies(carryMap, n.bodies) : [...n.bodies] })).filter((n) => n.bodies.length);
        }
        /** the document's setup through the map, the plate the read deleted by itself left out (it is found again) */
        const carried = (d: EditorDoc, key?: string | null): ImportSetup => carryDetail({ ...d.setup, removed: handChoices(d).removed }, { D: atOld, E: budget, mapOf, key });
        /** the document's setup on this read, and whether that is the one it had here before (`cameHome`): only when
         *  the list as found kept with it answers the search the build asks for now, on this model */
        const landingOn = async (d: EditorDoc): Promise<{ setup: ImportSetup; home: boolean }> => {
          const note = d.setup.detailHome?.key;
          if (note !== undefined && cameHome({ ...d.setup, removed: handChoices(d).removed }, budget, note)) {
            const back: ImportSetup = { ...carried(d, note), triBudget: budget };
            if (prepared.solids) back.solids = prepared.solids;
            const x = await foundInputs({ ...d, setup: back }, prepared);
            if (x?.key === note) return { setup: back, home: true };
          }
          return { setup: { ...carried(d, null), triBudget: budget }, home: false };
        };
        setPhase({ title: name, label: COPY.phase.measure });
        const cur = draftRef.current;
        let baseDoc = cur?.doc ?? freshDoc(settings, key, editId);
        // a new file is a new robot: everything about how it stands, where its wheels are and what
        // moves is found again (`readSetup`), unless the caller says otherwise. A saved robot's stored
        // mesh is made without its deleted parts, and its body ids are not the file's
        let setup = readSetup(baseDoc.setup, opts);
        // the deleted and left-out parts are measured without, so they are carried before the measurement
        const MEASURED = ['removed', 'apart'] as const;
        const withMeasured = (to: ImportSetup, from: ImportSetup): ImportSetup => {
          const out: ImportSetup = { ...to };
          for (const k of MEASURED) {
            if (from[k]) out[k] = from[k];
            else delete out[k];
          }
          return out;
        };
        if (carryMap) setup = withMeasured(setup, carried(baseDoc));
        // the first measurement in the measure worker; `normalise` then answers from its cache
        await e.prepareMeasure(prepared, setup);
        if (my !== gen.current) {
          e.releaseModel(prepared);
          return;
        }
        let n = e.normalise(prepared, setup);
        // a front found in the geometry turns the robot to it, once, as the file is read. A saved
        // robot's stored mesh knows its front, and a setup that names a yaw keeps it.
        const front = n.measurement.front;
        const findFront = !opts.savedModel && opts.setup?.yaw === undefined;
        if (findFront && front.detected && front.yaw !== setup.yaw) {
          setup = { ...setup, yaw: front.yaw };
          await e.prepareMeasure(prepared, setup);
          if (my !== gen.current) {
            e.releaseModel(prepared);
            return;
          }
          n = e.normalise(prepared, setup);
        }
        // a model with no extent is a measurement that failed, said as one (W-2): `measuring` is still true,
        // so the catch gives it the measurement's sentence and lets the model go
        if (modelHasNoExtent(n.measurement, setup)) throw new Error('the model has no extent');
        const model = prepared;
        // ⚠️ THE MODEL LANDS ON THE DOCUMENT AS IT IS NOW, not as it was when the read began: the step rail
        // stays live during a read, and an edit made meanwhile (a rename, the drivetrain, a placement) was
        // put back to the old document. What names the old read's bodies is carried onto this read by position
        // (`carryDetail`); what has no body here is parked with the thing it belongs to, and counted (`parkedParts`)
        const read = { setup, n };
        let home = false;
        let keepPlate = false;
        let plate: number[] | undefined;
        // ...and again when the document changed while this was worked out
        for (;;) {
          ({ setup, n } = read);
          baseDoc = draftRef.current?.doc ?? baseDoc;
          if (opts.keepHistory && carryMap) {
            const before = setup;
            ({ setup, home } = await landingOn(baseDoc));
            if (my !== gen.current) {
              e.releaseModel(prepared);
              return;
            }
            // deleted or left out during the read: measured again with them
            if (MEASURED.some((k) => JSON.stringify(before[k]) !== JSON.stringify(setup[k]))) {
              await e.prepareMeasure(prepared, setup);
              if (my !== gen.current) {
                e.releaseModel(prepared);
                return;
              }
              n = e.normalise(prepared, setup);
            }
          } else if (opts.keepHistory) setup = setupForReread(baseDoc.setup, setup.triBudget);
          // which bodies are one CAD solid: the read says, except a saved robot's stored mesh, whose setup does
          if (!opts.savedModel && prepared.solids) setup = { ...setup, solids: prepared.solids };
          // a file's ground plate is deleted as it is read (`groundPlateOut`); a saved robot's stored mesh has none,
          // and a Detail re-read leaves in a plate the player brought back (`plateKept`)
          keepPlate = plateKept(baseDoc, !!opts.keepHistory);
          plate = !opts.savedModel && !keepPlate && n.measurement.plate?.length ? [...n.measurement.plate] : undefined;
          if (plate) {
            setup = groundPlateOut(setup, plate);
            await e.prepareMeasure(prepared, setup);
            if (my !== gen.current) {
              e.releaseModel(prepared);
              return;
            }
            n = e.normalise(prepared, setup);
          }
          if ((draftRef.current?.doc ?? baseDoc) === baseDoc) break;
        }
        const spec = opts.spec ?? baseDoc.spec;
        // a re-read of the same file keeps how its front was found (detected or assumed, and any turn since),
        // or the re-read, which keeps the setup's yaw, would call an assumed front detected
        const keptFront = opts.keepHistory && baseDoc.detected ? { yaw: baseDoc.detected.yaw, front: baseDoc.detected.front, cue: baseDoc.detected.cue } : null;
        const doc: EditorDoc = {
          // a new robot's build and placements are read from it again (`docForRead`): the last model's,
          // written in ITS frame, are not carried (a build search that failed used to default around them)
          ...docForRead(baseDoc, opts),
          // the read this model is: every body id in the setup names one of its bodies (`restoreDoc`)
          readId: (baseDoc.readId ?? 0) + 1,
          // carried rows are looked for again with the player's kept (`EditorDoc.carry`); back at the Detail before
          // with nothing changed, the choices as they were there need no search (`cameHome`)
          carry: carryMap && setup.motion !== undefined && !home ? true : undefined,
          // the Detail this model was read at, and the other reads the setup still names (device only)
          readAt: budget,
          reads: carryMap ? keptReads(setup, reads) : opts.keepHistory ? baseDoc.reads : undefined,
          plateOut: plate,
          plateKept: keepPlate ? true : undefined,
          // the same file read again (a Detail change) leaves the player on the step they are on (W-3); any
          // other read starts on the Model step
          step: opts.keepHistory ? stepAfterReread(baseDoc.step, n.measurement) : 0,
          setup,
          detected: {
            units: n.measurement.units,
            up: n.measurement.up,
            yaw: setup.yaw,
            front: findFront ? (front.detected ? 'detected' : 'assumed') : undefined,
            cue: findFront && front.detected ? front.cue : null,
            ...(keptFront ?? {}),
          },
          // the same file read again keeps its placements (MODEL frame, moved by `followFrame`); any other
          // read places them again
          mech: opts.keepHistory ? baseDoc.mech : null,
          // a NEW import is named after its file; an edit keeps its name
          spec: { ...spec, name: opts.spec?.name ?? (baseDoc.editId ? spec.name : baseName(model.name)) },
          source: opts.keepSource ?? {
            name: model.name,
            format: model.format,
            bytes: model.bytes,
            trisIn: model.trisIn,
            trisOut: prepared.trisOut,
          },
          sourceName: model.name,
          savedModel: !!opts.savedModel,
          // a file the player read is a change to the document; a saved robot's stored mesh read back in is not
          edited: opts.savedModel ? baseDoc.edited : (true as const),
          // a new file's mechanisms are read from it again; a re-read of the same one keeps what was set
          cadBuild: readKeepsBuild(opts) ? baseDoc.cadBuild : undefined,
          notes: model.notes.length ? model.notes : undefined,
          updated: Date.now(),
        };
        const replaced = draftRef.current?.model;
        if (replaced && replaced !== prepared) e.releaseModel(replaced as PreparedModel);
        setActiveMotion(null);
        setPlaying(false);
        setDeleting(false);
        setSelected([]);
        setHoverMotion(null);
        // the parts hidden while picking stay hidden on the new read; a remembered turret's turn keeps its parts
        if (carryMap && replaced) {
          setHiddenSet((h) => (h.of === replaced && h.bodies.length ? { of: prepared, bodies: mapBodies(carryMap, h.bodies) } : h));
          aimMemo.current = aimMemo.current.map((a) => ({ ...a, bodies: mapBodies(carryMap, a.bodies) })).filter((a) => a.bodies.length);
        }
        sourceFiles.current = opts.savedModel ? null : files;
        held = null; // the draft owns it from here
        // a re-read keeps the history, without the steps it left with nothing to do (`foldAcrossRead`)
        setDraft({ doc, model: prepared, modelStored: false, baked: null, history: opts.keepHistory ? foldAcrossRead(draftRef.current?.history, baseDoc) : undefined });
        setPhase(null);
      } catch (err) {
        // a model that was read but never became the draft's: its measure worker holds a copy of every
        // triangle, and nothing else will ever let it go (the engine keeps the last two models)
        if (held) e.releaseModel(held);
        if (my !== gen.current || (err instanceof Error && err.name === 'AbortError')) return;
        // the kind of failure only: an import's sentence can name the file's parts, which stay off the log (`glbNames.ts`)
        console.warn('[import] read failed', err instanceof Error ? `${err.name}${(err as { code?: string }).code ? ` (${(err as { code?: string }).code})` : ''}` : typeof err);
        setPhase(null);
        // a measurement that threw is not the file's fault and exporting it again cannot change it (RI-03): it
        // gets a sentence of its own, with what can help (memory is the usual cause)
        const budget = opts.setup?.triBudget ?? draftRef.current?.doc.setup.triBudget ?? defaultImportSetup().triBudget;
        const msg = readFailureText(err, measuring, name, isFullDetail(budget), opts.keepHistory);
        // the reader that did not load (a dropped connection) is worth another go; a file it could
        // not read is not, and its sentence already says what to export instead
        const retry = err instanceof Error && (err as { code?: string }).code === 'step-reader';
        setError({ text: msg, extra: retry ? { label: COPY.tryAgain, run: () => void readModel(files, opts) } : undefined });
      }
    },
    [ensureEngine, settings, key, editId, setDraft],
  );

  /** a `.glb` that carries a DSIM setup goes straight into the library */
  const addShared = useCallback(
    async (file: File, payload: SharePayload) => {
      const my = ++gen.current;
      // one import at a time: a share file added stops a read in flight, as a new drop does, and is
      // itself stoppable (Cancel, Back, a new drop): its import worker used to run on whatever the player did
      importAbort.current?.abort();
      const abort = new AbortController();
      importAbort.current = abort;
      setError(null);
      if (payload.game !== game) {
        setPhase(null); // the read it stopped has no more to say
        const season = seasonFor(game).name;
        setError({
          text: COPY.wrongGame(payload.name, season, seasonFor(payload.game).name),
          extra: {
            label: COPY.setUpFor(season),
            // the parts left out of the footprint are the stored mesh's own bodies, so they carry over
            run: () => void readModel([file], { setup: { units: 'm', up: '+y', yaw: 0, drive: payload.setup.drive, apart: payload.setup.apart }, savedModel: true }),
          },
        });
        return;
      }
      setPhase({ title: file.name, label: COPY.phase.adding(payload.name) });
      try {
        const e = await ensureEngine();
        const spec: RobotSpec = { ...coerceSpec(payload.spec, undefined, game), name: payload.name.slice(0, 24) };
        // a robot the checks refuse (`coerceImported`) is the FILE's problem, not a failure to prepare the model
        if (!spec.imported) throw fileProblem('share file without an import');
        // read in the import worker (a share file holds every triangle of a Full robot, tens of MB),
        // at a budget no file reaches: nothing simplified, nothing measured, only the pictures drawn
        const model = await e.importModel([file], { budget: Number.MAX_SAFE_INTEGER, signal: abort.signal });
        const robotParts = transformParts(model.parts, STORED_MESH_TO_ROBOT);
        const top = await e.renderTop(robotParts, spec.imported.hull);
        const thumb = await e.renderThumb(robotParts);
        if (my !== gen.current) return;
        const now = Date.now();
        // the file's own id names the robot only inside the file: this device's copy gets a fresh
        // one (see `LibraryRobot.sharedFrom`), and a copy already added from it is offered for
        // replacement under ITS id — UNLESS it is the account's active robot arriving on a second
        // device, which keeps the active id (`planShareAdd`, `libraryIds.ts` has the rule)
        const fileId = spec.imported.id;
        // a share file from a build from before carries its parts' names: stored without them (`glbNames.ts`)
        const mesh = (await anonymiseGlbBlob(file)) ?? file;
        if (my !== gen.current) return;
        const record = (s: RobotSpec): LibraryRobot => ({
          id: s.imported!.id,
          game,
          spec: s,
          mesh,
          top,
          thumb,
          source: { name: file.name, format: 'glb', bytes: file.size, trisIn: model.trisIn, trisOut: model.trisIn },
          setup: { ...payload.setup, units: 'm', up: '+y', yaw: 0 },
          sharedFrom: fileId,
          created: now,
          updated: now,
        });
        const finish = async (s: RobotSpec, retire: string | null = null): Promise<void> => {
          setDialog(null);
          const r = await putRobot(record(s));
          setPhase(null);
          if (!r.ok) {
            setError({ text: r.message });
            return;
          }
          // an older copy of the same robot under another id is replaced, not kept beside it
          if (retire && retire !== s.imported!.id) {
            await deleteRobot(retire);
            invalidateImportedAssets(retire);
          }
          invalidateImportedAssets(s.imported!.id);
          libraryChanged();
          postRobotNotice(COPY.added(s.name));
          onSaved(s);
        };
        const withId = (id: string, name = spec.name): RobotSpec => ({ ...spec, name, imported: { ...spec.imported!, id } });
        const listed = await listRobots(game);
        const plan = planShareAdd(spec.imported, settings.spec.imported, listed.ok ? listed.value : [], (e) => e.spec.imported);
        if (plan.kind === 'adopt') {
          // the account's active robot, arriving on this device: the file brings its MODEL, and the
          // robot stays the account's spec as it is, id included — so the synced spec resolves here
          // AND on the device it came from, and nothing new syncs back
          await finish({ ...settings.spec }, plan.retire);
          return;
        }
        if (plan.kind === 'ask') {
          const have = plan.have;
          setDialog({
            kind: 'dup',
            name: spec.name,
            replace: () => void finish(withId(have.id)),
            keepBoth: () => void finish(withId(newRobotId(), `${spec.name.slice(0, 22)} 2`)),
          });
          return;
        }
        await finish(withId(newRobotId()));
      } catch (err) {
        // cancelled, left, or replaced by a newer read: whoever did it has said what to show
        if (my !== gen.current || (err instanceof Error && err.name === 'AbortError')) return;
        console.warn('[import] share file failed', err);
        setPhase(null);
        // an unreadable mesh or a refused robot is the file's: re-trying or reloading cannot change it
        const theFile = err instanceof Error && (err.name === 'ImportError' || err.name === 'ShareFileProblem');
        setError({ text: theFile ? COPY.shareUnreadable(file.name) : COPY.bakeFailed });
      }
    },
    [game, ensureEngine, readModel, onSaved],
  );

  /** may these files be imported (`fileSelection.ts`)? A zip's directory is read by the engine */
  const checkFiles = useCallback(
    (files: readonly File[]) => checkImportFiles(files, async (zip) => (await ensureEngine()).zipFileNames(zip)),
    [ensureEngine],
  );

  /** CAD imports are STEP, or a zip holding one. A GLB is accepted only when it is a valid DSIM share
   *  file. `budget` is the Detail the drop box chose (absent: the document's) */
  const onFiles = useCallback(
    async (files: File[], budget?: number) => {
      if (!files.length) return;
      const sel = await checkFiles(files);
      if (!sel.ok) {
        setError({ text: sel.text });
        return;
      }
      if (sel.kind === 'share') {
        try {
          // THE HEADER BEFORE THE FILE (IMPUI-08): a dropped .glb was read whole before anything about it was
          // checked, so a multi-gigabyte file named .glb filled this tab's memory. Its size, then its first
          // twelve bytes, say whether it can be one DSIM wrote; only then is it read.
          const file = files[0];
          if (file.size > SHARE_MAX_FILE_BYTES) {
            setError({ text: COPY.shareTooBig(file.name) });
            return;
          }
          const bad = shareHeaderRefusal(new Uint8Array(await file.slice(0, 12).arrayBuffer()), file.size);
          if (bad) {
            // no glTF magic is not a DSIM file at all; a length that is not the file's is a download to repeat
            setError({ text: bad.error === 'bad-length' ? bad.message : COPY.notStep(file.name) });
            return;
          }
          const res = readShareFile(await file.arrayBuffer());
          if (res.ok) return void addShared(files[0], res.payload);
          if (res.error === 'newer-version') {
            setError({ text: COPY.newer, extra: { label: COPY.setUpAgain, run: () => void readModel(files) } });
            return;
          }
          // a file that opens as a glb and then falls apart (cut off in the download, a chunk or the JSON
          // damaged) says so in its own sentence, whose next step is to download it again; "choose a STEP
          // file" would send the player away from the one thing that works
          if (res.error === 'bad-length' || res.error === 'bad-chunk' || res.error === 'bad-json') {
            setError({ text: res.message });
            return;
          }
          // a model DSIM did not write is not stored, and is not offered to the editor either:
          // the sentence says what was found. A setup it did not write (a missing drivetrain, a
          // damaged list) is refused the same way: the file IS a DSIM robot, so "not a STEP file"
          // would say the wrong thing
          if (res.error === 'bad-model' || res.error === 'bad-payload') {
            setError({ text: res.message });
            return;
          }
        } catch (err) {
          console.warn('[import] share check failed', err);
          setError({ text: COPY.notStep(files[0].name) });
          return;
        }
        setError({ text: COPY.notStep(files[0].name) });
        return;
      }
      void readModel(files, budget === undefined ? {} : { setup: { triBudget: budget } });
    },
    [addShared, readModel, checkFiles],
  );

  const startPendingFiles = useCallback(
    (budget: number): void => {
      const files = pendingFiles;
      if (!files) return;
      setPendingFiles(null);
      void onFiles(files, budget);
    },
    [pendingFiles, onFiles],
  );

  const stageHandedFiles = useCallback(
    async (files: File[]): Promise<void> => {
      const sel = await checkFiles(files);
      if (sel.ok) setPendingFiles(files);
      else setError({ text: sel.text });
    },
    [checkFiles],
  );

  /** the draft is not reaching this device (`draftStore.ts`): null while it is, else whether the device is full */
  const [draftFull, setDraftFull] = useState<boolean | null>(null);
  useEffect(() => onDraftSaveFailure((e) => setDraftFull(e === null ? null : e === 'quota')), []);

  // ---- boot: a handed file, the live draft, the stored draft, a library robot, or empty ----
  useEffect(() => {
    let dead = false;
    mountedEditors.set(key, (mountedEditors.get(key) ?? 0) + 1);
    // The handed files are TAKEN once (`takeHandedFiles` is one-shot) but the boot now awaits the stored
    // draft before it stages them, so a rehearsal remount (StrictMode, in development) would cancel the
    // first boot after it had taken them and start a second that finds none. They are kept here until a
    // boot that was not cancelled has finished.
    const handed = handedFiles.current ?? takeHandedFiles();
    handedFiles.current = handed;
    const boot = async (files: File[] | null): Promise<void> => {
      let d = liveDraft(key);
      // a draft read back from this device (a reload, a Resume after Back) opens on the Model step; one
      // still in memory (the way back from a test drive) is where the player left it. The Model step is
      // where a draft that cannot be measured has its way out.
      // ⚠️ FILES HANDED TO THE EDITOR GO OVER THE STORED DRAFT, NEVER IN ITS PLACE (MIMPUI-14). The robot
      // page's Resume card takes a drop, and the draft is read back first: it was skipped when files came
      // with the open, so a fresh document was kept over it, and the 800 ms write replaced the stored
      // draft (its model, its wheels, its moving parts) with an empty one before the player chose
      // anything. Restored, the files are only STAGED (`stageHandedFiles`): the Model step offers
      // Keep current model or starting the read, and nothing is replaced until it is picked.
      const fromDisk = !d && !files;
      // whether the document below was read back from this device, with files handed or not
      const restored = !d;
      if (!d) {
        setRestoring(true);
        d = await restoreDraft(key).catch(() => null);
        if (dead) return;
        setRestoring(false);
      }
      if (d) {
        // handed files are staged on the Model step, so that is where the document opens
        const staged = files || fromDisk ? { ...d, doc: { ...d.doc, step: 0 as StepIndex } } : d;
        // an EDIT's unsaved changes are not what the player last saw: the status line says they came back
        if (restored && staged.doc.editId) setRestoredNote(true);
        setDraft(staged);
        // an engine that will not load leaves a restored model with nothing to measure it, so it says so
        // (with Try again) instead of "Measuring…" for good
        if (staged.model) void ensureEngine().catch(() => setEngineDown(true));
        if (files) void stageHandedFiles(files);
        if (focusOnReturn) {
          pendingFocus.current = focusOnReturn;
          focusOnReturn = null;
        }
        return;
      }
      if (editId) {
        setRestoring(true);
        const got = await getRobot(editId);
        if (dead) return;
        setRestoring(false);
        if (!got.ok) {
          setNotFound(true);
          return;
        }
        const rec = got.value;
        const base = freshDoc(settings, key, editId);
        // a record added from a share file before the setup checks can hold any setup: opened as the editor
        // can read it (`coerceImportSetup`), where it threw, by field, in `buildSpec` and at the top of a render
        const recSetup = coerceImportSetup(rec.setup);
        setDraft({ doc: { ...base, id: rec.id, spec: { ...rec.spec }, created: rec.created, setup: recSetup }, model: null, modelStored: false, baked: null });
        const file = new File([rec.mesh], `${baseName(rec.source.name)}.glb`);
        await readModel([file], {
          setup: { ...tidied(recSetup), units: 'm', up: '+y', yaw: 0, wheels: recSetup.wheels },
          savedModel: true,
          spec: { ...rec.spec },
          keepSource: rec.source,
          partNames: rec.partNames,
        });
        // the saved placements, back into the model frame
        const cur = draftRef.current;
        const imp = rec.spec.imported;
        const exit = cur?.doc.setup.foundMotion?.exit;
        if (cur?.model && (imp?.mech || exit) && engRef.current) {
          const n = engRef.current.normalise(cur.model, cur.doc.setup);
          const o = n.measurement.origin;
          // the placements and the exit point Clear puts back are stored in the robot's frame (`exitToRobot`)
          const setup = exit ? { ...cur.doc.setup, foundMotion: { ...cur.doc.setup.foundMotion!, exit: exitFromRobot(exit, o) } } : cur.doc.setup;
          setDraft({ ...cur, doc: { ...cur.doc, setup, ...(imp?.mech ? { mech: mechRobotToModel(imp.mech, o) } : {}), mechAt: [...n.measurement.sourceToModel] } });
        }
        return;
      }
      setDraft({ doc: freshDoc(settings, key, null), model: null, modelStored: false, baked: null });
      if (files) void stageHandedFiles(files);
    };
    void boot(handed).finally(() => {
      if (!dead) handedFiles.current = null;
    });
    return () => {
      dead = true;
      mountedEditors.set(key, Math.max(0, (mountedEditors.get(key) ?? 1) - 1));
      // a test drive comes straight back to this document: nothing stops, nothing is let go
      if (leavingForDrive.current) {
        void flushDraft(key);
        return;
      }
      // LEAVING STOPS WHAT IS RUNNING. A read in flight (up to six occt workers and several GB, for
      // minutes) otherwise ran on under the robot page or a match, and then wrote a draft nobody asked
      // for ("Resume import" appearing from nowhere); a share file's import worker likewise. Bumping
      // `gen` makes every awaiting step of a read return before it touches the draft.
      gen.current++;
      importAbort.current?.abort();
      const gone = draftRef.current;
      // Once the draft is on this device, the in-memory copy and the engine's copy of the model go: the
      // whole prepared model (every triangle at Full detail) otherwise stayed for the session after Back,
      // through any match played. A Resume reads it back. Not while the write is failing (the live copy is
      // the only one), and not when another editor has taken the key over meanwhile (StrictMode's
      // rehearsal remount, a Resume that beat the write).
      void flushDraft(key).then((onDevice) => {
        if (!onDevice || (mountedEditors.get(key) ?? 0) > 0) return;
        forgetLiveDraft(key);
        if (gone?.model) engRef.current?.releaseModel(gone.model);
        // the pictures lent to the renderers for a test drive: a robot that was never saved is not drawn
        if (gone) unregisterImportedAssets(gone.doc.id);
      });
    };
    // the boot runs once per draft key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // ---- derived -------------------------------------------------------------------------------
  const doc = draft?.doc ?? null;
  const model = draft?.model ?? null;
  // MEASURING, IN TWO HALVES (`measureSession.ts`). A units, up-axis or turn change needs a new
  // orientation, measured in the measure worker; until it lands the editor keeps showing the last
  // measurement of this model and holds anything that would act on it. Every other edit (a wheel,
  // the drivetrain, a mechanism) finds its orientation cached and costs the light half only.
  const okey = doc ? orientKey(doc.setup) : '';
  const ready = !!(eng && model && doc) && eng.measureReady(model as PreparedModel, doc.setup);
  const [, setMeasured] = useState(0);
  useEffect(() => {
    if (!eng || !model || !doc || ready) return;
    let live = true;
    // a new try starts clean: the orientation changed (an undo, another file's units), so a failure said
    // about the last one is not this one's
    setFailedFor(null);
    eng.prepareMeasure(model as PreparedModel, doc.setup).then(
      () => live && setMeasured((t) => t + 1),
      (err) => {
        console.warn('[import] measure failed', err);
        // said, not left as "Measuring…" for good (`measureBroke`)
        if (live) setFailedFor(model);
      },
    );
    return () => {
      live = false;
    };
    // once per orientation: a wheel or drivetrain edit has the same key and is never `ready: false`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eng, model, okey, ready]);
  const freshRes = useMemo((): { n: NormalisedModel | null; threw: boolean } => {
    if (!eng || !model || !doc || !ready) return { n: null, threw: false };
    try {
      const n = eng.normalise(model as PreparedModel, doc.setup);
      // a stored draft whose model has no triangles or no finite vertex (W-2): measured, but not a robot, so
      // it ends like a measurement that failed (`measureBroke`) instead of opening as 0 x 0 x 0 in, "Fits 18 in"
      if (modelHasNoExtent(n.measurement, doc.setup)) return { n: null, threw: true };
      return { n, threw: false };
    } catch (err) {
      console.warn('[import] normalise failed', err);
      return { n: null, threw: true };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eng, model, doc?.setup, ready]);
  const fresh: NormalisedModel | null = freshRes.n;
  const lastMeasured = useRef<{ model: unknown; n: NormalisedModel } | null>(null);
  if (fresh) lastMeasured.current = { model, n: fresh };
  const normalised = fresh ?? (lastMeasured.current?.model === model ? lastMeasured.current.n : null);
  // a model read again (a Detail change landing, even while a row is picked) hides nothing
  const hiddenBodies = hiddenOn(hiddenSet, model);
  /** every body of the measured model, for Isolate */
  const allBodies = useMemo(() => {
    const ps = normalised ? (normalised.shownParts ?? normalised.modelParts) : [];
    const seen = new Set<number>();
    for (const p of ps) if (p.body) for (const b of p.body) seen.add(b);
    return [...seen].sort((a, b) => a - b);
  }, [normalised]);
  /** a new orientation is being measured; what is shown is the last one */
  const measuring = !!model && !fresh;
  /** the measurement is not coming (the worker threw, `normalise` threw, or the player gave up waiting): the
   *  editor says so and offers the ways out, where "Measuring…" with a dead Cancel was all there was. Still
   *  `measuring` (nothing acts on a model that is not measured), and it clears itself if one lands */
  const measureBroke = measuring && (failedFor === model || freshRes.threw);
  const [measuringLong, setMeasuringLong] = useState(false);
  useEffect(() => {
    // a measurement that is not coming is not "Measuring…": the panel's title must not say so over the error that says it failed
    if (!measuring || measureBroke) return setMeasuringLong(false);
    const t = window.setTimeout(() => setMeasuringLong(true), MEASURING_NOTICE_MS);
    return () => window.clearTimeout(t);
  }, [measuring, measureBroke]);
  const m = normalised?.measurement ?? null;
  // what Save, Test drive, Export and Review read: the placements already in this measurement's frame
  // and a single turret's launcher on its ring, the same rules the effects below write into the
  // document a render later, so nothing read in between sees them where they were
  const built = useMemo(() => {
    if (!doc || !m) return null;
    let d = followFrame(doc, m.sourceToModel);
    if (d.mech) d = turretOnRing(d, singleTurret(game, d.spec) ? measuredTurretRing(m) : null);
    return buildSpec(d, m);
  }, [doc, m, game]);
  const defs = useMemo(() => (built ? mechHandlesFor(game, built.spec) : []), [built, game]);
  const assumedFront = frontAssumed(doc);
  const readNotes = doc?.notes;
  // WHICH BODIES ARE ONE CAD SOLID (`solids.ts`): a solid read by its faces is many bodies, and every count,
  // pick and hover tint a person sees goes by solid. A model read before the table existed (a draft, a saved
  // robot, a share file) does not know, and shows no number rather than a wrong one
  const solidList = doc?.setup.solids;
  const solidIx = useMemo(() => new SolidIndex(solidList), [solidList]);
  const countKnown = solidList !== undefined;
  const countOf = useCallback((bodies: readonly number[]): number | null => (countKnown ? solidIx.count(bodies) : null), [countKnown, solidIx]);
  // a solid the finders split between moving parts is picked a piece at a time: its bodies in the same row
  const rowsOf = doc?.setup.motion;
  const rowOf = useMemo(() => {
    const m = new Map<number, number>();
    rowsOf?.forEach((g, i) => g.bodies.forEach((b) => m.set(b, i)));
    return (b: number): number => m.get(b) ?? -1;
  }, [rowsOf]);
  const peers = useCallback((b: number): readonly number[] => solidIx.peers(b, rowOf), [solidIx, rowOf]);
  const apartCount = doc?.setup.apart?.length ? countOf(doc.setup.apart) : 0;
  const items = useMemo(
    () => reviewItems(m, built, game, assumedFront, readNotes ?? [], apartCount),
    [m, built, game, assumedFront, readNotes, apartCount],
  );
  const mechChecks = useMemo(() => (built ? validateMechFor(built.spec, game) : []), [built, game]);
  const numbers = useMemo(() => (built ? driveNumbers(built, game) : null), [built, game]);

  // arriving on Mechanisms with nothing picked, the launcher (else the first placement) is picked ONCE,
  // so the 3D view opens with a gizmo on something instead of an empty scene. Not again while the step
  // stays: Esc in the view clears the pick, and a pick that came straight back made Esc jump there.
  const hasMech = !!doc?.mech;
  const autoPicked = useRef(false);
  useEffect(() => {
    if (doc?.step !== 2) {
      autoPicked.current = false;
      return;
    }
    if (autoPicked.current || !hasMech || !defs.length) return;
    autoPicked.current = true;
    if (!selHandle) setSelHandle(firstHandle(defs));
  }, [doc?.step, hasMech, selHandle, defs]);

  // the placements follow the model frame (`followFrame`): a fold found among the moving parts moves
  // it. Declared before every effect that reads them, which wait for it (`sameFrame`)
  const frameNow = m?.sourceToModel;
  const mechAt = doc?.mechAt;
  useEffect(() => {
    if (!frameNow || measuring || sameFrame(mechAt, frameNow)) return;
    update((d) => followFrame(d, frameNow), 'auto');
  }, [frameNow, mechAt, measuring, update]);

  // placements default in once there is a footprint, and again when a mechanism appears
  // (never from a measurement of the orientation being replaced: the placements would land on it)
  useEffect(() => {
    if (!doc || !m || !built || m.hull.length < 3 || measuring || !sameFrame(doc.mechAt, m.sourceToModel)) return;
    // the game's defaults round what the player placed, else what the model showed (`cadMech`), a
    // default nobody moved placed again on the model as it is now (`withoutDefaults`); a single
    // turret's launcher on the ring the model turns it about (`turretOnRing`)
    const base = doc.mech ?? doc.cadMech ?? null;
    const have = base ? withoutDefaults(base, doc.mechAuto) : null;
    const next = defaultMechFor(game, built.spec, m.origin, have);
    const auto = defaultsIn(next, have);
    const ring = singleTurret(game, built.spec) ? measuredTurretRing(m) : null;
    const want = turretOnRing({ ...doc, mech: next }, ring);
    if (JSON.stringify(want.mech) !== JSON.stringify(doc.mech) || want.turretRing !== doc.turretRing || JSON.stringify(auto) !== JSON.stringify(doc.mechAuto)) {
      update((d) => (sameFrame(d.mechAt, m.sourceToModel) ? { ...d, mech: want.mech, turretRing: want.turretRing, mechAuto: auto } : d), 'auto');
    }
  }, [doc, m, built, game, update, measuring]);

  // focus after a "Fix", a step change, or a return from the test drive
  useEffect(() => {
    const id = pendingFocus.current;
    if (!id) return;
    const el = document.getElementById(id);
    if (!el) return;
    const target = el.matches(FOCUSABLE) ? el : (el.querySelector<HTMLElement>(FOCUSABLE) ?? el);
    // a control that is still disabled (the checks not yet run) keeps the request for later
    if ((target as HTMLButtonElement).disabled) return;
    pendingFocus.current = null;
    target.focus();
    target.scrollIntoView({ block: 'nearest' });
  });

  // ---- actions -------------------------------------------------------------------------------
  const step = doc?.step ?? 0;
  // the placements as 3D handles, made again only when they change: the preview compares `gizmo` by
  // identity, and a new object every render rebuilt every handle mesh on every render and drag frame
  const mechNow = doc?.mech ?? null;
  const hullNow = m?.hull;
  const gizmoState = useMemo(
    () =>
      step === 2 && mechNow && hullNow
        ? {
            handles: buildHandles(defs, mechNow, hullNow, mechChecks).handles.flatMap((h) =>
              h.shape === 'wheel' ? [] : [{ ...h, z: h.z ?? 0, shape: h.shape }],
            ),
            selected: selHandle,
          }
        : null,
    [step, mechNow, hullNow, defs, mechChecks, selHandle],
  );
  // A STEP REPLACES THE EDITOR'S CONTENT: the page goes to its top and focus to the step's title
  // (`pageScroll.ts`); a Fix's own focus target, set in the effect above, lands after it
  const bodyRef = useRef<HTMLElement>(null);
  usePageTop(doc ? step : null, bodyRef);
  const goStep = (s: StepIndex, focus?: string): void => {
    pendingFocus.current = focus ?? null;
    // what the last read said is about the Model step: it is put away as the player leaves it (an error that
    // arrives while they are on another step waits there until they come back, so it is not lost unseen)
    if (step === 0) setError(null);
    // moving between steps is not an edit: it is kept with the draft, never undone
    update((d) => ({ ...d, step: s }), 'auto');
  };
  const blocked = blocks(items) > 0;

  /** the setup as the stored mesh needs it: the hinged parts already folded (`motionAsStored`), and no
   *  deleted parts (the mesh is made without them, `savedSetup`) */
  const storedSetup = (s0: ImportSetup): ImportSetup => {
    // the exit point Clear puts back, in the robot's frame as the placements are (`exitToRobot`)
    const o = normalised?.measurement.origin;
    const fm = s0.foundMotion;
    const s = fm?.exit ? { ...s0, foundMotion: o ? { ...fm, exit: exitToRobot(fm.exit, o) } : (({ exit: _e, ...r }) => r)(fm) } : s0;
    // the list as found follows its rows into the stored pose (`tidied`)
    return setupAsStored(savedSetup(s.motion ? tidied({ ...s, motion: motionAsStored(s.motion, normalised?.measurement.motion) }) : s));
  };

  const finalSpec = (): RobotSpec | null => {
    if (!built || !doc) return null;
    const name = (doc.spec.name.trim() || baseName(doc.source?.name ?? 'Robot')).slice(0, 24);
    return { ...built.spec, name, teamName: (doc.spec.teamName ?? '').slice(0, 48) };
  };

  const ensureBaked = async (): Promise<NonNullable<LiveDraft['baked']> | null> => {
    const cur = draftRef.current;
    const e = engRef.current;
    if (!cur || !e || !normalised || measuring || !built?.spec.imported) return null;
    // practice tuning moves no triangle: a retune does not re-bake
    const stamp = JSON.stringify([{ ...cur.doc.setup, tune: undefined }, cur.doc.mech, { ...built.spec.imported, tune: undefined }]);
    if (cur.baked?.stamp === stamp) return cur.baked;
    const r = await e.bake({
      // every triangle at Full detail; what was measured otherwise
      modelParts: withColors(normalised.shownParts ?? normalised.modelParts, cur.doc.setup.colors),
      origin: normalised.measurement.origin,
      descriptor: built.spec.imported,
      motion: normalised.measurement.motion,
      ...(normalised.measurement.hood ? { hood: normalised.measurement.hood } : {}),
    });
    const baked = { stamp, mesh: r.mesh, top: r.top, thumb: r.thumb, trisOut: r.trisOut };
    cur.baked = baked;
    return baked;
  };

  const run = async (fn: () => Promise<void>): Promise<void> => {
    setBusy(true);
    setActionError(null);
    try {
      await fn();
    } catch (err) {
      console.warn('[import] action failed', err);
      setActionError(COPY.bakeFailed);
    } finally {
      setBusy(false);
    }
  };

  const save = (): void => {
    // ask the browser to keep the library from THIS click (a user gesture, the moment the robot is worth
    // keeping; Firefox shows a prompt for it). Not waited for: the save never depends on the answer
    askPersistentStorage();
    saveNow();
  };
  const saveNow = (): void =>
    void run(async () => {
      const built = finalSpec();
      const b = await ensureBaked();
      const cur = draftRef.current;
      if (!built || !b || !cur?.doc.source) return;
      // ⚠️ AN EDIT NEVER RE-KEYS THE ACTIVE ROBOT: this device's pre-rule copy of it (saved under an
      // id of its own) saves under the ACTIVE id, and the old record goes (`editSaveId`)
      const listed = cur.doc.editId ? await listRobots(game) : null;
      const id = cur.doc.editId && listed?.ok ? editSaveId(cur.doc.editId, settings.spec.imported?.id, listed.value) : cur.doc.id;
      const spec: RobotSpec = id === cur.doc.id || !built.imported ? built : { ...built, imported: { ...built.imported, id } };
      const now = Date.now();
      const r = await putRobot({
        id,
        game,
        spec,
        mesh: b.mesh,
        top: b.top,
        thumb: b.thumb,
        source: { ...cur.doc.source, trisOut: b.trisOut },
        setup: storedSetup(forItsBuild(cur.doc)),
        created: cur.doc.created ?? now,
        updated: now,
        // the file's part names, for the parts list when it is opened again: on this device only (`library.ts`)
        ...(cur.model && (cur.model as PreparedModel).partNames?.length ? { partNames: (cur.model as PreparedModel).partNames } : {}),
      });
      if (!r.ok) {
        setActionError(r.message);
        return;
      }
      if (id !== cur.doc.id) await deleteRobot(cur.doc.id);
      // the robot is saved: a read still running (a Replace or Detail started while this baked) lands on
      // nothing, rather than writing a draft for a robot that no longer has one
      gen.current++;
      importAbort.current?.abort();
      await dropDraft(key);
      if (cur.model) engRef.current?.releaseModel(cur.model);
      // the draft's lent pictures go, and the renderers read the library's copy from now on
      unregisterImportedAssets(cur.doc.id);
      invalidateImportedAssets(cur.doc.id);
      if (id !== cur.doc.id) invalidateImportedAssets(id);
      libraryChanged();
      postRobotNotice(COPY.saved(spec.name));
      onSaved(spec);
    });

  const testDrive = (): void =>
    void run(async () => {
      const spec = finalSpec();
      const b = await ensureBaked();
      if (!spec || !b) return;
      // lent to the renderers until the draft is saved or discarded (lane 6's asset seam)
      registerImportedAssets(spec.imported!.id, { top: b.top, mesh: b.mesh });
      void flushDraft(key);
      focusOnReturn = 'ri-testdrive';
      // the way back is this same document: leaving must stop nothing and let nothing go
      leavingForDrive.current = true;
      // the App can decline a drive (a match already in progress, a new version waiting) and leave this
      // editor mounted: the intent lapses, so a Back from here is an ordinary one
      window.setTimeout(() => {
        leavingForDrive.current = false;
      }, 10_000);
      onTestDrive(spec);
    });

  const exportIt = (): void =>
    void run(async () => {
      const spec = finalSpec();
      const b = await ensureBaked();
      const cur = draftRef.current;
      if (!spec || !b || !cur) return;
      const bytes = await shareBytes(b.mesh, { game, spec, setup: storedSetup(forItsBuild(cur.doc)), name: spec.name });
      downloadBytes(bytes, shareFileName(spec.name));
    });

  const discard = async (): Promise<void> => {
    setDialog(null);
    gen.current++;
    importAbort.current?.abort();
    const id = draftRef.current?.doc.id;
    const dropped = draftRef.current?.model;
    await dropDraft(key);
    if (dropped) engRef.current?.releaseModel(dropped);
    if (id) unregisterImportedAssets(id);
    onBack();
  };

  // ---- wheels ----------------------------------------------------------------------------------
  const baseWheels = m ? (m.wheelsUsed ?? (m.hull.length >= 3 ? rectangleWheels(m.hull) : null)) : null;
  const shownWheels = wheelDrag ?? baseWheels;
  const layout: WheelLayout = doc && m ? wheelLayoutOf(doc.setup, m.wheels.wheels) : 'rect';
  // a placed wheel writes the layout it was placed in, so an unpicked layout never flips under it
  const commitWheels = (next: Vec2[], how: EditHow): void => update((d) => ({ ...d, setup: { ...d.setup, wheels: next, wheelLayout: layout } }), how);
  const onWheel = (i: number, p: Vec2, final: boolean): void => {
    // not while a new orientation is measured: the wheels shown are in the frame it replaces
    if (!m || !baseWheels || measuring) return;
    const next = moveWheel(baseWheels, i, p, layout);
    if (!final) return setWheelDrag(next);
    setWheelDrag(null);
    // a run of arrow-key presses on one wheel is one step
    commitWheels(next, { label: COPY.edits.move(lowerFirst(COPY.wheelNames[i] ?? COPY.wheels)), key: `wheel:${i}` });
  };
  const onRect = (key: RectNumber, v: number): void => {
    if (!m || !baseWheels || measuring) return;
    const label = key === 'wheelbase' ? COPY.edits.change(lowerFirst(COPY.wheelbase)) : key === 'track' ? COPY.edits.change(lowerFirst(COPY.track)) : COPY.edits.wheels;
    commitWheels(setRectNumber(baseWheels, key, v), { label, key: `rect:${key}` });
  };
  const onLayout = (next: WheelLayout): void => {
    if (!m || measuring || next === layout) return;
    update((d) => ({ ...d, setup: { ...d.setup, ...layoutPatch(d.setup, next) } }), { label: COPY.edits.layout });
  };

  // ---- detail: the triangle budget the file is read at -----------------------------------------
  // A new detail re-reads the files still in memory, keeping the player's choices (`setupForReread`):
  // units, up axis, turn, wheels, drivetrain, the build, and the placements once the new model is
  // measured. ⚠️ A body id names another solid at another Detail (a big STEP is read in pieces and Light
  // leaves its small parts out), so what names bodies is CARRIED BY POSITION when the model lands
  // (`detailCarry.ts`): the moving parts and their edits, removed rows, still parts, the hood, the deleted and
  // left-out parts. The rows are then looked for again with the player's kept (`EditorDoc.carry`). Nothing is
  // asked; the parts with no match at the new Detail are said in one line on Moving parts.
  // Without the files (a reload, a test drive, a saved robot) it applies next read; the model is the same,
  // so nothing is lost and undo goes on (`restoreDoc` keys on the read, not the Detail).
  // NOT AN UNDO STEP: the re-read can take minutes and the model is not in the document, so the
  // history keeps the detail the model was read at and goes on across the change (`restoreDoc`).
  // A file not read yet takes its detail from the drop box (`ModelStep`'s own state, passed to the
  // read), never through here: this changes the detail of the model the document HAS.
  const onDetail = (budget: number): void => {
    if (!doc || doc.savedModel || budget === doc.setup.triBudget) return;
    const files = sourceFiles.current;
    // with no file it is the next read's. Else the setup keeps the Detail of the model on screen until the new one
    // lands: a read that fails or is stopped leaves the choice there, and choosing again reads again
    if (!files) return update((d) => ({ ...d, setup: { ...d.setup, triBudget: budget } }), 'auto');
    // the model lands on the document as it is THEN, placements, front and edits made during the read included
    const setup = setupForReread(doc.setup, budget);
    void readModel(files, { setup, keepHistory: true });
  };

  // ---- moving parts ----------------------------------------------------------------------------
  const motion = doc?.setup.motion;
  /** what the finders and a click read: EVERY triangle at Full detail (the mesh the match turns), not
   *  the simplified copy measured for the footprint, where a gearbox face can sit 7 mm off and a
   *  Gecko wheel's fins lose their tips (goBILDA's BIOBUZZ mecanum bot, 2026-10-04) */
  const detectParts = (): MeshPart[] => (normalised ? (normalised.shownParts ?? normalised.modelParts) : []);
  /** what the wheel search reads: where the wheels are and what they are */
  const wheelInputs = (): WheelInputs | null =>
    doc ? { wheels: baseWheels, drivetrain: doc.setup.drive.drivetrain, wheelDiaIn: wheelDiameterMm(doc.setup.drive.wheel) / 25.4, ...(m && (!m.wheelsUsed || m.wheelsGuessed) ? { guessed: true } : {}) } : null;
  /** the search in flight, by its inputs: an effect that runs again while it does starts no second */
  const searching = useRef<string | null>(null);
  const [finding, setFinding] = useState(false);
  /** searches running, of any kind: `finding` while there is one */
  const running = useRef(0);
  const busyFinding = (): (() => void) => {
    running.current++;
    setFinding(true);
    return () => {
      if (--running.current === 0) setFinding(false);
    };
  };
  /** build searches answered late, by model and key */
  const builds = useRef(new WeakMap<object, Map<string, Found>>());
  /**
   * SEARCH THE MODEL IN THE MEASURE WORKER (`findMoving.ts`; seconds on a big robot, which froze this
   * thread, 2026-11-09). `then` gets the answer, or null when the search failed, with a guard that says
   * whether the document is still the one searched: the same model in the same orientation. An answer
   * a newer search replaced is dropped. The build's search; the moving parts' is `seek`.
   */
  const search = (s: Search, then: (found: Found | null, current: (d: EditorDoc) => boolean) => void): void => {
    const e = engRef.current;
    if (!e || !model || !doc) return;
    const setup = doc.setup;
    const okey0 = orientKey(setup);
    const key = `${okey0}|${JSON.stringify(s)}`;
    if (searching.current === key) return;
    searching.current = key;
    const over = busyFinding();
    const m0 = model;
    const current = (d: EditorDoc): boolean => draftRef.current?.model === m0 && orientKey(d.setup) === okey0;
    const done = (found: Found | null): void => {
      over();
      if (searching.current !== key) return;
      searching.current = null;
      then(found, current);
    };
    const kept = builds.current.get(m0)?.get(key);
    (kept ? Promise.resolve(kept) : e.findMoving(m0 as PreparedModel, setup, s)).then(done, (err) => {
      console.warn('[import] the moving-part search failed', err);
      done(null);
      // answered after it was given up on (`SearchStuck.late`): read again from that answer, unless the player went on
      void (err as { late?: Promise<Found> } | null)?.late?.then((f) => {
        builds.current.set(m0, new Map(builds.current.get(m0)).set(key, f));
        if (!draftRef.current?.history?.past.length) update((d) => (current(d) ? buildAgain(d) : d), 'auto');
      });
    });
  };
  /**
   * WHAT A FRESH IMPORT OF THIS BUILD WOULD SEARCH WITH (`foundSearch.ts`): the document's basis, measured in its own
   * orientation (no moving parts), its frame's shift put back; the placements defaulted in for that measurement
   * around the Mechanisms step's own, with the model's exit point. With the search's key (`findKey`).
   */
  const foundInputs = async (d: EditorDoc, mdl: PreparedModel): Promise<Ask | null> => {
    const e = engRef.current;
    if (!e) return null;
    const b = foundBasis(d);
    const m0 = await e.measureFree(mdl, b.setup);
    const f = basisIn(b, [m0.sourceToModel[12], m0.sourceToModel[13], m0.sourceToModel[14]]);
    const mF = f.setup.wheels ? await e.measureFree(mdl, f.setup) : m0;
    const spec0 = buildSpec({ ...d, spec: chosenSpec(d), setup: f.setup, mech: f.have }, mF).spec;
    const mech = defaultMechFor(game, spec0, mF.origin, f.have);
    const motors = mdl.motorNames?.filter((x) => drivePartNamed(x.name));
    const search: MotionSearch = {
      kind: 'motion',
      wheels: mF.wheelsUsed ?? (mF.hull.length >= 3 ? rectangleWheels(mF.hull) : null),
      drivetrain: d.setup.drive.drivetrain,
      wheelDiaIn: wheelDiameterMm(d.setup.drive.wheel) / 25.4,
      ...(!mF.wheelsUsed || mF.wheelsGuessed ? { guessed: true } : {}),
      have: [],
      intakes: mech.intakes ?? [],
      shooter: mech.shooter ? [mech.shooter.x, mech.shooter.y, mech.shooter.z] : null,
      turret: turretBuild(game, spec0),
      twin: game === 'biobuzz' && bbLauncherOf(spec0, BB_HOOD_DEFAULT_DEG).kind === 'twinturret',
      rampIntake: game === 'biobuzz' && bbIntakeKindOf(spec0) === 'ramp',
      elementD: launchElementD(game),
      ...(d.setup.solids?.length ? { solids: d.setup.solids } : {}),
      ...(motors?.length ? { motors } : {}),
    };
    const key = findKey(f.setup, search);
    let of = keys.current.get(mdl);
    if (!of) keys.current.set(mdl, (of = new Map()));
    of.set(hashOf(basisKey(d)), key);
    return { key, setup: f.setup, search };
  };
  /** each model's search keys worked out so far, by the document's basis: an Undo reads its own at once (`settleUndo`) */
  const keys = useRef(new WeakMap<PreparedModel, Map<string, string>>());
  /** each model's answers by key (`findKey`): the list as found is a function of it. A search that failed leaves none */
  const answers = useRef(new WeakMap<PreparedModel, Map<string, Promise<MotionAnswer> | MotionAnswer>>());
  /**
   * A MOVING-PART SEARCH (`seekFound`): asked in the measure worker until the answer to the document's own search is in,
   * then landed on the document as it is. `then` names what lands and what a failure leaves; `late`, the same for an
   * answer that came after the search was given up on (`askOnce`), where a failure changed what it lands on.
   */
  type Seek = Pick<SeekIO, 'have' | 'land'> & { failed?: SeekIO['failed']; off?: (d: EditorDoc) => boolean };
  const seek = (then: Seek & { late?: Seek }): Promise<void> => {
    const e = engRef.current;
    const mdl = draftRef.current?.model as PreparedModel | null | undefined;
    if (!e || !mdl) return Promise.resolve();
    let of = answers.current.get(mdl);
    if (!of) answers.current.set(mdl, (of = new Map()));
    const known = of;
    const over = busyFinding();
    setFindFailed(false);
    const docOf = (off: Seek['off']) => (): EditorDoc | null => {
      const cur = draftRef.current;
      return cur && cur.model === mdl && !off?.(cur.doc) ? cur.doc : null;
    };
    return seekFound({
      ...then,
      doc: docOf(then.off),
      inputs: (d) => foundInputs(d, mdl),
      got: (key) => {
        const a = known.get(key);
        return a && 'kind' in a ? a : undefined;
      },
      ask: (x) =>
        askOnce(known, x, () => e.findMoving(mdl, x.setup, x.search), (y) => {
          const next = { ...then, ...then.late };
          void lateWanted({ ...next, doc: docOf(next.off), inputs: (d) => foundInputs(d, mdl) }, y).then((yes) => yes && void seek(next));
        }),
      failed: (d, err) => {
        console.warn('[import] the moving-part search failed', err instanceof Error ? err.name : '');
        setFindFailed(true);
        then.failed?.(d, err);
      },
    }).finally(over);
  };
  /** the last moving-part search failed (the panel says so until the next) */
  const [findFailed, setFindFailed] = useState(false);
  /** the search the document waits for by itself, by its model: the first one, a Detail change's */
  const waiting = useRef<unknown>(null);
  const [seekAgain, setSeekAgain] = useState(0);
  const seekOnce = (then: Parameters<typeof seek>[0]): void => {
    if (!model || waiting.current === model) return;
    waiting.current = model;
    void seek(then).finally(() => {
      if (waiting.current !== model) return;
      waiting.current = null;
      // a carry never outlives its search: one set as this one ended starts the next (K1)
      const cur = draftRef.current;
      if (engRef.current && cur?.model === model && cur.doc.carry) setSeekAgain((n) => n + 1);
    });
  };
  // the moving parts are looked for once, on a setup that has never had any, once the placements are
  // in (rollers, flywheels and a turret are looked for by the intake spans and the launcher)
  useEffect(() => {
    if (!doc || !normalised || measuring || !baseWheels || !doc.mech) return;
    // the placements are in this measurement's frame first (`followFrame`)
    const frame = normalised.measurement.sourceToModel;
    if (!sameFrame(doc.mechAt, frame)) return;
    const w = wheelInputs();
    if (!w) return;
    // the model turned before the player changed the build: the build is read again in the new frame
    if (doc.cadReread) {
      search({ kind: 'build', ...w, elementD: launchElementD(game), axles: false, ...(doc.setup.solids?.length ? { solids: doc.setup.solids } : {}) }, (f, current) => {
        const cad = f?.kind === 'build' ? f.cad : null;
        update((d) => {
          if (!d.cadReread || !current(d)) return d;
          return buildReread(game, d, cad, frame);
        }, 'auto');
      });
      return;
    }
    // rows found by older finders, in a draft read from its CAD file: looked for again, edits kept
    const motion0 = doc.setup.motion;
    if (motion0 !== undefined) {
      // a draft found by an older finder, or rows a Detail change carried (`EditorDoc.carry`), are looked for again
      const carried = !!doc.carry;
      if (doc.savedModel || (!carried && ((doc.setup.motionFinder ?? 0) >= MOTION_FINDER || !motion0.some((g) => g.found)))) return;
      // the list as found lands under the rows as they are then; a search that failed leaves them, and Find
      seekOnce({
        off: (d) => d.setup.motion === undefined,
        land: (_d, free, x) => update((d) => landFound(d, free, x, aimMemo.current), 'auto'),
        failed: () => update(landFailed, 'auto'),
      });
      return;
    }
    // a NEW import's mechanisms are read from its model first (`buildFromCad`): the placements then
    // default in for that build, and this runs again to find the moving parts from them
    if (doc.cadBuild === undefined && !doc.editId && !doc.savedModel) {
      // a front the geometry left ASSUMED turns to a clear intake (`frontFromBuild`), once; after a
      // turn the build is read again in the new frame
      const assumed = frontAssumed(doc);
      search({ kind: 'build', ...w, elementD: launchElementD(game), axles: assumed && m?.wheelSource === 'detected', ...(doc.setup.solids?.length ? { solids: doc.setup.solids } : {}) }, (f, current) => {
        const d0 = draftRef.current?.doc;
        if (!d0 || d0.cadBuild !== undefined || !current(d0)) return;
        const cad = f?.kind === 'build' ? f.cad : null;
        if (f?.kind === 'build' && assumed) {
          const turn = frontFromBuild(f.cad, f.axles);
          if (turn !== null) {
            const yaw = ((d0.setup.yaw + turn) % 4) as QuarterTurns;
            update(
              (d) => ({
                ...d,
                setup: turn ? { ...d.setup, yaw, wheels: null } : d.setup,
                detected: d.detected ? { ...d.detected, yaw, front: 'detected', cue: 'intake' } : d.detected,
              }),
              'auto',
            );
            if (turn) return;
          }
        }
        // a search that failed reads no build: the placements default in for the one picked
        update((d) => {
          if (d.cadBuild !== undefined) return d;
          const r = cad ? buildFromCad(game, d.spec, cad) : null;
          return { ...d, cadBuild: r?.set ?? [], ...(r ? buildReadPlacements(r, frame) : {}) };
        }, 'auto');
      });
      return;
    }
    // the placements default in first (the effect above, a render later): the build just read placed
    // only the launcher, and the rollers and a deployed ramp are looked for on the intake spans. Found
    // in the same render, a new import's intake rollers and ramp were never looked for (2026-10-04)
    if (!built || !m || JSON.stringify(defaultMechFor(game, built.spec, m.origin, doc.mech ?? doc.cadMech ?? null)) !== JSON.stringify(doc.mech)) return;
    // the motors the model names (the drive motor is read from the ones on the wheels' axles): `foundInputs`
    const first: SeekIO['land'] = (_d, f, x) => {
      update((d) => {
        // a drive motor the model names replaces the default one, never a motor the player picked; the gear
        // reduction to the wheels the model shows, never a ratio the player set; and a drivetrain the wheels show
        // (six in two lines: a tank), over the defaults only
        const motor = f.driveMotor;
        const { drive, named } = driveFromSearch(d.setup.drive, !!d.editId, { motor, ratio: f.externalRatio, drivetrain: f.drivetrain });
        // in the one key order (`canonRow`), as every later search lands, so Clear gives these rows byte for byte.
        // A search with no edits: its rows are the list as found
        const motion = canonRows(f.motion);
        const setup: ImportSetup = { ...d.setup, motion, motionFinder: MOTION_FINDER, hood: f.hood, drive, foundMotion: foundOf(motion, d, f.hood, x) };
        const next: EditorDoc = { ...d, ...(named && motor ? { cadMotor: motorKey(motor) } : {}), setup };
        // the drive read off the model is a build choice like any other: another key is another search
        return basisKey(next) === basisKey(d) ? next : { ...next, carry: true };
      }, 'auto');
    };
    seekOnce({
      off: (d) => d.setup.motion !== undefined,
      land: first,
      // a search that failed finds nothing: the player can add the rows, or Find moving parts again
      failed: () => update((d) => (d.setup.motion !== undefined ? d : { ...d, setup: { ...d.setup, motion: [], motionFinder: MOTION_FINDER, hood: undefined } }), 'auto'),
      // nothing was done on the step since: as if it had come in time; else it lands under the rows as they are
      late: {
        off: (d) => d.setup.motion === undefined,
        failed: undefined,
        land: (d0, f, x, live) => (!d0.setup.motion?.length && !d0.setup.removedRows && !d0.setup.foundMotion ? first(d0, f, x, live) : update((d) => landFound(d, f, x, aimMemo.current), 'auto')),
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc?.setup.motion, doc?.setup.motionFinder, normalised, measuring, baseWheels, doc?.mech, doc?.cadBuild, doc?.cadReread, doc?.carry, seekAgain]);
  // A BUILD CHOICE CHANGES THE LIST AS FOUND (K1): made at rest, it is looked for again, as a launcher switch is, and
  // lands under the player's edits (`foundBehind`). Each build once: a search that failed waits for Find
  const followed = useRef<{ model: unknown; build: string } | null>(null);
  /** the build whose own search failed: nothing waits for it (`leaveGate`) */
  const [gaveUp, setGaveUp] = useState<string | null>(null);
  useEffect(() => {
    if (!doc || !model) return;
    const build = buildKey(doc);
    // left while a search runs, a build is looked at again on coming back to it (a drivetrain changed there and back)
    if (followed.current?.model === model && followed.current.build !== build) followed.current = { model, build: '' };
    if (gaveUp !== null && gaveUp !== build) setGaveUp(null);
    if (!normalised || measuring || finding || phase || doc.carry || doc.savedModel || !doc.setup.foundMotion?.ask) return;
    if (followed.current?.model !== model) followed.current = { model, build };
    // Save waits for a list still another build's (`listBehind`), so it is always looked for: a draft opened again, a step
    // put back
    if (followed.current.build === build && !(listBehind(doc) && gaveUp !== build)) return;
    // a value typed or dragged is one search
    const t = window.setTimeout(() => {
      void foundInputs(doc, model as PreparedModel).then(
        (x) => {
          const cur = draftRef.current;
          if (!x || running.current || cur?.model !== model || cur.doc.carry || buildKey(cur.doc) !== build) return;
          followed.current = { model, build };
          if (foundBehind(cur.doc, x.key)) void seek({ land: (_d, free, y) => update((d) => landFound(d, free, y, aimMemo.current), 'auto'), failed: (d) => setGaveUp(buildKey(d)) });
          else update(buildSeen, 'auto');
        },
        () => {
          followed.current = { model, build };
          setGaveUp(build);
        },
      );
    }, 400);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, model, normalised, measuring, finding, phase, gaveUp]);
  /** a moving parts edit, named by the row it added, removed or changed */
  const setMotion = (next: MotionGroup[]): void => {
    const prev = motion ?? [];
    // a FOUND row removed is a hand choice a Detail change loses (it is found again): counted, so it is asked about
    const gone = foundRowsRemoved(prev, next);
    update(
      (d) => ({ ...d, setup: { ...withTrust(d.setup, edits.set(trustOf(d.setup), { motion: next })), ...(gone ? { removedFound: (d.setup.removedFound ?? 0) + gone } : {}) } }),
      motionEdit(prev, next, motionNames(prev)),
    );
  };
  /** an edit of the moving parts (`edits`, the normalising pass included), as ONE undo step */
  const setTrust = (step: (t: Trust) => Trust | null, edit: Parameters<typeof update>[1]): void => {
    update((d) => {
      const next = step(trustOf(d.setup));
      return next ? trustDoc(d, next) : d;
    }, edit);
  };
  /** a search's rows landing on rows it was asked with (`edits.land`): removed rows found again are taken out again */
  const landed = (d: EditorDoc, rows: MotionGroup[], free: MotionAnswer, x: Ask, hood: HoodSetup | undefined): ImportSetup =>
    tidyTrust(withTrust(d.setup, tidyEdits(edits.land(trustOf(d.setup), rows, foundOf(free.motion, d, free.hood, x), hood))));
  const motionName = (i: number): string => lowerFirst(motionNames(motion ?? [])[i] ?? '');
  /** Remove on a row: a found one is kept to stay removed (`removeRow`), an added one just goes */
  const removeMotionPart = (i: number): boolean => {
    if (!motion?.[i] || !doc) return true;
    // `REMOVED_ROWS_MAX` removed rows kept already: nothing removed, and the panel says why
    if (!edits.remove(trustOf(doc.setup), i)) return false;
    const label = motionNames(motion)[i];
    setActiveMotion(null);
    setHoverMotion(null);
    setTrust((t) => edits.remove(t, i, label), { label: COPY.edits.removeMoving(motionName(i)) });
    return true;
  };
  /** Reset on an edited row: as found (`resetMotion`) */
  const resetMotionPart = (i: number): void => {
    if (!motion?.[i]) return;
    setTrust((t) => edits.reset(t, i), { label: COPY.edits.resetMoving(motionName(i)) });
  };
  /** Restore on a removed found row: back as it was (`restoreRow`) */
  const restoreMotionPart = (k: number): number | null => {
    const removedRows = doc?.setup.removedRows;
    if (!removedRows?.[k] || !motion || !doc) return null;
    // a hand-made ramp brings its ramp intake back in the same step (`rampOnRestore`)
    const r = restoredDoc(game, doc, built?.spec ?? doc.spec, k);
    update((d) => restoredDoc(game, d, built?.spec ?? d.spec, k).doc, { label: COPY.edits.restoreMoving(lowerFirst(COPY.motionRole(removedRows[k].row.role, removedRows[k].row.corner))) });
    return r.index;
  };
  /** Restore on the parts set still: a search may find them again */
  const restoreStillParts = (): void => setTrust((t) => edits.set(t, { notMoving: undefined }), { label: COPY.edits.restoreStill });
  /** a row's kind changed in place (`changeKind`): a ramp on a build without a ramp intake makes it one, in the same edit */
  const changeMotionKind = (i: number, role: MotionGroup['role']): void => {
    if (!built || !motion?.[i]) return;
    const spec = built.spec;
    // a hand-made ramp changed to another kind: the intake it replaced comes back in the same step (`rampBack`)
    update((d) => kindDoc(game, d, spec, i, role), { label: COPY.edits.kind(motionName(i)) });
  };
  /** Clear, once confirmed: back to what was found, every edit in ONE undo step (`clearEdits`) */
  const clearMotionEdits = (): void => {
    setActiveMotion(null);
    setOpenShot(null);
    update(clearDoc, { label: COPY.edits.clearMoving });
  };
  /** Find moving parts: every row the player has not touched goes, and is looked for again, one undo step. Edited
   *  meanwhile, the list as found lands under the rows as they are (`landFound`) */
  const refindMotion = (): void => {
    if (!doc || !built) return;
    setActiveMotion(null);
    setHoverMotion(null);
    void seek({
      have: (d) => keepEditedMotion(d.setup.motion ?? []),
      land: (_d, free, x, live) =>
        update((d) => {
          if (!live || d.carry) return landFound(d, free, x, aimMemo.current);
          // the found rows the player removed are found again: no longer removed
          const motion0 = d.setup.motion ?? [];
          const rows = carryAims([...keepEditedMotion(motion0), ...live.motion], rememberAims(aimMemo.current, motion0));
          return { ...d, setup: { ...landed(d, rows, free, x, live.hood), motionFinder: MOTION_FINDER, removedFound: undefined } };
        }, { label: COPY.edits.findMoving }),
    });
  };
  /** a Mechanisms change; Turret to Double turret and back also looks for the launcher's rows again
   *  (`launcherSwitch`): they land on the same undo step, unless the launcher was switched back meanwhile */
  const editSpec = (patch: Partial<RobotSpec>): void => {
    const sw = built ? launcherSwitch(game, built.spec, { ...built.spec, ...patch }, motion, doc?.setup.removedRows, doc?.setup.foundMotion?.motion) : null;
    update((d) => specDoc(d, patch, sw?.twin), { label: COPY.edits.mechanisms, key: `spec:${Object.keys(patch).sort().join()}` });
    // carried rows wait for a search already: it is asked with the new count (`seekFound`)
    if (!sw || draftRef.current?.doc.carry) return;
    const motion0 = motion;
    void seek({
      off: (d) => (bbLauncherOf(d.spec, BB_HOOD_DEFAULT_DEG).kind === 'twinturret') !== sw.twin,
      have: (d) => (d.setup.motion === motion0 ? sw.kept : (d.setup.motion ?? [])),
      land: (_d, free, x, live) =>
        update((d) => {
          if (!live || d.carry || d.setup.motion !== motion0) return landFound(d, free, x, aimMemo.current);
          const rows = carryAims(withLauncherRows(sw.kept, live.motion), rememberAims(aimMemo.current, motion0 ?? []));
          return { ...d, setup: landed(d, rows, free, x, live.hood) };
        }, 'auto'),
      // it failed for this build: not looked for a second time by itself, and nothing waits for it
      failed: (d) => {
        followed.current = { model, build: buildKey(d) };
        setGaveUp(buildKey(d));
      },
    });
  };
  /** Add on the Moving parts step (`addMotionRow`): a ramp on a BIOBUZZ build whose intake is not a ramp makes it
   *  one, on the SAME undo step as the row. True when it did */
  const addMotionPart = (role: MotionGroup['role']): boolean => {
    if (!built) return false;
    const prev = motion ?? [];
    const r = addMotionRow(game, built.spec, prev, role);
    update((d) => ({ ...withMotionAdded(d, r), setup: withTrust(d.setup, edits.set(trustOf(d.setup), { motion: r.motion })) }), r.spec ? { label: COPY.edits.addRamp } : motionEdit(prev, r.motion, motionNames(prev)));
    return !!r.spec;
  };
  // ---- the shot: a turret row's turn (`aimDeg`, from the way it throws as found), or a fixed launcher's facing
  // (`mech.shooterYawDeg`, the field the Mechanisms step's Facing edits) -------------------------------------
  const shooterDef = defs.find((d) => d.field === 'shooter' && d.facingDeg !== undefined);
  const fixedShotDeg = shooterDef && doc?.mech?.shooter && !(motion ?? []).some((g) => g.role === 'turret') ? (doc.mech.shooterYawDeg ?? shooterDef.facingDeg!) : null;
  const measuredMotion = m?.motion;
  const shotList = useMemo(() => {
    const out: { key: ShotKey; deg: number }[] = fixedShotDeg !== null ? [{ key: 'fixed', deg: fixedShotDeg }] : [];
    (motion ?? []).forEach((g, i) => {
      const p = g.role === 'turret' ? measuredMotion?.find((q) => q.group === i) : undefined;
      if (p) out.push({ key: i, deg: turretShotDeg(g, p) });
    });
    return out;
  }, [motion, measuredMotion, fixedShotDeg]);
  // each shot as drawn in the preview, in the order a click on an arrow reports it
  const shotArrowList = m && doc ? shotArrows(motion ?? [], m.motion ?? [], doc.mech, fixedShotDeg) : [];
  // a shot is an overlay on its row (`setAim`): a found turret stays found. Every press is its own undo step
  const setShot = (key: ShotKey, deg: number): void => {
    if (key === 'fixed') {
      if (doc?.mech) update((d) => (d.mech ? { ...d, mech: setFixedYaw(d.mech, deg) } : d), SHOT_EDIT);
      return;
    }
    const p = measuredMotion?.find((q) => q.group === key);
    if (!motion?.[key] || !p) return;
    const next = setAim(motion, key, turretAimFor(p, deg));
    update((d) => ({ ...d, setup: withTrust(d.setup, edits.set(trustOf(d.setup), { motion: next })) }), SHOT_EDIT);
  };
  const flipShot = (key: ShotKey): void => {
    if (key === 'fixed') {
      if (fixedShotDeg !== null) update((d) => (d.mech ? { ...d, mech: flipFixedYaw(d.mech, fixedShotDeg) } : d), SHOT_EDIT);
      return;
    }
    if (!motion?.[key] || !measuredMotion?.some((q) => q.group === key)) return;
    const next = setAim(motion, key, flipAim(motion[key].aimDeg));
    update((d) => ({ ...d, setup: withTrust(d.setup, edits.set(trustOf(d.setup), { motion: next })) }), SHOT_EDIT);
  };
  // the rows changed under the open row or Shot entry (Undo, Redo, Find moving parts, a launcher switch): it
  // follows its part, or closes when the part is gone; each turret's turn is remembered for the next search
  useEffect(() => {
    const prev = motionSeen.current;
    motionSeen.current = motion;
    if (motion) aimMemo.current = rememberAims(aimMemo.current, motion);
    if (!prev || !motion || prev === motion) return;
    setActiveMotion((i) => followRow(prev, motion, i));
    setOpenShot((k) => {
      if (k === null || k === 'fixed') return k;
      const j = followRow(prev, motion, k);
      return j !== null && motion[j]?.role === 'turret' ? j : null;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motion]);
  // a selected row is being edited: a click in the preview adds or takes out its parts (or the hood's, or moves the
  // open Shot's exit point)
  const hoodPicking = step === MOVING_STEP && hoodOpen && !!doc?.setup.hood && (pickTarget === 'hood' || pickTarget === 'hoodPin');
  const exitPicking = step === MOVING_STEP && openShot !== null && pickTarget === 'exit';
  const picking = (step === MOVING_STEP && activeMotion !== null && !!motion?.[activeMotion]) || hoodPicking || exitPicking;
  // two parts for an axle start again when the picking changes; a pick for a closed entry stops
  useEffect(() => setLineFirst(null), [activeMotion, pickTarget]);
  useEffect(() => {
    if ((pickTarget === 'exit' && openShot === null) || ((pickTarget === 'hood' || pickTarget === 'hoodPin') && !hoodOpen)) setPickTarget('bodies');
  }, [pickTarget, openShot, hoodOpen]);
  useEffect(() => {
    if (hoodOpen && (!doc?.setup.hood || step !== MOVING_STEP)) setHoodOpen(false);
  }, [hoodOpen, doc?.setup.hood, step]);
  // ---- the parts list (`partsModel.ts`): every part by its name in the file, and its state for what is picked
  const partList = useMemo(() => partEntries(allBodies, (model as PreparedModel | null)?.partNames), [allBodies, model]);
  const listHood = doc?.setup.hood;
  const listRow = activeMotion !== null ? motion?.[activeMotion] : undefined;
  const pickSet = useMemo(() => {
    if (hoodPicking && listHood) return new Set(pickTarget === 'hoodPin' ? [listHood.pin] : listHood.bodies);
    if (!listRow) return new Set<number>();
    if (pickTarget === 'axis' || pickTarget === 'pivot') return new Set(listRow.axisBody !== undefined ? [listRow.axisBody] : []);
    if (pickTarget === 'line') return new Set(lineFirst !== null ? [lineFirst] : (listRow.axisLine ?? []));
    return new Set(listRow.bodies);
  }, [hoodPicking, listHood, listRow, pickTarget, lineFirst]);
  // what was hidden to reach a part comes back when the picking ends
  useEffect(() => {
    if (picking) return;
    setHiddenSet((h) => (h.bodies.length ? NO_HIDDEN : h));
    setHideMode(false);
    setIsolate(null);
  }, [picking]);
  // ...and Isolate goes when another row opens
  useEffect(() => setIsolate((v) => (v && v.row !== activeMotion ? null : v)), [activeMotion]);
  const isolatedNow = isolate && isolate.of === model && isolate.row === activeMotion && motion ? isolateHidden(allBodies, motion, isolate.row, isolate.carrier) : null;
  const previewHidden = useMemo(() => (isolatedNow ? [...new Set([...hiddenBodies, ...isolatedNow])] : hiddenBodies), [isolatedNow?.length, isolate, hiddenBodies, motion]); // eslint-disable-line react-hooks/exhaustive-deps
  const hiddenNow = useMemo(() => new Set(previewHidden), [previewHidden]);
  const partStateOf = (b: number): PartState => partState(b, pickSet, hiddenNow);
  // BOX SELECT: a drag over the preview takes parts, on the Model step's selection and on the open moving part's
  // (not its axle, its pin or the hood, which are one part each; not while reduced motion holds it at its end)
  const boxStep = step === 0 && deleting && !!m ? 'model' : step === MOVING_STEP && !!listRow && !hoodPicking && !exitPicking && pickTarget === 'bodies' && !(reducedMotion && motionPose === 'end') ? 'moving' : null;
  const boxing = boxStep !== null && boxOn[boxStep];
  const onPickBox = (bodies: number[], leaving: boolean, alt: boolean): void => {
    if (!boxing) return;
    if (boxStep === 'model') {
      const set = new Set(bodies);
      setSelected((cur) => (leaving ? cur.filter((b) => !set.has(b)) : [...new Set([...cur, ...bodies])]));
      return;
    }
    if (!motion || activeMotion === null) return;
    if (alt || hideMode) {
      setHiddenSet((h) => hideMore(h, model, bodies));
      return;
    }
    const at = activeMotion;
    const take = boxForRow(motion, at, bodies, leaving);
    if (!take || !doc) return;
    const after = edits.pick(trustOf(doc.setup), at, take, leaving).motion;
    setTrust((t) => edits.pick(t, at, take, leaving), motionEdit(motion, after, motionNames(motion)));
  };
  // a click in the preview: the part under it (and, for something that spins, its axle; for the rest,
  // what is mounted on it) joins the group being picked, or leaves it when it is already in it.
  // A body belongs to one moving part at a time.
  const onPickBody = (body: number, shift: boolean, alt = false, shot?: number): void => {
    if (deletePicking) return onSelectBody(body, shift);
    if (step === MOVING_STEP && !picking && motion) {
      // not picking: a click on a part opens its row (a turret, its Shot), and one on a shot's arrow its Shot
      if (shot !== undefined) {
        const s = shotArrowList[shot];
        if (s) {
          setActiveMotion(null);
          setOpenShot(s.turret ?? 'fixed');
        }
        return;
      }
      const r = motion.findIndex((g) => g.bodies.includes(body));
      if (r < 0) return;
      setPlaying(false);
      if (motion[r].role === 'turret' && shotList.some((x) => x.key === r)) {
        setActiveMotion(null);
        setOpenShot(r);
      } else {
        setOpenShot(null);
        setActiveMotion(r);
        setPickTarget('bodies');
        setMotionPose('start');
      }
      return;
    }
    if (!picking || !normalised || !motion) return;
    // hiding what is in the way: the whole solid the part is in
    if (alt || hideMode) {
      const take = peers ? peers(body) : [body];
      setHiddenSet((h) => hideMore(h, model, take));
      return;
    }
    // the open Shot's exit point: that part's centre (`exitPatch`), one undo step
    if (exitPicking && openShot !== null) {
      const which = exitWhich(motion, openShot);
      const patch = which === null ? null : exitPatch(partCentre(normalised.modelParts, body), which, doc?.mech);
      // what it was is kept beside the list as found, so Clear edits puts it back (`exitMemo`)
      if (patch) {
        update((d) => {
          const fm = d.setup.foundMotion;
          const setup = fm ? { ...d.setup, foundMotion: { ...fm, exit: exitMemo(fm.exit, d.mech, patch) } } : d.setup;
          return { ...d, mech: { ...d.mech, ...patch }, setup };
        }, { label: COPY.edits.exit });
      }
      setPickTarget('bodies');
      return;
    }
    // the hood's parts (a turret's only: `pickHood`) or its pin
    if (hoodPicking) {
      const hood = doc?.setup.hood;
      if (!hood) return;
      if (pickTarget === 'hoodPin') {
        if (body !== hood.pin) setTrust((t) => (t.hood ? edits.hood(t, editHood(t.hood, { pin: body })) : null), { label: COPY.edits.hood });
        setPickTarget('hood');
        return;
      }
      const take = solidIx.expand([body], rowOf);
      const leaving = hood.bodies.includes(body);
      setTrust((t) => (t.hood ? edits.hood(t, pickHood(t.hood, t.motion, take, leaving)) : null), { label: COPY.edits.hood });
      return;
    }
    if (activeMotion === null) return;
    const g = motion[activeMotion];
    if (pickTarget === 'line') {
      // an axle through two parts' centres (`linePatch`): the first click remembers, the second sets it
      if (lineFirst === null) {
        setLineFirst(body);
        return;
      }
      const patch = linePatch(g.role, lineFirst, body);
      if (!patch) return;
      setMotion(editMotion(motion, activeMotion, patch));
      setPickTarget('bodies');
      return;
    }
    if (pickTarget === 'axis') {
      // naming a row's axle, a turret's bearing or a joint's axle or rail (`axlePatch`): one click, and the row goes
      // back to picking its parts
      setMotion(editMotion(motion, activeMotion, axlePatch(g.role, body)));
      setPickTarget('bodies');
      return;
    }
    if (pickTarget === 'pivot') {
      // naming a ramp's or a fold's hinge pin (`planFolds` hinges it on that body's box centre): one click, and
      // the row goes back to picking its parts
      setMotion(pickHingePin(motion, activeMotion, body));
      setPickTarget('bodies');
      return;
    }
    const parts = detectParts();
    // a part is a CAD solid: a solid read as many bodies is taken whole (`SolidIndex.expand`)
    const take = solidIx.expand(shift ? [body] : isSpin(g.role) ? coaxialBodies(parts, body, g.role) : mountedBodies(parts, body), rowOf);
    const leaving = g.bodies.includes(body);
    // parts taken out of a found row are set still (`pickParts`): the rows and that list are one edit
    const at = activeMotion;
    const after = doc ? edits.pick(trustOf(doc.setup), at, take, leaving).motion : motion;
    setTrust((t) => edits.pick(t, at, take, leaving), motionEdit(motion, after, motionNames(motion)));
  };
  // ---- deleting parts --------------------------------------------------------------------------
  // The Model step's Delete parts mode: a click in the preview selects a body (Shift adds), and Delete
  // takes the selection out of everything (`withoutBodies`). What floats apart from the robot
  // (`findFloatingParts`, in the measurement) is offered for deleting; nothing goes unless the player
  // says so. A deletion, Restore all and Keep are one undo step each.
  const removed = doc?.setup.removed;
  const deletePicking = step === 0 && deleting && !!m;
  const keptFloating = doc?.setup.keepFloating;
  // keyed on the orientation's own array, not the measurement: a wheel or drivetrain edit makes a new
  // measurement, and a new list here would rebuild the preview's tint
  const floatFound = m?.floating;
  const floating = useMemo(
    () => (floatFound && !measuring ? floatingOffer({ floating: floatFound }, { keepFloating: keptFloating }) : []),
    [floatFound, keptFloating, measuring],
  );
  const floatingBodies = useMemo(() => floating.flatMap((g) => g.bodies), [floating]);
  /** delete `bodies`; the frame question is asked of the measured copy in the model frame */
  const apart = doc?.setup.apart;
  const deleteParts = (bodies: readonly number[]): void => {
    if (!normalised || !bodies.length) return;
    // the frame is the drive base's box, so a part already left out of the footprint moves nothing
    const moves = removalMovesFrame(normalised.modelParts, apart ?? [], [...(apart ?? []), ...bodies]);
    setSelected([]);
    update((d) => deleteBodies(d, bodies, moves), { label: COPY.edits.deleteParts(countOf(bodies)) });
  };
  const restoreParts = (): void => {
    const all = model ? (model as PreparedModel).parts : null;
    if (!removed?.length || !all) return;
    const moves = removalMovesFrame(all, [...removed, ...(apart ?? [])], apart ?? []);
    update((d) => restoreBodies(d, moves), { label: COPY.edits.restoreParts });
  };
  /** leave the selection out of the footprint: drawn and stored, but the drive base is measured without it */
  const leaveOutParts = (bodies: readonly number[]): void => {
    if (!normalised || !bodies.length) return;
    const moves = removalMovesFrame(normalised.modelParts, apart ?? [], [...(apart ?? []), ...bodies]);
    setSelected([]);
    update((d) => leaveOutBodies(d, bodies, moves), { label: COPY.edits.leaveOut(countOf(bodies)) });
  };
  const includeAllParts = (): void => {
    if (!apart?.length || !normalised) return;
    const moves = removalMovesFrame(normalised.modelParts, apart, []);
    update((d) => includeAllBodies(d, moves), { label: COPY.edits.includeAll });
  };
  const keepFloating = (): void =>
    update(
      (d) => ({ ...d, setup: { ...d.setup, keepFloating: [...new Set([...(d.setup.keepFloating ?? []), ...floatingBodies])].sort((a, b) => a - b) } }),
      { label: COPY.edits.keepFloating },
    );
  // ---- the parts' colours (`partColors.ts`): drawn and baked, never measured or searched on
  const colors = doc?.setup.colors;
  const colorKey = JSON.stringify(colors?.map((c) => [c.color, c.bodies]) ?? 0);
  // what is drawn, made again only when its own arrays or a colour change: every triangle at Full detail, whose
  // measured copy is only clicked and keeps the file's colours
  const drawnFrom = normalised?.shownParts ?? normalised?.modelParts;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const drawn = useMemo(() => (drawnFrom ? withColors(drawnFrom, colors) : null), [drawnFrom, colorKey]);
  const coloredBodies = useMemo(() => {
    const gone = new Set(removed ?? []);
    return (colors ?? []).flatMap((c) => c.bodies.filter((b) => !gone.has(b)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colorKey, removed]);
  const colorParts = (hex: string | null): void => {
    setDialog(null);
    if (!selected.length) return;
    const n = countOf(selected);
    // the selection's tint would hide the new colour; Color, off with nothing selected, gives its focus to Done
    setSelected([]);
    pendingFocus.current = 'ri-select';
    if (doc && colorBodies(doc, selected, hex) !== doc) update((d) => colorBodies(d, selected, hex), { label: hex ? COPY.edits.color(n) : COPY.edits.resetColors });
  };
  // the colour dialog is about parts of the model it was opened on
  useEffect(() => setDialog((d) => (d?.kind === 'color' ? null : d)), [model]);
  // the mode belongs to the Model step: leaving it ends the mode and drops the selection
  useEffect(() => {
    if (step === 0) return;
    setDeleting(false);
    setSelected([]);
  }, [step]);
  // the Delete (or Backspace) key deletes the selection, unless a field has the keys
  const deleteRef = useRef<() => void>(() => {});
  deleteRef.current = () => deleteParts(selected);
  useEffect(() => {
    // a dialog over the model has the keys
    if (!deletePicking || dialog) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      deleteRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [deletePicking, dialog]);
  /** a click in the preview while deleting: that part (every body of its CAD solid) alone is the selection,
   *  or Shift adds or takes it out */
  const onSelectBody = (body: number, shift: boolean): void => {
    const solid = peers(body);
    const set = new Set(solid);
    setSelected((cur) =>
      shift
        ? cur.includes(body)
          ? cur.filter((b) => !set.has(b))
          : [...new Set([...cur, ...solid])]
        : cur.length === solid.length && cur.every((b) => set.has(b))
          ? []
          : [...solid],
    );
  };

  const highlight = useMemo(() => {
    if (step === 0) {
      // the selection while deleting, else what floats apart from the robot while it is offered
      // (orange: what is left out of the footprint, which stays in view on this step)
      const active = deleting ? selected : floatingBodies;
      const others = apart ?? [];
      return active.length || others.length ? { active, others } : null;
    }
    if (step !== MOVING_STEP || !motion) return null;
    // the part active in the parts list, tinted as one under the pointer is (the whole solid)
    const focus = listFocus !== null ? [...(peers ? peers(listFocus) : [listFocus])] : [];
    // the open hood: its parts, the rest of the moving parts as others
    if (hoodPicking && listHood) {
      const inHood = new Set(listHood.bodies);
      return { active: listHood.bodies, others: motion.flatMap((g) => g.bodies.filter((x) => !inHood.has(x))), focus };
    }
    // the selected row, or else the one under the pointer
    const shown = activeMotion ?? (hoverMotion !== null && hoverMotion < motion.length ? hoverMotion : null);
    const active = shown !== null ? (motion[shown]?.bodies ?? []) : [];
    const others = motion.flatMap((g, i) => (i === shown ? [] : g.bodies));
    return active.length || others.length || focus.length ? { active, others, focus } : null;
  }, [step, motion, activeMotion, hoverMotion, deleting, selected, floatingBodies, apart, listFocus, peers, hoodPicking, listHood]);

  // ---- undo and redo (`editorHistory.ts`) -------------------------------------------------------
  // The step the player is on stays: moving between steps is not an edit, and an undo that also
  // jumped to another step would move them somewhere they did not ask to go. The preview shows the
  // model on every step, and the button's title names what is taken back.
  /** not while a file is read (what it reads replaces the document) or the model is baked */
  const historyFrozen = !!phase || busy;
  const stepHistory = (dir: 'undo' | 'redo', fromButton = false): void => {
    const cur = draftRef.current;
    if (!cur || historyFrozen || dialog) return;
    const r = (dir === 'undo' ? undoDoc : redoDoc)(cur.doc, cur.history, Date.now());
    if (!r) return;
    setWheelDrag(null);
    // a row being picked that the step took away
    if (activeMotion !== null && !r.doc.setup.motion?.[activeMotion]) setActiveMotion(null);
    // the last step either way disables the button pressed, so focus goes to the other one
    if (fromButton && !(dir === 'undo' ? nextUndo(r.history) : nextRedo(r.history))) pendingFocus.current = dir === 'undo' ? 'ri-redo' : 'ri-undo';
    // the list as found it puts back is the current one for its own build, or it is not used (`settleUndo`)
    const s = settleUndo(r.doc, cur.doc, keys.current.get(cur.model as PreparedModel)?.get(hashOf(basisKey(r.doc))), aimMemo.current);
    if (s.look) followed.current = { model: cur.model, build: '' };
    setDraft({ ...cur, doc: s.doc, history: r.history });
  };
  const historyKeys = useRef(stepHistory);
  historyKeys.current = stepHistory;
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const dir = historyShortcut(e);
      // a text or number field, a select or an editable region keeps its own undo
      if (!dir || ownsUndo(e.target as HTMLElement | null)) return;
      e.preventDefault();
      historyKeys.current(dir);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ---- render ----------------------------------------------------------------------------------
  if (notFound) {
    return (
      <>
        <div className="ds-head">
          <button type="button" className="ds-back" onClick={onBack}>
            {COPY.back}
          </button>
        </div>
        <div className="ds-empty">
          <p className="big">{COPY.notFoundBig}</p>
          <p>{COPY.notFoundText}</p>
          <button type="button" className="ds-btn" onClick={onBack}>
            {COPY.backToRobot}
          </button>
        </div>
      </>
    );
  }
  if (!doc) return <div className="ds-loading">{restoring ? COPY.restoring : COPY.loading}</div>;

  const hasModel = !!m;
  const parkedN = doc ? parkedParts(doc.setup, (at) => doc.reads?.find((r) => r.at === at)?.solids) : 0;
  const draftNote = hasModel && draftFull !== null ? COPY.draftNotSaved(draftFull) : null;
  // an edit's unsaved changes that came back from this device: said in the status line until the next edit.
  // Not on Review, whose line is the count of what is left to fix (it is the sum of the rest). Only for a
  // draft with changes in it (`EditorDoc.edited`): one that was merely opened is the saved robot (RI-02)
  const restoredLine = hasModel && restoredNote && doc.edited ? COPY.draftRestored : null;
  // the parts parked at another Detail (`parkedParts`): one line on the Moving parts step, gone at none
  const motionLine = hasModel && parkedN && step === MOVING_STEP ? COPY.detailLost(parkedN) : null;
  const stepCounts = [0, 0, 0, 0];
  const stepBlocks = [0, 0, 0, 0];
  for (const it of items) {
    if (it.level === 'block' || it.level === 'warn') stepCounts[stepOf(it)]++;
    if (it.level === 'block') stepBlocks[stepOf(it)]++;
  }
  const title = doc.editId ? COPY.titleEdit(doc.spec.name || 'robot') : COPY.titleNew;
  const toUndo = nextUndo(draft?.history);
  const toRedo = nextRedo(draft?.history);
  // WHAT THE MODEL STEP SAYS ABOUT A MODEL THAT CANNOT BE USED, besides what the last read said: the engine
  // would not load for a restored draft, or the measurement is not coming. Both end "Measuring…" (which had a
  // Cancel that did nothing and no way out but waiting) and leave the ways out on the screen
  // (the engine counts as down only while it is not loaded: a read started meanwhile may have loaded it)
  const engineMissing = engineDown && !eng;
  const shownError: DropError | null =
    error ??
    (engineMissing
      ? { text: COPY.engineFailed, extra: { label: COPY.tryAgain, run: () => { setEngineDown(false); ensureEngine().catch(() => setEngineDown(true)); } } }
      : measureBroke
        ? { text: COPY.measureFailed(hasModel && !!toUndo) }
        : null);
  const measuringPhase: Phase | null =
    model && !normalised && !engineMissing && !measureBroke ? { title: doc.source?.name ?? doc.sourceName ?? '', label: COPY.phase.measure } : null;
  // each step draws what it is about: the wheels and the contacts on the Model step, the placements
  // on Mechanisms, the moving parts on theirs, and all of it on Review
  const previewState = m && normalised
    ? {
        parts: normalised.shownParts ? normalised.modelParts : drawn,
        shown: normalised.shownParts ? drawn : null,
        hull: m.hull,
        wheels: step === 0 || step === 1 || step === REVIEW_STEP ? shownWheels : null,
        contacts: step === 0 ? m.wheels.contacts : null,
        origin: step === 0 ? m.origin : null,
        // the Mechanisms step draws its placements as handles to drag (`gizmo`), Review as plain marks
        mech: step === REVIEW_STEP ? doc.mech : null,
        gizmo: gizmoState,
        size: m.size,
        showCube: true,
        motion: m.motion ?? null,
        playing: playing && step === MOVING_STEP && !picking,
        highlight: playing ? null : highlight,
        picking: picking || deletePicking,
        boxing,
        selectable: step === MOVING_STEP && !picking,
        hidden: picking ? previewHidden : null,
        peers,
        // the selected row runs alone with its axle drawn; under reduced motion it is held at the end asked for
        focus: picking && activeMotion !== null ? { row: activeMotion, pose: reducedMotion ? motionPose : ('loop' as const) } : null,
        shots:
          step === MOVING_STEP || step === REVIEW_STEP
            ? shotArrowList.map((s) => ({ at: s.at, deg: s.deg, on: step === MOVING_STEP && openShot === (s.turret ?? 'fixed') }))
            : null,
      }
    : null;
  // DEV BUILDS ONLY (the offscreen editor probe, `scripts/cadfieldprobe.cjs --phases edit`): what the editor holds
  // after each render. Vite drops the block from a production build (checked by grepping `dist` for the name)
  if (import.meta.env.DEV) {
    (window as unknown as { __dsimImportProbe?: unknown }).__dsimImportProbe = { doc, parts: m?.motion ?? null, spec: built?.spec ?? null, shots: shotList, history: { undo: toUndo?.label ?? null, redo: toRedo?.label ?? null } };
  }
  /** a placement handle dragged in the 3D view: one undo step per handle, the way the map's drag is */
  const gizmo = {
    select: setSelHandle,
    move: (key: string, p: { x: number; y: number; z: number }): void => {
      if (!m) return;
      const aim = key.endsWith(AIM);
      const base = aim ? key.slice(0, -AIM.length) : splitKey(key)[0];
      const name = lowerFirst(defs.find((d) => d.key === base)?.label ?? '');
      update(
        (d) => {
          const next = d.mech ? moveHandle(d.mech, defs, m.hull, key, p, m.heightIn) : null;
          return next ? { ...d, mech: next } : d;
        },
        aim ? { label: COPY.edits.aim(name), key: `mech:${base}:aim` } : { label: COPY.edits.move(name), key: `mech:${base}` },
      );
    },
  };
  const marks = !m
    ? null
    : step === 0
      ? deleting
        ? COPY.legend.deleting
        : floating.length
          ? COPY.legend.floating
          : apart?.length
            ? `${COPY.legend.model} ${COPY.legend.apart}`
            : COPY.legend.model
      : step === 1
        ? COPY.legend.drive
        : step === 2
          ? defs.length && doc.mech
            ? COPY.legend.mechEdit
            : COPY.legend.mech({ intake: !!doc.mech?.intakes?.length, shooter: !!doc.mech?.shooter, place: !!doc.mech?.place })
          : step === MOVING_STEP
            ? motion?.length
              ? // the selected part's tint is not drawn while it is out of its start pose
                picking && (!reducedMotion || motionPose === 'end')
                ? COPY.legend.movingFocus
                : COPY.legend.moving
              : null
            : null;

  const legend = boxing && marks ? `${marks} ${COPY.boxLegend(coarse)}` : marks;

  const mechPanel =
    built && m && doc.mech ? (
      <MechanismsStep
        game={game}
        spec={built.spec}
        onSpec={editSpec}
        hull={m.hull}
        heightIn={m.heightIn}
        mech={doc.mech}
        home={defaultMechFor(game, built.spec, m.origin, doc.cadMech ?? null)}
        defs={defs}
        checks={mechChecks}
        selected={selHandle}
        onSelect={setSelHandle}
        // a handle dragged, stepped by keys or by its slider is one step per handle
        onMech={(next: ImportedMech) => update((d) => ({ ...d, mech: next }), mechEdit(doc.mech, next, defs))}
        onReset={() => update((d) => ({ ...d, mech: null }), { label: COPY.edits.resetPlacement })}
        cadNote={doc.cadBuild?.length ? COPY.cadBuild(doc.cadBuild) : undefined}
        tuning={
          <TunePanel
            id="ri-tune-mech"
            title={COPY.tuneMech}
            fields={mechTuneFields(game, built.spec)}
            tune={doc.setup.tune}
            onTune={(tune) => update((d) => ({ ...d, setup: { ...d.setup, tune } }), { label: COPY.edits.change(lowerFirst(COPY.tuneMech)) })}
          />
        }
      />
    ) : null;

  const movingPanel =
    built && m ? (
      <MotionPanel
        countOf={countOf}
        game={game}
        groups={motion ?? []}
        parts={m.motion ?? []}
        active={picking ? activeMotion : null}
        target={pickTarget}
        playing={playing}
        onHover={setHoverMotion}
        onActive={(i, target = 'bodies') => {
          if (i !== null) setHoodOpen(false);
          setActiveMotion(i);
          setPickTarget(target);
          if (i !== activeMotion) setMotionPose('start');
          if (i !== null) setPlaying(false);
        }}
        onChange={setMotion}
        onAdd={addMotionPart}
        onRemove={removeMotionPart}
        onReset={resetMotionPart}
        onKind={changeMotionKind}
        removedRows={doc?.setup.removedRows ?? []}
        onRestore={restoreMotionPart}
        notMoving={doc?.setup.notMoving ?? []}
        onRestoreStill={restoreStillParts}
        clearable={anyEdits(doc?.setup ?? {}) || !!exitCleared(doc?.setup.foundMotion?.exit, doc?.mech)}
        onClear={() => setDialog({ kind: 'clear' })}
        isolated={isolate && isolate.of === model && isolate.row === activeMotion ? { carrier: isolate.carrier } : null}
        onIsolate={(v) => setIsolate(v && activeMotion !== null ? { of: model, row: activeMotion, carrier: v.carrier } : null)}
        shots={shotList}
        shot={openShot}
        onShotOpen={(k) => {
          if (k !== null) setHoodOpen(false);
          setOpenShot(k);
        }}
        onExitPick={(k, on) => {
          setHoodOpen(false);
          setOpenShot(k);
          setPickTarget(on ? 'exit' : 'bodies');
        }}
        onShot={setShot}
        onFlip={flipShot}
        hidden={hiddenBodies.length}
        hideMode={hideMode}
        onHideMode={setHideMode}
        onShowAll={() => {
          setHiddenSet(NO_HIDDEN);
          setIsolate(null);
        }}
        reduced={reducedMotion}
        pose={motionPose}
        onPose={setMotionPose}
        hood={doc?.setup.hood}
        onHood={(next, label) => setTrust((t) => edits.hood(t, next), { label })}
        hoodOpen={hoodOpen}
        onHoodOpen={(open, target = 'hood') => {
          setHoodOpen(open);
          setPickTarget(open ? target : 'bodies');
          if (open) {
            setActiveMotion(null);
            setOpenShot(null);
            setPlaying(false);
          }
        }}
        hoodEdited={hoodEdited(doc?.setup.hood)}
        hoodFoundPin={doc?.setup.foundMotion?.hood?.pin}
        onHoodReset={() =>
          setTrust((t) => {
            const h = resetHood(t);
            return h ? edits.hood(t, h) : null;
          }, { label: COPY.edits.resetHood })
        }
        lineFirst={lineFirst}
        partEntries={partList}
        partStateOf={partStateOf}
        onListPick={(b) => onPickBody(b, true)}
        onListFocus={setListFocus}
        onRefind={refindMotion}
        finding={finding || !!doc?.carry}
        findFailed={findFailed}
        onPlay={(on) => {
          setPlaying(on);
          if (on) setActiveMotion(null);
        }}
      />
    ) : null;

  // ONE GATE for Save (header and Review), Export and Test drive (`leaveGate`): a file being read (it
  // replaces the model), a bake or a measurement, a block, or what the editor reads by itself not yet in
  // (`autoDone`: a new file's build and moving parts, a Detail change's moving parts), so nothing leaves
  // the editor half-read
  const gate = leaveGate({ reading: !!phase, busy, measuring, blocked, autoDone: autoDoneOf(doc), searching: finding || (!!doc && listBehind(doc) && gaveUp !== buildKey(doc)) });
  const why = gate.why ?? undefined;
  // a read goes on while the player is on another step (the rail stays live): its bar is on the Model step,
  // so the title of the step they are on says one is running, and Save says why it waits
  const readingNote = phase && step !== 0 ? COPY.phase.read(phase.title) : null;
  return (
    <>
      <div className="ds-head">
        <button
          type="button"
          className="ds-back"
          onClick={() => {
            void flushDraft(key);
            onBack();
          }}
        >
          {COPY.back}
        </button>
        <span className="ds-head-spacer" />
        {/* Discard is there whenever a model is in the draft, measured or not: a restored draft that never
            measures (`measureBroke`) has no other way to be put away */}
        {hasModel || model ? (
          <div className="ds-actions ds-import-headacts">
            {hasModel ? (
              <>
            <button
              type="button"
              id="ri-undo"
              className="ds-btn ghost small"
              disabled={!toUndo || historyFrozen}
              title={COPY.withKeys(COPY.undoAria(toUndo?.label ?? null), COPY.undoKeys(MAC))}
              aria-label={COPY.undoAria(toUndo?.label ?? null)}
              aria-keyshortcuts="Control+Z Meta+Z"
              onClick={() => stepHistory('undo', true)}
            >
              {COPY.undo}
            </button>
            <button
              type="button"
              id="ri-redo"
              className="ds-btn ghost small"
              disabled={!toRedo || historyFrozen}
              title={COPY.withKeys(COPY.redoAria(toRedo?.label ?? null), COPY.redoKeys(MAC))}
              aria-label={COPY.redoAria(toRedo?.label ?? null)}
              aria-keyshortcuts="Control+Shift+Z Control+Y Meta+Shift+Z"
              onClick={() => stepHistory('redo', true)}
            >
              {COPY.redo}
            </button>
              </>
            ) : null}
            <button type="button" className="ds-btn ghost small" onClick={() => setDialog({ kind: 'discard' })}>
              {doc.editId ? COPY.discardEdit : COPY.discardNew}
            </button>
          </div>
        ) : null}
        {/* SAVE FROM ANY STEP (2026-11-06, "as streamlined as possible"): a model the importer read right
            needs no step walked through. Review keeps its own, with Test drive and Export. Not
            `primary`: the step's own action (Next) stays the pad's Y, which presses the first
            `.ds-btn.primary` on the page (`PadNavLayer`). Its own item, so a phone puts it beside Back
            instead of alone on a line under the group (`.ds-import-headsave`) */}
        {hasModel && step < REVIEW_STEP ? (
          <button
            type="button"
            id="ri-save-head"
            className="ds-btn small ds-import-headsave"
            disabled={!gate.ok && !gate.review}
            title={gate.review ? COPY.fixOnReview : why}
            onClick={gate.review ? () => goStep(REVIEW_STEP) : save}
          >
            {doc.editId ? COPY.saveEdit : COPY.saveNew}
          </button>
        ) : null}
      </div>
      <h1 className="ds-h1">{title}</h1>

      <div className="ds-import">
        <div className={`ds-import-in${step === MOVING_STEP && hasModel ? ' moving' : ''}`}>
        <nav className="ds-tabs ds-import-steps" aria-label={COPY.stepsAria} data-padnav-sections>
          {COPY.steps.map((label, i) => (
            <button
              key={label}
              type="button"
              className={`ds-tab${step === i ? ' on' : ''}`}
              aria-current={step === i ? 'step' : undefined}
              disabled={i > 0 && !hasModel}
              onClick={() => goStep(i as StepIndex)}
            >
              <span className="n">{i + 1}</span> {label}
              {/* a badge only for what needs looking at: a tick on every step said nothing, and five
                  tabs with one each did not fit a row. Review carries none: it is the sum of the rest */}
              {hasModel && i < REVIEW_STEP && stepCounts[i] ? (
                <span className={`ds-badge ${stepBlocks[i] ? 'danger' : 'warn'}`}>
                  {stepCounts[i]}
                  <span className="ds-sr"> {COPY.stepOpen(stepCounts[i])}</span>
                </span>
              ) : null}
            </button>
          ))}
        </nav>

        <PreviewPane
          eng={eng}
          state={previewState}
          legend={legend}
          onPickBody={onPickBody}
          onPickBox={onPickBox}
          box={boxStep ? { on: boxing, set: (on) => setBoxOn((v) => ({ ...v, [boxStep]: on })) } : null}
          gizmo={gizmo}
          empty={<p className="ds-hint ds-import-preview-empty">{COPY.previewEmpty}</p>}
          fallback={
            m ? (
              <TopDownMap
                hull={m.hull}
                handles={[]}
                contacts={m.wheels.contacts}
                origin={m.origin}
                selected={null}
                ariaLabel={COPY.footprintAria}
                readOnly
              />
            ) : null
          }
        />

        <div className="ds-import-dock">
        <section ref={bodyRef} className="ds-panel ds-import-body">
          <div className="ds-panel-h">
            {step === REVIEW_STEP && hasModel ? (
              <h2 className={`ds-panel-title notice${blocked ? ' error' : ''}`} role="status">
                {actionError ?? draftNote ?? (busy ? COPY.working : readingNote ?? (measuring ? COPY.phase.measure : ((blocked ? null : motionLine) ?? reviewSummary(items))))}
              </h2>
            ) : (
              // a measurement past `MEASURING_NOTICE_MS` takes the title's place, as a status does on
              // the Controls screen: the slot keeps its line, so nothing below it moves. So does a
              // draft that is not being kept (`draftNote`), which a reload would lose
              <h2
                className={`ds-panel-title${measuringLong || draftNote || restoredLine || readingNote || motionLine ? ' notice' : ''}`}
                role={measuringLong || draftNote || restoredLine || readingNote || motionLine ? 'status' : undefined}
              >
                {actionError ?? draftNote ?? restoredLine ?? (readingNote ?? (measuringLong ? COPY.phase.measure : (motionLine ?? COPY.steps[step])))}
              </h2>
            )}
          </div>
          <div className="ds-panel-body stack">
            {step === 0 || !hasModel ? (
              <ModelStep
                doc={doc}
                m={m}
                // a restored draft's model is measured before the step can show it
                phase={phase ?? measuringPhase}
                error={shownError}
                onDismissError={
                  error
                    ? () => {
                        setError(null);
                        // the banner held focus: it goes to the step's first control, not to the page
                        pendingFocus.current = 'ri-front';
                      }
                    : undefined
                }
                wheels={shownWheels}
                selectedWheel={selWheel}
                layout={layout}
                onFiles={(f, budget) => {
                  setPendingFiles(null);
                  void onFiles(f, budget);
                }}
                pendingFiles={pendingFiles}
                onStartPending={startPendingFiles}
                onKeepPending={() => setPendingFiles(null)}
                checkFiles={async (f) => {
                  const sel = await checkFiles(f);
                  return sel.ok ? null : sel.text;
                }}
                onCancel={() => {
                  gen.current++;
                  // terminates the import's workers: the CPU stops with the bar
                  importAbort.current?.abort();
                  setPhase(null);
                  // "Measuring…" with no read behind it is the measure worker, which cannot be stopped: the
                  // player is let out of the wait instead (the ways out show; a measurement that does land
                  // takes the editor back by itself)
                  if (!phase && model && !normalised) setFailedFor(model);
                }}
                onSetup={(patch) =>
                  update((d) => {
                    // units, up and yaw move the model frame, and the placements with it; the build read
                    // from the model is read again in the new frame while the player has not changed it
                    if (!('units' in patch || 'up' in patch || 'yaw' in patch)) return { ...d, setup: { ...d.setup, ...patch } };
                    return { ...d, setup: { ...d.setup, ...patch }, ...frameMoved(d) };
                  }, setupEdit(patch))
                }
                onWheel={onWheel}
                onRect={onRect}
                onSelectWheel={setSelWheel}
                onLayout={onLayout}
                onDetail={onDetail}
                canReread={!!sourceFiles.current}
                parts={{
                  deleted: removed?.length ?? 0,
                  apart: apart?.length ?? 0,
                  selected: selected.length,
                  deleting,
                  colored: coloredBodies.length,
                  shown: {
                    deleted: removed?.length ? countOf(removed) : 0,
                    apart: apartCount,
                    selected: selected.length ? countOf(selected) : 0,
                    colored: coloredBodies.length ? countOf(coloredBodies) : 0,
                  },
                  countOf,
                  floating: floating.length
                    ? { count: countOf(floatingBodies), near: floating[0].gapIn, far: floating[floating.length - 1].gapIn }
                    : null,
                  onDeleting: (on) => {
                    setDeleting(on);
                    setSelected([]);
                  },
                  onDelete: () => deleteParts(selected),
                  onColor: () => setDialog({ kind: 'color' }),
                  onResetColors: () => update(resetColors, { label: COPY.edits.resetColors }),
                  onLeaveOut: () => leaveOutParts(selected),
                  onIncludeAll: includeAllParts,
                  onRestore: restoreParts,
                  onDeleteFloating: () => deleteParts(floatingBodies),
                  onKeepFloating: keepFloating,
                }}
              />
            ) : step === 1 ? (
              <DrivetrainStep
                drive={doc.setup.drive}
                motorFrom={doc.cadMotor !== undefined && doc.cadMotor === motorKey(doc.setup.drive.motor) ? 'model' : !doc.editId && motorKey(doc.setup.drive.motor) === motorKey(defaultImportSetup().drive.motor) ? 'default' : undefined}
                numbers={numbers}
                onDrive={(patch) => update((d) => ({ ...d, setup: { ...d.setup, drive: { ...d.setup.drive, ...patch } } }), driveEdit(patch))}
                tuning={
                  built ? (
                    <TunePanel
                      id="ri-tune-drive"
                      title={COPY.tuneDrive}
                      fields={driveTuneFields(built.spec)}
                      tune={doc.setup.tune}
                      onTune={(tune) => update((d) => ({ ...d, setup: { ...d.setup, tune } }), { label: COPY.edits.change(lowerFirst(COPY.tuneDrive)) })}
                    />
                  ) : null
                }
              />
            ) : step === 2 ? (
              mechPanel
            ) : step === MOVING_STEP ? (
              movingPanel
            ) : (
              <ReviewStep
                items={items}
                spec={doc.spec}
                // typing is one step per field until it pauses
                onIdentity={(patch) =>
                  update((d) => ({ ...d, spec: { ...d.spec, ...patch } }), {
                    label: 'name' in patch ? COPY.edits.rename : 'teamName' in patch ? COPY.edits.change(lowerFirst(COPY.teamName)) : COPY.edits.teamNumber,
                    key: `id:${Object.keys(patch).join()}`,
                  })
                }
                onFix={(it: ReviewItem) => it.fix && goStep(it.fix.step, it.fix.focus)}
              />
            )}
          </div>
        </section>

        <div className="ds-actions ds-import-foot">
          {step > 0 ? (
            <button type="button" className="ds-btn ghost" data-padnav-secondary onClick={() => goStep((step - 1) as StepIndex)}>
              {COPY.prev}
            </button>
          ) : null}
          <span className="ds-head-spacer" />
          {step < REVIEW_STEP ? (
            <button
              type="button"
              className="ds-btn primary"
              disabled={!hasModel}
              onClick={() => goStep((step + 1) as StepIndex)}
            >
              {COPY.next(COPY.steps[step + 1])}
            </button>
          ) : (
            <>
              <button type="button" className="ds-btn" disabled={!gate.ok} title={why} aria-describedby={why ? 'ri-why' : undefined} onClick={exportIt}>
                {COPY.exportFile}
              </button>
              <button
                type="button"
                id="ri-testdrive"
                className="ds-btn"
                disabled={!gate.ok}
                title={why}
                aria-describedby={why ? 'ri-why' : undefined}
                onClick={testDrive}
              >
                {COPY.testDrive}
              </button>
              <button
                type="button"
                className="ds-btn primary"
                disabled={!gate.ok}
                title={why}
                aria-describedby={why ? 'ri-why' : undefined}
                onClick={save}
              >
                {doc.editId ? COPY.saveEdit : COPY.saveNew}
              </button>
              {why ? (
                <span id="ri-why" className="ds-sr">
                  {why}
                </span>
              ) : null}
            </>
          )}
        </div>
        </div>
        </div>
      </div>

      {dialog?.kind === 'discard' ? (
        <ConfirmDialog
          title={doc.editId ? COPY.discardTitleEdit : COPY.discardTitleNew}
          body={<p className="ds-hint">{doc.editId ? COPY.discardBodyEdit(doc.spec.name || 'This robot') : COPY.discardBodyNew}</p>}
          confirm={COPY.discard}
          danger
          onConfirm={() => void discard()}
          onClose={() => setDialog(null)}
        />
      ) : dialog?.kind === 'clear' ? (
        // Clear on the Moving parts step: every edit back to what was found, as ONE undo step
        <ConfirmDialog
          title={COPY.clearTitle}
          body={<p className="ds-hint">{COPY.clearBody}</p>}
          confirm={COPY.clearConfirm}
          danger
          onConfirm={() => {
            setDialog(null);
            clearMotionEdits();
          }}
          onClose={() => setDialog(null)}
        />
      ) : dialog?.kind === 'color' && selected.length && normalised ? (
        <ColorDialog
          title={COPY.colorTitle(countOf(selected))}
          initial={bodyColor(normalised.shownParts ?? normalised.modelParts, selected[0], colors) ?? '#808080'}
          canReset={selected.some((b) => colors?.some((c) => c.bodies.includes(b)))}
          full={(hex) => (colorsFull(colors, selected, hex) ? COPY.colorsFull(PART_COLORS_MAX) : null)}
          onApply={colorParts}
          onReset={() => colorParts(null)}
          onClose={() => setDialog(null)}
        />
      ) : dialog?.kind === 'dup' ? (
        <DuplicateDialog
          name={dialog.name}
          onReplace={dialog.replace}
          onKeepBoth={dialog.keepBoth}
          onClose={() => {
            setDialog(null);
            setPhase(null);
          }}
        />
      ) : null}
    </>
  );
}
