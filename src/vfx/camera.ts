import { Matrix4, Vector3, type PerspectiveCamera } from 'three';
import type { Motion } from './exposure';

function pose() {
  return {
    time: -Infinity, aspect: 0, view: new Matrix4(), projection: new Matrix4(), eye: new Vector3(), front: new Vector3(),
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
    current.aspect = camera.aspect;
    current.eye.setFromMatrixPosition(camera.matrixWorld);
    current.front.setFromMatrixColumn(camera.matrixWorld, 2);
    current.view.copy(camera.matrixWorldInverse);
    current.projection.copy(camera.projectionMatrix);
    const dt = now - previous.time;
    velocity.copy(ball.velocity);
    // A fast follow shot at 15 Hz can move 40 cm between frames. Bound
    // both the implied dolly speed and the usable history across a stall.
    const maxDolly = Math.min(0.65, dt * 12);
    // A resize changes framing instantly even for a completely stationary
    // subject. Never turn that change into a physical shutter sweep.
    if (camera !== previous.camera || previous.aspect !== current.aspect || dt <= 0 || dt > 0.1 + 1e-9 ||
        previous.eye.distanceToSquared(current.eye) > maxDolly * maxDolly ||
        previous.front.dot(current.front) <= 0.97 ||
        (current.view.equals(previous.view) && current.projection.equals(previous.projection))) return velocity;
    // Reconstruct only X and Y from the two perspective projections.
    // Keeping view-space Z in metres avoids a false impulse when near/far change.
    const from = previous.projection.elements, to = current.projection.elements;
    // A broadcast zoom can ease back at 24 degrees/s. A lens swap or
    // instantaneous view-offset change must not add to ball velocity.
    if (Math.abs(from[5] - to[5]) > 3 * dt * Math.min(from[5], to[5]) ||
        Math.abs(from[8] - to[8]) > 3 * dt || Math.abs(from[9] - to[9]) > 3 * dt) return velocity;
    prior.copy(ball.position).addScaledVector(velocity, -dt).applyMatrix4(previous.view);
    prior.x = (prior.x * from[0] + prior.z * (from[8] - to[8])) / to[0];
    prior.y = (prior.y * from[5] + prior.z * (from[9] - to[9])) / to[5];
    prior.applyMatrix4(camera.matrixWorld);
    return velocity.copy(ball.position).sub(prior).multiplyScalar(1 / dt);
  }
  return { sample, reset };
}
