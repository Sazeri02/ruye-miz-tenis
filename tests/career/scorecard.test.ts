import { expect, it } from 'vitest'
import type { Snapshot, StudioContext, StudioEvent } from '../../src/contracts'
import { advance, createModule, importCareer, startCareer } from '../../src/career'

const player = { name: 'Noa', hand: 'right', style: 'balanced' } as const
function start() {
  const career = createModule({} as StudioContext)
  career.start(player)
  career.train('power')
  career.train('rest')
  career.beginMatch()
  return career
}

it('records game totals once after duplicate deliveries and snapshot reuse', () => {
  const career = start()
  const state = { tick: 1, phase: 'game', games: [0, 0], score: [11, 8] } as Snapshot
  for (let i = 1; i <= 3; i++) {
    state.tick = i
    state.games[0] = i
    if (i === 3) state.phase = 'match'
    const event = { tick: i, kind: 'game', side: 0 } as StudioEvent
    career.event!(event, state)
    career.event!(event, state)
    if (i === 3) career.event!({ ...event, kind: 'match' }, state)
    state.score[1]++
    if (i === 2) state.score[0] = 12
  }
  const card = [[11, 8], [11, 9], [12, 10]]
  expect(career.state?.results[0]?.card).toEqual(card)
  expect(importCareer(career.backup()).state.results[0]?.card).toEqual(card)
})

it('rejects incomplete or impossible game histories without throwing in the event loop', () => {
  const career = start()
  const event = { tick: 100, kind: 'game', side: 0 } as StudioEvent
  const state = { tick: 100, phase: 'game', games: [1, 0], score: [12, 8] } as Snapshot
  career.event!(event, state)
  expect(career.active).toBeNull()
  expect(career.scoringError).toBe('Invalid game score')
  career.beginMatch()
  expect(career.scoringError).toBeNull()
  expect(career.state?.wins).toBe(0)
  const save = advance(advance(startCareer(player), 'power'), 'rest')
  expect(() => advance(save, {
    id: 'career-1-1-1', games: [3, 1], card: [[11, 4], [11, 0], [11, 8], [8, 11]]
  })).toThrow()
})

it('rejects stale or malformed aggregate results and accepts a legitimate defeat', () => {
  const career = start()
  const event = { tick: 50, side: 1, kind: 'match' } as StudioEvent
  const state = { tick: 51, phase: 'match', games: [1, 3] } as Snapshot
  career.event!(event, state)
  career.event!(event, { ...state, tick: 50, games: [-1, 3] })
  expect(career.state?.losses).toBe(0)
  career.event!({ ...event, tick: 51 }, state)
  expect(career.state?.losses).toBe(1)
})
