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

it('retains support through repeated lateral reversals', () => {
  const { animation, state, frame } = fixture()
  const p = state.players[0]
  let airborne = 0,
    maximum = 0
  for (let t = 0; t <= HZ * 5; t++) {
    p.position.x = 1.33 * Math.sin((3.2 * t) / HZ)
    p.paddle.x = p.position.x + 0.35
    frame(t)
    const { left, right } = animation.rigs[0].feet
    airborne = left.anchor.y > 0.084 && right.anchor.y > 0.084 ? airborne + 1 : 0
    maximum = Math.max(maximum, airborne)
  }
  expect(maximum).toBeLessThanOrEqual(15)
})

it('keeps the estimated landing fixed on repeated presentation of the same tick', () => {
  const { animation, state, frame } = fixture()
  const p = state.players[0]
  for (let tick = 0; tick <= 45; tick++) {
    p.position.x = (tick * tick) / 6000
    p.paddle.x = p.position.x + 0.35
    frame(tick)
    for (const foot of [animation.rigs[0].feet.left, animation.rigs[0].feet.right]) {
      const anchor = foot.anchor.clone(),
        goal = foot.goal.clone()
      frame(tick)
      expect(anchor.distanceTo(foot.anchor)).toBeLessThan(1e-8)
      expect(goal.distanceTo(foot.goal)).toBeLessThan(1e-8)
    }
  }
})

it.each([0, 1] as const)('mirrors the 16-tick receiver flight on side %i only', (side) => {
  const { animation, state, frame } = fixture()
  frame(0)
  state.tick = 10
  animation.event!(
    { tick: 10, kind: 'paddle', side: side ? 0 : 1, position: state.ball.position, speed: 7 },
    state,
  )
  const ankle = new Vector3()
  for (let i = 10; i <= 60; i++) {
    frame(i)
    const dt = Math.max(0, Math.min(16, i - 20)) / HZ
    for (const rig of animation.rigs) {
      const lift = rig.side === side ? 0.5 * 9.81 * dt * (16 / HZ - dt) : 0
      for (const leg of [rig.leftLeg, rig.rightLeg])
        expect(leg.end.getWorldPosition(ankle).y).toBeCloseTo(0.083 + lift, 6)
      expect(rig.gripError).toBeLessThan(1e-6)
    }
  }
})

it.each([-1, 1])(
  'rolls heel and toe with depth direction %i and keeps slow corrections close to the floor',
  (dir) => {
    const { animation, state, frame } = fixture()
    const p = state.players[0]
    let slow = 0,
      fast = 0,
      roll = 0
    for (let t = 0; t <= 360; t++) {
      p.position.z = 3 + (dir * (Math.min(t, 240) * 0.35 + Math.max(0, t - 240) * 2.4)) / HZ
      p.paddle.z = p.position.z - 0.4
      frame(t)
      for (const foot of [animation.rigs[0].feet.left, animation.rigs[0].feet.right]) {
        const lift = foot.anchor.y - 0.083
        if (t <= 240) slow = Math.max(slow, lift)
        if (t > 300 && foot.swing) {
          fast = Math.max(fast, lift)
          if (t / HZ - foot.start < foot.duration * 0.5) roll = Math.max(roll, dir * foot.pitch)
        }
      }
    }
    expect(slow).toBeGreaterThan(0.01)
    expect(slow).toBeLessThan(0.024)
    expect(fast).toBeGreaterThan(0.045)
    expect(roll).toBeGreaterThan(0.04)
  },
)

it('absorbs a command interrupting receiver compression without hopping or snapping upright', () => {
  const { animation, state, frame } = fixture()
  const rig = animation.rigs[0]
  let last = 0,
    peak = 0
  for (let i = 0; i <= 50; i++) {
    if (i === 5) {
      state.tick = i
      animation.event!(
        { tick: i, kind: 'paddle', position: state.ball.position, speed: 8, side: 1 },
        state,
      )
    }
    if (i === 14)
      animation.input!(
        { moveX: 0, moveZ: 0, power: 0.8, spin: 0.1, aimX: 0, aimZ: -0.1, swing: true, serve: false },
        state,
      )
    frame(i)
    if (i) peak = Math.max(peak, Math.abs(rig.hips.position.y - last))
    if (i === 13) expect(rig.feet.splitLoad).toBeGreaterThan(0.02)
    expect(rig.feet.splitLift).toBe(0)
    last = rig.hips.position.y
  }
  expect(peak).toBeLessThan(0.006)
  expect(rig.feet.splitLoad).toBe(0)
})
