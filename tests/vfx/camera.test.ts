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
