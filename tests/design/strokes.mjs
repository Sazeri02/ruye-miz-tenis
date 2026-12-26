// Run after an integrated release. Controls produce the command, WASM decides the result.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import init from '../../public/wasm/studio.mjs'

const server = await createServer({ optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
try {
  const { decode } = await server.ssrLoadModule('/src/app/engine.ts')
  const { createModule } = await server.ssrLoadModule('/src/design/index.ts')
  const { PlayerInput, keyboardLayout, commandFor } = await server.ssrLoadModule('/src/controls/index.ts')
  const { createReturnObserver } = await server.ssrLoadModule('/src/design/return.ts')
  const { practiceTarget, insideTarget } = await server.ssrLoadModule('/src/design/index.ts')
  const game = await init()
  const observer = createModule({ root: {} })

  function trial(shot, holdMs, offset, aim, trim, serveHold = 0, depth = null, serveAim = null) {
    const keyboard = new PlayerInput()
    const idle = commandFor(keyboard.sample(0), { phase: 'ready', server: 0 })
    // Commands share one physical keyboard. A later stroke must also have
    // a later timestamp, including after the longest service hold.
    function release(action, modifiers, start, held) {
      const chord = [...modifiers.filter(Boolean), action].map(name => {
        const code = Object.keys(keyboardLayout).find(key => keyboardLayout[key] === name)
        assert.ok(code, 'Unbound keyboard action ' + name)
        return code
      })
      for (const code of chord) keyboard.button('keyboard', code, keyboardLayout[code], true, start)
      const end = start + held
      for (const code of chord.reverse()) keyboard.button('keyboard', code, keyboardLayout[code], false, end)
      const phase = action === 'serve' ? 'ready' : 'rally'
      return commandFor(keyboard.sample(end), { phase, server: 0 })
    }
    const serve = release('serve', [serveAim], 0, serveHold)
    const strike = release(shot, [depth, aim, trim && 'backspin'], serveHold + 500, holdMs)
    assert.ok(serve.serve && strike.swing)
    game._tt_reset(0)
    observer.configure({}, 'depth')
    const tracker = createReturnObserver()
    let first
    let cpu = Infinity
    for (let tick = 1; tick <= 800; tick++) {
      const c = tick === 1 ? serve : tick === cpu + offset ? strike : idle
      const ptr = game._tt_step(c.moveX, c.moveZ, c.aimX, c.aimZ, c.power, c.spin, +c.swing, +c.serve)
      const { state, events } = decode(game.HEAPF64, ptr)
      for (const event of events) {
        observer.event(event, state)
        first ??= tracker.observe(event, state)
        if (event.kind === 'paddle' && event.side === 1 && cpu === Infinity) cpu = tick
      }
      if (first || state.phase === 'point') break
    }
    const { results, lastOpportunity, earlyContacts } = observer.read().practice
    const landing = first?.kind === 'landed' ? first : null
    assert.equal(Boolean(landing), results[0] === 'outside' || results[0] === 'target')
    return { landing, earlyContacts, serveX: serve.aimX, outcome: results[0] ?? 'pending', review: lastOpportunity?.recommended }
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
  if (process.argv.includes('--depth')) {
    const touch = practiceTarget('touch', 0, 'right')
    const precision = practiceTarget('touch', 0, 'right', 'confirm')
    const totals = ['short', null, 'deep'].map(aim => ({
      aim: aim ?? 'neutral', attempts: 0, landed: 0, depthHits: 0, touchHits: 0, precisionHits: 0,
    }))
    const paired = []
    for (const shot of ['block', 'drive', 'loop', 'push', 'smash']) {
      for (const held of [0, 120, 240, 360]) {
        for (const aim of [null, 'aimLeft', 'aimRight']) {
          for (let offset = 82; offset <= 112; offset += 3) {
            const positions = ['short', null, 'deep'].map((depth, i) => {
              const { landing, outcome } = trial(shot, held, offset, aim, false, 0, depth)
              const row = totals[i]
              row.attempts++
              if (!landing) return null
              row.landed++
              if (outcome === 'target') row.depthHits++
              if (insideTarget(touch, landing.x, landing.z)) row.touchHits++
              if (insideTarget(precision, landing.x, landing.z)) row.precisionHits++
              return landing.z
            })
            // Include a comparison only when all three returns landed legally.
            if (!positions.includes(null)) paired.push(100 * (positions[0] - positions[2]))
          }
        }
      }
    }
    paired.sort((a, b) => a - b)
    const n = paired.length
    const medianCm = (paired[Math.floor((n - 1) / 2)] + paired[Math.floor(n / 2)]) / 2
    const farther = paired.filter(cm => cm > 0).length
    console.table(totals)
    console.info({ matched: n, farther, medianCm })
    assert.ok(n >= 50, 'Recheck the timing window before comparing depth')
    assert.ok(farther >= 0.8 * n && medianCm > 10, 'Recheck depth cues before release')
  }
  if (process.argv.includes('--openings')) {
    const corners = ['left', 'right'].map(hand => practiceTarget('switch', 0, hand))
    const openings = []
    for (const serveAim of ['aimLeft', null, 'aimRight']) {
      for (const serveHold of [0, 120, 240, 360]) {
        const row = { serveX: 0, serveHold, attempts: 0, early: 0, pending: 0, landed: 0, left: 0, right: 0 }
        for (const shot of ['block', 'drive', 'loop', 'push', 'smash']) {
          for (const aim of [null, 'aimLeft', 'aimRight']) {
            for (let offset = 65; offset <= 155; offset += 3) {
              const t = trial(shot, 120, offset, aim, false, serveHold, null, serveAim)
              row.serveX = t.serveX
              row.attempts++
              if (t.earlyContacts) {
                assert.equal(t.outcome, 'pending')
                row.early++
              } else if (t.outcome === 'pending') row.pending++
              if (!t.landing) continue
              row.landed++
              const { x, z } = t.landing
              if (insideTarget(corners[0], x, z)) row.left++
              if (insideTarget(corners[1], x, z)) row.right++
            }
          }
        }
        assert.equal(row.attempts, 465)
        assert.ok(row.left + row.right <= row.landed)
        openings.push(row)
      }
    }
    console.table(openings)
  }
  observer.dispose()
} finally {
  await server.close()
}
