import { TABLE, type StudioEvent } from '../contracts'
import type { DesignSettings } from './balance'

export const drills = ['depth', 'touch', 'switch'] as const
export type Drill = (typeof drills)[number]
export type Result = 'target' | 'outside' | 'miss' | 'fault'
export interface Target {
  /** World X and Z limits of a rectangle on the far half, in metres. */
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

const end = TABLE.length / 2
const side = TABLE.width / 2
const plans = {
  depth: { title: 'Hold the baseline', cue: 'Send the return deep through the middle.', goal: 7 },
  touch: { title: 'Take off the pace', cue: 'Land the first bounce close to the net.', goal: 6 },
  switch: { title: 'Change direction', cue: 'Alternate deep corners. Recover to the centre.', goal: 5 },
} as const
const blockSize = 10

export function practiceTarget(drill: Drill, attempt: number, hand: DesignSettings['handedness']): Target {
  switch (drill) {
    case 'depth': return { minX: -0.52, maxX: 0.52, minZ: -end, maxZ: -0.81 }
    case 'touch': return { minX: -side, maxX: side, minZ: -0.48, maxZ: 0 }
    case 'switch': {
      const right = (attempt % 2 === 0) === (hand === 'right')
      return { minX: right ? 0.19 : -side, maxX: right ? side : -0.19, minZ: -end, maxZ: -0.72 }
    }
  }
}

export function insideTarget(target: Target, x: number, z: number) {
  return x >= target.minX && x <= target.maxX && z >= target.minZ && z <= target.maxZ
}

/** One attempt per playable near-side feed. Never synthesize a bounce or a score. */
export function createPractice(drill: Drill, hand: DesignSettings['handedness']) {
  const results: Result[] = []
  let stage: 'waiting' | 'incoming' | 'received' | 'struck' = 'waiting'
  const target = () => practiceTarget(drill, results.length, hand)

  function finish(result: Result): Result {
    results.push(result)
    stage = 'waiting'
    return result
  }

  function observe(event: StudioEvent): Result | undefined {
    if (results.length >= blockSize) return
    switch (event.kind) {
      case 'let':
        stage = 'waiting'
        return
      case 'serve':
        stage = event.side === 1 ? 'incoming' : 'waiting'
        return
      case 'table': {
        // Event.side is the actor. The bounce position determines the receiving half.
        const { x, z } = event.position
        if (!Number.isFinite(x) || !Number.isFinite(z) || z === 0) return
        if (stage === 'struck') {
          if (z > 0) return finish('fault')
          return finish(insideTarget(target(), x, z) ? 'target' : 'outside')
        }
        if (z > 0) {
          if (stage === 'received') return finish('miss')
          if (stage === 'incoming') stage = 'received'
        }
        return
      }
      case 'paddle':
        if (event.side === 1 && stage === 'waiting') stage = 'incoming'
        if (event.side === 0 && stage === 'received') stage = 'struck'
        return
      case 'floor':
      case 'point':
        if (stage === 'struck') return finish('fault')
        if (stage === 'received') return finish('miss')
        stage = 'waiting'
        return
      // A net clip can still land legally. Resolve on bounce or end of rally.
    }
  }

  function read() {
    const hits = results.filter(x => x === 'target').length
    const complete = results.length === blockSize
    const plan = plans[drill]
    return {
      drill, ...plan, stage, results: results.slice(), hits, blockSize,
      complete, passed: complete && hits >= plan.goal,
      target: complete ? null : target(),
    }
  }
  return { observe, read }
}
