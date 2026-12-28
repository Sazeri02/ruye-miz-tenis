import { MathUtils, Vector3 } from 'three'
import { HZ, type Side, type Snapshot, type StudioEvent } from '../contracts'
import { tossToStrike, type Motion } from './strokes'

const { clamp, lerp, smoothstep } = MathUtils

/**
 * Service targets in the player's court-facing frame. Native events mark
 * release and contact. The pose curves are authored in seconds.
 * The wrist starts 44 mm below and 68 mm behind the ball centre to match
 * the character's open hand. Never animate the ball or blade here.
 */
export class ServicePose {
  readonly point = new Vector3()
  readonly wrist = new Vector3()
  readonly hipOffset = new Vector3()
  released = -Infinity
  readyAt = Infinity
  setup = 0
  pitch = 0
  trunkExtension = 0
  palm = 0
  guide = 0
  #stance = 0
  #presentation = 0
  #shortfall = 0

  reset() {
    this.released = -Infinity
    this.readyAt = Infinity
    this.#stance = this.#presentation = 0
    this.#shortfall = 0
  }

  release(event: StudioEvent, rootZ: number) {
    this.released = event.tick
    this.point.copy(event.position)
    // Freeze the release depth before the first step out of service.
    this.#shortfall = clamp(0.38 - Math.abs(rootZ - event.position.z), 0, 0.28)
    this.#presentation = 1
  }

  sample(state: Snapshot, side: Side, tick: number, dt: number, load: number, motion: Motion) {
    const root = state.players[side].position
    const direction = side ? -1 : 1
    const holding = state.server === side && state.phase === 'ready'
    if (state.phase !== 'point') this.readyAt = Infinity
    const preparing = state.server === side && tick >= this.readyAt - 0.2 * HZ
    const age = holding || preparing ? 0 : Math.max(0, (tick - this.released) / HZ)
    const point = holding ? state.ball.position : this.point

    // Load the racket leg in Ready. A frame spanning release must only
    // unload for the part of that frame after the ball left the palm.
    if (!Number.isFinite(dt)) this.#stance = preparing ? 0 : Math.max(0, 1 - age / 0.17)
    else if (holding) this.#stance = Math.min(1, this.#stance + dt / 0.22)
    else this.#stance = Math.max(0, this.#stance - Math.min(dt, age) / 0.17)
    const stance = smoothstep(this.#stance, 0, 1)
    // Native stance() keeps the ball behind the end line. Sit back when
    // close to it and let locomotion supply part of the knee bend.
    const reach = direction * (root.z - point.z)
    const compact = 1 - smoothstep(reach, 0.10, 0.38)
    this.setup = stance * (1 - load) * (1 - 0.65 * compact)

    // On a close approach the prescribed backswing can end behind the
    // feet. Give the blade the missing depth through the hips and trunk.
    const strike = (tick - this.released - tossToStrike) / HZ
    const back = this.#shortfall * smoothstep(age, 0, 0.24) * (1 - smoothstep(strike, 0.018, 0.26))
    this.trunkExtension = 1.05 * back
    // Sink into the descending toss, then hinge forward once the blade
    // has moved away from the free shoulder.
    const finish = smoothstep(strike, -0.24, 0.045) * (1 - smoothstep(strike, 0.045, 0.32))
    const press = smoothstep(strike, -0.03, 0.13) * (1 - smoothstep(strike, 0.13, 0.32))
    this.hipOffset.set(
      0.045 * this.setup - 0.022 * finish,
      -0.085 * this.setup - 0.058 * finish,
      0.084 * this.setup + 0.112 * compact * stance + 0.81 * back,
    )
    this.pitch = -0.18 * this.setup - 0.12 * press

    // Prepare before the next Ready packet. Return to the balance arm
    // on the confirmed hit clock, even if the contact missed the estimate.
    const follow = motion.stroke === 'serve' ? (tick - motion.impact) / HZ : strike
    if (holding || preparing) this.#presentation = clamp(this.#presentation + dt / 0.18, 0, 1)
    else if (follow >= 0.27) this.#presentation = 0
    const present = smoothstep(this.#presentation, 0, 1)
    this.palm = present * (1 - smoothstep(age, 0.034, 0.28))
    this.guide = holding || preparing ? present : present * (1 - smoothstep(follow, 0.04, 0.27))
    if (!this.guide) return

    const wrist = this.wrist.subVectors(point, root)
    if (preparing) {
      wrist.set(
        -direction * 0.16,
        1.02 - root.y,
        direction * Math.max(1.54, direction * root.z - 0.38) - root.z,
      )
    }
    // Lift vertically before turning the palm. Sweep aside ahead of
    // the apex, then draw back and down as the racket crosses the body.
    const lift = smoothstep(age, 0, 0.155)
    const sweep = smoothstep(age, 0.035, 0.255)
    const draw = smoothstep(age, 0.165, 0.46)
    wrist.x = lerp(wrist.x * direction, -0.475, sweep) + 0.063 * draw
    wrist.y += 0.19 * lift - 0.182 * draw - 0.044
    wrist.z = lerp(wrist.z * direction + 0.068, -0.295 + this.#shortfall, sweep) + 0.07 * draw
  }
}
