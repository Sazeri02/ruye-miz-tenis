import { expect, test } from 'vitest'
import { createModule, type Guidance } from '../../src/design'
import type { Phase, Side, Snapshot, StudioContext, StudioEvent } from '../../src/contracts'

function coach(guidance: Guidance) {
  const api = createModule({ root: {} } as StudioContext)
  api.configure({ guidance }, 'switch')
  let tick = 0
  function frame(phase: Phase, server: Side = 0) {
    api.frame({ phase, server, tick } as Snapshot)
    return api.coaching()
  }
  function emit(kind: StudioEvent['kind'], side: Side, z: number, x = 0) {
    api.event({ tick: ++tick, kind, side, speed: 8, position: { x, y: 0.95, z } })
  }
  function complete() {
    for (let i = 0; i < 10; i++) {
      emit('paddle', 1, -1)
      emit('table', 1, 1)
      emit('paddle', 0, 1)
      emit('table', 0, -1, i % 2 ? -0.4 : 0.4)
    }
  }
  return { api, frame, emit, complete }
}

test('quiet mode hides every coaching prompt without losing the practice score', () => {
  const { api, frame, complete } = coach('off')
  expect(frame('ready')).toBeNull()
  expect(frame('rally')).toBeNull()
  complete()
  expect(frame('point')).toBeNull()
  expect(api.read().practice?.hits).toBe(10)
})

test('live guidance shows the next target and gives a setup cue only to a serving player', () => {
  const { api, frame, emit } = coach('practice')
  const setup = frame('ready', 0)
  expect(setup?.text).toContain('serving')
  expect(setup?.text).toContain('right corner')
  expect(setup?.text).not.toMatch(/serving (through|to)/)
  expect(frame('ready', 1)?.text).not.toContain('serving')
  expect(frame('rally')?.target?.minX).toBeGreaterThan(0)
  emit('paddle', 1, -1)
  emit('table', 1, 1)
  emit('paddle', 0, 1)
  emit('table', 0, -1, 0.5)
  expect(api.coaching()?.target?.maxX).toBeLessThan(0)
  const changed = frame('ready', 0)
  expect(changed?.text).toContain('left corner')
  expect(changed?.text).not.toMatch(/serving (through|to)/)
})

test.each(['practice', 'between-points'] as const)('%s defers the final review until the point stops', guidance => {
  const { api, frame, emit, complete } = coach(guidance)
  frame('rally')
  if (guidance === 'between-points') expect(api.coaching()).toBeNull()
  complete()
  expect(api.coaching()).toBeNull()
  emit('point', 0, 0)
  expect(api.coaching()?.kind).toBe('review')
  expect(api.coaching()?.target).toBeNull()
  emit('serve', 1, -1)
  expect(api.coaching()).toBeNull()
})
