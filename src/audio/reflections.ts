import type { Vec3 } from '../contracts'
import type { CourtView } from './view'

export interface ReturnPath {
  seconds: number
  gain: number
  pan: number
}

// Approximate the first seating section on each side with a vertical
// reflecting plane. Arena dimensions in metres from arena/court and
// arena/stands. This is an acoustic proxy for a distributed scatterer.
const xPlane = 8.4 / 2 + 2.15
const zPlane = 15.4 / 2 + 2.15

export function standPaths(p: Vec3, view?: CourtView): ReturnPath[] {
  if (Math.abs(p.x) >= xPlane || Math.abs(p.z) >= zPlane) return []
  const { x, z } = view?.mic ?? { x: 0, z: 4 }
  const direct = Math.hypot(x - p.x, z - p.z, 1 - p.y)
  function image(ix: number, iz: number) {
    const dx = ix - x, dz = iz - z
    const distance = Math.hypot(dx, dz, 1 - p.y)
    return {
      seconds: (distance - direct) / 343,
      gain: 0.20 * direct / distance,
      pan: 0.85 * (dx * z - dz * x) / (4 * distance),
    }
  }
  const paths = [
    image(-2 * xPlane - p.x, p.z), image(2 * xPlane - p.x, p.z),
    image(p.x, -2 * zPlane - p.z), image(p.x, 2 * zPlane - p.z),
  ]
  return paths.sort((a, b) => a.seconds - b.seconds).slice(0, 2)
}
