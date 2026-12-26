import { circuit, Tournament } from './tournament'
import type { Entrant, EventSpec, Result } from './tournament'
import { validateEvent } from './draw'

/** Original three-stop calendar. Each edition opens one week after the previous one. */
export function calendar(startsAt: number, fixedBestOf?: EventSpec['bestOf']): readonly EventSpec[] {
  return circuit.map((stop, index) => validateEvent({
    ...stop, bestOf: fixedBestOf === undefined ? stop.bestOf : fixedBestOf,
    startsAt: startsAt + index * 7 * 86_400_000,
    id: stop.id + '-' + startsAt, slotMinutes: 45, restMinutes: 30, dailyMinutes: 600,
  }))
}

export class Tour {
  readonly playerId: string
  readonly fixedBestOf?: EventSpec['bestOf']
  readonly schedule: readonly EventSpec[]
  #events: Tournament[]

  constructor(playerId: string, field: readonly Entrant[], startsAt: number,
              fixedBestOf?: EventSpec['bestOf']) {
    this.fixedBestOf = fixedBestOf
    this.schedule = Object.freeze(calendar(startsAt, fixedBestOf))
    const first = new Tournament(this.schedule[0], field)
    if (!first.seeds.some(p => p.id === playerId)) throw new Error('Player outside field')
    if (first.seeds.some(p => p.points > Number.MAX_SAFE_INTEGER - 2_000_000)) {
      throw new RangeError('Insufficient ranking headroom')
    }
    this.playerId = playerId
    this.#events = [first]
    Object.freeze(this)
  }

  get current() { return this.#events[this.#events.length - 1] }
  get events(): readonly Tournament[] { return this.#events.slice() }
  get complete() { return this.#events.length === this.schedule.length && !!this.current.champion }
  /** A circuit leader is determined by total ranking points, independent of the last event title. */
  get leader() { return this.current.rankings[0] }

  nextEvent(): Tournament {
    if (!this.current.champion) throw new Error('Event incomplete')
    if (this.complete) throw new Error('Circuit complete')
    const draw = new Tournament(this.schedule[this.#events.length], this.current.rankings)
    this.#events.push(draw)
    return draw
  }

  save(): string {
    const first = this.#events[0]
    return JSON.stringify({
      version: 1, playerId: this.playerId, startsAt: first.event.startsAt, fixedBestOf: this.fixedBestOf,
      field: first.seeds.map(({ id, name, points }) => ({ id, name, points })),
      events: this.#events.map(event => event.results),
    })
  }

  /** Replay each stop against the prior stop's standings. No derived ranks are trusted. */
  static load(data: string): Tour {
    const raw = JSON.parse(data)
    if (raw?.version !== 1 || !Array.isArray(raw.events) ||
        !raw.events.length || raw.events.length > circuit.length) {
      throw new Error('Invalid circuit save')
    }
    const tour = new Tour(raw.playerId, raw.field, raw.startsAt, raw.fixedBestOf)
    for (const [index, results] of raw.events.entries()) {
      if (!Array.isArray(results) || results.length >= tour.current.seeds.length) {
        throw new Error('Invalid event transcript')
      }
      if (index) tour.nextEvent()
      for (const result of results as Result[]) tour.current.record(result)
    }
    return tour
  }
}

export interface TourStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export type TourSlot =
  | { status: 'empty' | 'unavailable' | 'invalid' }
  | { status: 'loaded', tour: Tour }

/** Inject Storage so private browsing, denied access and quotas can be handled by the host. */
export function tourSlot(storage: TourStorage, key = 'rmt.tournament.v1') {
  let previous: string | null | undefined
  return {
    read(): TourSlot {
      previous = undefined
      let raw: string | null
      try { raw = storage.getItem(key) } catch { return { status: 'unavailable' } }
      if (raw === null) {
        previous = null
        return { status: 'empty' }
      }
      try {
        const tour = Tour.load(raw)
        previous = raw
        return { status: 'loaded', tour }
      } catch { return { status: 'invalid' } }
    },
    write(tour: Tour): 'saved' | 'conflict' | 'unavailable' {
      try {
        if (storage.getItem(key) !== previous) return 'conflict'
        const data = tour.save()
        storage.setItem(key, data)
        previous = data
        return 'saved'
      } catch { return 'unavailable' }
    },
  }
}
