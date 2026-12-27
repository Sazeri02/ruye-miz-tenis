import { expect, it } from 'vitest';
import { shapeStick } from '../../src/controls/input';
import { movement, placement, shotAxis } from '../../src/controls/touchAxes';

const pad = { left: 4, top: 480, width: 80, height: 80 };
const point = (x: number, y: number) => ({ clientX: 44 + x * 40, clientY: 520 - y * 40 });

it('preserves the neutral zone and fine movement through half travel', () => {
  for (const [x, y] of [[0, 0], [0.1, 0], [-0.25, 0.25], [0.3, -0.4], [0, 0.5]]) {
    const raw = movement(point(x, y), pad);
    const actual = shapeStick(raw.x, raw.y);
    const expected = shapeStick(x, y);
    expect(actual.x).toBeCloseTo(expected.x, 12);
    expect(actual.y).toBeCloseTo(expected.y, 12);
  }
});

it('reaches full speed at the ticks without diagonal gain or direction changes', () => {
  for (const [x, y] of [[1, 0], [0, -1], [-0.6, 0.8], [0.8, -0.6]]) {
    let last = 0;
    for (const radius of [0.5, 0.55, 0.65, 0.75, 0.8, 1, 2]) {
      const raw = movement(point(x * radius, y * radius), pad);
      const command = shapeStick(raw.x, raw.y);
      const speed = Math.hypot(command.x, command.y);
      expect(command.x * y - command.y * x).toBeCloseTo(0, 12);
      expect(speed).toBeGreaterThanOrEqual(last - 1e-12);
      if (radius >= 0.8) expect(speed).toBeCloseTo(1, 12);
      else expect(speed).toBeLessThan(1);
      last = speed;
    }
  }
});

it('uses each dimension of Place independently and clips captured drags to its edges', () => {
  const rect = { left: 176, top: 180, width: 140, height: 44 };
  expect(placement({ clientX: 246, clientY: 202 }, rect)).toEqual({ x: 0, y: 0 });
  expect(placement({ clientX: 141, clientY: 191 }, rect)).toEqual({ x: -1, y: 0.5 });
  expect(placement({ clientX: 318, clientY: 246 }, rect)).toEqual({ x: 1, y: -1 });
});

it('permits full outward placement from either side without amplifying inward travel', () => {
  for (const room of [8, 10, 12, 14, 24, 60]) {
    expect(shotAxis(room - 2, 320 - room, 320, 40)).toBe(1);
    expect(shotAxis(2 - room, room, 320, 40)).toBe(-1);
    expect(shotAxis(10, room, 320, 40)).toBe(0.25);
    expect(shotAxis(-10, 320 - room, 320, 40)).toBe(-0.25);
  }
  expect(shotAxis(1, 316, 320, 40)).toBeCloseTo(1 / 6);
  expect(shotAxis(6, 296, 320, 40)).toBeCloseTo(1 / 3);
});
