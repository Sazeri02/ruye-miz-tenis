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
