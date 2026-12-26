import { test } from 'vitest';
import assert from 'node:assert/strict';
import { FrameProfiler } from '../../src/perf/index';

test('separates update, frame work, GPU and wall time, including a visible stall', () => {
  const p = new FrameProfiler();
  const info = { render: { calls: 181, triangles: 5000 }, memory: { textures: 5, geometries: 7 } };
  for (const t of [0, 16, 32, 100]) {
    p.begin(t);
    p.recordSimulation(1);
    p.end(info, t + 8);
  }
  p.recordGpu(14);
  const r = p.report();
  assert.equal(r.lateFrames, 1);
  assert.equal(r.stallsOver50ms, 1);
  assert.equal(r.fps, 1000 / (100 / 3));
  assert.equal(r.intervalMs!.p50, 16);
  assert.equal(r.cpuMs!.mean, 8);
  assert.equal(r.gpuMs!.count, 1);
  assert.equal(r.textures!.max, 5);
  assert.deepEqual(r.meetsP95, { pacing: false, cpu: true, simulation: true,
    gpu: false, calls: false, triangles: true });
});

test('visibility breaks and invalid pairs do not count as visible stalls', () => {
  const p = new FrameProfiler('mobile');
  p.begin(0);
  p.end(undefined, 12);
  p.interrupt();
  p.begin(5000);
  p.end(undefined, 5010);
  p.begin(5020);
  p.end(undefined, 5019);
  p.recordSimulation(-2);
  p.recordGpu(NaN);
  const r = p.report();
  assert.equal(r.cpuMs!.count, 2);
  assert.equal(r.fps, null);
  assert.equal(r.meetsP95.gpu, null);
  assert.equal(r.meetsP95.simulation, null);
  assert.equal(r.meetsP95.calls, null);
});

test('bounded history survives snapshots and uses nearest rank', () => {
  assert.throws(() => new FrameProfiler('desktop', 0), RangeError);
  const p = new FrameProfiler('desktop', 100);
  for (let i = 500; i > 0; i--) {
    p.recordGpu(i);
    if (i === 2) assert.equal(p.report().gpuMs!.max, 101);
  }
  assert.deepEqual(p.report().gpuMs, {count: 100, mean: 50.5, p50: 50, p95: 95, p99: 99, max: 100});
});

test('correlates a new local serve without confusing unrelated events or the opponent', () => {
  const p = new FrameProfiler();
  const event = { tick: 10, position: { x: 0, y: 1, z: 1.54 }, speed: 2.2 };
  p.recordEvent({ ...event, kind: 'serve', side: 1 }, 40);
  p.recordEvent({ ...event, kind: 'paddle', side: 0 }, 41);
  assert.equal(p.report().localServe, null);
  p.recordEvent({ ...event, kind: 'serve', side: 0 }, 42);
  p.recordEvent({ ...event, kind: 'serve', side: 0, tick: 900 }, 1000);
  assert.deepEqual(p.report().localServe, { count: 2, tick: 900, timestampMs: 1000 });
});

test('a fast update loop does not disguise skipped render submissions', () => {
  const p = new FrameProfiler();
  for (let i = 0; i <= 160; i++) p.sample(i * 16, undefined, i % 2 === 0);
  const r = p.report();
  assert.equal(r.callbacksPerSecond, 62.5);
  assert.equal(r.fps, 31.25);
  assert.equal(r.submittedIntervalMs?.count, 80);
  assert.equal(r.lateFrames, 80);
  assert.equal(r.meetsP95.pacing, false);
  assert.equal(r.recommendedTier, 'balanced');
  p.interrupt();
  p.sample(5000);
  assert.equal(p.report().submittedIntervalMs?.max, 32);
});
