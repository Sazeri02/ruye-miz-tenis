import type { Side, StudioContext, StudioModule } from '../contracts'
import type { GameScore, Tournament } from './tournament'
import { gameWinner, validateScore } from './draw'
import type { Tour } from './tour'
import { playerStep } from './player'
import { interruptible } from './operation'

const preparing = new WeakSet<AbortSignal>()

const registered = new WeakMap<StudioContext, TournamentModule>()

/** Resolve the instance already receiving events from the architecture loop. */
export function tournamentModule(ctx: StudioContext) {
  return registered.get(ctx)
}

export interface PlayerMatch {
  readonly id: string
  readonly round: string
  readonly table: number
  readonly names: readonly [string, string]
  readonly ids: readonly [string, string]
  readonly bestOf: 3 | 5 | 7
}

/** Bind the active player in native side order, then request a fresh native reset. */
export async function beginAppearance(
  ctx: StudioContext,
  tour: Tour,
  reset: (match: PlayerMatch, signal: AbortSignal) => void | Promise<void>,
  onRecorded?: () => void,
): Promise<PlayerMatch> {
  const module = tournamentModule(ctx)
  if (!module) throw new Error('Tournament module not registered')
  const step = playerStep(tour.current, tour.playerId)
  if (step.kind !== 'play') throw new Error('No player fixture ready')
  const { match, nearIndex, opponent } = step.appearance
  const player = match.players[nearIndex]!
  const request: PlayerMatch = {
    id: match.id, round: match.round, table: match.table!,
    names: [player.name, opponent.name], ids: [player.id, opponent.id],
    bestOf: tour.current.event.bestOf,
  }
  const signal = module.bind(tour.current, match.id, nearIndex, onRecorded)
  preparing.add(signal)
  try {
    await interruptible(() => reset(request, signal), signal)
    signal.throwIfAborted()
  } catch (error) {
    if (!signal.aborted) module.cancel()
    throw error
  } finally {
    preparing.delete(signal)
  }
  return request
}

export interface TournamentModule extends StudioModule {
  /** Bind before reset. nearIndex is stable native player 0's position in the draw. */
  bind(draw: Tournament, matchId: string, nearIndex?: Side, onRecorded?: () => void): AbortSignal
  readonly error: string | null
  cancel(): void
}

/** Capture game snapshots from match::publish. Side IDs remain stable across changes of end. */
export function createModule(ctx: StudioContext): TournamentModule {
  const existing = registered.get(ctx)
  if (existing) return existing
  let active: {
    controller: AbortController
    draw: Tournament
    matchId: string
    nearIndex: Side
    games: GameScore[]
    wins: [number, number]
    tick: number
    onRecorded?: () => void
  } | null = null
  let error: string | null = null

  function cancel() {
    const current = active
    active = null
    current?.controller.abort()
  }

  const module: TournamentModule = {
    get error() { return error },
    bind(draw, matchId, nearIndex = 0, onRecorded) {
      if (active || !draw.next.some(m => m.id === matchId)) throw new Error('Match unavailable')
      error = null
      const controller = new AbortController()
      active = { controller, draw, matchId, nearIndex, games: [], wins: [0, 0], tick: -1, onRecorded }
      return controller.signal
    },
    event(event, state) {
      if (!active || (event.kind !== 'game' && event.kind !== 'match')) return
      if (preparing.has(active.controller.signal)) return
      const { draw, matchId, games, wins, nearIndex, onRecorded } = active
      const winner = event.side === nearIndex ? 0 : 1
      try {
        if (event.tick !== state.tick || event.tick < active.tick ||
            (state.phase !== 'game' && state.phase !== 'match')) throw new Error('Invalid scoring tick')
        const score: GameScore = [state.score[nearIndex], state.score[1 - nearIndex]]
        if (event.kind === 'game' && active.tick !== event.tick) {
          if (gameWinner(score) !== winner) throw new Error('Inconsistent game winner')
          games.push(score)
          wins[winner]++
          active.tick = event.tick
        }
        const last = games[games.length - 1]
        if (active.tick !== event.tick || wins[0] !== state.games[nearIndex] ||
            wins[1] !== state.games[1 - nearIndex] || last[0] !== score[0] ||
            last[1] !== score[1] || gameWinner(last) !== winner) {
          throw new Error('Inconsistent game history')
        }
        if (event.kind === 'game') return
        if (state.phase !== 'match' || validateScore(games, draw.event.bestOf) !== winner) {
          throw new Error('Inconsistent match winner')
        }
        draw.record({ matchId, games })
      } catch (cause) {
        // Invalid streams must never stop the shared render loop or settle a bracket.
        error = cause instanceof Error ? cause.message : 'Invalid match stream'
        cancel()
        return
      }
      cancel()
      onRecorded?.()
    },
    cancel,
    dispose() {
      cancel()
      if (registered.get(ctx) === module) registered.delete(ctx)
    },
  }
  registered.set(ctx, module)
  return module
}
