import type { Snapshot, StudioContext, StudioEvent } from '../../src/contracts'
import { advanceToPlayer, beginAppearance, createModule, Tour, tourSlot } from '../../src/tournament'
import { field, result, spec } from './fixture'

/** One fixture per page load. A real host provides its engine reset and AI match runner. */
export async function runCheckpoint(storage: Storage) {
  const ctx = {} as StudioContext
  const module = createModule(ctx)
  const slot = tourSlot(storage, 'rmt.test.tournament')
  const restored = slot.read()
  if (restored.status !== 'loaded' && restored.status !== 'empty') throw Error(restored.status)
  const tour = restored.status === 'loaded' ? restored.tour : new Tour('p8', field(8), spec.startsAt)
  const persist = () => {
    if (slot.write(tour) !== 'saved') throw Error('Failed to save')
  }
  if (tour.current.champion && !tour.complete) {
    tour.nextEvent()
    persist()
  }
  const step = await advanceToPlayer(tour.current, tour.playerId,
    (m, event) => result(m, event.bestOf).games, { onRecorded: persist })
  if (step.kind === 'play') {
    const fixture = await beginAppearance(ctx, tour, match => {
      if (match.ids[0] !== 'p8') throw Error('Wrong player assigned')
    }, persist, 'competitor')
    const target = (fixture.bestOf + 1) / 2
    for (let win = 1; win <= target; win++) {
      const state = {
        phase: win === target ? 'match' : 'game',
        score: [11, 6], games: [win, 0], tick: win * 100,
      } as Snapshot
      const game = { side: 0, tick: state.tick, kind: 'game' } as StudioEvent
      module.event!(game, state)
      if (win === target) module.event!({ ...game, kind: 'match' }, state)
    }
    if (module.error) throw Error(module.error)
  }
  module.dispose?.()
  return {
    source: restored.status, stops: tour.events.length,
    count: tour.events.reduce((sum, e) => sum + e.results.length, 0),
    complete: tour.complete, champion: tour.current.champion?.id,
    leader: tour.leader.id, points: tour.leader.points,
  }
}
