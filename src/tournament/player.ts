import { interruptible } from './operation'
import type { Side } from '../contracts'
import type { DrawMatch, EventSpec, GameScore, Seed, Standing, Tournament } from './index'

export interface Appearance {
  readonly match: DrawMatch
  /** Bracket index of the human assigned to stable native player 0. */
  readonly nearIndex: Side
  readonly opponent: Seed
}

export type PlayerStep =
  | { kind: 'play', appearance: Appearance }
  | { kind: 'otherTables', fixtures: readonly DrawMatch[] }
  | { kind: 'finished', champion: Seed, player: Standing }

export type OtherTable = (
  fixture: DrawMatch, event: EventSpec, signal?: AbortSignal,
) => readonly GameScore[] | Promise<readonly GameScore[]>

/** Other tables are delegated to a host match runner. No outcome is inferred from ranking. */
export function playerStep(draw: Tournament, playerId: string): PlayerStep {
  if (!draw.seeds.some(p => p.id === playerId)) throw new Error('Player outside draw')
  if (draw.champion) {
    return {
      kind: 'finished', champion: draw.champion,
      player: draw.rankings.find(p => p.id === playerId)!,
    }
  }
  const fixtures = draw.next
  for (const match of fixtures) {
    const [first, second] = match.players
    if (first!.id === playerId || second!.id === playerId) {
      const nearIndex = first!.id === playerId ? 0 : 1
      return { kind: 'play', appearance: { match, nearIndex, opponent: match.players[1 - nearIndex]! } }
    }
  }
  return { kind: 'otherTables', fixtures }
}

export interface AdvanceOptions {
  signal?: AbortSignal
  onRecorded?: (draw: Tournament) => void
  /** Independent engine for a second simultaneous match, never the live court. */
  secondTable?: OtherTable
}

const running = new WeakMap<Tournament, { signal?: AbortSignal }>()

/**
 * Stop at the next human fixture, or finish the event after elimination.
 * A rejected or aborted job leaves the last accepted result as the checkpoint.
 */
export async function advanceToPlayer(
  draw: Tournament, playerId: string, resolve: OtherTable,
  options: AdvanceOptions = {},
): Promise<Exclude<PlayerStep, { kind: 'otherTables' }>> {
  const previous = running.get(draw)
  if (previous && !previous.signal?.aborted) throw new Error('Tournament already advancing')
  // A cancelled task may still be unwinding when the menu immediately retries.
  const operation = { signal: options.signal }
  running.set(draw, operation)
  try {
    for (;;) {
      options.signal?.throwIfAborted()
      const step = playerStep(draw, playerId)
      if (step.kind !== 'otherTables') return step
      const [first, second] = step.fixtures
      const record = (match: DrawMatch, games: readonly GameScore[]) => {
        options.signal?.throwIfAborted()
        draw.record({ matchId: match.id, games })
        options.onRecorded?.(draw)
      }
      const extra = options.secondTable
      if (!extra || !second) {
        record(first, await interruptible(() => resolve(first, draw.event, options.signal), options.signal))
        continue
      }
      // Both fixtures are already in the same playable wave. Keep the durable
      // transcript in draw order, independent of which simulation finishes first.
      const stop = new AbortController()
      const signal = options.signal ? AbortSignal.any([options.signal, stop.signal]) : stop.signal
      try {
        const [, b] = await Promise.all([
          interruptible(() => resolve(first, draw.event, signal), signal).then(games => {
            signal.throwIfAborted()
            record(first, games)
          }),
          interruptible(() => extra(second, draw.event, signal), signal),
        ])
        record(second, b)
      } catch (error) {
        stop.abort()
        throw error
      }
    }
  } finally {
    if (running.get(draw) === operation) running.delete(draw)
  }
}

export interface RouteRound {
  readonly match: DrawMatch
  readonly status: 'bye' | 'won' | 'lost' | 'upcoming' | 'conditional'
  /** The remaining candidates from the opposite feeder, in bracket order. */
  readonly opponents: readonly Seed[]
  readonly opponentFrom: string | null
  /** Native reset and UI names always put the tracked entrant first. */
  readonly nearIndex: Side
  readonly scores: readonly GameScore[]
}

/** Show the path to the final before other tables finish. Stop at an actual defeat. */
export function playerRoute(draw: Tournament, playerId: string): readonly RouteRound[] {
  const rows = new Map(draw.matches.map(match => [match.id, match]))
  const parents = new Map<string, DrawMatch>()
  for (const match of draw.matches) {
    match.feedsFrom?.forEach(id => parents.set(id, match))
  }
  function candidates(id: string): Seed[] {
    const match = rows.get(id)!
    if (match.winner) return [match.winner]
    if (match.feedsFrom) return match.feedsFrom.flatMap(candidates)
    return match.players.filter((p): p is Seed => !!p)
  }

  let current = draw.matches.find(m => !m.feedsFrom && m.players.some(p => p?.id === playerId))
  if (!current) throw new Error('Player outside draw')
  let index: Side = current.players[0]?.id === playerId ? 0 : 1
  let conditional = false
  const route: RouteRound[] = []
  while (current) {
    const opponent = current.players[1 - index]
    const from = current.feedsFrom?.[1 - index] ?? null
    const status = current.status === 'bye' ? 'bye'
      : current.winner ? current.winner.id === playerId ? 'won' : 'lost'
      : conditional ? 'conditional' : 'upcoming'
    route.push({
      match: current, status, nearIndex: index,
      opponents: opponent ? [opponent] : from ? candidates(from) : [],
      opponentFrom: opponent ? null : from,
      scores: index === 0 ? current.games : current.games.map(([a, b]) => [b, a] as const),
    })
    if (status === 'lost') break
    if (status === 'upcoming') conditional = true
    const parent = parents.get(current.id)
    index = parent?.feedsFrom?.[0] === current.id ? 0 : 1
    current = parent
  }
  return route
}
