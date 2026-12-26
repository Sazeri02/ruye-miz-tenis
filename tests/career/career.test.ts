import { expect, it } from 'vitest'
import type { Snapshot, StudioContext, StudioEvent } from '../../src/contracts'
import {
  advance, createCareer, createModule, exportCareer, importCareer, loadCareer,
  nextMatch, prepare, rankingPoints, recordResult, saveCareer, startCareer
} from '../../src/career'
import type { Career, Games } from '../../src/career'

const player = { name: '  Ana  ', hand: 'left', style: 'attack' } as const
const fresh = () => createCareer(player)
const ready = (state: Career) => prepare(prepare(state, 'spin'), 'rest')
function result(c: Career, games: Games = [3, 0]) {
  return recordResult(c, { id: nextMatch(c)!.id, games })
}
function memory() {
  const slots = new Map<string, string>()
  return {
    slots, getItem: (k: string) => slots.get(k) ?? null,
    setItem: (k: string, v: string) => { slots.set(k, v) }
  }
}

it('validates profile and balances training against tournament fatigue', () => {
  expect(fresh().player.name).toBe('Ana')
  for (const name of [' ', 'a'.repeat(29), 'a\u202eb']) expect(() => createCareer({ ...player, name })).toThrow()
  expect(nextMatch(fresh())).toBeNull()
  const tired = prepare(prepare(fresh(), 'power'), 'power')
  expect(tired.attributes.power).toBe(69)
  expect(nextMatch(tired)!.attributes.power).toBeLessThan(nextMatch(prepare(prepare(fresh(), 'power'), 'rest'))!.attributes.power)
  expect(() => prepare(tired, 'rest')).toThrow()
  expect(fresh().attributes.power).toBe(63)
})

it('rejects stale and unfinished results, awards points once on elimination', () => {
  const q = ready(fresh())
  for (const games of [[2, 2], [3, 3], [-1, 3], [3, 1.5], [4, 2]] as const) {
    expect(() => result(q, games)).toThrow()
  }
  const semi = result(q)
  expect(() => recordResult(semi, { id: nextMatch(q)!.id, games: [3, 0] })).toThrow()
  expect(rankingPoints(semi)).toBe(0)
  const loss = result(semi, [2, 3])
  expect(loss).toMatchObject({ week: 2, sessions: 2, wins: 1, losses: 1, titles: 0, points: [20] })
})

it('rolls seasons forward, retains records and replaces expired points', () => {
  let c = fresh()
  for (let week = 0; week < 8; week++) c = result(result(result(ready(c))))
  expect(c).toMatchObject({ wins: 24, titles: 8, season: 2, week: 1, rank: 1 })
  expect(rankingPoints(c)).toBe(960)
  expect(c.achievements).toEqual(['first-win', 'first-title', 'clean-sweep', 'top-ten', 'number-one'])
  c = result(ready(c), [0, 3])
  expect(rankingPoints(c)).toBe(890)
  expect(c.rank).toBeGreaterThan(c.bestRank)
  expect(c.results).toHaveLength(24)
})

it('replays history, recovers from damaged latest writes and rejects stale tabs', () => {
  const storage = memory()
  const first = startCareer(player)
  const next = advance(first, 'power')
  expect(saveCareer(storage, first)).toBe('saved')
  expect(saveCareer(storage, next)).toBe('saved')
  expect(saveCareer(storage, first)).toBe('conflict')
  expect(saveCareer(storage, advance(first, 'rest'))).toBe('conflict')
  expect(importCareer(exportCareer(next))).toEqual(next)
  expect(() => importCareer(exportCareer(next).replace('power', 'rest'))).toThrow()
  for (const [k, v] of storage.slots) if (v === exportCareer(next)) storage.setItem(k, '{')
  expect(loadCareer(storage)).toEqual({ status: 'recovered', save: first })
  expect(saveCareer(storage, next)).toBe('saved')
  expect(loadCareer(storage)).toEqual({ status: 'loaded', save: next })
})

it('survives a rejected storage write without losing the previous save', () => {
  const storage = memory()
  const first = startCareer(player)
  saveCareer(storage, first)
  storage.setItem = () => { throw new Error('quota') }
  expect(saveCareer(storage, advance(first, 'rest'))).toBe('unavailable')
  expect(loadCareer(storage).save).toEqual(first)
})

it('runs the studio lifecycle and counts only the active fixture once across reloads', () => {
  const storage = memory()
  const ctx = {} as StudioContext
  const career = createModule(ctx, storage)
  const snapshot = { phase: 'match', games: [3, 2] } as Snapshot
  const event = { kind: 'match', side: 0 } as StudioEvent
  const command = { power: 1, spin: -1, moveX: 1, moveZ: 0, aimX: 1, aimZ: 1, swing: true, serve: false }
  career.start(player)
  career.train('power')
  career.train('rest')
  career.event!(event, snapshot)
  career.input!(command, snapshot)
  expect(command.power).toBe(1)
  expect(career.beginMatch().round).toBe('Quarterfinal')
  career.input!(command, snapshot)
  expect(command.power).toBeCloseTo(0.9)
  expect(command.spin).toBeLessThan(0)
  career.event!({ ...event, side: 1 }, snapshot)
  expect(career.state?.wins).toBe(0)
  career.event!(event, snapshot)
  career.event!(event, snapshot)
  expect(career.state?.wins).toBe(1)
  const restored = createModule(ctx, storage)
  expect(restored.state).toEqual(career.state)
  expect(restored.beginMatch().round).toBe('Semifinal')
  restored.dispose!()
  expect(restored.active).toBeNull()
})

it('detects an intervening tab even when it writes the previously empty slot', () => {
  const storage = memory()
  const ctx = {} as StudioContext
  const a = createModule(ctx, storage)
  a.start(player)
  const b = createModule(ctx, storage)
  b.train('spin')
  a.train('footwork')
  expect(a.status).toBe('conflict')
  expect(loadCareer(storage).save?.state).toEqual(b.state)
})

it('continues offline on quota failure and saves missed actions on the next write', () => {
  const storage = memory()
  const career = createModule({} as StudioContext, storage)
  career.start(player)
  const write = storage.setItem
  storage.setItem = () => { throw new Error('quota') }
  career.train('precision')
  expect(career.status).toBe('unavailable')
  storage.setItem = write
  career.train('rest')
  expect(career.status).toBe('saved')
  expect(loadCareer(storage).save?.actions).toEqual(['precision', 'rest'])
})

it('retains a 25-season history and restores exactly after 120 more actions', () => {
  let save = startCareer(player)
  for (let i = 0; i < 1000; i++) {
    const match = nextMatch(save.state)
    save = advance(save, match ? { id: match.id, games: [3, 0] } : 'rest')
  }
  const storage = memory()
  saveCareer(storage, save)
  const career = createModule({} as StudioContext, storage)
  for (let i = 0; i < 120; i++) {
    if (career.state!.sessions) career.train('rest')
    else {
      career.beginMatch()
      career.event!({ kind: 'match', side: 0 } as StudioEvent, { phase: 'match', games: [3, 0] } as Snapshot)
    }
  }
  expect(career.state?.season).toBe(29)
  expect(loadCareer(storage).save?.state).toEqual(career.state)
})

it('repairs two damaged slots only from a validated backup and never overwrites a live career', () => {
  const storage = memory()
  const ctx = {} as StudioContext
  const source = createModule(ctx, storage)
  source.start(player)
  source.train('power')
  const backup = source.backup()
  for (const k of storage.slots.keys()) storage.setItem(k, '{')
  const restored = createModule(ctx, storage)
  expect(restored.status).toBe('corrupt')
  expect(() => restored.start(player)).toThrow()
  expect(() => restored.recover(backup.replace('power', 'rest'))).toThrow()
  expect(loadCareer(storage).status).toBe('corrupt')
  restored.recover(backup)
  expect(restored.backup()).toEqual(backup)
  expect(() => restored.recover(backup)).toThrow()
  restored.train('rest')
  expect(loadCareer(storage)).toMatchObject({ status: 'loaded', save: { state: restored.state } })
})

it('exports offline progress and protects a different player created during recovery', () => {
  const ctx = {} as StudioContext
  const offline = createModule(ctx)
  offline.start(player)
  offline.train('power')
  expect(offline.status).toBe('unavailable')
  const storage = memory()
  const receiver = createModule(ctx, storage)
  const other = createModule(ctx, storage)
  other.start({ ...player, name: 'Lina' })
  expect(() => receiver.recover(offline.backup())).toThrow()
  expect(receiver.status).toBe('conflict')
  expect(receiver.state).toBeNull()
  expect(loadCareer(storage).save?.state.player.name).toBe('Lina')
})

it('reconnects after storage was unreadable at startup, retaining offline actions', () => {
  const storage = memory()
  const read = storage.getItem
  storage.getItem = () => { throw new Error('offline') }
  const career = createModule({} as StudioContext, storage)
  career.start(player)
  career.train('spin')
  expect(career.status).toBe('unavailable')
  storage.getItem = read
  career.train('rest')
  expect(career.status).toBe('saved')
  expect(loadCareer(storage).save?.actions).toEqual(['spin', 'rest'])
  expect(loadCareer(storage).save?.state).toEqual(career.state)
})

it('retries reads without creating a career or replacing a different offline player', () => {
  const storage = memory()
  saveCareer(storage, startCareer(player))
  const read = storage.getItem
  storage.getItem = () => { throw new Error('offline') }
  const ctx = {} as StudioContext
  const occupied = createModule(ctx, storage)
  const waiting = createModule(ctx, storage)
  occupied.start({ ...player, name: 'Another' })
  storage.getItem = read
  expect(occupied.retryStorage()).toBe('conflict')
  expect(waiting.retryStorage()).toBe('loaded')
  expect(waiting.state?.player.name).toBe('Ana')
  expect(occupied.state?.player.name).toBe('Another')
})

it('flushes a pending result without requiring the next training choice', () => {
  const storage = memory()
  const career = createModule({} as StudioContext, storage)
  career.start(player)
  career.train('rest')
  career.train('rest')
  career.beginMatch()
  const write = storage.setItem
  storage.setItem = () => { throw Error('quota') }
  career.event!({ kind: 'match', side: 0 } as StudioEvent, { phase: 'match', games: [3, 0] } as Snapshot)
  expect(career.status).toBe('unavailable')
  storage.setItem = write
  expect(career.retryStorage()).toBe('saved')
  expect(loadCareer(storage).save?.state.wins).toBe(1)
})

it('accepts text-editor whitespace and BOM without weakening payload checks', () => {
  const first = startCareer(player)
  const backup = exportCareer(first)
  const pretty = JSON.stringify(JSON.parse(backup), null, 2)
  for (const formatted of [backup + '\n', pretty, '\uFEFF' + backup, '\n' + pretty + '\r\n']) {
    expect(importCareer(formatted)).toEqual(first)
    expect(() => importCareer(formatted.replace('Ana', 'Eve'))).toThrow()
  }
  const storage = memory()
  saveCareer(storage, first)
  for (const k of storage.slots.keys()) storage.setItem(k, pretty)
  expect(saveCareer(storage, advance(first, 'spin'))).toBe('saved')
  expect(() => importCareer(JSON.stringify({ ...JSON.parse(backup), unrelated: true }))).toThrow()
})

it('rejects sparse match arrays that would become null after serialization', () => {
  const sparse = new Array<number>(2)
  sparse[0] = 3
  expect(() => result(ready(fresh()), sparse as [number, number])).toThrow('Invalid games')
})

it('round trips a century of careers with mixed exits and complete game scores', () => {
  let save = startCareer(player)
  for (let stop = 0; stop < 800; stop++) {
    save = advance(advance(save, 'rest'), 'rest')
    for (let round = 0; round < 3; round++) {
      const won = round < stop % 4
      const id = nextMatch(save.state)!.id
      save = advance(save, won
        ? { id, games: [3, 0], card: [[11, 5], [11, 4], [12, 10]] }
        : { id, games: [0, 3], card: [[9, 11], [10, 12], [12, 14]] })
      if (!won) break
    }
  }
  const backup = exportCareer(save)
  const restored = importCareer(backup)
  expect(restored.state.season).toBe(101)
  expect(restored.state.seasons).toHaveLength(100)
  expect(restored.state.wins).toBe(1200)
  expect(restored.state.titles).toBe(200)
  expect(backup.length).toBeLessThan(250_000)
  expect(exportCareer(restored)).toBe(backup)
  expect(restored.state).toEqual(save.state)
})

it('commits both sessions to one checkpoint or rejects the entire preview', () => {
  const store = memory()
  const ctx = { root: new EventTarget() } as StudioContext
  const career = createModule(ctx, store)
  career.start(player)
  const before = career.backup()
  let changes = 0
  ctx.root.addEventListener('careerchange', () => changes++)
  expect(() => career.trainPlan(['power'])).toThrow()
  expect(() => career.trainPlan(['power', 'invalid' as never])).toThrow()
  expect(() => career.trainPlan(['power', undefined as never])).toThrow()
  expect(career.backup()).toEqual(before)
  expect(changes).toBe(0)
  career.trainPlan(['power', 'rest'])
  expect(changes).toBe(1)
  expect(career.state).toEqual(prepare(prepare(fresh(), 'power'), 'rest'))
  expect(loadCareer(store).save?.state).toEqual(career.state)
  expect([...store.slots.values()]).toContain(before)
  expect(() => career.trainPlan([])).toThrow()
  expect(changes).toBe(1)
})
