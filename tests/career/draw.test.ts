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

it('restores a winning round and its bracket together and refuses a divergent result', () => {
  const ctx = {} as StudioContext
  const slots = new Map<string, string>()
  const storage = { getItem: (k: string) => slots.get(k) ?? null, setItem: (k: string, v: string) => slots.set(k, v) }
  const career = createModule(ctx, storage)
  career.start({ name: 'Jo', style: 'attack', hand: 'left' })
  career.train('rest')
  career.train('rest')
  const { event, field } = drawSetup(career.state!, 0)
  const quarter = { id: 'Q1', players: [field[0]!, field[1]!] as const, roundSize: 8, games: [], winner: null }
  const draw: CareerDraw = { event, seeds: field, next: [quarter], matches: [quarter], save() { return JSON.stringify(this) } }
  const binding = career.beginDrawMatch(draw)
  Object.assign(quarter, { games: [[11, 1], [11, 2], [11, 3]], winner: field[0] })
  Object.assign(draw, { next: [] })
  binding.onRecorded()
  const restored = createModule(ctx, storage)
  expect(restored.hasDraw).toBe(true)
  expect(() => restored.beginMatch()).toThrow('Resume your saved draw')
  expect(restored.active).toBeNull()
  const bracket = restored.restoreDraw(JSON.parse)
  expect(bracket.matches[0].games).toEqual(quarter.games)
  expect(drawFixture(restored.state!, bracket)).toBeNull()
  expect(() => restored.restoreDraw(encoded => {
    const other = JSON.parse(encoded)
    other.matches[0].games[0][1]++
    return other
  })).toThrow('records differ')
  const semi = { id: 'S1', players: [field[2], field[0]], roundSize: 4, games: [], winner: null }
  bracket.next.push(semi)
  bracket.matches.push(semi)
  const second = restored.beginDrawMatch(bracket)
  Object.assign(semi, { games: [[11, 6], [11, 7], [11, 8]], winner: field[2] })
  second.onRecorded()
  expect(restored.state?.week).toBe(2)
  expect(createModule(ctx, storage).restoreDraw(JSON.parse)).toBeNull()
})
