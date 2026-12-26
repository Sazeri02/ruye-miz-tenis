import type { Phase, StudioContext } from '../contracts';

/**
 * The studio light rig supplies projected body, sole, ball and table contacts
 * when the depth pass is disabled. Never remove a lone shadow source or
 * override an explicit rendering profile. No allocation on a stable path.
 */
export function contactFallback(ctx: StudioContext) {
  const search = ctx.canvas.ownerDocument.defaultView?.location?.search;
  const explicit = new URLSearchParams(search).get('render');
  const fixed = explicit === 'low' || explicit === 'medium' || explicit === 'high';
  let held: StudioContext['renderer']['shadowMap'] | undefined;
  let checked = false;
  function restore() {
    // Disposal runs in reverse module order. A detached rig has already
    // restored its own shadow configuration and must not be changed.
    if (held && ctx.scene.getObjectByName('Court key')) held.enabled = true;
    held = undefined;
    checked = false;
  }
  function frame(overloaded: boolean, phase: Phase) {
    // A lighting cut can hide the flight of a small ball. Defer changes in
    // either direction until a point boundary, including recovery.
    if (fixed || phase === 'rally') return;
    if (!overloaded) {
      if (checked) restore();
      return;
    }
    if (checked) return;
    checked = true;
    const map = ctx.renderer.shadowMap;
    if (!map?.enabled || !map.autoUpdate) return;
    const contacts = ctx.scene.getObjectByName('Contact shadows');
    const key = ctx.scene.getObjectByName('Court key');
    if (!contacts?.visible || !key?.castShadow || key.parent !== contacts.parent) return;
    let otherCaster = false;
    ctx.scene.traverseVisible(node => {
      if (node !== key && 'isLight' in node && node.castShadow) otherCaster = true;
    });
    if (otherCaster) return;
    held = map;
    held.enabled = false;
  }
  return { frame, restore };
}
