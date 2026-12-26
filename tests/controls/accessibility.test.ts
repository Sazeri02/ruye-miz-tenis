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
