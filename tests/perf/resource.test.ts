import { expect, test } from 'vitest';
import {
  BufferAttribute, BufferGeometry, Group, InstancedMesh, Mesh, MeshBasicMaterial, Scene,
} from 'three';
import { meshResources } from '../../src/perf/resource';

test('counts shared backing stores once but multiplies primitives by active instance count', () => {
  const scene = new Scene();
  const geometry = new BufferGeometry();
  const shared = new Float32Array(36);
  geometry.setAttribute('position', new BufferAttribute(shared.subarray(0, 18), 3));
  geometry.setAttribute('normal', new BufferAttribute(shared.subarray(18), 3));
  geometry.setIndex([0, 1, 2, 3, 4, 5]);
  geometry.setDrawRange(0, 3);
  const material = new MeshBasicMaterial();
  const props = new InstancedMesh(geometry, material, 10);
  props.count = 6;
  const root = new Group();
  root.name = 'props';
  root.visible = false;
  root.add(props, new Mesh(geometry, material));
  scene.add(root);
  const r = meshResources(scene);
  expect(r.bytes).toBe(shared.byteLength + 12 + 10 * 16 * 4);
  expect(r.buffers).toBe(3);
  expect(r.geometries).toBe(1);
  expect(r.materials).toBe(1);
  expect(r.largestRoots).toEqual([{ name: 'props', meshes: 2, instances: 6, triangles: 7 }]);
  scene.remove(root);
  expect(meshResources(scene).bytes).toBe(0);
});
