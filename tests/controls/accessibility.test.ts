import { expect, it } from 'vitest';
import { controlOptions, PlayerInput } from '../../src/controls';

it('accepts explicit tap and left-hand links without losing the host service deadline', () => {
  const opt = controlOptions('?controlHand=left&controlMode=tap', { tuning: { serveBufferMs: 400 } });
  expect(opt.leftHanded).toBe(true);
  expect(new PlayerInput(opt.tuning).tuning).toMatchObject({
    trigger: 'press', aimHoldMs: 1000, serveBufferMs: 400, bufferMs: 75,
  });
});

it('respects explicit host options and ignores unrelated or unrecognized query fields', () => {
  const overrides = { leftHanded: false, tuning: { trigger: 'release', aimHoldMs: 0 } } as const;
  expect(controlOptions('?controlMode=tap&controlHand=left', overrides)).toEqual(overrides);
  const opt = controlOptions('?camera=player&controlMode=unknown&controlHand=invalid&chargeMs=1');
  expect(opt.leftHanded).toBe(false);
  expect(new PlayerInput(opt.tuning).tuning).toMatchObject({ trigger: 'release', chargeMs: 360, aimHoldMs: 32 });
});

it('keeps the existing programmatic trigger mode independent from the tap link', () => {
  const options = controlOptions('', { tuning: { trigger: 'press' } });
  expect(new PlayerInput(options.tuning).tuning.aimHoldMs).toBe(32);
});

it.each([-1, 1])('applies a sequential spin choice of %i to one tap only', sign => {
  const p = new PlayerInput(controlOptions('?controlMode=tap').tuning);
  const key = sign > 0 ? 'topspin' : 'backspin';
  p.button('keyboard', 'Spin', key, true, 0);
  p.button('keyboard', 'Spin', key, false, 3);
  p.button('keyboard', 'Left', 'aimLeft', true, 80);
  p.button('keyboard', 'Left', 'aimLeft', false, 82);
  p.button('keyboard', 'Space', 'serve', true, 970);
  const shot = p.sample(971).strike;
  expect(shot?.trim).toBe(sign);
  expect(shot?.aim.x).toBe(-0.88);
  p.button('keyboard', 'Space', 'serve', false, 975);
  p.button('keyboard', 'Space', 'serve', true, 982);
  expect(p.sample(983).strike?.trim).toBe(0);
});

it.each(['strict', 'expired', 'cancel', 'focus', 'other device', 'release mode'])('clears sequential spin on %s', mode => {
  const p = new PlayerInput({ trigger: mode === 'release mode' ? 'release' : 'press',
    aimHoldMs: mode === 'strict' ? 0 : 1000 });
  p.button('keyboard', 'Q', 'backspin', true, 5);
  p.button('keyboard', 'Q', 'backspin', false, 20);
  if (mode === 'cancel') p.button('keyboard', 'R', 'cancel', true, 25);
  if (mode === 'focus') p.resume(25);
  const t = mode === 'expired' ? 1021 : 50;
  const source = mode === 'other device' ? 'touch' : 'keyboard';
  p.button(source, 'Serve', 'serve', true, t);
  p.button(source, 'Serve', 'serve', false, t + 1);
  expect(p.sample(t + 2).strike?.trim).toBe(0);
});

it('queues analog effort from a single trigger pull for a gamepad tap', () => {
  const p = new PlayerInput(controlOptions('?controlMode=tap').tuning);
  const neutral = { x: 0, y: 0 };
  p.analog('gamepad', neutral, neutral, -0.7, 10);
  p.analog('gamepad', neutral, neutral, 0, 13);
  p.button('gamepad', '5', 'serve', true, 460);
  expect(p.sample(461).strike?.trim).toBeCloseTo(-0.7);
});

it.each(['keyboard', 'gamepad'] as const)('does not re-arm a consumed %s chord when a held modifier lifts', source => {
  const p = new PlayerInput(controlOptions('?controlMode=tap').tuning);
  const neutral = { x: 0, y: 0 };
  const chord = (on: boolean, t: number) => {
    if (source === 'gamepad') p.analog(source, neutral, { x: +on, y: 0 }, on ? 1 : 0, t);
    else {
      p.button(source, 'E', 'topspin', on, t);
      p.button(source, 'Right', 'aimRight', on, t);
    }
  };
  const strike = (t: number) => {
    p.button(source, 'Drive', 'drive', true, t);
    p.button(source, 'Drive', 'drive', false, t + 1);
    return p.sample(t + 2).strike;
  };
  chord(true, 1);
  expect(strike(8)).toMatchObject({ aim: { x: 0.88 }, trim: 1 });
  expect(strike(230)).toMatchObject({ aim: { x: 0.88 }, trim: 1 });
  chord(false, 265);
  expect(strike(440)).toMatchObject({ aim: { x: 0 }, trim: 0 });
  chord(true, 510);
  chord(false, 540);
  expect(strike(650)).toMatchObject({ aim: { x: 0.88 }, trim: 1 });
});

it('keeps the deliberate trigger peak when a one-handed pressure gesture decays', () => {
  const p = new PlayerInput(controlOptions('?controlMode=tap').tuning);
  const neutral = { x: 0, y: 0 };
  for (const [i, pressure] of [0, -0.3, -0.7, -0.52, -0.26, -0.03, 0].entries()) {
    p.analog('gamepad', neutral, neutral, pressure, i * 20);
  }
  p.button('gamepad', 'RB', 'serve', true, 200);
  expect(p.sample(201).strike?.trim).toBeCloseTo(-0.7);
});

it.each([[1, 0], [0, 1], [-0.65, 0.65], [0.7, -0.35]])(
  'keeps a selected stick target through a quick spring return from (%f, %f)',
  (x, y) => {
    const p = new PlayerInput(controlOptions('?controlMode=tap').tuning);
    const zero = { x: 0, y: 0 };
    p.analog('gamepad', zero, { x, y }, 0, 5);
    const aim = p.sample(6).aim;
    for (const [j, k] of [0.78, 0.54, 0.25, 0].entries()) {
      p.analog('gamepad', zero, { x: k * x, y: k * y }, 0, 40 + j * 8);
    }
    p.button('gamepad', '5', 'serve', true, 100);
    expect(p.sample(100).strike?.aim).toEqual(aim);
    expect(p.sample(101).aim).toEqual(zero);
  });

it.each(['reverse', 'turn', 'settle', 'reset'])('prefers a deliberate stick adjustment on %s', mode => {
  const p = new PlayerInput(controlOptions('?controlMode=tap').tuning);
  const zero = { x: 0, y: 0 };
  p.analog('gamepad', zero, { x: 1, y: 0 }, 0, 5);
  const target = { x: mode === 'reverse' ? -0.6 : mode === 'turn' ? 0 : 0.6, y: mode === 'turn' ? 0.6 : 0 };
  if (mode === 'reset') p.cancel('gamepad');
  p.analog('gamepad', zero, target, 0, 30);
  const aim = p.sample(31).aim;
  const end = mode === 'settle' ? 230 : 45;
  p.analog('gamepad', zero, zero, 0, end);
  p.button('gamepad', '5', 'serve', true, end + 10);
  expect(p.sample(end + 12).strike?.aim).toEqual(aim);
});
