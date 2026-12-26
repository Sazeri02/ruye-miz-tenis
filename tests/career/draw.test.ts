import { expect, it } from 'vitest'
import type { Snapshot, StudioContext, StudioEvent } from '../../src/contracts'
import { createModule, drawFixture, drawSetup } from '../../src/career'
import type { CareerDraw } from '../../src/career'

it('binds player in second draw position and waits for the tournament callback', () => {
  const storage = new Map<string, string>()
  const store = { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v) }
  const ctx = {} as StudioContext
  const career = createModule(ctx, store)
  career.start({ name: 'Nia', hand: 'right', style: 'control' })
  career.train('spin')
  career.train('rest')
  const state = career.state!
  const { event, field } = drawSetup(state, 1000)
  const match = {
    id: event.id + '-R8-M1', players: [field[3]!, field[0]!] as const,
    roundSize: 8, games: [], winner: null
  }
  const draw: CareerDraw = { event, seeds: field, matches: [match], next: [match] }
  expect(drawFixture(state, { ...draw, next: [] })).toBeNull()
  expect(() => drawFixture(state, { ...draw, event: { ...event, id: 'other' } })).toThrow()
  const abandoned = career.beginDrawMatch(draw)
  career.leaveMatch()
  const binding = career.beginDrawMatch(draw)
  expect(binding.nearIndex).toBe(1)
  expect(binding.fixture.opponent).toBe(field[3]!.name)
  expect(binding.onRecorded).toThrow()
  career.event!({ kind: 'match', side: 0 } as StudioEvent, { phase: 'match', games: [3, 0] } as Snapshot)
  expect(career.state?.wins).toBe(0)
  Object.assign(match, { winner: field[0], games: [[9, 11], [11, 7], [10, 12], [1, 11]] })
  abandoned.onRecorded()
  expect(career.state?.wins).toBe(0)
  binding.onRecorded()
  binding.onRecorded()
  expect(career.state?.wins).toBe(1)
  expect(createModule(ctx, store).state?.results[0]).toMatchObject({ games: [3, 1], opponent: field[3]!.name })
})
