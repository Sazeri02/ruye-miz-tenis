import { describe, expect, it } from 'vitest';
import { scatterKernel } from '../../src/render/scatter';

describe('quarter-resolution scatter', () => {
  it('conserves uniform light with at most four pairs on each side', () => {
    for (const side of [1, 288, 359, 360, 361, 512, 720, 1080, 1440, 3840]) {
      const { taps, centre } = scatterKernel(side);
      let total = centre;
      expect(centre).toBeGreaterThan(0);
      expect(taps.length).toBe(8);
      for (let i = 0; i < taps.length; i += 2) {
        if (!taps[i + 1]) continue;
        expect(taps[i]).toBeGreaterThanOrEqual(i + 1);
        expect(taps[i]).toBeLessThanOrEqual(i + 2);
        expect(taps[i + 1]).toBeGreaterThan(0);
        total += 2 * taps[i + 1];
      }
      expect(total).toBeCloseTo(1, 6);
    }
  });
});
