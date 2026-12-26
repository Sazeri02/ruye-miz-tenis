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
  readonly #lastPole = new Vector3()
  readonly #normal = new Vector3()
  readonly #neutral = new Quaternion()
  readonly #swing = new Quaternion()
  readonly #previousAxis = new Vector3()
  #oriented = false

  reset() {
    this.#lastPole.set(0, 0, 0)
    this.#oriented = false
  }

  constructor(
    readonly upper: number,
    readonly lower: number,
  ) {
    if (!(upper > 0 && lower > 0 && Number.isFinite(upper + lower))) {
      throw new RangeError('Limb lengths must be finite and positive')
    }
  }

  /** Analytic two-bone IK. Bend is a direction, not a point. Returns unreachable distance in metres. */
  solve(start: Vector3, target: Vector3, bend: Vector3, dt = 1 / 240): number {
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
    const prev = this.#lastPole
    prev.addScaledVector(axis, -prev.dot(axis))
    // Project the previous bend onto the current hinge circle. At the pole
    // the preferred bend has no unique projection, so keep its last bearing.
    if (pole.lengthSq() < 1e-10) {
      if (prev.lengthSq() > 1e-10) pole.copy(prev)
      else {
        if (Math.abs(axis.x) < 0.8) pole.set(1, 0, 0)
        else pole.set(0, 1, 0)
        pole.addScaledVector(axis, -pole.dot(axis))
      }
    }
    pole.normalize()
    if (prev.lengthSq() > 1e-10 && dt >= 0 && dt < 0.2) {
      prev.normalize()
      const cos = prev.dot(pole)
      const sin = this.#normal.crossVectors(prev, pole).dot(axis)
      const angle = Math.atan2(Math.abs(sin) < 1e-10 ? 0 : sin, cos)
      const travel = dt * 15
      if (Math.abs(angle) > travel) pole.copy(prev).applyAxisAngle(axis, Math.sign(angle) * travel)
    }
    prev.copy(pole)
    hinge.copy(start).addScaledVector(axis, along).addScaledVector(pole, height)
    end.copy(start).addScaledVector(axis, reach)
    this.#orient(this.proximal, this.#dir.subVectors(hinge, start).normalize(), dt)
    this.#orient(this.distal, this.#dir.subVectors(end, hinge).normalize(), dt)
    this.#oriented = true
    return end.distanceTo(target)
  }

  #orient(rotation: Quaternion, direction: Vector3, dt: number) {
    const neutral = this.#neutral.setFromUnitVectors(down, direction)
    if (!this.#oriented || dt < 0 || dt >= 0.2) {
      rotation.copy(neutral)
      return
    }
    // The shortest arc from down becomes ambiguous as the forearm
    // points straight up. Carry the previous frame along the current
    // segment, then relax only the roll around its axis.
    const prior = this.#previousAxis.copy(down).applyQuaternion(rotation)
    const swing = this.#swing.setFromUnitVectors(prior, direction)
    rotation
      .premultiply(swing)
      .normalize()
      .rotateTowards(neutral, 8 * dt)
  }
}
const down = new Vector3(0, -1, 0)
