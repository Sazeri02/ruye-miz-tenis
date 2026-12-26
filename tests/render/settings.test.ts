import { describe, expect, it } from 'vitest';
import { commonSamples, requestedEV, requestedMinDpr, requestedOcclusion, requestedTier, settings, targetBytes, viewport } from '../../src/render/settings';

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
    expect(viewport(390, 844, 3, 8192, mobile)).toMatchObject({ bufferWidth: 365, bufferHeight: 791 });
  });
  it('survives a hidden or malformed surface', () => {
    expect(viewport(0, NaN, Infinity, 8192, settings({}))).toMatchObject({
      aspect: 1, bufferWidth: 1, bufferHeight: 1,
    });
  });
});

import { PerspectiveCamera, Vector3 } from 'three';
import { framingFov } from '../../src/render';

describe('static lens framing', () => {
  it.each([.46, 1, 16 / 9, 2.35])('keeps points within a 5 percent inset at aspect %s', aspect => {
    const camera = new PerspectiveCamera(40, aspect, .1, 40);
    camera.position.set(1, 2, 4);
    camera.lookAt(0, .7, 0);
    camera.zoom = 1.3;
    const points = [new Vector3(-.76, .76, 1.37), new Vector3(.76, .76, -1.37)];
    camera.fov = framingFov(camera, points, .05);
    camera.updateProjectionMatrix();
    const limits = points.flatMap(p => {
      const q = p.clone().project(camera);
      return [Math.abs(q.x), Math.abs(q.y)];
    });
    expect(Math.max(...limits)).toBeCloseTo(.90);
  });
  it('rejects unreachable shots', () => {
    expect(() => framingFov(new PerspectiveCamera(), [new Vector3(0, 0, 1)])).toThrow();
    expect(() => framingFov(new PerspectiveCamera(), [], .5)).toThrow();
  });
});

describe('offscreen attachments', () => {
  it('requires the requested MSAA count to work for both half float and depth', () => {
    expect(commonSamples(4, [4, 2], [2])).toBe(2);
    expect(commonSamples(2, [4], [4])).toBe(0);
    expect(commonSamples(4, [], [4])).toBe(0);
  });
  it.each([[2560,1440], [1920,1080], [1291,777], [834,1194]])('stays within 128 MiB at %ix%i', (w,h) => {
    const p = settings({ tier: 'high' });
    const v = viewport(w, h, 2, 8192, p, 4);
    expect(targetBytes(v.bufferWidth, v.bufferHeight, 4, true)).toBeLessThanOrEqual(p.targetBytes);
    expect(v.bufferWidth * v.bufferHeight).toBeGreaterThan(2_000_000);
  });
});

it('scales proportionately even when the attachment budget is binding', () => {
  const capped = (resolutionScale: number) =>
    viewport(3840, 2160, 2, 8192, settings({ tier: 'high', resolutionScale }), 4);
  expect(capped(.75).ratio).toBeCloseTo(.75 * capped(1).ratio);
});

it('keeps spatial filtering opt-in outside high and clamps runtime intensity', () => {
  expect(settings({ tier: 'medium' }).smoothing).toBe(0);
  expect(settings({ tier: 'low' }).smoothing).toBe(0);
  expect(settings({ tier: 'high' }).smoothing).toBeGreaterThan(0);
  expect(settings({ smoothing: 2 }).smoothing).toBe(1);
  expect(settings({ smoothing: -1 }).smoothing).toBe(0);
});

it('recognizes only supported renderer overrides independently of camera choice', () => {
  expect(requestedTier('?camera=court&render=high')).toBe('high');
  expect(requestedTier('?render=low')).toBe('low');
  expect(requestedTier('?render=medium')).toBe('medium');
  expect(requestedTier('?render=ultra')).toBeUndefined();
  expect(requestedTier('')).toBeUndefined();
});

it('accepts the performance controller pixel and DPR limits together', () => {
  const p = settings({ tier: 'low', maxDpr: 1, maxPixels: 960 * 540 });
  expect(viewport(1920, 1080, 3, 8192, p)).toMatchObject({ bufferWidth: 960, bufferHeight: 540 });
  expect(viewport(640, 360, 3, 8192, p).ratio).toBe(1);
});

it('supersamples low-density screens only on request and below every budget', () => {
  const profile = settings({ minDpr: 1.5 });
  expect(viewport(960, 540, 1, 8192, profile)).toMatchObject({ bufferWidth: 1440, bufferHeight: 810 });
  expect(viewport(960, 540, 1, 8192, settings({})).ratio).toBe(1);
  expect(viewport(960, 540, 1, 8192, settings({ minDpr: 2, maxDpr: 1 })).ratio).toBe(1);
  expect(viewport(960, 540, 1, 8192, settings({ minDpr: 2, resolutionScale: .5 })).ratio).toBe(.75);
  expect(viewport(960, 540, 1, 960, profile).ratio).toBe(1);
  expect(viewport(1920, 1080, 1, 8192, profile).ratio).toBe(1);
  expect(viewport(1920, 1080, 1, 8192, settings({ minDpr: 2, targetMiB: 64 }), 4).ratio).toBeLessThan(1);
});

it('rejects malformed overrides without affecting other options', () => {
  expect(requestedMinDpr('?render=medium&renderDpr=1.5')).toBe(1.5);
  for (const value of ['', '-1', '.9', 'Infinity', '2.5', 'wrong'])
    expect(requestedMinDpr('?renderDpr=' + value)).toBeUndefined();
});

it('limits display exposure overrides to two stops either side of the rig', () => {
  expect(requestedEV('?renderEV=-1.5')).toBe(-1.5);
  expect(requestedEV('?renderEV=2')).toBe(2);
  for (const value of ['', '-2.1', '2.1', 'Infinity', 'wrong'])
    expect(requestedEV('?renderEV=' + value)).toBeUndefined();
});

it('uses spare memory for pause AA only on high, without reserving it during play', () => {
  const p = settings({ tier: 'high' });
  expect(p.pausedAA).toBe(true);
  expect(p.temporal).toBe(false);
  expect(settings({ tier: 'high', pausedAA: false }).pausedAA).toBe(false);
  expect(settings({ tier: 'medium' }).pausedAA).toBe(false);
  const v = viewport(1920, 1080, 1, 8192, p, 4);
  expect(v.bufferWidth).toBe(1920);
  expect(targetBytes(v.bufferWidth, v.bufferHeight, 4, true, true)).toBeGreaterThan(p.targetBytes);
});

it('keeps depth sampling opt-in, high-only and bounded', () => {
  expect(settings({ tier: 'high' }).occlusion).toBe(0);
  expect(settings({ tier: 'medium', occlusion: .6 }).occlusion).toBe(0);
  expect(settings({ tier: 'high', occlusion: 2 }).occlusion).toBe(1);
  expect(requestedOcclusion('?render=high&renderAO=.45')).toBe(.45);
  for (const value of ['', '-.1', '1.1', 'Infinity', 'wrong'])
    expect(requestedOcclusion('?renderAO=' + value)).toBeUndefined();
});

it('fits eight paused exposures at 640×360 in a 16 MiB profile with 4× MSAA', () => {
  const live = targetBytes(640, 360, 4, true);
  const paused = targetBytes(640, 360, 4, true, true);
  expect(paused - live).toBe(8 * 640 * 360);
  expect(paused).toBeLessThanOrEqual(16 * 1024 * 1024);
  expect(paused).toBeGreaterThan(14 * 1024 * 1024);
});
