import { expect, test } from 'vitest'
import { Tour, tourSlot } from '../../src/tournament'
import { field, result, spec } from './fixture'

test('replay after every decision reseeds all three stops with identical scores and rankings', () => {
  let tour = new Tour('p11', field(11), spec.startsAt)
  expect(() => tour.nextEvent()).toThrow('incomplete')
  const ids = new Set<string>()
  for (let stop = 0; stop < 3; stop++) {
    if (stop) {
      const rankings = tour.current.rankings
      const draw = tour.nextEvent()
      expect(draw.seeds.map(p => p.id)).toEqual(rankings.map(p => p.id))
      expect(draw.seeds.map(p => p.points)).toEqual(rankings.map(p => p.points))
    }
    while (tour.current.next.length) {
      const match = tour.current.next[0]
      ids.add(match.id)
      tour.current.record(result(match, tour.current.event.bestOf, ids.size % 2))
      const save = tour.save()
      const loaded = Tour.load(save)
      expect(loaded.save()).toBe(save)
      expect(loaded.current.rankings).toEqual(tour.current.rankings)
      expect(loaded.current.matches).toEqual(tour.current.matches)
      tour = loaded
    }
  }
  expect(ids.size).toBe(30)
  expect(tour.complete).toBe(true)
  expect(tour.events.map(e => e.event.bestOf)).toEqual([3, 5, 7])
  expect(tour.leader.rank).toBe(1)
  expect(() => tour.nextEvent()).toThrow('complete')
  const invalid = JSON.parse(tour.save())
  invalid.events[0].pop()
  expect(() => Tour.load(JSON.stringify(invalid))).toThrow('incomplete')
})

test('quota failures, malformed saves and a second writer preserve existing data', () => {
  const tour = new Tour('p1', field(8), spec.startsAt)
  let raw: string | null = null
  let blocked = false
  const storage = {
    getItem() { return raw },
    setItem(_key: string, value: string) {
      if (blocked) throw Error('quota')
      raw = value
    },
  }
  const a = tourSlot(storage)
  const b = tourSlot(storage)
  expect(a.read().status).toBe('empty')
  expect(b.read().status).toBe('empty')
  expect(a.write(tour)).toBe('saved')
  expect(b.write(tour)).toBe('conflict')
  expect(b.read().status).toBe('loaded')
  const saved = raw
  tour.current.record(result(tour.current.next[0]))
  blocked = true
  expect(a.write(tour)).toBe('unavailable')
  expect(raw).toBe(saved)
  blocked = false
  expect(a.write(tour)).toBe('saved')
  expect(b.write(tour)).toBe('conflict')
  raw = '{'
  expect(a.read().status).toBe('invalid')
  expect(a.write(tour)).toBe('conflict')
  expect(raw).toBe('{')
})
