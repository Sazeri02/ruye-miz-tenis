// Pipe the live native returns.cpp --trace output here after npm run release.
// Exercise the actual keyboard mapping, input sampler, release and app decoder.
import assert from 'node:assert/strict'
import { text } from 'node:stream/consumers'
import { createServer } from 'vite'
import init from '../../../dist/wasm/studio.mjs'

const cases = (await text(process.stdin)).split(/\r?\n/).filter(row => row.startsWith('case '))
assert.equal(cases.length, 54 * 32)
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
  const seen = new Set()
  let points = 0, lets = 0, strikes = 0, shortWins = 0
  for (const line of cases) {
    const [seed, x, z, spin, hold, ax, az, power, rotation, end, winner, strike, first, second,
      receive, landed, liveNet] = line.slice(5).split(' ').map(Number)
    const key = [seed, x, z, spin, hold].join('/')
    assert(!seen.has(key))
    seen.add(key)
    const input = new PlayerInput()
    const press = (code, down = true, time = 0) =>
      input.button('keyboard', code, keyboardLayout[code], down, time)
    if (x) press(x < 0 ? 'ArrowLeft' : 'ArrowRight')
    if (z) press(z > 0 ? 'ArrowDown' : 'ArrowUp')
    if (spin) press(spin < 0 ? 'KeyQ' : 'KeyE')
    press('Space')
    press('Space', false, hold * 360)
    let frame = decode(wasm.HEAPF64, wasm._tt_reset(seed))
    const c = commandFor(input.sample(hold * 360), frame.state)
    assert(c.serve && !c.swing && !c.moveX && !c.moveZ, key)
    assert.deepEqual([c.aimX, c.aimZ, c.power, c.spin], [ax, az, power, rotation], key)
    const events = []
    for (let tick = 1; tick <= end; ++tick) {
      const offset = tick === 1 ? wasm._tt_step(0, 0, c.aimX, c.aimZ, c.power, c.spin, 0, 1)
        : wasm._tt_step(0, 0, 0, 0, 0, 0, 0, 0)
      frame = decode(wasm.HEAPF64, offset)
      assert.equal(frame.state.tick, tick, key)
      if (tick < end) assert.equal(frame.state.phase, 'rally', key)
      events.push(...frame.events)
    }
    const award = events.filter(e => e.kind === 'point' || e.kind === 'let')
    assert.equal(award.length, 1, key)
    assert.equal(award[0].tick, end, key)
    if (winner === 2) {
      assert.equal(award[0].kind, 'let', key)
      assert.deepEqual(frame.state.score, [0, 0], key)
      ++lets
    } else {
      assert.equal(award[0].kind, 'point', key)
      assert.equal(award[0].side, winner, key)
      assert.deepEqual(frame.state.score, [1 - winner, winner], key)
      ++points
      if (z === 1 && !hold && !winner) ++shortWins
    }
    // Walk the native markers in order, allowing extra dead contacts.
    // The engine can emit several physical events in one tick.
    let cursor = 0
    const marker = (tick, kind, side) => {
      if (!tick) return
      while (cursor < events.length) {
        const e = events[cursor++]
        if (e.tick === tick && e.kind === kind && e.side === side) return
      }
      assert.fail(key + ' missing ' + kind + ' at ' + tick)
    }
    marker(1, 'serve', 0)
    marker(strike, 'paddle', 0)
    marker(first, 'table', 0)
    marker(second, 'table', 1)
    if (receive) {
      marker(receive, 'paddle', 1)
      ++strikes
      // Count only live contacts. A net event after the deciding
      // wrong-court bounce in the same packet is already dead.
      const physical = events.slice(cursor).find(e => ['table', 'floor', 'net'].includes(e.kind))
      if (physical) assert.equal(+(physical.kind === 'net'), liveNet, key)
      if (landed) marker(landed, 'table', 0)
    }
  }
  console.log(JSON.stringify({ cases: seen.size, points, lets, strikes, shortWins }))
} finally {
  await server.close()
}
