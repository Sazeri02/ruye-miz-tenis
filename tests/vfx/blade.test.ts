import { Quaternion, Vector2, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { bladeClipper } from '../../src/vfx/blade';
import { fixture } from './fixture';

function sample(x: number, y: number, z: number, vz: number, angle = 0) {
  const { state, fx } = fixture();
  const rotation = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), angle);
  const paddle = new Vector3(.2, 1.1, 1.5);
  state.players[0] = { ...state.players[0], paddle, rotation };
  const position = new Vector3(x, y, z).applyQuaternion(rotation).add(paddle);
  const velocity = new Vector3(0, 0, vz).applyQuaternion(rotation);
  const interval = new Vector2(-.5, .5);
  bladeClipper()(interval, { position, velocity }, .001, state.players);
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
    clip(interval, ball, .001, state.players, time);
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
