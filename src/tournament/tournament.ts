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
  #matches: DrawMatch[]
  #ready = new Map<string, number>()
  #cursor = 0
  #view?: readonly DrawMatch[]
  #standings?: readonly Standing[]

  constructor(event: EventSpec, field: readonly Entrant[]) {
    this.event = validateEvent(event)
    this.seeds = seedField(field)
    this.#matches = buildDraw(this.event, this.seeds)
    this.#matches.forEach((match, index) => {
      match.feedsFrom?.forEach((id, slot) => this.#parent.set(id, { index, slot }))
    })
    this.#openWave()
    Object.freeze(this)
  }

  /** Materialize immutable views only when the host needs to render them. */
  get matches() { return this.#view ??= Object.freeze(this.#matches.slice()) }
  get results(): readonly Result[] { return this.#results.slice() }
  get champion() { return this.#matches[this.#matches.length - 1]!.winner }
  get rankings() { return this.#standings ??= standings(this.event, this.seeds, this.#matches) }

  // Matches are in chronological order apart from byes. Scan each slot once per draw.
  #openWave() {
    let start: number | undefined
    while (this.#cursor < this.#matches.length) {
      const match = this.#matches[this.#cursor]
      if (match.start !== null) {
        start ??= match.start
        if (match.start !== start) break
        this.#ready.set(match.id, this.#cursor)
        this.#matches[this.#cursor] = Object.freeze({ ...match, status: 'ready' })
      }
      this.#cursor++
    }
  }

  /** Only release the next wave of parallel matches. Results within it may arrive in any order. */
  get next(): readonly DrawMatch[] {
    return Array.from(this.#ready.values(), i => this.#matches[i])
  }

  record({ matchId, games }: Result): void {
    const index = this.#ready.get(matchId)
    if (index === undefined) throw new Error('Match not scheduled or already completed')
    const match = this.#matches[index]
    const winner = match.players[validateScore(games, this.event.bestOf)]!
    const saved = Object.freeze(games.map(([x, y]) => Object.freeze([x, y] as const)))

    // Preserve earlier snapshots and share untouched rows across updates.
    const next = this.#matches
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
    this.#ready.delete(matchId)
    if (!this.#ready.size) this.#openWave()
    this.#view = undefined
    this.#standings = undefined
    this.#results.push(Object.freeze({ matchId, games: saved }))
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
