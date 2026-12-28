import type { InputCommand, Snapshot } from '../../src/contracts'

interface LowReplay {
  seed: number
  edge: number
  aimZ?: number
  tick: number
}

export function lowReplay(step: number, { edge, aimZ = -0.5 }: LowReplay): InputCommand {
  return {
    moveX: 0, moveZ: 0, aimX: -0.55, aimZ, power: 0.85, spin: 0.1,
    serve: step === 1, swing: (step - 1) % 80 === edge,
  }
}

// A change to the serve or return can move the low reach. Select on
// native state only, before inspecting the animated elbow or wrist.
// Both consumers reset the engine before playing the chosen commands.
export function findLowReplay(engine: {
  reset(seed: number): Snapshot
  step(c: InputCommand): { state: Snapshot }
}): LowReplay {
  let best: LowReplay | undefined
  let lowest = Infinity
  // Include a short serve. The deep serves alone can end the point
  // before a trailing forehand is reached on newer return trajectories.
  for (const [seed, edge, aimZ = -0.5] of [[2, 6], [0, 16], [2, 18], [2, 19], [0, 20, 0.5]]) {
    engine.reset(seed)
    const candidate = { seed, edge, aimZ, tick: 0 }
    for (let tick = 1; tick <= 880; tick++) {
      const { state } = engine.step(lowReplay(tick, candidate))
      if (state.phase !== 'rally') break
      const { position, paddle, rotation: q } = state.players[0]
      const past = state.ball.position.z - position.z
      const outside = state.ball.position.x - position.x
      if (tick <= 140 || past < 0.7 || outside < 0.4) continue
      // Rotate the -130 mm local handle offset to verify it trails the hip.
      const depth = paddle.z - position.z - 0.26 * (q.y * q.z + q.w * q.x)
      if (depth > 0 && paddle.y < lowest) {
        best = { ...candidate, tick }
        lowest = paddle.y
      }
    }
  }
  if (!best) throw Error('No active trailing return in the low-grip command set')
  return best
}
