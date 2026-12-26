// Compare both directions on identical native feeds. Never use future positions
// to choose an input, and leave the official outcome to the engine.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import init from '../../public/wasm/studio.mjs'

const server = await createServer({
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom',
})
try {
  const { HZ, TABLE } = await server.ssrLoadModule('/src/contracts/index.ts')
  const { decode } = await server.ssrLoadModule('/src/app/engine.ts')
  const { createModule } = await server.ssrLoadModule('/src/design/index.ts')
  const { PlayerInput, keyboardLayout, commandFor, defaults } = await server.ssrLoadModule('/src/controls/index.ts')
  const game = await init()
  const api = createModule({ root: {} })
  function trial(seed, delay, aim, step) {
    api.configure({}, 'depth')
    const input = new PlayerInput()
    let state = decode(game.HEAPF64, game._tt_reset(seed)).state
    const chord = aim ? [aim < 0 ? 'ArrowLeft' : 'ArrowRight'] : []
    if (Math.abs(aim) === 0.5) chord.push('ShiftLeft')
    chord.push('KeyU')
    let due = Infinity, incoming = false, contact = false, net = false, own = false
    let feed = null, crossing = null, landing = null
    for (let tick = 1; tick <= 1400; tick++) {
      const ms = tick * 1000 / HZ
      const key = (code, down) => input.button('keyboard', code, keyboardLayout[code], down, ms)
      if (state.phase === 'ready' && state.server === 0) {
        key('Space', true)
        key('Space', false)
      }
      if (step && tick === due - delay + 1) key(step, true)
      if (tick === due - 14) for (const k of chord) key(k, true)
      if (tick === due) for (const k of [...chord].reverse()) key(k, false)
      const c = commandFor(input.sample(ms), state)
      if (tick === due) {
        assert.ok(c.swing)
        assert.equal(c.aimX, aim * (1 - defaults.margin))
      }
      const ptr = game._tt_step(c.moveX, c.moveZ, c.aimX, c.aimZ, c.power, c.spin, +c.swing, +c.serve)
      const frame = decode(game.HEAPF64, ptr)
      state = frame.state
      for (const event of frame.events) {
        api.event(event, state)
        if (event.kind === 'paddle' && event.side === 1) incoming = true
        if (event.kind === 'table' && incoming && event.position.z > 0 && !feed) {
          feed = { tick, position: event.position, velocity: state.ball.velocity }
          due = tick + delay
        }
        if (event.kind === 'paddle' && event.side === 0 && feed) contact = true
        if (event.kind === 'net' && contact) net = true
        if (event.kind === 'table' && contact) {
          if (event.position.z > 0) own = true
          else landing = event.position
        }
      }
      // Use the first observed below-table sample only for diagnostic labels.
      if (contact && state.ball.position.y < TABLE.height + TABLE.ballRadius) crossing ??= state.ball.position
      if (!frame.events.length) continue
      const [result] = api.read().practice.results
      if (result) {
        assert.equal(!!landing, result === 'outside' || result === 'target')
        const kind = landing ? 'legal' : !contact ? 'miss' : net ? 'net' : own ? 'own'
          : crossing && Math.abs(crossing.x) > TABLE.width / 2 ? 'wide'
          : crossing && crossing.z < -TABLE.length / 2 ? 'long' : 'other'
        return { feed, kind, landing }
      }
      if (state.phase === 'point') return { feed, kind: 'noFeed' }
    }
    throw Error('Unresolved opening on seed ' + seed)
  }

  const rows = []
  const feeds = new Map()
  const steps = process.argv.includes('--steps') ? [null, 'KeyA', 'KeyD'] : [null]
  for (const step of steps) for (const delay of [15, 25, 35, 45]) {
    for (const aim of [-1, -0.5, 0, 0.5, 1]) {
      const row = { step, delay, aim, legal: 0, miss: 0, own: 0, net: 0, wide: 0, long: 0, other: 0, noFeed: 0,
        fromLeft: 0, fromRight: 0, meanX: 0 }
      for (let seed = 0; seed < 64; seed++) {
        const { feed, kind, landing } = trial(seed, delay, aim, step)
        if (feeds.has(seed)) assert.deepEqual(feed, feeds.get(seed))
        else feeds.set(seed, feed)
        row[kind]++
        if (landing) {
          row[feed.position.x < 0 ? 'fromLeft' : 'fromRight']++
          row.meanX += landing.x
        }
      }
      row.meanX = row.legal ? Math.round(row.meanX * 1000 / row.legal) / 1000 : null
      rows.push(row)
    }
  }
  const left = Array.from(feeds.values()).filter(f => f && f.position.x < 0).length
  const right = Array.from(feeds.values()).filter(f => f && f.position.x >= 0).length
  console.info({ left, right, noFeed: feeds.size - left - right })
  console.table(rows)
  api.dispose()
} finally {
  await server.close()
}
