import { Scene, PerspectiveCamera, WebGLRenderer, Vector3 } from 'three'
import { createModule as createHUD } from '../../src/ui'
import { HZ } from '../../src/contracts'
import { loadEngine } from '../../src/app/engine'
import { calibration, fallbackLights } from '../../src/app/calibration'
import { matchBall } from '../../src/app/matchBall'
import { paddles } from '../../src/app/paddles'
import { createPointReplay, ReplayBuffer, BroadcastRig, createModule } from '../../src/broadcast'

const modules = import.meta.glob('../../src/{arena,lighting,characters,animation}/index.ts', { eager: true })

// Use a separate engine and render context so a scrub cannot advance live play.
export async function mount(root) {
  const engine = await loadEngine()
  const history = new ReplayBuffer(4 * HZ, structuredClone)
  history.record(0, engine.reset(0))
  let point, held
  const tape = []
  for (let step = 1; step <= 4 * HZ; ++step) {
    const { state, events } = engine.step({
      moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, power: 0.45, spin: 0, serve: step === 1, swing: false,
    })
    history.record(state.tick / HZ, state)
    tape.push(...events)
    point ??= events.find(event => event.kind === 'point')
    if (point && state.tick >= point.tick + 54) {
      held = state
      break
    }
  }
  if (!point) throw Error('Expected a native result event. Build the integrated engine before this check.')
  if (!held) throw Error('No held point after service')
  const clip = createPointReplay(history, tape, point)
  if (!clip) throw Error('No contiguous rally around the deciding stroke')
  history.clear()

  const camera = new PerspectiveCamera(36, innerWidth / innerHeight, 0.04, 120)
  const scene = new Scene()
  const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  renderer.setSize(innerWidth, innerHeight)
  const canvas = renderer.domElement
  root.replaceChildren(canvas)
  const ctx = { root, scene, camera, renderer, canvas }
  const layers = []
  const fallback = { arena: calibration, lighting: fallbackLights }
  for (const name of ['arena', 'lighting', 'animation', 'characters']) {
    const create = modules['../../src/' + name + '/index.ts']?.createModule ?? fallback[name]
    if (create) layers.push(create(ctx))
  }
  layers.push(matchBall(ctx), paddles(ctx))
  const hud = createHUD(ctx)
  hud.event(point, held)
  hud.frame(held, (held.tick - point.tick) / HZ, 0)
  const score = root.querySelector('.tt-board').getBoundingClientRect()
  const director = createModule(ctx)
  director.resize(innerWidth, innerHeight)
  director.event(point)
  // Prime the actual shared camera with a live court offset. A separate
  // replay director must reclaim the unshifted projection on its first cut.
  const live = new BroadcastRig(1, camera)
  live.frame({
    shot: 'wide', score: { top: 0.77, bottom: 0.95, right: 0.39 },
    subjects: clip.frame(0).state.players,
  }, camera.aspect)
  if (!camera.view?.enabled) throw Error('Missing live optical offset')
  return shot => {
    const elapsed = { reaction: -1, approach: 0, contact: clip.impactTime,
      follow: clip.duration - 1e-8, sideline: clip.duration }[shot]
    const state = director.selectFrame(held, { clip, elapsed, heldTick: held.tick })
    for (const layer of layers) layer.frame?.(state, 1 / 60, 0)
    director.frame(state)
    hud.frame(held, shot === 'approach' ? 1.4 : 0, 0)
    if (shot === 'contact' && camera.view?.enabled) throw Error('Live optical offset leaked into replay')
    renderer.render(scene, camera)
    const ball = new Vector3().copy(state.ball.position).project(camera)
    return {
      shot: director.shot, tick: state.tick, impact: clip.impactTick, finalHit: tape.filter(e => e.kind === 'paddle').at(-1).tick, held: held.tick,
      board: [score.top / innerHeight, score.bottom / innerHeight, score.right / innerWidth],
      ndc: ball.toArray(), triangles: renderer.info.render.triangles,
    }
  }
}
