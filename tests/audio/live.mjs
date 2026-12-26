// After npm run release, run node tests/audio/live.mjs. With an active
// gameplay engine and keyboard controls, add --play to exercise a serve.
// Add --no-worker to test a browser policy that blocks the audio worker.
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
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()) })

  // Mirror only the game output. A disconnected analyser still measures
  // its input, so the test never plays a second copy or opens a microphone.
  await page.addInitScript(() => {
    window.meters = []
    window.cues = []
    // Identify the scheduled bank layers as well as measuring output.
    // The longest one-shots and looping background cannot stand in for
    // an actual service impact, even if they produce a louder peak.
    let roomStarted = Infinity
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      const result = start.apply(this, args)
      if (this.loop) roomStarted = this.context.currentTime
      else if (this.buffer) {
        window.cues.push({
          ms: Math.round(1000 * this.buffer.duration),
          tick: Number(document.querySelector('canvas[data-tick]')?.dataset.tick),
          leadMs: Math.round(1000 * ((args[0] ?? 0) - this.context.currentTime))
        })
      }
      return result
    }
    const capacity = 32768
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (...args) {
      const result = connect.apply(this, args)
      const ctx = this.context
      if (args[0] !== ctx.destination) return result
      const splitter = ctx.createChannelSplitter(2)
      connect.call(this, splitter)
      const ears = [0, 1].map(i => {
        const analyser = ctx.createAnalyser()
        analyser.fftSize = capacity
        splitter.connect(analyser, i)
        const data = new Float32Array(analyser.fftSize)
        return count => {
          analyser.getFloatTimeDomainData(data)
          let max = 0, sum = 0
          for (let j = data.length - count; j < data.length; j++) {
            max = Math.max(max, Math.abs(data[j]))
            if (j >= data.length - 8192) sum += data[j] ** 2
          }
          return { max, rms: Math.sqrt(sum / 8192) }
        }
      })
      const stats = { roomAge: 0, peak: 0, left: 0, right: 0, frames: 0, largestGap: 0, missed: 0 }
      window.meters.push(stats)
      let previous = Math.round(ctx.currentTime * ctx.sampleRate)
      const read = () => {
        const samples = Math.round(ctx.currentTime * ctx.sampleRate)
        const gap = samples - previous
        stats.largestGap = Math.max(stats.largestGap, gap)
        stats.missed += Math.max(0, gap - capacity)
        previous = samples
        // Include guard samples at render-quantum boundaries. Keep the
        // RMS horizon short while covering the entire gap for peaks.
        const count = Math.min(capacity, Math.max(8192, gap + 512))
        const [l, r] = ears.map(f => f(count))
        stats.peak = Math.max(stats.peak, l.max, r.max)
        stats.left = l.rms
        stats.right = r.rms
        stats.roomAge = Math.max(0, ctx.currentTime - roomStarted)
        stats.frames++
        requestAnimationFrame(read)
      }
      read()
      return result
    }
  })
  const noWorker = process.argv.includes('--no-worker')
  if (noWorker) {
    await page.addInitScript(() => {
      window.audioBlocked = 0
      window.Worker = class extends Worker {
        constructor(url, options) {
          if (String(url).includes('space.worker-')) {
            window.audioBlocked++
            throw new DOMException('Audio worker blocked for test', 'SecurityError')
          }
          super(url, options)
        }
      }
    })
  }
  await page.goto(server.resolvedUrls.local[0])
  const tick = () => page.locator('canvas[data-tick]').evaluate(c => Number(c.dataset.tick))
  await page.waitForFunction(() => +document.querySelector('canvas[data-tick]')?.dataset.tick > 8)
  assert.equal(await page.evaluate(() => window.meters.length), 0, 'Sound before gesture')
  const menu = page.getByRole('button', { name: 'Pause match', exact: true })
  const hasMenu = await menu.count() > 0
  if (hasMenu) await menu.click()
  else await page.mouse.click(480, 270)
  // A menu transient can satisfy an RMS check for one frame. Inspect
  // the sustained bed after its fade and the click have both finished.
  await page.waitForFunction(() => window.meters.some(s =>
    s.roomAge > 0.65 && s.left > 0.002 && s.right > 0.002))
  const bed = await page.evaluate(() => window.meters)
  if (noWorker) {
    const blocked = await page.evaluate(() => window.audioBlocked)
    assert.equal(blocked, 1, 'Expected exactly one blocked venue worker')
  }
  assert.equal(bed.length, 1)
  assert(bed[0].left > 0.001 && bed[0].right > 0.001)
  assert(bed[0].peak < 0.1, 'Unexpected foreground audio before serve')
  console.log({ bed })
  if (hasMenu) {
    const frozen = await tick()
    await page.getByRole('dialog', { name: 'Match paused' }).getByRole('button', { name: 'Resume' }).click()
    await page.waitForFunction(t => Number(document.querySelector('canvas[data-tick]').dataset.tick) > t, frozen)
    const ui = await page.evaluate(() => window.cues.filter(c => c.ms === 50))
    assert.equal(ui.length, 2, 'Expected one click each on pause and resume')
    assert.equal(ui[0].tick, ui[1].tick, 'Simulation ran while paused')
    console.log({ ui })
  }
  if (play) {
    const start = await tick()
    await page.keyboard.down('Space')
    await page.waitForFunction(t => +document.querySelector('canvas[data-tick]').dataset.tick > t + 30, start)
    await page.keyboard.up('Space')
    await page.waitForFunction(t => Number(document.querySelector('canvas[data-tick]').dataset.tick) > t + 360, start)
    const { point, cues } = await page.evaluate(() => ({
      point: window.meters[0], cues: window.cues
    }))
    console.log({ start, tick: await tick(), point, cues })
    const racket = cues.findIndex(c => c.ms === 110 && c.tick >= start)
    const board = cues.findIndex(c => c.ms === 160 && c.tick >= start)
    assert(racket >= 0 && board > racket, 'Expected a racket strike followed by a bounce')
    assert(cues[racket].leadMs <= 56 && cues[board].leadMs <= 56, 'Contact scheduled too far ahead')
    assert(point.peak > 0.1 && point.peak < 0.94, 'Missing or clipped service')
  }
  assert.equal(await page.evaluate(() => window.meters[0].missed), 0,
    'Audio output was unobserved between slow presentation frames')
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
