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

it.each([
  ['medium', 'skin'], ['low', 'skin'], ['medium', 'hair'], ['low', 'hair'],
] as const)('applies activity to %s %s vertices and resets on a new match', async (quality, kind) => {
  const { ShaderLib } = await import('three');
  const { createModule } = await import('../../src/materials');
  const module = createModule({
    scene: new Scene(), renderer: { capabilities: { maxTextureSize: 4096 } },
  } as import('../../src/contracts').StudioContext, { quality });
  const material = module.instantiate(kind, { uv: false, vertexColors: true, hairTangents: kind === 'hair' });
  const shader = { ...ShaderLib.standard, uniforms: {} as Record<string, { value: number }> };
  material.onBeforeCompile(shader as Parameters<typeof material.onBeforeCompile>[0], {} as WebGLRenderer);
  expect(shader.fragmentShader).toBe(ShaderLib.standard.fragmentShader);
  expect(material.map).toBeNull();
  const version = material.version;
  const state = { tick: 4 } as import('../../src/contracts').Snapshot;
  module.event!({ tick: 4, kind: 'paddle', side: 0, position: { x: 0, y: 1, z: 0 }, speed: 10 }, state);
  module.frame!(state, 0, 0);
  expect(shader.uniforms.studioMoisture.value).toBeGreaterThan(0);
  module.frame!({ ...state, tick: 0 }, 0, 0);
  expect(shader.uniforms.studioMoisture.value).toBe(0);
  expect(material.version).toBe(version);
  material.dispose();
  module.dispose();
});
