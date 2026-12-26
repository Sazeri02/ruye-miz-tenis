import type { PerspectiveCamera } from 'three'
import type { Vec3 } from '../contracts'

// Capture the last live lens without moving or parenting the scene camera.
// In particular a winner close-up must not reverse the stereo image of the
// preceding exchange. Constrain off-screen effects to keep mono headroom.
export class CourtView {
  private scale = 0
  private shift = 0
  private view = new Float64Array(16)

  follow(camera: PerspectiveCamera) {
    const matrix = camera?.matrixWorldInverse?.elements
    const lens = camera?.projectionMatrix?.elements
    this.scale = 0
    if (!matrix || !lens || !(lens[0] > 0)) return
    this.view.set(matrix)
    this.scale = lens[0]
    this.shift = lens[8]
  }

  pan(p: Vec3, fallback: number) {
    if (!this.scale) return fallback
    const m = this.view
    const x = m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12]
    const depth = -(m[2] * p.x + m[6] * p.y + m[10] * p.z + m[14])
    if (depth < 0.1) return fallback
    const pan = this.scale * x / depth - this.shift
    return Number.isFinite(pan) ? Math.min(0.82, Math.max(-0.82, pan)) : fallback
  }
}
