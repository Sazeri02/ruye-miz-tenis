import { expect, it } from 'vitest';
import { Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, type WebGLRenderer } from 'three';
import { createAthlete } from '../../src/characters';
import { trackIrises } from '../../src/materials/iris';

it('keeps landmarks in bind space while the gaze moves and clears them on an unrigged mesh', () => {
  const athlete = createAthlete(0, 'compact');
  const material = new MeshStandardMaterial();
  const { left, right } = trackIrises(material);
  const inspect = (mesh: Mesh) => {
    material.onBeforeRender({} as WebGLRenderer, new Scene(), new PerspectiveCamera(), mesh.geometry, mesh, new Group());
  };
  inspect(athlete.meshes.eyes);
  expect(left.x).toBeCloseTo(0.032);
  expect(right.x).toBeCloseTo(-0.032);
  expect(left.y).toBeCloseTo(1.6442);
  expect(right.y).toBeCloseTo(1.6442);
  expect(athlete.skeleton.bones[left.z].name).toBe('leftIris');
  expect(athlete.skeleton.bones[right.z].name).toBe('rightIris');
  const original = right.clone();
  athlete.skeleton.bones[right.z].position.x += 0.003;
  athlete.root.updateMatrixWorld(true);
  inspect(athlete.meshes.eyes);
  expect(right).toEqual(original);
  const plain = new Mesh(undefined, material);
  inspect(plain);
  expect(left.z).toBe(-1);
  expect(right.z).toBe(-1);
  material.dispose();
  plain.geometry.dispose();
  athlete.dispose();
});

it.each(['low', 'medium'] as const)('leaves the %s eye fragment shader and texture budget unchanged', async quality => {
  const { ShaderLib } = await import('three');
  const { createMaterialLibrary } = await import('../../src/materials');
  const lib = createMaterialLibrary({ quality });
  const eye = lib.instantiate('eye', { vertexColors: true, uv: false });
  const shader = { ...ShaderLib.standard, uniforms: {} };
  eye.onBeforeCompile(shader as Parameters<typeof eye.onBeforeCompile>[0], {} as WebGLRenderer);
  expect(shader.fragmentShader).toBe(ShaderLib.standard.fragmentShader);
  expect(shader.vertexShader).not.toBe(ShaderLib.standard.vertexShader);
  expect(shader.uniforms).toEqual({});
  expect(eye.map).toBeNull();
  eye.dispose();
  lib.dispose();
});
