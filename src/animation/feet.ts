import { Vector3 } from 'three'
import { HZ, type Vec3 } from '../contracts'

export const ankleHeight = 0.083
const toeOut = 0.14
const splitDepth = 0.023
const splitWindow = 36
const takeoff = 10
const flightTicks = 16
const landing = takeoff + flightTicks
const launchSpeed = (0.5 * 9.81 * flightTicks) / HZ

// Match the velocity of the ballistic lift at both ends. The knees
// extend just before liftoff, hold through flight and yield on landing.
// The extra settling time affects only posture, never foot placement.
function splitCompression(age: number, from: number) {
  if (age < 0) return 0
  if (age < takeoff) {
    const u = age / takeoff
    const launch = (launchSpeed * takeoff) / HZ
    return from + u * u * ((splitDepth - from) * (3 - 2 * u) + launch * (1 - u))
  }
  if (age <= landing) return splitDepth
  const settle = 26
  const u = Math.max(0, 1 - (age - landing) / settle)
  return u * u * (splitDepth * (3 - 2 * u) + ((launchSpeed * settle) / HZ) * (1 - u))
}

class Foot {
  readonly anchor = new Vector3()
  readonly goal = new Vector3()
  readonly from = new Vector3()
  readonly local = new Vector3()
  yaw = 0
  pitch = 0
  #landing = 0
  #takeoff = 0
  #stride = 0
  #lift = 0
  start = -Infinity
  duration = 0
  swing = false
  constructor(readonly sign: number) {}
  align(root: Vec3, dir: number) {
    this.anchor.set(root.x + dir * this.sign * 0.32, ankleHeight, root.z + dir * this.sign * 0.065)
    this.swing = false
    this.yaw = -this.sign * toeOut
    this.pitch = 0
  }

  sample(root: Vec3, dir: number, t: number, vx: number, vz: number, dt: number) {
    if (this.swing) {
      const f = Math.min(1, (t - this.start) / this.duration)
      // Re-estimate the plant from current travel while the foot is
      // airborne. Ease out changes to the landing as the heel descends.
      const lead = (1.26 - f) * this.duration
      const gain = (1 - f * f) * (1 - Math.pow(0.64, dt * HZ))
      this.goal.x += gain * (root.x + dir * this.sign * 0.32 + vx * lead - this.goal.x)
      this.goal.z += gain * (root.z + dir * this.sign * 0.065 + vz * lead - this.goal.z)
      const weight = f * f * (3 - 2 * f)
      // Distribute travel across the middle half of the step. A short
      // acceleration and braking phase give zero endpoint velocity and
      // reduce the high mid-swing speed of a cubic on long strides.
      const edge = Math.min(f, 1 - f)
      const distance = edge < 0.25 ? 2 * edge * edge : edge - 0.125
      const travel = distance / 0.75
      this.anchor.lerpVectors(this.from, this.goal, f < 0.5 ? travel : 1 - travel)
      this.yaw = this.#takeoff * (1 - weight) + this.#landing * weight
      // Heel rises first, toe lifts before plant. Bound by the same
      // clearance envelope as the ankle so neither end clips the court.
      this.pitch = this.#stride * (f - 0.5) * 0.44 * 16 * f * f * (1 - f) * (1 - f)
      this.anchor.y += this.#lift * 16 * f * f * (1 - f) * (1 - f)
      this.swing = f < 1
    }
    this.local.set((this.anchor.x - root.x) * dir, this.anchor.y, (this.anchor.z - root.z) * dir)
    return Math.hypot(this.local.x - this.sign * 0.32, this.local.z - this.sign * 0.065)
  }

  nearLanding(t: number) {
    return t - this.start >= 0.56 * this.duration
  }

  step(root: Vec3, dir: number, t: number, vx: number, vz: number, speed: number) {
    this.duration = Math.max(0.083, Math.min(0.145, 0.24 / Math.max(0.01, speed)))
    this.duration = Math.round(this.duration * HZ) / HZ
    this.from.copy(this.anchor)
    this.#takeoff = this.yaw
    this.#landing =
      -this.sign * (toeOut + Math.min(0.34, Math.max(-0.09, 0.095 * vx * dir * this.sign)))
    // Keep adjustment steps low. In reverse the toe leaves first and
    // receives the weight before the heel, opposite to a forward lunge.
    const travel = Math.hypot(vx, vz)
    const amplitude = Math.min(1, travel / 1.85)
    const retreat = Math.max(0, (dir * vz) / Math.max(0.01, travel))
    this.#lift = 0.018 + 0.03 * amplitude * amplitude * (3 - 2 * amplitude)
    this.#stride = amplitude * (1 - 2 * retreat)
    this.start = t
    this.swing = true
    const lead = 1.26 * this.duration
    this.goal.set(
      root.x + dir * this.sign * 0.32 + vx * lead,
      ankleHeight,
      root.z + dir * this.sign * 0.065 + vz * lead,
    )
  }
}

/** Feet stay fixed in court space while loaded. Only rendered pose is stateful. */
export class Footwork {
  readonly left = new Foot(-1)
  readonly right = new Foot(1)
  readonly #previous = new Vector3()
  readonly #sample = new Vector3()
  readonly #from = new Vector3()
  #time = -Infinity
  #vx = 0
  #vz = 0
  #ax = 0
  #az = 0
  drive = 0
  depth = 0
  load = 0
  #next = 1
  #split = -Infinity
  #splitFrom = 0
  #plantedUntil = -Infinity
  #cancelled = -Infinity
  #cancelLoad = 0
  splitLift = 0
  splitLoad = 0

  // The v1 packet contains the root on the court, not the native lift.
  // Mirror locomotion.cpp's split window after an opponent paddle event.
  split(tick: number) {
    if (
      tick < this.#plantedUntil ||
      tick - this.#split <= splitWindow ||
      this.left.swing ||
      this.right.swing ||
      Math.hypot(this.#vx, this.#vz) >= 1.2
    )
      return
    // Continue from the knee bend already visible before the strike.
    this.#splitFrom = this.splitLoad
    this.#split = tick
  }

  plant(tick: number, duration: number) {
    this.#plantedUntil = tick + duration
    this.#cancelSplit(tick)
  }

  #loadAt(tick: number) {
    const release = Math.max(0, Math.min(1, 1 - (tick - this.#cancelled) / 16))
    return Math.max(
      splitCompression(tick - this.#split, this.#splitFrom),
      this.#cancelLoad * release * release * (3 - 2 * release),
    )
  }

  #cancelSplit(tick: number) {
    if (tick < this.#split || tick > this.#split + takeoff) return
    // An early return command can interrupt the compression before
    // takeoff. Both events may fall between the same pair of frames.
    this.#cancelLoad = this.#loadAt(tick)
    this.#cancelled = tick
    this.#split = -Infinity
  }

  reset() {
    this.#time = this.#split = this.#plantedUntil = this.#cancelled = -Infinity
    this.#splitFrom = this.#cancelLoad = this.splitLift = this.splitLoad = 0
    // An event can precede the first pose after a replay rewind. Do
    // not let stale sprint velocity or a raised foot veto that split.
    this.#vx = this.#vz = 0
    this.left.swing = this.right.swing = false
  }

  update(root: Vec3, dir: number, tick: number, brace = 0) {
    // Bound the gait evaluation interval, including after a slow render.
    // Interpolate only presentation positions between observed roots.
    const dt = tick - this.#time * HZ
    if (
      dt > 1.001 &&
      dt <= HZ * 0.2 &&
      this.#previous.distanceTo(root) < 0.55 &&
      (this.left.swing || this.right.swing || !this.#previous.equals(root))
    ) {
      const count = Math.ceil(dt - 1e-6)
      this.#from.copy(this.#previous)
      for (let i = 1; i < count; i++) {
        this.#advance(
          this.#sample.lerpVectors(this.#from, root, i / count),
          dir,
          tick - dt * (1 - i / count),
        )
      }
    }
    this.#advance(root, dir, tick)
    this.splitLoad = this.#loadAt(tick)
    // A cancelled launch still consumes the read. Keep it out for the
    // full split window so the knees cannot dip twice on the same ball.
    if (tick - Math.max(this.#split, this.#cancelled) > splitWindow)
      this.splitLoad = Math.max(this.splitLoad, brace * (1 - this.load))
  }

  #advance(root: Vec3, dir: number, tick: number) {
    const t = tick / HZ,
      dt = t - this.#time
    const dx = root.x - this.#previous.x,
      dz = root.z - this.#previous.z
    const { left, right } = this
    if (dt < 0 || dt > 0.2 || Math.hypot(dx, dz) > 0.55) {
      left.align(root, dir)
      right.align(root, dir)
      this.#vx = this.#vz = 0
      this.#ax = this.#az = this.drive = this.depth = this.load = 0
      this.#next = 1
    } else if (dt > 0) {
      const mix = 1 - Math.exp(-dt * 44)
      const vx = this.#vx,
        vz = this.#vz
      this.#vx += mix * (dx / dt - this.#vx)
      this.#vz += mix * (dz / dt - this.#vz)
      // Estimate braking from observed momentum. The v1 snapshot does not
      // carry biomechanics' load fields, so this is a presentation cue.
      const follow = 1 - Math.exp(-dt * 18)
      this.#ax += follow * ((this.#vx - vx) / dt - this.#ax)
      this.#az += follow * ((this.#vz - vz) / dt - this.#az)
      // A new lateral command during retreat changes acceleration on
      // a single tick. Let the trunk respond over the next few frames
      // while the root and planted shoes stay on the observed path.
      const brace = 1 - Math.exp(-dt * 32)
      this.drive += brace * (dir * Math.tanh(0.24 * this.#vx + 0.063 * this.#ax) - this.drive)
      this.depth += brace * (dir * Math.tanh(0.27 * this.#vz + 0.058 * this.#az) - this.depth)
      const effort = Math.min(
        1,
        Math.hypot(this.#vx, this.#vz) / 4 + Math.hypot(this.#ax, this.#az) / 38,
      )
      this.load += follow * (effort - this.load)
    }
    this.#time = t
    this.#previous.copy(root)
    const l = left.sample(root, dir, t, this.#vx, this.#vz, dt)
    const r = right.sample(root, dir, t, this.#vx, this.#vz, dt)
    const speed = Math.hypot(this.#vx, this.#vz)
    const age = tick - this.#split
    const flight = Math.max(0, Math.min(flightTicks, age - takeoff)) / HZ
    this.splitLift = 0.5 * 9.81 * flight * (flightTicks / HZ - flight)
    if (age > takeoff && age < landing) return
    const threshold = speed > 0.15 ? 0.048 : 0.078
    const release = Math.max(0.145, 0.2 - speed * 0.013)
    let foot: Foot | undefined
    if (!left.swing && !right.swing && Math.max(l, r) > threshold) {
      if (Math.abs(l - r) < 0.005 && Math.abs(this.#vx) > 0.1) this.#next = Math.sign(this.#vx) * dir
      foot = (this.#next === 1 && r > threshold) || l <= threshold ? right : left
    } else if (!left.swing && l > release && right.nearLanding(t)) foot = left
    else if (!right.swing && r > release && left.nearLanding(t)) foot = right
    // Once lateral momentum has settled, take one low realignment
    // step per turned shoe. Do not swivel a planted foot in place.
    if (!foot && speed < 0.08 && !left.swing && !right.swing) {
      const lTurn = Math.abs(left.yaw - toeOut)
      const rTurn = Math.abs(right.yaw + toeOut)
      if (Math.max(lTurn, rTurn) > 0.055) foot = lTurn > rTurn ? left : right
    }
    if (foot) {
      this.#cancelSplit(tick)
      const instantaneous = dt > 0 ? Math.hypot(dx, dz) / dt : 0
      foot.step(root, dir, t, this.#vx, this.#vz, Math.max(speed, instantaneous))
      this.#next = -foot.sign
    }
  }

  // Drop the hips during wide reaches to keep support feet loaded.
  constrain(hips: Vector3, hipOffset: Vector3, length: number, sign: number) {
    const target = (sign === 1 ? this.right : this.left).local
    const dx = hips.x + hipOffset.x - target.x
    const dz = hips.z + hipOffset.z - target.z
    const available = Math.sqrt(Math.max(0, length * length - dx * dx - dz * dz))
    hips.y = Math.min(hips.y, Math.max(0.65, target.y + available - 0.005))
  }
}
