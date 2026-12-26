import { expect, test } from 'vitest'
import { advanceToPlayer, playerStep, playerRoute, Tournament, type OtherTable } from '../../src/tournament'
import { fixture, result } from './fixture'

test('a bye skips to the semifinal, an upset settles the rest without another player prompt', async () => {
  const draw = fixture()
  const played: string[] = []
  const external: OtherTable = (match, event) => {
    expect(match.players.map(p => p!.id)).not.toContain('p1')
    played.push(match.id)
    return result(match, event.bestOf).games
  }
  expect(playerStep(draw, 'p1').kind).toBe('otherTables')
  const step = await advanceToPlayer(draw, 'p1', external)
  expect(played).toHaveLength(2)
  if (step.kind !== 'play') throw Error('Player skipped')
  expect(step.appearance.opponent.id).toBe('p4')
  draw.record(result(step.appearance.match, 3, 1))
  const restored = Tournament.load(draw.save())
  const summary = await advanceToPlayer(restored, 'p1', external)
  expect(summary).toMatchObject({ kind: 'finished', player: { place: 3, award: 62, wins: 0 } })
  expect(played).toHaveLength(4)
})

test('every seed can play to the title without an external result for their own table', async () => {
  for (const size of [2, 3, 5, 8, 11, 16, 32]) {
    for (let i = 1; i <= size; i++) {
      const id = 'p' + i
      const draw = fixture(size)
      let manual = 0
      let automated = 0
      for (;;) {
        const step = await advanceToPlayer(draw, id, (match, event) => {
          expect(match.players.every(p => p!.id !== id)).toBe(true)
          automated++
          return result(match, event.bestOf).games
        })
        if (step.kind === 'finished') {
          expect(step.champion.id).toBe(id)
          expect(step.player.wins).toBe(manual)
          expect(automated + manual).toBe(size - 1)
          break
        }
        manual++
        const { match, nearIndex } = step.appearance
        draw.record(result(match, draw.event.bestOf, nearIndex))
      }
    }
  }
})

test('abort, concurrent advance and provider failure cannot commit a stale result', async () => {
  const draw = fixture()
  const stop = new AbortController()
  const first = advanceToPlayer(draw, 'p1', match => result(match).games, { signal: stop.signal })
  const second = advanceToPlayer(draw, 'p1', match => result(match).games)
  stop.abort()
  await expect(second).rejects.toThrow('already advancing')
  await expect(first).rejects.toThrow()
  expect(draw.next).toHaveLength(2)
  const saved: string[] = []
  await expect(advanceToPlayer(draw, 'p1', match => {
    if (saved.length) throw Error('interrupted')
    return result(match).games
  }, { onRecorded: state => saved.push(state.save()) })).rejects.toThrow('interrupted')
  expect(draw.next).toHaveLength(1)
  expect(draw.save()).toBe(saved[0])
  expect(() => playerStep(draw, 'outsider')).toThrow('outside draw')
})

test('bracket preview separates a bye, guaranteed date and conditional final', () => {
  const draw = fixture()
  const initial = playerRoute(draw, 'p1')
  expect(initial.map(r => r.status)).toEqual(['bye', 'upcoming', 'conditional'])
  expect(initial.map(r => r.opponents.map(p => p.seed))).toEqual([[], [4, 5], [2, 3, 6]])
  expect(initial[1].opponentFrom).toBe(draw.next[0].id)
  expect(initial[1].match.start).toBe(draw.event.startsAt + 50 * 60_000)
  draw.record(result(draw.next[0], 3, 1))
  const updated = playerRoute(draw, 'p1')
  expect(updated[1].opponents.map(p => p.seed)).toEqual([5])
  expect(updated[1].opponentFrom).toBeNull()
  expect(playerRoute(draw, 'p4').map(r => r.status)).toEqual(['lost'])
  const victor = playerRoute(draw, 'p5')
  expect(victor.map(r => r.status)).toEqual(['won', 'upcoming', 'conditional'])
  expect(victor[0].scores).toEqual([[12, 10], [12, 10]])
  expect(victor[1].opponents.map(p => p.seed)).toEqual([1])
})

test('each other entrant occurs once on each opening route, including byes', () => {
  for (const n of [2, 3, 6, 11, 64, 65, 127, 128]) {
    const draw = fixture(n)
    for (const seed of draw.seeds) {
      const route = playerRoute(draw, seed.id)
      const others = route.flatMap(r => r.opponents.map(p => p.id))
      expect(others).toHaveLength(n - 1)
      expect(new Set(others).size).toBe(n - 1)
      expect(others.includes(seed.id)).toBe(false)
      expect(route.filter(r => r.status === 'upcoming')).toHaveLength(1)
    }
  }
})

test('a hung background table can be cancelled and retried before its late result arrives', async () => {
  const draw = fixture()
  const stop = new AbortController()
  let finish!: () => void
  const task = advanceToPlayer(draw, 'p1', (match, event, signal) => {
    expect(signal).toBe(stop.signal)
    return new Promise(resolve => { finish = () => resolve(result(match, event.bestOf, 1).games) })
  }, { signal: stop.signal })
  await Promise.resolve()
  expect(finish).toBeTypeOf('function')
  stop.abort()
  await expect(task).rejects.toMatchObject({ name: 'AbortError' })
  const step = await advanceToPlayer(draw, 'p1', match => result(match).games)
  expect(step).toMatchObject({ kind: 'play', appearance: { opponent: { id: 'p4' } } })
  finish()
  await Promise.resolve()
  expect(draw.results.length).toBe(2)
})

test('concurrent tables overlap but checkpoint in draw order even when the second finishes first', async () => {
  const parallel = fixture()
  const serial = fixture()
  const completed: string[] = []
  const snapshots: string[] = []
  const expected: string[] = []
  const order = parallel.next.map(m => m.id)
  let release!: () => void
  const pair = advanceToPlayer(parallel, 'p1', match => new Promise(resolve => {
    release = () => { completed.push(match.id); resolve(result(match).games) }
  }), {
    secondTable: async match => {
      completed.push(match.id)
      release()
      return result(match).games
    },
    onRecorded: draw => snapshots.push(draw.save()),
  })
  const step = await pair
  await advanceToPlayer(serial, 'p1', m => result(m).games, {
    onRecorded: draw => expected.push(draw.save()),
  })
  expect(completed).toEqual(order.slice().reverse())
  expect(snapshots).toEqual(expected)
  expect(parallel.results.map(r => r.matchId)).toEqual(order)
  expect(step.kind).toBe('play')
})

test('the earlier fixture is durable while its partner is still being simulated', async () => {
  const draw = fixture()
  const stop = new AbortController()
  let cancelled = false
  let writes = 0
  const attempt = advanceToPlayer(draw, 'p1', match => result(match).games, {
    signal: stop.signal,
    secondTable: (_match, _event, signal) => new Promise(() => {
      signal!.addEventListener('abort', () => { cancelled = true })
    }),
    onRecorded: () => { writes++; stop.abort() },
  })
  const cancelledAttempt = expect(attempt).rejects.toMatchObject({ name: 'AbortError' })
  await new Promise<void>(resolve => setImmediate(resolve))
  if (!stop.signal.aborted) stop.abort()
  await cancelledAttempt
  expect(cancelled).toBe(true)
  expect(writes).toBe(1)
  expect(draw.results).toHaveLength(1)
  const retry = Tournament.load(draw.save())
  const step = await advanceToPlayer(retry, 'p1', m => result(m).games)
  expect(step.kind).toBe('play')
  expect(retry.results).toHaveLength(2)
})

test('a failing second worker cancels an unresolved peer and ignores its late score', async () => {
  const draw = fixture()
  let finish!: () => void
  let firstSignal: AbortSignal | undefined
  const attempt = advanceToPlayer(draw, 'p1', (match, _event, signal) => {
    firstSignal = signal
    return new Promise(resolve => { finish = () => resolve(result(match).games) })
  }, {
    secondTable: () => { throw Error('Failed peer') },
  })
  await expect(attempt).rejects.toThrow('Failed peer')
  expect(firstSignal?.aborted).toBe(true)
  finish()
  await Promise.resolve()
  expect(draw.results).toHaveLength(0)
})
