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
  #results: Result[] = []
  #parent = new Map<string, { index: number, slot: number }>()
  #matches: readonly DrawMatch[]

  constructor(event: EventSpec, field: readonly Entrant[]) {
    this.event = validateEvent(event)
    this.seeds = seedField(field)
    this.#matches = buildDraw(this.event, this.seeds)
    this.#matches.forEach((match, index) => {
      match.feedsFrom?.forEach((id, slot) => this.#parent.set(id, { index, slot }))
    })
    Object.freeze(this)
  }

  get matches() { return this.#matches }
  get champion() { return this.matches[this.matches.length - 1]!.winner }
  get rankings(): readonly Standing[] { return standings(this.event, this.seeds, this.matches) }

  /** Only release the next wave of parallel matches. Results within it may arrive in any order. */
  get next(): readonly DrawMatch[] {
    return this.matches.filter(m => m.status === 'ready')
  }

  record({ matchId, games }: Result): void {
    const index = this.matches.findIndex(m => m.status === 'ready' && m.id === matchId)
    if (index < 0) throw new Error('Match not scheduled or already completed')
    const match = this.matches[index]
    const winner = match.players[validateScore(games, this.event.bestOf)]!
    const saved = Object.freeze(games.map(([x, y]) => Object.freeze([x, y] as const)))

    // Preserve earlier snapshots and share untouched rows across updates.
    const next = this.matches.slice()
    next[index] = Object.freeze({ ...match, status: 'complete', winner, games: saved })
    const parent = this.#parent.get(matchId)
    if (parent) {
      const row = next[parent.index]
      const players: [Seed | null, Seed | null] = [...row.players]
      players[parent.slot] = winner
      next[parent.index] = Object.freeze({
        ...row, players: Object.freeze(players), status: players.every(Boolean) ? 'scheduled' : 'pending',
      })
    }
    if (!next.some(m => m.status === 'ready')) {
      const start = next.find(m => m.status === 'scheduled')?.start
      if (start !== undefined) {
        next.forEach((m, i) => {
          if (m.start === start) next[i] = Object.freeze({ ...m, status: 'ready' })
        })
      }
    }
    this.#results.push({ matchId, games: saved })
    this.#matches = Object.freeze(next)
  }

  /** Save only initial conditions and accepted results. Rebuild derived slots and points on load. */
  save(): string {
    return JSON.stringify({
      version: 1, event: this.event,
      field: this.seeds.map(({ id, name, points }) => ({ id, name, points })),
      results: this.#results,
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
export { playerStep, advanceToPlayer, type Appearance, type PlayerStep, type OtherTable } from './player'
