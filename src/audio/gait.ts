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

  observe(tick: number, p: Vec3, rally: boolean) {
    const dt = (tick - this.tick) / HZ
    if (dt === 0) return
    const tracking = this.tick >= 0 && dt > 0 && dt <= 0.15 && rally
    const vx = tracking ? (p.x - this.x) / dt : 0
    const vz = tracking ? (p.z - this.z) / dt : 0
    this.tick = tick
    this.x = p.x
    this.z = p.z
    const speed = Math.hypot(vx, vz)
    const braking = (vx - this.vx) * this.vx + (vz - this.vz) * this.vz < -1e-7
    this.vx = vx
    this.vz = vz
    if (!Number.isFinite(speed) || speed < 0.15 || speed > 10) {
      this.phase = 0
      this.crossing = false
      this.supportX = 0
      this.vx = this.vz = 0
      return
    }
    // Start by pushing off from the opposite foot. Root motion is already
    // in world coordinates, so the far player requires no second reflection.
    if (!this.supportX) this.supportX = (Math.abs(vx) > 0.1 ? vx : vz) > 0 ? -1 : 1
    this.crossing = !braking && Math.abs(vx) > (this.crossing ? 2.15 : 2.75)
    const cadence = this.crossing ? 4.8 + 0.42 * speed : 2.4 + 1.05 * speed
    this.phase += cadence * dt
    if (this.phase < 1) return
    this.phase %= 1
    this.supportX *= -1
    return { speed, lateral: this.supportX * 0.285, loaded: (braking && speed > 1.15) || this.crossing }
  }
}
