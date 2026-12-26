import type { StudioContext } from '../contracts';
import type { InstancedMesh } from 'three';

interface Volume {
  source: string; writes: number; bytes: number;
  comparableBytes?: number; repeatedBytes?: number; changedSpanBytes?: number;
}

interface PriorWrite {
  target: number; destination: number; sourceStart: number; data: Uint8Array;
}

// Compare only successive writes from the same view and matching ranges.
// This examines submitted data and makes no assumptions about GPU contents.
function comparisons() {
  const previous = new WeakMap<object, PriorWrite>();
  let allocated = 0;
  const ceiling = 2 * 1024 * 1024;
  return (row: Volume, view: ArrayBufferView | ArrayBuffer, offset: number,
      length: number, target: number, destination: number) => {
    const unit = 'BYTES_PER_ELEMENT' in view ? Number(view.BYTES_PER_ELEMENT) : 1;
    const start = ('byteOffset' in view ? view.byteOffset : 0) + unit * offset;
    const bytes = new Uint8Array('buffer' in view ? view.buffer : view, start, length);
    const prior = previous.get(view);
    row.comparableBytes ??= 0;
    row.repeatedBytes ??= 0;
    row.changedSpanBytes ??= 0;
    if (!prior || prior.data.length !== length || prior.destination !== destination ||
        prior.sourceStart !== start || prior.target !== target) {
      previous.delete(view);
      if (allocated + length > ceiling) return;
      allocated += length;
      previous.set(view, { target, destination, sourceStart: start, data: bytes.slice() });
      return;
    }
    row.comparableBytes += length;
    let first = 0;
    while (first < length && prior.data[first] === bytes[first]) first++;
    if (first === length) {
      row.repeatedBytes += length;
      return;
    }
    let end = length;
    while (end > first && prior.data[end-1] === bytes[end-1]) end--;
    // Estimate one contiguous update at whole attribute element boundaries.
    row.changedSpanBytes += unit * (Math.ceil(end / unit) - Math.floor(first / unit));
    prior.data.set(bytes);
  };
}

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
export function captureStream(scene: StudioContext['scene'], gl: WebGL2RenderingContext, compare = false) {
  const inspect = compare ? comparisons() : undefined;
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
      const length = uploadedBytes(view, args[3], args[4]);
      row.bytes += length;
      inspect?.(row, view, args[3] ?? 0, length, args[0], args[1]);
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
