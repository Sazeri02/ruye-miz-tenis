import { expect, it } from 'vitest';
import { bindKeys } from '../../src/controls/devices';
import { PlayerInput, type Tuning } from '../../src/controls/input';

// A deterministic clock lets us separate physical age, dispatch and simulation
// polling. The real event path and focus ownership are exercised in Chromium.
function keyboard(tuning?: Partial<Tuning>) {
  const player = new PlayerInput(tuning);
  const clock = { now: () => received, timeOrigin: 1_700_000_000_000 };
  let received = 0;
  const win = Object.assign(new EventTarget(), { performance: clock });
  const keys = bindKeys(player, win as unknown as Window);
  function edge(code: string, down: boolean, time: number, receipt = time, repeat = false) {
    received = receipt;
    const event = Object.assign(new Event(down ? 'keydown' : 'keyup', { cancelable: true }),
      { code, repeat, composedPath: () => [] });
    Object.defineProperty(event, 'timeStamp', { value: time });
    win.dispatchEvent(event);
    return event.defaultPrevented;
  }
  return { player, keys, edge, epoch: clock.timeOrigin };
}

it('releases at the physical instant even if keyup was queued behind repeats', () => {
  const { player, edge } = keyboard();
  edge('KeyJ', true, 10);
  edge('KeyJ', true, 165, 210, true);
  edge('KeyJ', false, 190, 250, true);
  expect(player.sample(265).strike).toMatchObject({ shot: 'drive', power: 0.64, time: 190 });
  expect(player.timing()).toMatchObject({ dispatchMs: 60, pollMs: 15, budgetMs: 75 });
  expect(player.sample(266).strike).toBeNull();
});

it('ignores a previous release without disarming the current stroke or its modifiers', () => {
  const { player, edge, epoch } = keyboard();
  const chord = ['KeyW', 'ArrowRight', 'KeyQ', 'ShiftLeft', 'KeyK'];
  for (const key of chord) edge(key, true, 100);
  for (const key of chord) edge(key, false, epoch + 50, 110);
  expect(player.sample(115)).toMatchObject({
    move: { y: 1 }, aim: { x: 0.44 }, preparing: 'loop', trim: -1, strike: null,
  });
  for (const key of chord) edge(key, false, 280, 305);
  expect(player.sample(310)).toMatchObject({
    move: { y: 0 }, preparing: null, strike: { shot: 'loop', time: 280, power: 0.64, trim: -1, aim: { x: 0.44 } },
  });
  expect(player.sample(311).strike).toBeNull();
});

it('does not revive a released key with a delayed keydown or an auto-repeat', () => {
  const { player, edge } = keyboard();
  edge('KeyJ', true, 10);
  edge('KeyJ', false, 20);
  expect(player.sample(22).strike?.shot).toBe('drive');
  edge('KeyJ', true, 15, 23);
  edge('KeyJ', true, 26, 26, true);
  expect(player.sample(27).preparing).toBeNull();
  edge('KeyJ', true, 30);
  edge('KeyJ', false, 30);
  expect(player.sample(31).strike?.shot).toBe('drive');
});

it('keeps a late rally release expired and frees the key for a fresh attempt', () => {
  const { player, edge } = keyboard();
  edge('KeyL', true, 10);
  edge('KeyL', false, 50, 126);
  expect(player.sample(126)).toMatchObject({ strike: null, preparing: null });
  expect(player.timing()).toMatchObject({ outcome: 'expired', dispatchMs: 76, pollMs: 0 });
  edge('KeyL', true, 127);
  edge('KeyL', false, 130);
  expect(player.sample(131).strike?.shot).toBe('push');
});

it('does not double-fire a tap or consume unrelated releases after cancellation and disposal', () => {
  const { player, keys, edge } = keyboard({ trigger: 'press' });
  edge('Space', true, 10);
  expect(player.sample(11).strike?.shot).toBe('serve');
  edge('Space', true, 12, 12, true);
  edge('Space', false, 20, 130);
  expect(player.sample(130).strike).toBeNull();
  edge('Space', true, 140);
  keys.cancel();
  expect(edge('Space', false, 141)).toBe(false);
  keys.dispose();
  expect(edge('KeyJ', true, 150)).toBe(false);
  expect(player.sample(151).strike).toBeNull();
});

it('uses physical backswing time for feedback, independently of placement and poll delay', () => {
  const { player, edge } = keyboard({ chargeMs: 300 });
  edge('KeyK', true, 10, 140);
  edge('ArrowDown', true, 145);
  expect(player.keyboardHold(160)).toEqual({ code: 'KeyK', shot: 'loop', progress: 0.5 });
  expect(player.keyboardHold(310)?.progress).toBe(1);
  expect(player.sample(510).strike).toBeNull();
  edge('KeyJ', true, 520);
  edge('KeyK', false, 530);
  expect(player.keyboardHold(550)).toEqual({ code: 'KeyJ', shot: 'drive', progress: 0.1 });
  edge('KeyJ', false, 580, 590);
  expect(player.keyboardHold(590)).toBeNull();
  expect(player.sample(591).strike?.shot).toBe('drive');
});

it('clears the hold immediately on cancellation, phase change or handoff and skips tap mode', () => {
  const { player, edge } = keyboard();
  edge('Space', true, 10);
  edge('KeyR', true, 12);
  expect(player.keyboardHold(13)).toBeNull();
  edge('KeyJ', true, 15);
  player.restrictShots(shot => shot === 'serve');
  expect(player.keyboardHold(16)).toBeNull();
  edge('Space', false, 20);
  edge('Space', true, 25);
  player.button('gamepad', '5', 'serve', true, 30);
  expect(player.keyboardHold(31)).toBeNull();
  const tap = keyboard({ trigger: 'press' });
  tap.edge('KeyJ', true, 10);
  expect(tap.player.keyboardHold(11)).toBeNull();
});

it('reports the expired decision once even when more simulation steps run before a frame', () => {
  const { player, edge } = keyboard();
  const results: string[] = [];
  edge('KeyI', true, 10);
  edge('KeyI', false, 20, 110);
  for (let tick = 0; tick < 16; tick++) {
    player.sample(110 + tick, result => {
      results.push(result.outcome);
      Object.assign(result, { outcome: 'delivered' });
    });
  }
  expect(results).toEqual(['expired']);
  expect(player.timing()?.outcome).toBe('expired');
});
