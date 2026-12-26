import { expect, test } from 'vitest'
import { createModule } from '../../src/design'
import type { Snapshot, StudioContext, StudioEvent } from '../../src/contracts'

function compare(gap: number, alternateSide = false, baseline = 52, spinSwap = false) {
  const api = createModule({ root: {} } as StudioContext)
  api.configure({ guidance: 'between-points' }, 'touch')
  for (let n = 0; n < 10; n++) {
    const success = n < 4
    const x = !success && alternateSide ? -0.32 : 0.32
    function publish(kind: StudioEvent['kind'], tick: number, z: number, side: 0 | 1) {
      tick += n * 600
      const position = { x, y: 0.82, z }
      const state = { tick, phase: 'rally', ball: { position,
        velocity: { x: 0, y: 0.5, z: 4 }, spin: spinSwap ? { x: 0, y: success ? 120 : -120, z: 0 } : { x: 120, y: 0, z: 0 } } } as Snapshot
      api.event({ kind, side, position, speed: 4, tick }, state)
    }
    publish('serve', 1, -1.5, 1)
    publish('paddle', 97, -1.5, 1)
    publish('table', 120, -0.90, 1)
    publish('table', 244, 0.80, 0)
    publish('paddle', 244 + baseline + (success ? 0 : gap), 1.47, 0)
    publish('table', 362, success ? -0.59 : 0.1, 0)
    if (n < 9) expect(api.read().practice?.timing).toBeNull()
  }
  return api
}

test.each([[8, 'later'], [-8, 'earlier']] as const)('compare contact groups separated by %d ticks', (gap, direction) => {
  const api = compare(gap)
  expect(api.read().practice?.timing).toMatchObject({
    direction, medianGapMs: 33, lane: 'right', targets: 4, faults: 6,
  })
  expect(api.coaching()).toBeNull()
  api.frame({ phase: 'point', tick: 6200 } as Snapshot)
  expect(api.coaching()?.text).toContain('33 ms')
})

test('avoid comparing opposite lanes or differences near the measurement limit', () => {
  expect(compare(8, true).read().practice?.timing).toBeNull()
  expect(compare(1).read().practice?.timing).toBeNull()
})

test('the four-tick threshold is symmetric around a successful contact', () => {
  for (const direction of [-1, 1]) {
    for (let baseline = 6; baseline < 100; baseline++) {
      expect(compare(3 * direction, false, baseline).read().practice?.timing).toBeNull()
      expect(compare(4 * direction, false, baseline).read().practice?.timing?.medianGapMs).toEqual(17)
    }
  }
})

test('opposite directions of sidespin cannot support a timing diagnosis', () => {
  expect(compare(8, false, 52, true).read().practice?.timing).toBeNull()
})
