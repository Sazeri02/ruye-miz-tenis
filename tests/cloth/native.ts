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
  let pose: Snapshot
  const input: StudioModule = {
    input(command, state) {
      command.serve = state.phase === 'ready' && state.tick > 42
      command.moveX = state.phase === 'rally' ? 0.58*Math.sin(7*state.tick/240) : 0
      command.power = 0.47
      command.swing = state.phase === 'rally' && state.tick%116 === 1
    },
    event(event) {
      if (event.kind === 'paddle') contacts.push(event.tick)
    },
    frame(state) { pose = state },
  }
  const loop = createLoop(engine, [input, ...modules, matchBall(ctx), paddles(ctx)], 0)
  return (time: number) => {
    loop.advance(time*1000)
    ctx.canvas.dataset.contacts = contacts.join(',')
    return pose
  }
}
