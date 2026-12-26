import { pathToFileURL } from 'node:url'
import { expect, it } from 'vitest'
import { Quaternion, Scene, Vector3 } from 'three'
import { createModule } from '../../src/animation'
import { HZ, type StudioContext, type Snapshot, type StudioEvent } from '../../src/contracts'
import { attempt } from './sweep'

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
    expect(armGap).toBeGreaterThan(0.04)
    expect(fingerGap).toBeGreaterThan(0.03)
    expect(closest).toBeGreaterThan(0.145)
    expect(samples).toBeGreaterThan(1000)
    expect(worst, at).toBeLessThan(0.02)
    expect(drift).toBeLessThan(1e-6)
  },
  30000,
)
