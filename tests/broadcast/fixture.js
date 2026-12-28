import { Scene, PerspectiveCamera, WebGLRenderer, Raycaster, Vector3 } from 'three'
import { createModule as createHUD } from '../../src/ui'
import { createLoop } from '../../src/app/loop'
import { HZ, TABLE } from '../../src/contracts'
import { decode, loadEngine } from '../../src/app/engine'
import { calibration, fallbackLights } from '../../src/app/calibration'
import { matchBall } from '../../src/app/matchBall'
import { paddles } from '../../src/app/paddles'
import { createReviewReplay, BroadcastRig, createModule } from '../../src/broadcast'

const modules = import.meta.glob('../../src/{arena,lighting,characters,animation}/index.ts', { eager: true })

// Use a separate engine and render context so a scrub cannot advance live play.
export async function mount(root, mode = 'routine') {
  const engine = await loadEngine()
  // Run the normal app binding as an independent control while the review
  // cursor is tested on a second instance of the same native binary.
  const url = new URL(import.meta.env.BASE_URL + 'wasm/studio.mjs', document.baseURI)
  const { default: init } = await import(/* @vite-ignore */ url.href)
  const wasm = await init()
  wasm._tt_reset(0)
  engine.reset(0)
  const stepNative = c => decode(wasm.HEAPF64,
    wasm._tt_step(c.moveX, c.moveZ, c.aimX, c.aimZ, c.power, c.spin, +c.swing, +c.serve))
  const idle = { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, power: 0.45, spin: 0, swing: false, serve: false }
  let point, held
  const tape = []
  let peak = 0
  for (let step = 1; step <= 4 * HZ; ++step) {
    const command = { ...idle, serve: step === 1 }
    strike(command, step, mode)
    const { state, events } = engine.step(command)
    stepNative(command)
    tape.push(...events)
    if (state.phase === 'rally') peak = Math.max(peak, state.ball.position.y)
    point ??= events.find(event => event.kind === 'point')
    if (point && state.tick >= point.tick + 54) {
      held = state
      break
    }
  }
  if (!point) throw Error('Expected a native result event. Build the integrated engine before this check.')
  if (!held) throw Error('No held point after service')
  let reads = 0
  const clip = createReviewReplay((tick, alpha) => {
    const ptr = wasm._tt_engine_replay(tick, alpha)
    reads++
    return ptr ? decode(wasm.HEAPF64, ptr) : undefined
  }, 0, point)
  if (!clip) throw Error('No contiguous native rally around the deciding stroke')
  // Detect a changed engine trajectory or stale fixture before crediting
  // coverage for the wrong point. Measure the pinned, pre-decision pose.
  const { x, z } = clip.frame(clip.duration).state.ball.position
  const scenario = Math.abs(x) > 2 ? 'wide' : peak > 2.3 && Math.abs(z) > 3.7 ? 'high' : 'routine'
  if (scenario !== mode) throw Error(`Expected ${mode}, saw ${scenario} at x=${x}, z=${z}, peak=${peak}`)
  if (reads !== point.tick + 1) throw Error('Unexpected review window')
  if (JSON.stringify(stepNative(idle)) !== JSON.stringify(engine.step(idle))) {
    throw Error('Review changed the next live packet')
  }

  const { scene, camera, renderer, layers, hud, director } = court(root)
  hud.event(point, held)
  hud.frame(held, (held.tick - point.tick) / HZ, 0)
  const score = root.querySelector('.tt-board').getBoundingClientRect()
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
  return (shot, draw = true) => {
    const elapsed = typeof shot === 'number' ? shot : { reaction: -1, approach: 0, contact: clip.impactTime,
      departure: clip.impactTime + 0.66, follow: clip.duration - 1e-8, sideline: clip.duration }[shot]
    const state = director.selectFrame(held, { clip, elapsed, heldTick: held.tick })
    for (const layer of layers) layer.frame?.(state, 1 / 60, 0)
    director.frame(state)
    hud.frame(held, shot === 'approach' ? 1.4 : 0, 0)
    if (shot === 'contact' && camera.view?.enabled) throw Error('Live optical offset leaked into replay')
    if (draw) renderer.render(scene, camera)
    else scene.updateMatrixWorld(true)
    const direction = new Vector3().copy(state.ball.position).sub(camera.position)
    const ray = new Raycaster(camera.position, direction.clone().normalize(), 0, direction.length() - 0.02)
    const hiddenBy = [0, 1].filter(i => {
      const actor = scene.getObjectByName('athlete-' + i)
      if (!actor) throw Error('Expected both integrated athletes')
      actor.traverse(node => { if (node.isSkinnedMesh) node.computeBoundingSphere() })
      return ray.intersectObject(actor, true).length > 0
    })
    const ball = new Vector3().copy(state.ball.position).project(camera)
    return {
      height: state.ball.position.y, duration: clip.duration, shot: director.shot, fov: camera.fov, hiddenBy, reads, point: point.tick, last: clip.frame(clip.duration).state.tick, tick: state.tick, impact: clip.impactTick, finalHit: tape.filter(e => e.kind === 'paddle').at(-1).tick, held: held.tick,
      board: [score.top / innerHeight, score.bottom / innerHeight, score.right / innerWidth],
      ndc: ball.toArray(), triangles: renderer.info.render.triangles,
    }
  }
}

function court(root) {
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
  return { camera, renderer, scene, layers, hud, director: createModule(ctx) }
}

// Exercise native paddle responses through controls. No pose injection.
function strike(command, step, mode) {
  if (mode === 'high' && step === 409) Object.assign(command, { swing: true, power: 0.55, spin: -0.6, aimZ: 0.8 })
  if (mode === 'wide' && step === 405) Object.assign(command, { swing: true, power: 0.55, spin: -0.6, aimZ: -0.75 })
}

// Find sample times from a separate native run. Physics refinements can change
// the winning side, contact tick and time to the next ready pose.
async function trace(mode) {
  const engine = await loadEngine()
  engine.reset(0)
  let height = 0
  let apex = 0
  let point = 0
  let finish
  let lastStrike = 0
  for (let step = 1; step <= HZ * 6; ++step) {
    const command = { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, power: 0.45, spin: 0, swing: false, serve: step === 1 }
    strike(command, step, mode)
    const { state, events } = engine.step(command)
    if (state.phase === 'rally') finish = state.ball.position
    if (state.ball.position.y > height && state.phase === 'rally') {
      height = state.ball.position.y
      apex = step
    }
    if (events.some(e => e.kind === 'paddle')) lastStrike = step
    if (events.some(e => e.kind === 'point')) point = step
    if (point && state.phase === 'ready') {
      if (mode === 'routine') {
        if (!(finish?.z > 2.8 && finish.x > 0.8 && finish.y < 0.06)) throw Error('Missing low score-side finish')
      } else {
        if (apex <= 404 || apex >= point - 1) throw Error('Missing post-return apex')
        const expected = mode === 'high' ? height > 2.3 && Math.abs(finish.z) > 3.7 : Math.abs(finish.x) > 2
        if (!expected) throw Error('Missing ' + mode + ' finish')
      }
      return { apex, point, ready: step }
    }
  }
  throw Error('No complete native exchange')
}

// Feed commands, never positions, into the actual host loop. The C++
// engine resolves the high return, landing, winner and restart.
export async function mountFlight(root, mode = 'high') {
  const times = await trace(mode)
  const engine = await loadEngine()
  const { scene, camera, renderer, layers, hud, director } = court(root)
  let misses = 0
  let blocked = 0
  let calls = 0
  let peak = 0
  let state
  let board
  const measure = {
    input(command, pose) {
      command.serve = pose.tick === 0
      command.power = 0.45
      strike(command, pose.tick + 1, mode)
    },
    event(event) {
      if (event.kind === 'point') calls++
    },
    frame(pose) {
      state = pose
      if (pose.phase !== 'rally') return
      const ball = new Vector3().copy(pose.ball.position).project(camera)
      peak = Math.max(peak, pose.ball.position.y)
      const x = (1 + ball.x) * innerWidth / 2
      const y = (1 - ball.y) * innerHeight / 2
      if (x < 2 || x > innerWidth - 2 || y < 2 || y > innerHeight - 2 || Math.abs(ball.z) >= 1) misses++
      // Include the rim on the broadcast master. A centre-only check
      // misses partial occlusion as the ball descends behind the score.
      let radius = 0
      if (director.shot === 'sideline') {
        const local = new Vector3().copy(pose.ball.position).applyMatrix4(camera.matrixWorldInverse)
        const focal = camera.projectionMatrix.elements[5] * innerHeight / 2
        radius = focal * TABLE.ballRadius * local.length() / (-local.z * (-local.z - TABLE.ballRadius))
      }
      if (x + radius >= board.left && x - radius <= board.right &&
          y + radius >= board.top && y - radius <= board.bottom) blocked++
    },
  }
  const loop = createLoop(engine, [...layers, director, hud, measure], 0)
  loop.advance(0)
  director.resize(innerWidth, innerHeight)
  board = root.querySelector('.tt-board').getBoundingClientRect()
  function advance(tick) {
    while (state.tick < tick) {
      const previous = state.tick
      loop.advance((previous + 1.1) * 1000 / HZ)
      if (state.tick <= previous) throw Error('Fixture clock stalled')
    }
    renderer.render(scene, camera)
    const opponent = state.players[1].position
    const head = new Vector3(opponent.x, opponent.y + 1.9, opponent.z).project(camera)
    const title = root.querySelector('.tt-flash').getBoundingClientRect()
    const clearance = (1 - head.y) * innerHeight / 2 - Math.max(title.top < innerHeight / 2 ? title.bottom : 0, board.bottom < innerHeight / 2 ? board.bottom : 0)
    const netY = (1 - new Vector3(0, 0.76, 0).project(camera).y) * innerHeight / 2
    return { clearance, netY, tick: state.tick, phase: state.phase, shot: director.shot, peak, misses, blocked, calls,
      ball: new Vector3().copy(state.ball.position).project(camera).toArray() }
  }
  return { times, advance }
}
