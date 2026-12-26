import type { Vector2 } from 'three';
import { TABLE } from '../contracts';
import type { Motion } from './exposure';

const radius = TABLE.ballRadius;
const netMid = TABLE.height + TABLE.netHeight / 2;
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

// The same finite rectangle model as native/ball/solver.hpp, evaluated
// along the very short linear optical path. n is normal distance and u,v
// are signed clearances from the nearest pair of edges (positive outside).
function rectangle(
  interval: Vector2, seconds: number, topOnly: boolean,
  n: number, dn: number, u: number, du: number, v: number, dv: number,
) {
  const half = seconds / 2;
  if (n < 0 || n > radius + half * Math.abs(dn) ||
      u > radius + half * Math.abs(du) || v > radius + half * Math.abs(dv)) return;

  if (dn !== 0) {
    const t = -Math.max(0, n - radius) / dn;
    if (Math.abs(t) < half && u + du * t <= 0 && v + dv * t <= 0)
      limit(interval, t, seconds, dn < 0);
  }

  // Cylinders along both edges and sphere at their common corner. Test
  // the Voronoi region at contact to exclude the inside halves of rims.
  const nearU = u + half * Math.abs(du) >= 0;
  const nearV = v + half * Math.abs(dv) >= 0;
  if (nearU) {
    const b = u * du + n * dn;
    const t = crossing(du * du + dn * dn, b, u * u + n * n);
    if (Math.abs(t) < half && u + du * t >= 0 && v + dv * t <= 0 && (!topOnly || n + dn * t > 0))
      limit(interval, t, seconds, b < 0);
  }
  if (nearV) {
    const b = v * dv + n * dn;
    const t = crossing(dv * dv + dn * dn, b, v * v + n * n);
    if (Math.abs(t) < half && v + dv * t >= 0 && u + du * t <= 0 && (!topOnly || n + dn * t > 0))
      limit(interval, t, seconds, b < 0);
  }
  if (nearU && nearV) {
    const b = u * du + n * dn + v * dv;
    const t = crossing(du * du + dn * dn + dv * dv, b, u * u + n * n + v * v);
    if (Math.abs(t) < half && u + du * t >= 0 && v + dv * t >= 0 && (!topOnly || n + dn * t > 0))
      limit(interval, t, seconds, b < 0);
  }
}

// Restrict extrapolation, never infer a bounce or change the simulation.
// The interval uses fractions of the actual shutter after both travel caps.
export function clipShutter(interval: Vector2, { position: p, velocity: v }: Motion, seconds: number) {
  interval.set(-0.5, 0.5);
  const x = Math.abs(p.x), dx = p.x < 0 ? -v.x : v.x;
  const z = Math.abs(p.z), dz = p.z < 0 ? -v.z : v.z;
  rectangle(interval, seconds, true, p.y - TABLE.height, v.y,
    x - TABLE.width / 2, dx, z - TABLE.length / 2, dz);
  rectangle(interval, seconds, false, z, dz,
    x - netHalfWidth, dx, Math.abs(p.y - netMid) - TABLE.netHeight / 2, p.y < netMid ? -v.y : v.y);
}
