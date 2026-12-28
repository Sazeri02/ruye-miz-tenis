import { PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three'
import { createModule as animation } from '../../src/animation'
import { loadEngine } from '../../src/app/engine'
import { matchBall } from '../../src/app/matchBall'
import { paddles } from '../../src/app/paddles'
import { createModule as arena } from '../../src/arena'
import { BroadcastRig } from '../../src/broadcast/camera'
import { createModule as characters } from '../../src/characters'
import { DT, TABLE, type Snapshot, type StudioModule, type Vec3 } from '../../src/contracts'
import { createModule as lighting } from '../../src/lighting'
import { createModule as materials } from '../../src/materials'
import { createModule as presenter } from '../../src/render'
import { fixture } from './fixture'

/** Reproduce the six-frame comparisons in docs/departments/16-visual-effects.md.
 * Keep a fixed contact camera so a change of angle cannot hide the release. */
export async function streakFrames(shot: 'drive' | 'impact') {
  const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  const camera = new PerspectiveCamera(25, 16 / 9, .04, 50)
  const scene = new Scene(), canvas = renderer.domElement
  const ctx = { renderer, camera, canvas, scene, root: document.body }
  const render = presenter(ctx, { tier: 'low' })
  render.resize(960, 540, 1)
  const library = materials(ctx, { quality: 'high' })
  const layers: StudioModule[] = [library, arena(ctx), matchBall(ctx, library), lighting(ctx)]
  if (shot === 'impact') layers.unshift(animation(ctx), characters(ctx), paddles(ctx))
  const { fx, state } = fixture(scene, camera, canvas)
  fx.resize!(960, 540, 1)
  const shutter = scene.getObjectByName('vfx.ballExposure')!
  const gl = renderer.getContext()
  const strip = document.createElement('canvas')
  strip.width = 6 * 112
  strip.height = 96
  const draw = strip.getContext('2d')!
  const frames: { tick: number, leading: number, trailing: number, total: number }[] = []

  function capture(pose: Snapshot, impact: Vec3) {
    const { position, velocity } = pose.ball
    new BroadcastRig(1, camera).frame({ shot: 'contact', impact, ball: position, relativeTime: 0 }, 16 / 9)
    for (const layer of layers) layer.frame?.(pose, DT, 0)
    fx.frame!(pose, DT, 0)
    const p = new Vector3().copy(position).applyMatrix4(camera.matrixWorldInverse)
    const radius = TABLE.ballRadius * canvas.height * .5 * camera.projectionMatrix.elements[5] / -p.z
    p.applyMatrix4(camera.projectionMatrix)
    const dir = new Vector3().copy(position).addScaledVector(new Vector3().copy(velocity), .001).project(camera).sub(p)
    const x = (1 + p.x) * canvas.width / 2, y = (1 + p.y) * canvas.height / 2
    const cx = Math.round(x), cy = Math.round(y)
    if (cx < 56 || cx > canvas.width - 56 || cy < 48 || cy > canvas.height - 48) throw Error('Cropped ball')
    function read(enabled: boolean) {
      shutter.visible = enabled
      render.present()
      const pixels = new Uint8Array(96 * 96 * 4)
      gl.readPixels(cx - 48, cy - 48, 96, 96, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
      return pixels
    }
    const active = shutter.visible
    const dry = read(false), lit = read(active)
    let leading = 0, trailing = 0
    for (let i = 0; i < dry.length; i += 4) {
      const dx = i / 4 % 96 - 47.5 + cx - x, dy = Math.floor(i / 384) - 47.5 + cy - y
      if (Math.hypot(dx, dy) < .7 * radius)
        for (let c = i; c < i + 3; ++c)
          if (Math.abs(lit[c] - dry[c]) > 1) throw Error('Shutter changed the ball core')
      const delta = Math.abs(lit[i] - dry[i])
      if (delta <= 1) continue
      if (dx * dir.x * canvas.width + dy * dir.y * canvas.height > 0) leading += delta
      else trailing += delta
    }
    draw.drawImage(canvas, cx - 56, canvas.height - cy - 48, 112, 96, 112 * frames.length, 0, 112, 96)
    frames.push({ tick: pose.tick, leading, trailing, total: leading + trailing })
  }

  try {
    if (shot === 'drive') {
      Object.assign(state.ball.position, { x: .12, y: 1.04, z: .65 })
      state.tick = 32
      for (const z of [5.2, 8.32, 9.6, 12, 17.33, 24]) {
        Object.assign(state.ball.velocity, { x: 0, y: 0, z })
        capture(state, state.ball.position)
      }
      if (frames.some((f, i) => f.total <= (frames[i - 1]?.total ?? 0))) throw Error(JSON.stringify(frames))
    } else {
      const engine = await loadEngine()
      let live = engine.reset(14)
      const command = { moveX: 0, moveZ: 0, aimX: 1, aimZ: 0, power: 0, spin: 1, swing: false, serve: true }
      const packets = Array.from({ length: 500 }, (_, i) => engine.step({ ...command, serve: i === 0 }))
      const hit = packets.flatMap(p => p.events).find(e => e.kind === 'paddle' && e.side === 1)
      if (!hit) throw Error('Missing return')
      for (const packet of packets) {
        command.serve = live.tick === 0
        fx.input!(command, live)
        live = packet.state
        for (const event of packet.events) fx.event!(event, live)
        if (live.tick >= hit.tick - 1) capture(live, hit.position)
        if (live.tick >= hit.tick + 4) break
      }
      const [, contact, departure, next] = frames
      if (frames.length !== 6 || contact.total || !departure.trailing ||
          departure.trailing >= departure.leading || departure.trailing >= next.trailing)
        throw Error(JSON.stringify(frames))
    }
    return { frames, png: strip.toDataURL().split(',')[1] }
  } finally {
    fx.dispose!()
    for (const layer of layers.reverse()) layer.dispose?.()
    render.dispose?.()
    renderer.dispose()
  }
}
