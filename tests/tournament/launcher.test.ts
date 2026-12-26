import { expect, test } from 'vitest'
import type { StudioContext } from '../../src/contracts'
import { createModule, launchTournament, Tour, openTournament, type SessionOptions, type TournamentActions } from '../../src/tournament'
import { field, spec } from './fixture'

// Unit tests inject a resolver so that only native integration cases require Worker.
function localSession(root: HTMLElement, actions: TournamentActions, options: SessionOptions = {}) {
  return openTournament(root, actions, {
    otherTable() { throw Error('No rival result configured') }, ...options,
  })
}

function setup() {
  const root = new EventTarget() as HTMLElement
  const observer = createModule({ root } as StudioContext)
  const calls: string[] = []
  const actions = {
    restart() { calls.push('reset') },
    setPaused(value: boolean) { calls.push(value ? 'pause' : 'resume') },
  }
  return { root, observer, actions, calls }
}

test('launch uses the live host observer and schedules reset before resume', async () => {
  const { root, observer, actions, calls } = setup()
  const tour = new Tour('p8', field(8), spec.startsAt, 5)
  const match = await launchTournament(root, actions, tour)
  expect(calls).toEqual(['reset', 'resume'])
  expect(match!.ids).toEqual(['p8', 'p1'])
  expect(match.eventTitle).toBe('Opal Quay Open · Quarterfinals')
  expect(observer.activeMatchId).toBe(match.id)
  await expect(launchTournament(root, actions, tour)).rejects.toThrow('unavailable')
  expect(calls).toHaveLength(2)
})

test('format and reset failures leave the match available for retry', async () => {
  const { root, observer, actions, calls } = setup()
  await expect(launchTournament(root, actions, new Tour('p1', field(2), 0))).rejects.toThrow('best of five')
  const tour = new Tour('p1', field(2), 0, 5)
  await expect(launchTournament(root, {
    ...actions, restart() { throw Error('reset failed') },
  }, tour)).rejects.toThrow('reset failed')
  expect(observer.activeMatchId).toBeNull()
  expect(calls).toEqual([])
  await expect(launchTournament(root, actions, tour)).resolves.toMatchObject({ bestOf: 5 })
})


function memory() {
  const map = new Map<string, string>()
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v) } }
}

test('an abandoned invitation resumes exactly the same players and event', async () => {
  const storage = memory()
  const home = setup()
  const session = localSession(home.root, home.actions, { storage })
  const match = await session.start('Hana', spec.startsAt)
  expect(match!.names).toEqual(['Hana', 'Dara Veil'])
  expect(match!.ids).toEqual(['local', 'guest-1'])
  session.leave()
  expect(home.calls).toEqual(['reset', 'resume', 'pause'])
  expect(home.observer.activeMatchId).toBeNull()
  expect(session.tour!.current.results).toHaveLength(0)
  session.dispose()
  await expect(session.resume()).rejects.toThrow('detached')
  const next = setup()
  const reload = localSession(next.root, next.actions, { storage })
  expect(next.calls).toHaveLength(0)
  await expect(reload.start('Wrong')).rejects.toThrow('occupied')
  expect(await reload.resume()).toEqual(match)
})

test('elimination settles the event, exposes standings and advances only on request', async () => {
  const { root, actions, observer } = setup()
  const storage = memory()
  const phases: string[] = []
  const session = localSession(root, actions, { storage,
    otherTable: () => [[11, 5], [11, 4], [11, 2]],
  })
  root.addEventListener('tournamentchange', () => phases.push(session.phase))
  await session.start('Hana', spec.startsAt)
  for (let game = 1; game <= 3; game++) {
    const snapshot = { tick: game, games: [0, game], score: [7, 11], phase: game === 3 ? 'match' : 'game' }
    observer.event!({ tick: game, side: 1, kind: 'game' } as never, snapshot as never)
    if (game === 3) observer.event!({ tick: game, side: 1, kind: 'match' } as never, snapshot as never)
  }
  expect(session.phase).toBe('ready')
  expect(session.tour!.current.results[0].games[0]).toEqual([11, 7])
  expect(session.lastResult).toMatchObject({
    names: ['Hana', 'Dara Veil'], winner: 'guest-1', games: [0, 3],
    scores: [[7, 11], [7, 11], [7, 11]],
  })
  expect(await session.resume()).toBeNull()
  expect(session.phase).toBe('results')
  expect(session.tour!.current.results).toHaveLength(7)
  expect(session.tour!.current.rankings.find(p => p.id === 'local')).toMatchObject({ place: 5, award: 31 })
  expect(phases).toContain('playing')
  expect(phases).toContain('preparing')
  expect((await session.nextEvent())!.eventTitle).toContain('Cinder Arch Masters')
  expect(session.tour!.events).toHaveLength(2)
  expect(session.lastResult).toBeNull()
})

test('storage access failure and invalid saves leave the menu usable and block writes', async () => {
  const { root, actions, calls } = setup()
  const denied = localSession(root, actions)
  expect(denied.phase).toBe('blocked')
  expect(denied.saveError).toBe('unavailable')
  const invalid = localSession(root, actions, {
    storage: { getItem: () => 'broken', setItem() { throw Error('unexpected write') } },
  })
  expect(invalid.saveError).toBe('invalid')
  await expect(invalid.start('Hana')).rejects.toThrow('unreadable')
  expect(calls).toEqual([])
})

test('quota failure preserves the committed game and blocks all play until a durable retry', async () => {
  const { root, actions, observer, calls } = setup()
  const storage = memory()
  const view = new EventTarget()
  Object.defineProperty(root, 'ownerDocument', { value: { defaultView: view } })
  const canReload = () => view.dispatchEvent(new Event('beforeunload', { cancelable: true }))
  const save = storage.setItem
  const session = localSession(root, actions, { storage, otherTable: () => [[11, 2], [11, 4], [12, 10]] })
  await session.start('Hana', spec.startsAt)
  expect(canReload()).toBe(true)
  storage.setItem = () => { throw new Error('QuotaExceededError') }
  for (let game = 1; game <= 3; game++) {
    const snapshot = { tick: game, games: [0, game], score: [7, 11], phase: game === 3 ? 'match' : 'game' }
    observer.event!({ tick: game, side: 1, kind: 'game' } as never, snapshot as never)
    if (game === 3) observer.event!({ tick: game, side: 1, kind: 'match' } as never, snapshot as never)
  }
  expect(session.phase).toBe('blocked')
  expect(session.saveError).toBe('unavailable')
  expect(session.tour!.current.results).toHaveLength(1)
  expect(canReload()).toBe(false)
  await expect(session.resume()).rejects.toThrow('Retry')
  expect(calls).toEqual(['reset', 'resume'])
  storage.setItem = save
  session.retrySave()
  expect(canReload()).toBe(true)
  expect(session.saveError).toBeNull()
  const home = setup()
  const reload = localSession(home.root, home.actions, { storage })
  expect(reload.tour!.current.results).toEqual(session.tour!.current.results)
  await session.resume()
  expect(session.phase).toBe('results')
  await expect(reload.resume()).rejects.toThrow('conflict')
  expect(home.calls).toEqual([])
})

test('cancellation inside the host restart never resumes or leaves a scoring binding', async () => {
  const { root, actions, calls, observer } = setup()
  const session = localSession(root, {
    ...actions, restart() { actions.restart(); session.leave() },
  }, { storage: memory() })
  await expect(session.start('Hana', spec.startsAt)).rejects.toMatchObject({ name: 'AbortError' })
  expect(calls).toEqual(['reset'])
  expect(observer.activeMatchId).toBeNull()
  expect(session.phase).toBe('ready')
  expect(session.tour!.current.results).toHaveLength(0)
})

test('a competing mode cannot write a new slot or lose an identically named binding', async () => {
  const { root, actions, calls, observer } = setup()
  const storage = memory()
  const session = localSession(root, actions, { storage })
  const other = localSession(root, actions, { storage: memory() })
  const match = await session.start('Hana', spec.startsAt)
  await expect(other.start('New')).rejects.toThrow('active')
  expect(other.phase).toBe('empty')
  observer.cancel()
  const replacement = observer.bind(session.tour!.current, match!.id, 1)
  session.leave()
  expect(replacement.aborted).toBe(false)
  expect(calls).toEqual(['reset', 'resume'])
  observer.cancel()
  await session.resume()
  observer.cancel()
  await Promise.resolve()
  expect(session.phase).toBe('ready')
  expect(session.active).toBeNull()
})

test('a new season requires a complete circuit and a successful replacement write', async () => {
  const { root, actions, calls } = setup()
  const storage = memory()
  const tour = new Tour('p1', field(2), spec.startsAt, 5)
  const key = 'complete-test'
  storage.setItem(key, tour.save())
  const active = localSession(root, actions, { storage, key })
  await expect(active.newSeason('Nira')).rejects.toThrow('Finish')
  active.dispose()
  for (let i = 0; i < 3; i++) {
    if (i) tour.nextEvent()
    tour.current.record({ matchId: tour.current.next[0].id, games: [[11, 5], [11, 4], [11, 3]] })
  }
  storage.setItem(key, tour.save())
  const session = localSession(root, actions, { storage, key })
  const save = storage.setItem
  storage.setItem = () => { throw Error('quota') }
  await expect(session.newSeason('Nira')).rejects.toThrow('unavailable')
  expect(session.phase).toBe('complete')
  expect(session.tour!.save()).toBe(tour.save())
  expect(calls).toEqual([])
  storage.setItem = save
  const fixture = await session.newSeason('Nira', spec.startsAt + 100000)
  expect(fixture!.names[0]).toBe('Nira')
  expect(session.tour!.events).toHaveLength(1)
  expect(storage.getItem(key)).toBe(session.tour!.save())
})

test('immediate retry after cancelling a background job does not race the old operation', async () => {
  const { root, actions } = setup()
  const storage = memory()
  const tour = new Tour('p1', field(6), spec.startsAt, 5)
  const key = 'in-flight'
  storage.setItem(key, tour.save())
  let calls = 0
  const session = localSession(root, actions, {
    storage, key, otherTable: async () => {
      if (++calls === 1) return new Promise(() => {})
      return [[11, 5], [11, 2], [11, 4]]
    },
  })
  const first = session.resume()
  await Promise.resolve()
  session.leave()
  const second = session.resume()
  await expect(first).rejects.toMatchObject({ name: 'AbortError' })
  await expect(second).resolves.toMatchObject({ ids: ['p1', 'p4'] })
  expect(session.tour!.current.results).toHaveLength(2)
  expect(calls).toBe(3)
})

test('native reset seed depends on the fixture and survives abandonment and reload', async () => {
  const storage = memory()
  const { root, actions } = setup()
  const resets: number[] = []
  const host = { ...actions, restart(engineSeed?: number) { resets.push(engineSeed!) } }
  const initial = localSession(root, host, { storage })
  const first = await initial.start('Hana', spec.startsAt)
  initial.dispose()
  const second = localSession(root, host, { storage })
  const retry = await second.resume()
  second.dispose()
  const third = localSession(root, host, { storage, key: 'other' })
  const next = await third.start('Hana', spec.startsAt + 1)
  expect(resets).toEqual([first!.engineSeed, retry!.engineSeed, next!.engineSeed])
  expect(resets[0]).toBe(resets[1])
  expect(resets[0]).not.toBe(resets[2])
  expect(resets.every(s => (s >>> 0) === s)).toBe(true)
})

test('two menus cannot claim the same court while the first is still preparing', async () => {
  const { root, actions, calls } = setup()
  const storage = memory()
  const first = localSession(root, actions, { storage, key: 'one' })
  const second = localSession(root, actions, { storage, key: 'two' })
  const start = first.start('Hana', spec.startsAt)
  const duplicate = second.start('Another', spec.startsAt)
  await expect(duplicate).rejects.toThrow('already active')
  expect(storage.getItem('two')).toBeNull()
  expect(second.phase).toBe('empty')
  await start
  expect(calls).toEqual(['reset', 'resume'])
  first.leave()
  await expect(second.start('Another', spec.startsAt)).resolves.toMatchObject({ names: ['Another', 'Dara Veil'] })
})

test('disposing the registered observer aborts a table job before any stale result can be saved', async () => {
  const { root, actions, calls, observer } = setup()
  const storage = memory()
  const key = 'unmounted'
  const initial = new Tour('p1', field(3), spec.startsAt, 5).save()
  storage.setItem(key, initial)
  let finish!: () => void
  const session = localSession(root, actions, {
    storage, key,
    otherTable: () => new Promise(resolve => {
      finish = () => resolve([[11, 4], [11, 6], [11, 7]])
    }),
  })
  const attempt = session.resume()
  await Promise.resolve()
  observer.dispose!()
  createModule({ root } as StudioContext)
  finish()
  await expect(attempt).rejects.toMatchObject({ name: 'AbortError' })
  expect(storage.getItem(key)).toBe(initial)
  expect(session.tour!.current.results).toHaveLength(0)
  expect(calls).toEqual([])
})

test('a rejected scoring stream pauses the orphaned court and offers the same fixture', async () => {
  const { root, observer, actions, calls } = setup()
  const storage = memory()
  const session = localSession(root, actions, { storage })
  const fixture = await session.start('Hana', spec.startsAt)
  const saved = session.tour!.save()
  // A game awarded at the wrong simulation tick must never settle the bracket.
  observer.event!({ kind: 'game', side: 0, tick: 112 } as never, { tick: 111 } as never)
  await Promise.resolve()
  expect(calls).toEqual(['reset', 'resume', 'pause'])
  expect(session.matchError).toBe('Invalid scoring tick')
  expect(session.phase).toBe('interrupted')
  expect(session.tour!.save()).toBe(saved)
  expect(await session.resume()).toEqual(fixture)
  expect(session.matchError).toBeNull()
  expect(session.phase).toBe('playing')
})

test('an initially inaccessible slot can recover safely without reinstalling the menu', async () => {
  const { root, actions, calls } = setup()
  const storage = memory()
  const read = storage.getItem
  storage.getItem = () => { throw Error('Permission denied') }
  const session = localSession(root, actions, { storage, key: 'read' })
  expect(session.saveError).toBe('unavailable')
  const prior = new Tour('p8', field(8), spec.startsAt, 5)
  storage.setItem('read', prior.save())
  storage.getItem = read
  expect(session.retryLoad()).toBe('loaded')
  expect(session.tour!.save()).toBe(prior.save())
  expect(session.phase).toBe('ready')
  expect(calls).toEqual([])
  const next = await session.resume()
  expect(next!.ids).toEqual(['p8', 'p1'])
  expect(() => session.retryLoad()).toThrow('active')
})

test('retrying a read cannot discard an unsaved match or replace another tab', async () => {
  const { root, actions } = setup()
  const storage = memory()
  const session = localSession(root, actions, { storage, key: 'write' })
  const prior = new Tour('p8', field(8), spec.startsAt, 5)
  storage.setItem('write', prior.save())
  await expect(session.start('Late')).rejects.toThrow('conflict')
  const inMemory = session.tour!.save()
  expect(() => session.retryLoad()).toThrow('unsaved')
  expect(session.tour!.save()).toBe(inMemory)
  expect(storage.getItem('write')).toBe(prior.save())
})

test('an unsupported match format never runs rival tables or rewrites a saved bracket', async () => {
  const { root, actions, calls } = setup()
  const storage = memory()
  const original = new Tour('p1', field(6), spec.startsAt, 3).save()
  storage.setItem('foreign', original)
  let jobs = 0
  const session = localSession(root, actions, {
    storage, key: 'foreign', otherTable: () => {
      jobs++
      return [[11, 8], [12, 10]]
    },
  })
  await expect(session.resume()).rejects.toThrow('best of five')
  expect(jobs).toBe(0)
  expect(storage.getItem('foreign')).toBe(original)
  expect(session.phase).toBe('unsupported')
  expect(calls).toEqual([])
})

test('a standalone draw can launch through the same adapter without a new circuit', async () => {
  const { root, actions, observer } = setup()
  const { Tournament } = await import('../../src/tournament')
  const draw = new Tournament({ ...spec, id: 'single', name: 'Festival Cup', bestOf: 5 }, field(8))
  const match = await launchTournament(root, actions, { current: draw, playerId: 'p8' })
  expect(match.eventTitle).toBe('Festival Cup · Quarterfinals')
  expect(match.ids).toEqual(['p8', 'p1'])
  expect(observer.activeMatchId).toBe(match.id)
})

test('a failed host check blocks launch and preserves the empty slot', async () => {
  const { root, actions, calls } = setup()
  const storage = memory()
  const session = openTournament(root, actions, { storage, key: 'probe' })
  await expect(session.checkHost()).rejects.toThrow()
  await expect(session.start('Rin')).rejects.toThrow('Check tournament host')
  expect(storage.getItem('probe')).toBeNull()
  expect(calls).toEqual([])
})

test('cold startup checks native capability before creating a slot', async () => {
  const { root, actions, calls } = setup()
  const storage = memory()
  const session = openTournament(root, actions, { storage, key: 'cold' })
  await expect(session.start('Rin')).rejects.toThrow()
  expect(session.hostError).toBeTruthy()
  expect(storage.getItem('cold')).toBeNull()
  expect(session.tour).toBeNull()
  expect(calls).toEqual([])
})

test('changing an event cannot advance local state over another tab’s replacement', async () => {
  const { root, actions, calls } = setup()
  const storage = memory()
  const season = new Tour('p1', field(2), spec.startsAt, 5)
  season.current.record({ matchId: season.current.next[0].id, games: [[11, 6], [12, 10], [11, 5]] })
  const key = 'advance-other-tab'
  const prior = season.save()
  storage.setItem(key, prior)
  const session = localSession(root, actions, { storage, key })
  const replacement = new Tour('p1', field(2), spec.startsAt + 1, 5).save()
  storage.setItem(key, replacement)
  await expect(session.nextEvent()).rejects.toThrow('conflict')
  expect(session.tour!.save()).toBe(prior)
  expect(storage.getItem(key)).toBe(replacement)
  expect(calls).toEqual([])
})

test('a partial host resume failure restores pause and releases the original fixture', async () => {
  const { root, actions, observer, calls } = setup()
  let broken = true
  const menu = localSession(root, {
    ...actions, setPaused(value) {
      actions.setPaused(value)
      if (!value && broken) throw Error('Incomplete resume')
    },
  }, { storage: memory() })
  await expect(menu.start('Hana', spec.startsAt)).rejects.toThrow('Incomplete resume')
  expect(calls).toEqual(['reset', 'resume', 'pause'])
  expect(observer.activeMatchId).toBeNull()
  expect(menu.tour!.current.results).toHaveLength(0)
  broken = false
  await expect(menu.resume()).resolves.toMatchObject({ ids: ['local', 'guest-1'] })
})

test('a menu cannot reverse competitor identity or change the bound fixture ID', async () => {
  const { root, actions, observer, calls } = setup()
  const menu = localSession(root, actions, { storage: memory() })
  const match = await menu.start('Rin', spec.startsAt)
  expect(Reflect.set(match!, 'id', 'another-match')).toBe(false)
  expect(Reflect.set(match!.ids, 0, 'guest-1')).toBe(false)
  expect(Reflect.set(match!.names, 1, 'Rin')).toBe(false)
  expect(menu.active!.ids).toEqual(['local', 'guest-1'])
  expect(menu.active!.id).toBe(observer.activeMatchId)
  menu.leave()
  expect(calls.at(-1)).toBe('pause')
})

test('a custom table cannot be silently mixed with a second native worker', () => {
  const { root, actions } = setup()
  expect(() => localSession(root, actions, { storage: memory(), workerCount: 2 })).toThrow('independent')
  expect(() => openTournament(root, actions, { storage: memory(), workerCount: 2 })).not.toThrow()
})

test('a failed capability check must not mask Cancel during a new attempt', async () => {
  const { root, actions, calls } = setup()
  const session = openTournament(root, actions, { storage: memory() })
  await expect(session.checkHost()).rejects.toThrow()
  expect(session.phase).toBe('blocked')
  let state = ''
  root.addEventListener('tournamentchange', () => {
    state = session.phase
    if (state === 'preparing') session.leave()
  }, { once: true })
  await expect(session.checkHost()).rejects.toMatchObject({ name: 'AbortError' })
  expect(state).toBe('preparing')
  expect(session.phase).toBe('blocked')
  expect(calls).toEqual([])
  session.dispose()
})

test('an unconfirmed replacement keeps the old final until Retry verifies the exact new edition', async () => {
  const { root, actions, calls } = setup()
  const prior = new Tour('p1', field(2), spec.startsAt, 5)
  for (let i = 0; i < 3; i++) {
    if (i) prior.nextEvent()
    prior.current.record({ matchId: prior.current.next[0].id, games: [[11, 5], [11, 4], [11, 3]] })
  }
  let raw = prior.save()
  let failures = 0
  let writes = 0
  const session = localSession(root, actions, {
    storage: {
      getItem() {
        if (failures > 0) { failures--; throw Error('Readback denied') }
        return raw
      },
      setItem(_key, data) { raw = data; writes++; failures = 2 },
    },
  })
  await expect(session.newSeason('Nira', spec.startsAt + 1)).rejects.toThrow('unavailable')
  expect(session.saveError).toBe('unavailable')
  expect(session.tour!.save()).toBe(prior.save())
  expect(() => session.retrySave()).toThrow('unavailable')
  expect(session.tour!.save()).toBe(prior.save())
  session.retrySave()
  expect(session.saveError).toBeNull()
  expect(session.tour!.save()).toBe(raw)
  expect(session.tour!.events).toHaveLength(1)
  expect(writes).toBe(1)
  expect(calls).toEqual([])
  const request = await session.resume()
  expect(request!.names[0]).toBe('Nira')
})

test.each(['dispose', 'conflict'])('release the unsaved rival warning on %s', async reason => {
  const { root, actions } = setup()
  const view = new EventTarget()
  Object.defineProperty(root, 'ownerDocument', { value: { defaultView: view } })
  const canReload = () => view.dispatchEvent(new Event('beforeunload', { cancelable: true }))
  let raw = new Tour('p1', field(3), spec.startsAt, 5).save()
  const session = localSession(root, actions, {
    storage: { getItem: () => raw, setItem() {} },
    otherTable: () => [[11, 9], [11, 6], [11, 8]],
  })
  await expect(session.resume()).rejects.toThrow('unavailable')
  expect(session.tour!.current.results).toHaveLength(1)
  expect(() => session.retrySave()).toThrow('unavailable')
  expect(canReload()).toBe(false)
  if (reason === 'dispose') session.dispose()
  else {
    raw = new Tour('p1', field(3), spec.startsAt + 1, 5).save()
    expect(() => session.retrySave()).toThrow('conflict')
  }
  expect(canReload()).toBe(true)
})
