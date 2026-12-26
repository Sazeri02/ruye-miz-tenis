// After npm run release, run node tests/audio/live.mjs. With an active
// gameplay engine and keyboard controls, add --play to exercise a serve.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const play = process.argv.includes('--play')
const server = await preview({ preview: { host: '127.0.0.1', port: 5398 } })
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader']
  })
  const page = await browser.newPage({ viewport: { width: 480, height: 270 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()) })

  // Mirror only the game output. A disconnected analyser still measures
  // its input, so the test never plays a second copy or opens a microphone.
  await page.addInitScript(() => {
    window.meters = []
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (...args) {
      const result = connect.apply(this, args)
      const ctx = this.context
      if (args[0] !== ctx.destination) return result
      const splitter = ctx.createChannelSplitter(2)
      connect.call(this, splitter)
      const ears = [0, 1].map(i => {
        const analyser = ctx.createAnalyser()
        analyser.fftSize = 32768
        splitter.connect(analyser, i)
        const data = new Float32Array(analyser.fftSize)
        return () => {
          analyser.getFloatTimeDomainData(data)
          let max = 0, sum = 0
          for (let j = data.length - 8192; j < data.length; j++) {
            max = Math.max(max, Math.abs(data[j]))
            sum += data[j] ** 2
          }
          return { max, rms: Math.sqrt(sum / 8192) }
        }
      })
      const stats = { peak: 0, left: 0, right: 0, frames: 0 }
      window.meters.push(stats)
      const read = () => {
        const [l, r] = ears.map(f => f())
        stats.peak = Math.max(stats.peak, l.max, r.max)
        stats.left = l.rms
        stats.right = r.rms
        stats.frames++
        requestAnimationFrame(read)
      }
      read()
      return result
    }
  })
  await page.goto(server.resolvedUrls.local[0])
  const tick = () => page.locator('canvas[data-tick]').evaluate(c => Number(c.dataset.tick))
  await page.waitForFunction(() => +document.querySelector('canvas[data-tick]')?.dataset.tick > 8)
  assert.equal(await page.evaluate(() => window.meters.length), 0, 'Sound before gesture')
  await page.mouse.click(242, 132)
  await page.waitForFunction(() => window.meters.some(s => s.left > 0.002 && s.right > 0.002))
  const bed = await page.evaluate(() => window.meters)
  assert.equal(bed.length, 1)
  assert(bed[0].peak < 0.1, 'Unexpected foreground audio before serve')
  console.log({ bed })
  if (play) {
    const start = await tick()
    await page.keyboard.down('Space')
    await page.waitForFunction(t => +document.querySelector('canvas[data-tick]').dataset.tick > t + 30, start)
    await page.keyboard.up('Space')
    await page.waitForFunction(() => window.meters[0].peak > 0.1)
    const point = await page.evaluate(() => window.meters[0])
    assert(point.peak < 0.94)
    console.log({ start, tick: await tick(), point })
  }
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
