import { pathToFileURL } from 'node:url'
import { Quaternion, Vector3 } from 'three'
import { expect, it } from 'vitest'
import type { PlayerRig } from '../../src/animation'
import { HZ, type Side } from '../../src/contracts'
import { fixture } from './fixture'
import { lateReturn } from './late'
import { attempt } from './sweep'

// Signed world-space turn in the player's own court frame. A positive
// angle puts the racket side behind the guide side on either end.
function turn(rig: PlayerRig, hips = false) {
  const right = hips ? rig.rightLeg.top : rig.rightArm.top
  const left = hips ? rig.leftLeg.top : rig.leftArm.top
  const axis = right.getWorldPosition(new Vector3()).sub(left.getWorldPosition(new Vector3()))
  if (rig.side) axis.negate()
  return Math.atan2(axis.z, axis.x)
}

function drive(side: Side, cadence: number, source: 'cue' | 'receive' | 'tap') {
  const { state, animation, frame } = fixture()
  const rig = animation.rigs[side]
  const player = state.players[side]
  const sign = side === 0 ? 1 : -1
  const strike = 96
  const samples = []
  if (source === 'cue') animation.cue(side, 'forehand', strike, 0)
  for (let tick = 0; tick <= strike * 2; tick++) {
    state.tick = tick
    const offset = tick - strike
    // An authored approach and rebound. The paddle event alone confirms
    // the receive. The fixed blade also isolates the body from IK corrections.
    state.ball.position = {
      x: player.paddle.x,
      y: player.paddle.y,
      z: player.paddle.z - sign * (0.026 + Math.abs(offset) * 6 / HZ),
    }
    state.ball.velocity.z = source === 'cue' ? 0 : sign * (offset < 0 ? 6 : -6)
    if (!offset) {
      animation.event!(
        { kind: 'paddle', side, tick, position: state.ball.position, speed: 6 },
        state,
      )
    }
    if (tick % cadence === 0) {
      frame(tick)
      const grip = new Vector3(0, -0.13, 0)
        .applyQuaternion(new Quaternion().copy(player.rotation))
        .add(player.paddle)
      const hand = rig.rightArm.end.getWorldPosition(new Vector3())
      samples.push({
        offset, hip: turn(rig, true), shoulder: turn(rig), error: hand.distanceTo(grip),
        stage: rig.motion.stage, shift: rig.motion.shift, step: rig.motion.forward,
      })
    }
    if (source === 'tap' && offset === -18) animation.input!(lateReturn(413), state)
  }
  animation.dispose!()
  return samples
}

it.each(['cue', 'receive', 'tap'] as const)(
  'leads a %s forehand with the hips and keeps the shoulders moving at the event',
  (source) => {
    for (const side of [0, 1] as const) {
      if (source === 'tap' && side === 1) continue
      const samples = drive(side, 1, source)
      const at = (t: number) => samples.find(s => s.offset === t)!
      const downswing = samples.filter(s => s.offset >= -12 && s.offset <= 12)
      const hips = downswing.find(s => s.hip <= 0)?.offset ?? Infinity
      const shoulders = downswing.find(s => s.shoulder <= 0)?.offset ?? Infinity
      expect(at(-24).shift).toBeGreaterThan(0.035)
      expect(hips).toBeLessThan(0)
      expect(shoulders - hips).toBeGreaterThanOrEqual(2)
      expect(shoulders - hips).toBeLessThanOrEqual(9)
      expect(Math.abs(shoulders)).toBeLessThanOrEqual(4)
      expect(at(0).stage).toBe('contact')
      expect(at(0).shift).toBeLessThan(0)
      expect(at(-1).shoulder - at(0).shoulder).toBeGreaterThan(0.01)
      expect(at(0).shoulder - at(1).shoulder).toBeGreaterThan(0.01)
      expect(at(30).shoulder).toBeLessThan(-0.3)
      expect(Math.max(...samples.map(s => s.error))).toBeLessThan(1e-6)
    }
  },
)

it.each([1, 4, 8, 16])('recovers from a prepared tap at a %i tick cadence', (cadence) => {
  const samples = drive(0, cadence, 'tap')
  const contact = samples.find(s => s.offset === 0)!
  expect(contact.stage).toBe('contact')
  expect(contact.hip).toBeLessThan(0)
  expect(Math.abs(contact.shoulder)).toBeLessThan(0.075)
  // docs/reference/calibration.md gives 420 ms as the shortest midpoint
  // spacing in one 25 Hz exchange. Require a free stance by 400 ms.
  const last = samples.at(-1)!
  expect(last.stage).toBe('ready')
  expect(last.step).toBe(0)
  expect(last.hip).toBeCloseTo(0, 6)
  expect(last.shoulder).toBeCloseTo(0, 6)
  expect(Math.max(...samples.map(s => s.error))).toBeLessThan(1e-6)
})

it('keeps a slow forehand approach ahead of the clock without inventing a hit', () => {
  const { animation, state, frame } = fixture()
  const { motion } = animation.rigs[0]
  const player = state.players[0]
  player.paddle.z = player.position.z - 0.28
  state.ball.position.x = 0.3
  state.ball.velocity.z = 1
  for (let tick = 0; tick <= 72; ++tick) {
    state.ball.position.z = player.paddle.z - (48 - tick) / HZ
    frame(tick)
    if (tick === 0) {
      expect(motion.impact).toBeCloseTo(48 - HZ * 0.04, 8)
    }
    if (tick < 48) expect(['anticipation', 'backswing']).toContain(motion.stage)
    else expect(motion.stage).toBe('ready')
  }
  expect(motion.forward).toBe(0)
  expect(motion.yaw).toBe(0)
  animation.dispose!()
})

// Exercise the same 160 production input traces as sweep.test.ts. These
// are rig quality bounds, not angles inferred from video. Include every
// rally forehand contact after service, including short and moving drives.
it.skipIf(process.env.ANIMATION_RELEASE !== '1')(
  'brings the shoulders through neutral around actual WASM forehand impacts',
  async () => {
    const { decode } = await import('../../src/app/engine')
    const url = pathToFileURL('dist/wasm/studio.mjs').href
    const { default: init } = await import(/* @vite-ignore */ url)
    const wasm = await init()
    const packet = (ptr: number) => decode(wasm.HEAPF64, ptr)
    const angles: number[][] = [[], []]
    for (const travel of [false, true]) {
      for (let seed = 0; seed < 80; seed++) {
        const { animation } = fixture()
        let { state } = packet(wasm._tt_reset(seed))
        animation.frame!(state, 0, 0)
        for (let tick = 1; tick <= 720; tick++) {
          const c = attempt(seed, tick, travel)
          animation.input!(c, state)
          const result = packet(
            wasm._tt_step(c.moveX, c.moveZ, c.aimX, c.aimZ, c.power, c.spin, +c.swing, +c.serve),
          )
          state = result.state
          for (const e of result.events) animation.event!(e, state)
          animation.frame!(state, 1 / HZ, 0)
          if (tick <= 155 || state.phase !== 'rally') continue
          for (const event of result.events) {
            const rig = animation.rigs[event.side]
            if (event.kind !== 'paddle' || rig.motion.stroke !== 'forehand') continue
            expect(rig.motion.stage).toBe('contact')
            expect(rig.gripError).toBeLessThan(1e-5)
            angles[event.side].push(Math.abs(turn(rig)) * 180 / Math.PI)
          }
        }
        animation.dispose!()
      }
    }
    for (const [side, values] of angles.entries()) {
      expect(values.length).toBeGreaterThan(10)
      values.sort((a, b) => a - b)
      const middle = Math.floor(values.length / 2)
      const median = (values[middle] + values[values.length - 1 - middle]) / 2
      console.info({ side, forehands: values.length, median, peak: values.at(-1) })
      expect(median).toBeLessThan(8)
    }
  },
  30000,
)
