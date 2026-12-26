// After npm run release, pipe net_retries.cpp stdout here. Verify every
// real net service found, without depending on a specific opponent.
import assert from 'node:assert/strict'
import { text } from 'node:stream/consumers'
import { createServer } from 'vite'
import init from '../../../dist/wasm/studio.mjs'

const rows = (await text(process.stdin)).trim().split(/\r?\n/)
const counts = rows.pop().match(/^probes=(\d+) lets=(\d+) faults=(\d+) repeats=(\d+)$/)
assert(counts)
const [, probes, lets, faults, repeats] = counts.map(Number)
assert.equal(probes, 864)
assert.equal(lets, repeats)
assert.equal(rows.length, probes)
assert.equal(rows.filter(row => row.startsWith('net ')).length, lets + faults)
if (!lets || !faults) console.warn('No natural let/fault pair. Also run the controlled officiating test.')

const server = await createServer({
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, watch: null, hmr: false }, appType: 'custom'
})
try {
  const { PlayerInput } = await server.ssrLoadModule('/src/controls/input.ts')
  const { keyboardLayout } = await server.ssrLoadModule('/src/controls/devices.ts')
  const { commandFor } = await server.ssrLoadModule('/src/controls/commands.ts')
  const { decode } = await server.ssrLoadModule('/src/app/engine.ts')
  const wasm = await init()
  const hz = wasm._tt_hz()
  let silence = 0, letCount = 0, planted = 0
  const unique = new Set()
  for (const line of rows) {
    const recovery = line.startsWith('net ')
    assert(recovery || line.startsWith('flight '))
    const [steps, x, z, spin, hold, release, net, award, scored, again] =
      line.split(' ').slice(1).map(Number)
    unique.add([steps, x, z, spin, hold].join('/'))
    const input = new PlayerInput()
    const button = (key, down, at) => input.button('keyboard', key, keyboardLayout[key], down, at)
    let frame = decode(wasm.HEAPF64, wasm._tt_reset(0))
    const step = time => {
      const c = commandFor(input.sample(time), frame.state)
      const offset = wasm._tt_step(c.moveX, c.moveZ, c.aimX, c.aimZ, c.power, c.spin, +c.swing, +c.serve)
      frame = decode(wasm.HEAPF64, offset)
      return c
    }
    const dt = 1000 / hz
    if (hold) button('Space', true, 0)
    button('KeyS', true, 360 - steps * dt)
    for (let n = steps; n > 0; --n) {
      assert.equal(step(360 - n * dt).moveZ, 1)
      assert.equal(frame.state.phase, 'ready')
    }
    button('KeyS', false, 360)
    const aim = [x && (x < 0 ? 'ArrowLeft' : 'ArrowRight'), z && 'ArrowDown', spin && 'KeyE']
      .filter(Boolean)
    for (const key of aim) button(key, true, 360)
    if (!hold) button('Space', true, 360)
    button('Space', false, 360)
    assert(step(360).serve)
    for (const key of aim) button(key, false, 360)
    if (release > steps + 1) ++planted
    while (frame.state.tick < release) {
      assert.equal(frame.state.phase, 'ready')
      assert.equal(frame.events.length, 0)
      step(360 + (frame.state.tick - steps) * dt)
    }
    assert.deepEqual(frame.events.map(e => [e.kind, e.side]), [['serve', 0]])
    let netTick = 0
    for (let tick = release + 1; tick <= (recovery ? award + hz : award); ++tick) {
      const c = step(360 + (tick - steps - 1) * dt)
      assert(!c.serve && !c.swing)
      assert.equal(frame.state.tick, tick)
      assert.equal(frame.state.server, 0)
      assert.deepEqual(frame.state.score, [0, tick < award ? 0 : scored], line)
      for (const e of frame.events) if (e.kind === 'net') netTick = e.tick
      if (tick < award) {
        assert.equal(frame.state.phase, 'rally', line)
      } else if (!recovery) {
        assert.equal(frame.state.phase, scored ? 'point' : 'rally')
        if (!scored) assert(frame.events.some(e => e.kind === 'table' && e.side === 1))
      } else if (tick === award) {
        assert.equal(frame.state.phase, 'point')
        assert.equal(netTick, net)
        const decisions = frame.events.filter(e => e.kind === 'point' || e.kind === 'let')
        assert.equal(decisions.length, 1)
        assert.equal(decisions[0].kind, scored ? 'point' : 'let')
        assert.equal(decisions[0].side, scored)
        letCount += +!scored
      } else {
        assert.equal(frame.events.length, 0)
        assert.equal(frame.state.phase, tick < award + hz ? 'point' : 'ready')
        ++silence
      }
    }
    if (!recovery) continue
    const tap = 360 + (award + hz - steps) * dt
    button('Space', true, tap)
    button('Space', false, tap)
    assert(step(tap).serve)
    while (frame.state.tick < again) {
      assert.equal(frame.state.phase, 'ready')
      assert.equal(frame.events.length, 0)
      step(360 + (frame.state.tick - steps) * dt)
    }
    assert.equal(frame.state.tick, again)
    assert.deepEqual(frame.events.map(e => [e.kind, e.side]), [['serve', 0]])
  }
  assert.equal(unique.size, rows.length)
  assert.equal(letCount, lets)
  assert.equal(silence, hz * (lets + faults))
  console.log(JSON.stringify({ probes, lets, faults, repeats, silence, planted }))
} finally {
  await server.close()
}
