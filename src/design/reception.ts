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
  if (!Number.isFinite(event.position.z) || !state?.ball?.velocity || !state.ball.spin) return null
  const { velocity: v, spin: w } = state.ball
  if (![v.x, v.y, v.z, w.x, w.y, w.z].every(Number.isFinite)) return null
  // Ignore ambiguous post-tick samples after another contact or a stopped ball.
  if (v.z <= 0 || v.y < 0) return null
  const horizontal = Math.hypot(v.x, v.z)
  const speedMps = Math.hypot(horizontal, v.y)
  if (!Number.isFinite(speedMps) || horizontal < 1e-6) return null
  const topRadPerSec = w.x * (v.z / horizontal) - w.z * (v.x / horizontal)
  const topRatio = TABLE.ballRadius * topRadPerSec / speedMps
  const sideRatio = TABLE.ballRadius * w.y / speedMps
  if (!Number.isFinite(topRatio) || !Number.isFinite(sideRatio)) return null
  return { speedMps, topRadPerSec, sideRadPerSec: w.y, topRatio, sideRatio }
}

export type SpinFamily = 'light' | 'topspin' | 'backspin' | 'sidespin' | 'mixed'
export interface ReceiveSplit {
  family: SpinFamily
  attempts: number
  faults: number
  landed: number
  targets: number
}

/** Ratios are descriptive coaching bands. They never alter native contact. */
export function spinFamily(reading: ReceiveReading): SpinFamily {
  const top = Math.abs(reading.topRatio)
  const side = Math.abs(reading.sideRatio)
  if (Math.max(top, side) < 0.15) return 'light'
  if (Math.min(top, side) >= Math.max(top, side) * 0.7) return 'mixed'
  if (side > top) return 'sidespin'
  return reading.topRatio > 0 ? 'topspin' : 'backspin'
}

export function createReceiveSummary() {
  const splits = new Map<SpinFamily, ReceiveSplit>()
  function record(reading: ReceiveReading, result: 'miss' | 'fault' | 'target' | 'outside') {
    const family = spinFamily(reading)
    const entry = splits.get(family) ?? { family, attempts: 0, faults: 0, landed: 0, targets: 0 }
    entry.attempts++
    if (result === 'fault') entry.faults++
    if (result === 'target' || result === 'outside') entry.landed++
    if (result === 'target') entry.targets++
    splits.set(family, entry)
  }
  function read() {
    return Array.from(splits.values(), entry => ({ ...entry }))
  }
  return { record, read }
}

/** A whiff does not show how the player handled the spin at contact. */
export function receiveCue(splits: ReceiveSplit[] | null, faults: number): string | null {
  const group = splits?.find(row =>
    row.attempts >= 4 && row.faults >= 3 &&
    row.faults * 2 >= row.attempts && row.faults * 2 > faults
  )
  switch (group?.family) {
    case 'topspin': return 'Against topspin, compare a compact block with your usual return.'
    case 'backspin': return 'Against backspin, lift through contact before adding pace.'
    case 'sidespin': return 'Against sidespin, leave more room inside the sidelines.'
    default: return null
  }
}
