import { describe, expect, it } from 'vitest';
import { PerspectiveCamera } from 'three';
import { stillSectors } from '../../src/render/contacts';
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

it('holds an unjittered frame in a full target budget and restarts on a cut or mode change', () => {
  const camera = new PerspectiveCamera(32, 16 / 9, .1, 80);
  const sequence = new StillSequence();
  const lens = camera.projectionMatrix.clone();
  let draws = 0;
  function capture() {
    sequence.sample(camera, 'a', 1920, 1080, () => {
      expect(camera.projectionMatrix.equals(lens)).toBe(true);
      ++draws;
    }, false);
  }
  capture();
  capture();
  expect(draws).toBe(1);
  camera.position.y++;
  capture();
  expect(draws).toBe(2);
  sequence.sample(camera, 'a', 1920, 1080, () => {
    expect(camera.projectionMatrix.equals(lens)).toBe(false);
    ++draws;
  });
  expect(sequence.count).toBe(1);
  capture();
  expect(draws).toBe(4);
});

it('spreads 96 locked contact rays over eight unique sectors and all radial strata', () => {
  const angles = new Set<number>();
  const bins = new Set<number>();
  expect(stillSectors.length).toBe(offsets.length);
  for (const [x, y, start, step] of stillSectors) {
    expect(Math.hypot(x!, y!)).toBeCloseTo(1);
    angles.add(Math.round(Math.atan2(y!, x!) * 16 / Math.PI));
    for (let i = 0; i < 3; ++i) bins.add(Math.floor((start! + i * step! - .04) * 24 / .86));
  }
  expect(angles.size).toBe(8);
  expect(bins).toEqual(new Set(Array.from({ length: 24 }, (_, i) => i)));
});
