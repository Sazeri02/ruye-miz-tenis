import { describe, expect, it } from 'vitest'
import {
  advance, calendar, exportCareer, importCareer, nextMatch,
  rankingForecast, rankingHistory, rankingPoints, seasonReport, startCareer
} from '../../src/career'

function player() {
  return startCareer({ name: 'Mina', style: 'control', hand: 'right' })
}

describe('ranking history', () => {
  it('counts completed events only, including the oldest title during a new final', () => {
    let save = player()
    for (let week = 1; week <= calendar.length + 1; week++) {
      save = advance(advance(save, 'rest'), 'rest')
      for (let round = 0; round < 3; round++) {
        const table = rankingHistory(save.state)
        expect(table).toHaveLength(week - 1)
        if (week > calendar.length) {
          expect(table.at(-1)).toMatchObject({ finish: 'Champion', expiring: true, expired: 0, net: 80 })
          expect(table[0]).toMatchObject({ total: 960, rank: 1 })
        }
        save = advance(save, { id: nextMatch(save.state)!.id, games: [3, 0] })
      }
    }
  })

  it('matches every pre-event forecast across gains, drops, rollover and replay', () => {
    let save = player()
    const recorded = []
    for (let i = 0; i < 64; i++) {
      const wins = (i * 3 + Math.floor(i / 8)) % 4
      const forecast = rankingForecast(save.state)[wins]!
      save = advance(advance(save, 'rest'), 'rest')
      for (let r = 0; r <= Math.min(wins, 2); r++) {
        save = advance(save, { id: nextMatch(save.state)!.id, games: r < wins ? [3, 1] : [2, 3] })
      }
      const { finish, expiring: expired, net, total, rank, movement } = forecast
      recorded.unshift({ finish, expired, net, total, rank, movement })
      const rows = rankingHistory(save.state)
      expect(rows).toMatchObject(recorded.slice(0, 8))
      expect(rows.reduce((n, row) => n + row.result.points, 0)).toBe(rankingPoints(save.state))
      expect(rows.filter(r => r.expiring)).toHaveLength(i < 7 ? 0 : 1)
      if (i % 8 === 7) expect(rankingHistory(importCareer(exportCareer(save)).state)).toEqual(rows)
    }
  })
})

it('separates points earned this season from points still being defended', () => {
  let save = player()
  expect(() => seasonReport(save.state, 0)).toThrow('Unknown season')
  expect(() => seasonReport(save.state, 1.5)).toThrow('Unknown season')
  expect(() => seasonReport(save.state, 2)).toThrow('Unknown season')
  for (let i = 0; i < 8; i++) {
    save = advance(advance(save, 'rest'), 'rest')
    for (let j = 0; j < 3; j++) {
      save = advance(save, { id: nextMatch(save.state)!.id, games: [3, 1] })
    }
  }
  const archive = seasonReport(save.state, 1)
  expect(archive).toMatchObject({ wins: 24, losses: 0, titles: 8, gamesWon: 72, gamesLost: 24,
    points: 960, complete: true, openingRank: 100, rank: 1 })
  expect(seasonReport(save.state)).toMatchObject({ wins: 0, points: 0, openingRank: 1, complete: false })
  save = advance(advance(save, 'rest'), 'rest')
  save = advance(save, { id: nextMatch(save.state)!.id, games: [3, 2] })
  expect(seasonReport(save.state)).toMatchObject({ wins: 1, gamesWon: 3, gamesLost: 2, points: 0, finishes: [] })
  save = advance(save, { id: nextMatch(save.state)!.id, games: [0, 3] })
  expect(seasonReport(save.state)).toMatchObject({ wins: 1, losses: 1, titles: 0, gamesWon: 3, gamesLost: 5,
    points: 20, openingRank: 1, complete: false })
  expect(rankingPoints(save.state)).toBe(900)
  expect(seasonReport(save.state, 1)).toEqual(archive)
})
