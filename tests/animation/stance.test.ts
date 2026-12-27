import { Vector3 } from 'three'
import { expect, it } from 'vitest'
import { HZ } from '../../src/contracts'
import { fixture } from './fixture'

const range = (values: number[]) => Math.max(...values) - Math.min(...values)

it.each(['ready', 'match'] as const)('breathes above planted hips at %s', (phase) => {
  const { state, animation, frame } = fixture()
  state.phase = phase
  state.ball.position = { x: -0.16, y: 1.02, z: 1.62 }
  const [near, far] = animation.rigs
  const hips = [], flexion = [], offset = [], hand = []
  const point = new Vector3()
  let drift = 0, grip = 0
  for (let tick = 0; tick < HZ * 4; tick += 4) {
    frame(tick)
    hips.push(near.hips.position.y)
    flexion.push(near.spine.rotation.x)
    offset.push(near.spine.rotation.x - far.spine.rotation.x)
    hand.push(far.leftArm.end.getWorldPosition(point).y)
    for (const rig of animation.rigs) {
      drift = Math.max(drift, rig.leftLeg.end.getWorldPosition(point).distanceTo(rig.feet.left.anchor))
      grip = Math.max(grip, rig.gripError)
    }
  }
  expect(range(hips)).toBeLessThan(1e-6)
  expect(range(flexion)).toBeGreaterThan(0.02)
  expect(range(flexion)).toBeLessThan(0.05)
  expect(range(offset)).toBeGreaterThan(0.01)
  expect(range(hand)).toBeGreaterThan(0.003)
  expect(range(hand)).toBeLessThan(0.015)
  expect(drift).toBeLessThan(1e-6)
  expect(grip).toBeLessThan(1e-6)
})

it.each([
  ['point', 'point', HZ],
  ['let', 'point', HZ],
  ['point', 'game', 2 * HZ],
  ['point', 'match', Infinity],
] as const)('times %s recovery from the award tick in %s', (kind, phase, pause) => {
  function play(stride: number) {
    const { state, animation, frame } = fixture()
    state.server = 1
    frame(0)
    const rig = animation.rigs[0]
    const samples = []
    for (let i = 1; i <= Math.min(2 * HZ, pause); i++) {
      state.tick = i
      if (i === 7) {
        state.phase = phase
        animation.event!({ tick: i, kind, side: 0, position: state.ball.position, speed: 0 }, state)
      }
      if (i % stride) continue
      frame(i)
      if (i % 16 === 0) samples.push(rig.hips.position.clone())
    }
    return samples
  }
  const poses = play(1)
  for (const stride of [4, 8, 16]) {
    const slow = play(stride)
    for (const [i, pose] of poses.entries()) expect(pose.distanceTo(slow[i])).toBeLessThan(1e-6)
  }
  expect(poses[0].y).toBeLessThan(0.82)
  expect(poses[4].y).toBeGreaterThan(0.85)
  expect(poses[4].x).toBeGreaterThan(0.02)
  if (phase === 'match') expect(poses.at(-1)!.y).toBeGreaterThan(0.85)
  else expect(poses.at(-1)!.y).toBeLessThan(0.82)
})

it.each([1, 4, 8, 16])('reaches straight from rest to service every %i ticks', (stride) => {
  const { state, animation, frame } = fixture()
  const rig = animation.rigs[0]
  frame(0)
  state.tick = 16
  state.phase = 'point'
  animation.event!({ tick: 16, kind: 'point', side: 1, position: state.ball.position, speed: 0 }, state)
  state.ball.position = { x: -0.16, y: 1.02, z: 1.62 }
  const goal = new Vector3(-0.16, 0.976, 1.688)
  const last = new Vector3()
  let distance = Infinity
  for (let i = stride; i <= HZ; i += stride) {
    if (i === HZ) state.phase = 'ready'
    frame(16 + i)
    const hand = rig.leftArm.end.getWorldPosition(new Vector3())
    if (i > 0.73 * HZ) {
      expect(hand.distanceTo(last) * HZ / stride).toBeLessThan(1.8)
      expect(hand.distanceTo(goal)).toBeLessThanOrEqual(distance + 1e-6)
      distance = hand.distanceTo(goal)
      expect(hand.y).toBeLessThanOrEqual(goal.y + 1e-6)
    }
    last.copy(hand)
  }
  expect(distance).toBeLessThan(1e-6)
})

it.each([0, 1] as const)('keeps receiver %i low through the toss without starting a stroke', (side) => {
  const { state, frame, animation } = fixture()
  const server = side ? 0 : 1
  state.phase = 'ready'
  state.server = server
  state.ball.position = { x: side ? -0.16 : 0.16, y: 1.02, z: side ? 1.62 : -1.62 }
  frame(0)
  const rig = animation.rigs[side]
  const other = animation.rigs[server]
  expect(other.hips.position.y - rig.hips.position.y).toBeGreaterThan(0.015)
  expect(other.spine.rotation.x - rig.spine.rotation.x).toBeGreaterThan(0.04)
  state.phase = 'rally'
  state.tick = 10
  animation.event!({ kind: 'serve', tick: 10, side: server, position: state.ball.position, speed: 2 }, state)
  for (let tick = 10; tick < 105; tick++) {
    frame(tick)
    expect(rig.hips.position.y).toBeLessThan(0.8)
    expect(rig.motion.stage).toBe('ready')
    expect(rig.feet.splitLift).toBe(0)
    expect(rig.gripError).toBeLessThan(1e-6)
  }
  frame(160)
  expect(rig.hips.position.y).toBeCloseTo(0.815, 5)
})

it.each([0, 1] as const)('braces side %i for a plausible return but never hops on a read', (side) => {
  const { state, frame, animation } = fixture()
  const sign = side ? -1 : 1
  const rig = animation.rigs[side]
  state.ball.velocity.z = -sign * 6
  for (const lane of [2, 0]) {
    state.ball.position.x = lane
    const start = lane ? 0 : 120
    for (let i = 0; i <= 100; i++) {
      state.ball.position.z = sign * (-1.53 + (48 - i) * 6 / HZ)
      frame(start + i)
      if (i === 47) {
        if (lane) expect(rig.hips.position.y).toBeCloseTo(0.815, 6)
        else expect(rig.hips.position.y).toBeLessThan(0.805)
      }
      expect(rig.motion.stage).toBe('ready')
      expect(rig.motion.impact).toBe(-Infinity)
      expect(rig.feet.splitLift).toBe(0)
      expect(rig.gripError).toBeLessThan(1e-6)
    }
    expect(rig.hips.position.y).toBeCloseTo(0.815, 6)
  }
})

it('extends into takeoff and yields at landing without shifting the event or the feet', () => {
  const { state, frame, animation } = fixture()
  const rig = animation.rigs[0]
  const hip: number[] = []
  // Include the entire split and settle, before the forehand starts.
  for (let i = 0; i <= 100; i++) {
    state.tick = i
    state.ball.velocity.z = i < 48 ? -6 : 6
    state.ball.position.z = -1.53 + Math.abs(48 - i) * 6 / HZ
    if (i === 48)
      animation.event!({ tick: i, kind: 'paddle', side: 1, position: state.ball.position, speed: 6 }, state)
    frame(i)
    if (i === 48) {
      expect(animation.rigs[1].motion.impact).toBe(i)
      expect(animation.rigs[1].motion.stage).toBe('contact')
    }
    hip.push(rig.hips.position.y)
    const t = Math.max(0, Math.min(16, i - 58)) / HZ
    expect(rig.feet.splitLift).toBeCloseTo(0.5 * 9.81 * t * (16 / HZ - t), 10)
    expect(rig.gripError).toBeLessThan(1e-6)
  }
  const speed = hip.slice(1).map((height, i) => (height - hip[i]) * HZ)
  expect(Math.max(...speed.map(Math.abs))).toBeLessThan(0.6)
  for (const tick of [58, 74]) expect(Math.abs(speed[tick] - speed[tick - 1])).toBeLessThan(0.23)
  expect(hip[76]).toBeLessThan(hip[74])
  expect(hip[100]).toBeCloseTo(0.815, 6)
})

it('samples interrupted compression from the command tick even between frames', () => {
  function interrupted(stride: number) {
    const { state, animation, frame } = fixture()
    frame(0)
    const rig = animation.rigs[0]
    state.tick = 3
    animation.event!({ tick: 3, kind: 'paddle', side: 1, position: state.ball.position, speed: 6 }, state)
    for (let i = 3; i < 11; i++) if (i % stride === 0) frame(i)
    rig.feet.plant(11, 56)
    frame(16)
    expect(rig.feet.splitLift).toBe(0)
    return rig.feet.splitLoad
  }
  expect(interrupted(1)).toBeGreaterThan(0.015)
  expect(interrupted(16)).toBeCloseTo(interrupted(1), 8)
})

it('does not reapply a stale read after cancelling a split from a loaded stance', () => {
  const { state, animation, frame } = fixture()
  const rig = animation.rigs[0]
  for (let i = 0; i <= 90; i++) {
    state.tick = i
    state.ball.velocity.z = i < 48 ? -6 : 6
    state.ball.position.z = -1.53 + Math.abs(48 - i) * 6 / HZ
    if (i === 48)
      animation.event!({ tick: i, kind: 'paddle', side: 1, position: state.ball.position, speed: 6 }, state)
    if (i === 49) rig.feet.plant(i, 56)
    frame(i)
    if (i === 47) expect(rig.feet.splitLoad).toBeGreaterThan(0.01)
    if (i >= 65) expect(rig.feet.splitLoad).toBe(0)
    expect(rig.feet.splitLift).toBe(0)
  }
})

it('keeps the server’s palm above the waist after a seek into reload', () => {
  const { state, animation, frame } = fixture()
  state.phase = 'point'
  state.tick = 1
  animation.event!({ tick: 1, kind: 'point', side: 0, position: state.ball.position, speed: 0 }, state)
  frame(206)
  const hand = animation.rigs[0].leftArm.end.getWorldPosition(new Vector3())
  expect(hand.y).toBeGreaterThan(0.85)
  expect(hand.y).toBeLessThanOrEqual(0.976001)
  expect(hand.x).toBeLessThan(-0.15)
})

it('holds fractional frames, then clears the toss and split on rewind', () => {
  const { state, animation, frame } = fixture()
  const rig = animation.rigs[0]
  state.phase = 'ready'
  state.server = 1
  frame(0)
  const pose = () => rig.skeleton.bones.flatMap(bone => bone.matrixWorld.elements)
  const start = pose()
  state.phase = 'rally'
  state.tick = 5
  animation.event!({ tick: 5, kind: 'serve', side: 1, position: state.ball.position, speed: 2 }, state)
  for (let tick = 5; tick < 100; tick++) frame(tick)
  state.tick = 100
  animation.event!({ tick: 100, kind: 'paddle', side: 1, position: state.ball.position, speed: 5 }, state)
  state.tick = 118
  const original = structuredClone(state)
  animation.frame!(state, 0, 0.375)
  const atApex = pose()
  const stance = () => [rig.feet.splitLoad, rig.feet.splitLift, rig.hips.position.y, rig.spine.rotation.x]
  const held = stance()
  expect(rig.feet.splitLift).toBeGreaterThan(0.005)
  for (let i = 0; i < 8; i++) animation.frame!(state, 0, 0.375)
  expect(state).toEqual(original)
  expect(stance()).toEqual(held)
  // The arm and leg IK normalizes quaternions on each presentation.
  const drift = pose().map((value, i) => Math.abs(value - atApex[i]))
  expect(Math.max(...drift)).toBeLessThan(1e-12)
  state.phase = 'ready'
  frame(0)
  expect(pose()).toEqual(start)
})

it('accepts a split immediately after rewinding from a sprint', () => {
  const { state, frame, animation } = fixture()
  const rig = animation.rigs[0]
  for (let i = 0; i <= 80; i++) {
    state.players[0].position.x = i / 80
    state.players[0].paddle.x = i / 80 + 0.35
    frame(i)
  }
  state.tick = 1
  animation.event!({ tick: 1, kind: 'paddle', side: 1, position: state.ball.position, speed: 5 }, state)
  frame(19)
  expect(rig.feet.splitLift).toBeGreaterThan(0.005)
  expect(rig.gripError).toBeLessThan(1e-6)
})
