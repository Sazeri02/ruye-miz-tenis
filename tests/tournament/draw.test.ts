import { test } from 'vitest'
import assert from 'node:assert/strict'
import { circuit, Tournament } from '../../src/tournament'
import { fixture, field, result, spec } from './fixture'

test('six entrants, strongest byes, parallel results, rest and upsets', () => {
  const draw = fixture()
  assert.deepEqual(draw.matches.filter(m => m.status === 'bye').map(m => m.winner!.seed), [1, 2])
  assert.deepEqual(draw.next.map(m => m.table), [1, 2])
  assert.deepEqual(draw.next.map(m => m.players.map(p => p!.seed)), [[4, 5], [3, 6]])
  draw.record(result(draw.next[1], 3, 1))
  const reload = Tournament.load(draw.save())
  reload.record(result(reload.next[0]))
  assert.deepEqual(reload.next.map(m => m.players.map(p => p!.seed)), [[1, 4], [2, 6]])
  assert.equal(reload.next[0].start, spec.startsAt + 50 * 60_000)
  for (const match of reload.next) reload.record(result(match))
  assert.deepEqual(reload.next[0].players.map(p => p!.seed), [1, 2])
  assert.equal(reload.next[0].start, spec.startsAt + 100 * 60_000)
  assert.ok(reload.rankings.every(p => !p.award))
  reload.record(result(reload.next[0], 3, 1))
  assert.equal(reload.champion!.seed, 2)
  assert.equal(reload.next.length, 0)
  assert.deepEqual(reload.rankings.map(p => p.place), [1, 2, 3, 3, 5, 5])
  assert.deepEqual(reload.rankings.map(p => p.award), [250, 125, 62, 62, 31, 31])
  assert.equal(reload.rankings[0].wins, 2)
  const restored = Tournament.load(reload.save())
  assert.deepEqual(restored.rankings, reload.rankings)
  assert.equal(new Tournament({ ...spec, ...circuit[1] }, restored.rankings).seeds[0].id, 'p2')
})

test('only legal, terminal scores at scheduled tables can change the draw', () => {
  const draw = fixture(8)
  const match = draw.next[0]
  const before = draw.save()
  for (const games of [[], [[11, 2]], [[11, 10], [11, 1]], [[13, 10], [11, 2]],
    [[11, -1], [11, 2]], [[11, 2], [11, 2], [1, 11]], [[11, 1.5], [11, 8]]] as [number, number][][]) {
    assert.throws(() => draw.record({ matchId: match.id, games }))
  }
  assert.throws(() => draw.record(result(draw.matches[2])))
  assert.equal(draw.save(), before)
  const score = result(match)
  draw.record(score)
  score.games[0][0] = 42
  assert.equal(draw.matches[0].games[0][0], 11)
  assert.throws(() => draw.record(score))
  const data = JSON.parse(draw.save())
  data.results.push(data.results[0])
  assert.throws(() => Tournament.load(JSON.stringify(data)))
  assert.throws(() => Tournament.load('{"version":2}'))
  assert.throws(() => new Tournament(spec, [...field(2), ...field(2)]))
})

test('all field sizes through 128 produce n-1 decisions, one champion and no double bookings', () => {
  for (let size = 2; size <= 128; size++) {
    const draw = fixture(size, { ...spec, ...circuit[size % 3] })
    const slots = new Set()
    while (draw.next.length) {
      for (const match of draw.next) {
        const slot = [match.start, match.table].join('-')
        assert.ok(!slots.has(slot))
        slots.add(slot)
        assert.ok(match.players.every(Boolean))
        draw.record(result(match, draw.event.bestOf, match.position % 2))
      }
    }
    assert.equal(slots.size, size - 1)
    assert.equal(draw.rankings.filter(p => p.place === 1).length, 1)
    assert.ok(draw.rankings.every(p => p.place !== null))
  }
})

test('readiness mirrors the playable wave and old snapshots remain stable', () => {
  const draw = fixture(128)
  const opening = draw.matches
  assert.equal(opening.filter(m => m.status === 'ready').length, 2)
  assert.equal(opening.filter(m => m.status === 'scheduled').length, 62)
  draw.record(result(draw.next[1]))
  assert.equal(draw.next.length, 1)
  assert.equal(draw.matches[1].status, 'complete')
  assert.equal(opening[1].status, 'ready')
  assert.equal(draw.matches[10], opening[10])
  draw.record(result(draw.next[0]))
  assert.deepEqual(draw.next.map(m => m.position), [3, 4])
  assert.equal(draw.matches[64].status, 'scheduled')
  assert.deepEqual(Tournament.load(draw.save()).matches, draw.matches)
})

test('daily close is inclusive and rest can carry the final into tomorrow', () => {
  const draw = fixture(4, { ...spec, dailyMinutes: 60, tables: 1 })
  assert.deepEqual(draw.matches.map(m => (m.start! - spec.startsAt) / 60_000), [0, 30, 1440])
  assert.deepEqual(Tournament.load(draw.save()).matches, draw.matches)
  assert.throws(() => fixture(4, { ...spec, dailyMinutes: 29 }))
})

test('rank views only change on accepted results and partial waves survive replay', () => {
  const draw = fixture(97, { ...spec, tables: 7 })
  const before = draw.rankings
  const opening = draw.matches
  assert.throws(() => draw.record(result(opening[0])))
  assert.equal(draw.rankings, before)
  assert.equal(draw.matches, opening)
  for (let i = 0; i < 9; i++) draw.record(result(draw.next.at(-1)!))
  assert.notEqual(draw.rankings, before)
  assert.equal(before.every(p => p.wins === 0), true)
  assert.equal(draw.next.length, 5)
  const restored = Tournament.load(draw.save())
  assert.deepEqual(restored.next, draw.next)
  assert.deepEqual(restored.rankings, draw.rankings)
  assert.deepEqual(restored.matches, draw.matches)
})
