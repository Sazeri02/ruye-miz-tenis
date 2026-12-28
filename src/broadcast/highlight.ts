import { ballTrack } from './ballTrack'
import { actorTrack, type AnimationCues } from './actorTrack'
import { HZ, type CreateModule, type StudioContext, type InputCommand, type Side, type Snapshot, type StudioEvent } from '../contracts'
import { BroadcastRig, type Insets } from './camera'
import { ReplayBuffer } from './replay'
import type { createPointReplay } from './index'

export interface Readout {
  tick: number
  offsetMs: number
  rate: number
  progress: number
  done: boolean
}

type Clip = NonNullable<ReturnType<typeof createPointReplay>> & {
  outcome: 'point' | 'game' | 'match'
  score: readonly [number, number]
  winner: Side
  striker: Side
  bounceTick?: number
}

// The host decodes a new, detached snapshot on every native step. Retain
// references to at most four seconds of the current rally. A long pause or
// wait for a serve must not evict the shot, or trigger native re-simulation.
export function highlights(ctx: StudioContext, cut: typeof createPointReplay, animation?: CreateModule) {
  const capacity = 4 * HZ + 1
  const history = new ReplayBuffer<Snapshot>(capacity, state => state)
  const turns = ballTrack(capacity)
  let print: ReturnType<typeof turns.hold> | undefined
  const rig = new BroadcastRig(1, ctx.camera)
  const cues: AnimationCues = { contacts: new WeakMap(), swings: new WeakMap() }
  let actors: ReturnType<typeof actorTrack>
  let hit: StudioEvent | undefined
  let bounce: StudioEvent | undefined
  let point: { event: StudioEvent; state: Snapshot } | undefined
  let clip: Clip | undefined
  let lastTick = -1

  let paint: ((sample: Readout) => void) | undefined
  let measure: (() => Insets) | undefined
  let safe: Insets | undefined
  let playing = false
  let elapsed = 0
  let previous: number | undefined
  let priorSource: number | undefined
  let dirty = false

  function suspend() { previous = undefined }
  function resize() { safe = undefined }

  function stop() {
    print?.restore()
    print = undefined
    actors?.restore()
    actors = undefined
    paint = previous = priorSource = undefined
    measure = safe = undefined
    playing = dirty = false
  }

  function clear() {
    stop()
    history.clear()
    hit = bounce = point = clip = undefined
  }

  function observe(state: Snapshot) {
    if (state.tick < lastTick || (point && state.phase === 'rally')) clear()
    turns.observe(state)
    lastTick = state.tick
  }

  function input(state: Snapshot, command?: InputCommand) {
    observe(state)
    if (state.phase !== 'rally') return
    history.record(state.tick / HZ, state)
    if (command?.swing) cues.swings.set(state, { ...command })
  }

  function event(e: StudioEvent, state: Snapshot) {
    observe(state)
    if (state.tick !== e.tick) return
    if (e.kind === 'serve' || e.kind === 'let') clear()
    if (e.kind === 'serve' || e.kind === 'paddle') {
      const contacts = cues.contacts.get(state)
      if (contacts) contacts.push(e)
      else cues.contacts.set(state, [e])
    }
    if (e.kind === 'paddle') {
      hit = e
      bounce = undefined
    }
    if (e.kind === 'table' && hit && !bounce) bounce = e
    if (e.kind === 'point') {
      history.record(state.tick / HZ, state)
      point = { event: e, state }
    }
  }

  function prepare() {
    if (clip) return clip
    if (!point || !hit) return
    const { event, state } = point
    if (state.phase === 'rally' || state.phase === 'ready') return
    const edit = cut(history, [hit], event)
    if (!edit) return
    clip = {
      ...edit, winner: event.side, striker: hit.side, outcome: state.phase,
      score: state.phase === 'point' ? state.score : state.games,
      bounceTick: bounce && bounce.tick > hit.tick && bounce.tick < event.tick ? bounce.tick : undefined,
    }
    return clip
  }

  function start(update: (sample: Readout) => void, layout?: () => Insets) {
    const edit = prepare()
    if (!edit) return
    stop()
    const ball = ctx.scene?.getObjectByName('Match ball')
    if (ball) print = turns.hold(ball)
    if (animation) actors = actorTrack(ctx, animation, history, cues, edit.end)
    elapsed = 0
    paint = update
    measure = layout
    playing = dirty = true
  }

  function toggle() {
    if (!clip || !paint) return
    if (elapsed >= clip.duration) elapsed = 0
    playing = !playing
    dirty = true
    suspend()
  }

  function seek(tick: number) {
    if (!clip || !paint || !Number.isFinite(tick)) return
    elapsed = clip.timeAt(tick / HZ)
    playing = false
    dirty = true
    suspend()
  }

  function step(direction: 1 | -1) {
    if (!clip || !paint) return
    const tick = clip.at(elapsed).sourceTime * HZ
    // Sub-tick poses have two adjacent stops. Ignore rounding at exact ticks.
    seek(direction === 1 ? Math.floor(tick + 1e-7) + 1 : Math.ceil(tick - 1e-7) - 1)
  }

  // Only advance on a submitted frame. Use elapsed display time independently
  // of the simulation catch-up cap. Visibility changes rebase this clock.
  function draw(now: number) {
    if (!clip || !paint) return
    if (playing && previous !== undefined) {
      elapsed = Math.min(clip.duration, elapsed + Math.max(0, now - previous) / 1000)
    }
    previous = now
    const sample = clip.frame(elapsed)
    if (sample.done) playing = false
    const rate = playing ? sample.rate : 0
    const dt = Math.max(0, sample.sourceTime - (priorSource ?? sample.sourceTime))
    priorSource = sample.sourceTime
    safe ??= measure?.()
    const alpha = sample.state.tick === sample.before.tick ? sample.mix : 0
    print?.frame(sample.before, sample.mix)
    actors?.frame(sample.state.tick, alpha)
    rig.frame(sample.cue, ctx.camera.aspect, safe)
    const offsetMs = Math.round((sample.sourceTime - clip.impactTick / HZ) * 1000)
    paint({ tick: sample.state.tick, offsetMs, rate, progress: elapsed / clip.duration, done: sample.done })
    dirty = false
    return { ...sample, rate, dt, alpha, animated: !!actors }
  }

  return {
    input, event, observe, prepare, start, toggle, seek, step, draw, suspend, resize, stop,
    get active() { return !!paint },
    get playing() { return playing },
    get dirty() { return dirty },
  }
}
