import { expect, test } from 'vitest'
import type { StudioContext } from '../../src/contracts'
import { beginAppearance, createModule, Tour, tournamentModule } from '../../src/tournament'
import { field, spec } from './fixture'
import { runCheckpoint } from './host'

test('one registered observer per app context, reset failure releases the binding', () => {
  const ctx = {} as StudioContext
  const tour = new Tour('p8', field(8), spec.startsAt)
  const module = createModule(ctx)
  expect(createModule(ctx)).toBe(module)
  expect(() => beginAppearance(ctx, tour, () => { throw Error('Engine offline') })).toThrow('Engine offline')
  const match = beginAppearance(ctx, tour, () => {})
  expect(match).toMatchObject({ names: ['Player 8', 'Player 1'], ids: ['p8', 'p1'], table: 1, bestOf: 3 })
  expect(() => beginAppearance(ctx, tour, () => {})).toThrow('unavailable')
  module.dispose?.()
  expect(tournamentModule(ctx)).toBeUndefined()
  expect(() => beginAppearance(ctx, tour, () => {})).toThrow('registered')
})

test('host can reload at each human appearance through the entire three-event season', async () => {
  const map = new Map<string, string>()
  const storage = {
    getItem(key: string) { return map.get(key) ?? null },
    setItem(key: string, value: string) { map.set(key, value) },
  } as Storage
  for (let i = 0; i < 9; i++) {
    const state = await runCheckpoint(storage)
    expect(state.source).toBe(i ? 'loaded' : 'empty')
    expect(state.complete).toBe(i === 8)
    if (state.complete) expect(state).toMatchObject({ count: 21, stops: 3, champion: 'p8', leader: 'p8', points: 1 + 250 + 500 + 1000 })
  }
})
