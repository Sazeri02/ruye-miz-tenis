import { HZ, type Side, type Snapshot } from '../contracts'

function smooth(value: number) {
  const u = Math.max(0, Math.min(1, value))
  return u * u * (3 - 2 * u)
}

// Authored, in simulation seconds. A shorter inhale and a slower
// exhale, with a distinct rhythm for each player.
export function breathing(side: Side, seconds: number, rest: number, effort: number) {
  const phase = (2 * Math.PI * seconds) / (side ? 2.95 : 2.7) + (side ? 1.9 : 0)
  return Math.sin(phase + 0.16 * Math.sin(phase)) * (0.62 + 0.38 * rest) * (1 - smooth(effort))
}

// Finish the reload just before the ball returns to the server's palm.
const reloadDuration = 0.235

export function reload(tick: number, resume: number) {
  return Math.max(0, Math.min(1, 1 - ((resume - tick) / HZ - 0.035) / reloadDuration))
}

// The 25 Hz review puts the upright pose about 240–360 ms after the
// final visible stroke. Our clock starts at the award, which can lag it.
export class Stance {
  #start = -Infinity
  #resume = Infinity
  #level = 0
  #waiting = 0
  #brace = 0
  serveImpact = -Infinity
  ready = 0
  rest = 0
  arm = 0

  reset() {
    this.#start = -Infinity
    this.#resume = Infinity
    this.#level = this.rest = this.arm = 0
    this.#waiting = this.ready = this.#brace = 0
    this.serveImpact = -Infinity
  }

  begin(tick: number, pause: number) {
    this.#start = tick
    this.#resume = tick + pause
  }

  sample(state: Snapshot, side: Side, tick: number, dt: number, seek: boolean) {
    const { phase } = state
    const resting = phase === 'point' || phase === 'game' || phase === 'match'
    if (resting && Number.isFinite(this.#start)) {
      // The first displayed frame can span several ticks before the
      // award. Sample both ramps from the event even after a long frame.
      const elapsed = (tick - this.#start) / HZ
      this.#level = Math.max(0, Math.min(1, elapsed / 0.28, 1 - reload(tick, this.#resume)))
    } else {
      // A replay can begin inside a pause with no known award tick.
      this.#start = -Infinity
      this.#resume = Infinity
      const delta = resting ? dt / 0.28 : -dt / reloadDuration
      this.#level = seek ? Number(resting) : Math.max(0, Math.min(1, this.#level + delta))
    }
    this.rest = smooth(this.#level)
    // Hips rise first. The guide hand drops a beat later, then leads
    // the reload so it is free for the next open-palm presentation.
    this.arm = smooth((this.#level - 0.13) / 0.87)

    // Stay down through the opposing toss. Transfer out of this guard
    // progressively as the split or the first stroke takes the load.
    if (phase !== 'rally') this.serveImpact = -Infinity
    const waiting = phase === 'ready' || tick <= this.serveImpact
    const receive = phase === 'point' ? reload(tick, this.#resume) : Number(waiting)
    const target = state.server === side ? 0 : receive
    const limit = dt / 0.18
    if (seek) this.#waiting = target
    else this.#waiting += Math.max(-limit, Math.min(limit, target - this.#waiting))
    this.ready = smooth(this.#waiting)

    // A bounce or a late reach can change the estimate abruptly.
    // Rate-limit both loading and the release of a false read.
    const read = phase === 'rally' ? this.#read(state, side, tick) : 0
    if (seek) this.#brace = read
    else this.#brace += Math.max(-7 * dt, Math.min(10 * dt, read - this.#brace))
  }

  // Estimate the opponent's window from the visible flight. Only bend
  // the knees here. The actual paddle event still owns both liftoff and
  // the stroke clock. A missed ball must be able to pass without a hop.
  #read({ ball, players }: Snapshot, side: Side, tick: number) {
    const sign = side ? -1 : 1
    const opponent = players[side ? 0 : 1]
    let seconds = (this.serveImpact - tick) / HZ
    if (seconds < 0) {
      if (sign * ball.velocity.z >= -0.8 || sign * ball.position.z > 0 || ball.position.y < 0.35)
        return 0
      seconds = (opponent.paddle.z - ball.position.z) / ball.velocity.z
      const lane = ball.position.x + seconds * ball.velocity.x - opponent.position.x
      if (seconds < 0 || Math.abs(lane) > 1.05) return 0
    }
    return smooth((0.17 - seconds) / 0.13)
  }

  brace(effort: number) {
    return 0.015 * this.#brace * (1 - smooth(effort))
  }
}
