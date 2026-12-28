import { expect, test } from 'vitest'
import { Tournament } from '../../src/tournament'
import { eventSheet } from '../../src/tournament/report'
import { fixture, result, spec } from './fixture'

test('the draw keeps bracket order, deuce and the accepted winner through reload', () => {
  const draw = fixture(8, { ...spec, bestOf: 5 })
  const match = draw.next[0]
  const games = [[9, 11], [15, 13], [11, 1], [0, 11], [17, 19]] as const
  draw.record({ matchId: match.id, games })
  const saved = draw.save()
  for (const event of [draw, Tournament.load(saved)]) {
    const sheet = eventSheet(event, 'p8')
    const row = sheet.rounds[0][0]
    expect(row.match.games).toEqual(games)
    expect(row.wins).toEqual([2, 3])
    expect(row.names).toEqual(['Player 1', 'Player 8'])
    expect(row.match.winner?.id).toBe('p8')
    expect(sheet.rounds[1][0].names).toEqual(['Player 8', 'Winner of QF 2'])
    expect(sheet.rounds[1][0].wins).toBeNull()
    expect(sheet.rounds[2][0].names).toEqual(['Winner of SF 1', 'Winner of SF 2'])
    expect(event.save()).toBe(saved)
  }
})

test('byes have no score, future pairings use the actual feeders and losses stop the route', () => {
  const draw = fixture()
  const before = eventSheet(draw, 'p1')
  expect(before.rounds[0][0]).toMatchObject({ names: ['Player 1', 'Bye'], wins: null })
  expect(before.upcoming?.match.round).toBe('Semifinals')
  expect(before.upcoming?.match.status).toBe('pending')
  for (const m of draw.next) draw.record(result(m, 3, 1))
  expect(eventSheet(draw, 'p1').rounds[1][0].names).toEqual(['Player 1', 'Player 5'])
  draw.record(result(draw.next[0], 3, 1))
  const lost = eventSheet(draw, 'p1')
  expect(lost.upcoming).toBeUndefined()
  expect(lost.last?.status).toBe('lost')
  expect(lost.pages[lost.selected].rows[0].match.round).toBe('Semifinals')
})

test('each fixture appears once and the selected page follows the player through a wave', () => {
  for (const size of [2, 3, 5, 8, 31, 65, 128]) {
    const draw = fixture(size, { ...spec, bestOf: 7 })
    const id = 'p' + size
    const before = draw.save()
    const opening = eventSheet(draw, id)
    expect(opening.pages.flatMap(p => p.rows.map(row => row.match))).toEqual(draw.matches)
    expect(opening.pages.every(page => page.rows.length <= 2 &&
      page.rows.every(row => row.match.round === page.rows[0].match.round))).toBe(true)
    expect(opening.pages[opening.selected].rows.some(row => row.match === opening.upcoming?.match)).toBe(true)
    expect(draw.save()).toBe(before)
    while (!draw.champion) {
      const wave = draw.next.slice().reverse()
      for (const match of wave) {
        draw.record(result(match, 7, match.players[1]?.id === id ? 1 : 0))
      }
      const sheet = eventSheet(draw, id)
      const focus = draw.champion ? draw.matches.at(-1)
        : sheet.upcoming?.match.status === 'ready' ? sheet.upcoming.match : sheet.last?.match ?? sheet.upcoming?.match
      expect(sheet.pages[sheet.selected].rows.some(row => row.match === focus)).toBe(true)
    }
    expect(draw.champion.id).toBe(id)
    const final = eventSheet(draw, id).rounds.at(-1)![0]
    expect(final.wins?.[final.match.players[0]?.id === id ? 0 : 1]).toBe(4)
    expect(opening.rounds.flat().every(row => row.wins === null)).toBe(true)
  }
})
