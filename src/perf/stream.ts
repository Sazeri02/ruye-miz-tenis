import type { StudioContext } from '../contracts';
import type { InstancedMesh } from 'three';

interface Volume { source: string; writes: number; bytes: number }

/** WebGL2 source offsets and lengths count elements, not bytes.
 * A zero or omitted element length requests the rest of the view.
 */
export function uploadedBytes(source: ArrayBufferView | ArrayBuffer, offset = 0, length = 0) {
  const unit = 'BYTES_PER_ELEMENT' in source ? Number(source.BYTES_PER_ELEMENT) : 1;
  const remaining = source.byteLength - unit * offset;
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) ||
      length < 0 || unit * length > remaining) throw Error('Invalid WebGL upload range');
  return length ? unit * length : remaining;
}

/**
 * Diagnostic only. Attribute bufferSubData calls to the actual attribute
 * views present at capture start. No interception of initialization, textures,
 * uniforms or driver transfers. Unmapped sources remain explicit.
 */
export function captureStream(scene: StudioContext['scene'], gl: WebGL2RenderingContext) {
  const names = new WeakMap<object, string>();
  const rows = new Map<string, Volume>();
  const identify = (view: object, name: string) => {
    const previous = names.get(view);
    names.set(view, previous && name !== previous ? 'shared' : name);
  };
  for (const root of scene.children) {
    root.traverse(node => {
      const mesh = node as InstancedMesh;
      if (!mesh.isMesh) return;
      const name = mesh.userData.cloth ? 'cloth/' + mesh.userData.cloth :
        root.name.startsWith('athlete-') ? 'characters/' + mesh.name : root.name || root.type;
      if (mesh.geometry.index) identify(mesh.geometry.index.array, name + '/index');
      for (const [kind, attr] of Object.entries(mesh.geometry.attributes)) identify(attr.array, name + '/' + kind);
      if (mesh.isInstancedMesh) {
        identify(mesh.instanceMatrix.array, name + '/instanceMatrix');
        if (mesh.instanceColor) identify(mesh.instanceColor.array, name + '/instanceColor');
      }
    });
  }
  const descriptor = Object.getOwnPropertyDescriptor(gl, 'bufferSubData');
  const original = gl.bufferSubData;
  let closed = false;
  const wrap = new Proxy(original, {
    apply(target, receiver, args) {
      const result = Reflect.apply(target, receiver, args);
      if (closed || receiver !== gl) return result;
      const view = args[2];
      const source = names.get(view) ?? 'unmapped';
      let row = rows.get(source);
      if (!row) {
        row = { source, writes: 0, bytes: 0 };
        rows.set(source, row);
      }
      row.writes++;
      row.bytes += uploadedBytes(view, args[3], args[4]);
      return result;
    },
  });
  Object.defineProperty(gl, 'bufferSubData', { configurable: true, writable: true, value: wrap });
  return () => {
    if (closed) return null;
    closed = true;
    if (gl.bufferSubData === wrap) {
      if (descriptor) Object.defineProperty(gl, 'bufferSubData', descriptor);
      else Reflect.deleteProperty(gl, 'bufferSubData');
    }
    const report = [...rows.values()].sort((a, b) => b.bytes - a.bytes);
    rows.clear();
    return report;
  };
}
