import { describe, expect, it } from 'vitest';
import { settings, viewport } from '../../src/render/settings';

describe('broadcast render profile', () => {
  it('applies exposure compensation in stops and clamps invalid values', () => {
    expect(settings({ exposureEV: -1 }).exposure).toBe(.5);
    expect(settings({ exposureEV: 1 }).exposure).toBe(2);
    expect(settings({ exposureEV: NaN }).exposure).toBe(1);
    expect(settings({ exposureEV: 99 }).exposure).toBe(64);
  });
  it('keeps CSS aspect independent of pixel budget and hardware cap', () => {
    const v = viewport(3840, 2160, 3, 16384, settings({ tier: 'high' }));
    expect(v).toMatchObject({ aspect: 16 / 9, bufferWidth: 2560, bufferHeight: 1440 });
    expect(viewport(1024, 512, 2, 768, settings({})).bufferWidth).toBe(768);
  });
  it('saves bandwidth on high density mobile and supports runtime scaling', () => {
    const mobile = settings({ tier: 'low', resolutionScale: .75 });
    expect(mobile).toMatchObject({ glare: 0, samples: 0, shadows: false });
    expect(viewport(390, 844, 3, 8192, mobile)).toMatchObject({ bufferWidth: 292, bufferHeight: 633 });
  });
  it('survives a hidden or malformed surface', () => {
    expect(viewport(0, NaN, Infinity, 8192, settings({}))).toMatchObject({
      aspect: 1, bufferWidth: 1, bufferHeight: 1,
    });
  });
});
