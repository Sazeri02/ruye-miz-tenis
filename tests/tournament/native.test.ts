import { expect, test } from 'vitest'
import type { InputCommand, Snapshot, StudioEvent } from '../../src/contracts'
import { advanceToPlayer, nativeTable, type NativeTable } from '../../src/tournament'
import { fixture } from './fixture'

function ready() {
  return { tick: 0, phase: 'ready', score: [0, 0], games: [0, 0] } as Snapshot
}

test('an off-screen native table runs only delegated matches and copies each game', async () => {
  const draw = fixture()
  const seeds = new Set<number>()
  const state = {} as Snapshot
  const host: NativeTable = {
    reset(seed, bestOf) {
      seeds.add(seed)
      expect(bestOf).toBe(3)
      return Object.assign(state, ready())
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
    reset() { return Object.assign(state, ready()) },
    command: () => ({} as InputCommand),
    step() { return { state, events: [] } },
  }
  const table = nativeTable(host, { maxTicks: 10 })
  await expect(advanceToPlayer(draw, 'p1', table)).rejects.toThrow('Non-consecutive')
  host.step = () => ({ state: { ...state, tick: ++state.tick }, events: [] })
  await expect(advanceToPlayer(draw, 'p1', table)).rejects.toThrow('tick limit')
  host.step = () => ({ state: { ...state, tick: ++state.tick, phase: 'match' }, events: [] })
  await expect(advanceToPlayer(draw, 'p1', table)).rejects.toThrow('Missing terminal')
  expect(draw.results.length).toBe(0)
})

test.each(['rally', 'late', 'duplicate', 'contradictory'])('rejects a %s scoring packet on a background table', async fault => {
  const draw = fixture()
  let tick = 0
  const host: NativeTable = {
    reset() { tick = 0; return ready() },
    command: () => ({} as InputCommand),
    step() {
      tick++
      const late = fault === 'late'
      const done = tick === (late ? 3 : 2)
      const games = fault === 'duplicate' ? 2 : Math.min(2, tick)
      const state = {
        tick, games: [games, 0], score: [11, 8],
        phase: done || fault === 'duplicate' ? 'match' : fault === 'rally' ? 'rally' : 'game',
      } as Snapshot
      const game = { tick, kind: 'game', side: 0 } as StudioEvent
      const events: StudioEvent[] = late && done ? [] : [game]
      if (fault === 'duplicate') events.push(game)
      if (state.phase === 'match') events.push({ ...game, kind: 'match' })
      if (fault === 'contradictory' && done) events.push({ ...game, kind: 'match', side: 1 })
      return { state, events }
    },
  }
  await expect(advanceToPlayer(draw, 'p1', nativeTable(host))).rejects.toThrow()
  expect(draw.results).toHaveLength(0)
})

test.each(['tick', 'phase', 'games', 'score'])('a stale reset with invalid %s cannot consume a command', async field => {
  const draw = fixture()
  let commands = 0
  const state = ready()
  if (field === 'tick') state.tick = 1
  else if (field === 'phase') state.phase = 'rally'
  else state[field as 'games' | 'score'] = [1, 0]
  const table = nativeTable({
    reset: () => state,
    command: () => { commands++; return {} as InputCommand },
    step: () => { throw new Error('Consumed stale input') },
  })
  await expect(advanceToPlayer(draw, 'p1', table)).rejects.toThrow('Invalid table reset')
  expect(commands).toBe(0)
  expect(draw.results).toHaveLength(0)
})

test('a game count cannot advance before the corresponding decision', async () => {
  const draw = fixture()
  let tick = 0
  const run = nativeTable({
    reset: ready,
    command: () => ({} as InputCommand),
    step() {
      tick++
      const state = { ...ready(), tick, phase: 'game', games: [1, 0], score: [11, 9] } as Snapshot
      return { state, events: [] }
    },
  }, { maxTicks: 8 })
  await expect(advanceToPlayer(draw, 'p1', run)).rejects.toThrow('Missing game decision')
  expect(tick).toBe(1)
  expect(draw.results).toEqual([])
})

test('a game break retains the accepted score until native play resumes', async () => {
  const draw = fixture()
  let tick = 0
  const run = nativeTable({
    reset: ready,
    command: () => ({} as InputCommand),
    step() {
      tick++
      const state = {
        ...ready(), tick, phase: 'game', games: [1, 0], score: tick === 1 ? [11, 9] : [9, 11],
      } as Snapshot
      const game = { tick, kind: 'game', side: 0 } as StudioEvent
      return { state, events: tick === 1 ? [game] : [] }
    },
  }, { maxTicks: 8 })
  await expect(advanceToPlayer(draw, 'p1', run)).rejects.toThrow('Inconsistent game break')
  expect(tick).toBe(2)
  expect(draw.results).toEqual([])
})

test('a deciding game requires a terminal packet on the same tick', async () => {
  const draw = fixture()
  let tick = 0
  const run = nativeTable({
    reset: ready,
    command: () => ({} as InputCommand),
    step() {
      tick++
      const state = { ...ready(), tick, phase: 'game', games: [tick, 0], score: [11, 5] } as Snapshot
      const game = { tick, kind: 'game', side: 0 } as StudioEvent
      return { state, events: [game] }
    },
  }, { maxTicks: 4 })
  await expect(advanceToPlayer(draw, 'p1', run)).rejects.toThrow('Missing terminal event')
  expect(tick).toBe(2)
  expect(draw.results).toEqual([])
})
