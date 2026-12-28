import { Box3, Vector3, type Object3D } from 'three'
import { HZ, type Snapshot, type StudioContext, type StudioEvent, type CreateModule, type Side } from '../contracts'
import { BroadcastRig, type CameraCue, type Insets } from './camera'
import { ReplayBuffer, planReplay } from './replay'
import { highlights } from './highlight'
import { observeScore } from './score'
import { adjacentPoses, replayPose } from './pose'

export { replayPose }

export * from './camera'
export * from './replay'

export type View = 'broadcast' | 'player' | 'court'

// A fixed replay mount should not zoom on every shuffle. Fit each shot
// to the union of the two players' swept positions, keeping their ranges
// separate. Both interpolation endpoints are included at each cut.
function shotCoverage(clip: ReturnType<ReplayBuffer<Snapshot>['pin']>, first: number, last: number) {
  const ranges = [new Box3(), new Box3()]
  const apex = new Vector3(0, -Infinity, 0)
  clip.visit(first, last, pose => {
    if (pose.phase !== 'rally') return
    if (pose.ball.position.y > apex.y) apex.copy(pose.ball.position)
    for (const side of [0, 1] as const) {
      const position = pose.players[side].position
      ranges[side].min.min(position)
      ranges[side].max.max(position)
    }
  })
  if (!Number.isFinite(apex.y)) return
  // The highest screen point can occur slightly before the physical
  // apex as depth changes. Leave one ball radius of extra headroom.
  apex.y += 0.02
  return { ranges, apex }
}

/** The app owns playback. Feed the sampled poses to the scene in the same frame as the camera. */
export function createReplay(history: ReplayBuffer<Snapshot>, hit: StudioEvent, extent: 'stroke' | 'point' = 'stroke', holdLanding = false) {
  if (hit.kind !== 'paddle') return
  const segment = history.segmentAt(hit.tick / HZ, adjacentPoses)
  if (!segment || segment.first >= segment.last || segment.frame.phase !== 'rally' ||
      segment.frame.tick !== hit.tick) return
  const impact = segment.recorded
  const { closeIn, closeOut, ...plan } = planReplay(segment.first, impact, segment.last, hit.speed, extent, holdLanding)
  const clip = history.pin(plan.start, plan.end)
  const approach = shotCoverage(clip, plan.start, closeIn)
  const follow = shotCoverage(clip, closeOut, plan.end)
  const insert = [closeIn, impact, closeOut].map(time => ({
    ball: replayPose(clip.sample(time)!).ball.position, relativeTime: time - impact,
  }))
  const centre = { ...hit.position }
  const finish = replayPose(clip.sample(plan.end)!).ball.position
  return {
    ...plan,
    frame(elapsed: number) {
      const edit = plan.at(elapsed)
      const sample = clip.sample(edit.sourceTime)!
      const state = replayPose(sample)
      const ball = state.ball.position
      const cue: CameraCue = {
        shot: edit.shot, halfSpan: plan.halfSpan, athletes: state.players,
        insert: edit.shot === 'contact' ? insert : undefined,
        coverage: edit.shot === 'approach' ? approach : edit.shot === 'follow' ? follow : undefined,
        impact: centre, ball, finish, relativeTime: edit.sourceTime - impact,
      }
      return { ...sample, state, cue, rate: edit.rate, done: edit.done, ball }
    },
  }
}

/** Cut to the last recorded blade contact of the completed rally. The
 * outcome remains an authoritative engine event, even for a missed return.
 * Pass the complete event list for the recorded interval. */
export function createPointReplay(history: ReplayBuffer<Snapshot>, events: readonly StudioEvent[], point: StudioEvent, holdLanding = true) {
  if (point.kind !== 'point') return
  const decision = history.segmentAt(point.tick / HZ, () => false)?.frame
  if (!decision || decision.tick !== point.tick || decision.phase === 'ready' || decision.phase === 'rally') return
  const rally = history.segmentAt((point.tick - 1) / HZ, adjacentPoses)
  if (!rally || rally.frame.phase !== 'rally' || rally.frame.tick !== point.tick - 1) return
  let hit: StudioEvent | undefined
  for (const event of events) {
    if (event.kind === 'paddle' && event.tick < point.tick && (!hit || event.tick > hit.tick)) hit = event
  }
  if (!hit || hit.tick / HZ < rally.first - 1e-8) return
  const clip = createReplay(history, hit, 'point', holdLanding)
  if (clip) return { ...clip, impactTick: hit.tick }
}

/** read(tick, 1) must decode a fresh packet from the native replay cursor.
 * No recorded event is published to gameplay, audio or statistics. */
export type ReadReplay = (tick: number, alpha: 1) => {
  state: Snapshot
  events: readonly StudioEvent[]
} | undefined | null

/** Pull a bounded, chronological section of the native ring only on request.
 * The host passes the oldest retained tick or the beginning of an isolated
 * rally. Don't use an earlier decision if the engine has reset or wrapped. */
export function createReviewReplay(read: ReadReplay, oldest: number, point: StudioEvent) {
  if (point.kind !== 'point' || !Number.isSafeInteger(point.tick) || point.tick > 0xffffffff ||
      !Number.isSafeInteger(oldest) || oldest < 0 || oldest >= point.tick) return
  const first = Math.max(oldest, point.tick - 4 * HZ)
  const history = new ReplayBuffer<Snapshot>(point.tick - first + 1, state => state)
  const events: StudioEvent[] = []
  for (let tick = first; tick <= point.tick; ++tick) {
    const packet = read(tick, 1)
    if (!packet || packet.state.tick !== tick) return
    history.record(tick / HZ, packet.state)
    for (const event of packet.events) {
      if (event.tick === tick && (event.kind === 'paddle' || event.kind === 'point')) events.push(event)
    }
  }
  if (!events.some(e => e.kind === 'point' && e.tick === point.tick && e.side === point.side)) return
  return createPointReplay(history, events, point)
}

export function createHighlights(ctx: StudioContext, animation?: CreateModule) {
  return highlights(ctx, (history, events, point) => createPointReplay(history, events, point, false), animation)
}

export type ReplayClip = NonNullable<ReturnType<typeof createReplay>>
export type Playback = { clip: ReplayClip; elapsed: number; heldTick: number }

/**
 * Keep the master angle through gameplay. A point event arms a delayed
 * reaction cut. A live restart always wins over the pending edit.
 */
export const createModule = ((ctx: StudioContext) => {
  const rig = new BroadcastRig(1, ctx.camera)
  const overlay = observeScore(ctx)
  const search = ctx.canvas?.ownerDocument?.defaultView?.location.search
  const requested = new URLSearchParams(search).get('camera')
  let view: View = requested === 'player' || requested === 'court' ? requested : 'broadcast'
  let safe: Insets | undefined
  let aspect = ctx.camera.aspect
  let winner: Side | undefined
  let head: Object3D | undefined
  const face = new Vector3()
  let titleChanged = false
  let pointTick = 0
  let lastTick = -1
  let reviewedTick = -1
  let shot: CameraCue['shot'] = 'wide'
  const wide: Extract<CameraCue, { shot: 'wide' | 'sideline' }> = { shot: 'wide' }

  let selected: ReturnType<ReplayClip['frame']> | undefined
  let selectedTick = -1

  // The host owns the replay clock and freezes the native game. Select
  // once before rendering scene layers. Keep HUD/score on the live state.
  function selectFrame(live: Snapshot, playback?: Playback) {
    selected = undefined
    if (playback && live.tick === playback.heldTick &&
        (live.phase === 'point' || live.phase === 'game' || live.phase === 'match') &&
        playback.elapsed >= 0 && playback.elapsed < playback.clip.duration) {
      selected = playback.clip.frame(playback.elapsed)
      selectedTick = live.tick
    }
    return selected?.state ?? live
  }

  function frame(state: Snapshot) {
    if (titleChanged) {
      overlay.refresh()
      titleChanged = false
    }
    const edit = selected
    selected = undefined
    if (edit && state === edit.state) {
      reviewedTick = selectedTick
      winner = undefined
      head = undefined
      shot = edit.cue.shot
      if ('impact' in edit.cue) edit.cue.score = overlay.rect
      rig.frame(edit.cue, aspect, safe)
      return
    }
    const live = state.phase === 'ready' || state.phase === 'rally'
    if (live || state.tick < lastTick) {
      winner = undefined
      head = undefined
    }
    if (live || state.tick !== reviewedTick) reviewedTick = -1
    // Keep the landing in the master until the reaction cut. A replay can
    // also end or be skipped while the ball is still parked on the floor.
    // Once the host advances, the rig releases the lens in simulation time.
    const hold = state.phase === 'point' ? 0.2 : 0.55
    const elapsed = (state.tick - pointTick) / HZ
    const landing = state.tick === reviewedTick || (winner !== undefined && elapsed < hold)
    // Small browser toolbar resizes must not cut back and forth mid-rally.
    const threshold = wide.shot === 'sideline' ? 1.10 : 1.15
    wide.shot = view === 'broadcast' && aspect >= threshold ? 'sideline' : 'wide'
    wide.dt = lastTick < 0 ? undefined : (state.tick - lastTick) / HZ
    wide.ball = state.phase === 'rally' || landing ? state.ball.position : undefined
    wide.score = overlay.rect
    wide.titleBottom = overlay.titleBottom
    wide.subjects = state.players
    lastTick = state.tick
    let cue: CameraCue = wide
    if (view === 'player') {
      cue = {
        shot: 'player', player: state.players[0].position, opponent: state.players[1].position,
        ball: wide.ball, score: wide.score, titleBottom: wide.titleBottom, dt: wide.dt,
      }
    } else if (winner !== undefined && elapsed >= hold) {
      const player = state.players[winner].position
      const anchor = head?.getWorldPosition(face)
      cue = {
        shot: 'reaction', player, elapsed: elapsed - hold,
        titleBottom: wide.titleBottom, score: wide.score,
        head: anchor && anchor.y > player.y + 0.8 && anchor.y < player.y + 2.2 ? anchor : undefined,
      }
    }
    shot = cue.shot
    rig.frame(cue, aspect, safe)
  }

  const module = {
    get shot() { return shot },
    selectFrame,
    setView(value: View) { view = value },
    setInsets(value?: Insets) { safe = value },
    dispose: overlay.dispose,
    resize(width: number, height: number) {
      overlay.connect()
      if (width > 0 && height > 0) aspect = width / height
    },
    event(event: StudioEvent) {
      if (event.kind === 'let') titleChanged = true
      if (event.kind === 'point' || event.kind === 'game' || event.kind === 'match') {
        titleChanged = true
        if (winner === undefined) pointTick = event.tick
        winner = event.side
        // The optional animated rig updates before this module. Without it
        // retain the static torso framing used by calibration and tests.
        head = ctx.scene?.getObjectByName('studio.animation.' + winner)?.getObjectByName('Head')
      }
    },
    frame,
  }
  return module
}) satisfies CreateModule
