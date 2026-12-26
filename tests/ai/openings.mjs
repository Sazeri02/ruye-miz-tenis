// Exercise the actual keyboard charge mapper and the release WASM build.
// Seed range is disjoint from the native grid. No movement or third shot.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import createStudio from '../../public/wasm/studio.mjs'

const vite = await createServer({
  server: { middlewareMode: true, hmr: false },
  optimizeDeps: { noDiscovery: true, include: [] },
  appType: 'custom'
})
try {
  const { PlayerInput, commandFor } = await vite.ssrLoadModule('/src/controls/index.ts')
  const game = await createStudio()
  assert.equal(game._tt_engine_features() & 31, 31)
  for (const ms of [0, 35, 72, 118, 161, 223, 307, 400]) {
    let hits = 0, returns = 0, wins = 0, nets = 0
    for (const lateral of ['aimLeft', null, 'aimRight'])
    for (const spin of ['backspin', null, 'topspin'])
    for (let seed = 256; seed < 384; seed += 2) {
      const controls = new PlayerInput()
      for (const key of [lateral, 'short', spin, 'serve']) {
        if (key) controls.button('keyboard', key, key, true, 0)
      }
      controls.button('keyboard', 'serve', 'serve', false, ms)
      const start = game._tt_reset(seed) / 8
      const initial = game.HEAPF64
      assert.equal(initial[start+3], 0)
      assert.equal(initial[start+4], 0)
      const cmd = commandFor(controls.sample(ms), { phase: 'ready', server: 0 })
      assert(cmd.serve && cmd.aimZ > 0)
      let served = false, hit = false, landed = false, net = false, point = false
      for (let tick = 0; tick < 960 && !point; tick++) {
        const at = (tick === 0
          ? game._tt_step(0, 0, cmd.aimX, cmd.aimZ, cmd.power, cmd.spin, 0, 1)
          : game._tt_step(0, 0, 0, 0, 0, 0, 0, 0)) / 8
        const heap = game.HEAPF64
        for (let i = 0; i < heap[at+38]; i++) {
          const e = at + 39 + 7*i
          const kind = heap[e+1], side = heap[e+2]
          if (kind === 1 && side === 1 && !hit) served = true
          if (kind === 0 && side === 1 && served) hit = true
          if (kind === 1 && side === 0 && hit) landed = true
          if (kind === 2 && hit) net = true
          if (kind === 5) {
            point = true
            wins += side === 1
          }
        }
      }
      assert(served && point)
      hits += hit
      returns += landed
      nets += net
    }
    console.log({ ms, hits, returns, wins, nets })
    assert(hits >= 560 && returns >= 540 && wins >= 540)
  }
} finally {
  await vite.close()
}
