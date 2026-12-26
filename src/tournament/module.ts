import type { Side, StudioContext, StudioModule } from '../contracts'
import type { GameScore, Tournament } from './tournament'
import { gameWinner, validateScore } from './draw'

export interface TournamentModule extends StudioModule {
  /** Bind before reset. nearIndex is stable native player 0's position in the draw. */
  bind(draw: Tournament, matchId: string, nearIndex?: Side, onRecorded?: () => void): void
  readonly error: string | null
  cancel(): void
}

/** Capture game snapshots from match::publish. Side IDs remain stable across changes of end. */
export function createModule(_ctx: StudioContext): TournamentModule {
  let active: {
    draw: Tournament
    matchId: string
    nearIndex: Side
    games: GameScore[]
    wins: [number, number]
    tick: number
    onRecorded?: () => void
  } | null = null
  let error: string | null = null

  function cancel() { active = null }

  return {
    get error() { return error },
    bind(draw, matchId, nearIndex = 0, onRecorded) {
      if (active || !draw.next.some(m => m.id === matchId)) throw new Error('Match unavailable')
      error = null
      active = { draw, matchId, nearIndex, games: [], wins: [0, 0], tick: -1, onRecorded }
    },
    event(event, state) {
      if (!active || (event.kind !== 'game' && event.kind !== 'match')) return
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
    dispose: cancel,
  }
}
