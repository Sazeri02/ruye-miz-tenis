import { HZ, type Snapshot, type StudioContext, type StudioEvent, type CreateModule, type Side } from '../contracts'
import { BroadcastRig, type CameraCue, type Insets } from './camera'
import { ReplayBuffer, planReplay } from './replay'

export * from './camera'
export * from './replay'

export type View = 'broadcast' | 'player' | 'court'

/** The app owns playback. Feed the sampled poses to the scene in the same frame as the camera. */
export function createReplay(history: ReplayBuffer<Snapshot>, hit: StudioEvent) {
  const first = history.oldest
  const last = history.newest
  const impact = hit.tick / HZ
  if (hit.kind !== 'paddle' || first === undefined || last === undefined || first >= last ||
      impact < first || impact > last) return
  const plan = planReplay(first, impact, last, hit.speed)
  const clip = history.pin(plan.start, plan.end)
  const centre = { ...hit.position }
  return {
    ...plan,
    frame(elapsed: number) {
      const edit = plan.at(elapsed)
      const sample = clip.sample(edit.sourceTime)!
      const a = sample.before.ball.position
      const b = sample.after.ball.position
      const ball = {
        x: a.x + (b.x - a.x) * sample.mix,
        y: a.y + (b.y - a.y) * sample.mix,
        z: a.z + (b.z - a.z) * sample.mix,
      }
      const cue: CameraCue = {
        shot: edit.shot, halfSpan: plan.halfSpan, athletes: sample.before.players, impact: centre, ball, relativeTime: edit.sourceTime - impact,
      }
      return { ...sample, cue, done: edit.done, ball }
    },
  }
}

/**
 * Keep the master angle through gameplay. A point event arms a delayed
 * reaction cut. A live restart always wins over the pending edit.
 */
export const createModule = ((ctx: StudioContext) => {
  const rig = new BroadcastRig(1, ctx.camera)
  const search = ctx.canvas?.ownerDocument?.defaultView?.location.search
  const requested = new URLSearchParams(search).get('camera')
  let view: View = requested === 'player' || requested === 'court' ? requested : 'broadcast'
  let safe: Insets | undefined
  let aspect = ctx.camera.aspect
  let winner: Side | undefined
  let pointTick = 0
  let lastTick = -1
  let shot: CameraCue['shot'] = 'wide'
  const wide: Extract<CameraCue, { shot: 'wide' | 'sideline' }> = { shot: 'wide' }

  function frame(state: Snapshot) {
    const live = state.phase === 'ready' || state.phase === 'rally'
    if (live || state.tick < lastTick) winner = undefined
    wide.shot = view === 'broadcast' && aspect >= 1.35 ? 'sideline' : 'wide'
    wide.dt = lastTick < 0 ? undefined : (state.tick - lastTick) / HZ
    wide.ball = state.phase === 'rally' ? state.ball.position : undefined
    wide.subjects = state.players
    lastTick = state.tick
    // A routine point has a 1 s break in the current native match loop.
    // Let the ball land, then leave 0.8 s for a readable reaction.
    const hold = state.phase === 'point' ? 0.2 : 0.55
    const elapsed = (state.tick - pointTick) / HZ
    let cue: CameraCue = wide
    if (view === 'player') {
      cue = {
        shot: 'player', player: state.players[0].position, opponent: state.players[1].position, dt: wide.dt,
      }
    } else if (winner !== undefined && elapsed >= hold) {
      cue = { shot: 'reaction', player: state.players[winner].position, elapsed: elapsed - hold }
    }
    shot = cue.shot
    rig.frame(cue, aspect, safe)
  }

  const module = {
    get shot() { return shot },
    setView(value: View) { view = value },
    setInsets(value?: Insets) { safe = value },
    resize(width: number, height: number) {
      if (width > 0 && height > 0) aspect = width / height
    },
    event(event: StudioEvent) {
      if (event.kind === 'point' || event.kind === 'game' || event.kind === 'match') {
        if (winner === undefined) pointTick = event.tick
        winner = event.side
      }
    },
    frame,
  }
  return module
}) satisfies CreateModule
