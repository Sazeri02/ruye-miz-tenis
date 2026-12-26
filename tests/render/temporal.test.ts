import { describe, expect, it } from 'vitest';
import { PerspectiveCamera } from 'three';
import { offsets, StillSequence } from '../../src/render/temporal';

describe('still frame accumulation', () => {
  it('covers every stratum with zero mean jitter', () => {
    for (const axis of [0, 1]) {
      const values = offsets.map(p => p[axis]);
      expect(new Set(values).size).toBe(8);
      expect(values.reduce((sum, x) => sum + x, 0)).toBe(0);
    }
  });
  it('converges, skips further scene draws and resets on shot, pose, lens and size changes', () => {
    const camera = new PerspectiveCamera();
    camera.setViewOffset(1600, 900, 35, 50, 1200, 740);
    const lens = camera.projectionMatrix.clone();
    const sequence = new StillSequence();
    let draws = 0;
    const draw = (id = 1, width = 960) => sequence.sample(camera, id, width, 540, () => { draws++; });
    for (let i = 0; i < 12; i++) draw();
    expect(draws).toBe(8);
    expect(camera.projectionMatrix.equals(lens)).toBe(true);
    draw(2);
    expect(sequence.count).toBe(1);
    camera.position.x++;
    draw(2);
    expect(sequence.count).toBe(1);
    camera.zoom = 2;
    camera.updateProjectionMatrix();
    draw(2);
    expect(sequence.count).toBe(1);
    draw(2, 1200);
    expect(sequence.count).toBe(1);
  });
  it('restores both projection matrices if a pass fails', () => {
    const camera = new PerspectiveCamera();
    const lens = camera.projectionMatrix.clone(), inverse = camera.projectionMatrixInverse.clone();
    const sequence = new StillSequence();
    expect(() => sequence.sample(camera, 0, 640, 360, () => { throw Error('draw'); })).toThrow('draw');
    expect(camera.projectionMatrix.equals(lens)).toBe(true);
    expect(camera.projectionMatrixInverse.equals(inverse)).toBe(true);
    expect(sequence.count).toBe(0);
  });
});
