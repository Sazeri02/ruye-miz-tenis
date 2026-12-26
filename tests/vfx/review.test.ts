import { type InstancedMesh, PerspectiveCamera } from 'three';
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

it('samples droplets between ticks in sync with broadcast interpolation', () => {
  const { director, live, clip } = review();
  const { fx, scene } = fixture();
  fx.emit({ kind: 'sweat', origin: { x: 0, y: 1, z: 0 }, velocity: { x: 2, y: 0, z: 0 }, strength: .8, seed: 29 }, 240);
  const mesh = scene.getObjectByName('vfx.sweat') as InstancedMesh;
  function x(step: number) {
    const elapsed = clip.impactTime + step * .7 / (HZ * clip.halfSpan);
    const pose = selectReviewFrame(director, fx, live, { clip, elapsed, heldTick: live.tick });
    director.frame(pose);
    fx.frame!(pose, 1 / 60, 0);
    expect(mesh.count).toBe(3);
    return mesh.instanceMatrix.array[12]!;
  }
  const end = x(1);
  expect(end).toBeGreaterThan(.004);
  for (const step of [.25, .5, .75, .25]) expect(x(step)).toBeCloseTo(step * end, 7);
  const impact = clip.frame(clip.impactTime).state;
  for (const invalid of [NaN, Infinity, 0, 1.8]) {
    fx.replay(.1, undefined, invalid);
    fx.frame!(impact, 1 / 60, 0);
    expect(mesh.instanceMatrix.array[12]).toBe(0);
  }
  director.dispose();
  fx.dispose!();
});

it('reuses held world transforms until another event reaches the same tick', () => {
  const { fx, scene, render, position, velocity } = fixture();
  const mesh = scene.getObjectByName('vfx.sweat') as InstancedMesh;
  const event = { kind: 'sweat' as const, origin: position, velocity, strength: .8, seed: 29 };
  fx.replay(0);
  fx.emit(event, 12);
  render(12);
  const version = mesh.instanceMatrix.version;
  for (let i = 0; i < 120; ++i) render(12);
  expect(mesh.instanceMatrix.version).toBe(version);
  fx.emit(event, 12);
  render(12);
  expect(mesh.instanceMatrix.version).toBe(version + 1);
  expect(mesh.count).toBe(6);
  render(200);
  expect(mesh.visible).toBe(false);
  render(12);
  expect(mesh.count).toBe(6);
  fx.reset();
  render(12);
  expect(mesh.visible).toBe(false);
  fx.dispose!();
});
