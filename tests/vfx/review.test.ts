import { PerspectiveCamera } from 'three';
import { expect, it, vi } from 'vitest';
import { createModule as broadcast, createReplay, ReplayBuffer } from '../../src/broadcast';
import { HZ, type Snapshot, type StudioContext } from '../../src/contracts';
import { selectReviewFrame } from '../../src/vfx';
import { fixture } from './fixture';

function review() {
  const { state } = fixture();
  const history = new ReplayBuffer<Snapshot>(480, structuredClone);
  for (let tick = 1; tick <= 480; ++tick) history.record(tick / HZ, { ...state, tick });
  const clip = createReplay(history, { tick: 240, side: 0, kind: 'paddle', speed: 20, position: state.ball.position })!;
  const director = broadcast({ camera: new PerspectiveCamera() } as StudioContext);
  const live: Snapshot = { ...state, tick: 481, phase: 'point' };
  return { director, live, clip };
}

it('reads the local shutter rate across cuts, holds and stale clips', () => {
  const { director, live, clip } = review();
  const fx = { replay: vi.fn() };
  function sample(elapsed: number, paused = false, heldTick = live.tick) {
    const pose = selectReviewFrame(director, fx, live, { clip, elapsed, heldTick }, paused);
    director.frame(pose);
    return fx.replay.mock.lastCall?.[0];
  }
  expect(sample(clip.duration - .00001)).toBeCloseTo(.65);
  expect(sample(clip.impactTime)).toBeCloseTo(clip.halfSpan / .7);
  expect(sample(clip.impactTime - .70001)).toBeCloseTo(.8);
  expect(sample(0, true)).toBe(0);
  expect(sample(0, false, live.tick - 1)).toBeUndefined();
  expect(sample(clip.duration)).toBeUndefined();
  expect(selectReviewFrame(director, fx, live)).toBe(live);
  director.dispose();
});
