import { expect, test } from 'vitest'
import { measureReceive } from '../../src/design'
import type { Snapshot, StudioEvent, Vec3 } from '../../src/contracts'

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
