import type { StudioContext, StudioModule } from '../contracts';
import { commandFor } from './commands';
import { bindKeys, gamepadReader, type Bindings, type PadAxes } from './devices';
import { PlayerInput, type Tuning } from './input';
import { mountTouch } from './touch';

export { commandFor, profiles } from './commands';
export { gamepadLayout, keyboardLayout, gamepadReader, type Bindings, type PadAxes } from './devices';
export { PlayerInput, defaults, shapeStick, type Action, type Intent, type Shot, type Tuning } from './input';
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

/** The app polls this module immediately before each native step. */
export function createModule(ctx: StudioContext, options: ControlOptions = {}): StudioModule {
  const doc = ctx.root.ownerDocument;
  const win = doc.defaultView!;
  const player = new PlayerInput(options.tuning);
  const keyboard = bindKeys(player, win, options.keys);
  const pad = gamepadReader(player, options.buttons, options.padIndex, options.axes);
  const touchEnabled = options.touch === 'always' ||
    (options.touch !== 'never' && win.matchMedia('(any-pointer: coarse)').matches);
  const host = doc.createElement('div');
  host.style.cssText = 'position:absolute;inset:auto 0 0;pointer-events:none';
  const touch = touchEnabled ? mountTouch(player, host, options.leftHanded) : null;
  if (touch) ctx.root.append(host);
  let suspended = doc.hidden;
  let disposed = false;
  let lastTick = -1;
  function clear() {
    keyboard.cancel();
    pad.cancel();
    touch?.cancel();
    player.cancel();
  }
  function blur() { suspended = true; clear(); }
  function focus() { suspended = doc.hidden; clear(); }
  function visibility() { if (doc.hidden) blur(); else focus(); }
  win.addEventListener('blur', blur);
  win.addEventListener('focus', focus);
  doc.addEventListener('visibilitychange', visibility);

  return {
    input(command, state) {
      if (disposed) return;
      if (state.tick < lastTick) clear();
      lastTick = state.tick;
      const now = win.performance.now();
      if (suspended || (state.phase !== 'ready' && state.phase !== 'rally')) clear();
      else {
        try { pad.poll(win.navigator.getGamepads?.() ?? [], now); }
        catch { pad.cancel(); } // Permissions Policy may disable navigator.getGamepads.
      }
      Object.assign(command, commandFor(player.sample(now), state));
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      win.removeEventListener('blur', blur);
      win.removeEventListener('focus', focus);
      doc.removeEventListener('visibilitychange', visibility);
      keyboard.dispose();
      pad.cancel();
      touch?.dispose();
      host.remove();
    },
  };
}
