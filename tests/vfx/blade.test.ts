import { createLoop } from '../../src/app/loop';
import type { Mesh, ShaderMaterial } from 'three';
import { Quaternion, Vector2, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { bladeClipper } from '../../src/vfx/blade';
import { createExposure } from '../../src/vfx/exposure';
import { fixture } from './fixture';

function sample(x: number, y: number, z: number, vz: number, angle = 0) {
  const { state, fx } = fixture();
  const rotation = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), angle);
  const paddle = new Vector3(.2, 1.1, 1.5);
  state.players[0] = { ...state.players[0], paddle, rotation };
  const position = new Vector3(x, y, z).applyQuaternion(rotation).add(paddle);
  const velocity = new Vector3(0, 0, vz).applyQuaternion(rotation);
  const interval = new Vector2(-.5, .5);
  const clip = bladeClipper();
  clip.record(state.players);
  clip.clip(interval, { position, velocity }, .001, state.players);
  fx.dispose!();
  return interval;
}

it('clips on either face of a rotated paddle and leaves misses unchanged', () => {
  for (const theta of [0, Math.PI / 3, Math.PI, -1.9]) {
    for (const side of [-1, 1]) {
      const approach = sample(.02, .01, .028 * side, -15 * side, theta);
      expect(approach.x).toBe(-.5);
      expect(approach.y).toBeCloseTo(2 / 15);
      const departure = sample(.02, .01, .028 * side, 15 * side, theta);
      expect(departure.x).toBeCloseTo(-2 / 15);
      expect(departure.y).toBe(.5);
    }
    expect(sample(0, 0, .04, -15, theta).toArray()).toEqual([-.5, .5]);
    expect(sample(.1, 0, .029, -15, theta).toArray()).toEqual([-.5, .5]);
  }
});

it('clips near the rounded blade rim and preserves misses around the corners', () => {
  // Impact is slightly later on a rim than on the full rubber surface.
  for (const theta of [0, .52, -1.3, 2.61]) {
    for (const side of [-1, 1]) {
      const x = .084 * side, dist = .024 - .006 - Math.sqrt(.02 ** 2 - .009 ** 2);
      expect(sample(x, 0, .024, -15, theta).y).toBeCloseTo(dist / .015, 6);
      expect(sample(0, .088 * side, .024, 15, theta).x).toBeCloseTo(-dist / .015, 6);
      expect(sample(.071, .077, .026, -15, theta).toArray()).toEqual([-.5, .5]);
    }
  }
});

it('keeps short exposure consistent through closing strokes and resets', () => {
  const { state, fx } = fixture();
  const clip = bladeClipper();
  const blade = state.players[0].paddle;
  const ball = { position: { x: 0, y: 1, z: 1.83 }, velocity: { x: 0, y: 0, z: -5 } };
  function limit(z: number, time: number) {
    blade.z = z;
    const interval = new Vector2(-.5, .5);
    clip.record(state.players, time);
    clip.clip(interval, ball, .001, state.players);
    return interval.y;
  }
  expect(limit(1.78, 0)).toBe(.5);
  expect(limit(1.80, .004)).toBeCloseTo(.4);
  expect(limit(1.80, .004)).toBeCloseTo(.4);
  clip.reset();
  expect(limit(1.80, .004)).toBe(.5);
  expect(limit(1.78, .008)).toBe(.5);
  expect(limit(1.80, .009)).toBe(.5);
  expect(limit(1.78, .010)).toBe(.5);
  expect(limit(1.80, 1)).toBe(.5);
  fx.dispose!();
});

it('keeps the closing speed through a culled slow-motion sample', () => {
  const { state, fx } = fixture();
  const shutter = createExposure();
  const blade = state.players[0].paddle;
  const ball = { position: { x: 0, y: 1, z: 1.83 }, velocity: { x: 0, y: 0, z: -5 } };
  const interval = shutter.mesh.material.uniforms.shutter.value as Vector2;
  blade.z = 1.78;
  shutter.update(ball, .15, undefined, 0, 0, state.players);
  expect(shutter.mesh.visible).toBe(false);
  blade.z = 1.8;
  shutter.update(ball, 1, undefined, 0, .004, state.players);
  expect(shutter.mesh.visible).toBe(true);
  expect(interval.y).toBeCloseTo(.32);
  shutter.reset();
  shutter.update(ball, 1, undefined, 0, .004, state.players);
  expect(interval.y).toBe(.5);
  shutter.dispose();
  fx.dispose!();
});

it('samples the last native interval when a host frame advances sixteen ticks', () => {
  function atStride(stride: number) {
    const { scene, fx, state, position, velocity } = fixture();
    Object.assign(position, { z: 1.83 });
    Object.assign(velocity, { x: 0, z: -5 });
    function pose(tick: number) {
      const frame = structuredClone(state);
      frame.tick = tick;
      frame.players[0].paddle.z = 1.8 + (tick - 16) * 5 / 240;
      frame.players[1].paddle = { x: 0, y: 1, z: -1.8 };
      return frame;
    }
    let tick = 0;
    const loop = createLoop({
      reset: () => pose(0),
      step: () => ({ state: pose(++tick), events: [] }),
    }, [fx], 0);
    for (let i = 0; i <= 16; i += stride) loop.advance(i * 1000 / 240);
    expect(tick).toBe(16);
    const mesh = scene.getObjectByName('vfx.ballExposure') as Mesh<never, ShaderMaterial>;
    const limit = mesh.material.uniforms.shutter.value.y;
    fx.dispose!();
    return limit;
  }
  for (const stride of [1, 2, 4, 8, 16]) expect(atStride(stride)).toBeCloseTo(.32);
});
