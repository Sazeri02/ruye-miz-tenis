import { Vector3 } from 'three'
import { it, expect } from 'vitest'
import { HZ, type Side } from '../../src/contracts'
import { fixture } from './fixture'
import { swing } from './trajectory'

// Derived from the director's reviewed 25 Hz segment. These are chosen
// representatives within timing windows, not exact contact estimates.
const markers = [0, 0.68, 1.1, 1.58].map((t) => Math.round((0.3 + t) * HZ))

it.each([1, 4, 8])('unloads after the last alternating stroke, cadence %i ticks', (step) => {
  const { animation, state, frame } = fixture()
  const end = markers[3] + 4
  let drift = 0,
    gap = 0
  let readyHeight = 0,
    relaxedHeight = 0
  const foot = new Vector3()
  for (let i = 0; i < end + HZ; i++) {
    state.tick = i
    for (const [j, marker] of markers.entries()) {
      const side = (j % 2) as Side
      const stroke = j < 2 ? 'forehand' : 'backhand'
      if (i === marker - 64) animation.cue(side, stroke, marker, i)
      if (i === marker)
        animation.event!(
          { kind: 'paddle', tick: i, side, position: state.players[side].paddle, speed: 8 },
          state,
        )
      if (i >= marker - 64 && i <= marker + 110) {
        const p = state.players[side]
        swing(p, stroke, i - marker + HZ)
        if (side === 1) {
          p.paddle.x *= -1
          p.paddle.z = 2 * p.position.z - p.paddle.z
          const { x, y, z, w } = p.rotation
          p.rotation = { x: z, y: w, z: -x, w: -y }
        }
      }
    }
    if (i === end) {
      state.phase = 'point'
      animation.event!(
        { kind: 'point', tick: i, side: 0, position: state.ball.position, speed: 0 },
        state,
      )
    }
    if (i % step) continue
    frame(i)
    for (const rig of animation.rigs) {
      gap = Math.max(gap, rig.gripError)
      // Verify both the grounded samples and the receiver's brief native
      // split flight against the independent 16-tick ballistic equation.
      const hit = markers.find(
        (m, j) => j % 2 !== rig.side && i > m + 10 && i < m + 26 && m !== markers[3],
      )
      const t = hit === undefined ? 0 : (i - hit - 10) / HZ
      const lift = 0.5 * 9.81 * t * (16 / HZ - t)
      drift = Math.max(drift, Math.abs(rig.leftLeg.end.getWorldPosition(foot).y - 0.083 - lift))
    }
    const height = animation.rigs[0].head.getWorldPosition(foot).y
    if (i === 0) readyHeight = height
    if (i >= end + HZ * 0.28 && i <= end + HZ * 0.36) relaxedHeight = Math.max(relaxedHeight, height)
  }
  expect(gap).toBeLessThan(1e-6)
  expect(drift).toBeLessThan(1e-6)
  expect(relaxedHeight - readyHeight).toBeGreaterThan(0.055)
  expect(animation.rigs[0].head.getWorldPosition(foot).y).toBeCloseTo(readyHeight, 2)
})
