import { it, expect } from 'vitest'
import { fixture } from './fixture'
import { lateReturn } from './late'

it.each([1, 4, 8])('keeps one outbound phase through a late event at %i tick cadence', (stride) => {
  const { state, animation, frame } = fixture()
  const motion = animation.rigs[0].motion
  for (const hit of [430, 438, 442, 445]) {
    frame(0)
    frame(412)
    animation.input!(lateReturn(413), state)
    const stages = new Set()
    for (let i = 413; i <= 600; i++) {
      state.tick = i
      if (i === hit)
        animation.event!(
          { kind: 'paddle', side: 0, position: state.players[0].paddle, speed: 8, tick: i },
          state,
        )
      if (i === hit || i % stride === 0) {
        frame(i)
        if (i < hit) expect(motion.stage).not.toBe('follow-through')
        if (i === hit) expect(motion.stage).toBe('contact')
        stages.add(motion.stage)
      }
    }
    expect(motion.impact).toBe(hit)
    expect([...stages].slice(-4)).toEqual(['contact', 'follow-through', 'recovery', 'ready'])
  }
})

it('finishes a missed swing and returns to neutral even without an event', () => {
  const { state, animation, frame } = fixture()
  frame(412)
  animation.input!(lateReturn(413), state)
  frame(450)
  expect(animation.rigs[0].motion.stage).toBe('follow-through')
  frame(600)
  expect(animation.rigs[0].motion.stage).toBe('ready')
  expect(animation.rigs[0].motion.yaw).toBe(0)
})

it.each([438, 442, 445])('retains the incoming angular velocity at hit %i', (hit) => {
  const { state, animation, frame } = fixture()
  const { motion } = animation.rigs[0]
  frame(412)
  animation.input!(lateReturn(413), state)
  frame(hit - 2)
  const first = motion.yaw
  frame(hit - 1)
  const before = motion.yaw
  state.tick = hit
  animation.event!(
    { kind: 'paddle', side: 0, tick: hit, position: state.players[0].paddle, speed: 8 },
    state,
  )
  frame(hit)
  const velocity = motion.yaw - before
  expect(velocity).toBeLessThan(-0.002)
  expect(Math.abs(velocity - (before - first))).toBeLessThan(0.003)
  const at = motion.yaw
  frame(hit + 1)
  expect(motion.yaw).toBeLessThan(at)
})

it.each([
  [0.85, 0.26, 'forehand'],
  [0.8, 0.82, 'forehand'],
  [0.42, -0.04, 'block'],
  [0.52, -0.72, 'chop'],
] as const)(
  'preserves the gesture of a short tap with power scale %f and spin %f',
  (scale, spin, expected) => {
    const { state, animation, frame } = fixture()
    frame(412)
    animation.input!({ ...lateReturn(413), power: 0.28 * scale, spin }, state)
    frame(436)
    expect(animation.rigs[0].motion.stroke).toBe(expected)
  },
)

it('ignores a second tap until the native return is free, including the last committed step', () => {
  const { state, animation, frame } = fixture()
  const { motion } = animation.rigs[0]
  frame(412)
  animation.input!(lateReturn(413), state)
  const repeat = lateReturn(430, true)
  for (let i = 413; i < 445; i++) {
    frame(i)
    animation.input!(repeat, state)
    expect(motion.impact).toBe(430)
    expect(motion.stroke).toBe('forehand')
  }
  frame(445)
  animation.input!(repeat, state)
  expect(motion.stroke).toBe('chop')
  expect(motion.impact).toBe(463)
  frame(0)
  animation.input!(lateReturn(413), state)
  expect(motion.impact).toBe(18)
})

it.each([
  [-0.32, 0, 1, 5, 'backhand'],
  [0.05, -3, 1, 5, 'backhand'],
  [-0.1, 4, 1, 5, 'forehand'],
  [-0.32, 0, -1, 5, 'forehand'],
  [-0.32, 0, 1, -5, 'forehand'],
] as const)('reads the incoming lane at x %f vx %f z %f vz %f', (x, vx, z, vz, shot) => {
  const { state, animation, frame } = fixture()
  state.ball.position = { x, y: 1, z }
  state.ball.velocity = { x: vx, y: 0, z: vz }
  frame(412)
  const snapshot = structuredClone(state)
  animation.input!(lateReturn(413), state)
  expect(state).toEqual(snapshot)
  expect(animation.rigs[0].motion.stroke).toBe(shot)
  // A later bounce or deviation must not cause the hips to change sides.
  state.ball.position.x = -x
  state.ball.velocity.x = -vx
  frame(424)
  expect(animation.rigs[0].motion.stroke).toBe(shot)
})

it('preloads the standing forehand without applying that reach again while running', () => {
  const { animation, state, frame } = fixture()
  const player = state.players[1]
  for (let tick = 0; tick <= 102; tick++) {
    if (tick === 55) for (const side of [0, 1] as const) animation.cue(side, 'forehand', 120, tick)
    player.position.x = tick / 80
    player.paddle.x = player.position.x - 0.31
    frame(tick)
  }
  const [standing, running] = animation.rigs
  expect(standing.hips.position.z).toBeLessThan(-0.04)
  expect(running.hips.position.z).toBeGreaterThan(0.04)
  expect(running.gripError).toBeLessThan(1e-5)
})

it.each([0, 1] as const)('keeps a missed forehand over the feet after the ball passes side %i', (side) => {
  const { animation, state, frame } = fixture()
  const sign = side ? -1 : 1
  const rig = animation.rigs[side]
  animation.cue(side, 'forehand', 76, 0)
  for (let t = 0; t <= 110; t++) {
    state.ball.position.z = sign * (1 + t / 40)
    if (t === 85) {
      state.phase = 'point'
      state.ball.position.z = 0
    }
    frame(t)
    if (t === 42) expect(rig.hips.position.z).toBeLessThan(0)
    if (t > 72) expect(rig.hips.position.z).toBeGreaterThan(0.04)
    expect(rig.gripError).toBeLessThan(1e-5)
  }
})
