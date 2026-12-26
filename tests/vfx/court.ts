import { PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three'
import { matchBall } from '../../src/app/matchBall'
import { createModule as materials } from '../../src/materials'
import { createModule as arena } from '../../src/arena'
import { createModule as lighting } from '../../src/lighting'
import { createModule as presenter } from '../../src/render'
import { BroadcastRig } from '../../src/broadcast/camera'
import { fixture } from './fixture'

// Compare the same lit scene twice per tick, varying only the shutter mesh.
export function courtSweep() {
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
    return { min, max, lost }
  } finally {
    for (const m of [fx, lights, ball, court, library, render]) m.dispose?.()
    renderer.dispose()
  }
}
