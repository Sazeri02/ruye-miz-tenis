import { eventTime } from './eventTime';
import { paddleFeedback, type HapticPad } from './feedback';
import { PlayerInput, isShot, type Action } from './input';

export type Bindings = Readonly<Record<string, Action>>;
export const keyboardLayout: Bindings = Object.freeze({
  KeyW: 'forward', KeyA: 'left', KeyS: 'back', KeyD: 'right',
  ArrowUp: 'deep', ArrowDown: 'short', ArrowLeft: 'aimLeft', ArrowRight: 'aimRight',
  KeyQ: 'backspin', KeyE: 'topspin', ShiftLeft: 'precision', KeyR: 'cancel',
  KeyJ: 'drive', KeyK: 'loop', KeyL: 'push', KeyU: 'block', KeyI: 'smash', Space: 'serve',
});

export const gamepadLayout: Bindings = Object.freeze({
  0: 'drive', 1: 'push', 2: 'loop', 3: 'smash', 4: 'block', 5: 'serve',
  10: 'precision', 11: 'cancel', 12: 'deep', 13: 'short', 14: 'aimLeft', 15: 'aimRight',
});

function interactive(event: Event) {
  return event.composedPath().some(node => node instanceof HTMLElement &&
    (node.isContentEditable || node.matches('button, input, select, textarea, a[href], [role=textbox], [role=slider]')));
}

export function bindKeys(input: PlayerInput, target: Window, keys: Bindings = keyboardLayout,
  onStrokeChange?: () => void) {
  // Track one edge per physical key. A late release must not retire a more
  // recent press, and a late press must not leave a released key stuck down.
  const latest = new Map<string, { down: boolean; time: number }>();
  let enabled = true;
  let gameplaySince = -Infinity;
  function onFocus(event: FocusEvent) {
    if (!interactive(event)) return;
    if (event.type === 'focusin') cancel();
    // A keystroke queued while editing can be dispatched to the court after
    // the field blurs. This boundary applies only to keyboard input.
    gameplaySince = target.performance.now();
  }
  function onKey(event: KeyboardEvent) {
    if (!enabled || !Object.hasOwn(keys, event.code)) return;
    const received = target.performance.now();
    const time = eventTime(event.timeStamp, target.performance, received);
    const previous = latest.get(event.code);
    if (!input.accepts(time) || time < gameplaySince) {
      if (!Number.isFinite(time) && event.type === 'keyup' && previous?.down) cancel();
      return;
    }
    const action = keys[event.code];
    if (!action) return;
    const down = event.type === 'keydown';
    if (down && (event.defaultPrevented || event.isComposing || event.metaKey ||
      event.altKey || event.ctrlKey || interactive(event))) return;
    if (!down && !previous?.down) return;
    event.preventDefault();
    if ((down && event.repeat) || previous?.down === down || (previous && time < previous.time)) return;
    latest.set(event.code, { down, time });
    input.button('keyboard', event.code, action, down, time, received);
    // Tap mode commits on press. A delayed lift must not erase the result.
    if (isShot(action) ? down || input.tuning.trigger === 'release' : action === 'cancel' && down) {
      onStrokeChange?.();
    }
  }
  function cancel() {
    input.cancel('keyboard');
    latest.clear();
    onStrokeChange?.();
  }
  target.addEventListener('focusin', onFocus, true);
  target.addEventListener('focusout', onFocus, true);
  target.addEventListener('keydown', onKey);
  // Leave keydown arbitration to focused UI. Once gameplay owns a key,
  // retire it even if a child later stops propagation of its release.
  target.addEventListener('keyup', onKey, true);
  return {
    cancel,
    setEnabled(value: boolean) {
      if (enabled && !value) cancel();
      enabled = value;
    },
    dispose() {
      target.removeEventListener('focusin', onFocus, true);
      target.removeEventListener('focusout', onFocus, true);
      target.removeEventListener('keydown', onKey);
      target.removeEventListener('keyup', onKey, true);
      cancel();
    },
  };
}

type Pad = Pick<Gamepad, 'index' | 'id' | 'connected' | 'mapping' | 'axes' | 'buttons'> &
  HapticPad & { timestamp?: number };
export type PadAxes = {
  /** Axis indices, ordered horizontal then vertical. Negative indices disable axes. */
  move: readonly [number, number];
  aim: readonly [number, number];
  invertAimY: boolean;
  invertMoveY: boolean;
};

/** Poll before each step. Ignore already depressed shots on connection/resume. */
export function gamepadReader(input: PlayerInput, layout: Bindings = gamepadLayout,
  index?: number, axes: Partial<PadAxes> = {}, clock?: Pick<Performance, 'now' | 'timeOrigin'>) {
  let current: { key: string; device: Pad } | undefined;
  const feedback = paddleFeedback();
  let pendingContact = false;
  let idle = new Set<string>(), nextIdle = new Set<string>();
  let lastPoll = 0;
  let recovering = false;
  const held = new Set<string>();
  const blocked = { move: false, aim: false, left: false, right: false, buttons: new Set<string>() };
  // Resolve modifiers, then shots, then any simultaneous cancellation.
  const priority = (action: Action) => action === 'cancel' ? 2 : +isShot(action);
  const bindings = Object.entries(layout).sort(([, a], [, b]) => priority(a) - priority(b));
  const [mx, my] = axes.move ?? [0, 1];
  const [ax, ay] = axes.aim ?? [2, 3];
  const { padMoveDeadZone, padAimDeadZone } = input.tuning;
  const eligible = (pad: Pad | null): pad is Pad => !!pad?.connected &&
    (pad.mapping === 'standard' || layout !== gamepadLayout) && (index === undefined || pad.index === index);
  const identity = (pad: Pad) => pad.index + ':' + pad.id;
  // Use the same button and axis banks for selection and dispatch.
  const read = (device: Pad) => ({ device, axes: device.axes, buttons: device.buttons });
  const axis = (value: number) => Number.isFinite(value) ? value : 0;
  const trigger = (buttons: Pad['buttons'], i: number) => {
    const raw = Object.hasOwn(layout, i) ? 0 : buttons[i]?.value ?? 0;
    const dead = input.tuning.triggerDeadZone;
    return Number.isFinite(raw) && raw > dead ? (Math.min(1, raw) - dead) / (1 - dead) : 0;
  };
  // Some accessible controllers report pressure without a digital edge.
  // Handoff and activation must agree on what counts as a fresh press.
  function pressed(buttons: Pad['buttons'], id: string, wasDown = false) {
    const button = buttons[Number(id)];
    return !!button && (button.pressed || Number.isFinite(button.value) && button.value > (wasDown ? 0.4 : 0.6));
  }
  // A standby pad must settle below the lower thresholds before a second
  // crossing counts. These thresholds only govern ownership, never live aim.
  function deliberate({ axes, buttons }: ReturnType<typeof read>, mode: 'owner' | 'settle' | 'claim') {
    const settling = mode === 'settle';
    const stick = settling ? 0.25 : 0.35;
    const pressure = settling ? 0.25 : 0.4;
    // A menu control still awaiting release cannot lock out a healthy spare.
    const skip = mode === 'owner' ? blocked : undefined;
    return (!skip?.move && Math.hypot(axis(axes[mx]), axis(axes[my])) > Math.max(stick, padMoveDeadZone)) ||
      (!skip?.aim && Math.hypot(axis(axes[ax]), axis(axes[ay])) > Math.max(stick, padAimDeadZone)) ||
      (!skip?.left && trigger(buttons, 6) > pressure) ||
      (!skip?.right && trigger(buttons, 7) > pressure) ||
      bindings.some(([key]) => !skip?.buttons.has(key) && pressed(buttons, key, settling));
  }
  function releaseOwner() {
    if (current === undefined) return;
    input.cancel('gamepad');
    pendingContact = false;
    feedback.stop();
    current = undefined;
    recovering = true;
    blocked.move = blocked.aim = blocked.left = blocked.right = false;
    held.clear();
    blocked.buttons.clear();
  }
  function cancel() {
    idle.clear();
    nextIdle.clear();
    releaseOwner();
    lastPoll = 0;
  }
  // A replacement can reuse both the slot and model ID between two polls.
  // Invalidate just the disconnected slot as soon as the browser reports it.
  function disconnect(slot: number) {
    const prefix = slot + ':';
    if (current?.key.startsWith(prefix)) releaseOwner();
    for (const key of idle) if (key.startsWith(prefix)) idle.delete(key);
  }
  function poll(pads: readonly (Pad | null)[], time: number, resuming = false) {
    if (!Number.isFinite(time) || time < lastPoll) return;
    if (resuming) cancel();
    const owner = pads.find(p => eligible(p) && identity(p) === current?.key);
    const first = owner ?? pads.find(eligible);
    if (!first) return cancel();
    const initial = read(first);
    let handoff: typeof initial | undefined;
    const multiple = index === undefined && pads.some(p => eligible(p) && p !== first);
    if (multiple || idle.size) {
      // A surviving spare may have a genuine edge on the very poll the
      // owner vanishes. A newly seen or already held spare cannot claim it.
      const available = !owner || (!held.size && !deliberate(initial, 'owner'));
      for (const p of pads) {
        if (!eligible(p)) continue;
        const key = identity(p);
        const armed = idle.has(key);
        const reading = p === first ? initial : read(p);
        if (!deliberate(reading, armed ? 'claim' : 'settle')) {
          if (multiple) nextIdle.add(key);
        } else if (armed && available && p !== owner && !handoff) {
          handoff = reading;
        }
      }
      idle.clear();
      const previous = idle;
      idle = nextIdle;
      nextIdle = previous;
    }
    const { device: pad, axes: values, buttons } = handoff ?? initial;
    const key = identity(pad);
    const connected = current?.key !== key && !handoff;
    if (current?.key !== key) {
      releaseOwner();
      current = { key, device: pad };
    } else current.device = pad;
    // Preserve immediate stick input on first discovery. After a loss,
    // each already-held control must rearm independently, just as on resume.
    const rearm = resuming || (connected && recovering);
    recovering = false;
    // A handoff is also a transition since the last poll. Do not backdate
    // the new owner's press to a stale timestamp from before that observation.
    const raw = pad.timestamp ?? 0;
    const stamp = clock && raw > time ? Math.min(time, eventTime(raw, clock, time)) : raw;
    const observed = stamp > lastPoll && stamp <= time ? stamp : time;
    lastPoll = time;
    const move = { x: axis(values[mx]), y: axis(values[my]) * (axes.invertMoveY ? 1 : -1) };
    const aim = { x: axis(values[ax]), y: axis(values[ay]) * (axes.invertAimY ? 1 : -1) };
    const left = trigger(buttons, 6), right = trigger(buttons, 7);
    blocked.move = (rearm || blocked.move) && Math.hypot(move.x, move.y) > padMoveDeadZone;
    blocked.aim = (rearm || blocked.aim) && Math.hypot(aim.x, aim.y) > padAimDeadZone;
    // Equal trigger pressure still represents two held controls.
    blocked.left = (rearm || blocked.left) && left > 0;
    blocked.right = (rearm || blocked.right) && right > 0;
    const trim = (blocked.right ? 0 : right) - (blocked.left ? 0 : left);
    if (blocked.move) move.x = move.y = 0;
    if (blocked.aim) aim.x = aim.y = 0;
    input.analog('gamepad', move, aim, trim, observed);
    for (const [id, action] of bindings) {
      if (blocked.buttons.size && blocked.buttons.has(id)) {
        if (!pressed(buttons, id, true)) blocked.buttons.delete(id);
        continue;
      }
      const wasDown = held.has(id);
      const down = pressed(buttons, id, wasDown);
      if (wasDown === down) continue;
      if (down && (rearm || (connected && (isShot(action) || action === 'cancel')))) {
        blocked.buttons.add(id);
        continue;
      }
      if (down) held.add(id);
      else held.delete(id);
      input.button('gamepad', id, action, down, observed, time);
    }
  }
  function status(): 'disconnected' | 'held' | 'ready' {
    if (!current) return 'disconnected';
    return blocked.move || blocked.aim || blocked.left || blocked.right || blocked.buttons.size ? 'held' : 'ready';
  }
  function armFeedback(fromPad: boolean) {
    pendingContact = fromPad && !!current;
  }
  function contact(speed: number) {
    if (!pendingContact) return;
    pendingContact = false;
    if (current?.device.connected) feedback.play(current.device, speed);
  }
  return { poll, cancel, disconnect, status, armFeedback, contact };
}
