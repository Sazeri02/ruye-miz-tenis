import { createRequire } from 'node:module'
import { expect, test } from 'vitest'

const { checkFrames, motion } = createRequire(import.meta.url)('./frame.cjs')

function sample(marker: number, top = 42, flat = false) {
  const data = Buffer.alloc(160 * 120 * 4)
  for (let y = 0; y < 120; ++y) {
    for (let x = 0; x < 160; ++x) {
      const inside = x >= marker && x < marker + 8 && y >= top && y < top + 8
      const value = inside ? 220 : flat || x < 80 ? 10 : 75
      data.fill(value, (y * 160 + x) * 4, (y * 160 + x) * 4 + 3)
    }
  }
  return { width: 160, height: 120, data }
}

test('motion gate distinguishes a moving object from an idle playfield', () => {
  const frames = [30, 65, 105, 48].map(x => sample(x))
  expect(checkFrames(frames).range).toEqual([65, 65, 65, 65])
  expect(() => checkFrames([frames[0], frames[0], frames[1]])).toThrow(/frozen/)
})

test('a HUD animation cannot rescue a frozen playfield', () => {
  expect(() => checkFrames([30, 75, 102].map(x => sample(x, 4)))).toThrow(/frozen/)
})

test('an isolated bright object cannot rescue a blank playfield', () => {
  expect(() => checkFrames([30, 75, 102].map(x => sample(x, 42, true)))).toThrow(/blank/)
})

test('frame size changes fail with a diagnostic instead of an invalid comparison', () => {
  expect(() => motion(sample(30), { ...sample(30), width: 120 })).toThrow(/width/)
})
