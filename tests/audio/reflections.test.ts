import { expect, it } from 'vitest'
import { standPaths } from '../../src/audio/reflections'
import { CourtView } from '../../src/audio/view'

it('uses extra path length from the closest stands around a centre contact', () => {
  const front = new CourtView()
  const centre = { x: 0, y: 1, z: 0 }
  const [a, b] = standPaths(centre, front)
  expect(a.seconds * 343).toBeCloseTo(Math.hypot(12.7, 4) - 4, 7)
  expect(a.seconds).toBe(b.seconds)
  expect(a.pan).toBe(-b.pan)
  const side = new CourtView()
  Object.assign(side.mic, { x: 4, z: 0 })
  const paths = standPaths(centre, side)
  expect(paths[0].seconds * 343).toBeCloseTo(4.7, 7)
  expect(paths[0].gain).toBeGreaterThan(a.gain)
  expect(standPaths({ ...centre, x: 7 }, side)).toEqual([])
})
