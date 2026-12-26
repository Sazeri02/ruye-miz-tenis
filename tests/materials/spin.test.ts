import { expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { HZ, type Snapshot, type Vec3 } from '../../src/contracts';
import { createBallPrint } from '../../src/materials/spin';

const state = (tick: number, spin: Vec3, phase = 'rally') => ({ tick, ball: { spin }, phase } as Snapshot);

it('accumulates world space spin around changing axes without modifying snapshots', () => {
  const print = createBallPrint();
  const x = Object.freeze({ x: Math.PI, y: 0, z: 0 });
  const y = Object.freeze({ x: 0, y: Math.PI, z: 0 });
  print.sample(state(0, x));
  print.sample(state(HZ / 2, y));
  print.sample(state(HZ, y));
  const direction = new Vector3(0, 0, 1).applyQuaternion(print.inverse.clone().invert());
  expect(direction.distanceTo(new Vector3(0, -1, 0))).toBeLessThan(1e-10);
  const paused = print.inverse.clone();
  print.sample(state(HZ, y));
  expect(print.inverse).toEqual(paused);
  print.sample(state(0, x));
  expect(print.inverse).toEqual(new Quaternion());
  print.sample(state(57, x));
  print.sample(state(58, x, 'ready'));
  expect(print.inverse).toEqual(new Quaternion());
});

it('retains unit length during sustained high spin and duplicate frame samples', () => {
  const print = createBallPrint();
  for (let tick = 0; tick <= 10000; tick++) {
    const snapshot = state(tick, { x: 300, y: 500, z: 0 });
    print.sample(snapshot);
    if (tick % 5 === 0) print.sample(snapshot);
  }
  const axis = new Vector3(300, 500, 0);
  const angle = -axis.length() * 10000 / HZ;
  expect(print.inverse.angleTo(new Quaternion().setFromAxisAngle(axis.normalize(), angle))).toBeLessThan(1e-6);
  expect(print.inverse.length()).toBeCloseTo(1, 12);
});

it('keeps signed contour distance continuous across both arc tips', async () => {
  const { stampDistance } = await import('../../src/materials/ball');
  for (const [x, y] of [[0.234, 0.014 - 0.28 * 0.234], [0.10, 0.071]]) {
    expect(Math.abs(stampDistance(x, y - 0.001) - stampDistance(x, y + 0.001))).toBeLessThanOrEqual(0.0021);
  }
});

it('softens the terminator without increasing integrated diffuse energy', async () => {
  const { shellSpread: w, shellReturn: f, shellLighting } = await import('../../src/materials/shell');
  const { ShaderChunk } = await import('three');
  const original = ShaderChunk.lights_physical_pars_fragment;
  expect(shellLighting()).toContain('directLight.color * cavity');
  expect(ShaderChunk.lights_physical_pars_fragment).toBe(original);
  const response = (cosine: number) => {
    const t = Math.max(0, Math.min(2 * w, cosine + w));
    const broad = (t * t / (4 * w) + Math.max(0, cosine - w)) / (1 + w * w / 3);
    return broad * (1 - f) + 0.25 * f;
  };
  expect(response(-1)).toBeGreaterThan(0);
  expect(response(0)).toBeGreaterThan(response(-1));
  expect(response(1)).toBeLessThan(1);
  let sum = 0;
  for (let i = 0; i < 10000; i++) sum += response((i + 0.5) / 5000 - 1);
  expect(sum / 5000).toBeCloseTo(0.5, 7);
});

it('keeps the compact and UV-free ball untextured while matching shell optics', async () => {
  const { createMaterialLibrary } = await import('../../src/materials');
  for (const quality of ['low', 'high'] as const) {
    const library = createMaterialLibrary({ quality });
    const ball = quality === 'low' ? library.get('ball') : library.instantiate('ball', { uv: false });
    expect(ball.map).toBeNull();
    expect(ball.roughnessMap).toBeNull();
    expect(ball.roughness).toBeCloseTo(0.46 * 0.96);
    expect(ball.customProgramCacheKey()).toBe('studio.ball.plain.v1');
    if (quality !== 'low') ball.dispose();
    library.dispose();
  }
});

it('uses the shared size stamp without any texture on low-tier match meshes', async () => {
  const { compactStampGLSL } = await import('../../src/materials/ball');
  const { createMaterialLibrary } = await import('../../src/materials');
  const print = createBallPrint();
  const library = createMaterialLibrary({ quality: 'low' });
  const material = library.get('ball');
  print.bind(material);
  expect(material.customProgramCacheKey()).toBe('studio.ball.compact.v1');
  expect(material.map).toBeNull();
  expect(compactStampGLSL().match(/nearest = min/g)).toHaveLength(13);
  library.dispose();
});
