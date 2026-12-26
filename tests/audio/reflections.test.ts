import { expect, it } from 'vitest'
import { standPaths } from '../../src/audio/reflections'
import { location } from '../../src/audio/court'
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

it('keeps the reflected energy balance smooth across stand changes', () => {
  const view = new CourtView()
  for (const p of [{ x: -0.45, y: 1, z: 1.8 }, { x: 0.45, y: 1, z: -1.8 }, { x: 0, y: 0.78, z: 0 }]) {
    let previous: number | undefined
    let worst = 0
    for (let n = 0; n <= 1440; n++) {
      const yaw = n * Math.PI / 720
      Object.assign(view.mic, { x: 4 * Math.sin(yaw), z: 4 * Math.cos(yaw) })
      const paths = standPaths(p, view)
      let left = 0, right = 0
      for (const { gain, pan } of paths) {
        const angle = (1 + pan) * Math.PI / 4
        left += (gain * Math.cos(angle)) ** 2
        right += (gain * Math.sin(angle)) ** 2
      }
      const db = 10 * Math.log10(right / left)
      if (previous !== undefined) worst = Math.max(worst, Math.abs(previous - db))
      previous = db
    }
    expect(worst).toBeLessThan(0.1)
  }
})

it('preserves the level of an equal-length side return at either end', () => {
  function levels(distance: number) {
    return [2, 0, -2].map(z => {
      const p = { x: Math.sqrt(distance ** 2 - (z - 4) ** 2) - 12.7, y: 1, z }
      const left = standPaths(p).find(path => path.pan < 0)!
      expect(343 * left.seconds + Math.hypot(p.x, p.z - 4)).toBeCloseTo(distance, 6)
      return location(p).level * left.gain
    })
  }
  // The left stand is nearest for these equal-length paths.
  const near = levels(12.25)
  expect(near[0]).toBeGreaterThan(0)
  expect(near[0]).toBeCloseTo(near[1], 7)
  expect(near[0]).toBeCloseTo(near[2], 7)
  // At 13 m one of the three contacts falls in the crossover with
  // the end stand. Permit only the small taper from sharing its power.
  const crossover = levels(13)
  expect(20 * Math.log10(Math.max(...crossover) / Math.min(...crossover))).toBeLessThan(0.7)
})
