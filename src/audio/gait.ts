import { HZ, type Vec3 } from '../contracts'

// The public snapshot has root positions, but no per-foot support flag.
// Estimate cadence from successive roots in the same 240 Hz SI space as
// native/biomech. This observer never modifies movement or engine state.
export class Gait {
  private tick = -1
  private x = 0
  private z = 0
  private vx = 0
  private vz = 0
  private phase = 0
  private crossing = false
  private supportX = 0
  private lateralLoad = 0

  private cue = -Infinity
  private splitUntil = -Infinity
  private strokeUntil = -Infinity

  split(tick: number) {
    this.cue = tick
  }

  stroke(tick: number) {
    this.strokeUntil = tick + 56
    if (this.splitUntil - tick > 26) this.splitUntil = -Infinity
  }

  observe(tick: number, p: Vec3, rally: boolean) {
    const dt = (tick - this.tick) / HZ
    if (dt === 0) return
    const tracking = this.tick >= 0 && dt > 0 && dt <= 0.15 && rally
    const vx = tracking ? (p.x - this.x) / dt : 0
    const vz = tracking ? (p.z - this.z) / dt : 0
    if (tick < this.tick || !rally) {
      this.cue = this.splitUntil = this.strokeUntil = -Infinity
    }
    // Native motion receives the split cue one tick after the opponent hit.
    // Slow receivers have a 36-tick support reset unless a swing interrupts.
    if (tick > this.cue && this.cue !== -Infinity) {
      if (tracking && Math.hypot(this.vx, this.vz) < 1.2 &&
          this.cue >= this.splitUntil && this.cue >= this.strokeUntil) {
        this.splitUntil = this.cue + 36
      }
      this.cue = -Infinity
    }
    // A split request may now be rejected by the native compression or
    // boundary guard. During ballistic flight the root travels at constant
    // horizontal velocity. A steering or braking impulse disproves flight.
    const flight = tick >= this.splitUntil - 25 && tick < this.splitUntil - 9
    if (flight && tick === this.tick + 1 && Math.hypot(vx - this.vx, vz - this.vz) > 1e-5) {
      this.splitUntil = -Infinity
    }
    const landed = tracking && this.tick < this.splitUntil - 9 && tick >= this.splitUntil - 9
    this.tick = tick
    this.x = p.x
    this.z = p.z
    const speed = Math.hypot(vx, vz)
    const ax = dt > 0 ? (vx - this.vx) / dt : 0
    const braking = (vx - this.vx) * this.vx + (vz - this.vz) * this.vz < -1e-7
    // The native solver sets both feet down when deceleration will
    // settle the player within 30 ms. Estimate its along-track term
    // from successive velocities before replacing the old sample.
    const settling = speed >= 0.15 && dt > 0 &&
      speed + 0.03 * ((vx - this.vx) * vx + (vz - this.vz) * vz) / (dt * speed) < 0.15
    this.vx = vx
    this.vz = vz
    // Approximate the native pressure bias in world X, so no side
    // reflection is needed when the far athlete reverses in depth.
    if (!tracking) this.lateralLoad = 0
    const push = this.lateralLoad
    if (tracking && !flight) {
      const pulse = 4 * this.phase * (1 - this.phase)
      const transfer = Math.min(1, speed / 1.2) * (this.crossing ? 0.43 : 0.35)
      const target = this.supportX * transfer * pulse - 0.4 * ax / 10.8
      this.lateralLoad += (Math.min(0.44, Math.max(-0.44, target)) - push) * Math.min(1, dt / 0.052)
    }
    // Continue tracking a possible grounded cadence through preparation.
    // Suppress its cues until takeoff can be tested from consecutive roots.
    const preparing = tick < this.splitUntil - 25
    if (!preparing && tick <= this.splitUntil) {
      this.phase = 0
      this.crossing = false
      this.supportX = 0
      // First grounded tick after the 16-tick split flight. The V1
      // observer still cannot disambiguate stationary rejected takeoffs.
      if (landed) return { speed: 1.5, lateral: 0, loaded: false, plant: true }
      return
    }
    if (!Number.isFinite(speed) || speed < 0.15 || speed > 10) {
      this.phase = 0
      this.crossing = false
      this.supportX = 0
      if (!preparing) this.vx = this.vz = 0
      return
    }
    // Start by pushing off from the opposite foot. Root motion is already
    // in world coordinates, so the far player requires no second reflection.
    if (!this.supportX && settling) return
    if (!this.supportX) {
      if (Math.abs(vx) <= 0.1 && Math.abs(push) > 0.05) this.supportX = Math.sign(push)
      else this.supportX = (Math.abs(vx) > 0.1 ? vx : vz) > 0 ? -1 : 1
    }
    this.crossing = !braking && Math.abs(vx) > (this.crossing ? 2.15 : 2.75)
    const cadence = this.crossing ? 4.8 + 0.42 * speed : 2.4 + 1.05 * speed
    this.phase += cadence * dt
    if (this.phase < 1) return
    if (settling) {
      this.phase = this.supportX = 0
      return
    }
    this.phase %= 1
    this.supportX *= -1
    if (preparing) return
    return { speed, lateral: this.supportX * 0.285, plant: false, loaded: (braking && speed > 1.15) || this.crossing }
  }
}
