import { PerspectiveCamera, type Mesh, type ShaderMaterial } from 'three';
import { expect, it } from 'vitest';
import { fixture } from './fixture';

it('uses relative movement in tracking shots and recomputes a repeated sample', () => {
  const camera = new PerspectiveCamera(25, 1.5, 0.01, 50);
  const { scene, position, velocity, fx, render } = fixture(undefined, camera, { height: 320 } as HTMLCanvasElement);
  const shutter = scene.getObjectByName('vfx.ballExposure')!;
  velocity.x = 6;
  camera.position.set(0, 1, 0.48);
  render(0);
  expect(shutter.visible).toBe(true);
  camera.position.x = position.x = 0.05;
  render(2);
  expect(shutter.visible).toBe(false);
  render(2);
  expect(shutter.visible).toBe(false);
  velocity.x = 18;
  render(2);
  expect(shutter.visible).toBe(true);
  const travel = (shutter as Mesh<never, ShaderMaterial>).material.uniforms.travel.value;
  expect(travel.z).toBeCloseTo(0, 6);
  expect(travel.x).toBeCloseTo(12 / 800, 6);
  fx.dispose!();
});

it('does not treat changed clipping planes as speed', () => {
  const camera = new PerspectiveCamera(25, 1.5, 0.01, 50);
  const { scene, position, velocity, fx, render } = fixture(undefined, camera, { height: 320 } as HTMLCanvasElement);
  const shutter = scene.getObjectByName('vfx.ballExposure')!;
  velocity.x = 6;
  camera.position.set(0, 1, 0.48);
  render(0);
  position.x = 0.05;
  camera.near = 0.12;
  camera.far = 500;
  camera.updateProjectionMatrix();
  render(2);
  expect(shutter.visible).toBe(true);
  const travel = (shutter as Mesh<never, ShaderMaterial>).material.uniforms.travel.value;
  expect(travel.z).toBeCloseTo(0, 6);
  expect(travel.x).toBeCloseTo(6 / 800, 6);
  fx.dispose!();
});

it('discards reframing motion on resize without resetting the rally', () => {
  const camera = new PerspectiveCamera(25, 1.5, 0.01, 50);
  const { scene, position, velocity, fx, render } = fixture(undefined, camera, { height: 320 } as HTMLCanvasElement);
  const shutter = scene.getObjectByName('vfx.ballExposure') as Mesh<never, ShaderMaterial>;
  camera.position.set(0, 1, 0.48);
  position.x = 0.05;
  velocity.x = 0;
  render(0);
  camera.aspect = 0.5;
  camera.updateProjectionMatrix();
  fx.resize!(320, 640, 1);
  render(2);
  expect(shutter.visible).toBe(false);
  velocity.x = 6;
  camera.aspect = 1.5;
  camera.updateProjectionMatrix();
  render(4);
  expect(shutter.material.uniforms.travel.value.x).toBeCloseTo(6 / 800, 6);
  fx.dispose!();
});

it('rejects lens and sensor jumps while preserving a controlled zoom', () => {
  const camera = new PerspectiveCamera(42, 1.5, 0.01, 50);
  const { scene, position, velocity, fx, render } = fixture(undefined, camera, { height: 320 } as HTMLCanvasElement);
  const shutter = scene.getObjectByName('vfx.ballExposure') as Mesh<never, ShaderMaterial>;
  camera.position.set(0, 1, 0.48);
  position.x = 0.05;
  velocity.x = 0;
  render(0);
  camera.fov = 25;
  camera.updateProjectionMatrix();
  render(2);
  expect(shutter.visible).toBe(false);
  const scale = camera.projectionMatrix.elements[5];
  position.x = 0.10;
  camera.fov += 0.2;
  camera.updateProjectionMatrix();
  velocity.x = 6;
  render(4);
  const expected = (0.10 - (0.10 - 6 / 120) * scale / camera.projectionMatrix.elements[5]) * 120;
  expect(shutter.material.uniforms.travel.value.x).toBeCloseTo(expected / 800, 7);
  velocity.x = 0;
  camera.setViewOffset(960, 640, 240, 0, 480, 320);
  render(6);
  expect(shutter.visible).toBe(false);
  fx.dispose!();
});

it('tracks across a slower cadence but drops stale and discontinuous samples', () => {
  const camera = new PerspectiveCamera(25, 1.5, 0.01, 50);
  const { scene, position, velocity, fx, render } = fixture(undefined, camera, { height: 320 } as HTMLCanvasElement);
  const shutter = scene.getObjectByName('vfx.ballExposure') as Mesh<never, ShaderMaterial>;
  velocity.x = 6;
  camera.position.set(0, 1, 0.48);
  let tick = 0;
  render(tick);
  for (const ticks of [2, 4, 8, 10, 12, 15, 16, 24]) {
    tick += ticks;
    camera.position.x = position.x = tick / 240 * velocity.x;
    render(tick);
    expect(shutter.visible).toBe(false);
  }
  // The same translation across a long stall should use just ball speed.
  tick += 25;
  camera.position.x = position.x = tick / 240 * velocity.x;
  render(tick);
  expect(shutter.visible).toBe(true);
  expect(shutter.material.uniforms.travel.value.x).toBeCloseTo(6 / 800, 6);
  velocity.x = 0;
  camera.position.x += 0.2;
  render(tick + 2);
  expect(shutter.visible).toBe(false);
  fx.dispose!();
});

it('brings up shutter coverage continuously at the slow-motion threshold', () => {
  const camera = new PerspectiveCamera(25, 16 / 9, 0.01, 30);
  camera.position.set(0, 1, 0.48);
  const { scene, velocity, fx, render } = fixture(undefined, camera, { height: 360 } as HTMLCanvasElement);
  const mesh = scene.getObjectByName('vfx.ballExposure') as Mesh<never, ShaderMaterial>;
  const strength = () => mesh.visible ? mesh.material.uniforms.response.value : 0;
  velocity.x = 9.6;
  for (const [rate, expected] of [[0.2499, 0], [0.2501, 0], [0.3125, 0.5], [0.375, 1]]) {
    fx.replay(rate);
    render(1);
    expect(strength()).toBeCloseTo(expected, 5);
  }
  fx.dispose!();
});

it('limits exposure at the finite tabletop without inventing a bounce', () => {
  const { scene, position, velocity, fx, render } = fixture();
  const mesh = scene.getObjectByName('vfx.ballExposure') as Mesh<never, ShaderMaterial>;
  const shutter = mesh.material.uniforms.shutter.value;
  position.y = 0.7805;
  velocity.x = 8;
  velocity.y = -8;
  render(1);
  expect(shutter.x).toBe(-0.5);
  expect(shutter.y).toBeCloseTo(0.05, 6);
  velocity.y = 8;
  render(2);
  expect(shutter.x).toBeCloseTo(-0.05, 6);
  expect(shutter.y).toBe(0.5);
  position.x = 0.9;
  render(3);
  expect(shutter.toArray()).toEqual([-0.5, 0.5]);
  position.x = 0;
  position.z = -1.4;
  render(4);
  expect(shutter.toArray()).toEqual([-0.5, 0.5]);
  expect(position.y).toBe(0.7805);
  expect(velocity.y).toBe(8);
  fx.dispose!();
});

it('keeps a slow transverse shot clear as its axial component changes', () => {
  const camera = new PerspectiveCamera(25, 16 / 9, 0.01, 30);
  camera.position.set(0, 1, 0.48);
  const { scene, position, velocity, fx, render } = fixture(undefined, camera, { height: 360 } as HTMLCanvasElement);
  const mesh = scene.getObjectByName('vfx.ballExposure')!;
  velocity.x = 2;
  for (const z of [0, 4, 8, -8, 16]) {
    velocity.z = z;
    render(1);
    expect(mesh.visible).toBe(false);
  }
  position.x = 0.08;
  render(1);
  expect(mesh.visible).toBe(true);
  fx.dispose!();
});

it('clips at the net face and top tape while keeping a clear drive intact', () => {
  const { scene, position, velocity, fx, render } = fixture();
  const mesh = scene.getObjectByName('vfx.ballExposure') as Mesh<never, ShaderMaterial>;
  const shutter = mesh.material.uniforms.shutter.value;
  position.y = 0.88;
  velocity.x = 0;
  for (const side of [-1, 1]) {
    position.z = side * 0.0205;
    velocity.z = -side * 8;
    render(1);
    expect(shutter.x).toBe(-0.5);
    expect(shutter.y).toBeCloseTo(0.05, 6);
    velocity.z *= -1;
    render(2);
    expect(shutter.x).toBeCloseTo(-0.05, 6);
    expect(shutter.y).toBe(0.5);
  }
  // Top cord approached along a horizontal 12-16-20 mm triangle.
  position.y = 0.9125 + 0.012;
  position.z = 0.0165;
  velocity.z = -8;
  render(3);
  expect(shutter.y).toBeCloseTo(0.05, 6);
  position.y = 0.934;
  render(4);
  expect(shutter.toArray()).toEqual([-0.5, 0.5]);
  position.x = 0.95;
  position.y = 0.88;
  render(5);
  expect(shutter.toArray()).toEqual([-0.5, 0.5]);
  fx.dispose!();
});

it('bounds table-rim and corner grazing shots without clipping an underside pass', () => {
  const { scene, position, velocity, fx, render } = fixture();
  const mesh = scene.getObjectByName('vfx.ballExposure') as Mesh<never, ShaderMaterial>;
  const shutter = mesh.material.uniforms.shutter.value;
  velocity.x = velocity.z = 0;
  // 12 mm lateral clearance, 16 mm vertical clearance at impact.
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    for (const [dx, dz] of [[0.012, -0.1], [-0.1, 0.012], [0.0072, 0.0096]]) {
      position.x = x * (0.7625 + dx);
      position.z = z * (1.37 + dz);
      position.y = 0.7765;
      velocity.y = -8;
      render(1);
      expect(shutter.y).toBeCloseTo(0.05, 6);
      velocity.y = 8;
      render(2);
      expect(shutter.x).toBeCloseTo(-0.05, 6);
      position.y = 0.7435;
      render(3);
      expect(shutter.toArray()).toEqual([-0.5, 0.5]);
    }
  }
  fx.dispose!();
});

it('restricts a post-side graze while retaining a clear around-the-net drive', () => {
  const { scene, position, velocity, fx, render } = fixture();
  const mesh = scene.getObjectByName('vfx.ballExposure') as Mesh<never, ShaderMaterial>;
  const shutter = mesh.material.uniforms.shutter.value;
  velocity.x = 0;
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    for (const [dx, y] of [[0.012, 0.88], [0.0072, 0.9221], [0.0072, 0.7504]]) {
      position.x = x * (0.915 + dx);
      position.y = y;
      position.z = z * 0.0165;
      velocity.z = -z * 8;
      render(1);
      expect(shutter.y).toBeCloseTo(0.05, 6);
      velocity.z = z * 8;
      render(2);
      expect(shutter.x).toBeCloseTo(-0.05, 6);
      position.x = x * 0.936;
      render(3);
      expect(shutter.toArray()).toEqual([-0.5, 0.5]);
    }
  }
  fx.dispose!();
});

it('holds wide-shot coverage through the economy switch and caps extreme upscaling', () => {
  const camera = new PerspectiveCamera(21.416, 16 / 9, 0.04, 50);
  camera.position.set(0, 1, 13.3);
  const canvas = { height: 360 } as HTMLCanvasElement;
  const { scene, velocity, fx, render } = fixture(undefined, camera, canvas);
  const mesh = scene.getObjectByName('vfx.ballExposure') as Mesh<never, ShaderMaterial>;
  velocity.x = 5.35;
  fx.resize!(640, 360, 1);
  render(1);
  const full = mesh.material.uniforms.response.value;
  expect(full).toBeGreaterThan(0.5);
  expect(full).toBeLessThan(1);
  for (const height of [288, 234, 360]) {
    canvas.height = height;
    render(2);
    expect(mesh.visible).toBe(true);
    expect(mesh.material.uniforms.response.value).toBeCloseTo(full, 6);
  }
  canvas.height = 90;
  render(3);
  expect(mesh.visible).toBe(false);
  fx.dispose!();
});
