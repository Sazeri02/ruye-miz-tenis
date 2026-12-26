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

test('128-player calendars keep every table in the daily window with time for rest', () => {
  const tour = new Tour('p1', field(128), spec.startsAt)
  for (const event of tour.schedule) {
    if (tour.current.event.id !== event.id) tour.nextEvent()
    const draw = tour.current
    const rested = new Map<string, number>()
    const bookings = new Set<string>()
    while (draw.next.length) {
      for (const match of draw.next) {
        const start = match.start!
        const elapsedMinutes = (start - event.startsAt) / 60_000
        expect(elapsedMinutes % 1440 + event.slotMinutes).toBeLessThanOrEqual(600)
        expect(elapsedMinutes + event.slotMinutes).toBeLessThan(7 * 1440)
        const booking = start + '-' + match.table
        expect(bookings.has(booking)).toBe(false)
        bookings.add(booking)
        for (const player of match.players) {
          expect(start).toBeGreaterThanOrEqual(rested.get(player!.id) ?? event.startsAt)
          rested.set(player!.id, start + (event.slotMinutes + event.restMinutes) * 60_000)
        }
        draw.record(result(match, event.bestOf))
      }
    }
    expect(bookings.size).toBe(127)
  }
})

test('a fixed-length native host can complete a circuit without changing the default format', () => {
  let fixed = new Tour('p1', field(2), spec.startsAt, 5)
  expect(fixed.schedule.map(e => e.bestOf)).toEqual([5, 5, 5])
  for (let i = 0; i < 3; i++) {
    if (i) fixed.nextEvent()
    fixed.current.record(result(fixed.current.next[0], 5))
    fixed = Tour.load(fixed.save())
    expect(fixed.fixedBestOf).toBe(5)
  }
  expect(fixed.complete).toBe(true)
  const invalid = JSON.parse(fixed.save())
  invalid.fixedBestOf = 4
  expect(() => Tour.load(JSON.stringify(invalid))).toThrow('length')
  expect(() => new Tour('p1', field(2), 8_000_000_000_000_000)).toThrow('start time')
})

test('one slot cannot silently rewind, fork a score or replace a player after saving', () => {
  let raw: string | null = null
  let writes = 0
  const storage = {
    getItem() { return raw },
    setItem(_key: string, value: string) { raw = value; writes++ },
  }
  const slot = tourSlot(storage)
  const original = new Tour('p1', field(4), spec.startsAt)
  const stale = Tour.load(original.save())
  expect(slot.replace(original)).toBe('conflict')
  expect(slot.read().status).toBe('empty')
  expect(slot.write(original)).toBe('saved')
  original.current.record(result(original.current.next[0]))
  expect(slot.write(original)).toBe('saved')
  expect(slot.write(stale)).toBe('conflict')
  stale.current.record(result(stale.current.next[0], 3, 1))
  expect(slot.write(stale)).toBe('conflict')
  expect(raw).toBe(original.save())
  expect(slot.write(Tour.load(original.save()))).toBe('saved')
  expect(writes).toBe(2)
  const replacement = new Tour('p2', field(4), spec.startsAt)
  expect(slot.write(replacement)).toBe('conflict')
  expect(slot.replace(replacement)).toBe('saved')
  raw = '{'
  expect(slot.replace(original)).toBe('conflict')
  expect(slot.read().status).toBe('invalid')
  expect(slot.replace(original)).toBe('conflict')
})

test('a storage implementation that silently drops a write must keep retry available', () => {
  const tour = new Tour('p1', field(8), spec.startsAt, 5)
  let raw: string | null = null
  let drop = true
  const slot = tourSlot({
    getItem() { return raw },
    setItem(_key, value) { if (!drop) raw = value },
  })
  expect(slot.read().status).toBe('empty')
  expect(slot.write(tour)).toBe('unavailable')
  expect(raw).toBeNull()
  drop = false
  expect(slot.write(tour)).toBe('saved')
  tour.current.record(result(tour.current.next[0], 5))
  drop = true
  const first = raw
  expect(slot.write(tour)).toBe('unavailable')
  expect(raw).toBe(first)
  drop = false
  expect(slot.write(tour)).toBe('saved')
  expect(raw).toBe(tour.save())
})

test('an unreadable write acknowledgement retries the same bytes without a duplicate write', () => {
  const tour = new Tour('p1', field(8), spec.startsAt, 5)
  let raw: string | null = null
  let writes = 0
  let readFails = false
  const slot = tourSlot({
    getItem() {
      if (readFails) throw Error('Temporary read failure')
      return raw
    },
    setItem(_key, value) {
      writes++
      raw = value
      readFails = true
    },
  })
  expect(slot.read().status).toBe('empty')
  expect(slot.write(tour)).toBe('unavailable')
  expect(slot.write(tour)).toBe('unavailable')
  readFails = false
  expect(slot.write(tour)).toBe('saved')
  expect(writes).toBe(1)
  tour.current.record(result(tour.current.next[0], 5))
  expect(slot.write(tour)).toBe('unavailable')
  readFails = false
  raw = new Tour('p2', field(8), spec.startsAt, 5).save()
  expect(slot.write(tour)).toBe('conflict')
  expect(writes).toBe(2)
})

test('a storage adapter reporting an error after commit can prove success by exact readback', () => {
  const tour = new Tour('p1', field(8), spec.startsAt, 5)
  let raw: string | null = null
  let writes = 0
  const slot = tourSlot({
    getItem: () => raw,
    setItem(_key, data) {
      writes++
      raw = data
      throw Error('Post-write observer failed')
    },
  })
  expect(slot.read().status).toBe('empty')
  expect(slot.write(tour)).toBe('saved')
  expect(slot.write(tour)).toBe('saved')
  expect(raw).toBe(tour.save())
  expect(writes).toBe(1)
  expect(slot.awaitingConfirmation).toBe(false)
})

test('a competing write during readback invalidates the writer even if old bytes reappear', () => {
  const first = new Tour('p1', field(8), spec.startsAt, 5)
  const other = new Tour('p2', field(8), spec.startsAt, 5)
  const original = first.save()
  let raw = original
  let writes = 0
  const slot = tourSlot({
    getItem: () => raw,
    setItem(_key, value) {
      writes++
      raw = writes === 1 ? other.save() : value
    },
  })
  expect(slot.read().status).toBe('loaded')
  first.current.record(result(first.current.next[0], 5))
  expect(slot.write(first)).toBe('conflict')
  expect(raw).toBe(other.save())
  raw = original
  expect(slot.write(first)).toBe('conflict')
  expect(slot.replace(first)).toBe('conflict')
  expect(writes).toBe(1)
  expect(slot.read().status).toBe('loaded')
  expect(slot.write(first)).toBe('saved')
  expect(raw).toBe(first.save())
})

test.each([null, true, false])('refuse a coerced circuit timestamp %j before computing fixture IDs', startsAt => {
  const original = new Tour('p1', field(8), spec.startsAt, 5)
  const raw = JSON.stringify({ ...JSON.parse(original.save()), startsAt })
  const slot = tourSlot({ getItem: () => raw, setItem() { throw Error('Do not overwrite') } })
  expect(slot.read().status).toBe('invalid')
  expect(slot.write(original)).toBe('conflict')
  expect(() => Tour.load(raw)).toThrow('start time')
})
