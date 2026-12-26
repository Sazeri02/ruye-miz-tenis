import { swing } from './trajectory'
import { it, expect } from 'vitest'
import { Vector3, Quaternion } from 'three'
import { HZ } from '../../src/contracts'
import { strokes, type Stroke } from '../../src/animation'
import { Limb } from '../../src/animation/limb'
import { fixture } from './fixture'

it('attaches two skeletons, tracks the grip on both ends without editing snapshots and disposes', () => {
  const { animation, state, scene, frame } = fixture()
  const initial = structuredClone(state)
  frame(0)
  expect(state).toEqual(initial)
  for (const rig of animation.rigs) {
    expect(rig.skeleton.bones).toHaveLength(17)
    const paddle = state.players[rig.side]
    const rotation = new Quaternion().copy(paddle.rotation)
    const expected = new Vector3(0, -0.13, 0).applyQuaternion(rotation).add(paddle.paddle)
    expect(rig.rightArm.end.getWorldPosition(new Vector3()).distanceTo(expected)).toBeLessThan(1e-6)
    expect(rig.rightArm.end.getWorldQuaternion(new Quaternion()).angleTo(rotation)).toBeLessThan(1e-6)
  }
  animation.dispose!()
  expect(scene.children).toHaveLength(0)
})

it.each(Object.keys(strokes) as Stroke[])(
  'runs %s from anticipation through recovery without stretching',
  (stroke) => {
    const { animation, frame } = fixture()
    const rig = animation.rigs[0]
    const stages = new Set<string>()
    animation.cue(0, stroke, HZ, 0)
    const a = new Vector3(),
      b = new Vector3(),
      c = new Vector3()
    let maxLengthError = 0,
      maxFloorError = 0
    for (let i = 0; i <= HZ * 2; i++) {
      frame(i)
      stages.add(rig.motion.stage)
      for (const chain of [rig.leftLeg, rig.rightLeg, rig.leftArm, rig.rightArm]) {
        chain.top.getWorldPosition(a)
        chain.middle.getWorldPosition(b)
        chain.end.getWorldPosition(c)
        maxLengthError = Math.max(
          maxLengthError,
          Math.abs(a.distanceTo(b) - chain.solve.upper),
          Math.abs(b.distanceTo(c) - chain.solve.lower),
        )
        if (chain === rig.leftLeg || chain === rig.rightLeg)
          maxFloorError = Math.max(maxFloorError, Math.abs(c.y - 0.083))
      }
    }
    expect([...stages]).toEqual([
      'ready',
      'anticipation',
      'backswing',
      'contact',
      'follow-through',
      'recovery',
    ])
    expect(maxLengthError).toBeLessThan(1e-6)
    expect(maxFloorError).toBeLessThan(1e-6)
    expect(rig.motion.yaw).toBe(0)
  },
)

it('reconciles predicted timing with a real impact and resets when replay jumps backward', () => {
  const { animation, state, frame } = fixture()
  animation.input!(
    { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, power: 0.8, spin: -0.8, swing: true, serve: false },
    state,
  )
  frame(41)
  const m = animation.rigs[0].motion
  expect(m.stroke).toBe('chop')
  const before = m.yaw
  animation.event!(
    { kind: 'paddle', tick: 41, position: state.players[0].paddle, side: 0, speed: 8 },
    state,
  )
  frame(41)
  expect(m.stage).toBe('contact')
  expect(m.yaw).toBeCloseTo(before)
  frame(0)
  expect(m.stage).toBe('ready')
})

it('handles folded, unreachable and collinear targets without invalid rotations', () => {
  const arm = new Limb(0.3, 0.325)
  const origin = new Vector3()
  for (const target of [origin, new Vector3(0, 0, -3), new Vector3(0, 0, -0.3)]) {
    arm.solve(origin, target, target)
    expect(arm.hinge.length()).toBeCloseTo(0.3, 9)
    expect(arm.end.distanceTo(arm.hinge)).toBeCloseTo(0.325, 9)
    expect(arm.proximal.length()).toBeCloseTo(1, 9)
    expect(arm.distal.length()).toBeCloseTo(1, 9)
  }
})

it('tracks six scripted moving paddle paths throughout the swing', () => {
  const { animation, state, frame } = fixture()
  const rig = animation.rigs[0]
  const errors: Record<string, number> = {}
  for (const stroke of Object.keys(strokes) as Stroke[]) {
    animation.cue(0, stroke, HZ, 0)
    errors[stroke] = 0
    for (let i = 0; i < 2 * HZ; i++) {
      swing(state.players[0], stroke, i)
      frame(i)
      errors[stroke] = Math.max(
        rig.gripError,
        errors[stroke],
        rig.rightArm.end.getWorldPosition(new Vector3()).distanceTo(rig.gripTarget),
      )
    }
  }
  expect(errors).toEqual(Object.fromEntries(Object.keys(strokes).map((k) => [k, expect.closeTo(0, 6)])))
})

it.each([1, 4, 8])('anchors support feet while travelling, sampling every %i ticks', (step) => {
  const { animation, state, frame } = fixture()
  let slide = 0,
    peak = 0,
    plants = 0,
    steps = 0
  const prev = [new Vector3(), new Vector3()]
  const rig = animation.rigs[0]
  const p = state.players[0]
  for (let i = 0; i <= 720; i += step) {
    const t = Math.min(i / HZ, 2)
    p.position.x = 0.68 * Math.sin(Math.PI * t)
    p.position.z = 2 + 0.18 * Math.sin(Math.PI * t * 2)
    p.paddle.x = p.position.x + 0.31
    p.paddle.z = p.position.z - 0.4
    frame(i)
    for (const [j, limb] of [rig.leftLeg, rig.rightLeg].entries()) {
      const at = limb.end.getWorldPosition(new Vector3())
      const lift = at.y - 0.083
      peak = Math.max(peak, lift)
      if (i && lift < 1e-6 && prev[j].y < 0.083001) {
        slide = Math.max(slide, prev[j].distanceTo(at))
        plants++
      }
      if (i && lift > 1e-6 && prev[j].y < 0.083001) steps++
      prev[j].copy(at)
    }
  }
  expect({ slide, peak, plants, steps }).toMatchObject({
    slide: expect.closeTo(0, 6),
    peak: expect.closeTo(0.048, 2),
  })
  expect(plants).toBeGreaterThan(350 / step)
  expect(steps).toBeGreaterThan(9)
  expect(rig.feet.left.swing || rig.feet.right.swing).toBe(false)
})

it.each([0, 1] as const)(
  'prepares side %i only for incoming play and stays out of contact until the engine event',
  (side) => {
    const { animation, state, frame } = fixture()
    const m = animation.rigs[side].motion
    const dir = side === 0 ? 1 : -1
    state.ball.velocity.z = dir * 9
    state.ball.position.x = -0.22 * dir
    const stages = new Set()
    for (let i = 0; i < 60; i++) {
      state.ball.position.z = state.players[side].paddle.z - (dir * 9 * (60 - i)) / HZ
      frame(i)
      stages.add(m.stage)
      expect(animation.rigs[side ? 0 : 1].motion.stage).toBe('ready')
    }
    expect([...stages]).toEqual(['ready', 'anticipation', 'backswing'])
    expect(m.stroke).toBe('backhand')
    const before = m.yaw
    expect(Math.abs(before)).toBeGreaterThan(0.08)
    state.tick = 60
    animation.event!(
      { kind: 'paddle', tick: 60, position: state.players[side].paddle, side, speed: 8 },
      state,
    )
    state.ball.velocity.z = -dir * 8
    frame(60)
    expect(m.yaw).toBeCloseTo(before)
    expect(m.stage).toBe('contact')
    frame(72)
    expect(m.stage).toBe('follow-through')
  },
)

it('releases a missed receive without inventing a strike or mutating the ball', () => {
  const { animation, state, frame } = fixture()
  const m = animation.rigs[0].motion
  state.ball.velocity.z = 10
  frame(0)
  state.ball.position.z = 1.05
  frame(24)
  expect(m.stage).toBe('backswing')
  const before = m.yaw
  state.ball.position.z = 1.59
  const ball = structuredClone(state.ball)
  frame(38)
  expect(m.stage).toBe('ready')
  expect(m.yaw).toBeCloseTo(before)
  frame(60)
  expect(m.yaw).toBeCloseTo(0)
  expect(state.ball).toEqual(ball)
})

it.each([0, 1] as const)(
  'presents the ball, then releases, clears and strikes for server %i',
  (side) => {
    const { animation, state, frame } = fixture()
    state.server = side
    state.phase = 'ready'
    const sign = side === 0 ? 1 : -1
    const position = { x: -0.16 * sign, y: 1.02, z: 1.62 * sign }
    state.ball.position = position
    const rig = animation.rigs[side]
    frame(0)
    const palm = rig.leftArm.end.getWorldPosition(new Vector3())
    expect(palm.y).toBeCloseTo(0.976, 6)
    expect(palm.x).toBeCloseTo(position.x, 6)
    expect(palm.z).toBeCloseTo(1.688 * sign, 6)
    state.phase = 'rally'
    state.tick = 1
    animation.event!({ kind: 'serve', tick: 1, side, position, speed: 2.2 }, state)
    frame(1)
    expect(rig.motion.stage).toBe('anticipation')
    expect(rig.leftArm.end.getWorldPosition(new Vector3()).distanceTo(palm)).toBeLessThan(1e-6)
    frame(68)
    expect(rig.motion.stage).toBe('backswing')
    expect(rig.leftArm.end.getWorldPosition(palm).distanceTo(position)).toBeGreaterThan(0.18)
    state.tick = 96
    animation.event!({ kind: 'paddle', tick: 96, side, position, speed: 8 }, state)
    frame(96)
    expect(rig.motion.stroke).toBe('serve')
    expect(rig.motion.stage).toBe('contact')
  },
)

it('does not reverse the load as a bounce slows the projected arrival', () => {
  const { state, animation, frame } = fixture()
  const motion = animation.rigs[0].motion
  state.ball.position.x = 0.15
  state.ball.velocity.z = 5.8
  for (let i = 0; i < 17; i++) {
    state.ball.position.z = 1.53 - (5.8 * (60 - i)) / HZ
    frame(i)
  }
  const before = motion.yaw
  state.ball.position.z += 4.55 / HZ
  state.ball.velocity.z = 4.55
  frame(17)
  expect(motion.yaw).toBeGreaterThan(before)
  expect(motion.yaw - before).toBeLessThan(0.03)
})

it.each([1, 4, 8])('eases gaze and palm into the next serve at intervals of %i ticks', (step) => {
  const { state, animation, frame } = fixture()
  const rig = animation.rigs[0]
  state.phase = 'point'
  state.ball.position = { x: 1, y: 0.02, z: 3 }
  frame(0)
  state.phase = 'ready'
  state.ball.position = { x: -0.16, y: 1.02, z: 1.62 }
  const gaze = new Quaternion(),
    palm = new Vector3()
  let maxTurn = 0,
    maxSpeed = 0
  for (let i = step; i <= 72; i += step) {
    rig.head.getWorldQuaternion(gaze)
    rig.leftArm.end.getWorldPosition(palm)
    frame(i)
    maxTurn = Math.max(
      maxTurn,
      (gaze.angleTo(rig.head.getWorldQuaternion(new Quaternion())) * HZ) / step,
    )
    maxSpeed = Math.max(
      maxSpeed,
      (palm.distanceTo(rig.leftArm.end.getWorldPosition(new Vector3())) * HZ) / step,
    )
  }
  expect(maxTurn).toBeLessThan(7.3)
  expect(maxSpeed).toBeLessThan(2)
  expect(palm.y).toBeCloseTo(0.976, 6)
})

it('prepares only the next server during a point pause before the ball reappears', () => {
  const { animation, state, frame } = fixture()
  state.server = 1
  state.phase = 'point'
  state.ball.position = { x: -1, y: 0.02, z: 3 }
  animation.event!({ kind: 'point', tick: 0, side: 0, position: state.ball.position, speed: 0 }, state)
  for (let i = 0; i < HZ; i++) frame(i)
  const hand = animation.rigs[1].leftArm.end
  const before = hand.getWorldPosition(new Vector3())
  expect(before.x).toBeCloseTo(0.16)
  expect(animation.rigs[0].leftArm.end.getWorldPosition(new Vector3()).x).toBeCloseTo(-0.3)
  state.phase = 'ready'
  state.ball.position = { x: 0.16, y: 1.02, z: -1.62 }
  frame(HZ)
  expect(hand.getWorldPosition(new Vector3()).distanceTo(before)).toBeLessThan(1e-6)
})

it.each([1, 4, 8, 16])(
  'maintains stance in repeated full-speed reversals sampled every %i ticks',
  (step) => {
    const { animation, state, frame } = fixture()
    const rig = animation.rigs[0]
    const p = state.players[0]
    let width = 1,
      minHip = 1,
      maxAnchorError = 0
    for (let i = 0; i <= 960; i += step) {
      p.position.x = 0.95 * Math.sin((3.74 * i) / HZ)
      p.paddle.x = p.position.x + 0.3
      frame(i)
      const left = rig.leftLeg.end.getWorldPosition(new Vector3())
      const right = rig.rightLeg.end.getWorldPosition(new Vector3())
      width = Math.min(width, right.x - left.x)
      minHip = Math.min(minHip, rig.hips.position.y)
      maxAnchorError = Math.max(
        maxAnchorError,
        left.distanceTo(rig.feet.left.anchor),
        right.distanceTo(rig.feet.right.anchor),
      )
    }
    expect(width).toBeGreaterThan(0.25)
    expect(minHip).toBeGreaterThan(0.71)
    expect(maxAnchorError).toBeLessThan(1e-6)
  },
)

it('mirrors movement lean, lowers the pelvis and recovers without translating the authoritative root', () => {
  const { animation, state, frame } = fixture()
  const a = animation.rigs[0],
    b = animation.rigs[1]
  let displacement = 0,
    minimum = 1,
    braking = 0
  for (let tick = 0; tick <= 360; tick++) {
    const x = 0.65 * (1 - Math.cos(Math.PI * Math.min(1, tick / 180)))
    for (const side of [0, 1] as const) {
      const p = state.players[side]
      p.position.x = side ? -x : x
      p.paddle.x = p.position.x + (side ? -0.35 : 0.35)
    }
    frame(tick)
    const chest = a.chest.getWorldPosition(new Vector3())
    const mirrored = b.chest.getWorldPosition(new Vector3())
    expect(chest.x).toBeCloseTo(-mirrored.x, 6)
    expect(a.root.position.x).toBe(x)
    displacement = Math.max(displacement, chest.x - x)
    minimum = Math.min(minimum, a.hips.position.y)
    if (tick > 115) braking = Math.min(braking, chest.x - x)
  }
  expect(displacement).toBeGreaterThan(0.05)
  expect(braking).toBeLessThan(-0.025)
  expect(minimum).toBeLessThan(0.785)
  expect(a.hips.position.y).toBeGreaterThan(0.81)
  expect(a.feet.drive).toBeCloseTo(0, 3)
})

it.each([0, 1] as const)(
  'weights a wide block on side %i without hand separation, planted drift or bone stretch',
  (side) => {
    const { animation, state, frame } = fixture()
    const p = state.players[side]
    const rig = animation.rigs[side]
    const sign = side ? -1 : 1
    p.paddle = { x: -0.53 * sign, y: 0.99, z: p.position.z - sign * 0.57 }
    animation.cue(side, 'block', 30, 0)
    let separation = 0,
      error = 0,
      clearance = Infinity
    for (let tick = 1; tick <= 90; tick++) {
      frame(tick)
      const palm = rig.rightArm.end.getWorldPosition(new Vector3())
      const off = rig.leftArm.end.getWorldPosition(new Vector3())
      separation = Math.max(separation, palm.distanceTo(rig.gripTarget))
      clearance = Math.min(clearance, palm.distanceTo(off))
      for (const [foot, leg] of [
        [rig.feet.left, rig.leftLeg],
        [rig.feet.right, rig.rightLeg],
      ] as const) {
        error = Math.max(error, foot.anchor.distanceTo(leg.end.getWorldPosition(new Vector3())))
      }
    }
    expect(separation).toBeLessThan(1e-6)
    expect(clearance).toBeGreaterThan(0.25)
    expect(error).toBeLessThan(1e-6)
    expect(rig.hips.position.x).toBeLessThan(-0.07)
    p.paddle.x = -2.5 * sign
    frame(91)
    expect(rig.gripError).toBeGreaterThan(1)
    expect(rig.rightArm.solve.hinge.distanceTo(rig.rightArm.start)).toBeCloseTo(
      rig.rightArm.solve.upper,
      8,
    )
  },
)

it.each(['x', 'z'] as const)('keeps elbow continuity across the bend pole along %s', (axis) => {
  const arm = new Limb(0.297, 0.342),
    root = new Vector3(),
    pole = new Vector3(0.63, -1, 0.48)
  const target = new Vector3(),
    previous = new Vector3()
  let peak = 0,
    residual = 0
  for (let i = -50; i <= 50; i++) {
    target.copy(pole).normalize().multiplyScalar(0.4)
    target[axis] += 0.001 * i
    residual = Math.max(residual, arm.solve(root, target, pole, 1 / HZ))
    if (i > -50) peak = Math.max(peak, arm.hinge.distanceTo(previous))
    previous.copy(arm.hinge)
    arm.solve(root, target, pole, 0)
    expect(arm.hinge.distanceTo(previous)).toBeLessThan(1e-9)
  }
  expect(peak).toBeLessThan(0.02)
  expect(residual).toBeLessThan(1e-9)
  arm.reset()
  arm.solve(root, target, pole, 0)
  const fresh = new Limb(0.297, 0.342)
  fresh.solve(root, target, pole, 0)
  expect(arm.hinge.distanceTo(fresh.hinge)).toBeLessThan(1e-9)
})

it('keeps the committed service when swing input arrives during the prescribed toss', () => {
  const { animation, state, frame } = fixture()
  const command = {
    moveX: 0,
    moveZ: 0,
    aimX: 0,
    aimZ: -0.5,
    power: 0.7,
    spin: 0.1,
    swing: true,
    serve: false,
  }
  state.tick = 1
  animation.event!({ kind: 'serve', tick: 1, side: 0, position: state.ball.position, speed: 2 }, state)
  const { motion } = animation.rigs[0]
  for (let tick = 1; tick <= 103; tick++) {
    frame(tick)
    animation.input!(command, state)
    expect(motion.stroke).toBe('serve')
    expect(motion.impact).toBe(96)
  }
  frame(104)
  animation.input!(command, state)
  expect(motion.stroke).toBe('forehand')
  expect(motion.impact).toBe(122)
  state.phase = 'point'
  frame(112)
  animation.input!(command, state)
  expect(motion.impact).toBe(122)
  frame(0)
  state.phase = 'rally'
  animation.input!(command, state)
  expect(motion.impact).toBe(18)
})

it('parallel-transports the forearm across vertical without changing either endpoint', () => {
  const limb = new Limb(0.3, 0.34)
  const origin = new Vector3()
  const bend = new Vector3(1, 0, 0)
  const previous = new Quaternion()
  for (let i = -20; i <= 20; i++) {
    const goal = new Vector3(0.3 + i / 1000, 0.34, 0.0002)
    limb.solve(origin, goal, bend)
    const elbow = new Vector3(0, -limb.upper, 0).applyQuaternion(limb.proximal)
    const hand = new Vector3(0, -limb.lower, 0).applyQuaternion(limb.distal).add(elbow)
    expect(elbow.distanceTo(limb.hinge)).toBeLessThan(1e-8)
    expect(hand.distanceTo(goal)).toBeLessThan(1e-8)
    if (i > -20) expect(previous.angleTo(limb.distal)).toBeLessThan(0.04)
    previous.copy(limb.distal)
  }
})
