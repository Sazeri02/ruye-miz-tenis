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
  fixture: DrawMatch, event: EventSpec,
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

const running = new WeakSet<Tournament>()

/**
 * Stop at the next human fixture, or finish the event after elimination.
 * A rejected or aborted job leaves the last accepted result as the checkpoint.
 */
export async function advanceToPlayer(
  draw: Tournament, playerId: string, resolve: OtherTable,
  options: { signal?: AbortSignal, onRecorded?: (draw: Tournament) => void } = {},
): Promise<Exclude<PlayerStep, { kind: 'otherTables' }>> {
  if (running.has(draw)) throw new Error('Tournament already advancing')
  running.add(draw)
  try {
    for (;;) {
      options.signal?.throwIfAborted()
      const step = playerStep(draw, playerId)
      if (step.kind !== 'otherTables') return step
      const match = step.fixtures[0]
      const games = await resolve(match, draw.event)
      options.signal?.throwIfAborted()
      draw.record({ matchId: match.id, games })
      options.onRecorded?.(draw)
    }
  } finally {
    running.delete(draw)
  }
}
