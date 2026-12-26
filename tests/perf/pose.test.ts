import { expect, test } from 'vitest';
import { Bone, Skeleton, SkinnedMesh, Scene } from 'three';
import { pausedPalettes, retainPalette } from '../../src/perf/pose';
import type { StudioContext } from '../../src/contracts';

function rig() {
  const bones = [new Bone(), new Bone()];
  const skeleton = new Skeleton(bones);
  skeleton.computeBoneTexture();
  const version = () => skeleton.boneTexture!.version;
  return { bones, skeleton, version };
}

test('retains an exact stopped bone palette and recomputes on world or inverse changes', () => {
  const { skeleton, bones, version } = rig();
  const release = retainPalette(skeleton)!;
  expect(retainPalette(skeleton)).toBeUndefined();
  skeleton.update();
  const first = version();
  for (let i = 0; i < 40; i++) skeleton.update();
  expect(version()).toBe(first);
  bones[1].matrixWorld.makeTranslation(1, 2, 3);
  skeleton.update();
  expect(version()).toBe(first + 1);
  expect(skeleton.boneMatrices[28]).toBe(1);
  skeleton.boneInverses[0].makeTranslation(-4, 0, 0);
  skeleton.update();
  expect(skeleton.boneMatrices[12]).toBe(-4);
  skeleton.update();
  expect(version()).toBe(first + 2);
  release();
  skeleton.update();
  expect(version()).toBe(first + 3);
  expect(Object.hasOwn(skeleton, 'update')).toBe(false);
  skeleton.dispose();
});

test('only retimes standard visible skeletons at an explicitly presented pause', () => {
  const { skeleton } = rig();
  const scene = new Scene();
  const data = { paused: 'true', presented: '24' };
  const mesh = new SkinnedMesh();
  mesh.bind(skeleton);
  scene.add(mesh);
  const controller = pausedPalettes({ scene, canvas: { dataset: data } } as unknown as StudioContext);
  controller.frame(25, 0);
  expect(skeleton.update).toBe(Skeleton.prototype.update);
  data.presented = '25';
  controller.frame(25, 0);
  expect(skeleton.update).not.toBe(Skeleton.prototype.update);
  data.paused = 'false';
  controller.frame(25, 0);
  expect(skeleton.update).toBe(Skeleton.prototype.update);
  const custom = () => {};
  skeleton.update = custom;
  expect(retainPalette(skeleton)).toBeUndefined();
  expect(skeleton.update).toBe(custom);
  skeleton.dispose();
});

test('ignores stationary IK roundoff but never ratchets the uploaded pose or tolerates a changed bind', () => {
  const { skeleton, bones, version } = rig();
  const release = retainPalette(skeleton)!;
  skeleton.update();
  const first = version();
  for (const x of [8.89e-16, -2e-15, 4e-13, 8e-13]) {
    bones[0].matrixWorld.makeTranslation(x, 0, 0);
    skeleton.update();
    expect(version()).toBe(first);
  }
  bones[0].matrixWorld.makeTranslation(1.2e-12, 0, 0);
  skeleton.update();
  expect(version()).toBe(first + 1);
  skeleton.boneInverses[1].makeTranslation(1e-16, 0, 0);
  skeleton.update();
  expect(version()).toBe(first + 2);
  bones[1].matrixWorld.makeTranslation(NaN, 0, 0);
  skeleton.update();
  skeleton.update();
  expect(version()).toBe(first + 4);
  release();
  skeleton.dispose();
});
