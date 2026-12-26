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
