// Run with node tests/audio/stands.mjs. Subtract otherwise identical
// Web Audio renders to measure only the early field at different rates.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ logLevel: 'error', server: { host: '127.0.0.1' } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium' })
  const page = await browser.newPage()
  await page.goto(server.resolvedUrls.local[0] + 'src/audio/mix.ts')
  for (const rate of [44100, 48000, 96000]) {
    const results = await page.evaluate(async rate => {
      const { contact } = await import('/src/audio/court.ts')
      const { CourtView } = await import('/src/audio/view.ts')
      const { createMix } = await import('/src/audio/mix.ts')
      const samples = []
      for (const angle of [0, 90, -90]) {
        const view = new CourtView()
        const yaw = angle * Math.PI / 180
        Object.assign(view.mic, { x: 4 * Math.sin(yaw), z: 4 * Math.cos(yaw) })
        const position = { x: -0.45, y: 1, z: 1.8 }
        const sound = contact({ tick: 0, speed: 14, position, side: 0, kind: 'paddle' }, undefined, view)
        async function render(paths) {
          const ctx = new OfflineAudioContext(2, Math.ceil(rate / 4), rate)
          const mix = createMix(ctx, ctx.destination, false, { crowd: 0 })
          try {
            mix.play({ ...sound, returns: paths })
            return await ctx.startRendering()
          } finally {
            mix.dispose()
          }
        }
        const base = await render(undefined)
        const wet = await render(sound.returns)
        let dry = 0, direct = Infinity, early = Infinity
        const energy = [0, 0]
        for (const channel of [0, 1]) {
          const a = base.getChannelData(channel)
          const b = wet.getChannelData(channel)
          for (let i = 0; i < a.length; i++) {
            const delta = b[i] - a[i]
            if (Math.abs(a[i]) > 0.00001) direct = Math.min(direct, i)
            if (Math.abs(delta) > 0.00001) early = Math.min(early, i)
            energy[channel] += delta * delta
            dry += a[i] * a[i]
          }
        }
        samples.push({
          angle,
          error: early - direct - rate * sound.returns[0].seconds,
          returnDb: 10 * Math.log10((energy[0] + energy[1]) / dry),
          balanceDb: 10 * Math.log10(energy[1] / energy[0])
        })
      }
      return samples
    }, rate)
    console.log({ rate, results })
    assert(results[1].balanceDb < -1 && results[2].balanceDb > 1, 'Sideline reflections did not reverse')
    for (const { error, returnDb } of results) {
      assert(Math.abs(error) < 2, 'Return onset missed image path by two samples or more')
      assert(returnDb > -35 && returnDb < -12, 'Early field missing or competing with direct contact')
    }
  }
} finally {
  await browser?.close()
  await server.close()
}
