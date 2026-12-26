import { expect, test, vi } from 'vitest';
import { FrameProfiler, presentationAdapter, pixelRatioFor, qualityTiers, QualityController, useDetailedMesh } from '../../src/perf';

test('drops one level per two sustained bad seconds and needs eight clean seconds to recover', () => {
  const q = new QualityController('high', 60);
  for (let i = 0; i < 99; i++) expect(q.observe(20)).toBeUndefined();
  expect(q.observe(20)).toBe('balanced');
  for (let i = 0; i < 100; i++) q.observe(20);
  expect(q.tier).toBe('economy');
  for (let i = 0; i < 479; i++) expect(q.observe(1000 / 60)).toBeUndefined();
  expect(q.observe(1000 / 60)).toBe('balanced');
});

test('one stall, interruptions and native 30 fps mobile timing do not lower quality', () => {
  const p = new FrameProfiler('mobile');
  for (let i = 0; i < 60; i++) p.sample(i * 1000 / 30);
  p.sample(4000);
  for (let i = 1; i <= 20; i++) p.sample(4000 + i * 50);
  p.interrupt();
  for (let i = 1; i <= 20; i++) p.sample(9000 + i * 50);
  expect(p.recommendedTier).toBe('balanced');
  expect(p.report().stallsOver50ms).toBe(1);
});

test('viewport pixel caps respect native DPR and rotation', () => {
  for (const [width, height, native] of [[390, 844, 3], [844, 390, 3], [3840, 2160, 2], [720, 480, 0.8]]) {
    for (const tier of ['high', 'balanced', 'economy'] as const) {
      const ratio = pixelRatioFor(tier, width, height, native);
      expect(ratio).toBeLessThanOrEqual(native);
      expect(Math.floor(width * ratio) * Math.floor(height * ratio)).toBeLessThanOrEqual(qualityTiers[tier].maxPixels);
    }
  }
  expect(pixelRatioFor('high', 0, 10, 3)).toBe(1);
});

test('optional scenery does not oscillate near the detail threshold', () => {
  let detailed = false;
  const samples = [32, 41, 47, 42, 39, 35, 33, 41];
  expect(samples.map(px => detailed = useDetailedMesh(px, detailed)))
    .toEqual([false, false, true, true, true, true, false, false]);
});

test('presentation changes are capped, coalesced and never overwrite visual render settings', () => {
  const configure = vi.fn();
  const apply = presentationAdapter({ configure }, 'balanced');
  for (const tier of ['high', 'balanced', 'economy', 'economy', 'high'] as const) apply(tier);
  expect(configure.mock.calls).toEqual([
    [{ maxPixels: 1440000, resolutionScale: 1 }],
    [{ maxPixels: 518400, resolutionScale: 0.8 }],
    [{ maxPixels: 1440000, resolutionScale: 1 }],
  ]);
});

test('eight consecutive severe misses limit pixels but short bursts and the pause do not', () => {
  const q = new QualityController('high', 60);
  for (let i = 0; i < 7; i++) q.observe(600);
  q.observe(16);
  for (let i = 0; i < 7; i++) q.observe(600);
  expect(q.tier).toBe('high');
  expect(q.observe(600)).toBe('economy');
  for (let i = 0; i < 480; i++) q.observe(1000 / 60);
  expect(q.tier).toBe('balanced');
  const p = new FrameProfiler('desktop');
  for (let i = 0; i < 100; ++i) p.sample(i * 600, undefined, true, false);
  for (let i = 100; i < 108; ++i) p.sample(i * 600);
  expect(p.recommendedTier).toBe('high');
  p.sample(108 * 600);
  expect(p.recommendedTier).toBe('economy');
  expect(p.report().submittedIntervalMs?.count).toBe(108);
});
