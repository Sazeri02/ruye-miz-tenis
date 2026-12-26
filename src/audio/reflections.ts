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

export function directLevel(distance: number) {
  return 1 / (1 + 0.103 * Math.max(0, distance - 2))
}

export function standPaths(p: Vec3, view?: CourtView): ReturnPath[] {
  if (Math.abs(p.x) >= xPlane || Math.abs(p.z) >= zPlane) return []
  const { x, z } = view?.mic ?? { x: 0, z: 4 }
  const direct = Math.hypot(x - p.x, z - p.z, 1 - p.y)
  // A return taps the fader after direct attenuation. Undo it here
  // so equal-length paths get equal sound pressure. Calibrate to a
  // centre strike and limit gain close to the front row.
  const scaleAtSource = 0.20 * 4 * directLevel(4) / directLevel(direct)
  function image(ix: number, iz: number) {
    const dx = ix - x, dz = iz - z
    const distance = Math.hypot(dx, dz, 1 - p.y)
    return {
      seconds: (distance - direct) / 343,
      gain: scaleAtSource / Math.max(4, distance),
      pan: 0.85 * (dx * z - dz * x) / (4 * distance),
    }
  }
  const paths = [
    image(-2 * xPlane - p.x, p.z), image(2 * xPlane - p.x, p.z),
    image(p.x, -2 * zPlane - p.z), image(p.x, 2 * zPlane - p.z),
  ]
  paths.sort((a, b) => a.seconds - b.seconds)
  // A hard switch at the second path can move an entire return across
  // the listener. Taper in a 4 ms window around the selection boundary.
  // With a single pair crossing, cos² + sin² preserves reflected power.
  const cut = (paths[1].seconds + paths[2].seconds) / 2
  const active: ReturnPath[] = []
  let power = 0
  for (const path of paths) {
    const t = (path.seconds - cut) / 0.004 + 0.5
    if (t >= 1) break
    const weight = t <= 0 ? 1 : Math.cos(t * Math.PI / 2)
    power += weight ** 2
    path.gain *= weight
    active.push(path)
  }
  // Three-way ties can include two rows on the same side of the cut.
  const scale = Math.sqrt(2 / power)
  for (const path of active) path.gain *= scale
  return active
}
