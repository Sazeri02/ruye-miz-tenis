import { buildDraw, seedField, standings, validateEvent, validateScore } from './draw'
import type { DrawMatch, Entrant, EventSpec, GameScore, Result, Seed, Standing } from './draw'
export type { DrawMatch, Entrant, EventSpec, GameScore, Result, Seed, Standing } from './draw'

export const circuit = Object.freeze([
  Object.freeze({ id: 'opal-quay', name: 'Opal Quay Open', championPoints: 250, bestOf: 3, tables: 4 }),
  Object.freeze({ id: 'cinder-arch', name: 'Cinder Arch Masters', championPoints: 500, bestOf: 5, tables: 4 }),
  Object.freeze({ id: 'lumen-crown', name: 'Lumen Crown Finals', championPoints: 1000, bestOf: 7, tables: 2 }),
] as const)

export class Tournament {
  readonly event: EventSpec
  readonly seeds: readonly Seed[]
  #results = new Map<string, Result>()
  #matches: readonly DrawMatch[]

  constructor(event: EventSpec, field: readonly Entrant[]) {
    this.event = validateEvent(event)
    this.seeds = seedField(field)
    this.#matches = buildDraw(this.event, this.seeds, this.#results)
    Object.freeze(this)
  }

  get matches() { return this.#matches }
  get champion() { return this.matches[this.matches.length - 1]!.winner }
  get rankings(): readonly Standing[] { return standings(this.event, this.seeds, this.matches) }

  /** Only release the next wave of parallel matches. Results within it may arrive in any order. */
  get next(): readonly DrawMatch[] {
    const ready = this.matches.filter(m => m.status === 'ready')
    return ready.filter(m => m.start === ready[0]?.start)
  }

  record({ matchId, games }: Result): void {
    if (!this.next.some(m => m.id === matchId)) throw new Error('Match not scheduled or already completed')
    validateScore(games, this.event.bestOf)
    const saved = Object.freeze(games.map(([x, y]) => Object.freeze([x, y] as const)))
    this.#results.set(matchId, { matchId, games: saved })
    this.#matches = buildDraw(this.event, this.seeds, this.#results)
  }

  /** Save only initial conditions and accepted results. Rebuild derived slots and points on load. */
  save(): string {
    return JSON.stringify({
      version: 1, event: this.event,
      field: this.seeds.map(({ id, name, points }) => ({ id, name, points })),
      results: Array.from(this.#results.values()),
    })
  }

  static load(data: string): Tournament {
    const raw = JSON.parse(data)
    if (raw?.version !== 1 || !Array.isArray(raw.results) || raw.results.length > 127) {
      throw new Error('Invalid tournament save')
    }
    const tournament = new Tournament(raw.event, raw.field)
    for (const result of raw.results) tournament.record(result)
    return tournament
  }
}

export { createModule, type TournamentModule } from './module'
