import type { Side, StudioContext, StudioModule } from '../contracts'
import type { GameScore, Tournament } from './index'
import { validateScore } from './draw'

export interface TournamentModule extends StudioModule {
  /** Bind before the first point. nearIndex identifies side 0 in bracket order. */
  bind(draw: Tournament, matchId: string, nearIndex?: Side, onRecorded?: () => void): void
  cancel(): void
}

/** Observe the native scoring stream only while an event match is explicitly bound. */
export function createModule(_ctx: StudioContext): TournamentModule {
  let active: {
    draw: Tournament
    matchId: string
    nearIndex: Side
    score: [number, number]
    games: GameScore[]
    onRecorded?: () => void
  } | null = null

  function cancel() { active = null }

  return {
    bind(draw, matchId, nearIndex = 0, onRecorded) {
      if (active || !draw.next.some(m => m.id === matchId)) throw new Error('Match unavailable')
      active = { draw, matchId, nearIndex, score: [0, 0], games: [], onRecorded }
    },
    event(event) {
      if (!active) return
      const { draw, matchId, score, games, nearIndex, onRecorded } = active
      const winner = event.side === nearIndex ? 0 : 1
      if (event.kind === 'point') score[winner]++
      if (event.kind === 'game') {
        if (score[winner] <= score[1 - winner]) throw new Error('Inconsistent game winner')
        games.push(score)
        active.score = [0, 0]
      }
      if (event.kind === 'match') {
        if (score[0] || score[1]) games.push(score)
        if (validateScore(games, draw.event.bestOf) !== winner) throw new Error('Inconsistent match winner')
        draw.record({ matchId, games })
        cancel()
        onRecorded?.()
      }
    },
    cancel,
    dispose: cancel,
  }
}
