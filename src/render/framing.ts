import { MathUtils, Vector3, type PerspectiveCamera } from 'three';

/**
 * Minimum vertical FOV for an unshifted perspective lens at a fixed pose.
 * Use before a shot for static cameras. A live rig owns its own framing.
 */
export function framingFov(camera: PerspectiveCamera, points: readonly Vector3[], margin = .04) {
  if (margin < 0 || margin >= .5 || !Number.isFinite(margin))
    throw new RangeError('Expected a fractional margin in [0, 0.5)');
  camera.updateWorldMatrix(true, false);
  const p = new Vector3();
  let tangent = 0;
  for (const point of points) {
    p.copy(point).applyMatrix4(camera.matrixWorldInverse);
    if (-p.z < camera.near || -p.z > camera.far)
      throw new RangeError('A framing point lies outside the clipping planes');
    tangent = Math.max(tangent, Math.max(Math.abs(p.x / camera.aspect), Math.abs(p.y)) / -p.z);
  }
  return MathUtils.radToDeg(2 * Math.atan(camera.zoom * tangent / (1 - 2 * margin)));
}
