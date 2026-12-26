import { PerspectiveCamera, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { measureCourt } from '../../src/render';
import { broadside } from './broadside';

it('measures a calibrated 16:9 broadside shot without moving the camera', () => {
  const camera = new PerspectiveCamera();
  broadside(camera, 640, 360);
  const lens = camera.projectionMatrix.clone();
  const court = measureCourt(camera, 360, new Vector3(0, 1, 0));
  expect(court.width).toBeCloseTo(.315, 3);
  expect(court.top).toBeCloseTo(.53, 2);
  expect(court.bottom).toBeCloseTo(.67, 2);
  expect(court.net.every(n => n.visible)).toBe(true);
  expect(court.corners.every(p => p.visible)).toBe(true);
  expect(court.ballDiameterPx).toBeGreaterThan(2.5);
  expect(court.ballDiameterPx).toBeLessThan(3.1);
  expect(camera.projectionMatrix.equals(lens)).toBe(true);
});

it('withholds a diameter for a ball behind the lens', () => {
  expect(measureCourt(new PerspectiveCamera(), 360, new Vector3(0, 0, 1)).ballDiameterPx).toBeNull();
});
