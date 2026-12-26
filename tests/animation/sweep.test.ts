import { pathToFileURL } from 'node:url'
import { expect, it } from 'vitest'
import { Scene, Vector3 } from 'three'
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

it.skipIf(process.env.ANIMATION_RELEASE !== '1')(
  'keeps grip and ankle alignment in 80 release command traces',
  async () => {
    const { decode } = await bridge['../../src/app/engine.ts']()
    const url = pathToFileURL('dist/wasm/studio.mjs').href
    const { default: init } = await import(/* @vite-ignore */ url)
    const wasm: Engine = await init()
    const packet = (ptr: number) => decode(wasm.HEAPF64, ptr)
    let worst = 0,
      drift = 0,
      samples = 0,
      at = ''
    const point = new Vector3(),
      target = new Vector3()
    for (let seed = 0; seed < 80; seed++) {
      const animation = createModule({ scene: new Scene() } as StudioContext)
      let { state } = packet(wasm._tt_reset(seed))
      animation.frame!(state, 0, 0)
      for (let tick = 1; tick <= 720; tick++) {
        const c = attempt(seed, tick)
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
    console.log({ samples, worst, at, drift })
    expect(samples).toBeGreaterThan(1000)
    expect(worst, at).toBeLessThan(0.02)
    expect(drift).toBeLessThan(1e-6)
  },
  30000,
)
