import { expect, test } from 'vitest'
import type { Side, StudioContext, StudioEvent, Snapshot } from '../../src/contracts'
import { createModule } from '../../src/tournament'
import { fixture, spec } from './fixture'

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

test('court packets map to stable competitors after each end change, including the decider', () => {
  for (const bestOf of [3, 5, 7] as const) {
    for (const nearIndex of [0, 1] as const) {
      const module = createModule({} as StudioContext)
      const draw = fixture(2, { ...spec, bestOf })
      module.bind(draw, draw.next[0].id, nearIndex, undefined, 'court')
      const expected = []
      for (let i = 0; i < bestOf; i++) {
        const deciding = i === bestOf - 1
        const side = deciding ? 1 : 0
        const state = {
          tick: 1 + i, phase: deciding ? 'match' : 'game',
          score: deciding ? [8, 11] : [11, 5],
          games: deciding ? [i / 2, i / 2 + 1] : [Math.floor(i / 2) + 1, Math.ceil(i / 2)],
        } as Snapshot
        const event = { tick: state.tick, side, kind: 'game' } as StudioEvent
        module.event!(event, state)
        module.event!(event, state)
        if (deciding) module.event!({ ...event, kind: 'match' }, state)
        const other = deciding ? 8 : 5
        expected.push(i % 2 === nearIndex ? [11, other] : [other, 11])
      }
      expect(module.error).toBeNull()
      expect(draw.matches[0].games).toEqual(expected)
      expect(draw.champion).toBe(draw.seeds[nearIndex])
    }
  }
})

test('a tick-zero restart discards an interrupted attempt without unbinding the tournament', () => {
  const { draw, module, emit } = liveMatch()
  const id = draw.next[0].id
  let decisions = 0
  module.bind(draw, id, 0, () => decisions++)
  emit('game', { ...first, tick: 100, score: [8, 11], games: [0, 1] }, 1)
  module.input!({} as never, { tick: 0 } as Snapshot)
  expect(draw.next[0].id).toBe(id)
  emit('game', first)
  emit('game', last)
  emit('match', last)
  expect(module.error).toBeNull()
  expect(draw.matches[0].games).toEqual([[11, 9], [14, 12]])
  expect(decisions).toBe(1)
})

test('a failed host write cannot crash the render loop or replay an accepted result', () => {
  const { draw, module, emit } = liveMatch()
  const id = draw.next[0].id
  module.bind(draw, id, 0, () => { throw Error('Quota exceeded') })
  expect(module.activeMatchId).toBe(id)
  emit('game', first)
  emit('game', last)
  expect(() => emit('match', last)).not.toThrow()
  expect(module.activeMatchId).toBeNull()
  expect(module.error).toBeNull()
  expect(module.notificationError).toBe('Quota exceeded')
  expect(draw.champion?.id).toBe('p1')
  emit('match', last)
  expect(draw.results).toHaveLength(1)
  expect(() => module.bind(draw, id)).toThrow('unavailable')
})

test('a terminal frame without its native match event interrupts and releases the draw', () => {
  const { draw, module, emit } = liveMatch()
  const id = draw.next[0].id
  const signal = module.bind(draw, id)
  emit('game', first)
  emit('game', last)
  module.frame?.(last as Snapshot, 1 / 60, 0)
  expect(signal.aborted).toBe(true)
  expect(module.error).toMatch(/Missing match/)
  emit('match', last)
  expect(draw.results).toHaveLength(0)
  expect(draw.next[0].id).toBe(id)
  module.bind(draw, id)
  emit('game', first)
  emit('game', last)
  emit('match', last)
  module.frame?.(last as Snapshot, 1 / 60, 0)
  expect(module.error).toBeNull()
  expect(draw.results).toHaveLength(1)
})

test('a missing game stops the attempt on its first frame without trusting a stale exhibition', () => {
  const { draw, module } = liveMatch()
  const id = draw.next[0].id
  module.bind(draw, id)
  module.frame?.(last as Snapshot, 1 / 60, 0)
  expect(module.activeMatchId).toBe(id)
  module.input!({} as never, { tick: 0 } as Snapshot)
  module.frame?.(first as Snapshot, 1 / 60, 0)
  expect(module.error).toMatch(/Missing game/)
  expect(module.activeMatchId).toBeNull()
  expect(draw.results).toHaveLength(0)
})

test('invalid decision sides cannot alias the other player in a reversed draw', () => {
  const { draw, module, emit } = liveMatch()
  const id = draw.next[0].id
  for (const bad of [-1, 2, NaN]) {
    module.bind(draw, id, 1)
    emit('game', first, bad as Side)
    expect(module.error).toMatch(/side/)
    expect(module.activeMatchId).toBeNull()
    expect(draw.results).toHaveLength(0)
  }
})

test('a malformed binding never acquires the live court', () => {
  const { module, draw } = liveMatch()
  const id = draw.next[0].id
  expect(() => module.bind(draw, id, 2 as Side)).toThrow(/player side/)
  expect(() => module.bind(draw, id, 0, undefined, 'visitor' as never)).toThrow(/score order/)
  expect(module.activeMatchId).toBeNull()
  expect(module.bind(draw, id).aborted).toBe(false)
})

test.each([0, 1] as const)('reject swapped game totals with native side zero in slot %i', nearIndex => {
  const { draw, module, emit } = liveMatch()
  module.bind(draw, draw.next[0].id, nearIndex)
  emit('game', first)
  module.frame?.(first as Snapshot, 1 / 60, 0)
  expect(module.error).toBeNull()
  module.frame?.({ ...first, tick: 11, games: [0, 1] } as Snapshot, 1 / 60, 0)
  expect(module.error).toBe('Inconsistent game totals')
  expect(module.activeMatchId).toBeNull()
  expect(draw.results).toEqual([])
})

test.each([0, 1] as const)('retain native break score with the player in slot %i', nearIndex => {
  const { draw, module, emit } = liveMatch()
  module.bind(draw, draw.next[0].id, nearIndex)
  emit('game', first)
  module.frame?.({ ...first, tick: 11 } as Snapshot, 1 / 60, 0)
  expect(module.error).toBeNull()
  module.frame?.({ ...first, tick: 12, score: [9, 11] } as Snapshot, 1 / 60, 0)
  expect(module.error).toBe('Inconsistent game break')
  expect(module.activeMatchId).toBeNull()
  expect(draw.results).toEqual([])
})
