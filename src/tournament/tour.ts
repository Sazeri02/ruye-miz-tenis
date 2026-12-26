import { circuit, Tournament } from './tournament'
import type { Entrant, EventSpec, Result } from './tournament'
import { validateEvent } from './draw'

/** Original three-stop calendar. Each edition opens one week after the previous one. */
export function calendar(startsAt: number, fixedBestOf?: EventSpec['bestOf']): readonly EventSpec[] {
  // Validate before adding the weekly offset. Otherwise JSON null/boolean
  // values become timestamps but retain a different string in the match ID.
  if (!Number.isSafeInteger(startsAt)) throw new RangeError('Invalid start time')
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

/** Compare canonical transcripts without trusting the current state of a previously saved object. */
function extendsHistory(before: string, after: string): boolean {
  const { events: previous, ...oldHeader } = JSON.parse(before)
  const { events: current, ...newHeader } = JSON.parse(after)
  if (JSON.stringify(oldHeader) !== JSON.stringify(newHeader) || previous.length > current.length) return false
  return previous.every((results: Result[], i: number) =>
    JSON.stringify(results) === JSON.stringify(current[i].slice(0, results.length)))
}

/** Read before writing. A normal save may only extend the last accepted history. */
export function tourSlot(storage: TourStorage, key = 'rmt.tournament.v1') {
  let previous: string | null | undefined
  let canonical: string | undefined
  // A storage adapter may accept a write and fail on the confirming read.
  // Only that exact attempt can be acknowledged without writing again.
  let unconfirmed: string | undefined

  function changed() {
    // Once a different writer is observed, require a fresh explicit read
    // even if the slot is later restored to its previous bytes.
    previous = canonical = unconfirmed = undefined
    return 'conflict' as const
  }

  function commit(tour: Tour, replace: boolean): 'saved' | 'conflict' | 'unavailable' {
    try {
      if (previous === undefined) return 'conflict'
      const current = storage.getItem(key)
      const data = tour.save()
      if (current !== previous) {
        if (unconfirmed !== data || current !== data) return changed()
        previous = canonical = data
        unconfirmed = undefined
        return 'saved'
      }
      if (!replace && canonical && data !== canonical && !extendsHistory(canonical, data)) return 'conflict'
      if (previous !== data) {
        unconfirmed = data
        // A storage wrapper may throw after the underlying write. The same
        // readback distinguishes that case from quota failure or interference.
        try { storage.setItem(key, data) } catch { /* verify below */ }
        const observed = storage.getItem(key)
        unconfirmed = undefined
        if (observed !== data) return observed === previous ? 'unavailable' : changed()
      }
      previous = canonical = data
      return 'saved'
    } catch { return 'unavailable' }
  }

  return {
    get awaitingConfirmation() { return unconfirmed !== undefined },
    read(): TourSlot {
      previous = canonical = unconfirmed = undefined
      let raw: string | null
      try { raw = storage.getItem(key) } catch { return { status: 'unavailable' } }
      if (raw === null) {
        previous = null
        return { status: 'empty' }
      }
      try {
        const tour = Tour.load(raw)
        previous = raw
        canonical = tour.save()
        return { status: 'loaded', tour }
      } catch { return { status: 'invalid' } }
    },
    write(tour: Tour) { return commit(tour, false) },
    /** Explicit new season or recovery. Still rejects unseen, invalid or externally changed saves. */
    replace(tour: Tour) { return commit(tour, true) },
  }
}
