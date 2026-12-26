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

// Intersection with a circular cross-section (rim) or sphere (corner).
// Ignore tangent passes. Use the root nearest the instant of the frame.
function crossing(a: number, b: number, distance2: number) {
  const c = Math.max(0, distance2 - radius * radius);
  const discriminant = b * b - a * c;
  return discriminant > 0 ? -c / (b + Math.sign(b) * Math.sqrt(discriminant)) : Infinity;
}

function clipRim(interval: Vector2, { position: p, velocity: v }: Motion, seconds: number) {
  const half = seconds / 2;
  const y = p.y - TABLE.height;
  if (y < 0 || y > radius + half * Math.abs(v.y)) return;
  const x = Math.abs(p.x) - TABLE.width / 2;
  const z = Math.abs(p.z) - TABLE.length / 2;
  const vx = Math.sign(p.x) * v.x, vz = Math.sign(p.z) * v.z;
  const nearX = Math.abs(x) <= radius + half * Math.abs(vx);
  const nearZ = Math.abs(z) <= radius + half * Math.abs(vz);
  if (!nearX && !nearZ) return;
  // Only accept the portion of each primitive outside the playing surface
  // and above the rim. Never clip a shot passing underneath the table.
  if (nearX) {
    const t = crossing(vx * vx + v.y * v.y, x * vx + y * v.y, x * x + y * y);
    if (Math.abs(t) < half && x + vx * t >= 0 && z + vz * t <= 0 && y + v.y * t > 0)
      limit(interval, t, seconds, x * vx + y * v.y < 0);
  }
  if (nearZ) {
    const t = crossing(vz * vz + v.y * v.y, z * vz + y * v.y, z * z + y * y);
    if (Math.abs(t) < half && z + vz * t >= 0 && x + vx * t <= 0 && y + v.y * t > 0)
      limit(interval, t, seconds, z * vz + y * v.y < 0);
  }
  if (nearX && nearZ) {
    const approach = x * vx + y * v.y + z * vz;
    const t = crossing(vx * vx + v.y * v.y + vz * vz, approach, x * x + y * y + z * z);
    if (Math.abs(t) < half && x + vx * t >= 0 && z + vz * t >= 0 && y + v.y * t > 0)
      limit(interval, t, seconds, approach < 0);
  }
}

// Restrict extrapolation, never infer a bounce or change the simulation.
// The interval uses fractions of the actual shutter after both travel caps.
export function clipShutter(interval: Vector2, motion: Motion, seconds: number) {
  const { position: p, velocity: v } = motion;
  interval.set(-0.5, 0.5);
  const half = seconds / 2;
  if (v.y !== 0 && p.y >= TABLE.height) {
    const t = -Math.max(0, p.y - TABLE.height - radius) / v.y;
    if (Math.abs(t) < half && Math.abs(p.x + t * v.x) <= TABLE.width / 2 &&
        Math.abs(p.z + t * v.z) <= TABLE.length / 2) limit(interval, t, seconds, v.y < 0);
  }

  clipRim(interval, motion, seconds);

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
  const t = crossing(a, b, y * y + p.z * p.z);
  if (Math.abs(t) < half && y + t * v.y >= 0 &&
      Math.abs(p.x + t * v.x) <= netHalfWidth) limit(interval, t, seconds, b < 0);
}
