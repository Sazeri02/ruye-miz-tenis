import { test } from 'vitest'
import assert from 'node:assert/strict'
import { gameNumber, scoreStatus, spokenScore, stakes } from '../../src/ui/score'

const base: import('../../src/ui/score').Score = { games: [1, 0], bestOf: 3, server: 1, points: [9, 8] }
test('only describes game and match points for the player with the lead', () => {
  assert.equal(stakes(base), '')
  assert.equal(stakes({...base, points:[10,8]}), 'Match point')
  assert.equal(stakes({...base, points:[8,10]}), 'Game point')
  assert.equal(stakes({...base, points:[10,10]}), 'Deuce')
  assert.equal(stakes({...base, points:[37,37]}), 'Deuce')
  assert.equal(stakes({...base, points:[37,38]}), 'Game point')
  assert.equal(stakes({...base, points:[39,38]}), 'Match point')
  assert.equal(stakes({...base, points:[39,40], bestOf:undefined}), 'Game point')
  assert.equal(stakes({...base, points:[39,41]}), '')
})
test('short games and announced service come from match data', () => {
  assert.equal(stakes({...base, target: 7, points:[6,6]}), 'Deuce')
  assert.equal(spokenScore(base, ['Sky','River']), 'Game 2. Sky 9, River 8. Games 1 to 0. River to serve.')
})
test('the player with the opportunity and the server can be different', () => {
  const names = ['Sky', 'River'] as const
  const match = { ...base, points: [12, 11] as const }
  assert.deepEqual(scoreStatus(match), { label: 'Match point', side: 0 })
  assert.match(spokenScore(match, names), /Match point for Sky\. River to serve\.$/)
  const game = { ...base, server: 0 as const, points: [9, 10] as const }
  assert.deepEqual(scoreStatus(game), { label: 'Game point', side: 1 })
  assert.match(spokenScore(game, names), /Game point for River\. Sky to serve\.$/)
  assert.deepEqual(scoreStatus({ ...match, bestOf: undefined }), { label: 'Game point', side: 0 })
})

test('deuce, completed games and finals clear both players’ opportunities', () => {
  const end = { ...base, points: [13, 11] as const }
  assert.deepEqual(scoreStatus({ ...base, points: [11, 11] }), { label: 'Deuce' })
  assert.deepEqual(scoreStatus(end), { label: '' })
  assert.deepEqual(scoreStatus({ ...end, betweenGames: true }), { label: 'Game over' })
  assert.deepEqual(scoreStatus({ ...end, winner: 0 }), { label: 'Final' })
})

test('finished match does not announce a new game or serve', () => {
  const final: import('../../src/ui/score').Score = {...base, games:[2,0], winner:0}
  assert.equal(gameNumber(final), 2)
  assert.equal(stakes(final), 'Final')
  assert.match(spokenScore(final, ['Sky','River']), /Sky wins the match\.$/)
})

test('game phase keeps the finished game number until the next ready state', () => {
  const score = {...base, betweenGames:true}
  assert.equal(gameNumber(score), 1)
  assert.equal(stakes(score), 'Game over')
  assert.doesNotMatch(spokenScore(score, ['Sky','River']), /to serve/)
  assert.equal(gameNumber({...score, betweenGames:false}), 2)
})
