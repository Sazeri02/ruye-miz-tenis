import { pathToFileURL } from 'node:url'
import { expect, it } from 'vitest'
import { Quaternion, Scene, Vector3 } from 'three'
import { createModule } from '../../src/animation'
import { HZ, type StudioContext, type Snapshot, type StudioEvent } from '../../src/contracts'
import { attempt } from './sweep'
import { lateReturn } from './late'
import { findLowReplay, lowReplay } from './lowReplay'
import { retreat, serveVariant } from './serve'

interface Engine {
  HEAPF64: Float64Array
  _tt_reset(seed: number): number
  _tt_step(...inputs: number[]): number
}
const bridge = import.meta.glob<{
  decode: (data: Float64Array, offset: number) => { state: Snapshot; events: StudioEvent[] }
}>('../../src/app/engine.ts')

it.skipIf(process.env.ANIMATION_RELEASE !== '1').each([false, true])(
  'keeps grip and ankle alignment in 80 release command traces, travel %s',
  async (travel) => {
    const { decode } = await bridge['../../src/app/engine.ts']()
    const url = pathToFileURL('dist/wasm/studio.mjs').href
    const { default: init } = await import(/* @vite-ignore */ url)
    const wasm: Engine = await init()
    const packet = (ptr: number) => decode(wasm.HEAPF64, ptr)
    let runningGap = Infinity, torsoGap = Infinity, sleeveGap = Infinity, bodyGap = Infinity
    const axis = new Vector3(), base = new Vector3(), arm = new Vector3()
    let worst = 0,
      drift = 0,
      samples = 0,
      closest = Infinity,
      armGap = Infinity,
      fingerGap = Infinity,
      at = ''
    const point = new Vector3(),
      target = new Vector3(),
      aim = new Vector3(),
      offset = new Vector3(),
      wrist = new Quaternion()
    // Bound the 75 × 79 mm elliptical half-axes with a round disk.
    // Sample the forearm and open fingers in blade-local space.
    const sample = new Vector3()
    function clearance(start: Vector3, end: Vector3) {
      let nearest = Infinity
      for (let i = 0; i <= 32; i++) {
        sample.lerpVectors(start, end, i / 32)
        const edge = Math.max(0, Math.hypot(sample.x, sample.y) - 0.079)
        nearest = Math.min(nearest, Math.hypot(edge, Math.max(0, Math.abs(sample.z) - 0.006)))
      }
      return nearest
    }
    for (let seed = 0; seed < 80; seed++) {
      const animation = createModule({ scene: new Scene() } as StudioContext)
      let { state } = packet(wasm._tt_reset(seed))
      animation.frame!(state, 0, 0)
      for (let tick = 1; tick <= 720; tick++) {
        const c = attempt(seed, tick, travel)
        animation.input!(c, state)
        const result = packet(
          wasm._tt_step(c.moveX, c.moveZ, c.aimX, c.aimZ, c.power, c.spin, +c.swing, +c.serve),
        )
        state = result.state
        for (const event of result.events) animation.event!(event, state)
        animation.frame!(state, 1 / HZ, 0)
        if (state.phase !== 'rally') continue
        for (const rig of animation.rigs) {
          samples++
          const palm = rig.leftArm.end.getWorldPosition(point)
          const head = rig.head.getWorldPosition(target)
          const fingers = aim.set(0, -0.15 * Math.cos(1.1), -0.15 * Math.sin(1.1))
          fingers.applyQuaternion(rig.leftArm.end.getWorldQuaternion(wrist))
          const f = Math.max(
            0,
            Math.min(1, fingers.dot(offset.subVectors(head, palm)) / fingers.lengthSq()),
          )
          closest = Math.min(closest, offset.copy(palm).addScaledVector(fingers, f).distanceTo(head))
          const player = state.players[rig.side]
          const blade = offset.copy(player.paddle)
          const inverse = wrist.copy(player.rotation).invert()
          palm.sub(blade).applyQuaternion(inverse)
          fingers.applyQuaternion(inverse).add(palm)
          const elbow = rig.leftArm.middle.getWorldPosition(target).sub(blade).applyQuaternion(inverse)
          // Distant limbs cannot enter the 40 mm exclusion zone.
          if (palm.lengthSq() < 0.5 ** 2) {
            armGap = Math.min(armGap, clearance(palm, elbow))
            fingerGap = Math.min(fingerGap, clearance(palm, fingers))
          }
          const running = travel && rig.side === 0 && rig.motion.stroke === 'forehand'
          // The forearm can intersect the abdomen while grip error is zero.
          // Also measure the upper sleeve, missed by the free-hand check.
          const returning = rig.side === 0 && tick > 155 && rig.motion.stroke !== 'serve'
          if (returning) {
            rig.leftArm.top.getWorldPosition(base).sub(blade).applyQuaternion(inverse)
            sleeveGap = Math.min(sleeveGap, clearance(elbow, base))
            rig.hips.getWorldPosition(base).sub(blade).applyQuaternion(inverse)
            rig.chest.getWorldPosition(axis).sub(blade).applyQuaternion(inverse)
            bodyGap = Math.min(bodyGap, clearance(base, axis))
          }
          if (running || returning) {
            // Compare against the finite segment from the hips to the
            // chest. Below the waistband the axis must stop at the hips.
            rig.hips.getWorldPosition(base)
            rig.chest.getWorldPosition(axis).sub(base)
            rig.rightArm.middle.getWorldPosition(arm)
            rig.rightArm.end.getWorldPosition(target)
            for (let j = 0; j <= 20; j++) {
              point.lerpVectors(arm, target, j / 20).sub(base)
              const t = Math.max(0, Math.min(1, point.dot(axis) / axis.lengthSq()))
              const distance = point.addScaledVector(axis, -t).length()
              if (running) runningGap = Math.min(runningGap, distance)
              if (returning) torsoGap = Math.min(torsoGap, distance)
            }
          }
          const gap = rig.rightArm.end.getWorldPosition(point).distanceTo(rig.gripTarget)
          if (gap > worst) at = 'seed ' + seed + ' tick ' + tick + ' side ' + rig.side
          worst = Math.max(worst, gap)
          for (const [leg, foot] of [
            [rig.leftLeg, rig.feet.left],
            [rig.rightLeg, rig.feet.right],
          ] as const) {
            target.copy(foot.anchor)
            target.y += rig.feet.splitLift
            drift = Math.max(drift, leg.end.getWorldPosition(point).distanceTo(target))
          }
        }
      }
      animation.dispose!()
    }
    console.log({ travel, samples, worst, at, drift, closest, armGap, fingerGap })
    if (travel) {
      console.info({ runningGap })
      expect(Number.isFinite(runningGap)).toBe(true)
      expect(runningGap).toBeGreaterThan(0.125)
    }
    console.info({ torsoGap, sleeveGap, bodyGap })
    expect(Number.isFinite(bodyGap)).toBe(true)
    expect(bodyGap).toBeGreaterThan(0.115)
    expect(Number.isFinite(torsoGap) && Number.isFinite(sleeveGap)).toBe(true)
    expect(torsoGap).toBeGreaterThan(0.125)
    expect(sleeveGap).toBeGreaterThan(0.085)
    expect(armGap).toBeGreaterThan(0.04)
    expect(fingerGap).toBeGreaterThan(0.03)
    expect(closest).toBeGreaterThan(0.145)
    expect(samples).toBeGreaterThan(1000)
    expect(worst, at).toBeLessThan(0.02)
    expect(drift).toBeLessThan(1e-6)
  },
  30000,
)

it.skipIf(process.env.ANIMATION_RELEASE !== '1').each([0, 50, 90])(
  'keeps the serving arm clear and trunk speed bounded across 81 prescribed services after %i approach ticks',
  async (approach) => {
    const { decode } = await bridge['../../src/app/engine.ts']()
    const url = pathToFileURL('dist/wasm/studio.mjs').href
    const { default: init } = await import(/* @vite-ignore */ url)
    const wasm: Engine = await init()
    const packet = (ptr: number) => decode(wasm.HEAPF64, ptr)
    const chest = new Vector3(), previous = new Vector3(), hip = new Vector3()
    const axis = new Vector3(), point = new Vector3(), elbow = new Vector3(), hand = new Vector3()
    const shoulder = new Vector3(), guide = new Vector3(), inverse = new Quaternion()
    const wrist = new Vector3(), lastWrist = new Vector3(), lastVelocity = new Vector3()
    let peakAcceleration = 0
    let sleeve = Infinity
    let minGap = Infinity, maxSpeed = 0, maxGrip = 0, contacts = 0
    for (let id = 0; id < 81; id++) {
      const animation = createModule({ scene: new Scene() } as StudioContext)
      const rig = animation.rigs[0]
      let { state } = packet(wasm._tt_reset(0))
      animation.frame!(state, 0, 0)
      // At the end line the native ball is much closer to the feet.
      // Replay the approach before applying the same 81 command trains.
      for (let i = 0; i < approach; i++) {
        state = packet(wasm._tt_step(0, -1, 0, 0, 0, 0, 0, 0)).state
        animation.frame!(state, 1 / HZ, 0)
      }
      let release = Infinity
      rig.chest.getWorldPosition(previous)
      // An overrun delays release. Sample through the latest contact
      // (release + 96) and 420 ms of recovery. Bound a missing event.
      for (let tick = 1; tick <= 330 && state.tick < release + 198; tick++) {
        const c = serveVariant(id, tick)
        animation.input!(c, state)
        const step = packet(wasm._tt_step(0, 0, c.aimX, c.aimZ, c.power, c.spin, 0, +c.serve))
        state = step.state
        for (const e of step.events) {
          if (e.kind === 'serve') release = e.tick
          if (e.kind === 'paddle' && e.side === 0) contacts++
          animation.event!(e, state)
        }
        animation.frame!(state, 1 / HZ, 0)
        if (state.tick < release) expect(rig.motion.stage).toBe('ready')
        rig.chest.getWorldPosition(chest)
        maxSpeed = Math.max(maxSpeed, chest.distanceTo(previous) * HZ)
        previous.copy(chest)
        rig.rightArm.end.getWorldPosition(hand)
        maxGrip = Math.max(maxGrip, hand.distanceTo(rig.gripTarget))
        rig.leftArm.end.getWorldPosition(wrist)
        if (state.tick > release) {
          point.subVectors(wrist, lastWrist).multiplyScalar(HZ)
          if (state.tick > release + 1)
            peakAcceleration = Math.max(peakAcceleration, point.distanceTo(lastVelocity) * HZ)
          lastVelocity.copy(point)
        }
        lastWrist.copy(wrist)
        const player = state.players[0]
        inverse.copy(player.rotation).invert()
        rig.leftArm.top.getWorldPosition(shoulder).sub(player.paddle).applyQuaternion(inverse)
        rig.leftArm.middle.getWorldPosition(guide).sub(player.paddle).applyQuaternion(inverse)
        for (let k = 0; k <= 30; k++) {
          point.lerpVectors(shoulder, guide, k / 30)
          const edge = Math.max(0, Math.hypot(point.x, point.y) - 0.079)
          sleeve = Math.min(sleeve, Math.hypot(edge, Math.max(0, Math.abs(point.z) - 0.006)))
        }
        rig.hips.getWorldPosition(hip)
        rig.rightArm.middle.getWorldPosition(elbow)
        axis.subVectors(chest, hip).normalize()
        for (let k = 0; k <= 40; k++) {
          point.lerpVectors(elbow, hand, k / 40).sub(hip)
          minGap = Math.min(minGap, point.addScaledVector(axis, -axis.dot(point)).length())
        }
      }
      expect(state.tick).toBe(release + 198)
      expect(rig.motion.stage).toBe('ready')
      animation.dispose!()
    }
    console.info({ approach, minGap, maxSpeed, maxGrip, contacts, sleeve, peakAcceleration })
    expect(peakAcceleration).toBeLessThan(65)
    expect(sleeve).toBeGreaterThan(0.085)
    expect(contacts).toBe(81)
    expect(maxGrip).toBeLessThan(1e-5)
    expect(maxSpeed).toBeLessThan(2)
    expect(minGap).toBeGreaterThan(0.16)
  },
)

it.skipIf(process.env.ANIMATION_RELEASE !== '1')(
  'braces for the diagonal retreat without a sudden head or chest jerk',
  async () => {
    const { decode } = await bridge['../../src/app/engine.ts']()
    const url = pathToFileURL('dist/wasm/studio.mjs').href
    const { default: init } = await import(/* @vite-ignore */ url)
    const wasm: Engine = await init()
    const packet = (ptr: number) => decode(wasm.HEAPF64, ptr)
    const animation = createModule({ scene: new Scene() } as StudioContext)
    const rig = animation.rigs[0]
    let { state } = packet(wasm._tt_reset(0))
    animation.frame!(state, 0, 0)
    const nodes = [rig.chest, rig.head, rig.leftLeg.end, rig.rightLeg.end].map((joint) => ({
      joint, point: joint.getWorldPosition(new Vector3()), speed: new Vector3(),
    }))
    const next = new Vector3(), velocity = new Vector3()
    let trunk = 0, drift = 0, peak = 0, plants = 0
    let hinge = Infinity
    for (let tick = 1; tick <= 500; tick++) {
      const c = retreat(tick)
      animation.input!(c, state)
      const step = packet(wasm._tt_step(c.moveX, c.moveZ, 0, 0, c.power, 0, 0, +c.serve))
      state = step.state
      for (const e of step.events) animation.event!(e, state)
      animation.frame!(state, 1 / HZ, 0)
      for (const [i, node] of nodes.entries()) {
        if (i === 0 && tick >= 220 && tick <= 330)
          hinge = Math.min(hinge, rig.root.position.z - rig.chest.getWorldPosition(next).z)
        node.joint.getWorldPosition(next)
        velocity.subVectors(next, node.point).multiplyScalar(HZ)
        if (tick > 145) {
          if (i < 2) trunk = Math.max(trunk, velocity.distanceTo(node.speed) * HZ)
          else {
            peak = Math.max(peak, velocity.length())
            if (next.y <= 0.083001 && node.point.y <= 0.083001) {
              plants++
              drift = Math.max(drift, next.distanceTo(node.point))
            }
          }
        }
        node.point.copy(next)
        node.speed.copy(velocity)
      }
    }
    console.info({ trunk, peak, drift, plants, hinge })
    expect(hinge).toBeGreaterThan(0.03)
    expect(state.players[0].position.x).toBeGreaterThan(1)
    expect(trunk).toBeLessThan(40)
    expect(peak).toBeLessThan(9)
    expect(plants).toBeGreaterThan(300)
    expect(drift).toBeLessThan(1e-5)
    animation.dispose!()
  },
)

it.skipIf(process.env.ANIMATION_RELEASE !== '1')(
  'anticipates the first forehand return before the blade accelerates',
  async () => {
    const { decode } = await bridge['../../src/app/engine.ts']()
    const url = pathToFileURL('dist/wasm/studio.mjs').href
    const { default: init } = await import(/* @vite-ignore */ url)
    const wasm: Engine = await init()
    const packet = (ptr: number) => decode(wasm.HEAPF64, ptr)
    const animation = createModule({ scene: new Scene() } as StudioContext)
    const rig = animation.rigs[0]
    let { state } = packet(wasm._tt_reset(0))
    animation.frame!(state, 0, 0)
    const last = new Vector3(), point = new Vector3()
    let peakLoad = 0, peakReturn = 0, grip = 0, hit = false
    for (let tick = 1; tick <= 540; tick++) {
      const c = lateReturn(tick)
      animation.input!(c, state)
      const step = packet(wasm._tt_step(0, 0, 0, 0, c.power, c.spin, +c.swing, +c.serve))
      state = step.state
      for (const e of step.events) {
        if (e.kind === 'paddle' && e.side === 0 && tick > 400) hit = true
        animation.event!(e, state)
      }
      animation.frame!(state, 1 / HZ, 0)
      rig.chest.getWorldPosition(point)
      const speed = point.distanceTo(last) * HZ
      if (tick >= 375 && tick < 435) peakLoad = Math.max(peakLoad, speed)
      if (tick >= 435) peakReturn = Math.max(peakReturn, speed)
      grip = Math.max(grip, rig.gripError)
      last.copy(point)
    }
    console.info({ peakLoad, peakReturn, grip })
    expect(hit).toBe(true)
    expect(peakLoad).toBeLessThan(2.5)
    expect(peakReturn).toBeLessThan(2.2)
    expect(grip).toBeLessThan(1e-5)
    expect(rig.motion.forward).toBe(0)
    animation.dispose!()
  },
)

it.skipIf(process.env.ANIMATION_RELEASE !== '1')(
  'folds the racket elbow clear of a low trailing blade on a missed return',
  async () => {
    const { decode } = await bridge['../../src/app/engine.ts']()
    const url = pathToFileURL('dist/wasm/studio.mjs').href
    const { default: init } = await import(/* @vite-ignore */ url)
    const wasm: Engine = await init()
    const packet = (ptr: number) => decode(wasm.HEAPF64, ptr)
    const animation = createModule({ scene: new Scene() } as StudioContext)
    const rig = animation.rigs[0]
    const replay = findLowReplay({
      reset: seed => packet(wasm._tt_reset(seed)).state,
      step: c => packet(wasm._tt_step(0, 0, c.aimX, c.aimZ, c.power, c.spin, +c.swing, +c.serve)),
    })
    let { state } = packet(wasm._tt_reset(replay.seed))
    animation.frame!(state, 0, 0)
    const wrist = new Vector3(), elbow = new Vector3(), point = new Vector3()
    const inverse = new Quaternion()
    let bladeGap = Infinity, grip = 0, low = Infinity
    for (let tick = 1; tick <= replay.tick + 15; tick++) {
      const c = lowReplay(tick, replay)
      animation.input!(c, state)
      const step = packet(wasm._tt_step(0, 0, c.aimX, c.aimZ, c.power, c.spin, +c.swing, +c.serve))
      state = step.state
      for (const e of step.events) animation.event!(e, state)
      animation.frame!(state, 1 / HZ, 0)
      if (tick < replay.tick - 13) continue
      if (tick === replay.tick) {
        expect(state.phase).toBe('rally')
        expect(state.players[0].paddle.y).toBeLessThan(0.78)
        expect(state.ball.position.z - state.players[0].position.z).toBeGreaterThan(0.7)
      }
      const player = state.players[0]
      rig.rightArm.end.getWorldPosition(wrist)
      rig.rightArm.middle.getWorldPosition(elbow)
      inverse.copy(player.rotation).invert()
      low = Math.min(low, wrist.y)
      grip = Math.max(grip, rig.gripError)
      // Centreline against a conservative blade proxy in local paddle space.
      for (let j = 0; j <= 40; j++) {
        point.lerpVectors(wrist, elbow, j / 40).sub(player.paddle).applyQuaternion(inverse)
        const radial = Math.max(0, Math.hypot(point.x, point.y) - 0.079)
        const axial = Math.max(0, Math.abs(point.z) - 0.006)
        bladeGap = Math.min(bladeGap, Math.hypot(radial, axial))
      }
    }
    console.info({ replay, bladeGap, low, grip })
    expect(low).toBeLessThan(0.65)
    expect(bladeGap).toBeGreaterThan(0.025)
    expect(grip).toBeLessThan(1e-5)
    animation.dispose!()
  },
)
