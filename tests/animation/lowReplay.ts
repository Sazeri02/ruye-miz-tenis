import type { InputCommand, Snapshot } from '../../src/contracts'

interface LowReplay {
  seed: number
  edge: number
  tick: number
  wide?: boolean
}

export function lowReplay(step: number, { edge, wide }: LowReplay): InputCommand {
  return {
    moveX: 0, moveZ: 0, aimZ: -0.5,
    aimX: wide ? -1 : -0.55, power: wide ? 0.9 : 0.85, spin: wide ? 0.65 : 0.1,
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
  // At 8f98c20 the original commands never reach the trailing pose.
  // The wide fallback bottoms out one tick before the award, so the
  // same 29-tick clearance check also covers the start of recovery.
  for (const [seed, edge, wide] of [[2, 6], [0, 16], [2, 18], [2, 19], [4, 36, true]] as const) {
    if (wide && best) break
    engine.reset(seed)
    const candidate = { seed, edge, tick: 0, wide }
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
