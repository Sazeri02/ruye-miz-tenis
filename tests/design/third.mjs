// Third-ball calibration. Replay each serving choice with identical opponents.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import init from '../../public/wasm/studio.mjs'

const server = await createServer({
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false }, appType: 'custom',
})
try {
  const { HZ } = await server.ssrLoadModule('/src/contracts/index.ts')
  const { decode } = await server.ssrLoadModule('/src/app/engine.ts')
  const { createModule } = await server.ssrLoadModule('/src/design/index.ts')
  const { PlayerInput, keyboardLayout, commandFor } = await server.ssrLoadModule('/src/controls/index.ts')
  const game = await init()
  const coach = createModule({ root: {} })
  const keyboard = new PlayerInput()
  const idle = commandFor(keyboard.sample(0), { phase: 'rally', server: 0 })
  function shot(code, keys, hold, phase) {
    const player = new PlayerInput()
    for (const key of [...keys, code]) player.button('keyboard', key, keyboardLayout[key], true, 0)
    player.button('keyboard', code, keyboardLayout[code], false, hold)
    const c = commandFor(player.sample(hold), { phase, server: 0 })
    assert.ok(phase === 'ready' ? c.serve : c.swing)
    return c
  }

  function run(seed, serve, stroke, delay) {
    coach.configure({}, 'depth')
    game._tt_reset(seed)
    let due = Infinity
    let receiverStroke = false
    for (let tick = 1; tick <= 1400; tick++) {
      const command = tick === 1 ? serve : tick === due ? stroke : idle
      const { moveX, moveZ, aimX, aimZ, power, spin, swing, serve: serving } = command
      const ptr = game._tt_step(moveX, moveZ, aimX, aimZ, power, spin, +swing, +serving)
      const { state, events } = decode(game.HEAPF64, ptr)
      assert.equal(state.tick, tick, 'Nonconsecutive tick on seed ' + seed)
      for (const event of events) {
        coach.event(event, state)
        if (event.kind === 'paddle' && event.side === 1) receiverStroke = true
        if (event.kind === 'table' && event.position.z > 0 && receiverStroke && due === Infinity) due = tick + delay
        if (event.kind === 'let') return 'let'
      }
      if (!events.length) continue
      const { results } = coach.read().practice
      if (results.length) return results[0]
      if (state.phase === 'point') return 'noFeed'
    }
    throw Error('Third ball unresolved on seed ' + seed)
  }

  const rows = []
  for (const [name, keys] of [['short', ['ArrowDown']], ['neutral', []], ['deepCut', ['ArrowUp', 'KeyQ']]]) {
    const serve = shot('Space', keys, 0, 'ready')
    for (const code of ['KeyU', 'KeyL', 'KeyJ', 'KeyK', 'KeyI']) {
      const stroke = shot(code, [], 60, 'rally')
      const row = { name, stroke: keyboardLayout[code], miss: 0, fault: 0, outside: 0, target: 0, let: 0, noFeed: 0 }
      for (const delay of [15, 25, 35, 45]) {
        for (let i = 0; i < 16; i++) row[run(i * 2, serve, stroke, delay)]++
      }
      assert.equal(row.miss + row.fault + row.outside + row.target + row.let + row.noFeed, 64)
      rows.push(row)
    }
  }
  console.table(rows)
  console.info('Offsets in ms', [15, 25, 35, 45].map(ticks => Math.round(ticks * 1000 / HZ)))
  coach.dispose()
} finally {
  await server.close()
}
