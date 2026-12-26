import { createReviewReplay } from '../../src/broadcast'
import { HZ, type StudioModule } from '../../src/contracts'
import type { loadEngine } from '../../src/app/engine'

// Capture public engine packets for one seeded point. Keep the same
// event order when moving through the approach, impact and follow shots.
export function motion(engine: Awaited<ReturnType<typeof loadEngine>>, modules: StudioModule[]) {
  const serve = { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, power: 0.45, spin: 0, swing: false, serve: true }
  const start = engine.reset(0)
  const frames = [{ state: start, events: [] } as ReturnType<typeof engine.step>]
  for (let tick = 1; tick <= 4 * HZ; tick++) {
    const packet = engine.step({ ...serve, serve: tick === 1 })
    frames.push(packet)
    if (packet.events.some(e => e.kind === 'point')) break
  }
  const decision = frames.at(-1)!.events.find(e => e.kind === 'point')
  const clip = decision && createReviewReplay(t => frames[t], 0, decision)
  if (!clip) throw Error('Missing point replay')
  let cursor = 0
  for (const m of modules) m.input?.(serve, start)
  return (shot: string) => {
    const cut = clip.frame(shot === 'approach' ? 0 : shot === 'follow' ? clip.duration - 1e-8 : clip.impactTime)
    const offset = shot.startsWith('impact:') ? Number(shot.slice(7)) : 0
    const state = shot === 'serve' ? frames[95].state : offset ? frames[cut.state.tick + offset].state : cut.state
    if (state.tick < cursor) throw Error('Expected chronological review')
    while (cursor < state.tick) {
      const packet = frames[++cursor]
      for (const event of packet.events) for (const m of modules) m.event?.(event, packet.state)
    }
    const cue = shot === 'wide' || shot === 'serve'
      ? { shot: 'sideline' as const, subjects: state.players, ball: state.ball.position }
      : cut.cue
    return { state, cue }
  }
}
