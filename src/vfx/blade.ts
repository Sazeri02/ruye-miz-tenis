import { Quaternion, type Vector2, Vector3 } from 'three';
import { TABLE, type Snapshot } from '../contracts';
import type { Motion } from './exposure';

// Optical clip against the displayed equipment, measured in metres.
// Dimensions mirror native/paddle/paddle.hpp and the host paddle meshes.
const width = .075, height = .079, depth = .006;
const radius = TABLE.ballRadius;

export function bladeClipper() {
  const local = new Quaternion(), p = new Vector3(), v = new Vector3();
  return function clip(interval: Vector2, ball: Motion, seconds: number, players?: Snapshot['players']) {
    if (!players) return;
    const half = seconds * .5;
    for (const { paddle, rotation } of players) {
      p.copy(ball.position).sub(paddle);
      const bound = .21 + half * v.copy(ball.velocity).length();
      if (p.lengthSq() > bound * bound) continue;
      local.copy(rotation).normalize().conjugate();
      p.applyQuaternion(local);
      v.applyQuaternion(local);
      const dz = p.z < 0 ? -v.z : v.z;
      if (!dz) continue;
      const time = -Math.max(0, Math.abs(p.z) - depth - radius) / dz;
      if (Math.abs(time) >= half) continue;
      const x = (p.x + v.x * time) / width;
      const y = (p.y + v.y * time) / height;
      if (x * x + y * y > 1) continue;
      if (dz < 0) interval.y = Math.min(interval.y, time / seconds);
      else interval.x = Math.max(interval.x, time / seconds);
    }
  };
}
