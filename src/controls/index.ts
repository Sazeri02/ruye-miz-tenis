import type { StudioContext, StudioModule } from '../contracts';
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
  axes?: Partial<PadAxes>;
  touch?: 'auto' | 'always' | 'never';
  leftHanded?: boolean;
}

export interface ControlsModule extends StudioModule {
  metrics(): Readonly<InputMetrics>;
}

/** Direct links for players who need one-handed input before they can open a menu. */
export function controlOptions(search: string, options: ControlOptions = {}): ControlOptions {
  const params = new URLSearchParams(search);
  const tap = params.get('controlMode') === 'tap' && options.tuning?.trigger !== 'release';
  return {
    ...options,
    leftHanded: options.leftHanded ?? params.get('controlHand') === 'left',
    tuning: tap ? { trigger: 'press', aimHoldMs: 1000, ...options.tuning } : options.tuning,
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
  const pad = gamepadReader(player, options.buttons, options.padIndex, options.axes);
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
  function pollPad(now: number, resuming = false) {
    try { pad.poll(win.navigator.getGamepads?.() ?? [], now, resuming); }
    catch { pad.cancel(); } // Permissions Policy may disable navigator.getGamepads.
  }
  function refresh() {
    if (modal && (!modal.isConnected || !modal.matches(modalSelector))) modal = null;
    const next = !doc.hidden && focused && playing && !modal && !contextLost;
    if (next === enabled) return;
    enabled = next;
    keyboard.setEnabled(enabled);
    host.hidden = !enabled;
    clear();
    if (enabled) pollPad(win.performance.now(), true);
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
      if (state.tick < lastTick) clear();
      lastTick = state.tick;
      const now = win.performance.now();
      playing = state.phase === 'ready' || state.phase === 'rally';
      refresh();
      syncShots(allowedShots(state));
      if (enabled) pollPad(now);
      Object.assign(command, commandFor(player.sample(now, cue.onDecision), state));
    },
    frame(state) {
      // Input events between renders must use the latest post-step phase.
      if (disposed) return;
      syncShots(allowedShots(state));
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
      touch?.dispose();
      host.remove();
    },
  };
}
