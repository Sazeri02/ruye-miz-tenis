import { HZ, type Snapshot, type InputCommand, type PlayerState, type Side } from '../contracts'

export type Stroke = 'forehand' | 'backhand' | 'serve' | 'chop' | 'block' | 'smash'
export type Stage = 'ready' | 'anticipation' | 'backswing' | 'contact' | 'follow-through' | 'recovery'

// Native service_pose() aims at release + 95. The actual collision can
// fall on a neighbouring tick. returns() retains a command for 33 steps.
export const tossToStrike = 95
export const returnSteps = 33
const receiveHold = 0.022

// Authored seconds relative to impact. Contact is a short window around the
// simulation event, never an instruction to create a collision.
export const strokes = {
  //                  lead, load peak, finish, settle, wind, unwind, sink, arm elevation
  // docs/reference/calibration.md gives compact recovery and alternating
  // stroke windows at 25 Hz. The angles and segment timings are authored.
  forehand: [0.29, 0.106, 0.125, 0.38, 0.5, -0.435, 0.066, 0.06],
  backhand: [0.23, 0.08, 0.125, 0.29, -0.3, 0.18, 0.036, 0.08],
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
  #swingImpact = -Infinity
  #confirmed = false
  #receiving = false
  #preparation = 0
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
    // Anticipate a compact forehand 47 cm in front of the root. Limit
    // the advance on slow balls and keep the real blade as the miss gate.
    const stroke = this.#receiving ? this.stroke : x < 0 ? 'backhand' : 'forehand'
    let arrival = seconds
    if (incoming && stroke === 'forehand') {
      const extension = Math.max(0, 0.47 - sign * (player.position.z - player.paddle.z))
      arrival -= Math.min(0.04, seconds * 0.5, extension / closing)
    }
    if (this.#receiving) {
      if (!incoming) this.cue(this.stroke, -Infinity, tick)
      else {
        // A bounce can abruptly delay the projected arrival. Keep phase
        // advancing and bound time warping between successive observations.
        const limit = 0.68 * Math.max(0, tick - this.#observed)
        this.impact += Math.max(-limit, Math.min(limit, tick + HZ * arrival - this.impact))
        this.#observed = tick
      }
      return
    }
    if (!incoming || tick <= this.impact + HZ * strokes[this.stroke][3]) return
    if (arrival <= strokes[stroke][0]) {
      this.cue(stroke, tick + HZ * arrival, tick)
      this.#receiving = true
      this.#observed = tick
    }
  }

  cue(stroke: Stroke, impactTick: number, nowTick: number, commanded = false) {
    const loaded = ease(this.forward / 0.6)
    this.#preparation =
      commanded && this.#receiving && stroke === 'forehand' && stroke === this.stroke ? loaded : 0
    this.#swingImpact = commanded ? impactTick : -Infinity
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
    this.#stepScale = commanded ? 0.38 + 0.62 * loaded : 1
    const lead = (impactTick - nowTick) / HZ
    // Release a missed forehand over the feet instead of snapping out
    // of the forward lean when the ball clears the blade.
    const missed = stroke === 'forehand' && impactTick === -Infinity
    if (stroke === 'serve' && lead > 0.24) this.#blendDuration = 0.135
    else if (missed || (lead > 0 && lead < 0.1)) this.#blendDuration = 0.089
    else this.#blendDuration = 0.055
    // Finish the compact load ahead of the nominal 75 ms strike. Take
    // longer to reverse a recovering arm, and keep the full blend when
    // switching across the body from a different stroke.
    if (commanded && stroke === 'backhand' && (this.stage === 'ready' || this.stroke === stroke)) {
      const reversing = this.stage === 'follow-through' || this.stage === 'recovery'
      this.#blendDuration = reversing ? 0.072 : 0.048
    }
    // A cancelled receive has no outgoing blade to carry the elbow.
    // Ease the loaded arm down over 24 ticks without entering contact.
    if (stroke === 'backhand' && impactTick === -Infinity) this.#blendDuration = 0.1
    this.stroke = stroke
    this.impact = impactTick
    this.#transition = nowTick
  }

  confirm(stroke: Stroke, tick: number) {
    // A service hit on the predicted tick already has the correct clock.
    // A new cue would hold the previous sample and restart the shoulders.
    if (stroke === 'serve' && this.stroke === stroke && Math.abs(tick - this.impact) < 0.04 * HZ) {
      this.#swingImpact = this.impact
      this.impact = tick
      this.#confirmed = true
      return
    }
    const inSwing = Number.isFinite(this.#swingImpact)
    const committed = inSwing && tick <= this.#transition + returnSteps
    const forecast = stroke === 'forehand' && !inSwing && Math.abs(this.impact - tick) <= HZ * 0.09
    const continuing = stroke === 'backhand' &&
      (this.#receiving || tick === this.impact || (this.#confirmed && tick === this.impact + 1))
    if (this.stroke === stroke && (committed || forecast || continuing)) {
      if (forecast) {
        this.#swingImpact = this.#receiving ? Math.max(tick, this.impact) : this.impact
        this.#receiving = false
      } else if (continuing) {
        if (this.#receiving) this.#swingImpact = Math.max(this.impact, tick + HZ * receiveHold)
        else if (!inSwing) this.#swingImpact = this.impact
        this.#receiving = false
      }
      // Keep the blend source and its velocity through the impact frame.
      // Replacing it with the previous displayed pose stalls the trunk.
      this.impact = tick
      this.#confirmed = true
    } else this.cue(stroke, tick, tick)
  }

  reset() {
    this.#preparation = 0
    this.#swingImpact = -Infinity
    this.#confirmed = false
    this.#receiving = false
    this.impact = this.#transition = -Infinity
    this.sample(0)
  }

  sample(tick: number) {
    const [lead, peak, finish, end, wind, unwind, sink, lift] = strokes[this.stroke]
    const elapsed = (tick - this.impact) / HZ
    const forehand = this.stroke === 'forehand'
    const backhand = this.stroke === 'backhand'
    let phase = this.#receiving ? Math.min(forehand ? -0.022 : -receiveHold, elapsed) : elapsed
    let t = this.#receiving && forehand ? Math.min(0, elapsed) : phase
    if (Number.isFinite(this.#swingImpact)) {
      const ticks = tick - this.#swingImpact
      const age = tick - this.#transition
      const delayed = (ticks - (this.stroke === 'serve' ? 0 : 12 * ease(age / returnSteps))) / HZ
      const clock = forehand || backhand ? ticks / HZ : delayed
      if (!this.#confirmed) phase = backhand && age > returnSteps ? clock : delayed
      const correction = this.#confirmed ? ease(elapsed / (forehand ? 0.33 : backhand ? 0.19 : 0.075)) : 0
      t = clock + (elapsed - clock) * correction
    }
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
    const age = Math.max(0, tick - this.#transition)
    const stepBlend = ease(age / (this.#blendDuration * HZ))
    // A loaded player can turn immediately. Keep the slower step blend
    // for forward travel and for a late swing from the split stance.
    const turnBlend = 1 - Math.max(0, 1 - age / (0.055 * HZ)) ** 2
    const blend = stepBlend + (turnBlend - stepBlend) * this.#preparation
    const from = this.#previous
    this.yaw = from[0] * (1 - blend) + (wind * load + unwind * release) * blend
    // Settle onto the racket leg before the shoulder finishes winding.
    // Begin the weight transfer with the pelvis, then let the chest follow.
    const plant = forehand ? peak + 0.012 : peak
    const driveEnd = finish * 0.52
    const drive = ease((t + plant) / (plant + driveEnd))
    const unload = 1 - ease((t - driveEnd) / (end - driveEnd))
    const legLoad = forehand ? ease((t + lead) / (lead - plant)) : preload
    const pelvis = wind * legLoad * (1 - drive) + unwind * drive * unload
    this.pelvis = from[5] * (1 - blend) + pelvis * blend
    const weight = forehand ? (load + legLoad * (1 - drive)) * 0.5 : load
    const transfer = forehand ? (release + drive * unload) * 0.5 : release
    const lateral = backhand ? wind * 0.15 * preload * unload : wind * weight * 0.11 + unwind * transfer * 0.14
    this.shift = from[1] * (1 - blend) + lateral * blend
    this.compression = from[2] * (1 - blend) + sink * (weight + 0.17 * transfer) * blend
    this.elevation = from[3] * (1 - blend) + lift * (load + 0.4 * release) * blend
    const stepIn = backhand ? 0.32 * drive * unload : forehand ? ease((t + lead) / 0.204) * settle : 0
    const forwardBlend = backhand ? blend : stepBlend
    this.forward = from[6] * (1 - forwardBlend) + this.#stepScale * stepIn * forwardBlend
    this.toss = from[4] * (1 - blend) + toss * blend
  }
}
