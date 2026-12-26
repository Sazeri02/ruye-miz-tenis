import { test, expect } from 'vitest'
import { playtest } from './playtest'

test.each([0.25, 0.5, 0.75])('calibrate post-match recommendations at %d near-side chance', chance => {
  const data = playtest(chance)
  console.info(chance, data)
  expect(data.premature).toBe(0)
  if (chance === 0.5) expect(data.higher + data.lower).toBeLessThan(data.trials * 0.05)
  else {
    expect(chance > 0.5 ? data.higher : data.lower).toBeGreaterThan(data.trials * 0.8)
    expect(chance > 0.5 ? data.lower : data.higher).toBe(0)
  }
}, 20000)

test.each([0.5, 0.65])('calibrate 1,024 eight-match sessions at %d near-side chance', chance => {
  const data = playtest(chance, 8192, 8)
  console.info(chance, data)
  expect(data.premature).toBe(0)
  expect(data.repeats).toBe(0)
  if (chance === 0.5) expect(data.promptedSeries).toBeLessThan(103)
  else {
    expect(data.promptedSeries).toBeGreaterThan(900)
    expect(data.lower).toBe(0)
  }
}, 30000)
