import { PAD_TRIGGERS, livePad, padBinds, type PadAction, type PadBindings } from './bindings';
import { PadChordResolver } from './padChords';
import { applyPadMask, clearPadMask } from './padNav';
import { PAD_DROPOUT_GRACE_MS, activePad } from './padSelect';
import { sticksOf } from './padAxes';

/** deadzone + sensitivity curve for ONE axis: below `deadzone` reads as dead center; past
 * it, the remaining travel is rescaled to 0-1 and raised to `curve` (1 =
 * linear, higher = softer near center / more precise low-speed control,
 * still reaching full deflection at the stick's edge — the classic RC/gaming
 * "expo" curve), then given back the original sign. Used where only one axis of a stick is
 * read (the turn axis, the two tank sticks). */
export const shape = (v: number, deadzone: number, curve: number): number => {
  const av = Math.abs(v);
  if (av < deadzone) return 0;
  const scaled = Math.min(1, (av - deadzone) / (1 - deadzone));
  return Math.sign(v) * Math.pow(scaled, curve);
};

/**
 * THE SAME DEADZONE AND CURVE, applied to a WHOLE STICK — RADIALLY, as `PadBindings.deadzone`
 * has always been documented ("radial stick deadzone").
 *
 * It was applied per AXIS, which is a cross-shaped deadzone: the small component of any
 * near-cardinal push fell inside it and was zeroed, so a stick pushed a few degrees off straight
 * ahead drove dead straight — the default 0.12 swallowed every angle under ~7° at full throw.
 * Here the MAGNITUDE is shaped and the direction is kept exactly, so every angle is reachable.
 * A square-gated stick's corners read past 1; the magnitude is capped at 1 so a corner gives a
 * unit vector rather than more than full speed on each axis.
 */
export function shapeStick(x: number, y: number, deadzone: number, curve: number): [number, number] {
  const m = Math.hypot(x, y);
  if (m <= deadzone || m === 0) return [0, 0];
  const scaled = Math.pow(Math.min(1, (Math.min(1, m) - deadzone) / (1 - deadzone)), curve);
  const k = scaled / m;
  return [x * k, y * k];
}

/** the standard mapping's two ANALOG triggers — the buttons `triggerThreshold` governs */
const TRIGGERS = new Set(PAD_TRIGGERS);

/** how far a trigger is pulled, 0..1. A trigger that reports no value (a digital one reads 0
 *  while down) counts as fully pulled, for the reason `padButtonDown` gives. */
export function triggerTravel(b: { pressed: boolean; value: number } | null | undefined): number {
  if (!b) return 0;
  return b.pressed && b.value === 0 ? 1 : Math.min(1, Math.max(0, b.value));
}

/**
 * IS THIS BUTTON DOWN? For a TRIGGER, that is the player's threshold and nothing else.
 *
 * It was `pressed || value > threshold`, and Chrome reports an analog trigger `pressed` from
 * about 0.12 of its travel — so the setting could only make triggers MORE sensitive, and
 * raising it did nothing at all. `pressed` is kept for a trigger that reports no value (a
 * digital one reads 0 there while down), and for every other button, where a digital press is
 * the whole story.
 */
export function padButtonDown(
  b: { pressed: boolean; value: number } | null | undefined,
  index: number,
  threshold: number,
): boolean {
  if (!b) return false;
  if (TRIGGERS.has(index)) return b.value > threshold || (b.pressed && b.value === 0);
  return b.pressed || b.value > threshold;
}

export interface GamepadSample {
  connected: boolean;
  driveX: number;
  driveY: number;
  rotate: number;
  leftY: number; // raw left stick Y (inverted)
  rightY: number; // raw right stick Y (inverted)
  fire: boolean;
  intake: boolean;
  catalyst: boolean;
  fling: boolean;
  bbPlaceNectar: boolean;
  bbPlace: boolean;
  bbNectar: boolean;
  bbRamp: boolean;
  bbPass: boolean;
  bbReverse: boolean;
  bbBar: boolean;
  driveMode: boolean;
  flyPreset: boolean;
  /** rising edge */
  flipFront: boolean;
  /** rising edge */
  park: boolean;
  /** the levels under the two edges above, for Flip front and Park mode played as Hold */
  flipFrontHeld: boolean;
  parkHeld: boolean;
  start: boolean;
  /** the level under `start` */
  startHeld: boolean;
  restart: boolean;
}

/**
 * HOW FAR OFF CENTRE A STICK OR A TURNING TRIGGER IS BEFORE THE MUTE CALLS IT HELD: the player's
 * deadzone, but never under this. The deadzone slider goes to 0 and no real stick rests at exactly
 * 0 (an 8-bit one reads 0.0039), so against the bare deadzone a stick at REST was muted at the
 * first rebuild and could never come back inside it: both sticks dead for the rest of the session.
 */
export const PAD_MUTE_REST = 0.1;
const muteRest = (deadzone: number): number => Math.max(deadzone, PAD_MUTE_REST);
/**
 * A STICK gets more room than that: a worn one rests past the deadzone the player set (0.14 against
 * 0.12, a crawl nobody notices). Against the bare deadzone it was muted at a rebuild while at rest and
 * letting go never cleared it, so the pad drove nothing until the stick was swept through centre. What
 * a stick just under this carries into the new world is a crawl. A trigger springs back to 0.
 */
const muteStick = (deadzone: number): number => Math.max(deadzone + 0.1, 0.25);

/** every axis and button of a pad, as one comparable value */
const reading = (p: Gamepad): string => `${p.index}|${p.axes.join()}|${p.buttons.map((b) => `${b.pressed ? 1 : 0}${b.value}`).join()}`;

const EMPTY: GamepadSample = {
  connected: false,
  driveX: 0,
  driveY: 0,
  rotate: 0,
  leftY: 0,
  rightY: 0,
  fire: false,
  intake: false,
  catalyst: false,
  fling: false,
  bbPlaceNectar: false,
  bbPlace: false,
  bbNectar: false,
  bbRamp: false,
  bbPass: false,
  bbReverse: false,
  bbBar: false,
  driveMode: false,
  flyPreset: false,
  flipFront: false,
  park: false,
  flipFrontHeld: false,
  parkHeld: false,
  start: false,
  startHeld: false,
  restart: false,
};

/** standard-mapping gamepad. Stick roles and button assignments come from the
 * user's PadBindings: the drive stick translates, the other stick's X turns (or the
 * triggers do, with `turnWith: 'triggers'`).
 * Which BUTTONS mean which ACTION — singles and combos alike — is the chord
 * resolver's answer (`padChords.ts`); this class only reads the hardware. */
/**
 * A PAD MAY VANISH FOR `PAD_DROPOUT_GRACE_MS` BEFORE IT COUNTS AS UNPLUGGED. `getGamepads()` can
 * report no connected pad for a single frame (seen on Bluetooth pads), and returning the empty
 * sample then released every held button at once: replay 1dc6eb8f has one all-zero input frame in
 * the middle of a held press, and the ramp toggled twice on it. Within the grace the last sample
 * is held, with its one-shot actions cleared so they cannot fire again.
 * WHICH pad is read is `activePad` (`padSelect.ts`): the one the player is using, not the first slot.
 */
export class GamepadInput {
  private last: GamepadSample | null = null;
  /** what the pad read when the page lost focus, until it reads anything else (`letGo`) */
  private frozen: string | null = null;
  /** the pad and its buttons as they were then */
  private frozenPad: { index: number; buttons: { pressed: boolean; value: number }[] } | null = null;
  /**
   * buttons that were down as the page lost focus and have not been seen up since. They act again when the
   * pad next reads anything else, but nobody pressed them: that read as the new press which turns Auto-fire
   * on after a lesson, and it flipped a Toggle (`Keyboard.heldOver` is the keyboard's twin).
   */
  private revived = new Set<number>();
  private lostAt = 0;
  /** has this input been read at all? See the seed in `sample` */
  private polled = false;
  private prevStart = false;
  private prevRestart = false;
  private prevFlip = false;
  private prevPark = false;
  private chords = new PadChordResolver();
  /** `livePad(bindings)`, kept until the bindings object changes: it copies the lists when the
   *  triggers turn, and this runs every frame */
  private liveFrom: PadBindings | null = null;
  private live: PadBindings | null = null;

  /**
   * WHAT IS HELD ON THE PAD READS AS LET GO UNTIL IT IS (`muteHeld`), the pad's twin of
   * `Keyboard.muteHeld`. By BUTTON and by STICK, here in the sampler, and not on the merged command:
   *  · a button on a sim toggle played as Hold (ramp, bar, drive mode), or on Flip front / Park mode
   *    played as Hold, is not a live command field at the call, so a field mask never saw it and the
   *    new world got the press;
   *  · a field mask over keyboard + pad let a tap of the opposite KEY cancel a held stick's axis to
   *    zero, which read as the stick centring and handed it back still deflected.
   * A stick is muted whole (both axes) until it comes back inside the deadzone; a trigger that turns
   * (`turnWith: 'triggers'`) until its travel does. Taken from the LAST SAMPLE, so a button pressed
   * between the call and the next sample is the player's own and is live.
   */
  private lastRaw: number[] = [];
  private lastSticks: [number, number, number, number] = [0, 0, 0, 0];
  private lastTriggers: [number, number] = [0, 0];
  private lastDeadzone = 0;
  private mutedButtons = new Set<number>();
  private mutedLeft = false;
  private mutedRight = false;
  private mutedTriggers: [boolean, boolean] = [false, false];

  muteHeld(): void {
    for (const i of this.lastRaw) this.mutedButtons.add(i);
    const [lx, ly, rx, ry] = this.lastSticks;
    const dz = muteRest(this.lastDeadzone);
    const stick = muteStick(this.lastDeadzone);
    if (Math.hypot(lx, ly) > stick) this.mutedLeft = true;
    if (Math.hypot(rx, ry) > stick) this.mutedRight = true;
    for (const t of [0, 1] as const) if (this.lastTriggers[t] > dz) this.mutedTriggers[t] = true;
    // THE RESOLVER'S MEMORY IS OF THE OLD WORLD TOO. Hiding a muted button from it looks exactly
    // like the button being let go, so a combo prefix still inside its wait was fired as a TAP by
    // the mute itself (one shot at tick 0 with the trigger never released, and a Toggle latched
    // on), and a tap still asserted at the call played on into the new world.
    this.chords.reset();
    // ...and so is the sample a dropout hands back (`PAD_DROPOUT_GRACE_MS`): it was taken before
    // the call, with every held button and stick in it
    if (this.last) this.last = { ...EMPTY, connected: true };
  }

  /**
   * THE PAGE LOST FOCUS: whatever the pad reads now counts as let go until it reads anything else.
   * An iPhone sends pad updates only to the page that has focus (WebKit's
   * `platformWebPageProxyForGamepadInput`) and never resets the values, so the release never came and
   * the robot kept driving on the last stick (owner, 2026-12-26). Where updates do keep coming, the
   * next movement of the stick takes over again.
   */
  letGo(): void {
    const pad = activePad();
    this.frozen = pad ? reading(pad) : null;
    this.frozenPad = pad ? { index: pad.index, buttons: pad.buttons.map((b) => ({ pressed: b.pressed, value: b.value })) } : null;
    this.last = null;
  }

  /** is this action on only by buttons held since before the page lost focus? Any bind of it with a button
   *  pressed since then is a press */
  heldOver(action: PadAction): boolean {
    if (this.revived.size === 0 || !this.live) return false;
    const down = padBinds(this.live, action).filter((c) => c.every((i) => this.lastRaw.includes(i)));
    return down.length > 0 && down.every((c) => c.every((i) => this.revived.has(i)));
  }

  sample(bindings: PadBindings): GamepadSample {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const pad = activePad(now);
    const first = !this.polled;
    this.polled = true;
    if (!pad) {
      if (this.last) {
        if (this.lostAt === 0) this.lostAt = now;
        if (now - this.lostAt < PAD_DROPOUT_GRACE_MS) {
          return { ...this.last, flipFront: false, park: false, start: false, restart: false };
        }
      }
      this.last = null;
      this.lostAt = 0;
      this.prevStart = false;
      this.prevRestart = false;
      this.prevFlip = false;
      this.prevPark = false;
      this.chords.reset();
      clearPadMask();
      // THE MUTES STAY, and so does what was last seen held (`muteHeld` reads it). A pad that
      // comes back with the button still down has not let go of it, whether the rebuild landed
      // before it went or while it was away, and one that comes back at rest clears them on its
      // first sample. Clearing them here (and on a blur) handed a control held across a rebuild
      // straight back to a player who had only clicked another window.
      return { ...EMPTY };
    }
    if (this.frozen !== null) {
      if (this.frozen === reading(pad)) {
        this.last = null;
        this.chords.reset();
        return { ...EMPTY, connected: true };
      }
      this.frozen = null;
      const was = this.frozenPad;
      if (was?.index === pad.index)
        was.buttons.forEach((b, i) => {
          if (padButtonDown(b, i, bindings.triggerThreshold)) this.revived.add(i);
        });
    }
    const raw: number[] = [];
    for (let i = 0; i < pad.buttons.length; i++) {
      if (padButtonDown(pad.buttons[i], i, bindings.triggerThreshold)) raw.push(i);
    }
    for (const i of this.revived) if (!raw.includes(i)) this.revived.delete(i);
    /* THE MASK, before the resolver sees anything. A button spent on opening or closing the
       in-match menu is dead until it is released, so the press that got the player out of the
       menu cannot also fire a shot on the way back in — `padNav.ts` says why. */
    let held = applyPadMask(raw);
    /* A START ALREADY DOWN ON THE VERY FIRST READ was pressed on the screen before this one. START on
       the tutorial's finished card opens a practice match in a NEW `GameView`, and its own input read
       the same press as a fresh edge and started that match behind its pre-match card. Muted at the
       button, not by seeding the edge: with a combo that includes START the resolver reports it late
       (`padChords.ts`, rules 2 and 4), after the seed had been taken. Only a pad that was there from
       the first read: a browser reveals a pad on its first button press, and that press is the
       player's own. */
    if (first) {
      for (const c of [...padBinds(bindings, 'start'), ...padBinds(bindings, 'restart')])
        if (c.every((i) => raw.includes(i))) for (const i of c) this.mutedButtons.add(i);
    }
    // ...and the buttons that were down across a tutorial rebuild (`muteHeld`), until each comes up
    this.lastRaw = raw;
    if (this.mutedButtons.size > 0) {
      for (const i of [...this.mutedButtons]) if (!raw.includes(i)) this.mutedButtons.delete(i);
      if (this.mutedButtons.size > 0) held = held.filter((i) => !this.mutedButtons.has(i));
    }
    this.lostAt = 0;
    // with the triggers turning, the resolver plays a map with every bind on LT / RT dropped
    if (this.liveFrom !== bindings) {
      this.liveFrom = bindings;
      this.live = livePad(bindings);
    }
    // a button held through a switch of window is no fresh press of a combo's prefix (`PadChordResolver.aged`)
    if (this.revived.size > 0) this.chords.aged(this.revived);
    const on = this.chords.resolve(held, this.live ?? bindings, now);
    // AN EDGE NEEDS A PRESS. Flip, Park, Start and Restart act once per press, and a button that came back
    // with the window was pressed before it left (`heldOver`): with a combo bound it flipped the front, or
    // restarted the match, a second time on the way back.
    const pressed = (a: 'flipFront' | 'park' | 'start' | 'restart'): boolean => on[a] && !this.heldOver(a);
    // left stick = axes 0/1, right stick = axes 2/3 on a standard pad; on any other, where the
    // player's stick map says they are (`padAxes.ts`)
    let [lx, ly, rx, ry] = sticksOf(pad, bindings.sticks);
    this.lastSticks = [lx, ly, rx, ry];
    this.lastDeadzone = bindings.deadzone;
    // a muted stick reads centred, whole, until it is let go (`muteStick`)
    const stickRest = muteStick(bindings.deadzone);
    const restAt = muteRest(bindings.deadzone);
    if (this.mutedLeft) {
      if (Math.hypot(lx, ly) <= stickRest) this.mutedLeft = false;
      else lx = ly = 0;
    }
    if (this.mutedRight) {
      if (Math.hypot(rx, ry) <= stickRest) this.mutedRight = false;
      else rx = ry = 0;
    }
    const one = (v: number, curve = bindings.curve): number => shape(v, bindings.deadzone, curve);
    const left = bindings.driveStick === 'left';
    // the TRANSLATION stick is shaped as one 2D vector (radial deadzone); the turn axis and the
    // tank sticks are single axes and keep the 1D shape
    const [dx, dy] = shapeStick(left ? lx : rx, left ? ly : ry, bindings.deadzone, bindings.curve);
    // TURN WITH TRIGGERS: LT turns left (+, counter-clockwise, as `rotateCCW`), RT right. The
    // other stick then turns nothing, so a thumb resting on it cannot fight the triggers.
    // Turning, either way, is shaped by `turnCurve`; the drive stick and tank sticks by `curve`.
    const travel: [number, number] = [triggerTravel(pad.buttons[PAD_TRIGGERS[0]]), triggerTravel(pad.buttons[PAD_TRIGGERS[1]])];
    this.lastTriggers = [travel[0], travel[1]];
    for (const t of [0, 1] as const) {
      if (!this.mutedTriggers[t]) continue;
      if (travel[t] <= restAt) this.mutedTriggers[t] = false;
      else travel[t] = 0;
    }
    const trig = (t: 0 | 1): number => shape(travel[t], bindings.deadzone, bindings.turnCurve);
    const rotate = bindings.turnWith === 'triggers' ? trig(0) - trig(1) : -one(left ? rx : lx, bindings.turnCurve);
    const sampleOut: GamepadSample = {
      connected: true,
      driveX: dx,
      driveY: -dy,
      rotate,
      leftY: -one(ly),
      rightY: -one(ry),
      fire: on.fire,
      intake: on.intake,
      catalyst: on.catalyst,
      fling: on.fling,
      bbPlaceNectar: on.bbPlaceNectar,
      bbPlace: on.bbPlace,
      bbNectar: on.bbNectar,
      bbRamp: on.bbRamp,
      bbPass: on.bbPass,
      bbReverse: on.bbReverse,
      bbBar: on.bbBar,
      driveMode: on.driveMode,
      flyPreset: on.flyPreset,
      flipFront: pressed('flipFront') && !this.prevFlip,
      park: pressed('park') && !this.prevPark,
      flipFrontHeld: on.flipFront,
      parkHeld: on.park,
      start: pressed('start') && !this.prevStart,
      startHeld: on.start,
      restart: pressed('restart') && !this.prevRestart,
    };
    this.prevStart = on.start;
    this.prevRestart = on.restart;
    this.prevFlip = on.flipFront;
    this.prevPark = on.park;
    this.last = sampleOut;
    return sampleOut;
  }
}
