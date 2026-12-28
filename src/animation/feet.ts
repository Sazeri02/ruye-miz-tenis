import { Vector3 } from 'three'
import { HZ, type Vec3 } from '../contracts'

export const ankleHeight = 0.083
const toeOut = 0.14
const halfStance = 0.32
const stagger = 0.065
// Presentation choices. The reference ledger reports root ranges but
// has no shoe trajectories. Distances here are in court metres.
const landingLead = 1.16 // fraction of step duration from takeoff
const unload = 0.1 // reserve this fraction at each end for sole roll
const travelWindow = 1 - 2 * unload

// Native split window, relative to the opponent's paddle event.
const takeoff = 10
const airborneTicks = 16
const touchdown = takeoff + airborneTicks
const splitDuration = 36
const splitSpeedLimit = 1.2

function smooth(value: number) {
  const u = Math.max(0, Math.min(1, value))
  return u * u * (3 - 2 * u)
}

class Foot {
  readonly anchor = new Vector3()
  readonly goal = new Vector3()
  readonly from = new Vector3()
  readonly local = new Vector3()
  yaw = 0
  pitch = 0
  roll = 0
  #landing = 0
  #takeoff = 0
  #stride = 0
  #bank = 0
  #lift = 0
  start = -Infinity
  duration = 0
  swing = false
  constructor(readonly sign: number) {}
  align(root: Vec3, dir: number) {
    this.anchor.set(
      root.x + dir * this.sign * halfStance,
      ankleHeight,
      root.z + dir * this.sign * stagger,
    )
    this.from.copy(this.anchor)
    this.goal.copy(this.anchor)
    this.start = -Infinity
    this.duration = 0
    this.swing = false
    this.yaw = -this.sign * toeOut
    this.pitch = this.roll = 0
  }

  #heading(vx: number, dir: number) {
    return -this.sign * (toeOut + Math.min(0.34, Math.max(-0.09, 0.095 * vx * dir * this.sign)))
  }

  sample(root: Vec3, dir: number, t: number, vx: number, vz: number, dt: number) {
    if (this.swing) {
      const progress = (t - this.start) / this.duration
      const f = progress >= 1 - 1e-8 ? 1 : progress
      // Re-estimate the plant from current travel while the foot is
      // airborne. Ease out changes to the landing as the heel descends.
      const lead = (landingLead - f) * this.duration
      const gain = (1 - f * f) * (1 - Math.pow(0.64, dt * HZ)) * smooth((1 - unload - f) / 0.25)
      this.goal.x += gain * (root.x + dir * this.sign * halfStance + vx * lead - this.goal.x)
      this.goal.z += gain * (root.z + dir * this.sign * stagger + vz * lead - this.goal.z)
      this.#landing += gain * (this.#heading(vx, dir) - this.#landing)

      // Unload the sole before translating or turning it. Mirror this
      // interval at touchdown so the target is fixed as weight returns.
      const edge = Math.min(f, 1 - f)
      const moving = Math.max(0, edge - unload)
      const ramp = 0.12
      const distance = moving < ramp ? moving * moving / (2 * ramp) : moving - ramp / 2
      const travel = distance / (travelWindow - ramp)
      this.anchor.lerpVectors(this.from, this.goal, f < 0.5 ? travel : 1 - travel)
      this.yaw = this.#takeoff + (this.#landing - this.#takeoff) * smooth((f - unload) / travelWindow)

      // Roll about the loaded end of the shoe in its own heading. These
      // offsets bound the rounded outsole in the rig's -Z forward frame.
      const rock = Math.sin(2 * Math.PI * f)
      this.pitch = -0.125 * this.#stride * rock * smooth(edge / 0.13)
      // The trailing shoe pushes off the inside edge. Bank only in
      // the clear part of the swing, coming level before the plant.
      this.roll = this.#bank * rock * smooth(moving / 0.16)
      const pivot = this.pitch < 0 ? -0.2 : 0.085
      const sine = Math.sin(this.pitch)
      const versine = 1 - Math.cos(this.pitch)
      const arc = smooth(edge / 0.47)
      const shift =
        dir * (1 - smooth((2 * moving) / travelWindow)) * (ankleHeight * sine + pivot * versine)
      this.anchor.x += shift * Math.sin(this.yaw)
      this.anchor.z += shift * Math.cos(this.yaw)
      this.anchor.y += (1 - arc) * (pivot * sine - ankleHeight * versine) + arc * this.#lift
      this.swing = f < 1
    }
    this.local.set((this.anchor.x - root.x) * dir, this.anchor.y, (this.anchor.z - root.z) * dir)
    // A foot set ahead of the pelvis is already bracing for the next
    // change of direction. Count lag and cross-track error only. Without
    // this distinction a just-landed foot can immediately take off again.
    const x = this.local.x - this.sign * halfStance
    const z = this.local.z - this.sign * stagger
    const ahead = Math.max(0, dir * (x * vx + z * vz) / Math.max(0.16, vx * vx + vz * vz))
    return Math.hypot(x - dir * ahead * vx, z - dir * ahead * vz)
  }

  // Replant slightly wider, under the predicted landing point. The
  // offset is absolute so successive receives never ratchet the feet apart.
  launch(root: Vec3, dir: number, dx: number, dz: number) {
    this.from.copy(this.anchor)
    this.#takeoff = this.yaw
    this.goal.set(
      root.x + dx + dir * this.sign * (halfStance + 0.016),
      ankleHeight,
      root.z + dz + dir * this.sign * stagger,
    )
    const distance = this.from.distanceTo(this.goal)
    if (distance > 0.09) this.goal.lerpVectors(this.from, this.goal, 0.09 / distance)
  }

  spread(weight: number) {
    this.anchor.lerpVectors(this.from, this.goal, weight)
    this.yaw = this.#takeoff + (-this.sign * toeOut - this.#takeoff) * weight
  }

  nearLanding(t: number, speed: number, lag: number) {
    // Preserve support on short shuffles. Only fast pushes need an
    // overlap while the leading leg is still coming down.
    // On a sudden start, release the trailing shoe before it pulls
    // the supporting knee straight or forces the hips down.
    const overlap = smooth((speed - 1.1) / 1.55)
    const urgent = smooth((lag - 0.175) / 0.05)
    return t - this.start >= (0.82 - 0.2 * overlap - 0.24 * urgent) * this.duration
  }

  step(root: Vec3, dir: number, t: number, vx: number, vz: number, speed: number) {
    this.duration = Math.max(0.1, Math.min(0.145, 0.24 / Math.max(0.01, speed)))
    this.duration = Math.round(this.duration * HZ) / HZ
    this.from.copy(this.anchor)
    this.#takeoff = this.yaw
    this.#landing = this.#heading(vx, dir)
    // Keep adjustment steps low. In reverse the toe leaves first and
    // receives the weight before the heel, opposite to a forward lunge.
    const travel = Math.hypot(vx, vz)
    const amplitude = Math.min(1, travel / 1.85)
    const retreat = Math.max(0, (dir * vz) / Math.max(0.01, travel))
    this.#lift = 0.018 + 0.03 * amplitude * amplitude * (3 - 2 * amplitude)
    this.#stride = amplitude * (1 - 2 * retreat)
    const trailing = vx * dir * this.sign < 0
    this.#bank = this.sign * smooth(Math.abs(vx) / 2.5) * (trailing ? 0.09 : 0.055)
    this.start = t
    this.swing = true
    const lead = landingLead * this.duration
    this.goal.set(
      root.x + dir * this.sign * halfStance + vx * lead,
      ankleHeight,
      root.z + dir * this.sign * stagger + vz * lead,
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
  #launched = false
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
      tick - this.#split <= splitDuration ||
      this.left.swing ||
      this.right.swing ||
      Math.hypot(this.#vx, this.#vz) >= splitSpeedLimit
    )
      return
    this.#launched = false
    if (this.splitLoad > 0) {
      this.#cancelled = tick
      this.#cancelLoad = this.splitLoad
    }
    this.#split = tick
  }

  plant(tick: number, duration: number) {
    this.#plantedUntil = tick + duration
    this.#cancelSplit(tick)
  }

  #cancelSplit(tick: number) {
    if (tick < this.#split || tick > this.#split + takeoff) return
    // An early return command can interrupt the compression before
    // takeoff. Decay from the last load instead of snapping upright.
    this.#cancelLoad = this.splitLoad
    this.#cancelled = tick
    this.#split = -Infinity
  }

  reset() {
    this.#time = this.#split = this.#plantedUntil = this.#cancelled = -Infinity
    this.splitLift = this.splitLoad = this.#cancelLoad = 0
    this.#vx = this.#vz = 0
    this.left.swing = this.right.swing = this.#launched = false
  }

  update(root: Vec3, dir: number, tick: number) {
    // Bound the gait evaluation interval, including after a slow render.
    // Interpolate only presentation positions between observed roots.
    const dt = tick - this.#time * HZ
    if (
      dt > 1.001 &&
      dt <= HZ * 0.2 &&
      this.#previous.distanceTo(root) < 0.55 &&
      (this.left.swing ||
        this.right.swing ||
        !this.#previous.equals(root) ||
        this.#time * HZ < this.#split + touchdown)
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
  }

  #sampleSplit(root: Vec3, dir: number, tick: number) {
    const { left, right } = this
    const age = tick - this.#split
    const flight = Math.max(0, Math.min(airborneTicks, age - takeoff)) / HZ
    this.splitLift = 0.5 * 9.81 * flight * (airborneTicks / HZ - flight)
    if (this.splitLift > 0) {
      if (!this.#launched) {
        const remaining = (touchdown - age) / HZ
        left.launch(root, dir, this.#vx * remaining, this.#vz * remaining)
        right.launch(root, dir, this.#vx * remaining, this.#vz * remaining)
        this.#launched = true
      }
      // Keep two ticks clear of each end of the ballistic arc. Both
      // soles are already over 2 mm off the floor before changing stance.
      const spread = smooth((age - takeoff - 2) / (airborneTicks - 4))
      left.spread(spread)
      right.spread(spread)
    }

    // At touchdown continue down at approximately the impact speed,
    // then let the knees absorb 4 mm over six ticks before recovering.
    // The visual recovery can outlast the native split window.
    const absorb = Math.max(0, Math.min(1, (age - touchdown) / 6))
    const load = 0.023 * smooth(age / 9) + 0.004 * absorb * (2 - absorb)
    this.splitLoad = Math.max(
      load * (1 - smooth((age - touchdown - 6) / 16)),
      this.#cancelLoad * (1 - smooth((tick - this.#cancelled) / 16)),
    )
  }

  #advance(root: Vec3, dir: number, tick: number) {
    const t = tick / HZ,
      dt = t - this.#time
    const dx = root.x - this.#previous.x,
      dz = root.z - this.#previous.z
    const { left, right } = this
    if (dt < 0 || dt > 0.2 || Math.hypot(dx, dz) > 0.55) {
      // Invalidate the old takeoff when seeking or teleporting. Keep
      // a new cue received before the very first pose after a reset.
      if (Number.isFinite(this.#time)) this.reset()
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
    const speed = Math.hypot(this.#vx, this.#vz)
    // A pending cue may arrive between frames, before the substeps
    // reveal that the receiver was already moving at impact.
    if (left.swing || right.swing || speed >= splitSpeedLimit) this.#cancelSplit(tick)
    this.#sampleSplit(root, dir, tick)
    const l = left.sample(root, dir, t, this.#vx, this.#vz, dt)
    const r = right.sample(root, dir, t, this.#vx, this.#vz, dt)
    if (this.splitLift > 0) return
    const threshold = 0.083 - 0.035 * smooth(speed / 1.2)
    const release = Math.max(0.065, 0.18 - speed * 0.028)
    let foot: Foot | undefined
    if (!left.swing && !right.swing && Math.max(l, r) > threshold) {
      // Open a balanced stance in the direction of travel, including
      // after a split. The opposite shoe should supply the initial push.
      const lateral = Math.abs(this.#vx) > Math.max(0.1, Math.abs(this.#vz))
      if (lateral && Math.abs(l - r) < 0.04) foot = this.#vx * dir > 0 ? right : left
      else foot = (this.#next === 1 && r > threshold) || l <= threshold ? right : left
    } else if (!left.swing && l > release && right.nearLanding(t, speed, l)) foot = left
    else if (!right.swing && r > release && left.nearLanding(t, speed, r)) foot = right
    // Once lateral momentum has settled, take one low realignment
    // step per turned shoe. Do not swivel a planted foot in place.
    if (
      !foot &&
      !left.swing &&
      !right.swing &&
      speed < 0.08 &&
      this.load < 0.14 &&
      tick >= this.#plantedUntil &&
      tick > this.#split + splitDuration
    ) {
      const lTurn = Math.abs(left.yaw - toeOut)
      const rTurn = Math.abs(right.yaw + toeOut)
      if (Math.max(lTurn, rTurn) > 0.055) foot = lTurn > rTurn ? left : right
    }
    // Give even a short realignment a supporting interval before a
    // reversal can send the same foot straight back into the air.
    if (foot && t - foot.start >= foot.duration + 6 / HZ) {
      this.#cancelSplit(tick)
      const instantaneous = dt > 0 ? Math.hypot(dx, dz) / dt : 0
      // Account for continued acceleration through the opening step.
      // A duration based only on launch speed stretches the first stride.
      const along = (this.#ax * this.#vx + this.#az * this.#vz) / Math.max(speed, 0.1)
      const pace = Math.max(speed, instantaneous) + 0.11 * Math.max(0, along)
      foot.step(root, dir, t, this.#vx, this.#vz, pace)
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
