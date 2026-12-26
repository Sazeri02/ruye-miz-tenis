import type { Side, StudioContext, StudioModule } from '../contracts'
import type { GameScore, Tournament } from './tournament'
import { gameWinner, validateScore } from './draw'
import { fixtureSeed } from './native'
import { playerStep } from './player'
import { interruptible } from './operation'

const preparing = new WeakSet<AbortSignal>()

type Host = StudioContext | HTMLElement
const registered = new WeakMap<Host, TournamentModule>()

function hostKey(ctx: Host): Host {
  return 'root' in ctx && ctx.root ? ctx.root : ctx
}

/** Resolve the instance already receiving events from the architecture loop. */
export function tournamentModule(ctx: Host) {
  return registered.get(hostKey(ctx))
}

/** The engine publishes stable competitor IDs. Select court only for a physical-end feed. */
export type ScoreOrder = 'competitor' | 'court'

/** Shared by a full Tour and one event owned by a career or other mode. */
export interface PlayerDraw {
  readonly current: Tournament
  readonly playerId: string
}

export interface PlayerMatch {
  /** Same unsigned engine seed on every retry, independent of the player seed in the draw. */
  readonly engineSeed: number
  readonly id: string
  readonly eventTitle: string
  readonly round: string
  readonly startsAt: number
  readonly table: number
  readonly names: readonly [string, string]
  readonly ids: readonly [string, string]
  readonly bestOf: 3 | 5 | 7
}

/** Bind the active player in native side order, then request a fresh native reset. */
export async function beginAppearance(
  ctx: Host,
  tour: PlayerDraw,
  reset: (match: PlayerMatch, signal: AbortSignal) => void | Promise<void>,
  onRecorded?: () => void,
  order: ScoreOrder = 'competitor',
): Promise<PlayerMatch> {
  const module = tournamentModule(ctx)
  if (!module) throw new Error('Tournament module not registered')
  const step = playerStep(tour.current, tour.playerId)
  if (step.kind !== 'play') throw new Error('No player fixture ready')
  const { match, nearIndex, opponent } = step.appearance
  const player = match.players[nearIndex]!
  const request: PlayerMatch = Object.freeze({
    engineSeed: fixtureSeed(match.id),
    id: match.id, round: match.round, table: match.table!, startsAt: match.start!,
    eventTitle: tour.current.event.name + ' · ' + match.round,
    names: Object.freeze([player.name, opponent.name] as const),
    ids: Object.freeze([player.id, opponent.id] as const),
    bestOf: tour.current.event.bestOf,
  })
  const signal = module.bind(tour.current, match.id, nearIndex, onRecorded, order)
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
  /** Ends when the app removes this observer, even if no local match is bound. */
  readonly lifetime: AbortSignal
  /** Bind before reset. nearIndex is stable native player 0's position in the draw. */
  bind(draw: Tournament, matchId: string, nearIndex?: Side, onRecorded?: () => void, order?: ScoreOrder): AbortSignal
  readonly error: string | null
  /** A committed result survives a failed host callback. Never replay it to retry persistence. */
  readonly notificationError: string | null
  readonly activeMatchId: string | null
  cancel(): void
}

/** Capture the configured native score order and commit results in bracket order. */
export function createModule(ctx: StudioContext): TournamentModule {
  const key = hostKey(ctx)
  const existing = registered.get(key)
  if (existing) return existing
  let active: {
    controller: AbortController
    draw: Tournament
    matchId: string
    nearIndex: Side
    order: ScoreOrder
    games: GameScore[]
    wins: [number, number]
    tick: number
    started: boolean
    onRecorded?: () => void
  } | null = null
  const lifetime = new AbortController()
  let error: string | null = null
  let notificationError: string | null = null

  function cancel() {
    const current = active
    active = null
    current?.controller.abort()
  }

  const module: TournamentModule = {
    lifetime: lifetime.signal,
    get error() { return error },
    get activeMatchId() { return active?.matchId ?? null },
    get notificationError() { return notificationError },
    bind(draw, matchId, nearIndex = 0, onRecorded, order = 'competitor') {
      if (registered.get(key) !== module) throw new Error('Tournament module disposed')
      if (nearIndex !== 0 && nearIndex !== 1) throw new Error('Invalid player side')
      if (order !== 'competitor' && order !== 'court') throw new Error('Invalid score order')
      if (active || !draw.next.some(m => m.id === matchId)) throw new Error('Match unavailable')
      error = null
      notificationError = null
      const controller = new AbortController()
      active = { controller, draw, matchId, nearIndex, order, games: [], wins: [0, 0], tick: -1, started: false, onRecorded }
      return controller.signal
    },
    input(_command, state) {
      // The v1 app restarts a match between frames. The first command sees
      // tick zero before any scoring events from the new attempt can arrive.
      if (state.tick !== 0 || !active) return
      active.started = true
      if (!active.games.length) return
      active.games = []
      active.wins = [0, 0]
      active.tick = -1
    },
    frame(state) {
      // The loop dispatches every event before the frame. A posted terminal
      // game is insufficient evidence of the native match decision.
      // Ignore the previous exhibition before the queued reset and the
      // tick-zero restart frame before the new input hook runs.
      if (!active || !state.tick || (!active.started && active.tick < 0) || preparing.has(active.controller.signal)) return
      const near = active.nearIndex
      if (state.phase === 'match') error = 'Missing match decision'
      else if (state.games[0] + state.games[1] !== active.games.length) error = 'Missing game decision'
      else if (active.order === 'competitor' &&
          (state.games[0] !== active.wins[near] || state.games[1] !== active.wins[1 - near])) {
        error = 'Inconsistent game totals'
      } else if (active.order === 'competitor' && state.phase === 'game') {
        const last = active.games[active.games.length - 1]
        if (last && state.score[0] === last[near] && state.score[1] === last[1 - near]) return
        error = 'Inconsistent game break'
      } else return
      cancel()
    },
    event(event, state) {
      if (!active || (event.kind !== 'game' && event.kind !== 'match')) return
      if (preparing.has(active.controller.signal)) return
      const { draw, matchId, games, wins, nearIndex, onRecorded } = active
      // The deciding game has a further end change at five. A terminal game
      // event and match event at the same tick refer to the same game.
      const game = games.length + (active.tick === event.tick ? 0 : 1)
      const flipped = active.order === 'court' && (game % 2 === 0 || game === draw.event.bestOf)
      const first = flipped ? 1 - nearIndex : nearIndex
      try {
        if (event.side !== 0 && event.side !== 1) throw new Error('Invalid decision side')
        const winner = event.side === first ? 0 : 1
        if (event.tick !== state.tick || event.tick < active.tick ||
            (state.phase !== 'game' && state.phase !== 'match')) throw new Error('Invalid scoring tick')
        const score: GameScore = [state.score[first], state.score[1 - first]]
        if (event.kind === 'game' && active.tick !== event.tick) {
          if (gameWinner(score) !== winner) throw new Error('Inconsistent game winner')
          games.push(score)
          wins[winner]++
          active.tick = event.tick
        }
        const last = games[games.length - 1]
        if (active.tick !== event.tick || wins[0] !== state.games[first] ||
            wins[1] !== state.games[1 - first] || last[0] !== score[0] ||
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
      try {
        onRecorded?.()
      } catch (cause) {
        notificationError = cause instanceof Error ? cause.message : 'Result callback failed'
      }
    },
    cancel,
    dispose() {
      if (registered.get(key) === module) registered.delete(key)
      cancel()
      lifetime.abort()
    },
  }
  registered.set(key, module)
  return module
}
