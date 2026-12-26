// Integrated deterministic service benchmark. No scripted near stroke after the serve.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import init from '../../public/wasm/studio.mjs'

const server = await createServer({
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false }, appType: 'custom',
})
try {
  const { PlayerInput, keyboardLayout, gamepadReader, commandFor } = await server.ssrLoadModule('/src/controls/index.ts')
  const { decode } = await server.ssrLoadModule('/src/app/engine.ts')
  const { createModule } = await server.ssrLoadModule('/src/design/index.ts')
  const game = await init()
  const coach = createModule({ root: {} })
  const ready = { phase: 'ready', server: 0 }
  const idle = commandFor(new PlayerInput().sample(0), ready)

  function keyboard(keys, hold) {
    const player = new PlayerInput()
    for (const key of [...keys, 'Space']) {
      if (key) player.button('keyboard', key, keyboardLayout[key], true, 0)
    }
    player.button('keyboard', 'Space', keyboardLayout.Space, false, hold)
    return commandFor(player.sample(hold), ready)
  }

  // Standard gamepad reports pass through the real reader, including the
  // first neutral poll required to arm shot buttons on a new controller.
  function pad(keys, hold) {
    const player = new PlayerInput()
    const reader = gamepadReader(player)
    const report = { connected: true, mapping: 'standard', index: 0, id: 'fixture',
      buttons: Array.from({ length: 16 }, () => ({ value: 0, pressed: false })), axes: [0, 0, 0, 0] }
    reader.poll([report], 0)
    const buttons = { ArrowDown: 13, ArrowUp: 12, ArrowLeft: 14, ArrowRight: 15, KeyQ: 6, KeyE: 7 }
    for (const key of keys) if (key) report.buttons[buttons[key]].value = 1
    report.buttons[5].value = 1
    reader.poll([report], 1)
    report.buttons[5].value = 0
    reader.poll([report], 1 + hold)
    return commandFor(player.sample(1 + hold), ready)
  }

  function play(seed, serve) {
    assert.ok(serve.serve && !serve.swing)
    game._tt_reset(seed)
    coach.configure({})
    let bounce = null, contact = false, returned = false
    for (let tick = 1; tick <= 1200; tick++) {
      const c = tick === 1 ? serve : idle
      const ptr = game._tt_step(c.moveX, c.moveZ, c.aimX, c.aimZ, c.power, c.spin, +c.swing, +c.serve)
      const { state, events } = decode(game.HEAPF64, ptr)
      assert.equal(state.tick, tick)
      for (const event of events) {
        coach.event(event, state)
        if (event.kind === 'let') return { kind: 'let' }
        if (event.kind === 'paddle' && event.side === 1 && bounce !== null) contact = true
        if (event.kind === 'table') {
          if (event.position.z < 0) bounce ??= -event.position.z
          if (event.position.z > 0 && contact) returned = true
        }
        if (event.kind === 'point') {
          const won = event.side === 0
          assert.deepEqual(coach.read().match.serving, { played: 1, won: +won })
          if (bounce === null) return { kind: 'noFeed' }
          const band = bounce <= 0.68 ? 'close' : 'beyond'
          const report = coach.read().match.servicePatterns.serving
          assert.deepEqual(report[band], { played: 1, returned: +returned, won: +won })
          return { kind: 'played', bounce, returned, contact, won }
        }
      }
    }
    throw Error('Opening did not finish in 1,200 ticks at seed ' + seed)
  }

  const observed = [{ band: 'inside', count: 0, returned: 0 }, { band: 'beyond', count: 0, returned: 0 }]
  const rows = []
  for (const depth of ['ArrowDown', null, 'ArrowUp']) {
    for (const trim of ['KeyQ', null, 'KeyE']) {
      const row = {
        depth: depth ?? 'neutral', trim: trim ?? 'flat', let: 0, noFeed: 0,
        played: 0, inside68cm: 0, contact: 0, returned: 0, won: 0,
      }
      for (const lateral of ['ArrowLeft', null, 'ArrowRight']) {
        for (const hold of [0, 120, 240, 360]) {
          const keys = [depth, lateral, trim]
          const serve = keyboard(keys, hold)
          assert.deepEqual(pad(keys, hold), serve)
          for (let seed = 0; seed < 32; seed += 2) {
            const result = play(seed, serve)
            row[result.kind]++
            if (result.kind !== 'played') continue
            const band = observed[result.bounce <= 0.68 ? 0 : 1]
            band.count++
            band.returned += +result.returned
            row.inside68cm += +(result.bounce <= 0.68)
            row.contact += +result.contact
            row.returned += +result.returned
            row.won += +result.won
          }
        }
      }
      assert.equal(row.played + row.noFeed + row.let, 192)
      assert.ok(row.returned <= row.contact && row.contact <= row.played)
      rows.push(row)
    }
  }
  console.table(rows)
  console.table(observed)
  coach.dispose()
} finally {
  await server.close()
}
