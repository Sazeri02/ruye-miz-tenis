import { eventTime } from '../../src/controls/eventTime';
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

it('keeps a diagonal when the two aim keys lift just before the shot', () => {
  const p = new PlayerInput();
  for (const key of ['drive', 'aimLeft', 'deep'] as const) p.button('keyboard', key, key, true, 0);
  p.button('keyboard', 'aimLeft', 'aimLeft', false, 180);
  p.button('keyboard', 'deep', 'deep', false, 186);
  p.button('keyboard', 'drive', 'drive', false, 190);
  const shot = p.sample(191);
  expect(shot.strike?.aim).toEqual({ x: -0.88, y: 0.88 });
  expect(shot.aim).toEqual({ x: 0, y: 0 });
  expect(p.sample(192).strike).toBeNull();
});

it('supports one-handed sequential aim, then clears the target after a single stroke', () => {
  const p = new PlayerInput({ trigger: 'press', aimHoldMs: 1000 });
  p.button('keyboard', 'Left', 'aimLeft', true, 0);
  p.button('keyboard', 'Left', 'aimLeft', false, 5);
  p.button('keyboard', 'K', 'loop', true, 760);
  expect(p.sample(761).strike?.aim.x).toBe(-0.88);
  p.button('keyboard', 'J', 'drive', true, 840);
  expect(p.sample(842).strike?.aim.x).toBe(0);
});

it('supports strict zero grace, expiry and deliberate direction changes', () => {
  for (const [grace, duration, reverse, expected] of [
    [0, 0, false, 0], [32, 33, false, 0], [32, 10, true, 0.88],
  ] as const) {
    const p = new PlayerInput({ aimHoldMs: grace, trigger: 'press' });
    p.button('keyboard', 'Left', 'aimLeft', true, 0);
    p.button('keyboard', 'Left', 'aimLeft', false, 5);
    if (reverse) p.button('keyboard', 'Right', 'aimRight', true, 6);
    p.button('keyboard', 'K', 'loop', true, 5 + duration);
    expect(p.sample(5 + duration).strike?.aim.x).toBe(expected);
  }
});

it('aborts a backswing or queued shot while allowing footwork', () => {
  for (const trigger of ['press', 'release'] as const) {
    const p = new PlayerInput({ trigger });
    p.button('keyboard', 'W', 'forward', true, 0);
    p.button('keyboard', 'K', 'loop', true, 1);
    p.button('keyboard', 'R', 'cancel', true, 10);
    p.button('keyboard', 'K', 'loop', false, 15);
    expect(p.sample(20)).toMatchObject({ preparing: null, strike: null, move: { y: 1 } });
  }
});

it('keeps a queued stationary toss without inflating its physical charge', () => {
  const p = new PlayerInput({ serveBufferMs: 400 });
  p.button('touch', 'serve', 'serve', true, 1, 545);
  p.button('touch', 'serve', 'serve', false, 3, 549);
  const strike = p.sample(563).strike;
  expect(strike).toMatchObject({ shot: 'serve', time: 3 });
  expect(strike?.power).toBeCloseTo(0.284);
  expect(p.metrics().lastAgeMs).toBe(560);
  expect(p.sample(564).strike).toBeNull();
});

it('bounds dispatch allowance and never applies it to rally shots or strict mode', () => {
  for (const [action, ttl, queued] of [
    ['serve', 400, 1001], ['serve', 0, 1], ['drive', 400, 80],
  ] as const) {
    const p = new PlayerInput({ trigger: 'press', serveBufferMs: ttl });
    p.button('keyboard', 'K', action, true, 10, 10 + queued);
    expect(p.sample(10 + queued).strike).toBeNull();
  }
});

it('drops pre-resume events even inside the queue allowance and accepts the next fresh pair', () => {
  const p = new PlayerInput({ serveBufferMs: 400 });
  p.resume(550);
  p.button('keyboard', 'Space', 'serve', true, 50, 600);
  p.button('keyboard', 'Space', 'serve', false, 60, 601);
  expect(p.sample(602).strike).toBeNull();
  p.button('keyboard', 'Space', 'serve', true, 610, 620);
  p.button('keyboard', 'Space', 'serve', false, 645, 655);
  expect(p.sample(660).strike?.shot).toBe('serve');
});

it.each(['press', 'release'] as const)('never lets an illegal edge erase a legal %s serve', trigger => {
  const p = new PlayerInput({ trigger });
  p.restrictShots(shot => shot === 'serve');
  p.button('keyboard', 'Space', 'serve', true, 10);
  p.button('gamepad', '2', 'loop', true, 12);
  p.button('gamepad', '2', 'loop', false, 14);
  p.button('keyboard', 'Space', 'serve', false, 20);
  p.restrictShots(shot => shot === 'serve');
  expect(p.sample(21).strike?.shot).toBe('serve');
  expect(p.sample(22).strike).toBeNull();
});

it('applies a spin modifier lifted during preparation only within the enabled grace', () => {
  for (const [hold, gap, expected] of [[32, 5, -1], [0, 0, 0], [32, 40, 0]]) {
    const p = new PlayerInput({ aimHoldMs: hold });
    p.button('keyboard', 'Space', 'serve', true, 0);
    p.button('keyboard', 'Q', 'backspin', true, 10);
    p.button('keyboard', 'Q', 'backspin', false, 50);
    p.button('keyboard', 'Space', 'serve', false, 50 + gap);
    expect(p.sample(50 + gap).strike?.trim).toBe(expected);
  }
});

it('keeps precision on every permutation of releasing a four-key service chord', () => {
  type Key = 'precision' | 'aimLeft' | 'deep' | 'serve';
  const keys: Key[] = ['precision', 'aimLeft', 'deep', 'serve'];
  function orders(items: Key[]): Key[][] {
    return items.length ? items.flatMap(k => orders(items.filter(x => x !== k)).map(rest => [k, ...rest])) : [[]];
  }
  const targets = [];
  for (const order of orders(keys)) {
    const p = new PlayerInput();
    for (const key of keys) p.button('keyboard', key, key, true, 0);
    order.forEach((key, i) => p.button('keyboard', key, key, false, 90 + i));
    const strike = p.sample(100).strike!;
    if (strike.aim.x !== -0.44 || strike.aim.y !== 0.44) targets.push(order);
  }
  expect(targets).toEqual([]);
});

it('respects deliberate early precision release and a later change of aim', () => {
  for (const reverse of [false, true]) {
    const p = new PlayerInput();
    p.button('keyboard', 'P', 'precision', true, 0);
    p.button('keyboard', 'Space', 'serve', true, 0);
    p.button('keyboard', 'L', 'aimLeft', true, 0);
    p.button('keyboard', 'P', 'precision', false, 20);
    if (reverse) {
      p.button('keyboard', 'L', 'aimLeft', false, 21);
      p.button('keyboard', 'R', 'aimRight', true, 22);
    }
    p.button('keyboard', 'Space', 'serve', false, reverse ? 25 : 65);
    expect(p.sample(70).strike?.aim.x).toBe(reverse ? 0.88 : -0.88);
  }
});

it.each(['preparing', 'queued', 'cancelled'] as const)('discards stale pad presses during a newer %s stroke', phase => {
  const p = new PlayerInput();
  const pad = gamepadReader(p);
  pad.poll([event(1, false)], 1);
  p.button('keyboard', 'K', 'loop', true, 60);
  if (phase === 'queued') p.button('keyboard', 'K', 'loop', false, 62);
  if (phase === 'cancelled') p.button('keyboard', 'R', 'cancel', true, 62);
  pad.poll([event(40, true)], 70);
  if (phase === 'preparing') expect(p.sample(70).preparing).toBe('loop');
  p.button('keyboard', 'K', 'loop', false, 74);
  expect(p.sample(75).strike?.shot).toBe(phase === 'cancelled' ? undefined : 'loop');
  pad.poll([event(80, false)], 85);
  expect(p.sample(85).strike).toBeNull();
  pad.poll([event(90, true)], 91);
  pad.poll([event(100, false)], 102);
  expect(p.sample(105).strike?.shot).toBe('drive');
});

it('respects only cancellation at or after the start of a stroke', () => {
  const p = new PlayerInput();
  p.button('keyboard', 'K', 'loop', true, 50);
  p.button('gamepad', '11', 'cancel', true, 30);
  expect(p.sample(60).preparing).toBe('loop');
  p.button('gamepad', '11', 'cancel', false, 65);
  p.button('gamepad', '11', 'cancel', true, 70);
  expect(p.sample(80).preparing).toBeNull();
});

it.each([
  ['serve', 450, true], ['serve', 1001, false], ['drive', 450, false], ['drive', 76, false],
] as const)('applies the same %s dispatch budget to a gamepad sampled %d ms late', (shot, delay, allowed) => {
  const p = new PlayerInput({ serveBufferMs: 400 });
  const pad = gamepadReader(p, { 0: shot });
  pad.poll([event(1, false)], 1);
  pad.poll([event(10, true)], 15);
  pad.poll([event(100, false)], 100 + delay);
  const strike = p.sample(100 + delay).strike;
  expect(!!strike).toBe(allowed);
  if (allowed) {
    expect(strike?.time).toBe(100);
    expect(strike?.power).toBeCloseTo(0.46);
    expect(p.metrics().lastAgeMs).toBe(delay);
  }
  expect(p.sample(101 + delay).strike).toBeNull();
});

it('reports physical-to-handler and handler-to-poll delays on expired strokes too', () => {
  const p = new PlayerInput({ trigger: 'press' });
  expect(p.timing()).toBeNull();
  p.button('touch', 'J', 'drive', true, 10, 541);
  expect(p.sample(542).strike).toBeNull();
  const timing = p.timing()!;
  expect(timing).toEqual({ source: 'touch', shot: 'drive', outcome: 'expired',
    dispatchMs: 531, pollMs: 1, budgetMs: 75 });
  Object.assign(timing, { outcome: 'delivered' });
  p.sample(600);
  expect(p.timing()?.outcome).toBe('expired');
  p.button('keyboard', 'K', 'loop', true, 630, 634);
  expect(p.sample(641).strike?.shot).toBe('loop');
  expect(p.timing()).toEqual({ source: 'keyboard', shot: 'loop', outcome: 'delivered',
    dispatchMs: 4, pollMs: 7, budgetMs: 75 });
});

it('reports only the bounded dispatch allowance in a late serve budget', () => {
  const p = new PlayerInput({ trigger: 'press', serveBufferMs: 400 });
  p.button('gamepad', '5', 'serve', true, 10, 840);
  p.sample(880);
  expect(p.timing()).toMatchObject({ outcome: 'delivered', dispatchMs: 830, pollMs: 40, budgetMs: 1000 });
});

it('retains age across epoch and relative clocks without refreshing stale releases', () => {
  const clock = { now: () => 800, timeOrigin: 1_700_000_000_000.2 };
  for (const origin of [0, clock.timeOrigin]) {
    const p = new PlayerInput({ trigger: 'press' });
    p.button('touch', 'K', 'loop', true, eventTime(origin + 724, clock), 800);
    expect(p.sample(800).strike).toBeNull();
    expect(p.timing()?.dispatchMs).toBeCloseTo(76);
    p.button('keyboard', 'J', 'drive', true, eventTime(origin + 725, clock), 800);
    expect(p.sample(800).strike?.shot).toBe('drive');
  }
});

it('rejects future and malformed times without suppressing the next fresh stroke', () => {
  const clock = { now: () => 800, timeOrigin: 1_700_000_000_000 };
  for (const stamp of [801, -1, Infinity, NaN, clock.timeOrigin + 801, clock.timeOrigin - 1]) {
    const p = new PlayerInput({ trigger: 'press' });
    p.button('keyboard', 'K', 'loop', true, eventTime(stamp, clock), 800);
    expect(p.sample(800).strike).toBeNull();
    p.button('keyboard', 'K', 'loop', true, eventTime(800, clock), 800);
    expect(p.sample(800).strike?.shot).toBe('loop');
  }
});
