import { describe, expect, it } from 'vitest';
import { commandFor, gamepadReader, PlayerInput, shapeStick, type Action } from '../../src/controls';
import { HZ } from '../../src/contracts';

const rally = { phase: 'rally', server: 1 } as const;
function press(p: PlayerInput, action: Action, at = 0) {
  p.button('keyboard', action, action, true, at);
  return (end: number) => p.button('keyboard', action, action, false, end);
}
describe('player input through v1 commands', () => {
  it('keeps a sub-tick strike and snapshots placement before aim is released', () => {
    const p = new PlayerInput();
    const stop = press(p, 'deep');
    press(p, 'aimRight');
    press(p, 'loop')(2);
    stop(3);
    expect(p.sample(1).strike).toBeNull();
    const cmd = commandFor(p.sample(1000 / HZ), rally);
    expect(cmd).toMatchObject({ aimX: 0.88, aimZ: -0.88, swing: true, serve: false, spin: 0.82 });
    expect(commandFor(p.sample(2 * 1000 / HZ), rally).swing).toBe(false);
  });
  it('expires stale strikes and clears cancelled actions', () => {
    const p = new PlayerInput();
    press(p, 'drive')(10);
    expect(p.sample(86).strike).toBeNull();
    const end = press(p, 'push', 100);
    p.cancel();
    end(200);
    expect(p.sample(200).strike).toBeNull();
  });
  it('charges without firing and lets a newer choice replace the backswing', () => {
    const p = new PlayerInput();
    const old = press(p, 'block');
    const end = press(p, 'smash', 40);
    old(50);
    expect(p.sample(410)).toMatchObject({ preparing: 'smash', charge: 1, strike: null });
    end(500);
    expect(commandFor(p.sample(503), rally)).toMatchObject({ power: 1, swing: true });
  });
  it('limits service to the near server at ready, with full manual spin', () => {
    const p = new PlayerInput();
    press(p, 'backspin');
    press(p, 'serve')(180);
    const intent = p.sample(180);
    expect(commandFor(intent, { phase: 'ready', server: 0 })).toMatchObject({ spin: -1, serve: true, swing: false });
    expect(commandFor(intent, { phase: 'ready', server: 1 }).serve).toBe(false);
    expect(commandFor(intent, rally)).toMatchObject({ swing: false, serve: false });
  });
  it('supports single press shots without repeating, and precision aim', () => {
    const p = new PlayerInput({ trigger: 'press', tapPower: 0.75 });
    press(p, 'precision');
    press(p, 'aimLeft');
    const up = press(p, 'drive');
    expect(p.sample(0).strike).toMatchObject({ aim: { x: -0.44 }, power: 0.75 });
    press(p, 'drive', 1);
    up(3);
    expect(p.sample(4).strike).toBeNull();
  });
  it('uses a radial dead zone, bounded diagonal speed and correct world axes', () => {
    expect(shapeStick(0.08, -0.08)).toEqual({ x: 0, y: 0 });
    const p = new PlayerInput();
    press(p, 'forward');
    press(p, 'left');
    const { moveX, moveZ } = commandFor(p.sample(0), rally);
    expect(moveX).toBeLessThan(0);
    expect(moveZ).toBeLessThan(0);
    expect(Math.hypot(moveX, moveZ)).toBeCloseTo(1);
  });
});

function controller(down: boolean) {
  return { id: 'pad', index: 0, connected: true, mapping: 'standard' as const,
    axes: [1, 0, 0, -1], buttons: [{ pressed: down, value: +down, touched: down }] };
}
it('ignores already held buttons at connection and cancels on disconnect', () => {
  const p = new PlayerInput();
  const pad = gamepadReader(p);
  pad.poll([null, controller(true)], 0);
  pad.poll([controller(false)], 20);
  expect(p.sample(20).strike).toBeNull();
  pad.poll([controller(true)], 30);
  pad.poll([controller(false)], 80);
  expect(commandFor(p.sample(82), rally)).toMatchObject({ swing: true, aimZ: -0.88, moveX: 1 });
  pad.poll([controller(true)], 100);
  pad.poll([], 140);
  expect(p.sample(141)).toMatchObject({ strike: null, preparing: null, move: { x: 0, y: 0 } });
});

it('allows all four corner placements from circular sticks at equal movement speed', () => {
  const p = new PlayerInput();
  for (const x of [-Math.SQRT1_2, Math.SQRT1_2]) {
    for (const y of [-Math.SQRT1_2, Math.SQRT1_2]) {
      p.analog('gamepad', { x, y }, { x, y });
      const intent = p.sample(0);
      expect(Math.hypot(intent.move.x, intent.move.y)).toBeCloseTo(1);
      expect(intent.aim.x).toBeCloseTo(Math.sign(x) * 0.88);
      expect(intent.aim.y).toBeCloseTo(Math.sign(y) * 0.88);
    }
  }
});

it('drops illegal preparation and strike power while retaining valid movement', () => {
  const p = new PlayerInput();
  press(p, 'left');
  const end = press(p, 'serve');
  expect(commandFor(p.sample(90), rally)).toMatchObject({ power: 0, moveX: -1 });
  end(91);
  expect(commandFor(p.sample(92), rally)).toMatchObject({ power: 0, serve: false, moveX: -1 });
});

it('isolates sampled vectors from callers and live device objects', () => {
  const p = new PlayerInput();
  const raw = { x: 1, y: 0 };
  p.analog('touch', raw, raw);
  const intent = p.sample(1);
  intent.move.x = 0;
  intent.aim.x = 0;
  expect(p.sample(2)).toMatchObject({ move: { x: 1 }, aim: { x: 0.88 } });
  raw.x = -1;
  p.analog('touch', raw, raw);
  expect(p.sample(3)).toMatchObject({ move: { x: -1 }, aim: { x: -0.88 } });
  p.cancel('touch');
  expect(p.sample(4)).toMatchObject({ move: { x: 0 }, aim: { x: 0 } });
});

it('adjusts effort by depth without changing spin, timing or charge ordering', () => {
  function stroke(action: Action | null, duration: number, depthPower = 0.25) {
    const p = new PlayerInput({ depthPower });
    if (action) press(p, action);
    const release = press(p, 'loop');
    const preparing = commandFor(p.sample(duration), rally);
    release(duration);
    const command = commandFor(p.sample(duration), rally);
    expect(command.power).toBe(preparing.power);
    expect(command).toMatchObject({ spin: 0.82, swing: true });
    return command.power;
  }
  const neutral = stroke(null, 120);
  expect(stroke('short', 120)).toBeLessThan(neutral);
  expect(stroke('deep', 120)).toBeGreaterThan(neutral);
  expect(stroke('deep', 120, 0)).toBe(neutral);
  for (const action of ['short', 'deep'] as const) {
    expect(stroke(action, 360)).toBeGreaterThan(stroke(action, 120));
    expect(stroke(action, 360)).toBeLessThanOrEqual(0.8);
  }
});
