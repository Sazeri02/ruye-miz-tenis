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

test('a point lost on pre-bounce contact gives a timing cue without changing the target', () => {
  const { api, emit, frame } = coach('between-points')
  const before = api.read().practice!.target
  frame('rally')
  emit('paddle', 1, -1.5)
  const hit = { tick: 95, kind: 'paddle', side: 0, position: { x: 0, y: 0.89, z: 1.32 }, speed: 4 } as const
  api.event(hit)
  expect(api.coaching()).toBeNull()
  api.event({ ...hit, kind: 'point', side: 1 })
  expect(api.coaching()?.text).toMatch(/bounce/)
  expect(api.read().practice).toMatchObject({ earlyContacts: 1, target: before, results: [] })
  api.event({ ...hit, kind: 'serve', tick: 300 })
  expect(api.coaching()).toBeNull()
  expect(api.read().practice?.earlyCue).toBeNull()
})

test.each([
  ['win', 0, 95, 1.3],
  ['delayed loss', 1, 96, 1.3],
  ['past the end', 1, 95, 1.5],
  ['far side', 1, 95, -0.4],
] as const)('avoid attributing an ambiguous %s to timing', (_, side, tick, z) => {
  const { api, emit } = coach('practice')
  emit('paddle', 1, -1.5)
  const hit = { tick: 95, kind: 'paddle', side: 0, position: { x: 0, y: 0.89, z }, speed: 4 } as const
  api.event(hit)
  api.event({ ...hit, kind: 'point', side, tick })
  expect(api.read().practice).toMatchObject({ earlyContacts: 0, earlyCue: null, results: [] })
})

test('unanswered close serves explain repetition without earning a placement attempt', () => {
  const { api, emit, frame } = coach('between-points')
  const target = api.read().practice?.target
  for (let i = 0; i < 2; i++) {
    emit('serve', 0, 1.54)
    emit('paddle', 0, 1.54)
    emit('table', 0, 0.9)
    emit('table', 1, -0.53)
    emit('paddle', 1, -1.5)
    emit('net', 1, 0)
    emit('table', 1, -0.3)
    emit('point', 0, -0.3)
    expect(api.read().practice).toMatchObject({ target, hits: 0, results: [] })
    expect(api.coaching()?.text).toContain(i === 0 ? 'No return' : 'deeper serve')
  }
  expect(frame('ready', 1)?.text).not.toContain('deeper serve')
  emit('serve', 1, -1.54)
  emit('table', 1, -1.1)
  emit('table', 0, 0.8)
  emit('paddle', 0, 1.35)
  emit('table', 1, -0.83, 0.52)
  emit('point', 0, -0.83)
  expect(api.read().practice).toMatchObject({ hits: 1, unanswered: 0 })
  expect(api.coaching()?.text).not.toContain('deeper serve')
})

test('a let or an opponent service error cannot trigger the no-return suggestion', () => {
  const { api, emit } = coach('practice')
  emit('serve', 0, 1.54)
  emit('table', 0, 1)
  emit('table', 1, -0.4)
  emit('let', 0, 0)
  emit('serve', 1, -1.54)
  emit('floor', 1, -1)
  emit('point', 0, -1)
  expect(api.read().practice).toMatchObject({ unanswered: 0, feedCue: null })
})

test('practice host can distinguish local service from a waiting target without inspecting text', () => {
  const { api, frame, emit, complete } = coach('off')
  const local = () => api.read().practice?.canServe
  expect(local()).toBe(false)
  frame('ready', 1)
  expect(local()).toBe(false)
  frame('ready', 0)
  expect(local()).toBe(true)
  emit('serve', 0, 1.54)
  expect(local()).toBe(false)
  complete()
  frame('ready', 0)
  expect(local()).toBe(false)
})

test('an unanswered longer delivery calls for less spin variation before the next target', () => {
  const { api, emit } = coach('practice')
  for (let i = 0; i < 2; i++) {
    emit('serve', 0, 1.54)
    emit('table', 0, 0.9)
    emit('table', 1, -0.98)
    emit('point', 0, -0.3)
  }
  expect(api.coaching()?.text).toContain('neutral')
  expect(api.read().practice).toMatchObject({ hits: 0, results: [], unanswered: 2 })
})

test.each(['loaded', 'light', 'same tick', 'stale', 'off'] as const)(
  'containment cues use only measured spin from a completed return (%s)', mode => {
    const api = createModule({ root: {} } as StudioContext)
    api.configure({ guidance: mode === 'off' ? 'off' : 'practice' }, 'depth')
    const position = { x: 0, y: 0.93, z: 1 }
    const paddle = { position, kind: 'paddle', speed: 5 } as const
    api.event({ ...paddle, tick: 1, side: 1 })
    api.event({ ...paddle, kind: 'table', tick: 100, side: 1 }, {
      phase: 'rally', tick: mode === 'stale' ? 101 : 100,
      ball: { position, velocity: { x: 0, y: 0.1, z: 5 }, spin: { x: mode === 'light' ? 4 : 100, y: 0, z: 0 } },
    } as Snapshot)
    api.event({ ...paddle, tick: mode === 'same tick' ? 100 : 125, side: 0 })
    expect(api.coaching()?.tactic).toBeUndefined()
    api.event({ ...paddle, kind: 'point', side: 1, tick: 140 })
    if (mode === 'loaded') expect(api.coaching()?.tactic).toContain('topspin')
    else expect(api.coaching()?.tactic).toBeUndefined()
    api.event({ ...paddle, kind: 'serve', side: 0, tick: 250 })
    api.event({ ...paddle, kind: 'point', side: 1, tick: 280 })
    expect(api.coaching()?.tactic).toBeUndefined()
  },
)
