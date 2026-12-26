import { Quaternion, type Vector2, Vector3 } from 'three';
import { TABLE, type Snapshot } from '../contracts';
import type { Motion } from './exposure';

// Optical clip against the displayed equipment, measured in metres.
// Dimensions mirror native/paddle/paddle.hpp and the host paddle meshes.
const width = .075, height = .079, depth = .006;
const radius = TABLE.ballRadius;

// Outside the ellipse, solve for its closest point in one quadrant.
// The two blade axes differ by just 4 mm. Three Newton steps from the
// radial intercept give sub-micron precision throughout the rim region.
function headDistance(d: Vector3, p: Vector3) {
  const x = Math.abs(p.x), y = Math.abs(p.y);
  d.set(0, 0, p.z - Math.max(-depth, Math.min(depth, p.z)));
  if ((x / width) ** 2 + (y / height) ** 2 <= 1) return;
  let angle = Math.atan2(y * width, x * height);
  const delta = height ** 2 - width ** 2;
  for (let i = 0; i < 3; ++i) {
    const c = Math.cos(angle), s = Math.sin(angle);
    angle -= (delta * c * s + width * x * s - height * y * c)
      / (delta * (c * c - s * s) + width * x * c + height * y * s);
  }
  d.x = p.x - Math.sign(p.x) * width * Math.cos(angle);
  d.y = p.y - Math.sign(p.y) * height * Math.sin(angle);
}

// Step along the optical path to the supporting plane of the nearest
// surface. A miss cannot shorten the interval on the other side of now.
function trim(interval: Vector2, source: Vector3, v: Vector3, seconds: number, q: Vector3, d: Vector3) {
  q.copy(source);
  let t = 0, sign = 0;
  for (let i = 0; i < 8; ++i) {
    headDistance(d, q);
    const distance = d.length(), dot = d.dot(v);
    if (i === 0) sign = Math.sign(-dot);
    if (!sign) return;
    if (distance <= radius + 1e-8) {
      if (sign > 0) interval.y = Math.min(interval.y, t / seconds);
      else interval.x = Math.max(interval.x, t / seconds);
      return;
    }
    if (dot * sign >= 0) return;
    t -= (distance - radius) * distance / dot;
    if (Math.abs(t) >= seconds * .5) return;
    q.copy(source).addScaledVector(v, t);
  }
}

export function bladeClipper() {
  const local = new Quaternion(), p = new Vector3(), v = new Vector3();
  const q = new Vector3(), d = new Vector3();
  const strokes = [0, 1].map(() => ({
    previous: new Vector3(), current: new Vector3(), velocity: new Vector3(),
  }));
  let last = -Infinity, now = -Infinity;
  function reset() {
    last = now = -Infinity;
  }
  function record(players?: Snapshot['players'], time = 0) {
    if (!players) return reset();
    const changed = now !== time;
    if (changed) {
      last = now;
      now = time;
    }
    for (const side of [0, 1] as const) {
      const { current, previous } = strokes[side];
      if (changed) previous.copy(current);
      current.copy(players[side].paddle);
    }
  }
  function clip(interval: Vector2, ball: Motion, seconds: number, players?: Snapshot['players']) {
    if (!players) return;
    const dt = now - last;
    const bound = .1 + seconds * .5 * (v.copy(ball.velocity).length() + 16);
    for (const side of [0, 1] as const) {
      const { rotation } = players[side];
      const { current, previous, velocity } = strokes[side];
      p.copy(ball.position).sub(current);
      if (p.lengthSq() > bound * bound) continue;
      local.copy(rotation).normalize().conjugate();
      p.applyQuaternion(local);
      v.copy(ball.velocity).applyQuaternion(local);
      // Also respect the static depth buffer. A retreating blade cannot
      // make its displayed rubber transparent to earlier samples.
      trim(interval, p, v, seconds, q, d);
      if (dt > 0 && dt <= .04) {
        velocity.subVectors(current, previous).multiplyScalar(1 / dt);
        const speed2 = velocity.lengthSq();
        if (speed2 > 1e-8 && speed2 <= 16 ** 2) {
          v.sub(velocity.applyQuaternion(local));
          trim(interval, p, v, seconds, q, d);
        }
      }
    }
  }
  return { clip, reset, record };
}
