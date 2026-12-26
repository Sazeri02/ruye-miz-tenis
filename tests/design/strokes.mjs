// Run after an integrated release. Controls produce the command, WASM decides the result.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import init from '../../public/wasm/studio.mjs'

const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' })
try {
  const { decode } = await server.ssrLoadModule('/src/app/engine.ts')
  const { createModule } = await server.ssrLoadModule('/src/design/index.ts')
  const { PlayerInput, commandFor } = await server.ssrLoadModule('/src/controls/index.ts')
  const game = await init()
  const observer = createModule({ root: {} })

  function trial(shot, holdMs, offset, aim, trim, serveHold = 0) {
    const keyboard = new PlayerInput()
    const idle = commandFor(keyboard.sample(0), { phase: 'ready', server: 0 })
    function release(action, held) {
      keyboard.button('keyboard', action, action, true, 0)
      keyboard.button('keyboard', action, action, false, held)
      const phase = action === 'serve' ? 'ready' : 'rally'
      return commandFor(keyboard.sample(held), { phase, server: 0 })
    }
    const serve = release('serve', serveHold)
    if (aim) keyboard.button('keyboard', aim, aim, true, 0)
    if (trim) keyboard.button('keyboard', 'KeyQ', 'backspin', true, 0)
    const strike = release(shot, holdMs)
    assert.ok(serve.serve && strike.swing)
    game._tt_reset(0)
    observer.configure({}, 'depth')
    let cpu = Infinity
    for (let tick = 1; tick <= 800; tick++) {
      const c = tick === 1 ? serve : tick === cpu + offset ? strike : idle
      const ptr = game._tt_step(c.moveX, c.moveZ, c.aimX, c.aimZ, c.power, c.spin, +c.swing, +c.serve)
      const { state, events } = decode(game.HEAPF64, ptr)
      for (const event of events) {
        observer.event(event, state)
        if (event.kind === 'paddle' && event.side === 1 && cpu === Infinity) cpu = tick
      }
      if (state.phase === 'point') break
    }
    const { results, lastOpportunity } = observer.read().practice
    return { outcome: results[0] ?? 'pending', review: lastOpportunity?.recommended }
  }

  const rows = []
  for (const shot of ['block', 'drive', 'loop', 'push', 'smash']) {
    for (const trim of shot === 'loop' ? [false, true] : [false]) {
      const row = { shot, trim, miss: 0, fault: 0, target: 0, outside: 0, pending: 0, reviews: 0 }
      for (const held of [0, 120, 240, 360]) {
        for (const aim of [null, 'aimLeft', 'aimRight']) {
          for (let offset = 65; offset <= 155; offset += 3) {
            const { outcome, review } = trial(shot, held, offset, aim, trim)
            row[outcome]++
            if (review) row.reviews++
          }
        }
      }
      assert.equal(row.miss + row.fault + row.target + row.outside + row.pending, 372)
      rows.push(row)
    }
  }
  console.table(rows)
  if (process.argv.includes('--vary-serve')) {
    const varied = []
    for (const serveHold of [0, 60, 120, 180, 240, 300, 360]) {
      const row = { serveHold, full: 0, reduced: 0, pending: 0 }
      for (const trim of [false, true]) {
        for (const held of [60, 240]) {
          for (const aim of [null, 'aimLeft', 'aimRight']) {
            for (let offset = 82; offset <= 127; offset += 5) {
              const { outcome } = trial('loop', held, offset, aim, trim, serveHold)
              if (outcome === 'pending') row.pending++
              if (outcome === 'target' || outcome === 'outside') row[trim ? 'reduced' : 'full']++
            }
          }
        }
      }
      varied.push(row)
    }
    console.table(varied)
  }
  observer.dispose()
} finally {
  await server.close()
}
