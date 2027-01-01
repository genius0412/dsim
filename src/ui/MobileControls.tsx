import { useEffect, useReducer, useRef, useState } from 'react';
import type { HudSnapshot } from '../game';
import type { InputManager } from '../input/input';
import type { MobileLayout, RobotSpec } from '../types';
import {
  packTouchControls,
  touchLiveOf,
  touchReady,
  touchButtonsOf,
  type PlacedTouchButton,
  type TouchButton,
  type Viewport,
} from './mobileActions';
import { installViewKey } from '../games/biobuzz/graphics/viewKey';

type Which = 'drive' | 'turn';
interface StickRT {
  active: boolean;
  touchId: number | null;
  bx: number; // base centre (screen px) while active
  by: number;
  hx: number; // handle offset from base
  hy: number;
}
const idleStick = (): StickRT => ({ active: false, touchId: null, bx: 0, by: 0, hx: 0, hy: 0 });

/** viewport size, re-read on resize + orientation change. The pad arranges itself against it
 *  (`packTouchControls`), so a rotation re-lays the whole thing out rather than reinterpreting
 *  a fraction that was only ever right one way up. */
export function useViewport(): Viewport {
  const read = (): Viewport => {
    // the notch, on the side it is really on (`phone.css`, `data-notch`)
    const css = getComputedStyle(document.documentElement);
    const side = (k: string): number => parseFloat(css.getPropertyValue(k)) || 0;
    return { w: window.innerWidth, h: window.innerHeight, l: side('--ph-notch-l'), r: side('--ph-notch-r') };
  };
  const [vp, setVp] = useState(read);
  useEffect(() => {
    const on = (): void => setVp(read());
    window.addEventListener('resize', on);
    window.addEventListener('orientationchange', on);
    return () => {
      window.removeEventListener('resize', on);
      window.removeEventListener('orientationchange', on);
    };
  }, []);
  return vp;
}

/**
 * THE LABEL DOES NOT FIT ITS CIRCLE at the 11px floor: HUMAN crossed both sides of its ring on every phone
 * under about 800 wide (44 to 53px buttons), and WHEELS on an 844 one (60px). Measured in the app's own
 * face: half a capital is 3.9px, an M adds 2.6 and a W 0.7 to that, and the letters' foot is 15.5px under the
 * centre. Its lower corners have to be inside the 2px ring, give or take a third of a pixel.
 */
export const tightLabel = (label: string, size: number): boolean => {
  const half = label.length * 3.9 + (label.split('M').length - 1) * 2.6 + (label.split('W').length - 1) * 0.7;
  return Math.hypot(half, 15.5) > size / 2 - 1.6;
};

/** one action button, pressed for as long as it is held.
 *
 * `idle` (a press would do nothing right now) rides the ARIA label and the `.idle` ghosting,
 * never the drawn label: `label` renders INSIDE the circle, so a suffix there wraps and
 * overflows it. An idle button still takes its press — see `touchReady`. */
function ActionButton({
  label,
  aria,
  idle,
  on,
  glyph,
  cls,
  size,
  left,
  top,
  fade = 0,
  onDown,
  onUp,
}: {
  label: string;
  aria: string;
  idle?: boolean;
  /** a button that SWITCHES something: is it on? Absent on every other one */
  on?: boolean;
  glyph: string;
  cls: string;
  size: number;
  left: number;
  top: number;
  /** the player's own see-through (`MobileTweak`) */
  fade?: number;
  onDown: () => void;
  onUp: () => void;
}) {
  const [pressed, setPressed] = useState(false);
  // A BUTTON THAT GOES AWAY UNDER A FINGER LETS GO: its touchend goes to an element no longer on the page
  const letGo = useRef<(() => void) | null>(null);
  letGo.current = pressed ? onUp : null;
  useEffect(() => () => letGo.current?.(), []);
  // POSITION, SIZE AND THE PLAYER'S FADE ONLY — the type scale is `.mobile-btn` / `.mobile-btn.shoot`
  // in the sheet, where the colours already live (`.mb-ico`/`.mb-lbl` size off it in em).
  const style: React.CSSProperties = { left, top, width: size, height: size, opacity: fade ? 1 - fade : undefined };
  if (tightLabel(label, size)) cls += ' tight';
  const full = idle ? `${aria} (not available now)` : aria;
  const down = (e: React.TouchEvent): void => {
    e.stopPropagation();
    setPressed(true);
    onDown();
  };
  const up = (e: React.TouchEvent): void => {
    e.stopPropagation();
    setPressed(false);
    onUp();
  };
  return (
    <button
      type="button"
      className={`mobile-btn ${cls}${on ? ' on' : ''}${idle ? ' idle' : ''}${pressed ? ' pressed' : ''}`}
      style={style}
      onTouchStart={down}
      onTouchEnd={up}
      onTouchCancel={up}
      aria-label={full}
      aria-pressed={on}
      aria-disabled={idle || undefined}
    >
      <span className="mb-ico" aria-hidden>
        {glyph}
      </span>
      <span className="mb-lbl">{label}</span>
    </button>
  );
}

export function MobileControls({
  inputManager,
  hud,
  spec,
  layout,
  covered = false,
}: {
  inputManager: InputManager;
  /**
   * the live HUD, or null before its first poll. It answers both of the pad's questions
   * (`mobileActions.ts`): its game and the local robot's ASSISTS decide which buttons exist
   * (`ACTION_GAMES`, then `present`), and the rest decides which of them are idle right now.
   * No buttons are drawn until it arrives, so a pad never flashes INTAKE for the 100 ms before
   * the assists are known and then takes it away.
   */
  hud: HudSnapshot | null;
  /**
   * the local build. Every `present` predicate asks it — "does this robot have the
   * mechanism" — so a claw-only Chain Reaction build gets no THROW and a single-turret
   * BIOBUZZ build gets no place-NECTAR. It is the player's own spec rather than anything off
   * the wire because that is what they spawned with in every mode this pad renders in.
   */
  spec: RobotSpec;
  /** what the player moved, hid and resized (`MobileLayoutEditor`) */
  layout: MobileLayout;
  /** the turn screen or the match menu is over the match */
  covered?: boolean;
}) {
  const vp = useViewport();
  // the key is reference-counted, so holding it here costs nothing on a device that has no
  // keyboard and works immediately on one that does (a tablet with a case, a Chromebook in
  // tablet mode) without waiting on a mount somewhere else
  useEffect(() => installViewKey(), []);

  // joystick runtime lives in a ref (touch matching) + a force-render tick
  const sticks = useRef<{ drive: StickRT; turn: StickRT }>({ drive: idleStick(), turn: idleStick() });
  const [, force] = useReducer((n: number) => n + 1, 0);

  /** bumped when everything is let go, so a button drawn pressed is drawn again */
  const [pad, setPad] = useState(0);
  // EVERYTHING IS LET GO when the phone leaves the match: the app switched away, a call, the turn screen,
  // or this pad unmounting. The browser does not promise a touchend for any of them, and without one the
  // robot kept driving. A finger still down does nothing until it is lifted and put back.
  useEffect(() => {
    const letGo = (): void => {
      inputManager.releaseVirtual();
      sticks.current = { drive: idleStick(), turn: idleStick() };
      setPad((n) => n + 1);
    };
    const hidden = (): void => {
      if (document.hidden) letGo();
    };
    if (covered) letGo();
    window.addEventListener('blur', letGo);
    window.addEventListener('pagehide', letGo);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      inputManager.releaseVirtual();
      window.removeEventListener('blur', letGo);
      window.removeEventListener('pagehide', letGo);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [inputManager, covered]);

  // WHICH BUTTONS, AND WHERE. Both are derived — the set from `ACTION_GAMES` through the game's
  // own table, the arrangement from the live viewport — so a season that adds an action cannot
  // silently leave it unreachable on touch, and neither answer depends on the orientation the
  // player's stored layout happened to be tuned in.
  const buttons = hud ? touchButtonsOf(hud, spec, layout) : [];
  const packed = packTouchControls(buttons, layout, vp);
  /** how far a finger pushes a stick for full power: just inside its ring */
  const maxR = packed.drive.size * 0.45;
  const live = hud ? touchLiveOf(hud) : null;

  /** a stick's finger is up: centred, and off the command */
  const freeStick = (which: Which): void => {
    inputManager.setVirtualInput(which === 'drive' ? { driveX: 0, driveY: 0 } : { rotate: 0 });
    sticks.current[which] = idleStick();
  };

  const onTouchStart = (e: React.TouchEvent): void => {
    // a stick whose finger is no longer on the glass missed its end; it is free for this one
    for (const which of ['drive', 'turn'] as Which[]) {
      const id = sticks.current[which].touchId;
      if (id !== null && !Array.from(e.touches).some((t) => t.identifier === id)) freeStick(which);
    }
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      if (t.clientY < vp.h * 0.3) continue; // leave the top strip for chips / menu
      const which: Which = t.clientX < vp.w / 2 !== !!layout.rightDrive ? 'drive' : 'turn';
      const st = sticks.current[which];
      if (st.active) continue; // that stick already owns a finger
      sticks.current[which] = { active: true, touchId: t.identifier, bx: t.clientX, by: t.clientY, hx: 0, hy: 0 };
    }
    force();
  };

  const onTouchMove = (e: React.TouchEvent): void => {
    for (let i = 0; i < e.touches.length; i++) {
      const t = e.touches[i];
      for (const which of ['drive', 'turn'] as Which[]) {
        const st = sticks.current[which];
        if (st.touchId !== t.identifier) continue;
        let dx = t.clientX - st.bx;
        let dy = t.clientY - st.by;
        const d = Math.hypot(dx, dy);
        if (d > maxR) {
          dx = (dx / d) * maxR;
          dy = (dy / d) * maxR;
        }
        st.hx = dx;
        st.hy = dy;
        const nx = dx / maxR;
        const ny = dy / maxR;
        if (which === 'drive') inputManager.setVirtualInput({ driveX: nx, driveY: -ny });
        else inputManager.setVirtualInput({ rotate: -nx });
      }
    }
    force();
  };

  const onTouchEnd = (e: React.TouchEvent): void => {
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      for (const which of ['drive', 'turn'] as Which[]) {
        if (sticks.current[which].touchId === t.identifier) freeStick(which);
      }
    }
    force();
  };

  /** a press on one button — held bits go on the command, taps fire one edge */
  const press = (b: TouchButton, down: boolean): void => {
    if (b.hold) inputManager.setVirtualInput({ [b.hold]: down } as never);
    else if (b.tap && down) inputManager.pressVirtual(b.tap);
  };

  // ---- joystick render (base at its packed home; floats to the finger while driving) ----
  const joystick = (which: Which): React.ReactNode => {
    const st = sticks.current[which];
    const home = packed[which];
    const cx = st.active ? st.bx : home.x;
    const cy = st.active ? st.by : home.y;
    const r = home.size / 2;
    const fade = layout.tweaks?.[which]?.fade;
    return (
      <div
        key={which}
        data-stick={which}
        className={`mobile-joystick-base${st.active ? ' active' : ''}`}
        style={{ left: cx, top: cy, width: r * 2, height: r * 2, opacity: fade ? 1 - fade : undefined }}
      >
        <div className="mobile-joystick-label">{which === 'drive' ? 'DRIVE' : 'TURN'}</div>
        <div
          className="mobile-joystick-handle"
          style={{
            width: r * 0.72,
            height: r * 0.72,
            transform: `translate(${st.hx}px, ${st.hy}px)`,
          }}
        />
      </div>
    );
  };

  const renderButton = (p: PlacedTouchButton): React.ReactNode => {
    const b = p.button;
    return (
      <ActionButton
        key={`${b.action}:${pad}`}
        label={b.label}
        aria={b.aria}
        idle={live !== null && !touchReady(b, live)}
        // it stays on after the finger lifts, and the robot then crawls: the button says why
        on={b.action === 'park' ? !!live?.parked : undefined}
        glyph={b.glyph}
        cls={b.cls}
        size={p.size}
        left={p.x}
        top={p.y}
        fade={layout.tweaks?.[b.action]?.fade}
        onDown={() => press(b, true)}
        onUp={() => press(b, false)}
      />
    );
  };

  return (
    <>
      {/* LOW-Z full-screen touch capture (below the HUD, so MENU/chips still work) */}
      <div
        className="mobile-touch"
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
      />
      {/* HIGH-Z visuals + buttons (above the scorebar, so nothing occludes them).
          pointer-events:none except the interactive children — `.hud` is pointer-events:none
          so the canvas keeps its drag, and anything in it that is meant to be pressed has to
          re-enable them ON ITSELF (docs/area/ui.md). `.mobile-btn` does. */}
      <div className="mobile-overlay">
        {joystick('drive')}
        {joystick('turn')}
        {packed.buttons.map(renderButton)}
      </div>
    </>
  );
}
