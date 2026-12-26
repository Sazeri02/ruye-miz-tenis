// Pipe replies.cpp --trace into this after npm run release.
import assert from 'node:assert/strict'
import { text } from 'node:stream/consumers'
import { loadModules } from './release_modules.mjs'
import init from '../../../dist/wasm/studio.mjs'

const rows = (await text(process.stdin)).split(/\r?\n/).filter(s => s.startsWith('reply '))
const commands = new Set([0, 395, 370, 380, 390, 400, 410, 420, 430, 440, 450])
const late = new Set([460, 470, 480, 490, 500, 510, 520, 530, 540])
const keys = process.argv.includes('--keyboard')
const bindings = ['KeyJ', 'KeyK', 'KeyU', 'KeyL', 'KeyI']
assert.equal(rows.length, 64 * (keys ? bindings.length * 18 : 2 * commands.size + late.size))
const server = await loadModules()
try {
  const { decode } = await server.ssrLoadModule('/src/app/engine.ts')
  const { PlayerInput } = await server.ssrLoadModule('/src/controls/input.ts')
  const { keyboardLayout } = await server.ssrLoadModule('/src/controls/devices.ts')
  const { commandFor } = await server.ssrLoadModule('/src/controls/commands.ts')
  const wasm = await init()
  const seen = new Set()
  let obstructions = 0
  const byStroke = {}
  let ticks = 0, received = 0, replied = 0, landed = 0
  for (const row of rows) {
    const [profile, seed, swing, hit, own, other, receive, bounce, third, landing, end, winner, obstruction] =
      row.slice(6).split(' ').map(Number)
    const binding = keys && bindings[profile - 2]
    const key = profile + '/' + seed + '/' + swing
    assert(keys ? binding : profile === 0 || profile === 1, key)
    assert(seed % 2 === 0 && seed >= 0 && seed < 128 && !seen.has(key), key)
    assert(keys ? !swing || (swing >= 380 && swing <= 540 && swing % 10 === 0)
      : commands.has(swing) || (profile && late.has(swing)), key)
    seen.add(key)
    assert(Number.isInteger(end) && end > 0 && end <= 8 * wasm._tt_hz(), key)
    const start = decode(wasm.HEAPF64, wasm._tt_reset(seed))
    assert.equal(start.state.server, 0)
    const events = []
    let serve = { aimZ: 0, power: .55 }
    const input = new PlayerInput()
    if (profile) {
      const press = (code, down) => input.button('keyboard', code, keyboardLayout[code], down, 0)
      press('ArrowDown', true)
      press('Space', true)
      press('Space', false)
      serve = commandFor(input.sample(0), start.state)
      assert(serve.serve && !serve.swing && !serve.spin && !serve.aimX &&
        !serve.moveX && !serve.moveZ, key)
      input.button('keyboard', 'ArrowDown', keyboardLayout.ArrowDown, false, 1)
    }
    let frame = start
    for (let tick = 1; tick <= end; ++tick) {
      let power = keys ? 0 : .55, spin = 0
      if (keys && tick === swing) {
        const time = 1000 * tick / wasm._tt_hz()
        input.button('keyboard', binding, keyboardLayout[binding], true, time)
        input.button('keyboard', binding, keyboardLayout[binding], false, time)
        const cmd = commandFor(input.sample(time), frame.state)
        assert(cmd.swing && !cmd.serve && !cmd.aimX && !cmd.aimZ && !cmd.moveX && !cmd.moveZ, key)
        power = cmd.power
        spin = cmd.spin
      }
      const ptr = tick === 1 ? wasm._tt_step(0, 0, 0, serve.aimZ, serve.power, 0, 0, 1)
        : wasm._tt_step(0, 0, 0, 0, power, spin, +(tick === swing), 0)
      frame = decode(wasm.HEAPF64, ptr)
      assert.equal(frame.state.tick, tick, key)
      events.push(...frame.events)
    }
    ticks += end
    const awards = events.filter(e => e.kind === 'point' || e.kind === 'let')
    assert.equal(awards.length, 1, key)
    assert.equal(awards[0].tick, end, key)
    assert.equal(awards[0].kind, winner === 2 ? 'let' : 'point', key)
    if (winner !== 2) assert.equal(awards[0].side, winner, key)
    assert.deepEqual(frame.state.score, winner === 2 ? [0, 0] : [1 - winner, winner], key)
    // Infer the first three strokes independently. Ignore repeat
    // physical touches by the previous striker. Stop on the first
    // wrong landing or volley rather than searching the dead ball.
    const observed = Array(8).fill(0)
    const kinds = ['serve', 'paddle', 'table', 'table', 'paddle', 'table', 'paddle', 'table']
    const sides = [0, 0, 0, 1, 1, 0, 0, 1]
    let step = 0, netServe = false
    for (const e of events) {
      if (step === kinds.length || e.kind === 'point' || e.kind === 'let' || e.kind === 'floor') break
      if (e.kind === 'net') {
        netServe ||= step < 4
        continue
      }
      if (e.kind === 'paddle' && step > 1) {
        const striker = step <= 4 || step === 7 ? 0 : 1
        if (e.side === striker) continue
      }
      if (e.kind !== kinds[step] || e.side !== sides[step]) break
      if (e.kind === 'table' && e.position.y <= .76) break
      observed[step++] = e.tick
      if (step === 4 && netServe) break
    }
    assert.deepEqual(observed, [1, hit, own, other, receive, bounce, third, landing], key)
    if (obstruction) {
      assert(receive && !bounce && !third && winner === 1, key)
      assert(events.some(e => e.tick === end && e.kind === 'paddle' && e.side === 0), key)
      ++obstructions
    }
    received += +(bounce > 0)
    replied += +(third > 0)
    landed += +(landing > 0)
    if (keys && swing) {
      const counts = byStroke[binding] ??= { cases: 0, landed: 0 }
      ++counts.cases
      counts.landed += +(landing > 0)
    }
  }
  console.log(JSON.stringify({ cases: seen.size, ticks, received, replied, landed, obstructions, byStroke }))
} finally {
  await server.close()
}
