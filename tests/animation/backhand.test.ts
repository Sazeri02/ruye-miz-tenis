import { execFileSync } from 'node:child_process'
import { Vector3 } from 'three'
import { expect, it } from 'vitest'
import { Motion } from '../../src/animation/strokes'
import { decode } from '../../src/app/engine'
import { HZ } from '../../src/contracts'
import { fixture } from './fixture'
import { attempt } from './sweep'

it.each([12, 18, 22, 27, 33])('drives through a commanded backhand at step %i', (hit) => {
  const motion = new Motion()
  motion.cue('backhand', 18, 0, true)
  let load = 0, peak = 0, lastYaw = 0, lastPelvis = 0
  const stages = new Set<string>()
  for (let tick = 0; tick <= hit + HZ / 3; tick++) {
    if (tick === hit) motion.confirm('backhand', tick)
    motion.sample(tick)
    if (tick < hit) expect(motion.stage).not.toBe('follow-through')
    if (tick === hit) {
      expect(motion.stage).toBe('contact')
      expect(motion.impact).toBe(hit)
      expect(motion.pelvis).toBeGreaterThan(lastPelvis)
      expect(motion.yaw).toBeGreaterThan(lastYaw)
    }
    if (tick >= hit) stages.add(motion.stage)
    load = Math.min(load, motion.yaw)
    peak = Math.max(peak, Math.abs(motion.yaw - lastYaw) * HZ, Math.abs(motion.pelvis - lastPelvis) * HZ)
    lastYaw = motion.yaw
    lastPelvis = motion.pelvis
  }
  expect(load).toBeLessThan(-0.12)
  expect(peak).toBeLessThan(9)
  expect([...stages]).toEqual(['contact', 'follow-through', 'recovery', 'ready'])
  expect([motion.yaw, motion.pelvis, motion.shift, motion.compression, motion.elevation, motion.forward])
    .toEqual([0, 0, 0, 0, 0, 0])
})

it.each([33, 41, 55])('reverses a second backhand smoothly after %i ticks', (gap) => {
  const motion = new Motion()
  motion.cue('backhand', 18, 0, true)
  let peak = 0, load = 0
  for (let tick = 0; tick <= gap + 18; tick++) {
    const { yaw, pelvis } = motion
    if (tick === gap) motion.cue('backhand', tick + 18, tick, true)
    if (tick === 18 || tick === gap + 18) motion.confirm('backhand', tick)
    motion.sample(tick)
    if (tick < gap) continue
    load = Math.min(load, motion.yaw)
    peak = Math.max(peak, HZ * Math.abs(motion.yaw - yaw), HZ * Math.abs(motion.pelvis - pelvis))
    if (tick === gap + 18) {
      expect(motion.stage).toBe('contact')
      expect(motion.yaw).toBeGreaterThan(yaw)
    }
  }
  expect(load).toBeLessThan(-0.12)
  expect(peak).toBeLessThan(9)
})

it('continues an exactly cued backhand through the impact sample', () => {
  const motion = new Motion()
  motion.cue('backhand', 72, 0)
  motion.sample(70)
  const start = motion.yaw
  motion.sample(71)
  const before = motion.yaw
  motion.confirm('backhand', 72)
  motion.sample(72)
  expect(motion.stage).toBe('contact')
  expect(motion.yaw - before).toBeCloseTo(before - start, 3)
  expect(motion.yaw).toBeGreaterThan(before)
})

it.each([0, 1] as const)('unloads a cancelled backhand without a wrist snap on side %i', (side) => {
  const { animation, state, frame } = fixture()
  const { motion, rightArm } = animation.rigs[side]
  const direction = side ? -1 : 1
  const elbow = rightArm.solve.hinge.clone()
  const wrist = rightArm.end.quaternion.clone()
  let peakElbow = 0, peakWrist = 0
  for (let tick = 0; tick <= 80; tick++) {
    // Break off a predicted receive near peak load. Keep the blade fixed
    // so all measured wrist rotation comes from the arm returning to ready.
    state.ball.position.x = -0.24 * direction
    state.ball.position.z = state.players[side].paddle.z - direction * 8 * (72 - tick) / HZ
    state.ball.velocity.z = direction * (tick < 54 ? 8 : -8)
    frame(tick)
    if (tick === 53) {
      expect(motion.stroke).toBe('backhand')
      expect(motion.yaw).toBeLessThan(-0.25)
    }
    if (tick >= 54) {
      expect(motion.stage).toBe('ready')
      peakElbow = Math.max(peakElbow, elbow.distanceTo(rightArm.solve.hinge) * HZ)
      peakWrist = Math.max(peakWrist, wrist.angleTo(rightArm.end.quaternion) * HZ)
    }
    elbow.copy(rightArm.solve.hinge)
    wrist.copy(rightArm.end.quaternion)
  }
  expect(peakElbow).toBeLessThan(1.1)
  expect(peakWrist).toBeLessThan(4)
  expect(motion.yaw).toBe(0)
  animation.dispose!()
})

it('continues a held receive across two adjacent paddle events', () => {
  const { animation, state, frame } = fixture()
  const { motion } = animation.rigs[1]
  state.ball.velocity.z = -8
  state.ball.position.x = 0.24
  let peak = 0
  for (let tick = 0; tick <= 146; tick++) {
    const before = motion.yaw
    state.tick = tick
    if (tick < 72) state.ball.position.z = state.players[1].paddle.z + 8 * (72 - tick) / HZ
    if (tick === 72 || tick === 73) {
      state.ball.velocity.z = 8
      animation.event!({ side: 1, kind: 'paddle', position: state.players[1].paddle, speed: 8, tick }, state)
    }
    frame(tick)
    if (tick < 72) expect(motion.stage).not.toBe('contact')
    if (tick === 72 || tick === 73) {
      expect(motion.stroke).toBe('backhand')
      expect(motion.stage).toBe('contact')
      expect(motion.impact).toBe(tick)
    }
    if (tick === 73) expect(motion.yaw).toBeGreaterThan(before)
    if (tick > 72) peak = Math.max(peak, Math.abs(motion.yaw - before) * HZ)
  }
  expect(peak).toBeLessThan(5)
  expect(motion.stage).toBe('ready')
  expect(motion.forward).toBe(0)
  animation.dispose!()
})

it('keeps the committed return window on a missed backhand, then recovers and rewinds', () => {
  const motion = new Motion()
  motion.cue('backhand', 18, 0, true)
  motion.sample(18)
  expect(motion.stage).toBe('backswing')
  motion.sample(33)
  expect(motion.stage).toBe('contact')
  motion.sample(34)
  expect(motion.stage).toBe('follow-through')
  motion.sample(56)
  expect(motion.stage).toBe('recovery')
  motion.sample(90)
  expect(motion.stage).toBe('ready')
  expect(motion.forward).toBe(0)
  motion.reset()
  motion.sample(18)
  expect(motion.stage).toBe('ready')
  expect(motion.yaw).toBe(0)
})

// Use the inspector's native command trains, independent of the authored
// animation envelopes. Align samples to the actual first return on each end.
it.runIf(process.env.ANIMATION_RELEASE === '1').each([
  { seed: 1, side: 0 },
  { seed: 4, side: 1 },
] as const)('keeps the elbow bent through a compact WASM backhand on side $side', ({ seed, side }) => {
  const inputs = Array.from({ length: 600 }, (_, i) => {
    const c = attempt(seed, i + 1)
    return [c.moveX, c.moveZ, c.aimX, c.aimZ, c.power, c.spin, +c.swing, +c.serve]
  })
  const packets = execFileSync(process.execPath, ['tests/qa/packets.mjs'], {
    input: JSON.stringify([{ seed, inputs }]), encoding: 'utf8',
  })
  const frames = (JSON.parse(packets)[0] as number[][]).map(row => decode(new Float64Array(row)))
  const hit = frames.findIndex(({ state, events }) =>
    state.tick > 160 && events.some(e => e.side === side && e.kind === 'paddle'),
  )
  expect(hit).toBeGreaterThan(160)
  // Inspect the first 100 ms after impact and the next 133 ms, before
  // the near player's next command can replace the recovering stroke.
  const follow = hit + 24
  const recovery = hit + 56
  expect(recovery).toBeLessThan(frames.length)

  for (const stride of [1, 4, 8]) {
    const { animation, state, frame } = fixture()
    const rig = animation.rigs[side]
    const { solve, start, end } = rig.rightArm
    const previous = new Vector3(), wrist = end.quaternion.clone()
    const upper = new Vector3(), lower = new Vector3()
    let angle = 0, speed = 0, travel = 0, grip = 0
    let returnAngle = 0, returnSpeed = 0
    for (let tick = 0; tick <= recovery; tick++) {
      if (tick) animation.input!(attempt(seed, tick), state)
      Object.assign(state, frames[tick].state)
      for (const e of frames[tick].events) animation.event!(e, state)
      if ((tick - hit) % stride) continue
      frame(tick)
      if (tick === hit) {
        expect(rig.motion.stroke).toBe('backhand')
        expect(rig.motion.stage).toBe('contact')
      }
      if (tick > hit) {
        upper.subVectors(start, solve.hinge)
        lower.subVectors(solve.end, solve.hinge)
        const bend = upper.angleTo(lower) * 180 / Math.PI
        const velocity = previous.distanceTo(solve.hinge) * HZ / stride
        if (tick <= follow) {
          angle = Math.max(angle, bend)
          speed = Math.max(speed, velocity)
          travel += wrist.angleTo(end.quaternion)
        } else {
          returnAngle = Math.max(returnAngle, bend)
          returnSpeed = Math.max(returnSpeed, velocity)
        }
      }
      grip = Math.max(grip, rig.gripError)
      previous.copy(solve.hinge)
      wrist.copy(end.quaternion)
    }
    console.info({ seed, side, hit, stride, angle, speed, travel, returnAngle, returnSpeed, grip })
    expect(rig.motion.stage).toBe('recovery')
    expect(returnAngle).toBeLessThan(135)
    expect(returnSpeed).toBeLessThan(3)
    expect(angle).toBeLessThan(145)
    expect(speed).toBeLessThan(4)
    expect(travel).toBeGreaterThan(0.4)
    expect(travel).toBeLessThan(0.8)
    expect(grip).toBeLessThan(1e-6)
    animation.dispose!()
  }
})
