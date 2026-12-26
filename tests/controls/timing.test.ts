import { expect, it } from 'vitest';
import { gamepadReader, PlayerInput } from '../../src/controls';
import { HZ } from '../../src/contracts';

const event = (timestamp: number, down: boolean) => ({
  index: 0, mapping: 'standard' as const, id: 'device', timestamp, connected: true, axes: [],
  buttons: [{ pressed: down, touched: down, value: Number(down) }],
});

it('uses fresh gamepad readings for charge despite irregular poll intervals', () => {
  const p = new PlayerInput();
  const pad = gamepadReader(p);
  pad.poll([event(1, false)], 1);
  pad.poll([event(5, true)], 20);
  pad.poll([event(185, false)], 240);
  const strike = p.sample(240).strike!;
  expect(strike.power).toBeCloseTo(0.64);
  expect(strike.time).toBe(185);
});
it('expires delayed controller releases just like keyboard and touch', () => {
  const p = new PlayerInput();
  const pad = gamepadReader(p);
  pad.poll([event(1, false)], 1);
  pad.poll([event(10, true)], 12);
  pad.poll([event(20, false)], 190);
  expect(p.sample(190).strike).toBeNull();
});
it('falls back safely when hardware time is absent, stale, repeated or from another timebase', () => {
  for (const stamp of [0, 1, NaN, Infinity, 5e12]) {
    const p = new PlayerInput();
    const pad = gamepadReader(p);
    pad.poll([event(stamp, false)], 20);
    pad.poll([event(stamp, true)], 60);
    pad.poll([event(stamp, false)], 240);
    expect(p.sample(240).strike?.power).toBeCloseTo(0.64);
  }
});

it('delivers every valid release once on the first available step across varied cadences', () => {
  for (const hz of [30, 60, 90, 120, 144, HZ]) {
    const p = new PlayerInput();
    const frame = 1000 / hz;
    let delivered = 0;
    for (let i = 0; i < 500; i++) {
      const at = (i + 1) * 100;
      const poll = at + ((i * 73) % 500) / 500 * frame;
      p.button('keyboard', 'KeyK', 'loop', true, at - 2);
      p.button('keyboard', 'KeyK', 'loop', false, at);
      if (p.sample(poll).strike) delivered++;
      if (p.sample(poll + frame).strike) throw new Error('duplicate strike');
    }
    expect(delivered).toBe(500);
  }
});

it('preserves the newest release across delayed sources and reports event age', () => {
  const p = new PlayerInput({ trigger: 'press' });
  const pad = gamepadReader(p);
  pad.poll([event(1, false)], 1);
  p.button('keyboard', 'KeyK', 'loop', true, 75);
  pad.poll([event(40, true)], 85);
  expect(p.sample(87).strike?.shot).toBe('loop');
  p.button('touch', 'push', 'push', true, 100);
  p.sample(200);
  expect(p.metrics()).toEqual({
    delivered: 1, expired: 1, superseded: 1, lastAgeMs: 12, maxAgeMs: 12,
  });
});

it.each([
  ['serve', 111.4, true],
  ['serve', 250, true],
  ['serve', 251, false],
  ['drive', 75, true],
  ['drive', 76, false],
  ['drive', 111.4, false],
] as const)('limits %s buffering at %d ms to the correct context', (shot, age, expected) => {
  const p = new PlayerInput();
  p.button('keyboard', 'stroke', shot, true, 0);
  p.button('keyboard', 'stroke', shot, false, 100);
  expect(Boolean(p.sample(100 + age).strike)).toBe(expected);
  expect(p.sample(101 + age).strike).toBeNull();
});

it('never replays a pending serve after a phase change or focus loss', () => {
  for (const mode of ['focus', 'phase']) {
    const p = new PlayerInput({ trigger: 'press' });
    p.button('keyboard', 'Space', 'serve', true, 0);
    if (mode === 'focus') p.cancel();
    else p.restrictShots(shot => shot !== 'serve');
    expect(p.sample(111.4).strike).toBeNull();
  }
});
