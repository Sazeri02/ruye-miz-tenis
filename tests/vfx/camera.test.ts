import { PerspectiveCamera } from 'three';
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
  fx.dispose!();
});
