import { expect, test, vi } from 'vitest';
import { BoxGeometry, DynamicDrawUsage, Frustum, Group, InstancedMesh, Matrix4, MeshStandardMaterial, PerspectiveCamera, Scene,
  VSMShadowMap, type WebGLRenderer } from 'three';
import type { Snapshot, StudioContext } from '../../src/contracts';
import { createModule } from '../../src/perf';
import { cullScenery } from '../../src/perf/scenery';

function fixture(xs = [-5, 5], name = 'Lighting truss', parent = 'Tournament lighting') {
  const scene = new Scene();
  const camera = new PerspectiveCamera(40, 1, .1, 100);
  const rig = new Group();
  rig.name = parent;
  const mesh = new InstancedMesh(new BoxGeometry(), new MeshStandardMaterial(), xs.length);
  mesh.name = name;
  for (const [i, x] of xs.entries()) mesh.setMatrixAt(i, new Matrix4().makeTranslation(x, 0, -6));
  rig.add(mesh);
  scene.add(rig);
  const renderer = { info: { render: { frame: 0 } }, shadowMap: { enabled: true, type: 1 } } as WebGLRenderer;
  const canvas = Object.assign(new EventTarget(), { ownerDocument: new EventTarget() });
  const ctx = { scene, camera, renderer, canvas } as StudioContext;
  const begin = (lens = camera) => {
    scene.updateMatrixWorld();
    lens.updateMatrixWorld();
    scene.onBeforeRender(renderer, scene, lens, mesh.geometry, mesh.material, rig);
  };
  const end = () => scene.onAfterRender(renderer, scene, camera, mesh.geometry, mesh.material, rig);
  return { ctx, scene, camera, rig, mesh, begin, end };
}

test('rejects a thin overhead bank, then follows camera cuts and parent transforms', () => {
  const { ctx, camera, rig, mesh, begin, end } = fixture();
  rig.position.y = 5;
  const dispose = cullScenery(ctx)!;
  begin();
  expect(mesh.visible).toBe(false);
  end();
  expect(mesh.visible).toBe(true);
  camera.lookAt(5, 5, -6);
  begin();
  expect(mesh.visible).toBe(true);
  end();
  rig.position.y = -10;
  begin();
  expect(mesh.visible).toBe(false);
  dispose();
  expect(mesh.visible).toBe(true);
});

test('never reactivates a hidden prop or culls shadow casters, secondary views or opted-out meshes', () => {
  const { ctx, camera, mesh, begin, end } = fixture([8]);
  const dispose = cullScenery(ctx)!;
  mesh.visible = false;
  begin();
  end();
  expect(mesh.visible).toBe(false);
  mesh.visible = true;
  mesh.castShadow = true;
  begin();
  expect(mesh.visible).toBe(true);
  end();
  mesh.castShadow = false;
  mesh.frustumCulled = false;
  begin();
  expect(mesh.visible).toBe(true);
  end();
  mesh.frustumCulled = true;
  begin(camera.clone());
  expect(mesh.visible).toBe(true);
  end();
  begin();
  expect(mesh.visible).toBe(false);
  end();
  dispose();
});

test('leaves shared geometry, attributes and other scene callbacks under owner control', () => {
  const { ctx, scene, mesh, begin, end } = fixture([8]);
  const disposed = vi.fn();
  mesh.addEventListener('dispose', disposed);
  mesh.geometry.addEventListener('dispose', disposed);
  mesh.material.addEventListener('dispose', disposed);
  const release = cullScenery(ctx)!;
  mesh.setMatrixAt(0, new Matrix4().makeTranslation(0, 0, -6));
  mesh.instanceMatrix.needsUpdate = true;
  begin();
  expect(mesh.visible).toBe(true);
  end();
  const owner = scene.onBeforeRender = vi.fn();
  release();
  release();
  expect(scene.onBeforeRender).toBe(owner);
  expect(scene.onAfterRender).toBe(Scene.prototype.onAfterRender);
  expect(cullScenery(ctx)).toBeUndefined();
  expect(disposed).not.toHaveBeenCalled();
});

test('rejects opposite arena banks only if all instances miss the current view', () => {
  const { ctx, camera, mesh, begin, end } = fixture([-5, 5], 'camera-platforms', 'Arena');
  const dispose = cullScenery(ctx);
  begin();
  expect(mesh.visible).toBe(false);
  end();
  camera.lookAt(-5, 0, -6);
  begin();
  expect(mesh.visible).toBe(true);
  end();
  dispose?.();
});

test('trims only an invisible suffix, preserving instance order and buffer versions across cuts', () => {
  const { ctx, mesh, camera, begin, end } = fixture([-5, 0, 6, 7], 'aisle-guides', 'Arena');
  mesh.computeBoundingSphere();
  const transforms = mesh.instanceMatrix.array.slice();
  const dispose = cullScenery(ctx)!;
  begin();
  expect(mesh.count).toBe(2);
  end();
  expect(mesh.count).toBe(4);
  camera.lookAt(7, 0, -6);
  begin();
  expect(mesh.count).toBe(4);
  end();
  camera.lookAt(-5, 0, -6);
  begin();
  expect(mesh.count).toBe(1);
  dispose();
  expect(mesh.count).toBe(4);
  expect(mesh.instanceMatrix.version).toBe(0);
  expect(mesh.instanceMatrix.array).toEqual(transforms);
});

test('does not let Three cache a partial bounding sphere during the first draw', () => {
  const { ctx, mesh, begin, end } = fixture([0, 10], 'aisle-guides', 'Arena');
  const dispose = cullScenery(ctx)!;
  begin();
  expect(mesh.count).toBe(2);
  mesh.computeBoundingSphere();
  end();
  begin();
  expect(mesh.count).toBe(1);
  end();
  dispose();
});

test('does not trim variance shadow receivers, custom shaders or owners with render hooks', () => {
  const { ctx, mesh, begin, end } = fixture([8]);
  const dispose = cullScenery(ctx)!;
  mesh.receiveShadow = true;
  ctx.renderer.shadowMap.type = VSMShadowMap;
  begin();
  expect(mesh.visible).toBe(true);
  end();
  ctx.renderer.shadowMap.enabled = false;
  mesh.material.onBeforeCompile = vi.fn();
  begin();
  expect(mesh.visible).toBe(true);
  end();
  mesh.material.onBeforeCompile = MeshStandardMaterial.prototype.onBeforeCompile;
  mesh.onAfterRender = vi.fn();
  begin();
  expect(mesh.visible).toBe(true);
  end();
  dispose();
});

test('bound presenter releases interrupted draws and can resume, detach and rebind', () => {
  const { ctx, mesh, begin, end, scene } = fixture([8]);
  const monitor = createModule(ctx);
  const frame = () => monitor.frame!({ tick: 0, phase: 'ready' } as Snapshot, 0, 0);
  const port = { configure: vi.fn() };
  const unbound = () => {
    expect(mesh.visible).toBe(true);
    expect(Object.hasOwn(scene, 'onBeforeRender')).toBe(false);
    expect(Object.hasOwn(scene, 'onAfterRender')).toBe(false);
  };
  frame();
  unbound();
  monitor.bindPresentation(port);
  frame();
  begin();
  expect(mesh.visible).toBe(false);
  ctx.canvas.dispatchEvent(new Event('webglcontextlost'));
  unbound();
  ctx.canvas.dispatchEvent(new Event('webglcontextrestored'));
  frame();
  begin();
  expect(mesh.visible).toBe(false);
  end();
  monitor.bindPresentation(null);
  unbound();
  monitor.bindPresentation(port);
  frame();
  begin();
  expect(mesh.visible).toBe(false);
  monitor.dispose!();
  unbound();
});

test('reuses a fixed view but rechecks a changed lens or parent before the next draw', () => {
  const { ctx, mesh, rig, camera, begin, end } = fixture([5], 'section-plates', 'Arena');
  const probe = vi.spyOn(Frustum.prototype, 'intersectsBox');
  const dispose = cullScenery(ctx)!;
  try {
    begin();
    expect(mesh.visible).toBe(false);
    end();
    begin();
    expect(mesh.visible).toBe(false);
    end();
    expect(probe).toHaveBeenCalledTimes(1);
    camera.fov = 95;
    camera.updateProjectionMatrix();
    begin();
    expect(mesh.visible).toBe(true);
    end();
    rig.position.x = 10;
    begin();
    expect(mesh.visible).toBe(false);
    end();
    expect(probe).toHaveBeenCalledTimes(3);
  } finally {
    dispose();
    probe.mockRestore();
  }
});

test('restores only the field it changed and yields to a subsequent count edit', () => {
  const { ctx, mesh, camera, begin, end } = fixture([0, 10], 'section-plates', 'Arena');
  mesh.computeBoundingSphere();
  const dispose = cullScenery(ctx)!;
  begin();
  expect(mesh.count).toBe(1);
  mesh.visible = false;
  end();
  expect(mesh.visible).toBe(false);
  mesh.visible = true;
  camera.lookAt(-10, 0, -6);
  begin();
  expect(mesh.visible).toBe(false);
  mesh.count = 0;
  end();
  expect(mesh.count).toBe(0);
  dispose();
});

test('leaves the arena visibility banks, dynamic transforms and unrelated scene objects alone', () => {
  const bank = fixture(new Array(128).fill(8), 'aisle-guides', 'Arena');
  const dynamic = fixture([8]);
  dynamic.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  expect(cullScenery(bank.ctx)).toBeUndefined();
  expect(cullScenery(dynamic.ctx)).toBeUndefined();
  expect(cullScenery(fixture([8], 'Lighting truss', 'Other rig').ctx)).toBeUndefined();
  expect(cullScenery(fixture([8], 'net-threads', 'Arena').ctx)).toBeUndefined();
});

test('keeps a rail crossing the picture even when its centre misses the cropped lens', () => {
  const { ctx, mesh, camera, rig, begin, end } = fixture([6, 12], 'surrounds', 'Arena');
  // The rail extends from x=0 to x=12, while the clipped-out second piece
  // sits entirely to the right. Test a camera crop and a non-uniform parent.
  mesh.setMatrixAt(0, new Matrix4().makeScale(12, .1, .1).setPosition(6, 0, -6));
  mesh.computeBoundingSphere();
  camera.setViewOffset(1200, 600, 600, 0, 600, 600);
  rig.scale.set(2, .5, 1);
  const dispose = cullScenery(ctx)!;
  begin();
  expect(mesh.visible).toBe(true);
  expect(mesh.count).toBe(1);
  end();
  rig.position.x = 10;
  begin();
  expect(mesh.visible).toBe(false);
  end();
  dispose();
});
