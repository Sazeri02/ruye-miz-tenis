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
