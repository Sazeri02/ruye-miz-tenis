import { expect, test } from 'vitest'
import { createModule, measureReceive, spinFamily } from '../../src/design'
import type { Snapshot, StudioContext, StudioEvent, Vec3 } from '../../src/contracts'

const event: StudioEvent = {
  kind: 'table', position: { x: 0.15, y: 0.78, z: 0.8 }, side: 1, tick: 78, speed: 6,
}
function state(velocity: Vec3, spin: Vec3, tick = 78) {
  return { tick, ball: { velocity, spin, position: event.position } } as Snapshot
}

test('decompose spin across diagonal feeds, excluding roll around the flight axis', () => {
  for (let angle = -70; angle <= 70; angle += 2) {
    const x = Math.sin(angle * Math.PI / 180)
    const z = Math.cos(angle * Math.PI / 180)
    for (const top of [-420, -100, 0, 100, 420]) {
      const v = { x: x * 4, y: 3, z: z * 4 }
      const w = { x: top * z + x * 220, y: -50, z: -top * x + z * 220 }
      const reading = measureReceive(event, state(v, w))!
      expect(reading.speedMps).toBeCloseTo(5, 8)
      expect(reading.topRadPerSec).toBeCloseTo(top, 8)
      expect(reading.topRatio).toBeCloseTo(0.02 * top / 5, 8)
      expect(reading.sideRatio).toBeCloseTo(-0.2, 8)
    }
  }
})

test('no reading from an absent, stale, outgoing, descending or invalid sample', () => {
  const v = { x: 0, y: 1, z: 5 }
  const w = { x: 100, y: 0, z: 0 }
  expect(measureReceive(event)).toBeNull()
  expect(measureReceive(event, state(v, w, 77))).toBeNull()
  expect(measureReceive(event, state({ ...v, z: -5 }, w))).toBeNull()
  expect(measureReceive(event, state({ ...v, y: -1 }, w))).toBeNull()
  expect(measureReceive(event, state(v, { ...w, z: NaN }))).toBeNull()
  expect(measureReceive({ ...event, kind: 'net' }, state(v, w))).toBeNull()
  expect(measureReceive({ ...event, position: { ...event.position, z: -1 } }, state(v, w))).toBeNull()
})

function practice() {
  const api = createModule({ root: {} } as StudioContext)
  api.configure({}, 'depth')
  let tick = 0
  function emit(kind: StudioEvent['kind'], side: 0 | 1, z: number, spin?: number) {
    tick++
    const snapshot = spin === undefined ? undefined
      : state({ x: 0, y: 3, z: 4 }, { x: spin, y: 0, z: 0 }, tick)
    api.event({ kind, side, tick, position: { x: 0, y: 1, z }, speed: 8 }, snapshot)
  }
  return { emit, api, reading: () => api.read().practice!.lastReceive }
}

test('only a first incoming bounce reaches the post-return reading', () => {
  const { emit, reading } = practice()
  emit('serve', 0, 1.5)
  emit('table', 0, 1, 500)
  emit('table', 0, -1, 500)
  expect(reading()).toBeNull()
  emit('paddle', 1, -1.5)
  emit('table', 1, 0.6, 110)
  expect(reading()).toBeNull()
  emit('table', 1, 1.1, -90)
  expect(reading()?.topRadPerSec).toBe(110)
  reading()!.topRadPerSec = 0
  expect(reading()?.topRadPerSec).toBe(110)
})

test('cancelled serves and missing snapshots cannot contaminate a subsequent feed', () => {
  const { emit, reading } = practice()
  emit('serve', 1, -1.5)
  emit('table', 1, 0.8, 300)
  emit('let', 1, 0)
  emit('serve', 1, -1.5)
  emit('table', 1, 0.8)
  emit('point', 1, 1.8)
  expect(reading()).toBeNull()
  emit('paddle', 1, -1.7)
  emit('table', 1, 0.8, -80)
  emit('paddle', 0, 1.5)
  emit('table', 0, -1)
  expect(reading()?.topRadPerSec).toBe(-80)
})

test('reports contact, placement and measured sample count separately after a complete block', () => {
  const { api, emit } = practice()
  for (let i = 0; i < 10; i++) {
    expect(api.read().practice!.receiveSplits).toBeNull()
    emit('paddle', 1, -1.6)
    emit('table', 1, 0.75, i < 5 ? 120 : i < 9 ? -110 : undefined)
    if (i < 7) {
      emit('paddle', 0, 1.5)
      emit('table', 0, i < 3 ? -1 : -0.3)
    } else emit('point', 1, 0.6)
  }
  const splits = api.read().practice!.receiveSplits!
  expect(splits).toEqual([
    { family: 'topspin', attempts: 5, faults: 0, landed: 5, targets: 3 },
    { family: 'backspin', attempts: 4, faults: 0, landed: 2, targets: 0 },
  ])
  splits[0].targets = 500
  expect(api.read().practice!.receiveSplits![0].targets).toBe(3)
})

test('spin bands compare rotation with speed, retaining slanted axes as mixed', () => {
  for (const [x, y, expected] of [
    [20, 25, 'light'], [100, 25, 'topspin'], [-130, 40, 'backspin'],
    [20, -80, 'sidespin'], [-90, -95, 'mixed'],
  ] as const) {
    const reading = measureReceive(event, state({ x: 0, y: 3, z: 4 }, { x, y, z: 5 }))!
    expect(spinFamily(reading)).toBe(expected)
  }
})

test('a receive cue needs repeated stroke faults from a single measured group', () => {
  const { api, emit } = practice()
  for (let i = 0; i < 10; i++) {
    emit('paddle', 1, -1.6)
    emit('table', 1, 0.6, i < 6 ? 110 : -100)
    emit('paddle', 0, 1.5)
    emit('table', 0, i < 5 ? 0.4 : -1)
  }
  expect(api.read().review?.cue).toContain('topspin')
  expect(api.read().review?.cue).not.toContain('less added spin')
})

test('no spin diagnosis on whiffs, sparse data, or a tied split', () => {
  for (const scenario of ['miss', 'sparse', 'tie']) {
    const { api, emit } = practice()
    for (let i = 0; i < 10; i++) {
      emit('paddle', 1, -1.6)
      const top = scenario === 'sparse' && i >= 3 ? undefined : i < 5 ? 110 : -100
      emit('table', 1, 0.6, top)
      if (scenario !== 'miss') emit('paddle', 0, 1.5)
      emit('point', 1, 1.8)
    }
    expect(api.read().review?.cue).not.toMatch(/spin/)
  }
})

test('a same-tick paddle can overwrite a bounce snapshot, omit that measurement only', () => {
  const { api, emit } = practice()
  emit('paddle', 1, -1.5)
  emit('table', 1, 0.7, 125)
  api.event({ ...event, tick: 2, side: 0, kind: 'paddle' })
  emit('table', 0, -1.1)
  expect(api.read().practice!.lastReceive).toBeNull()
  expect(api.read().practice!.results).toEqual(['target'])
})

test('tied spin axes do not generate a one-axis cue after ten measured faults', () => {
  const { api } = practice()
  for (let n = 0; n < 10; n++) {
    const tick = 4 * n + 1
    api.event({ ...event, tick, kind: 'paddle', side: 1 })
    api.event({ ...event, tick: tick + 1 },
      state({ x: 0, y: 1, z: 4 }, { x: -100, y: 100, z: 0 }, tick + 1))
    api.event({ ...event, tick: tick + 2, kind: 'paddle', side: 0 })
    api.event({ ...event, tick: tick + 3, kind: 'point', side: 1 })
  }
  expect(api.read().practice?.receiveSplits).toEqual([
    { family: 'mixed', attempts: 10, faults: 10, targets: 0, landed: 0 },
  ])
  expect(api.read().review?.cue).not.toMatch(/spin/)
})

test('exclude nonphysical and out-of-range projection data', () => {
  const w = { x: Number.MAX_VALUE, y: Number.MAX_VALUE, z: 0 }
  const slow = state({ x: 0, y: 0, z: 1e-5 }, w)
  expect(measureReceive(event, slow)).toBeNull()
  const badBounce = { ...event, position: { ...event.position, z: Infinity } }
  expect(measureReceive(badBounce, state({ x: 0, y: 1, z: 4 }, w))).toBeNull()
})
