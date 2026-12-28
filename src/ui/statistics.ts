import type { Side, StudioEvent } from '../contracts'
import type { Pair } from './score'

interface Rally {
  server: Side
  contacts: number
  fastest: [number, number]
}
export interface RallySummary {
  contacts: number
  /** Fastest outgoing ball from either paddle in m/s. Zero means unavailable. */
  peak: number
}
function totals() {
  return { won: 0, services: 0, serviceWins: 0, fastest: 0 }
}

/**
 * Count complete, observed rallies only. A let, abandoned toss or mid-rally
 * attach must not produce a speed record or change the service denominator.
 */
export class MatchStatistics {
  private rally?: Rally
  private lastTick = -1
  private lastPoint = -1
  private players = [totals(), totals()] as const
  private longest = 0
  private readonly games: Pair<number>[] = []

  clock(tick: number) {
    if (tick < this.lastTick) {
      this.rally = undefined
      this.players = [totals(), totals()]
      this.lastPoint = -1
      this.longest = 0
      this.games.length = 0
    }
    this.lastTick = tick
  }

  observe({ tick, kind, side, speed }: StudioEvent, score: Pair<number>): RallySummary | undefined {
    this.clock(tick)
    if (kind === 'serve') {
      this.rally = { server: side, contacts: 0, fastest: [0, 0] }
    } else if (kind === 'let') {
      this.rally = undefined
    } else if (kind === 'game') {
      this.games.push([score[0], score[1]])
    } else if (kind === 'paddle' && this.rally) {
      this.rally.contacts++
      if (Number.isFinite(speed)) this.rally.fastest[side] = Math.max(speed, this.rally.fastest[side])
    } else if (kind === 'point' && tick !== this.lastPoint) {
      this.lastPoint = tick
      this.players[side].won++
      const current = this.rally
      if (!current) return
      const serving = this.players[current.server]
      serving.services++
      if (current.server === side) serving.serviceWins++
      this.longest = Math.max(this.longest, current.contacts)
      for (const i of [0, 1] as const) {
        this.players[i].fastest = Math.max(this.players[i].fastest, current.fastest[i])
      }
      this.rally = undefined
      if (current.contacts) return { contacts: current.contacts, peak: Math.max(...current.fastest) }
    }
  }

  get hasPoints() { return this.lastPoint !== -1 }

  read() {
    return {
      players: this.players.map(player => ({ ...player })),
      longest: this.longest,
      games: this.games.slice(),
    }
  }
}
