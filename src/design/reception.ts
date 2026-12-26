import { TABLE, type Snapshot, type StudioEvent } from '../contracts'

/** Observed at the near bounce. Spin is relative to horizontal flight, not screen X. */
export interface ReceiveReading {
  speedMps: number
  topRadPerSec: number
  sideRadPerSec: number
  topRatio: number
  sideRatio: number
}

export function measureReceive(event: StudioEvent, state?: Snapshot): ReceiveReading | null {
  if (event.kind !== 'table' || !(event.position.z > 0) || state?.tick !== event.tick) return null
  if (!state?.ball?.velocity || !state.ball.spin) return null
  const { velocity: v, spin: w } = state.ball
  if (![v.x, v.y, v.z, w.x, w.y, w.z].every(Number.isFinite)) return null
  // Ignore ambiguous post-tick samples after another contact or a stopped ball.
  if (v.z <= 0 || v.y < 0) return null
  const horizontal = Math.hypot(v.x, v.z)
  const speedMps = Math.hypot(horizontal, v.y)
  if (!Number.isFinite(speedMps) || horizontal < 1e-6) return null
  const topRadPerSec = w.x * (v.z / horizontal) - w.z * (v.x / horizontal)
  if (!Number.isFinite(topRadPerSec)) return null
  return {
    speedMps,
    topRadPerSec,
    sideRadPerSec: w.y,
    topRatio: TABLE.ballRadius * topRadPerSec / speedMps,
    sideRatio: TABLE.ballRadius * w.y / speedMps,
  }
}
