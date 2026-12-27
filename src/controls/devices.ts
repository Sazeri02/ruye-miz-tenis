import { eventTime } from './eventTime';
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

type Pad = Pick<Gamepad, 'index' | 'id' | 'connected' | 'mapping' | 'axes' | 'buttons'> & { timestamp?: number };
export type PadAxes = {
  /** Axis indices, ordered horizontal then vertical. Negative indices disable axes. */
  move: readonly [number, number];
  aim: readonly [number, number];
  invertAimY: boolean;
  invertMoveY: boolean;
};

/** Poll before each step. Ignore already depressed shots on connection/resume. */
export function gamepadReader(input: PlayerInput, layout: Bindings = gamepadLayout,
  index?: number, axes: Partial<PadAxes> = {}) {
  let current: string | undefined;
  const idle = new Set<string>();
  let lastPoll = 0;
  let blockMove = false, blockAim = false, blockLeft = false, blockRight = false;
  const held = new Set<string>();
  // Resolve modifiers, then shots, then any simultaneous cancellation.
  const priority = (action: Action) => action === 'cancel' ? 2 : +isShot(action);
  const bindings = Object.entries(layout).sort(([, a], [, b]) => priority(a) - priority(b));
  const [mx, my] = axes.move ?? [0, 1];
  const [ax, ay] = axes.aim ?? [2, 3];
  const eligible = (pad: Pad | null): pad is Pad => !!pad?.connected &&
    (pad.mapping === 'standard' || layout !== gamepadLayout) && (index === undefined || pad.index === index);
  const identity = (pad: Pad) => pad.index + ':' + pad.id;
  const trigger = (pad: Pad, i: number) => {
    const raw = Object.hasOwn(layout, i) ? 0 : pad.buttons[i]?.value ?? 0;
    const dead = input.tuning.triggerDeadZone;
    return raw > dead ? (raw - dead) / (1 - dead) : 0;
  };
  // Some accessible controllers report pressure without a digital edge.
  // Handoff and activation must agree on what counts as a fresh press.
  function pressed(pad: Pad, id: string, wasDown = false) {
    const button = pad.buttons[Number(id)];
    return !!button && (button.pressed || button.value > (wasDown ? 0.4 : 0.6));
  }
  function deliberate(pad: Pad) {
    const threshold = Math.max(0.35, input.tuning.deadZone);
    return [mx, my, ax, ay].some(i => Math.abs(pad.axes[i] ?? 0) > threshold) ||
      [6, 7].some(i => trigger(pad, i) > 0.4) ||
      bindings.some(([key]) => pressed(pad, key));
  }
  function cancel() {
    idle.clear();
    if (current !== undefined) input.cancel('gamepad');
    current = undefined;
    lastPoll = 0;
    blockMove = blockAim = blockLeft = blockRight = false;
    held.clear();
  }
  // A replacement can reuse both the slot and model ID between two polls.
  // Invalidate just the disconnected slot as soon as the browser reports it.
  function disconnect(slot: number) {
    const prefix = slot + ':';
    if (current?.startsWith(prefix)) return cancel();
    for (const key of idle) if (key.startsWith(prefix)) idle.delete(key);
  }
  function poll(pads: readonly (Pad | null)[], time: number, resuming = false) {
    let pad = pads.find(p => eligible(p) && identity(p) === current) ?? pads.find(eligible);
    if (!pad) return cancel();
    let switched = false;
    if (index === undefined && pads.some(p => eligible(p) && p !== pad)) {
      // Require a fresh neutral-to-active transition, never a held button on
      // connection. Finish the current player's button release before handoff.
      if (current && !resuming && !held.size && !deliberate(pad)) {
        const next = pads.find(p => eligible(p) && p !== pad && idle.has(identity(p)) && deliberate(p));
        if (next) {
          pad = next;
          switched = true;
        }
      }
      idle.clear();
      for (const p of pads) if (eligible(p) && !deliberate(p)) idle.add(identity(p));
    } else idle.clear();
    const key = identity(pad);
    const connected = current !== key && !switched;
    if (current !== key) {
      if (current !== undefined) input.cancel('gamepad');
      current = key;
      held.clear();
      lastPoll = 0;
      blockMove = blockAim = blockLeft = blockRight = false;
    }
    // A controller timestamp describes the latest reading. A changed button can
    // only be newer than the previous poll. Fall back on clocks that do not advance.
    const stamp = pad.timestamp ?? 0;
    const observed = stamp > lastPoll && stamp <= time ? stamp : time;
    lastPoll = time;
    const move = { x: pad.axes[mx] ?? 0, y: (pad.axes[my] ?? 0) * (axes.invertMoveY ? 1 : -1) };
    const aim = { x: pad.axes[ax] ?? 0, y: (pad.axes[ay] ?? 0) * (axes.invertAimY ? 1 : -1) };
    const left = trigger(pad, 6), right = trigger(pad, 7);
    // A held menu stick can otherwise make the athlete take an unintended step.
    // Neutralize only the controls active at dismissal, leaving the others usable.
    const dead = input.tuning.deadZone;
    blockMove = (resuming || blockMove) && Math.hypot(move.x, move.y) > dead;
    blockAim = (resuming || blockAim) && Math.hypot(aim.x, aim.y) > dead;
    // Equal trigger pressure still represents two held controls.
    blockLeft = (resuming || blockLeft) && left > 0;
    blockRight = (resuming || blockRight) && right > 0;
    const trim = (blockRight ? 0 : right) - (blockLeft ? 0 : left);
    if (blockMove) move.x = move.y = 0;
    if (blockAim) aim.x = aim.y = 0;
    input.analog('gamepad', move, aim, trim, observed);
    for (const [id, action] of bindings) {
      const wasDown = held.has(id);
      const down = pressed(pad, id, wasDown);
      if (wasDown === down) continue;
      if (down) held.add(id);
      else held.delete(id);
      if (!resuming && (!connected || (!isShot(action) && action !== 'cancel'))) {
        input.button('gamepad', id, action, down, observed, time);
      }
    }
  }
  return { poll, cancel, disconnect };
}
