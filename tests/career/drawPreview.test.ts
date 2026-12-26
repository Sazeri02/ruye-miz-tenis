import { expect, it } from 'vitest'
import { Tournament } from '../../src/tournament'
import { createCareer, drawFixture, drawPreview, drawSetup, prepare } from '../../src/career'

it('shows seeded positions, feeder paths, completed games and the actual draw side', () => {
  let state = createCareer({ name: 'Mina', hand: 'right', style: 'attack' })
  state = prepare(prepare(state, 'rest'), 'rest')
  const { event, field } = drawSetup(state, 0)
  const draw = new Tournament(event, field)
  const fixture = drawFixture(state, draw)!
  const bracket = () => drawPreview({ ...fixture, draw })
  const before = draw.save()
  const table = bracket()
  expect(draw.save()).toBe(before)
  expect(fixture.nearIndex).toBe(1)
  expect([table.seed, table.rivalSeed]).toEqual([8, 1])
  expect(table.stages.map(s => s.matches.length)).toEqual([4, 2, 1])
  expect(table.stages.flatMap(s => s.matches.filter(m => m.onPath).map(m => m.label))).toEqual(['QF 1', 'SF 1', 'F'])
  expect(table.stages[0]!.matches[0]!.entrants[1]).toMatchObject({ name: 'Mina', mine: true, games: null })
  expect(table.stages[1]!.matches[0]!.entrants[1]!.name).toBe('Winner of QF 2')
  const other = draw.matches[1]!
  draw.record({ matchId: other.id, games: [[10, 12], [11, 9], [9, 11], [8, 11]] })
  const played = bracket()
  expect(played.stages[1]!.matches[0]!.entrants[1]!.name).toBe(other.players[1]!.name)
  expect(played.stages[0]!.matches[1]!.entrants.map(p => p.games)).toEqual([1, 3])
  expect(table.stages[0]!.matches[1]!.completed).toBe(false)
})
