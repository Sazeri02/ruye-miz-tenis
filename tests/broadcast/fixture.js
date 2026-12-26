import { Scene, PerspectiveCamera, WebGLRenderer, Vector3 } from 'three'
import { HZ } from '../../src/contracts'
import { loadEngine } from '../../src/app/engine'
import { calibration, fallbackLights } from '../../src/app/calibration'
import { matchBall } from '../../src/app/matchBall'
import { paddles } from '../../src/app/paddles'
import { createReplay, ReplayBuffer, BroadcastRig } from '../../src/broadcast'

const modules = import.meta.glob('../../src/{arena,lighting,characters,animation}/index.ts', { eager: true })

// Use a separate engine and render context so a scrub cannot advance live play.
export async function mount(root) {
  const engine = await loadEngine()
  const history = new ReplayBuffer(4 * HZ, structuredClone)
  history.record(0, engine.reset(0))
  let impact
  for (let step = 1; step <= 2 * HZ; ++step) {
    const { state, events } = engine.step({
      moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, power: 0.45, spin: 0, serve: step === 1, swing: false,
    })
    history.record(state.tick / HZ, state)
    impact ??= events.find(event => event.kind === 'paddle')
  }
  if (!impact) throw Error('Expected a native paddle event. Build the integrated engine before this check.')
  const clip = createReplay(history, impact)
  if (!clip) throw Error('No contiguous rally around the first serve')
  history.clear()

  const camera = new PerspectiveCamera(36, innerWidth / innerHeight, 0.04, 120)
  const rig = new BroadcastRig(1, camera)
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
  // Prime the actual shared camera with a live court offset. A separate
  // replay director must reclaim the unshifted projection on its first cut.
  const live = new BroadcastRig(1, camera)
  live.frame({
    shot: 'wide', score: { top: 0.77, bottom: 0.95, right: 0.39 },
    subjects: clip.frame(0).state.players,
  }, camera.aspect)
  if (!camera.view?.enabled) throw Error('Missing live optical offset')
  return shot => {
    const elapsed = { approach: 0, contact: clip.impactTime, follow: clip.duration }[shot]
    const sample = clip.frame(elapsed)
    for (const layer of layers) layer.frame?.(sample.state, 1 / 60, sample.mix)
    rig.frame(sample.cue, camera.aspect)
    if (camera.view?.enabled) throw Error('Live optical offset leaked into replay')
    renderer.render(scene, camera)
    const ball = new Vector3().copy(sample.ball).project(camera)
    return {
      shot: sample.cue.shot, tick: sample.state.tick, impact: impact.tick,
      ndc: ball.toArray(), triangles: renderer.info.render.triangles,
    }
  }
}
