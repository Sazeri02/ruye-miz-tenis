import { PerspectiveCamera, Vector3, MathUtils } from 'three'
import type { ReplayShot } from './replay'

export type Anchor = Readonly<{ x: number; y: number; z: number }>
export type End = 1 | -1
export type CameraCue =
  | { shot: 'wide' }
  | { shot: 'player'; player: Anchor }
  | { shot: 'reaction'; player: Anchor; elapsed: number }
  | { shot: ReplayShot; impact: Anchor; ball: Anchor; relativeTime: number }

export interface Insets {
  /** Fractions of the viewport reserved for a score strip or other overlays. */
  top: number
  bottom: number
  left: number
  right: number
}

const margins: Insets = { top: 0.08, bottom: 0.06, left: 0.05, right: 0.05 }

function box(x: number, low: number, high: number, z: number) {
  const corners = []
  for (const i of [-x, x]) for (const j of [low, high]) for (const k of [-z, z]) {
    corners.push(new Vector3(i, j, k))
  }
  return corners
}

// Feet and far headroom drive the vertical bounds. Allow more height
// for the lob than for the players near the ends.
const court = [...box(1.8, 0, 2.05, 2.65), ...box(1.15, 0.76, 2.55, 1.37)]
const table = box(0.92, 0.76, 1.55, 1.37)

/** Reuses one unparented camera. No timers, input handlers or simulation writes. */
export class BroadcastRig {
  private readonly target = new Vector3()
  private readonly scratch = new Vector3()

  constructor(readonly end: End = 1, readonly camera = new PerspectiveCamera(30, 16 / 9, 0.05, 120)) {}

  frame(cue: CameraCue, aspect: number, safe: Insets = margins): PerspectiveCamera {
    const camera = this.camera
    if (aspect > 0 && Number.isFinite(aspect)) camera.aspect = aspect
    const eye = camera.position
    const aim = this.target
    const side = this.end
    let fov: number
    let bounds: readonly Vector3[] | undefined
    switch (cue.shot) {
      case 'wide':
        eye.set(1.05 * side, 6.35, 9.4 * side)
        aim.set(0, 0.77, 0.15 * side)
        fov = 24
        bounds = court
        break
      case 'player': {
        const x = MathUtils.clamp(cue.player.x, -1.8, 1.8)
        eye.set(x * 0.78 + 0.62 * side, 2.17, 4.45 * side)
        aim.set(x * 0.24, 0.99, 0)
        fov = 35
        bounds = table
        break
      }
      case 'reaction': {
        const push = MathUtils.smoothstep(cue.elapsed, 0, 2.5)
        eye.set(side * (4.7 - push * 0.34), 1.48, 0)
        aim.set(cue.player.x, cue.player.y + 1.44, cue.player.z)
        fov = MathUtils.radToDeg(2 * Math.atan(0.78 / eye.distanceTo(aim)))
        break
      }
      case 'approach':
        eye.set(5.65 * side, 2.88, side * 3.9)
        aim.set(0, 0.9, 0)
        fov = 28
        bounds = table
        break
      case 'contact': {
        const { x, y, z } = cue.impact
        eye.set(4.4 * side, 1.29, z * 0.43)
        aim.set(x, y, z)
        fov = MathUtils.radToDeg(2 * Math.atan(0.63 / eye.distanceTo(aim)))
        break
      }
      case 'follow':
        eye.set(side * 4.75, 1.74, side * 0.8)
        aim.set(cue.ball.x * 0.2, 1.04, MathUtils.clamp(cue.ball.z, -2, 2) * 0.32)
        fov = 27
        bounds = table
        break
    }
    camera.lookAt(aim)
    camera.updateMatrixWorld()
    let tangent = Math.tan(MathUtils.degToRad(fov / 2))
    if (bounds) {
      for (const point of bounds) {
        const { x, y, z } = this.scratch.copy(point).applyMatrix4(camera.matrixWorldInverse)
        const width = 1 - 2 * MathUtils.clamp(x < 0 ? safe.left : safe.right, 0, 0.4)
        const height = 1 - 2 * MathUtils.clamp(y < 0 ? safe.bottom : safe.top, 0, 0.4)
        tangent = Math.max(tangent, Math.abs(x) / (-z * camera.aspect * width), Math.abs(y) / (-z * height))
      }
    } else {
      tangent /= Math.min(camera.aspect, 1)
    }
    camera.fov = MathUtils.radToDeg(2 * Math.atan(tangent))
    camera.updateProjectionMatrix()
    return camera
  }
}
