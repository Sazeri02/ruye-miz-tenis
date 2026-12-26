// Run after npm run release on the integrated game. Use the app's v1 snapshot decoder.
import { createServer } from 'vite'
import assert from 'node:assert/strict'
import create from '../../public/wasm/studio.mjs'

const server = await createServer({ server: { middlewareMode: true, hmr: false },
  cacheDir: 'node_modules/.vite-controls-tests', optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom' })
try {
  const { PlayerInput, gamepadReader, commandFor } = await server.ssrLoadModule('/src/controls/index.ts')
  const { decode } = await server.ssrLoadModule('/src/app/engine.ts')
  const engine = await create()
  const read = ptr => decode(engine.HEAPF64, ptr)
  // Replay the same physical hold and aim with late receipt. Keep the
  // controller timestamp distinct from the poll, as in the browser adapter.
  let comparisons = 0
  function compareLateDevices(expected, initial, aim, depth, spin, duration) {
    const x = aim === 'aimRight' ? 1 : aim ? -1 : 0
    const y = depth === 'deep' ? 1 : depth ? -1 : 0
    const trim = spin === 'topspin' ? 1 : spin ? -1 : 0
    const start = 10, end = start + duration, receipt = end + 450
    const touch = new PlayerInput({ serveBufferMs: 400 })
    touch.analog('touch', { x: 0, y: 0 }, { x, y }, trim)
    touch.button('touch', 'serve', 'serve', true, start)
    touch.button('touch', 'serve', 'serve', false, end, receipt)
    const sources = [touch]
    // Two polls cannot observe distinct states at the same instant.
    if (duration) {
      const pad = new PlayerInput({ serveBufferMs: 400 })
      const reader = gamepadReader(pad)
      const device = { index: 0, id: 'test', connected: true, mapping: 'standard',
        timestamp: 1, axes: [0, 0, x, -y], buttons: [] }
      reader.poll([device], 1)
      device.timestamp = start
      device.buttons[5] = { pressed: true, value: 1 }
      if (trim) device.buttons[trim < 0 ? 6 : 7] = { pressed: true, value: 1 }
      reader.poll([device], start)
      device.timestamp = end
      device.buttons[5] = { pressed: false, value: 0 }
      reader.poll([device], receipt)
      sources.push(pad)
    }
    for (const source of sources) {
      const late = commandFor(source.sample(receipt), initial)
      assert.equal(source.timing()?.dispatchMs, 450)
      assert.equal(source.sample(receipt + 1).strike, null)
      for (const key of Object.keys(expected)) {
        assert(Math.abs(Number(expected[key]) - Number(late[key])) < 1e-12,
          key + ' differs after delayed ' + source.timing().source + ' release')
      }
      comparisons++
    }
  }

  function serve(aim, depth, spin, duration) {
    const p = new PlayerInput()
    const initial = read(engine._tt_reset(0)).state
    for (const a of [aim, depth, spin, 'serve']) if (a) p.button('keyboard', a, a, true, 0)
    p.button('keyboard', 'serve', 'serve', false, duration)
    const cmd = commandFor(p.sample(duration), initial)
    compareLateDevices(cmd, initial, aim, depth, spin, duration)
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
  assert.equal(comparisons, 243)
  console.log('Matched late service commands', comparisons)
  console.log('Spin pairs with opposite rotation', reversed, 'of', spin.length)
  if (!reversed) console.warn('Native service changes spin intensity only in this starting stance')
  if (process.env.CONTROLS_REQUIRE_REVERSAL) {
    assert.equal(reversed, 45, 'every matched stance and hold must reverse service spin')
  }
} finally {
  await server.close()
}
