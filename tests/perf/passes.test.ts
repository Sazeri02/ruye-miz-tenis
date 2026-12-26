import { expect, test, vi } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene,
  type WebGLRenderer } from 'three';
import { capturePasses } from '../../src/perf/passes';

test('counts submitted work by pass and root, ignores culled draws and restores the original method', () => {
  const scene = new Scene();
  const root = new Group();
  root.name = 'Venue';
  const mesh = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
  root.add(mesh);
  scene.add(root);
  const camera = new PerspectiveCamera();
  const render = { calls: 42, triangles: 17 };
  let shadow = true;
  const original = vi.fn(() => {
    if (mesh.visible) { render.calls++; render.triangles += 12; }
  });
  const renderer = {
    renderBufferDirect: original, info: { render },
    getRenderTarget: () => shadow ? { texture: { name: 'Key.shadowMap' } } : null,
  } as unknown as WebGLRenderer;
  const draw = () => renderer.renderBufferDirect(camera, scene, mesh.geometry, mesh.material, mesh, null);
  const finish = capturePasses(renderer);
  draw();
  shadow = false;
  draw();
  draw();
  mesh.visible = false;
  draw();
  expect(finish()).toEqual([
    { name: 'Venue', pass: 'scene', calls: 2, triangles: 24 },
    { name: 'Venue', pass: 'shadow', calls: 1, triangles: 12 },
  ]);
  expect(finish()).toBeNull();
  expect(renderer.renderBufferDirect).toBe(original);
  expect(original).toHaveBeenCalledTimes(4);
});
