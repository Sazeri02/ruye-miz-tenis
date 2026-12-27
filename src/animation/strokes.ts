import { HZ, type Snapshot, type InputCommand, type PlayerState, type Side } from '../contracts'

export type Stroke = 'forehand' | 'backhand' | 'serve' | 'chop' | 'block' | 'smash'
export type Stage = 'ready' | 'anticipation' | 'backswing' | 'contact' | 'follow-through' | 'recovery'

// Native service_pose() aims at release + 95. The actual collision can
// fall on a neighbouring tick. returns() retains a command for 33 steps.
export const tossToStrike = 95
export const returnSteps = 33

// Authored seconds relative to impact. Contact is a short window around the
// simulation event, never an instruction to create a collision.
export const strokes = {
  //                  lead, load peak, finish, settle, wind, unwind, sink, arm elevation
  forehand: [0.29, 0.095, 0.148, 0.413, 0.59, -0.48, 0.066, 0.06],
  backhand: [0.2, 0.07, 0.09, 0.26, -0.36, 0.24, 0.042, 0.03],
  serve: [0.64, 0.142, 0.13, 0.42, 0.72, -0.34, 0.086, 0.12],
  chop: [0.29, 0.118, 0.17, 0.43, 0.33, -0.26, 0.095, -0.09],
  block: [0.14, 0.048, 0.06, 0.2, 0.15, -0.09, 0.026, 0.0],
  smash: [0.35, 0.134, 0.16, 0.47, 0.79, -0.62, 0.082, 0.18],
} as const

function ease(t: number) {
  const x = Math.max(0, Math.min(t, 1))
  return x * x * (3 - 2 * x)
}

export function classify(
  player: PlayerState,
  side: Side,
  command?: InputCommand,
  lane = player.paddle.x,
): Stroke {
  if (command?.serve) return 'serve'
  if (command && command.spin < -0.45) return 'chop'
  if (player.paddle.y > 1.27 && (!command || command.power > 0.65)) return 'smash'
  // Short drive and loop taps also have low power. Preserve the winding
  // motion when spin indicates topspin instead of a passive block.
  if (command && command.power < 0.27 && command.spin < 0.18) return 'block'
  return (lane - player.position.x) * (side ? -1 : 1) < 0 ? 'backhand' : 'forehand'
}

export class Motion {
  stage: Stage = 'ready'
  stroke: Stroke = 'forehand'
  impact = -Infinity
  yaw = 0
  pelvis = 0
  shift = 0
  compression = 0
  elevation = 0
  toss = 0
  forward = 0
  #stepScale = 1
  #previous = [0, 0, 0, 0, 0, 0, 0]
  #transition = -Infinity
  #commandImpact = -Infinity
  #confirmed = false
  #receiving = false
  #observed = 0
  #blendDuration = 0.055

  /** Only prepare for an incoming ball. A prediction never authorizes a swing. */
  anticipate(state: Snapshot, side: Side) {
    const { tick, ball } = state
    const player = state.players[side]
    const sign = side === 0 ? 1 : -1
    const closing = ball.velocity.z * sign
    const seconds = closing > 0.8 ? (player.paddle.z - ball.position.z) / ball.velocity.z : Infinity
    const x = (ball.position.x + seconds * ball.velocity.x - player.position.x) * sign
    const incoming =
      state.phase === 'rally' &&
      seconds > 0 &&
      seconds <= 0.3 &&
      Math.abs(x) < 1.05 &&
      ball.position.y > 0.35
    if (this.#receiving) {
      if (!incoming) this.cue(this.stroke, -Infinity, tick)
      else {
        // A bounce can abruptly delay the projected arrival. Keep phase
        // advancing and bound time warping between successive observations.
        const limit = 0.68 * Math.max(0, tick - this.#observed)
        this.impact += Math.max(-limit, Math.min(limit, tick + HZ * seconds - this.impact))
        this.#observed = tick
      }
      return
    }
    if (!incoming || tick <= this.impact + HZ * strokes[this.stroke][3]) return
    const stroke = x < 0 ? 'backhand' : 'forehand'
    if (seconds <= strokes[stroke][0]) {
      this.cue(stroke, tick + HZ * seconds, tick)
      this.#receiving = true
      this.#observed = tick
    }
  }

  cue(stroke: Stroke, impactTick: number, nowTick: number, commanded = false) {
    this.#commandImpact = commanded ? impactTick : -Infinity
    this.#confirmed = false
    this.#receiving = false
    this.#previous[0] = this.yaw
    this.#previous[1] = this.shift
    this.#previous[2] = this.compression
    this.#previous[3] = this.elevation
    this.#previous[4] = this.toss
    this.#previous[5] = this.pelvis
    this.#previous[6] = this.forward
    // A late tap straight out of the receiver split does not leave time
    // for a full lunge. Continue an existing anticipation at full depth.
    this.#stepScale = commanded ? 0.38 + 0.62 * ease(this.forward / 0.6) : 1
    const lead = (impactTick - nowTick) / HZ
    // At release the serve is partway into its authored wind-up. Build
    // the load during the rising toss instead of snapping into that pose.
    this.#blendDuration =
      stroke === 'serve' && lead > 0.24 ? 0.135 : lead > 0 && lead < 0.1 ? 0.089 : 0.055
    this.stroke = stroke
    this.impact = impactTick
    this.#transition = nowTick
  }

  confirm(stroke: Stroke, tick: number) {
    // Carry the release prediction through small contact corrections.
    // A new cue here would freeze the shoulders for one displayed frame.
    // Limit the offset so the 75 ms correction below stays monotonic.
    if (stroke === 'serve' && this.stroke === stroke && Math.abs(tick - this.impact) < 0.04 * HZ) {
      this.#commandImpact = this.impact
      this.impact = tick
      this.#confirmed = true
      return
    }
    if (
      this.stroke === stroke &&
      Number.isFinite(this.#commandImpact) &&
      tick <= this.#transition + returnSteps
    ) {
      // Keep the blend source and its velocity through the impact frame.
      // Replacing it with the previous displayed pose stalls the trunk.
      this.impact = tick
      this.#confirmed = true
    } else this.cue(stroke, tick, tick)
  }

  reset() {
    this.#commandImpact = -Infinity
    this.#confirmed = false
    this.#receiving = false
    this.impact = this.#transition = -Infinity
    this.sample(0)
  }

  sample(tick: number) {
    const [lead, peak, finish, end, wind, unwind, sink, lift] = strokes[this.stroke]
    const elapsed = (tick - this.impact) / HZ
    // rally.cpp aims at step 18, but the blade is committed for 33 steps.
    // Ease the torso through the full forward stroke while the ball closes.
    // The offset grows by 12 ticks over 33, keeping the clock monotonic
    // and the last outbound sample inside the ±18 ms strike window.
    let t = this.#receiving ? Math.min(-0.022, elapsed) : elapsed
    if (Number.isFinite(this.#commandImpact)) {
      // The service path is already prescribed over the full toss.
      const delay = this.stroke === 'serve' ? 0 : 12 * ease((tick - this.#transition) / returnSteps)
      const predicted = (tick - this.#commandImpact - delay) / HZ
      // An early contact on a long reach leaves a larger offset to
      // recover. Spreading it across the recovery avoids a second
      // acceleration while the trunk is still turning.
      const duration = this.stroke === 'forehand' ? 0.33 : 0.075
      const correction = this.#confirmed ? ease(elapsed / duration) : 0
      t = predicted + (elapsed - predicted) * correction
    }
    // The stage reports the event immediately. Body weight transfers over
    // several frames as the motion synchronizes with that authoritative tick.
    const phase = this.#confirmed ? elapsed : t
    this.stage =
      phase < -lead || phase >= end
        ? 'ready'
        : phase < -peak
          ? 'anticipation'
          : phase < -0.018
            ? 'backswing'
            : phase <= 0.018
              ? 'contact'
              : phase < finish
                ? 'follow-through'
                : 'recovery'
    const preload = ease((t + lead) / (lead - peak))
    const accelerate = ease((t + peak) / (peak + finish))
    const settle = 1 - ease((t - finish) / (end - finish))
    const load = preload * (1 - accelerate)
    const release = accelerate * settle
    const toss = this.stroke === 'serve' ? ease((t + lead) / 0.31) * (1 - ease((t + 0.33) / 0.29)) : 0
    const blend = ease((tick - this.#transition) / (this.#blendDuration * HZ))
    const from = this.#previous
    this.yaw = from[0] * (1 - blend) + (wind * load + unwind * release) * blend
    // Start the uncoil at the same loaded stance, driving the pelvis
    // through neutral first. Ease out before the shoulder finishes.
    const driveEnd = finish * 0.52
    const drive = ease((t + peak) / (peak + driveEnd))
    const unload = 1 - ease((t - driveEnd) / (end - driveEnd))
    const pelvis = wind * preload * (1 - drive) + unwind * drive * unload
    this.pelvis = from[5] * (1 - blend) + pelvis * blend
    this.shift = from[1] * (1 - blend) + (wind * load * 0.11 + unwind * release * 0.14) * blend
    this.compression = from[2] * (1 - blend) + sink * (load + 0.17 * release) * blend
    this.elevation = from[3] * (1 - blend) + lift * (load + 0.4 * release) * blend
    // Transfer toward the table before the grip starts moving. Hold the
    // preload through the stroke, then release it with the shoulders.
    const stepIn = this.stroke === 'forehand' ? ease((t + lead) / 0.204) * settle : 0
    this.forward = from[6] * (1 - blend) + this.#stepScale * stepIn * blend
    this.toss = from[4] * (1 - blend) + toss * blend
  }
}
