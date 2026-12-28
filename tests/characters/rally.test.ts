import { execFileSync } from 'node:child_process'
import { it, expect } from 'vitest'
import { Scene } from 'three'
import { HZ, type StudioContext, type StudioModule } from '../../src/contracts'
import { createModule as animate } from '../../src/animation'
import { createModule } from '../../src/characters'
import { decode } from '../../src/app/engine'
import { elbowCrossings } from './flexion'
import { wristClearance } from './paddle-clearance'

// Use the same four service inputs as the camera and grip checks. Scan
// at presentation frequency including recovery after points.
import { cases } from './cases'
const stride = process.env.CHARACTER_HZ === '240' ? 1 : 4
it.runIf(process.env.QA_RELEASE === '1').each(cases)(
  'skin stays separated during $name replay',
  ({ name, seed, x, z, power, delay }) => {
    const inputs = Array.from({ length: 720 }, (_, n) => [
      0,
      0,
      x,
      z,
      power,
      0.1,
      Number(n % 80 === 66 + delay),
      Number(n === 0),
    ])
    const traces = execFileSync(process.execPath, ['tests/qa/packets.mjs'], {
      input: JSON.stringify([{ seed, inputs }]),
      encoding: 'utf8',
      maxBuffer: 8 * 1024 * 1024,
    })
    const packets = (JSON.parse(traces)[0] as number[][]).map((row) =>
      decode(new Float64Array(row)),
    )
    for (const width of [1280, 390]) {
      const scene = new Scene()
      const ctx = { scene } as StudioContext
      const characters = createModule(ctx)
      const modules: StudioModule[] = [animate(ctx), characters]
      for (const m of modules) m.resize?.(width, 720, 1)
      const wrists = characters.athletes.map(wristClearance)
      const checks = characters.athletes.flatMap((a) =>
        (['left', 'right'] as const).map((arm) =>
          elbowCrossings(a.meshes.skin, arm),
        ),
      )
      let samples = 0,
        peak = 0,
        fail = 0,
        worst = ''
      try {
        for (const { state, events } of packets) {
          if (state.tick) {
            const [moveX, moveZ, aimX, aimZ, power, spin, swing, serve] =
              inputs[state.tick - 1]
            for (const m of modules)
              m.input?.(
                {
                  moveX,
                  moveZ,
                  aimX,
                  aimZ,
                  power,
                  spin,
                  swing: !!swing,
                  serve: !!serve,
                },
                packets[state.tick - 1].state,
              )
          }
          for (const e of events) for (const m of modules) m.event?.(e, state)
          if (state.tick % stride) continue
          for (const m of modules) m.frame?.(state, stride / HZ, 0)
          scene.updateMatrixWorld(true)
          for (const [side, check] of wrists.entries()) {
            const issue = check()
            if (issue)
              throw Error(
                `${name} ${width} tick ${state.tick} side ${side} ${issue}`,
              )
          }
          for (const [index, check] of checks.entries()) {
            const n = check()
            samples++
            if (n) fail++
            if (n > peak) {
              peak = n
              worst = state.tick + '/' + index
            }
          }
        }
        console.info('arm audit', name, width, { samples, peak, fail, worst })
        expect(samples).toBe(4 * (720 / stride + 1))
        expect.soft(fail, name + ' ' + width + ' ' + worst).toBe(0)
      } finally {
        for (const m of modules) m.dispose?.()
      }
    }
  },
  60000,
)
