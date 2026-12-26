import { circuit, Tournament, type EventSpec, type DrawMatch } from '../../src/tournament'

export const spec = {
  ...circuit[0], startsAt: Date.UTC(2027, 2, 7, 10), slotMinutes: 30, restMinutes: 20, tables: 2,
}

export function field(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    id: 'p' + (i + 1), name: 'Player ' + (i + 1), points: count - i,
  }))
}

export function fixture(count = 6, config: EventSpec = spec) {
  return new Tournament(config, field(count))
}

export function result(match: DrawMatch, bestOf = 3, winner = 0) {
  return {
    matchId: match.id,
    games: Array.from({ length: (bestOf + 1) / 2 }, (): [number, number] => winner ? [10, 12] : [11, 8]),
  }
}
