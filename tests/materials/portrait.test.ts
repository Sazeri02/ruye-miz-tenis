import { expect, it } from 'vitest';
import { Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene, type WebGLRenderer } from 'three';
import { createAthlete } from '../../src/characters';
import { trackHead } from '../../src/materials/portrait';

it('resolves head bind space independently of pose and disables the effect on an unrigged mesh', () => {
  const athlete = createAthlete(1);
  const material = new MeshStandardMaterial();
  const head = trackHead(material);
  const inspect = (mesh: Mesh) => {
    material.onBeforeRender({} as WebGLRenderer, new Scene(), new PerspectiveCamera(), mesh.geometry, mesh, new Group());
  };
  athlete.bones.head.rotation.x = 0.17;
  athlete.root.updateMatrixWorld(true);
  inspect(athlete.meshes.skin);
  expect(head.y).toBeCloseTo(1.578);
  expect(head.z).toBeCloseTo(0.015);
  expect(athlete.skeleton.bones[head.w]).toBe(athlete.bones.head);
  const plain = new Mesh(undefined, material);
  inspect(plain);
  expect(head.w).toBe(-1);
  plain.geometry.dispose();
  material.dispose();
  athlete.dispose();
});
