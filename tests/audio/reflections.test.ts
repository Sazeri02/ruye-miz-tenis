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
