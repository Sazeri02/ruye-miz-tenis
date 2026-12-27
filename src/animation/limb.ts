import { Quaternion, Vector3 } from 'three'

// Outputs are owned by the rig, reused at render rate and expressed in rig space.
export class Limb {
  readonly minReach: number
  readonly maxReach: number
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
    openingDegrees?: readonly [minimum: number, maximum: number],
  ) {
    if (!(upper > 0 && lower > 0 && Number.isFinite(upper + lower))) {
      throw new RangeError('Limb lengths must be finite and positive')
    }
    if (openingDegrees) {
      const [min, max] = openingDegrees
      if (!(0 < min && min < max && max < 180)) {
        throw new RangeError('Joint opening must increase between 0 and 180 degrees')
      }
      // The included angle is 180° at full extension. Convert once so
      // the torso, support constraints and solver use the same radii.
      const radius = (angle: number) =>
        Math.hypot(upper - lower, 2 * Math.sqrt(upper * lower) * Math.sin(angle * Math.PI / 360))
      this.minReach = radius(min)
      this.maxReach = radius(max)
    } else {
      const margin = Math.min(upper, lower) * 0.001
      this.minReach = Math.abs(upper - lower) + margin
      this.maxReach = upper + lower - margin
    }
  }

  /** Ease into the ends of the range when the shoulder can move. */
  preferredReach(distance: number, reserve = 0) {
    // Quadratic joins match both the unit slope of free travel and the
    // zero slope at the stops. Keep the two blends disjoint even when
    // a short limb cannot provide all the requested blade clearance.
    const band = (this.maxReach - this.minReach) / 8
    const near = this.minReach + 0.2 * band
    const far = this.maxReach - 0.2 * band - Math.max(0, Math.min(4 * band, reserve))
    if (distance < near + band)
      return near + Math.max(0, distance - near + band) ** 2 / (4 * band)
    if (distance > far - band)
      return far - Math.max(0, far - distance + band) ** 2 / (4 * band)
    return distance
  }

  /** Analytic two-bone IK. Bend is a direction, not a point. Returns unreachable distance in metres. */
  solve(start: Vector3, target: Vector3, bend: Vector3, dt = 1 / 240): number {
    const { upper: a, lower: b, hinge, end } = this
    const offset = this.#dir.subVectors(target, start)
    const distance = offset.length()
    const axis = this.#axis
    // A target exactly on the pivot has no bearing. Keep the last
    // direction during playback and use a fixed fallback after a seek.
    const continuous = this.#oriented && dt >= 0 && dt < 0.2
    if (distance > 1e-9) {
      offset.divideScalar(distance)
      if (continuous && distance < this.minReach) {
        // Inside the folded radius a target can cross the pivot in a
        // millimetre. Turn around the inner sphere and reduce the allowed
        // angular lag to zero as the target becomes reachable again.
        const arc = this.#swing.setFromUnitVectors(axis, offset)
        const turn = this.#neutral.identity()
        const lag = Math.PI * (1 - distance / this.minReach)
        axis.applyQuaternion(turn.rotateTowards(arc, Math.max(15 * dt, turn.angleTo(arc) - lag)))
      } else axis.copy(offset)
    } else if (!continuous) axis.set(0, 0, -1)

    const reach = Math.max(this.minReach, Math.min(this.maxReach, distance))
    const along = (a * a - b * b + reach * reach) / (2 * reach)
    const height = Math.sqrt(Math.max(0, a * a - along * along))
    const pole = this.#pole.copy(bend).addScaledVector(axis, -bend.dot(axis))
    const prev = this.#lastPole
    prev.addScaledVector(axis, -prev.dot(axis))
    // Project the previous bend onto the current hinge circle. At the pole
    // the preferred bend has no unique projection, so keep its last bearing.
    if (pole.lengthSq() < 1e-10) {
      if (continuous && prev.lengthSq() > 1e-10) pole.copy(prev)
      else {
        if (Math.abs(axis.x) < 0.8) pole.set(1, 0, 0)
        else pole.set(0, 1, 0)
        pole.addScaledVector(axis, -pole.dot(axis))
      }
    }
    pole.normalize()
    if (continuous && prev.lengthSq() > 1e-10) {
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
