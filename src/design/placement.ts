import type { Target } from './practice'

const corrections = {
  short: 'Carry the ball further through the target.',
  deep: 'Soften the contact to take pace off the ball.',
  left: 'Move the aim a little to the right.',
  right: 'Move the aim a little to the left.',
}
type Direction = keyof typeof corrections

export interface Placement {
  direction: Direction
  medianCm: number
  count: number
  cue: string
}

/** Measure the largest gap to a missed rectangle, once per legal landing. */
export function createPlacementReview() {
  const offsets: Record<Direction, number[]> = { short: [], deep: [], left: [], right: [] }
  let total = 0

  function outside(target: Target, x: number, z: number) {
    const dx = x - Math.max(target.minX, Math.min(x, target.maxX))
    const dz = z - Math.max(target.minZ, Math.min(z, target.maxZ))
    if (Math.abs(dx) > Math.abs(dz)) offsets[dx > 0 ? 'right' : 'left'].push(Math.abs(dx))
    else offsets[dz > 0 ? 'short' : 'deep'].push(Math.abs(dz))
    total++
  }

  function read(): Placement | null {
    // Require three instances and a strict majority. Resist occasional large misses.
    for (const direction of Object.keys(offsets) as Direction[]) {
      const values = offsets[direction]
      const n = values.length
      if (n < 3 || n <= total / 2) continue
      const sorted = values.slice().sort((a, b) => a - b)
      const median = (sorted[Math.floor((n - 1) / 2)] + sorted[Math.floor(n / 2)]) / 2
      const medianCm = Math.round(median * 100)
      if (medianCm === 0) return null
      const cue = `You typically missed ${medianCm} cm ${direction}. ${corrections[direction]}`
      return { direction, count: n, medianCm, cue }
    }
    return null
  }
  return { outside, read }
}
