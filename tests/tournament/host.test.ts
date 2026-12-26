import { expect, test } from 'vitest'
import type { StudioContext } from '../../src/contracts'
import { beginAppearance, createModule, Tour, tournamentModule } from '../../src/tournament'
import { field, spec } from './fixture'
import { runCheckpoint } from './host'

test('one registered observer per app context, reset failure releases the binding', async () => {
  const ctx = {} as StudioContext
  const tour = new Tour('p8', field(8), spec.startsAt)
  const module = createModule(ctx)
  expect(createModule(ctx)).toBe(module)
  await expect(beginAppearance(ctx, tour, () => { throw Error('Engine offline') })).rejects.toThrow('Engine offline')
  const match = await beginAppearance(ctx, tour, () => {})
  expect(match).toMatchObject({ eventTitle: 'Opal Quay Open · Quarterfinals', startsAt: spec.startsAt, names: ['Player 8', 'Player 1'], ids: ['p8', 'p1'], table: 1, bestOf: 3 })
  await expect(beginAppearance(ctx, tour, () => {})).rejects.toThrow('unavailable')
  module.dispose?.()
  expect(tournamentModule(ctx)).toBeUndefined()
  await expect(beginAppearance(ctx, tour, () => {})).rejects.toThrow('registered')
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

test('a cancelled asynchronous reset cannot consume old scores or clear a new binding', async () => {
  const ctx = {} as StudioContext
  const tour = new Tour('p8', field(8), spec.startsAt)
  const module = createModule(ctx)
  let rejectOld!: (reason: Error) => void
  const old = beginAppearance(ctx, tour, () => new Promise<void>((_, reject) => { rejectOld = reject }))
  await Promise.resolve()
  expect(rejectOld).toBeTypeOf('function')
  module.event!({ kind: 'match' } as never, {} as never)
  expect(module.error).toBeNull()
  module.cancel()
  const next = beginAppearance(ctx, tour, async () => {})
  await expect(old).rejects.toMatchObject({ name: 'AbortError' })
  await expect(next).resolves.toMatchObject({ ids: ['p8', 'p1'] })
  rejectOld(Error('late failure'))
  await expect(beginAppearance(ctx, tour, () => {})).rejects.toThrow('unavailable')
  expect(tour.current.results).toHaveLength(0)
  module.dispose?.()
})

test('menu and career hooks can reach the registered observer from their shared root', async () => {
  const root = {} as HTMLElement
  const ctx = { root } as StudioContext
  const tour = new Tour('p2', field(2), spec.startsAt, 5)
  const observer = createModule(ctx)
  expect(tournamentModule(root)).toBe(observer)
  const request = await beginAppearance(root, tour, () => {})
  expect(observer.activeMatchId).toBe(request.id)
  observer.dispose?.()
  expect(tournamentModule(root)).toBeUndefined()
  expect(() => observer.bind(tour.current, request.id)).toThrow('disposed')
  const replacement = createModule(ctx)
  observer.dispose?.()
  expect(tournamentModule(root)).toBe(replacement)
})
