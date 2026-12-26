import { expect, test } from 'vitest'
import { createModule } from '../../src/design'
import type { Side, StudioContext, StudioEvent } from '../../src/contracts'

// Isolate the official stopping rule from the opponent and flight model.
// One player always loses their service point on the third ball. The other
// service role plays out longer exchanges at a specified win probability.
function survey(chance: number, weakServer: Side) {
  const api = createModule({ root: {} } as StudioContext)
  let random = 29503
  const opposite: Side = weakServer === 0 ? 1 : 0
  let suggested = 0, wrong = 0, withheld = 0, received = 0, won = 0, short = 0, games = 0
  const trials = 1024
  let tick = 0
  function emit(kind: StudioEvent['kind'], side: Side) {
    api.event({ kind, side, tick: ++tick, position: { x: 0, y: 0.78, z: side ? -1 : 1 }, speed: 7 })
  }
  for (let i = 0; i < trials; i++) {
    api.configure({ difficulty: 'advanced' })
    const sets = [0, 0]
    let feeds = 0
    tick = 0
    while (Math.max(...sets) < 3) {
      const score = [0, 0]
      while (Math.max(...score) < 11 || Math.abs(score[0] - score[1]) < 2) {
        const total = score[0] + score[1]
        const swaps = total < 20 ? Math.floor(total / 2) : total - 10
        const server = (i + sets[0] + sets[1] + swaps) % 2 as Side
        const receiver = server ? 0 : 1
        emit('serve', server)
        emit('table', server)
        emit('table', receiver)
        emit('paddle', receiver)
        emit('table', server)
        let winner = opposite
        if (server !== weakServer) {
          emit('paddle', server)
          emit('table', receiver)
          feeds++
          received++
          random = (Math.imul(random, 1664525) + 1013904223) >>> 0
          if (random / 4294967296 < chance) {
            emit('paddle', receiver)
            emit('table', server)
            winner = weakServer
            won++
          }
        }
        score[winner]++
        emit('point', winner)
      }
      sets[score[0] > score[1] ? 0 : 1]++
      games++
    }
    emit('match', sets[0] > sets[1] ? 0 : 1)
    const result = api.read().match!
    if (result.suggestedDifficulty) {
      suggested++
      if (result.suggestedDifficulty !== (weakServer === 0 ? 'club' : 'elite')) wrong++
    }
    if (result.thirdBallAdvice) withheld++
    if (feeds < 20) short++
  }
  api.dispose()
  return { trials, games, suggested, wrong, withheld, short, received, won }
}

test.each([
  [0.5, 0], [0.5, 1], [0.15, 0], [0.15, 1],
] as const)('receive probability %d during service collapse on side %d', (chance, weakServer) => {
  const result = survey(chance, weakServer)
  console.info({ chance, weakServer, ...result })
  expect(result.wrong).toBe(0)
  expect(result.suggested + result.withheld).toBe(result.trials)
  if (chance === 0.5) expect(result.suggested).toBeLessThan(result.trials * 0.05)
  if (chance === 0.15 && weakServer === 0) expect(result.suggested).toBeGreaterThan(result.trials * 0.6)
}, 15000)
