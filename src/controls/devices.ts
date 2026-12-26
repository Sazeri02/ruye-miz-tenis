import { PlayerInput, type Action } from './input';

export type Bindings = Readonly<Record<string, Action>>;
export const keyboardLayout: Bindings = Object.freeze({
  KeyW: 'forward', KeyA: 'left', KeyS: 'back', KeyD: 'right',
  ArrowUp: 'deep', ArrowDown: 'short', ArrowLeft: 'aimLeft', ArrowRight: 'aimRight',
  KeyQ: 'backspin', KeyE: 'topspin', ShiftLeft: 'precision',
  KeyJ: 'drive', KeyK: 'loop', KeyL: 'push', KeyU: 'block', KeyI: 'smash', Space: 'serve',
});

export const gamepadLayout: Bindings = Object.freeze({
  0: 'drive', 1: 'push', 2: 'loop', 3: 'smash', 4: 'block', 5: 'serve',
  10: 'precision', 12: 'deep', 13: 'short', 14: 'aimLeft', 15: 'aimRight',
});

function interactive(event: KeyboardEvent) {
  return event.composedPath().some(node => node instanceof HTMLElement &&
    (node.isContentEditable || node.matches('button, input, select, textarea, a[href], [role=textbox], [role=slider]')));
}

export function bindKeys(input: PlayerInput, target: Window, keys: Bindings = keyboardLayout) {
  const held = new Set<string>();
  function onKey(event: KeyboardEvent) {
    if (!Object.hasOwn(keys, event.code)) return;
    const action = keys[event.code];
    if (!action) return;
    const down = event.type === 'keydown';
    if (down && (event.defaultPrevented || event.isComposing || event.metaKey ||
      event.altKey || event.ctrlKey || interactive(event))) return;
    if (!down && !held.has(event.code)) return;
    event.preventDefault();
    if (event.repeat) return;
    if (down) held.add(event.code);
    else held.delete(event.code);
    input.button('keyboard', event.code, action, down, event.timeStamp);
  }
  function cancel() {
    input.cancel('keyboard');
    held.clear();
  }
  target.addEventListener('keydown', onKey);
  target.addEventListener('keyup', onKey);
  return {
    cancel,
    dispose() {
      target.removeEventListener('keydown', onKey);
      target.removeEventListener('keyup', onKey);
      cancel();
    },
  };
}

/** Poll before each step. Ignore already depressed buttons on connection/resume. */
type Pad = Pick<Gamepad, "index" | "id" | "connected" | "mapping" | "axes" | "buttons">;
export function gamepadReader(input: PlayerInput, layout: Bindings = gamepadLayout, index?: number) {
  let current: string | undefined;
  const held = new Set<string>();
  const bindings = Object.entries(layout);
  function cancel() {
    if (current !== undefined) input.cancel('gamepad');
    current = undefined;
    held.clear();
  }
  function poll(pads: readonly (Pad | null)[], time: number) {
    const pad = pads.find(p => p?.connected && (p.mapping === 'standard' || layout !== gamepadLayout) &&
      (index === undefined || p.index === index));
    if (!pad) return cancel();
    const key = pad.index + ':' + pad.id;
    const connected = current !== key;
    if (connected) {
      cancel();
      current = key;
    }
    const [mx = 0, my = 0, ax = 0, ay = 0] = pad.axes;
    input.analog('gamepad', { x: mx, y: -my }, { x: ax, y: -ay },
      (pad.buttons[7]?.value ?? 0) - (pad.buttons[6]?.value ?? 0));
    for (const [id, action] of bindings) {
      const button = pad.buttons[Number(id)];
      const wasDown = held.has(id);
      const down = !!button && (button.pressed || button.value > (wasDown ? 0.4 : 0.6));
      if (wasDown === down) continue;
      if (down) held.add(id);
      else held.delete(id);
      if (!connected) input.button('gamepad', id, action, down, time);
    }
  }
  return { poll, cancel };
}
