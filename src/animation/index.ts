import { bindAthlete } from './athlete'
import { HZ, type Side, type StudioContext, type StudioModule } from '../contracts'
import { PlayerRig } from './rig'
import { classify, returnSteps, type Stroke } from './strokes'

export { PlayerRig } from './rig'
export { strokes, type Stroke, type Stage } from './strokes'

// Matches the prescribed pose schedule in native/engine/src/rally.cpp.
// These are cue estimates only. A paddle event takes priority.
const tossToStrike = 95
const commandToStrike = 18
// The native rally loop prescribes service motion for both players
// through tick release+103, even if the user taps swing in the meantime.
const serviceDuration = 103

export interface AnimationModule extends StudioModule {
  readonly rigs: readonly [PlayerRig, PlayerRig]
  cue(side: Side, stroke: Stroke, impactTick: number, nowTick: number): void
}

export function createModule(ctx: StudioContext): AnimationModule {
  const rigs = [new PlayerRig(0), new PlayerRig(1)] as const
  ctx.scene.add(rigs[0].root, rigs[1].root)
  const bindings = rigs.map((rig) => {
    const athlete = ctx.scene.getObjectByName('athlete-' + rig.side)
    return athlete ? bindAthlete(athlete, rig) : undefined
  })
  let lastTick = -1
  let committedUntil = -Infinity
  function advance(tick: number) {
    if (tick < lastTick) {
      committedUntil = -Infinity
      for (const rig of rigs) rig.reset()
    }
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
      const serving = state.phase === 'ready' && state.server === 0 && command.serve
      const returning = state.phase === 'rally' && state.tick >= committedUntil && command.swing
      if (!serving && !returning) return
      if (returning) committedUntil = state.tick + returnSteps
      rigs[0].feet.plant(state.tick + 1, serving ? 134 : 56)
      const player = state.players[0]
      const { position, velocity } = state.ball
      // At input the resting racket is still on the forehand side. Read
      // the incoming lane once, without steering the engine’s paddle.
      const lead = commandToStrike / HZ
      const incoming = velocity.z > 0.8 && position.z + lead * velocity.z > 0
      const lane = incoming ? position.x + lead * velocity.x : player.paddle.x
      const stroke = classify(player, 0, serving ? command : { ...command, serve: false }, lane)
      rigs[0].motion.cue(
        stroke,
        state.tick + (serving ? tossToStrike : commandToStrike),
        state.tick,
        returning,
      )
    },
    event(event, state) {
      advance(state.tick)
      if (
        (event.kind === 'point' || event.kind === 'let') &&
        (state.phase === 'point' || state.phase === 'game' || state.phase === 'match')
      ) {
        // rally.cpp holds a let or point for one second and a game for
        // two. NextGame chooses the new server only at the end of the break.
        const pause = state.phase === 'match' ? Infinity : state.phase === 'game' ? 2 * HZ : HZ
        for (const rig of rigs) rig.endPoint(event.tick, pause)
        if (state.phase === 'point') rigs[state.server].prepareService(event.tick + pause)
      }
      if (event.kind !== 'paddle' && event.kind !== 'serve') return
      const rig = rigs[event.side]
      const receiver = rigs[event.side === 0 ? 1 : 0]
      const action = rig.motion
      if (event.kind === 'serve') {
        committedUntil = event.tick + serviceDuration
        rig.release(event)
        receiver.stance.serveImpact = event.tick + tossToStrike
        action.cue('serve', event.tick + tossToStrike, event.tick)
        return
      }
      rig.feet.plant(event.tick, 38)
      receiver.stance.serveImpact = -Infinity
      if (state.phase === 'rally') receiver.feet.split(event.tick)
      const stroke =
        Math.abs(action.impact - event.tick) < HZ * 0.24
          ? action.stroke
          : classify(state.players[event.side], event.side)
      action.confirm(stroke, event.tick)
    },
    frame(state, _dt, alpha) {
      advance(state.tick)
      for (const rig of rigs) {
        rig.motion.anticipate(state, rig.side)
        rig.update(state, state.tick + alpha)
      }
      for (const apply of bindings) apply?.()
    },
    dispose() {
      for (const rig of rigs) rig.dispose()
    },
  }
}
