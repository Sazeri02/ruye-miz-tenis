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
  const inspect = scenario => page.evaluate(async scenario => {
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
    const ctx = new OfflineAudioContext(2, rate * 4, rate)
    const mix = createMix(ctx, ctx.destination, true)
    const start = AudioBufferSourceNode.prototype.start
    try {
      const tasks = []
      let scheduled = 0
      if (scenario !== 'room') {
        AudioBufferSourceNode.prototype.start = function (...args) {
          if (!this.loop) scheduled++
          return start.apply(this, args)
        }
        tasks.push(ctx.suspend(0.55).then(() => {
          mix.play({ cue: 'applause', tick: 132, gain: 0.26, rate: 1, hard: false, pan: 0.1 })
          return ctx.resume()
        }))
        if (scenario === 'restart') {
          tasks.push(ctx.suspend(0.62).then(() => {
            mix.clearExchange()
            return ctx.resume()
          }))
        }
      }
      const complete = ctx.suspend(2.5).then(() => {
        for (let i = 0; i < 2000 && !mix.ready; i++) deliver()
        if (!mix.ready) throw Error('Space generation did not finish')
        return ctx.resume()
      })
      const [output] = await Promise.all([ctx.startRendering(), complete, ...tasks])
      const l = output.getChannelData(0), r = output.getChannelData(1)
      const levels = Array.from({ length: 80 }, (_, n) => {
        let energy = 0
        for (let i = n * 1200; i < (n + 1) * 1200; i++) energy += l[i] ** 2 + r[i] ** 2
        return 10 * Math.log10(energy / 2400)
      })
      const mean = a => a.reduce((sum, n) => sum + n, 0) / a.length
      if (scenario !== 'room') {
        return {
          scheduled, reaction: mean(levels.slice(17, 26)),
          after: mean(levels.slice(63, 78)), peak: Math.max(...levels.slice(14, 36))
        }
      }
      // A 1.052 second wash must not lock to the same exact sequence.
      let dot = 0, a = 0, b = 0
      const lag = Math.round(1.052 * rate)
      for (let i = 700; i < 15500; i++) {
        dot += l[i] * l[i + lag]
        a += l[i] ** 2
        b += l[i + lag] ** 2
      }
      return {
        repeat: dot / Math.sqrt(a * b),
        before: mean(levels.slice(31, 48)), after: mean(levels.slice(63, 78)),
        lowest: Math.min(...levels.slice(50, 60)), highest: Math.max(...levels.slice(50, 60))
      }
    } finally {
      AudioBufferSourceNode.prototype.start = start
      mix.dispose()
    }
  }, scenario)
  const result = await inspect('room')
  const score = await inspect('point')
  const reset = await inspect('restart')
  console.log({ result, score, reset })
  assert.equal(score.scheduled, 1, 'Lost or duplicated early point')
  assert.equal(reset.scheduled, 1)
  assert(score.reaction > result.before + 7, 'Missing compact applause')
  assert(reset.peak < result.before + 5, 'Restart leaked a reaction')
  assert(Math.abs(score.after - result.after) < 0.1, 'Late replay after room load')
  assert(Math.abs(result.repeat) < 0.3)
  assert(Math.abs(result.before - result.after) < 2)
  assert(result.lowest > result.before - 3 && result.highest < result.before + 4)
} finally {
  await browser?.close()
  await server.close()
}
