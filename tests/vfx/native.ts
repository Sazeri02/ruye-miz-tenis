import { PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three'
import { createModule as animation } from '../../src/animation'
import { paddles } from '../../src/app/paddles'
import { createModule as characters } from '../../src/characters'
import { loadEngine } from '../../src/app/engine'
import { matchBall } from '../../src/app/matchBall'
import { createModule as arena } from '../../src/arena'
import { createModule as broadcast, createPointReplay, ReplayBuffer } from '../../src/broadcast'
import { HZ, TABLE, type Snapshot, type StudioEvent } from '../../src/contracts'
import { createModule as lighting } from '../../src/lighting'
import { createModule as materials } from '../../src/materials'
import { createModule as presenter } from '../../src/render'
import { createModule, selectReviewFrame } from '../../src/vfx'

/** A real completed point from a separate WASM instance. The running
 * application and its input, live score and review cursor stay untouched. */
export async function nativeReview() {
  const engine = await loadEngine()
  const renderer = new WebGLRenderer({ antialias: true })
  const camera = new PerspectiveCamera(25, 16 / 9, .04, 50)
  const scene = new Scene()
  const ctx = { renderer, camera, canvas: renderer.domElement, scene, root: document.createElement('div') }
  const render = presenter(ctx, { tier: 'low' })
  render.resize(640, 360, 1)
  const library = materials(ctx, { quality: 'high' })
  const court = arena(ctx), ball = matchBall(ctx, library), lights = lighting(ctx)
  const rigs = animation(ctx), athletes = characters(ctx), blades = paddles(ctx)
  const director = broadcast(ctx), fx = createModule(ctx)
  const shell = scene.getObjectByName('vfx.ballExposure')!
  const gl = renderer.getContext()
  const history = new ReplayBuffer<Snapshot>(4 * HZ, structuredClone)
  const events: StudioEvent[] = []
  const command = { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, power: 0, spin: 0, swing: false, serve: true }
  let live = engine.reset(0)
  try {
    let point: StudioEvent | undefined
    for (let i = 0; i < 12 * HZ && !point; ++i) {
      fx.input!(command, live)
      const packet = engine.step(command)
      command.serve = false
      live = packet.state
      history.record(live.tick / HZ, live)
      for (const e of packet.events) {
        events.push(e)
        fx.event!(e, live)
        if (e.kind === 'point') point = e
      }
    }
    const clip = point && createPointReplay(history, events, point)
    if (!clip) throw Error('No recorded point for the review probe')
    fx.frame!(live, 0, 0)
    const heldTick = live.tick
    const frames = []
    let frozen: Uint8Array | undefined
    for (const offset of [-.81, -.16, 0, .17, .77, 0, 0]) {
      const paused: boolean = frames.length >= 5
      const elapsed = Math.max(0, Math.min(clip.duration - 1e-6, clip.impactTime + offset))
      const pose = selectReviewFrame(director, fx, live, { clip, elapsed, heldTick }, paused)
      rigs.frame!(pose, 1 / 60, 0)
      athletes.frame!(pose, 1 / 60, 0)
      blades.frame!(pose, 1 / 60, 0)
      director.frame(pose)
      for (const m of [library, court, ball, lights, fx]) m.frame?.(pose, 1 / 60, 0)
      const position = new Vector3().copy(pose.ball.position).applyMatrix4(camera.matrixWorldInverse)
      const radius = TABLE.ballRadius * 180 * camera.projectionMatrix.elements[5] / -position.z
      position.applyMatrix4(camera.projectionMatrix)
      const x = Math.round(320 * (1 + position.x))
      const y = Math.round(180 * (1 + position.y))
      if (x < 24 || x > 616 || y < 24 || y > 336) throw Error('Review ball outside sample area')
      const read = (enabled: boolean) => {
        shell.visible = enabled
        render.present()
        const pixels = new Uint8Array(48 * 48 * 4)
        gl.readPixels(x - 24, y - 24, 48, 48, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
        return pixels
      }
      const active = shell.visible
      const dry = read(false), exposed = read(active)
      let changed = 0, peak = 0, core = 0
      for (let i = 0; i < dry.length; i += 4) {
        const delta = exposed[i] - dry[i]
        if (Math.abs(delta) > 1) ++changed
        // Exclude bright red rubber, skin and background signs. Restrict
        // the comparison to the inner 75% of the projected white sphere.
        const dx = x - 24 + i / 4 % 48 + .5 - 320 * (1 + position.x)
        const dy = y - 24 + Math.floor(i / 192) + .5 - 180 * (1 + position.y)
        if (Math.hypot(dx, dy) < .75 * radius && Math.min(dry[i], dry[i + 1], dry[i + 2]) > 150) {
          ++core
          for (let c = i; c < i + 3; c++) {
            if (exposed[c] < dry[c] - 1) throw Error('Review dimmed the lit ball')
          }
        }
        peak = Math.max(peak, delta)
      }
      frames.push({ tick: pose.tick, shot: director.shot, paused, core, changed, peak })
      if (!offset && (pose.tick !== clip.impactTick || core < Math.PI * radius ** 2 * .2 || active || changed)) throw Error(JSON.stringify(frames))
      if (paused) {
        if (frozen && frozen.some((v, i) => exposed[i] !== v)) throw Error('Moving held frame')
        frozen = exposed
      }
    }
    if (selectReviewFrame(director, fx, live) !== live) throw Error('Review retained the camera')
    director.frame(live)
    fx.frame!(live, 0, 0)
    if (shell.visible || live.tick !== heldTick) throw Error('Review modified the live point')
    return frames
  } finally {
    for (const m of [director, fx, blades, athletes, rigs, lights, ball, court, library, render]) m.dispose?.()
    renderer.dispose()
  }
}
