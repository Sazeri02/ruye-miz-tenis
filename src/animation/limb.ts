import { Quaternion, Vector3 } from 'three'

// Outputs are owned by the rig, reused at render rate and expressed in rig space.
export class Limb {
  readonly hinge = new Vector3()
  readonly end = new Vector3()
  readonly proximal = new Quaternion()
  readonly distal = new Quaternion()
  readonly #axis = new Vector3()
  readonly #pole = new Vector3()
  readonly #dir = new Vector3()

  constructor(
    readonly upper: number,
    readonly lower: number,
  ) {
    if (!(upper > 0 && lower > 0 && Number.isFinite(upper + lower))) {
      throw new RangeError('Limb lengths must be finite and positive')
    }
  }

  /** Analytic two-bone IK. Bend is a direction, not a point. Returns unreachable distance in metres. */
  solve(start: Vector3, target: Vector3, bend: Vector3): number {
    const { upper: a, lower: b, hinge, end } = this
    const axis = this.#axis.subVectors(target, start)
    const distance = axis.length()
    if (distance > 1e-9) axis.divideScalar(distance)
    else axis.set(0, 0, -1)

    // Preserve a slight bend at full extension and avoid division by zero when folded.
    const margin = Math.min(a, b) * 0.001
    const reach = Math.max(Math.abs(a - b) + margin, Math.min(a + b - margin, distance))
    const along = (a * a - b * b + reach * reach) / (2 * reach)
    const height = Math.sqrt(Math.max(0, a * a - along * along))
    const pole = this.#pole.copy(bend).addScaledVector(axis, -bend.dot(axis))
    if (pole.lengthSq() < 1e-10) {
      if (Math.abs(axis.x) < 0.8) pole.set(1, 0, 0)
      else pole.set(0, 1, 0)
      pole.addScaledVector(axis, -pole.dot(axis))
    }
    hinge.copy(start).addScaledVector(axis, along).addScaledVector(pole.normalize(), height)
    end.copy(start).addScaledVector(axis, reach)
    this.proximal.setFromUnitVectors(down, this.#dir.subVectors(hinge, start).normalize())
    this.distal.setFromUnitVectors(down, this.#dir.subVectors(end, hinge).normalize())
    return end.distanceTo(target)
  }
}
const down = new Vector3(0, -1, 0)
