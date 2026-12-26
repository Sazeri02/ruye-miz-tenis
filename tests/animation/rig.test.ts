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
