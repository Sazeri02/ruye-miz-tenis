import { HZ, type Side, type StudioContext, type StudioModule } from '../contracts'
import { PlayerRig } from './rig'
import { classify, strokes, type Stroke } from './strokes'

export { PlayerRig } from './rig'
export { strokes, type Stroke, type Stage } from './strokes'

export interface AnimationModule extends StudioModule {
  readonly rigs: readonly [PlayerRig, PlayerRig]
  cue(side: Side, stroke: Stroke, impactTick: number, nowTick: number): void
}

export function createModule(ctx: StudioContext): AnimationModule {
  const rigs = [new PlayerRig(0), new PlayerRig(1)] as const
  ctx.scene.add(rigs[0].root, rigs[1].root)
  let lastTick = -1
  function advance(tick: number) {
    if (tick < lastTick) for (const rig of rigs) rig.motion.reset()
    lastTick = tick
  }
  return {
    rigs,
    cue(side, stroke, impact, now) {
      advance(now)
      rigs[side].motion.cue(stroke, impact, now)
    },
    input(command, state) {
      advance(state.tick)
      if (!command.serve && !command.swing) return
      const stroke = classify(state.players[0], 0, command)
      rigs[0].motion.cue(stroke, state.tick + HZ * strokes[stroke][0], state.tick)
    },
    event(event, state) {
      advance(state.tick)
      if (event.kind !== 'paddle' && event.kind !== 'serve') return
      const action = rigs[event.side].motion
      const stroke =
        event.kind === 'serve'
          ? 'serve'
          : Math.abs(action.impact - event.tick) < HZ * 0.24
            ? action.stroke
            : classify(state.players[event.side], event.side)
      action.cue(stroke, event.tick, event.tick)
    },
    frame(state, _dt, alpha) {
      advance(state.tick)
      for (const rig of rigs) rig.update(state, state.tick + alpha)
    },
    dispose() {
      for (const rig of rigs) rig.dispose()
    },
  }
}
