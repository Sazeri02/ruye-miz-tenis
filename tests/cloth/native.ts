import type { Snapshot, StudioContext, StudioModule } from '../../src/contracts'
import { loadEngine } from '../../src/app/engine'
import { createLoop } from '../../src/app/loop'
import { paddles } from '../../src/app/paddles'
import { matchBall } from '../../src/app/matchBall'

/** Exercise the same 240 Hz native serve, low return and point as the
 * game. Drive commands only. All contacts come from the engine. */
export async function nativeRally(ctx: StudioContext, modules: StudioModule[]) {
  const engine = await loadEngine()
  const contacts: number[] = []
  let reply = -1
  let dropped = 0
  let pose: Snapshot
  const input: StudioModule = {
    input(command, state) {
      command.serve = state.phase === 'ready' && state.tick > 42
      command.moveX = state.phase === 'rally' ? 0.58*Math.sin(7*state.tick/240) : 0
      command.power = 0.47
      command.swing = state.phase === 'rally' && state.tick === reply
    },
    event(event) {
      if (event.kind !== 'paddle') return
      contacts.push(event.tick)
      // Time the low return from the receiver's actual strike. This
      // half-second drill survives a change in the service flight time.
      if (contacts.length === 2 && event.side === 1) reply = event.tick + 121
    },
    frame(state) { pose = state },
  }
  const loop = createLoop(engine, [input, ...modules, matchBall(ctx), paddles(ctx)], 0)
  return (time: number) => {
    // At the catch-up cap, absolute timestamp rounding can produce
    // a 17th due tick. Keep the actual pose and report the lost time.
    dropped += loop.advance(time*1000).dropped
    ctx.canvas.dataset.dropped = String(dropped)
    ctx.canvas.dataset.phase = pose.phase
    ctx.canvas.dataset.contacts = contacts.join(',')
    return pose
  }
}
