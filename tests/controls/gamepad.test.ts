import { describe, it, expect } from 'vitest';
import { gamepadReader, PlayerInput, type Bindings } from '../../src/controls';

function sample(ids: number[], axes: number[] = [], index = 0) {
  const buttons = Array.from({length: 16}, (_, i) => ({
    pressed: ids.includes(i), touched: ids.includes(i), value: Number(ids.includes(i)),
  }));
  return { id: 'controller', index, buttons, axes, connected: true, mapping: 'standard' as const };
}

describe('coherent controller samples', () => {
  it.each(['press', 'release'] as const)('uses d-pad from the same %s sample', trigger => {
    const p = new PlayerInput({ trigger });
    const pad = gamepadReader(p);
    pad.poll([sample([])], 0);
    pad.poll([sample(trigger === 'press' ? [0, 15, 12] : [0])], 5);
    if (trigger === 'release') pad.poll([sample([15, 12])], 10);
    expect(p.sample(10).strike?.aim).toEqual({ x: 0.88, y: 0.88 });
  });
  it('does not abandon a live pad on earlier slot reconnection', () => {
    const p = new PlayerInput();
    const pad = gamepadReader(p);
    pad.poll([null, sample([], [], 1)], 0);
    pad.poll([null, sample([2], [], 1)], 5);
    pad.poll([sample([]), sample([], [], 1)], 70);
    expect(p.sample(70).strike?.shot).toBe('loop');
  });
  it('prevents remapped trigger buttons from contributing unintended spin', () => {
    const p = new PlayerInput();
    const layout: Bindings = { 7: 'drive' };
    const pad = gamepadReader(p, layout);
    pad.poll([sample([])], 0);
    pad.poll([sample([7])], 5);
    expect(p.sample(10).trim).toBe(0);
  });
});

it('supports swapped sticks and inverted vertical control for adapted controllers', () => {
  const p = new PlayerInput();
  const pad = gamepadReader(p, undefined, 1, { move: [2, 3], aim: [0, 1], invertAimY: true });
  pad.poll([sample([]), sample([], [0, 1, -1, 0], 1)], 0);
  expect(p.sample(0)).toMatchObject({ move: { x: -1 }, aim: { y: 0.88 } });
});

it('does not create duplicate strokes across 1,000 noisy button samples', () => {
  const p = new PlayerInput();
  const pad = gamepadReader(p);
  pad.poll([sample([])], 0);
  let count = 0;
  for (let i = 0; i < 1000; i++) {
    const padState = sample([]);
    padState.buttons[0].value = [0.8, 0.57, 0.45, 0.55, 0.3][i % 5];
    pad.poll([padState], i + 1);
    if (p.sample(i + 1).strike) count++;
  }
  expect(count).toBe(200);
});

it('isolates held menu sticks without blocking fresh inputs on other controls', () => {
  const p = new PlayerInput();
  const pad = gamepadReader(p);
  pad.poll([sample([5, 6, 12], [-1, 0, 0, 0])], 0, true);
  pad.poll([sample([5, 6, 12], [-1, 0, 1, 0])], 32);
  expect(p.sample(32)).toMatchObject({ move: { x: 0 }, aim: { x: 0.88, y: 0 }, trim: 0, preparing: null });
  pad.poll([sample([], [0.02, 0, 0, 0])], 48);
  expect(p.sample(48).strike).toBeNull();
  pad.poll([sample([5, 6, 12], [-1, 0, 0, 0])], 64);
  expect(p.sample(64)).toMatchObject({ move: { x: -1 }, aim: { y: 0.88 }, trim: -1, preparing: 'serve' });
});

it('retains the prepared aim when the stick and button release in one controller reading', () => {
  const p = new PlayerInput();
  const pad = gamepadReader(p);
  pad.poll([sample([])], 0);
  pad.poll([sample([5], [0, 0, -1, -1])], 10);
  pad.poll([sample([])], 140);
  const intent = p.sample(141);
  expect(intent.strike?.aim).toEqual({ x: -0.88, y: 0.88 });
  expect(intent.aim).toEqual({ x: 0, y: 0 });
});

it('clears spring return on reversal, expiry, disconnect or strict input', () => {
  for (const mode of ['reverse','expired','disconnected','strict']) {
    const p = new PlayerInput({ aimHoldMs: mode === 'strict' ? 0 : 32 });
    const pad = gamepadReader(p);
    pad.poll([sample([])], 0);
    pad.poll([sample([5], [0, 0, -1, 0])], 10);
    pad.poll([sample([5])], 110);
    if (mode === 'disconnected') pad.poll([], 111);
    const end = mode === 'expired' ? 144 : 112;
    pad.poll([sample([], mode === 'reverse' ? [0, 0, 1, 0] : [])], end);
    const strike = p.sample(end).strike;
    if (mode === 'disconnected') expect(strike).toBeNull();
    else expect(strike?.aim.x).toBe(mode === 'reverse' ? 0.88 : 0);
  }
});

it('keeps spin until the shared release, rejects resting trigger noise and clears next serve', () => {
  const p = new PlayerInput();
  const pad = gamepadReader(p);
  pad.poll([sample([])], 0);
  const noisy = sample([]);
  noisy.buttons[7].value = 0.03;
  pad.poll([noisy], 1);
  expect(p.sample(1).trim).toBe(0);
  pad.poll([sample([5, 6])], 10);
  pad.poll([sample([])], 111);
  expect(p.sample(111).strike?.trim).toBe(-1);
  pad.poll([sample([5])], 115);
  pad.poll([sample([])], 118);
  expect(p.sample(118).strike?.trim).toBe(0);
});

it('routes a deliberate edge from a second pad when the original pad is idle', () => {
  const p = new PlayerInput();
  const pad = gamepadReader(p);
  pad.poll([sample([]), sample([], [], 1)], 0);
  pad.poll([sample([]), sample([5], [-1, 0, 1, 0], 1)], 10);
  expect(p.sample(11)).toMatchObject({ preparing: 'serve', move: { x: -1 } });
  // Simultaneous activation on slot zero must not displace the release.
  pad.poll([sample([0]), sample([], [], 1)], 100);
  expect(p.sample(100).strike?.shot).toBe('serve');
  pad.poll([sample([]), sample([], [], 1)], 110);
  expect(p.sample(110).strike).toBeNull();
});

it('ignores drift and held connections, and honors pinned slots', () => {
  for (const index of [undefined, 0]) {
    const p = new PlayerInput();
    const pad = gamepadReader(p, undefined, index);
    pad.poll([sample([])], 0);
    pad.poll([sample([]), sample([5], [], 1)], 10);
    pad.poll([sample([]), sample([], [0.20], 1)], 20);
    expect(p.sample(20)).toMatchObject({ preparing: null, strike: null, move: { x: 0 } });
    pad.poll([sample([]), sample([], [1], 1)], 30);
    expect(p.sample(30).move.x).toBe(index === undefined ? 1 : 0);
  }
});

it('rearms simultaneous menu triggers separately and accepts a new pull', () => {
  for (const first of [6, 7]) {
    const p = new PlayerInput();
    const pad = gamepadReader(p);
    pad.poll([sample([6, 7])], 0, true);
    pad.poll([sample([first])], 10);
    expect(p.sample(10).trim).toBe(0);
    pad.poll([sample([6, 7])], 20);
    expect(p.sample(20).trim).toBe(first === 6 ? 1 : -1);
    pad.poll([sample([])], 30);
    pad.poll([sample([first])], 40);
    expect(p.sample(40).trim).toBe(first === 6 ? -1 : 1);
  }
});

it.each(['press', 'release'] as const)('gives Cancel the final say within a %s snapshot', trigger => {
  for (const remap of [false, true]) {
    const p = new PlayerInput({ trigger });
    const pad = gamepadReader(p, remap ? { 5: 'cancel', 11: 'serve' } : undefined);
    pad.poll([sample([])], 0);
    pad.poll([sample([5, 11], [1, 0])], 5);
    expect(p.sample(6)).toMatchObject({ preparing: null, strike: null, move: { x: 1 } });
    pad.poll([sample([])], 15);
    expect(p.sample(15).strike).toBeNull();
    pad.poll([sample([remap ? 11 : 5])], 20);
    pad.poll([sample([])], 25);
    expect(p.sample(25).strike?.shot).toBe('serve');
  }
});

it('uses the mapped pressure threshold for secondary pad handoff and hysteresis', () => {
  const p = new PlayerInput();
  const pad = gamepadReader(p);
  const pressure = (value: number, time: number) => {
    const second = sample([], [], 1);
    second.buttons[5].value = value;
    pad.poll([sample([]), second], time);
    return p.sample(time);
  };
  expect(pressure(0, 0).preparing).toBeNull();
  expect(pressure(0.58, 2).preparing).toBeNull();
  expect(pressure(0.8, 5).preparing).toBe('serve');
  expect(pressure(0.42, 10).preparing).toBe('serve');
  expect(pressure(0.38, 180).strike?.shot).toBe('serve');
  expect(pressure(0, 200).strike).toBeNull();
});

it('treats a pressure button held at connection as occupied before stick handoff', () => {
  const p = new PlayerInput();
  const pad = gamepadReader(p);
  const second = sample([], [], 1);
  second.buttons[5].value = 0.85;
  pad.poll([sample([]), second], 0);
  second.axes = [1, 0];
  pad.poll([sample([]), second], 3);
  expect(p.sample(3).preparing).toBeNull();
  pad.poll([sample([]), sample([], [], 1)], 25);
  expect(p.sample(25).strike).toBeNull();
});

it('discards a held stroke if an identical replacement reuses its slot before the next poll', () => {
  const player = new PlayerInput();
  const pad = gamepadReader(player);
  pad.poll([sample([])], 0);
  player.button('keyboard', 'W', 'forward', true, 2);
  pad.poll([sample([5])], 3);
  pad.disconnect(0);
  pad.poll([sample([])], 5);
  expect(player.sample(6)).toMatchObject({ move: { y: 1 }, preparing: null, strike: null });
  pad.poll([sample([5])], 7);
  pad.poll([sample([])], 10);
  expect(player.sample(10).strike?.shot).toBe('serve');
});

it('unplugging an unused pad preserves the player and forgets the disconnected slot', () => {
  const player = new PlayerInput();
  const pad = gamepadReader(player);
  pad.poll([sample([]), sample([], [], 1)], 1);
  pad.poll([sample([2]), sample([], [], 1)], 2);
  pad.disconnect(1);
  pad.poll([sample([]), sample([5], [], 1)], 3);
  expect(player.sample(3).strike?.shot).toBe('loop');
  pad.poll([sample([]), sample([], [], 1)], 4);
  expect(player.sample(4).strike).toBeNull();
});
