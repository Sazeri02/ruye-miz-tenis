import { test, expect } from 'vitest';
import { BoxGeometry, Group, InstancedMesh, MeshBasicMaterial, Scene } from 'three';
import { captureStream, uploadedBytes } from '../../src/perf/stream';

test('counts view-relative element offsets and zero lengths in WebGL uploads', () => {
  const source = new Float32Array(100).subarray(20, 50);
  expect(uploadedBytes(source, 4, 10)).toBe(40);
  expect(uploadedBytes(source, 10, 0)).toBe(80);
  expect(uploadedBytes(new Uint16Array(8))).toBe(16);
  expect(uploadedBytes(new DataView(source.buffer, 10, 12), 5)).toBe(7);
  expect(() => uploadedBytes(source, 21, 10)).toThrow();
});

test('splits instancing from unowned uploads, forwards once and restores the inherited method', () => {
  const scene = new Scene();
  const root = new Group();
  root.name = 'Arena';
  const mesh = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), 8);
  root.add(mesh);
  scene.add(root);
  let calls = 0;
  const gl = Object.create({ bufferSubData() { calls++; } }) as WebGL2RenderingContext;
  const end = captureStream(scene, gl);
  gl.bufferSubData(1, 0, mesh.instanceMatrix.array, 16, 32);
  gl.bufferSubData(1, 0, new Uint8Array(100));
  expect(end()).toEqual([
    { source: 'Arena/instanceMatrix', writes: 1, bytes: 128 },
    { source: 'unmapped', writes: 1, bytes: 100 },
  ]);
  expect(end()).toBeNull();
  expect(Object.hasOwn(gl, 'bufferSubData')).toBe(false);
  expect(calls).toBe(2);
});

test('only compares successive matching source views and ranges, including partial writes', () => {
  const scene = new Scene();
  const gl = { bufferSubData() {} } as unknown as WebGL2RenderingContext;
  const view = new Float32Array(50).subarray(3, 30);
  const finish = captureStream(scene, gl, true);
  const write = (to: number) => gl.bufferSubData(1, to, view, 2, 8);
  write(64);
  view[0] = 9; // Outside source range
  write(64);
  view[5] = 1;
  view[7] = 2;
  write(64);
  write(96); // Destination changed
  expect(finish()).toEqual([{
    source: 'unmapped', writes: 4, bytes: 128, comparableBytes: 64, repeatedBytes: 32, changedSpanBytes: 12,
  }]);
});
