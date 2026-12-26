import { it, expect } from 'vitest'
import { Vector3 } from 'three'
import { fixture } from './fixture'

it.each([0, 1] as const)(
  'clears a rising service ball without reaching above the toss, server %i',
  (side) => {
    const { animation, frame, state } = fixture()
    const direction = side ? -1 : 1
    const release = { x: -0.16 * direction, y: 1.02, z: 1.54 * direction }
    state.server = side
    state.phase = 'ready'
    state.ball.position = { ...release }
    frame(0)
    const rig = animation.rigs[side]
    const palm = new Vector3()
    state.phase = 'rally'
    state.tick = 30
    animation.event!({ tick: 30, kind: 'serve', side, position: release, speed: 2.2 }, state)
    for (let i = 30; i <= 84; i++) {
      // Authored parabolic comparison path, slightly below the drag-free arc.
      const t = (i - 30) / 240
      state.ball.position.y = release.y + 2.2 * t - 5.1 * t * t
      frame(i)
      rig.leftArm.end.getWorldPosition(palm)
      expect(state.ball.position.y - palm.y).toBeGreaterThan(0.015)
    }
    expect(palm.distanceTo(state.ball.position)).toBeGreaterThan(0.2)
  },
)

it.each([1, 4, 8])('keeps turning through an on-time serve at %i ticks per frame', (stride) => {
  const { animation, state, frame } = fixture()
  const { motion } = animation.rigs[0]
  state.tick = 1
  const hit = { side: 0, position: state.ball.position, speed: 3 } as const
  animation.event!({ ...hit, tick: 1, kind: 'serve' }, state)
  for (let i = 8; i < 96; i += stride) frame(i)
  const before = motion.yaw
  const pelvis = motion.pelvis
  state.tick = 96
  animation.event!({ ...hit, tick: 96, kind: 'paddle' }, state)
  frame(96)
  expect(motion.stage).toBe('contact')
  expect(before - motion.yaw).toBeGreaterThan(0.019 * stride)
  expect(pelvis - motion.pelvis).toBeGreaterThan(0.005 * stride)
})

it.each([0, 1] as const)('lets the guide arm fold after the service grip retracts, side %i', (side) => {
  const { animation, state, frame } = fixture()
  const rig = animation.rigs[side]
  const wrist = new Vector3()
  const previous = new Vector3()
  const paddle = state.players[side].paddle
  animation.cue(side, 'serve', 125, 30)
  const sign = side ? -1 : 1
  for (let tick = 95; tick <= 180; tick++) {
    paddle.x = sign * Math.min(0.31, -0.16 + Math.max(0, tick - 133) * 0.0118)
    frame(tick)
    rig.leftArm.end.getWorldPosition(wrist)
    if (tick > 125) expect(wrist.distanceTo(previous) * 240).toBeLessThan(2.25)
    previous.copy(wrist)
  }
  expect(sign * wrist.x).toBeGreaterThan(-0.28)
})

it('lifts the hand from rest without a hard stop at the top', () => {
  const { animation, frame, state } = fixture()
  const release = { x: -0.16, y: 1.02, z: 1.54 }
  state.phase = 'ready'
  state.ball.position = release
  frame(0)
  state.phase = 'rally'
  state.tick = 30
  animation.event!({ tick: 30, kind: 'serve', side: 0, position: release, speed: 2.2 }, state)
  const palm = animation.rigs[0].leftArm.end
  const point = new Vector3()
  let y = palm.getWorldPosition(point).y
  let velocity = 0
  for (let tick = 30; tick <= 64; tick++) {
    frame(tick)
    const next = palm.getWorldPosition(point).y
    const speed = (next - y) * 240
    expect(Math.abs(speed - velocity) * 240).toBeLessThan(65)
    y = next
    velocity = speed
  }
  expect(y).toBeGreaterThan(1.13)
})

it('builds trunk rotation during the rising toss and reaches full load before contact', () => {
  const { animation, frame } = fixture()
  const { chest, motion } = animation.rigs[0]
  frame(0)
  animation.cue(0, 'serve', 125, 30)
  const last = new Vector3()
  const current = new Vector3()
  for (let tick = 30; tick <= 90; tick++) {
    frame(tick)
    chest.getWorldPosition(current)
    if (tick > 30) expect(current.distanceTo(last) * 240).toBeLessThan(2)
    last.copy(current)
  }
  expect(motion.yaw).toBeGreaterThan(0.71)
})

it.each([0, 1] as const)('guides the free hand through the end of the lateral wind-up, side %i', (side) => {
  const { animation, frame, state } = fixture()
  const sign = side ? -1 : 1
  const position = { x: -0.16 * sign, y: 1.02, z: 1.54 * sign }
  state.tick = 30
  animation.event!({ tick: 30, kind: 'serve', side, position, speed: 2.2 }, state)
  const palm = animation.rigs[side].leftArm.end
  const point = new Vector3()
  let last = 0
  let velocity = 0
  for (let age = 0; age <= 75; age++) {
    state.players[side].paddle.x = sign * (0.31 - 0.47 * Math.min(1, age / 70))
    frame(30 + age)
    const x = palm.getWorldPosition(point).x
    const speed = (x - last) * 240
    if (age >= 65) expect(Math.abs(speed - velocity) * 240).toBeLessThan(120)
    last = x
    velocity = speed
  }
})

it.each([0, 1] as const)('keeps the racket forearm in front of the abdomen during service, side %i', (side) => {
  const { animation, state, frame } = fixture()
  const rig = animation.rigs[side]
  const sign = side ? -1 : 1
  const position = { x: -0.16 * sign, y: 1.02, z: 1.54 * sign }
  state.tick = 30
  animation.event!({ tick: 30, kind: 'serve', side, position, speed: 2.2 }, state)
  const p = state.players[side]
  p.position.z = 1.92 * sign
  const hip = new Vector3()
  const axis = new Vector3()
  const elbow = new Vector3()
  const wrist = new Vector3()
  const test = new Vector3()
  // A compact grip path through the service wind-up, in metres.
  for (let i = 0; i <= 80; i++) {
    const f = Math.min(1, i / 70)
    p.paddle.x = sign * (0.31 - 0.47 * f)
    p.paddle.y = 1 + 0.11 * f
    p.paddle.z = sign * (1.57 + 0.252 * f)
    frame(i + 30)
    if (i < 40) continue
    rig.hips.getWorldPosition(hip)
    rig.chest.getWorldPosition(axis).sub(hip).normalize()
    rig.rightArm.middle.getWorldPosition(elbow)
    rig.rightArm.end.getWorldPosition(wrist)
    for (let j = 0; j <= 10; j++) {
      test.lerpVectors(elbow, wrist, j / 10).sub(hip)
      test.addScaledVector(axis, -axis.dot(test))
      expect(test.length()).toBeGreaterThan(0.17)
    }
    expect(rig.gripError).toBeLessThan(1e-5)
  }
})
