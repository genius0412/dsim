import { useRef, useState } from 'react';
import type { HudSnapshot } from '../game';
import { DEFAULT_MOBILE_LAYOUT, TOUCH_FADE_MAX, TOUCH_KEEP, TOUCH_SIZE } from '../settings';
import type { MobileLayout, RobotSpec } from '../types';
import { clamp } from '../math';
import { useViewport } from './MobileControls';
import {
  hiddenTouchButtons,
  packTouchControls,
  touchBuildOf,
  visibleTouchButtons,
  withDriveThumb,
  withTouchHidden,
  withTouchPos,
  withTouchTweak,
  type PlacedControl,
  type TouchControl,
  type TouchSlot,
} from './mobileActions';

/** one control as the editor draws it */
interface Item {
  id: TouchControl;
  name: string;
  at: PlacedControl;
  slot?: TouchSlot;
  hidden: boolean;
  btn?: { label: string; glyph: string; cls: string };
}

/** the panel's widths and its gap to the screen and to the control being edited (`phone-match.css`) */
const PANEL = { max: 340, min: 250, gap: 12 } as const;
/** a finger that moved less than this was a tap */
const DRAG_FROM = 6;
/** px one arrow press moves */
const NUDGE = 8;

/**
 * THE BUTTON EDITOR (owner, approved from pictures 2026-12-26): the touch pad where it really is, a tap to
 * pick a control, and its settings in a panel over the FIELD, since the thumbs' areas are what is being
 * edited. Hidden buttons are dashed ghosts here and nowhere else. Every change is saved as it is made.
 */
export function MobileLayoutEditor({
  hud,
  spec,
  layout,
  onChange,
  onDone,
}: {
  hud: HudSnapshot | null;
  spec: RobotSpec;
  layout: MobileLayout;
  onChange: (l: MobileLayout) => void;
  onDone: () => void;
}) {
  const vp = useViewport();
  const [picked, setPicked] = useState<TouchControl | null>(null);
  const [undo, setUndo] = useState<MobileLayout[]>([]);
  /** the layout under a finger, saved when it lifts */
  const [draft, setDraft] = useState<MobileLayout | null>(null);
  const drag = useRef<{ x: number; y: number; dx: number; dy: number; moved: boolean } | null>(null);
  if (!hud) return null;

  const L = draft ?? layout;
  const build = touchBuildOf(hud, spec);
  const ghosts = hiddenTouchButtons(hud.game, build, L, hud.partner);
  const packed = packTouchControls(visibleTouchButtons(hud.game, build, L, hud.partner), L, vp, ghosts);
  const items: Item[] = [
    { id: 'drive', name: 'Drive stick', at: packed.drive, slot: 'drive', hidden: false },
    { id: 'turn', name: 'Turn stick', at: packed.turn, slot: 'turn', hidden: false },
    ...packed.buttons.map((p) => ({
      id: p.button.action,
      name: p.button.label[0] + p.button.label.slice(1).toLowerCase(),
      at: p,
      slot: p.button.slot,
      hidden: ghosts.includes(p.button),
      btn: p.button,
    })),
  ];
  const canHide = (i: Item): boolean => !!i.btn && !(TOUCH_KEEP as readonly string[]).includes(i.id);
  // it opens on a button there is something to choose about
  const sel = items.find((i) => i.id === picked) ?? items.find(canHide) ?? items[0];
  const tweak = L.tweaks?.[sel.id];
  const size = tweak?.size ?? 1;
  const fade = tweak?.fade ?? 0;

  const change = (next: MobileLayout): void => {
    setUndo((u) => [...u, layout]);
    onChange(next);
  };
  const place = (i: Item, x: number, y: number): MobileLayout =>
    withTouchPos(layout, i.id, i.slot, { x: clamp(x / vp.w, 0, 1), y: clamp(y / vp.h, 0, 1) });
  const step = (by: number, of: number): number => Math.round((of + by) * 10) / 10;

  // THE PANEL STANDS BETWEEN THE TWO THUMBS, and beside the picked control where the screen has no room
  // for that. One it still covers is picked by name.
  const inner = (left: boolean): number[] =>
    items.filter((i) => i.at.x < vp.w / 2 === left).map((i) => (left ? i.at.x + i.at.size / 2 : i.at.x - i.at.size / 2));
  const from = Math.max(0, ...inner(true));
  const to = Math.min(vp.w, ...inner(false));
  const width = Math.min(vp.w - 2 * PANEL.gap, clamp(to - from - 2 * PANEL.gap, PANEL.min, PANEL.max));
  let left = clamp((from + to - width) / 2, PANEL.gap, vp.w - PANEL.gap - width);
  const r = sel.at.size / 2 + PANEL.gap;
  if (sel.at.x + r > left && sel.at.x - r < left + width) {
    left = sel.at.x < vp.w / 2 ? sel.at.x + r : sel.at.x - r - width;
    left = clamp(left, PANEL.gap, vp.w - PANEL.gap - width);
  }

  const grab = (i: Item) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      setPicked(i.id);
      drag.current = { x: e.clientX, y: e.clientY, dx: i.at.x - e.clientX, dy: i.at.y - e.clientY, moved: false };
    },
    onPointerMove: (e: React.PointerEvent) => {
      const d = drag.current;
      if (!d || (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < DRAG_FROM)) return;
      d.moved = true;
      setDraft(place(i, e.clientX + d.dx, e.clientY + d.dy));
    },
    onPointerUp: () => {
      drag.current = null;
      if (draft) change(draft);
      setDraft(null);
    },
    onPointerCancel: () => {
      drag.current = null;
      setDraft(null);
    },
    onClick: () => setPicked(i.id),
  });

  return (
    <>
      <div className="mobile-overlay">
        {items.map((i) => {
          const f = L.tweaks?.[i.id]?.fade;
          const shared = {
            type: 'button' as const,
            style: { left: i.at.x, top: i.at.y, width: i.at.size, height: i.at.size, opacity: f ? 1 - f : undefined },
            'aria-label': i.hidden ? `${i.name}, hidden` : i.name,
            'aria-pressed': i === sel,
            ...grab(i),
          };
          const state = `editing${i === sel ? ' sel' : ''}${i.hidden ? ' ghost' : ''}`;
          return i.btn ? (
            <button key={i.id} className={`mobile-btn ${i.btn.cls} ${state}`} {...shared}>
              <span className="mb-ico" aria-hidden>
                {i.btn.glyph}
              </span>
              <span className="mb-lbl">{i.btn.label}</span>
            </button>
          ) : (
            <button key={i.id} className={`mobile-joystick-base ${state}`} {...shared}>
              <span className="mobile-joystick-label">{i.id}</span>
              <span className="mobile-joystick-handle" style={{ width: i.at.size * 0.36, height: i.at.size * 0.36 }} />
            </button>
          );
        })}
      </div>
      <section className={`ph-edit${draft ? ' dragging' : ''}`} style={{ left, width }} aria-label="Edit buttons">
        <div className="ph-edit-row">
          <select className="ph-edit-name" aria-label="Button" value={sel.id} onChange={(e) => setPicked(e.target.value as TouchControl)}>
            {items.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
              </option>
            ))}
          </select>
          {canHide(sel) ? (
            <div className="ph-segs" role="group" aria-label={sel.name}>
              {[false, true].map((h) => (
                <button
                  key={String(h)}
                  className="ph-seg"
                  aria-pressed={sel.hidden === h}
                  onClick={() => sel.hidden !== h && change(withTouchHidden(layout, sel.id as Parameters<typeof withTouchHidden>[1], h))}
                >
                  {h ? 'Hidden' : 'Shown'}
                </button>
              ))}
            </div>
          ) : (
            <span className="ph-edit-note">Always shown</span>
          )}
        </div>
        <Stepper
          name="Size"
          value={`${Math.round(size * 100)}%`}
          less={size > TOUCH_SIZE.min && (() => change(withTouchTweak(layout, sel.id, { size: step(-0.1, size) })))}
          more={size < TOUCH_SIZE.max && (() => change(withTouchTweak(layout, sel.id, { size: step(0.1, size) })))}
        />
        <Stepper
          name="See-through"
          value={`${Math.round(fade * 100)}%`}
          less={fade > 0 && (() => change(withTouchTweak(layout, sel.id, { fade: step(-0.1, fade) })))}
          more={fade < TOUCH_FADE_MAX && (() => change(withTouchTweak(layout, sel.id, { fade: step(0.1, fade) })))}
        />
        <div className="ph-edit-row" role="group" aria-label="Move">
          <span>Move</span>
          {(
            [
              ['←', 'left', -NUDGE, 0],
              ['↑', 'up', 0, -NUDGE],
              ['↓', 'down', 0, NUDGE],
              ['→', 'right', NUDGE, 0],
            ] as const
          ).map(([glyph, way, dx, dy]) => (
            <button key={way} className="ds-btn" aria-label={`Move ${way}`} onClick={() => change(place(sel, sel.at.x + dx, sel.at.y + dy))}>
              {glyph}
            </button>
          ))}
        </div>
        <div className="ph-edit-foot">
          <button
            className="ds-btn"
            disabled={!undo.length}
            onClick={() => {
              onChange(undo[undo.length - 1]);
              setUndo(undo.slice(0, -1));
            }}
          >
            Undo
          </button>
          {/* the pad's overall size and which thumb drives are settings of their own */}
          <button className="ds-btn" onClick={() => change(withDriveThumb({ ...DEFAULT_MOBILE_LAYOUT, scale: layout.scale }, !!layout.rightDrive))}>
            Reset all
          </button>
          <button className="ds-btn primary" onClick={onDone}>
            Done
          </button>
        </div>
      </section>
    </>
  );
}

/** one − value + row; a side with nowhere to go is false */
function Stepper({ name, value, less, more }: { name: string; value: string; less: false | (() => void); more: false | (() => void) }) {
  return (
    <div className="ph-edit-row" role="group" aria-label={name}>
      <span>{name}</span>
      <button className="ds-btn" aria-label={`Less: ${name}`} disabled={!less} onClick={less || undefined}>
        −
      </button>
      <output>{value}</output>
      <button className="ds-btn" aria-label={`More: ${name}`} disabled={!more} onClick={more || undefined}>
        +
      </button>
    </div>
  );
}
