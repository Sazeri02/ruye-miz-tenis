import { expect, test } from 'vitest'
import type { Side, StudioContext, StudioEvent, Snapshot } from '../../src/contracts'
import { createModule } from '../../src/tournament'
import { fixture } from './fixture'

function liveMatch() {
  const module = createModule({} as StudioContext)
  const draw = fixture(2)
  function emit(kind: StudioEvent['kind'], state: Partial<Snapshot>, side: Side = 0) {
    module.event!({ kind, side, tick: state.tick!, position: { x: 0, y: 0, z: 0 }, speed: 0 }, state as Snapshot)
  }
  return { draw, module, emit }
}

const first: Partial<Snapshot> = { tick: 10, phase: 'game', score: [11, 9], games: [1, 0] }
const last: Partial<Snapshot> = { tick: 20, phase: 'match', score: [14, 12], games: [2, 0] }

test('native snapshots commit only once, in bracket order, even with duplicate calls', () => {
  const { draw, module, emit } = liveMatch()
  let callbacks = 0
  emit('match', last)
  module.bind(draw, draw.next[0].id, 1, () => callbacks++)
  emit('let', first, 1)
  emit('game', first)
  emit('game', first)
  emit('game', last)
  expect(draw.champion).toBeNull()
  emit('match', last)
  emit('match', last)
  expect(draw.champion?.id).toBe('p2')
  expect(draw.matches[0].games).toEqual([[9, 11], [12, 14]])
  expect(module.error).toBeNull()
  expect(callbacks).toBe(1)
})

test('missing, reversed, late and impossible games leave the draw playable', () => {
  const { draw, module, emit } = liveMatch()
  const id = draw.next[0].id
  for (const bad of [last, { ...first, score: [8, 11] }, { ...first, score: [11, 10] },
    { ...first, phase: 'rally' }, { ...first, games: [0, 1] }] as Partial<Snapshot>[]) {
    module.bind(draw, id)
    emit('game', bad)
    expect(module.error).toBeTruthy()
    expect(draw.next[0].id).toBe(id)
  }
  module.bind(draw, id)
  emit('game', first)
  emit('game', { ...last, tick: 9 })
  expect(module.error).toBeTruthy()
  module.bind(draw, id)
  emit('game', first)
  emit('game', last)
  emit('match', last, 1)
  expect(module.error).toBeTruthy()
  expect(draw.results).toHaveLength(0)
})
