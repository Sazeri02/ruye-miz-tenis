import type { Object3D, WebGLRenderer } from 'three';

interface Work { calls: number; triangles: number }
interface RootWork extends Work { name: string; pass: 'shadow' | 'scene' | 'other' }

/** Diagnostic only. Wrap one renderer while measuring actual submitted work.
 * Three r180 labels depth targets with a ".shadowMap" suffix. Sum the renderer's
 * own deltas, including instancing, both faces, groups and real culling.
 */
export function capturePasses(renderer: WebGLRenderer) {
  const draw = renderer.renderBufferDirect;
  const counts = new Map<string, RootWork>();
  const render = renderer.info.render;
  let stopped = false;
  const instrument: typeof draw = function(camera, scene, geometry, material, object, group) {
    const before = render.calls;
    const primitives = render.triangles;
    draw.call(renderer, camera, scene, geometry, material, object, group);
    if (stopped || before === render.calls) return;
    const target = renderer.getRenderTarget()?.texture.name;
    const pass = target?.endsWith('.shadowMap') ? 'shadow' : scene?.isScene ? 'scene' : 'other';
    let root: Object3D = object;
    while (root.parent && !('isScene' in root.parent)) root = root.parent;
    const name = root.name || root.type;
    const key = pass + '/' + name;
    let row = counts.get(key);
    if (!row) {
      row = { name, pass, calls: 0, triangles: 0 };
      counts.set(key, row);
    }
    row.calls += render.calls - before;
    row.triangles += render.triangles - primitives;
  };
  renderer.renderBufferDirect = instrument;
  return () => {
    if (stopped) return null;
    stopped = true;
    if (renderer.renderBufferDirect === instrument) renderer.renderBufferDirect = draw;
    const rows = Array.from(counts.values());
    counts.clear();
    return rows.sort((a, b) => b.triangles - a.triangles || b.calls - a.calls);
  };
}
