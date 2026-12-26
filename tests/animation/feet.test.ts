import { Quaternion, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { HZ } from '../../src/contracts'
import { fixture } from './fixture'

it.each([1, 4, 8, 16])(
  'steers shoes in swing and plants the sole without twisting every %i ticks',
  (interval) => {
    const { animation, state, frame } = fixture()
    const previous = Array.from({ length: 4 }, () => new Quaternion())
    const planted = Array.from({ length: 4 }, () => false)
    let turn = 0,
      pitch = 0,
      slip = 0,
      clearance = 1
    const q = new Quaternion(),
      position = new Vector3(),
      point = new Vector3()
    for (let i = 0; i <= HZ * 4; i += interval) {
      const x = i <= HZ * 3 ? 0.7 * Math.sin((2 * Math.PI * i) / (1.5 * HZ)) : 0
      for (const [j, p] of state.players.entries()) {
        p.position.x = (j ? -1 : 1) * x
        p.paddle.x = p.position.x + (j ? -1 : 1) * 0.35
      }
      frame(i)
      for (const rig of animation.rigs) {
        for (const [side, leg] of [rig.leftLeg, rig.rightLeg].entries()) {
          const index = 2 * rig.side + side
          leg.end.getWorldPosition(position)
          leg.end.getWorldQuaternion(q)
          const grounded = position.y < 0.083001
          if (grounded && planted[index]) slip = Math.max(slip, previous[index].angleTo(q))
          previous[index].copy(q)
          planted[index] = grounded
          point.set(0, 0, -1).applyQuaternion(q)
          turn = Math.max(turn, Math.abs(point.x))
          pitch = Math.max(pitch, Math.abs(point.y))
          for (const z of [-0.2, 0.085])
            clearance = Math.min(clearance, point.set(0, -0.083, z).applyQuaternion(q).add(position).y)
        }
      }
    }
    expect(turn).toBeGreaterThan(0.27)
    expect(pitch).toBeGreaterThan(0.025)
    expect(slip).toBeLessThan(1e-6)
    expect(clearance).toBeGreaterThan(-1e-6)
  },
)

it.each([1, 4, 8, 16])(
  'settles to neutral after a sprint without pivoting on a planted sole at %i ticks',
  (interval) => {
    const { animation, state, frame } = fixture()
    const p = state.players[0]
    const { left, right } = animation.rigs[0].feet
    let previous = [0, 0]
    let turn = 0
    for (let t = 0; t <= 480; t += interval) {
      p.position.x = (Math.min(t, 120) * 3) / HZ
      p.paddle.x = p.position.x + 0.35
      frame(t)
      turn = Math.max(turn, Math.abs(right.yaw))
      for (const [index, foot] of [left, right].entries()) {
        if (t > 360) expect(foot.yaw).toBeCloseTo(previous[index], 6)
        previous[index] = foot.yaw
      }
    }
    expect(turn).toBeGreaterThan(0.35)
    expect(left.yaw).toBeCloseTo(0.14, 1)
    expect(right.yaw).toBeCloseTo(-0.14, 1)
    expect(left.swing || right.swing).toBe(false)
  },
)
