import { TABLE } from '../contracts';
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


/**
 * Diagnostic projection in normalized, top-left display coordinates. Call after
 * the director sets the lens. Deliberately separate from the per-frame hot path.
 */
export function measureCourt(camera: PerspectiveCamera, bufferHeight: number, ball?: Vector3) {
  camera.updateWorldMatrix(true, false);
  function screen(p: Vector3) {
    p.project(camera);
    return { x: (p.x + 1) / 2, y: (1 - p.y) / 2, visible: Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) <= 1 };
  }
  const corners = [];
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    corners.push(screen(new Vector3(x * TABLE.width / 2, TABLE.height, z * TABLE.length / 2)));
  }
  const xs = corners.map(p => p.x), ys = corners.map(p => p.y);
  const depth = ball ? -ball.clone().applyMatrix4(camera.matrixWorldInverse).z : 0;
  return {
    corners,
    left: Math.min(...xs), right: Math.max(...xs),
    top: Math.min(...ys), bottom: Math.max(...ys),
    width: Math.max(...xs) - Math.min(...xs),
    net: [-1, 1].map(side => screen(new Vector3(side * (TABLE.width / 2 + .1525), TABLE.height + TABLE.netHeight, 0))),
    ballDiameterPx: depth > camera.near && depth < camera.far
      ? bufferHeight * camera.projectionMatrix.elements[5] * TABLE.ballRadius / depth : null,
  };
}
