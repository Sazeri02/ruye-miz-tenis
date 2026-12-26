import type { Vector2 } from 'three';
import { TABLE } from '../contracts';
import type { Motion } from './exposure';

const radius = TABLE.ballRadius;
const tape = TABLE.height + TABLE.netHeight;
// Net overhang on each side, matching native/ball/solver.hpp.
const netHalfWidth = TABLE.width / 2 + 0.1525;

function limit(interval: Vector2, time: number, seconds: number, approaching: boolean) {
  const fraction = time / seconds;
  if (approaching) interval.y = Math.min(interval.y, Math.max(0, fraction));
  else interval.x = Math.max(interval.x, Math.min(0, fraction));
}

// Restrict extrapolation, never infer a bounce or change the simulation.
// The interval uses fractions of the actual shutter after both travel caps.
export function clipShutter(interval: Vector2, { position: p, velocity: v }: Motion, seconds: number) {
  interval.set(-0.5, 0.5);
  const half = seconds / 2;
  if (v.y !== 0 && p.y >= TABLE.height) {
    const t = -Math.max(0, p.y - TABLE.height - radius) / v.y;
    if (Math.abs(t) < half && Math.abs(p.x + t * v.x) <= TABLE.width / 2 &&
        Math.abs(p.z + t * v.z) <= TABLE.length / 2) limit(interval, t, seconds, v.y < 0);
  }

  if (Math.abs(p.z) > radius + Math.abs(v.z) * half ||
      p.y > tape + radius + Math.abs(v.y) * half) return;
  // Flat portion of the net. Either side can approach or depart.
  const speed = p.z < 0 ? -v.z : v.z;
  if (speed !== 0) {
    const t = -Math.max(0, Math.abs(p.z) - radius) / speed;
    const y = p.y + t * v.y;
    if (Math.abs(t) < half && y >= TABLE.height && y <= tape &&
        Math.abs(p.x + t * v.x) <= netHalfWidth) limit(interval, t, seconds, speed < 0);
  }

  // A grazing shot sees a rounded exclusion region above the top cord.
  const y = p.y - tape;
  if (y + Math.abs(v.y) * half <= 0) return;
  const a = v.y * v.y + v.z * v.z;
  const b = y * v.y + p.z * v.z;
  const c = Math.max(0, y * y + p.z * p.z - radius * radius);
  const discriminant = b * b - a * c;
  if (!a || discriminant <= 0) return;
  const t = (-b + Math.sign(b) * Math.sqrt(discriminant)) / a;
  if (Math.abs(t) < half && y + t * v.y >= 0 &&
      Math.abs(p.x + t * v.x) <= netHalfWidth) limit(interval, t, seconds, b < 0);
}
