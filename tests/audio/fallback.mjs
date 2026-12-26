// Run with node tests/audio/fallback.mjs. Keep delivery under the test
// clock to inspect the wash before, during and after full room installation.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'

const server = await createServer({ logLevel: 'error', server: { host: '127.0.0.1' } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium' })
  const page = await browser.newPage()
  await page.goto(server.resolvedUrls.local[0] + 'src/audio/mix.ts')
  const result = await page.evaluate(async () => {
    const { createMix } = await import('/src/audio/mix.ts')
    // This page contains only the DSP module. Simulate a script policy
    // denial and deliver the real fallback generator at a known time.
    window.Worker = class { constructor() { throw new DOMException('Blocked for test', 'SecurityError') } }
    let deliver
    window.MessageChannel = class {
      port1 = { close() {} }
      port2 = { postMessage: () => { deliver = () => this.port1.onmessage({}) }, close() {} }
    }
    const rate = 24000
    const ctx = new OfflineAudioContext(2, rate * 3, rate)
    const mix = createMix(ctx, ctx.destination, true)
    try {
      const complete = ctx.suspend(1.25).then(() => {
        for (let i = 0; i < 2000 && !mix.ready; i++) deliver()
        if (!mix.ready) throw Error('Space generation did not finish')
        return ctx.resume()
      })
      const [output] = await Promise.all([ctx.startRendering(), complete])
      const l = output.getChannelData(0), r = output.getChannelData(1)
      const levels = Array.from({ length: 60 }, (_, n) => {
        let energy = 0
        for (let i = n * 1200; i < (n + 1) * 1200; i++) energy += l[i] ** 2 + r[i] ** 2
        return 10 * Math.log10(energy / 2400)
      })
      const mean = a => a.reduce((sum, n) => sum + n, 0) / a.length
      return {
        before: mean(levels.slice(12, 24)), after: mean(levels.slice(38, 55)),
        lowest: Math.min(...levels.slice(25, 35)), highest: Math.max(...levels.slice(25, 35))
      }
    } finally {
      mix.dispose()
    }
  })
  console.log(result)
  assert(Math.abs(result.before - result.after) < 2)
  assert(result.lowest > result.before - 3 && result.highest < result.before + 4)
} finally {
  await browser?.close()
  await server.close()
}
