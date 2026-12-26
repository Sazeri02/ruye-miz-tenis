import type { StudioContext, StudioModule } from '../contracts'
import { Court } from './court'
import { createMix, type Channel } from './mix'

export type { Channel }

export interface AudioModule extends StudioModule {
  unlock(): Promise<boolean>
  setVolume(channel: Channel, value: number): void
  click(): void
}

/** Local gesture policy. A host can also call unlock() from its Start button. */
export function createModule(ctx: StudioContext): AudioModule {
  const doc = ctx.root.ownerDocument
  const court = new Court()
  const volumes: Record<Channel, number> = { master: 0.84, court: 1, crowd: 1, ui: 1 }
  let output: AudioContext | undefined
  let mix: ReturnType<typeof createMix> | undefined
  let disposed = false
  let tick = 0

  function active() {
    return !doc.hidden && output?.state === 'running' ? mix : undefined
  }

  async function unlock() {
    if (disposed || doc.hidden || typeof AudioContext === 'undefined') return false
    try {
      output ??= new AudioContext({ latencyHint: 'interactive' })
      if (output.state !== 'running') await output.resume()
      if (disposed || doc.hidden || output?.state !== 'running') return false
      mix ??= createMix(output, output.destination, true, volumes)
      return true
    } catch {
      // Browsers can refuse audio or suspend it on device changes.
      return false
    }
  }

  function gesture() {
    if (!active()) void unlock()
  }
  function visibility() {
    if (doc.hidden) {
      mix?.clearExchange()
      void output?.suspend().then(() => {
        // A quick tab switch may have returned before suspend settled.
        if (!doc.hidden && !disposed) void unlock()
      }).catch(() => {})
    } else if (output) void unlock()
  }
  const gestures = ['pointerdown', 'keydown', 'touchend'] as const
  for (const name of gestures) doc.addEventListener(name, gesture, true)
  doc.addEventListener('visibilitychange', visibility)

  function advance(nextTick: number) {
    if (nextTick < tick) mix?.clearExchange()
    tick = nextTick
  }

  function click() {
    active()?.play({ cue: 'ui', tick, gain: 0.12, rate: 1, pan: 0, hard: false })
  }
  function onClick(e: MouseEvent) {
    if (e.target instanceof Element && e.target.closest('button,[role="button"]')) click()
  }
  ctx.root.addEventListener('click', onClick)

  return {
    unlock, click,
    setVolume(channel, value) {
      if (!Number.isFinite(value)) return
      volumes[channel] = Math.max(0, Math.min(1, value))
      mix?.setVolume(channel, volumes[channel])
    },
    input(command, state) {
      // Read only. The host can run several physics ticks per render.
      const sink = active()
      if (sink) {
        court.step(state, sink.play)
        if (command.swing || command.serve) court.stroke(state.tick)
      }
    },
    event(event, state) {
      advance(event.tick)
      if (event.kind === 'serve') active()?.hush()
      const sound = court.event(event, state)
      if (sound) active()?.play(sound)
    },
    frame(state) {
      advance(state.tick)
      if (state.phase === 'rally' || state.phase === 'ready') court.listen(ctx.camera)
      const sink = active()
      if (sink) {
        court.step(state, sink.play)
        sink.frame(tick, court.audienceLevel(state.phase))
      }
    },
    dispose() {
      if (disposed) return
      disposed = true
      for (const name of gestures) doc.removeEventListener(name, gesture, true)
      doc.removeEventListener('visibilitychange', visibility)
      ctx.root.removeEventListener('click', onClick)
      mix?.dispose()
      void output?.close().catch(() => {})
      mix = undefined
      output = undefined
    },
  }
}
