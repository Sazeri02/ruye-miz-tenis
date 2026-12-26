import type { StudioContext } from '../contracts';

/**
 * Retain the existing shadow textures across submitted frames of a stopped match.
 * Never use a repeated simulation tick by itself as a pause signal. Re-enable
 * automatic updates before the first live simulation frame or a layout change.
 * An explicit renderer.shadowMap.needsUpdate remains authoritative throughout.
 */
export function pausedShadows(ctx: StudioContext) {
  let tick: number | undefined;
  let held: StudioContext['renderer']['shadowMap'] | undefined;
  let rendered = -1;
  function clear() {
    if (held) held.autoUpdate = true;
    held = undefined;
    tick = undefined;
  }
  function frame(current: number, dt: number) {
    const map = ctx.renderer.shadowMap;
    if (dt !== 0 || ctx.canvas.dataset?.paused !== 'true' || !map?.enabled ||
        !map.autoUpdate && map !== held) {
      clear();
      return;
    }
    const frameId = ctx.renderer.info.render.frame;
    if (held && held !== map) clear();
    if (current !== tick) {
      clear();
      tick = current;
      rendered = frameId;
    } else if (frameId !== rendered && Number(ctx.canvas.dataset.presented) === tick) {
      // Only reuse a map after a confirmed paused draw, never after an update-only callback.
      held = map;
      held.autoUpdate = false;
    }
  }
  return { clear, frame };
}
