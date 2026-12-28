import type { Snapshot, StudioContext, StudioModule } from '../contracts';
import { commandFor, allowedShots } from './commands';
import { bindKeys, gamepadReader, type Bindings, type PadAxes } from './devices';
import { PlayerInput, type InputMetrics, type Tuning } from './input';
import { mountKeyboardCue } from './keyboardCue';
import { mountTouch } from './touch';

export { commandFor, profiles } from './commands';
export { gamepadLayout, keyboardLayout, gamepadReader, type Bindings, type PadAxes } from './devices';
export { PlayerInput, defaults, shapeStick, type Action, type InputMetrics, type InputTiming, type Intent, type Shot, type Tuning } from './input';
export { mountTouch } from './touch';

export interface ControlOptions {
  tuning?: Partial<Tuning>;
  keys?: Bindings;
  buttons?: Bindings;
  padIndex?: number;
  /** Disable contact pulses even when the controller supports dual rumble. */
  haptics?: boolean;
  axes?: Partial<PadAxes>;
  touch?: 'auto' | 'always' | 'never';
  leftHanded?: boolean;
}

export interface ControlsModule extends StudioModule {
  metrics(): Readonly<InputMetrics>;
}

/** Direct links for one-handed input and controller calibration before opening a menu. */
export function controlOptions(search: string, options: ControlOptions = {}): ControlOptions {
  const params = new URLSearchParams(search);
  const tap = params.get('controlMode') === 'tap' && options.tuning?.trigger !== 'release';
  let tuning = tap ? { trigger: 'press' as const, aimHoldMs: 1000, ...options.tuning } : options.tuning;
  for (const [name, key, max] of [
    ['padMoveDeadZone', 'padMoveDeadZone', .6],
    ['padAimDeadZone', 'padAimDeadZone', .6],
    ['padTriggerDeadZone', 'triggerDeadZone', .5],
  ] as const) {
    const value = params.get(name);
    if (tuning?.[key] === undefined && value && /^(?:0|0?\.\d+)$/.test(value) && Number(value) <= max) {
      tuning = { ...tuning, [key]: Number(value) };
    }
  }
  return {
    ...(params.get('controlHaptics') === 'off' ? { haptics: false } : {}),
    ...options,
    leftHanded: options.leftHanded ?? params.get('controlHand') === 'left',
    tuning,
  };
}

const players = new WeakMap<HTMLCanvasElement, PlayerInput>();

/** Read locally without logging input or adding per-frame DOM updates. */
export function readInputTiming(canvas: HTMLCanvasElement) {
  return players.get(canvas)?.timing() ?? null;
}

/** The app polls this module immediately before each native step. */
export function createModule(ctx: StudioContext, overrides: ControlOptions = {}): ControlsModule {
  const doc = ctx.root.ownerDocument;
  const win = doc.defaultView!;
  const options = controlOptions(win.location.search, overrides);
  const player = new PlayerInput(options.tuning);
  const cue = mountKeyboardCue(ctx.root, player);
  const keyboard = bindKeys(player, win, options.keys, cue.onStrokeChange);
  const pad = gamepadReader(player, options.buttons, options.padIndex, options.axes, win.performance);
  const reducedMotion = win.matchMedia?.('(prefers-reduced-motion: reduce)');
  // Leave the broadcast and score announcements alone. Only announce
  // physical changes observed by the reader, never our own pause/clear.
  const notice = doc.createElement('span');
  notice.setAttribute('role', 'status');
  notice.setAttribute('aria-label', 'Controller');
  notice.setAttribute('aria-atomic', 'true');
  notice.style.cssText = 'position:absolute;top:0;left:0;width:1px;height:1px;' +
    'overflow:hidden;clip-path:inset(50%);pointer-events:none';
  ctx.root.append(notice);
  let previousStatus = pad.status();
  function reportPad() {
    const status = pad.status();
    if (status === previousStatus) return;
    previousStatus = status;
    notice.textContent = status === 'held' ? 'Release held buttons and triggers. Centre the sticks.' :
      status === 'ready' ? 'Controller ready.' : 'Controller unavailable.';
  }
  const coarse = options.touch === 'always' || options.touch === 'never'
    ? null : win.matchMedia('(any-pointer: coarse)');
  const host = doc.createElement('div');
  host.style.cssText = 'position:absolute;inset:auto 0 0;pointer-events:none';
  let touch: ReturnType<typeof mountTouch> | null = null;
  let allowed: ReturnType<typeof allowedShots> | undefined;
  function syncShots(next: ReturnType<typeof allowedShots>) {
    if (next === allowed) return;
    allowed = next;
    player.restrictShots(next);
    touch?.restrictShots(next);
  }
  function syncTouch() {
    const available = options.touch === 'always' || coarse?.matches;
    if (available && !touch) {
      touch = mountTouch(player, host, options.leftHanded);
      if (allowed) touch.restrictShots(allowed);
      ctx.root.append(host);
    } else if (!available && touch) {
      // Losing a touch surface mid-gesture must not count as lifting a finger.
      touch.dispose();
      touch = null;
      host.remove();
    }
    cue.setTouch(!!touch);
  }
  syncTouch();
  coarse?.addEventListener('change', syncTouch);
  let focused = doc.hasFocus();
  let playing = true;
  let contextLost = false;
  let enabled = true;
  const modalSelector = 'dialog[open], [aria-modal="true"]';
  let modal = doc.activeElement?.closest(modalSelector);
  let disposed = false;
  let lastTick = -1;
  function clear() {
    keyboard.cancel();
    pad.cancel();
    touch?.cancel();
    player.resume(win.performance.now());
  }
  function pollPad(resuming = false) {
    let now: number;
    try {
      const devices = win.navigator.getGamepads?.() ?? [];
      // A reading may arrive while the browser is retrieving the devices.
      now = win.performance.now();
      pad.poll(devices, now, resuming);
    } catch {
      // Gamepad access can be blocked or interrupted during device changes.
      pad.cancel();
      now = win.performance.now();
    }
    reportPad();
    return now;
  }
  function refresh(reset = false) {
    if (modal && (!modal.isConnected || !modal.matches(modalSelector))) modal = null;
    const next = !doc.hidden && focused && playing && !modal && !contextLost;
    if (next === enabled && !reset) return;
    enabled = next;
    keyboard.setEnabled(enabled);
    host.hidden = !enabled;
    clear();
    if (enabled) pollPad(true);
  }
  // A break can end on the last tick of a frame. A restart can render tick
  // zero without polling input at all. Clear the old match before the new
  // serve cue, so an edge between that cue and the next poll survives.
  function syncState(state: Snapshot) {
    playing = state.phase === 'ready' || state.phase === 'rally';
    refresh(state.tick < lastTick);
    lastTick = state.tick;
    syncShots(allowedShots(state));
  }
  // The menu can continue polling the same controller, even with the simulation paused.
  function trackModal() {
    modal = doc.activeElement?.closest(modalSelector);
    refresh();
  }
  function unplug(event: GamepadEvent) { pad.disconnect(event.gamepad.index); }
  function lost() { contextLost = true; refresh(); }
  function restored() { contextLost = false; refresh(); }
  function blur() { focused = false; refresh(); }
  function focus() { focused = true; refresh(); }
  function visibility() { focused = doc.hasFocus(); refresh(); }
  refresh();
  ctx.canvas.addEventListener('webglcontextlost', lost);
  ctx.canvas.addEventListener('webglcontextrestored', restored);
  win.addEventListener('gamepaddisconnected', unplug);
  win.addEventListener('blur', blur);
  win.addEventListener('focus', focus);
  doc.addEventListener('visibilitychange', visibility);
  doc.addEventListener('focusin', trackModal);
  doc.addEventListener('close', trackModal, true);

  players.set(ctx.canvas, player);
  return {
    metrics: () => player.metrics(),
    input(command, state) {
      if (disposed) return;
      syncState(state);
      const now = enabled ? pollPad() : win.performance.now();
      const intent = player.sample(now, cue.onDecision);
      Object.assign(command, commandFor(intent, state));
      if (command.swing || command.serve) pad.armFeedback(intent.strike?.source === 'gamepad');
    },
    event(event) {
      if (disposed || !enabled) return;
      // Only a confirmed near-side paddle contact should reach the motor.
      if (event.kind === 'paddle' && event.side === 0) {
        if (options.haptics === false || reducedMotion?.matches) pad.armFeedback(false);
        else pad.contact(event.speed);
      } else if (event.kind === 'let' || event.kind === 'point') pad.armFeedback(false);
    },
    frame(state) {
      // Input events between renders must use the latest post-step phase.
      if (disposed) return;
      syncState(state);
      cue.frame(state.phase === 'rally');
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (players.get(ctx.canvas) === player) players.delete(ctx.canvas);
      ctx.canvas.removeEventListener('webglcontextlost', lost);
      ctx.canvas.removeEventListener('webglcontextrestored', restored);
      win.removeEventListener('gamepaddisconnected', unplug);
      win.removeEventListener('blur', blur);
      win.removeEventListener('focus', focus);
      doc.removeEventListener('visibilitychange', visibility);
      doc.removeEventListener('focusin', trackModal);
      doc.removeEventListener('close', trackModal, true);
      coarse?.removeEventListener('change', syncTouch);
      keyboard.dispose();
      cue.dispose();
      pad.cancel();
      notice.remove();
      touch?.dispose();
      host.remove();
    },
  };
}
