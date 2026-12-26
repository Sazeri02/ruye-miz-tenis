import { expect, test } from 'vitest'
import type { InputCommand, Snapshot, StudioEvent } from '../../src/contracts'
import { advanceToPlayer, nativeTable, type NativeTable } from '../../src/tournament'
import { fixture } from './fixture'

test('an off-screen native table runs only delegated matches and copies each game', async () => {
  const draw = fixture()
  const seeds = new Set<number>()
  const state = {} as Snapshot
  const host: NativeTable = {
    reset(seed, bestOf) {
      seeds.add(seed)
      expect(bestOf).toBe(3)
      state.tick = 0
      return state
    },
    command: () => ({} as InputCommand),
    step() {
      state.tick++
      state.phase = state.tick === 2 ? 'match' : 'game'
      state.games = [0, state.tick]
      state.score = [state.tick + 4, 11]
      const game = { tick: state.tick, kind: 'game', side: 1 } as StudioEvent
      const events: StudioEvent[] = [game]
      if (state.phase === 'match') events.push({ ...game, kind: 'match' })
      return { state, events }
    },
  }
  const step = await advanceToPlayer(draw, 'p1', nativeTable(host))
  expect(seeds.size).toBe(2)
  expect(draw.results[0].games).toEqual([[5, 11], [6, 11]])
  expect(step).toMatchObject({ kind: 'play', appearance: { opponent: { id: 'p5' } } })
})

test('a stalled, over-budget or incomplete native simulation never invents a result', async () => {
  const draw = fixture()
  const state = {} as Snapshot
  const host: NativeTable = {
    reset() { state.tick = 0; return state },
    command: () => ({} as InputCommand),
    step() { return { state, events: [] } },
  }
  const table = nativeTable(host, { maxTicks: 10 })
  await expect(advanceToPlayer(draw, 'p1', table)).rejects.toThrow('Non-consecutive')
  host.step = () => ({ state: { ...state, tick: ++state.tick }, events: [] })
  await expect(advanceToPlayer(draw, 'p1', table)).rejects.toThrow('tick limit')
  state.phase = 'match'
  await expect(advanceToPlayer(draw, 'p1', table)).rejects.toThrow('Missing terminal')
  expect(draw.results.length).toBe(0)
})
