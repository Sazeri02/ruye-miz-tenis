// Run after npm run release on the integrated game. Use the app's v1 snapshot decoder.
import { createServer } from 'vite'
import assert from 'node:assert/strict'
import create from '../../public/wasm/studio.mjs'

const server = await createServer({ server: { middlewareMode: true, hmr: false },
  optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom' })
try {
  const { PlayerInput, commandFor } = await server.ssrLoadModule('/src/controls/index.ts')
  const { decode } = await server.ssrLoadModule('/src/app/engine.ts')
  const engine = await create()
  const read = ptr => decode(engine.HEAPF64, ptr)
  function serve(aim, depth, spin, duration) {
    const p = new PlayerInput()
    const initial = read(engine._tt_reset(0)).state
    for (const a of [aim, depth, spin, 'serve']) if (a) p.button('keyboard', a, a, true, 0)
    p.button('keyboard', 'serve', 'serve', false, duration)
    const cmd = commandFor(p.sample(duration), initial)
    assert(cmd.serve && !cmd.swing)
    assert.equal(cmd.spin, spin === 'backspin' ? -1 : spin === 'topspin' ? 1 : 0)
    let rotation
    for (let tick = 0; tick < 500; tick++) {
      const { state, events } = read(tick
        ? engine._tt_step(0, 0, 0, 0, 0, 0, 0, 0)
        : engine._tt_step(0, 0, cmd.aimX, cmd.aimZ, cmd.power, cmd.spin, 0, 1))
      for (const e of events) {
        if (e.kind === 'paddle' && e.side === 0) rotation = state.ball.spin.x
        if (e.kind === 'table' && e.position.z < 0) {
          assert(Number.isFinite(rotation), 'missing paddle contact before the far bounce')
          return { x: e.position.x, depth: -e.position.z, rotation }
        }
      }
      if (state.phase !== 'rally') break
    }
  }

  const depth = [], lateral = [], spin = []
  let reversed = 0
  for (const duration of [0, 90, 180, 270, 360]) {
    const grid = ['aimLeft', null, 'aimRight'].map(x =>
      ['short', null, 'deep'].map(y =>
        ['backspin', null, 'topspin'].map(trim => serve(x, y, trim, duration))))
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
      const [short, deep] = [grid[a][0][b], grid[a][2][b]]
      if (short && deep) depth.push(deep.depth - short.depth)
      const [left, right] = [grid[0][a][b], grid[2][a][b]]
      if (left && right) lateral.push(right.x - left.x)
      const [back, top] = [grid[a][b][0], grid[a][b][2]]
      if (back && top) {
        spin.push(back.rotation - top.rotation)
        if (back.rotation > 0 && top.rotation < 0) reversed++
      }
    }
  }
  for (const [axis, values] of Object.entries({ depthMetres: depth, lateralMetres: lateral, spinRadPerSec: spin })) {
    const ordered = values.filter(x => x > 0).length
    console.log({ axis, paired: values.length, ordered, median: values.sort((a, b) => a - b)[values.length >> 1] })
    assert(values.length > 20, 'too few paired far-side bounces for ' + axis)
    assert(ordered > values.length / 2, 'no reliable response to ' + axis)
  }
  console.log('Spin pairs with opposite rotation', reversed, 'of', spin.length)
  if (!reversed) console.warn('Native service changes spin intensity only in this starting stance')
  if (process.env.CONTROLS_REQUIRE_REVERSAL) assert(reversed > 0, 'no service spin reversal')
} finally {
  await server.close()
}
