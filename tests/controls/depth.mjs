// Run after npm run release with the integrated engine. Compare actual landing positions.
import { createServer } from 'vite'
import assert from 'node:assert/strict'
import create from '../../public/wasm/studio.mjs'

const server = await createServer({ server: { middlewareMode: true, hmr: false },
  optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom' })
try {
  const { PlayerInput, commandFor } = await server.ssrLoadModule('/src/controls/index.ts')
  const engine = await create()
  function landing(aim, spin, duration, depth) {
    const p = new PlayerInput()
    for (const a of [aim, depth, spin, 'serve']) if (a) p.button('keyboard', a, a, true, 0)
    p.button('keyboard', 'serve', 'serve', false, duration)
    const cmd = commandFor(p.sample(duration), { phase: 'ready', server: 0 })
    engine._tt_reset(0)
    for (let tick = 0; tick < 500; tick++) {
      const i = engine._tt_step(0, 0, cmd.aimX, cmd.aimZ, tick ? 0 : cmd.power,
        cmd.spin, 0, tick ? 0 : 1) / 8
      const heap = engine.HEAPF64
      for (let j = 0; j < heap[i + 38]; j++) {
        const event = i + 39 + j * 7
        if (heap[event + 1] === 1 && heap[event + 5] < 0) return -heap[event + 5]
      }
      if (heap[i + 3] !== 1) break
    }
  }
  const deltas = []
  for (const aim of ['aimLeft', null, 'aimRight']) {
    for (const spin of ['backspin', null, 'topspin']) {
      for (const duration of [0, 90, 180, 270, 360]) {
        const deep = landing(aim, spin, duration, 'deep')
        const short = landing(aim, spin, duration, 'short')
        if (deep !== undefined && short !== undefined) deltas.push(deep - short)
      }
    }
  }
  console.log({ paired: deltas.length, deeper: deltas.filter(x => x > 0).length,
    medianMetres: deltas.sort((a, b) => a - b)[Math.floor(deltas.length / 2)] })
  assert(deltas.length > 20, 'too few paired far-side bounces for comparison')
  assert(deltas.filter(x => x > 0).length > deltas.length / 2, 'depth placement has no reliable effect')
} finally {
  await server.close()
}
