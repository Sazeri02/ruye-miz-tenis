// Run after npm run release. Inspect the actual animated player meshes at
// 30 samples per second of edited time, including the cut out of contact.
import assert from 'node:assert/strict'
import { PerspectiveCamera, Raycaster, Scene, Vector3 } from 'three'
import { createServer } from 'vite'
import init from '../../dist/wasm/studio.mjs'

const server = await createServer({ appType: 'custom', server: { middlewareMode: true } })
try {
  const { HZ } = await server.ssrLoadModule('/src/contracts/index.ts')
  const { decode } = await server.ssrLoadModule('/src/app/engine.ts')
  const { createHighlights } = await server.ssrLoadModule('/src/broadcast/index.ts')
  const { createModule: animate } = await server.ssrLoadModule('/src/animation/index.ts')
  const { createModule: characters } = await server.ssrLoadModule('/src/characters/index.ts')
  const wasm = await init()
  const read = ptr => decode(wasm.HEAPF64, ptr)
  // Three command sequences. All positions, event kinds and timings come
  // from the release engine. A changed trajectory still gets inspected.
  for (const swing of [0, 401, 396]) {
    const scene = new Scene()
    const camera = new PerspectiveCamera(34, 1, .04, 120)
    const ctx = { scene, camera }
    const live = animate(ctx)
    const actors = characters(ctx)
    const review = createHighlights(ctx, animate)
    let { state } = read(wasm._tt_reset(0))
    for (let i = 1; i <= 5 * HZ; ++i) {
      const c = { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, power: .45, spin: 0, swing: i === swing, serve: i === 1 }
      if (i === 401 && c.swing) Object.assign(c, { power: 1, spin: .6, aimZ: .5 })
      if (i === 396 && c.swing) c.power = .75
      review.input(state, c)
      const packet = read(wasm._tt_step(c.moveX, c.moveZ, c.aimX, c.aimZ, c.power, c.spin, +c.swing, +c.serve))
      state = packet.state
      for (const event of packet.events) review.event(event, state)
      if (state.phase === 'point') break
    }
    const clip = review.prepare()
    assert(clip, 'Expected a recorded point')
    let height
    // Approximate the top and bottom controls. The browser test checks
    // their rendered dimensions separately.
    review.start(() => {}, () => ({
      left: .05, right: .05, top: Math.max(.08, 50 / height), bottom: Math.max(.10, 99 / height),
    }))
    for (const [w, h] of [[960, 540], [390, 844], [568, 320], [320, 640], [630, 844]]) {
      height = h
      camera.aspect = w / h
      review.resize()
      actors.resize(w, h)
      let samples = 0
      for (let i = 0; i / 30 < clip.duration; ++i) {
        review.seek(clip.at(i / 30).sourceTime * HZ)
        const { state, dt, alpha } = review.draw(i / 30 * 1000)
        actors.frame(state, dt, alpha)
        scene.updateMatrixWorld(true)
        const ball = new Vector3().copy(state.ball.position)
        const direction = ball.clone().sub(camera.position)
        const ray = new Raycaster(camera.position, direction.clone().normalize(), 0, direction.length() - .02)
        const where = ' at ' + w + '×' + h + ', tick ' + state.tick + ', swing ' + swing
        for (const actor of actors.athletes) {
          actor.root.traverse(node => { if (node.isSkinnedMesh) node.computeBoundingSphere() })
          assert.equal(ray.intersectObject(actor.root, true).length, 0, 'Athlete obscures ball' + where)
        }
        const p = ball.project(camera)
        const y = (1 - p.y) * h / 2
        assert(Math.abs(p.x) < .94 && y > 45 && y < h - 81 && Math.abs(p.z) < 1, 'Ball outside safe area' + where)
        ++samples
      }
      console.log({ point: state.tick, width: w, height, samples })
    }
    review.stop()
    actors.dispose()
    live.dispose()
  }
} finally {
  await server.close()
}
