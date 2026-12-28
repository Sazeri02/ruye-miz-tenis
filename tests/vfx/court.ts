import { TABLE } from '../../src/contracts'
import { PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three'
import { matchBall } from '../../src/app/matchBall'
import { createModule as materials } from '../../src/materials'
import { createModule as arena } from '../../src/arena'
import { createModule as lighting } from '../../src/lighting'
import { createModule as presenter } from '../../src/render'
import { BroadcastRig } from '../../src/broadcast/camera'
import { fixture } from './fixture'

// Compare the same lit scene twice per tick, varying only the shutter mesh.
export function courtSweep(capture?: (id: string, canvas: HTMLCanvasElement) => void) {
  const renderer = new WebGLRenderer({ antialias: true })
  const canvas = renderer.domElement
  const camera = new PerspectiveCamera(25, 16 / 9, .04, 50)
  const scene = new Scene()
  const ctx = { renderer, canvas, camera, scene, root: document.body }
  const render = presenter(ctx, { tier: 'low' })
  render.resize(640, 360, 1)
  const library = materials(ctx, { quality: 'high' })
  const court = arena(ctx), ball = matchBall(ctx, library), lights = lighting(ctx)
  const rig = new BroadcastRig(1, camera)
  const { fx, render: step, state, velocity, position } = fixture(scene, camera, canvas)
  for (const side of [0, 1] as const) {
    state.players[side] = { ...state.players[side], position: { x: 0, y: 0, z: side ? -1.9 : 1.9 } }
  }
  const shell = scene.getObjectByName('vfx.ballExposure')!
  const gl = renderer.getContext()
  const screen = new Vector3()
  const read = (active: boolean) => {
    shell.visible = active
    render.present()
    screen.copy(position).project(camera)
    const x = Math.round((screen.x + 1) * canvas.width / 2)
    const y = Math.round((screen.y + 1) * canvas.height / 2)
    const raw = new Uint8Array(48 * 48 * 4)
    gl.readPixels(x - 24, y - 24, 48, 48, gl.RGBA, gl.UNSIGNED_BYTE, raw)
    return raw
  }
  try {
    const totals: number[] = []
    let lost = 0
    for (let i = 0; i < 16; i++) {
      Object.assign(position, { x: .12, y: 1.04, z: .65 + .0009 * i })
      Object.assign(velocity, { x: 0, y: 0, z: 6 })
      rig.frame({ shot: 'sideline', ball: position }, 16 / 9)
      step(5 + 4 * i)
      for (const m of [library, court, ball, lights]) m.frame?.(state, 1 / 60, 0)
      const active = shell.visible
      const before = read(false), after = read(active)
      let total = 0
      for (let j = 0; j < after.length; j += 4) {
        const delta = after[j] - before[j]
        total += Math.abs(delta)
        if (delta < -1 && before[j] > 160) lost++
      }
      totals.push(total)
    }
    const min = Math.min(...totals), max = Math.max(...totals)
    if (!min || max > min * 3 || lost) throw Error(JSON.stringify({ totals, lost }))
    // Compare both presentation paths across the broadcast cut and a
    // resolution change. Low → high → low must restore direct rendering.
    const exposures = []
    Object.assign(position, { x: .12, y: 1.04, z: .65 })
    // Keep the existing oblique drive and add a faster straight shot at
    // the annotated counter-loop speed. These are diagnostic directions.
    for (const speed of [9.6, 17.33]) for (const scale of [1, .8]) {
      Object.assign(velocity, { x: 0, y: speed === 9.6 ? -1.3 : 0, z: speed })
      render.configure({ resolutionScale: scale })
      for (const shot of ['sideline', 'approach', 'contact'] as const) {
        new BroadcastRig(1, camera).frame({ shot, impact: position, ball: position, relativeTime: 0 }, 16 / 9)
        fx.reset()
        fx.resize!(640, 360, 1)
        step(69)
        for (const m of [library, court, ball, lights]) m.frame?.(state, 1 / 60, 0)
        const enabled = shell.visible
        const depth = -screen.copy(position).applyMatrix4(camera.matrixWorldInverse).z
        const radius = TABLE.ballRadius * canvas.height * camera.projectionMatrix.elements[5] * .5 / depth
        const rows = []
        for (const tier of ['low', 'high', 'low'] as const) {
          render.configure({ tier, shadows: false })
          const before = read(false), after = read(enabled)
          if (rows.length < 2) capture?.(`${speed === 9.6 ? '' : 'fast-'}${shot}-${scale}-${tier}`, canvas)
          const x = (screen.x + 1) * canvas.width / 2
          const y = (screen.y + 1) * canvas.height / 2
          let peak = 0, core = 0, variation = 0
          for (let j = 0; j < after.length; j += 4) {
            const delta = after[j] - before[j]
            peak = Math.max(peak, delta)
            if (Math.abs(delta) > 1) variation += Math.abs(delta)
            const dx = j / 4 % 48 - 23.5 + Math.round(x) - x
            const dy = Math.floor(j / 192) - 23.5 + Math.round(y) - y
            if (Math.hypot(dx, dy) < radius * .7)
              for (let c = j; c < j + 3; c++) core = Math.max(core, Math.abs(after[c] - before[c]))
          }
          rows.push({ hdr: render.stats().hdr, peak, core, variation })
        }
        const [direct, high, fallback] = rows
        if (rows.some(p => p.core > 1 || p.peak < 2 || p.peak > 1.5 * direct.peak)
            || high.variation < direct.variation * .65 || high.variation > direct.variation * 1.45
            || Math.abs(fallback.peak - direct.peak) > 1 || fallback.variation !== direct.variation)
          throw Error(JSON.stringify({ speed, shot, scale, rows }))
        exposures.push({ speed, shot, scale, rows })
      }
    }
    return { min, max, lost, exposures }
  } finally {
    for (const m of [fx, lights, ball, court, library, render]) m.dispose?.()
    renderer.dispose()
  }
}
