import { Quaternion, Vector3, type Object3D } from 'three'
import { DT, type Snapshot, type Vec3 } from '../contracts'

/**
 * The material keeps its live print orientation while the game is held.
 * Retain the corresponding world turns alongside the snapshot ring. Apply
 * only the difference to the display mesh, never write the material uniforms.
 * Absolute ink orientation is visual, spin is the native angular velocity.
 */
export function ballTrack(capacity: number) {
  const turns = new Float64Array(capacity * 4)
  const live = new Quaternion()
  const turn = new Quaternion()
  const axis = new Vector3()
  let last: Snapshot | undefined

  function rotate(q: Quaternion, spin: Vec3, ticks: number) {
    const radians = axis.copy(spin).length() * DT * ticks
    if (radians) q.premultiply(turn.setFromAxisAngle(axis.normalize(), radians)).normalize()
  }

  function observe(state: Snapshot) {
    if (state.tick === last?.tick) return
    if (!last || state.tick < last.tick || state.phase === 'ready') live.identity()
    else rotate(live, last.ball.spin, state.tick - last.tick)
    if (state.phase === 'rally') live.toArray(turns, state.tick % capacity * 4)
    last = state
  }

  function hold(ball: Object3D) {
    const original = ball.quaternion.clone()
    const correction = live.clone().invert().multiply(original)
    return {
      frame(before: Snapshot, mix: number) {
        const q = ball.quaternion.fromArray(turns, before.tick % capacity * 4)
        // Integrate a fractional turn from the earlier spin. Slerping two
        // orientations would reverse a rotation of more than π per tick.
        rotate(q, before.ball.spin, mix)
        q.multiply(correction)
      },
      restore() { ball.quaternion.copy(original) },
    }
  }
  return { observe, hold }
}
