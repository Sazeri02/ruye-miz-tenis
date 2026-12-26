import { Matrix4, Vector3, type PerspectiveCamera } from 'three';
import type { Motion } from './exposure';

function pose() {
  return {
    time: -Infinity, view: new Matrix4(), eye: new Vector3(), front: new Vector3(),
    camera: undefined as PerspectiveCamera | undefined,
  };
}

// Reproject a short backward extrapolation through the previous view. This
// estimates camera-relative speed without interpolating through collisions.
export function createCameraMotion() {
  let previous = pose(), current = pose();
  const velocity = new Vector3();
  const prior = new Vector3();
  function reset() {
    previous.time = current.time = -Infinity;
    previous.camera = current.camera = undefined;
  }
  function sample(ball: Motion, camera: PerspectiveCamera, now: number) {
    if (now !== current.time) {
      const swap = previous;
      previous = current;
      current = swap;
    }
    current.time = now;
    current.camera = camera;
    current.eye.setFromMatrixPosition(camera.matrixWorld);
    current.front.setFromMatrixColumn(camera.matrixWorld, 2);
    current.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const dt = now - previous.time;
    velocity.copy(ball.velocity);
    if (camera !== previous.camera || dt <= 0 || dt > 0.05 ||
        previous.eye.distanceToSquared(current.eye) >= 0.16 ||
        previous.front.dot(current.front) <= 0.97 || current.view.equals(previous.view)) return velocity;
    prior.copy(ball.position).addScaledVector(velocity, -dt)
      .applyMatrix4(previous.view).unproject(camera);
    return velocity.copy(ball.position).sub(prior).multiplyScalar(1 / dt);
  }
  return { sample, reset };
}
