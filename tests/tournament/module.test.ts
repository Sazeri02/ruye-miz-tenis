import { expect, test } from 'vitest'
import type { Side, StudioContext, StudioEvent, Snapshot } from '../../src/contracts'
import { createModule } from '../../src/tournament'
import { fixture } from './fixture'

test('native point stream commits only its bound match in bracket order', () => {
  const module = createModule({} as StudioContext)
  const draw = fixture(2)
  let tick = 0
  let callbacks = 0
  function emit(kind: StudioEvent['kind'], side: Side = 0) {
    module.event!({ kind, side, tick: ++tick, position: { x: 0, y: 0, z: 0 }, speed: 0 }, {} as Snapshot)
  }
  emit('match')
  module.bind(draw, draw.next[0].id, 1, () => callbacks++)
  for (let game = 0; game < 2; game++) {
    emit('let', 1)
    for (let point = 0; point < 9; point++) {
      emit('point', 1)
      emit('point')
    }
    emit('point')
    emit('point')
    emit('game')
  }
  expect(draw.champion).toBeNull()
  emit('match')
  emit('match')
  expect(draw.champion?.id).toBe('p2')
  expect(draw.matches[0].games).toEqual([[9, 11], [9, 11]])
  expect(callbacks).toBe(1)
})
