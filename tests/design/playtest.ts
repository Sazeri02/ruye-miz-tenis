import type { Side, StudioContext } from '../../src/contracts'
import { createModule } from '../../src/design'

/**
 * Fixed-seed outcomes isolate the advisor from AI and physics variance.
 * Generate best-of-five samples with a two-point margin and stop on three games.
 */
export function playtest(probability: number, trials = 2048, seriesLength = 1) {
  let seed = 84753
  function next() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  let premature = 0
  let higher = 0
  let lower = 0
  let totalPoints = 0
  let promptedSeries = 0
  let repeats = 0
  let lastChange = 0
  let prompted = false
  const api = createModule({ root: {} } as StudioContext)
  for (let i = 0; i < trials; i++) {
    if (i % seriesLength === 0) {
      api.configure({ difficulty: 'advanced' })
      lastChange = 0
      prompted = false
    }
    let tick = 0
    let early = false
    const games = [0, 0]
    function emit(kind: 'point' | 'match', side: Side) {
      api.event({ kind, side, tick: ++tick, position: { x: 0, y: 0, z: 0 }, speed: 0 })
    }
    while (Math.max(...games) < 3) {
      const score = [0, 0]
      while (Math.max(...score) < 11 || Math.abs(score[0] - score[1]) < 2) {
        const side = next() < probability ? 0 : 1
        score[side]++
        totalPoints++
        emit('point', side)
        if (!early && api.read().match!.suggestedDifficulty) early = true
      }
      games[score[0] > score[1] ? 0 : 1]++
    }
    emit('match', games[0] > games[1] ? 0 : 1)
    if (early) premature++
    const choice = api.read().match!.suggestedDifficulty
    if (choice === 'elite') higher++
    if (choice === 'club') lower++
    if (choice && !prompted) {
      promptedSeries++
      prompted = true
    }
    if (choice && lastChange === i && i > 0) repeats++
    lastChange = choice ? i + 1 : 0
  }
  api.dispose()
  return { trials, totalPoints, premature, higher, lower, promptedSeries, repeats }
}
