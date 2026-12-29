// After npm run release, run node tests/audio/live.mjs. With an active
// gameplay engine and keyboard controls, add --play to exercise a serve.
// Use --compact for a 320 by 180 low tier on software renderers.
// Add --no-worker to test a browser policy that blocks the audio worker.
// Use --stalled-worker to simulate an accepted but unanswered message.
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
  const compact = process.argv.includes('--compact')
  const viewport = compact ? { width: 320, height: 180 } : { width: 960, height: 540 }
  const page = await browser.newPage({ viewport })
  page.setDefaultTimeout(120000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()) })

  // Mirror only the game output. The worklet has no outputs.
  // The test plays no second copy and never opens a microphone.
  await page.addInitScript(() => {
    window.meters = []
    window.cues = []
    // Identify the scheduled bank layers as well as measuring output.
    // The longest one-shots and looping background cannot stand in for
    // an actual service impact, even if they produce a louder peak.
    let roomStarted = Infinity
    let fullRoom = Infinity
    let bufferedUntil = 0
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...args) {
      const result = start.apply(this, args)
      if (this.loop) {
        roomStarted = Math.min(roomStarted, this.context.currentTime)
        if (this.buffer.duration > 3) fullRoom = this.context.currentTime
      } else if (this.buffer) {
        const when = args[0] ?? 0
        const end = Math.max(when, this.context.currentTime) + this.buffer.duration / this.playbackRate.value
        bufferedUntil = Math.max(bufferedUntil, end)
        window.cues.push({
          when,
          ms: Math.round(1000 * this.buffer.duration),
          tick: Number(document.querySelector('canvas[data-tick]')?.dataset.tick),
          leadMs: Math.round(1000 * (when - this.context.currentTime))
        })
      }
      return result
    }
    // Forward only levels and clock counts, never sample data. Measuring
    // on the audio thread keeps coverage independent of WebGL frame time.
    const meterCode = `
      registerProcessor('court-meter', class extends AudioWorkletProcessor {
        constructor(options) {
          super()
          this.attachment = options.processorOptions.attachment
        }
        preAttachment = 0
        empty = 0
        rewound = 0
        lastEmpty = 0
        lastRewind = 0
        firstFrame = -1
        frames = 0
        peak = 0
        left = 0
        right = 0
        count = 0
        missed = 0
        previous = -1
        lastGap = 0
        process([input]) {
          // Chromium can label the first callback with a frame from
          // module compilation, before this node existed. Report such a
          // block separately. Once observation starts, check every gap.
          if (this.firstFrame < 0 && currentFrame < this.attachment) {
            this.preAttachment++
            return true
          }
          if (input.length === 0) {
            this.empty++
            this.lastEmpty = currentFrame / sampleRate
            return true
          }
          if (this.firstFrame < 0) this.firstFrame = currentFrame
          const [l, r] = input
          if (this.previous >= 0 && currentFrame < this.previous) {
            this.rewound++
            this.lastRewind = this.previous / sampleRate
          }
          if (this.previous >= 0 && currentFrame > this.previous) {
            this.missed += currentFrame - this.previous
            this.lastGap = currentFrame / sampleRate
          }
          this.previous = currentFrame + l.length
          for (let i = 0; i < l.length; i++) {
            const right = r ? r[i] : 0
            this.peak = Math.max(this.peak, Math.abs(l[i]), Math.abs(right))
            this.left += l[i] * l[i]
            this.right += right * right
          }
          this.count += l.length
          this.frames++
          if (this.count >= 4096) {
            this.port.postMessage({
              time: this.previous / sampleRate, peak: this.peak,
              left: Math.sqrt(this.left / this.count), right: Math.sqrt(this.right / this.count),
              empty: this.empty, rewound: this.rewound, lastRewind: this.lastRewind, lastEmpty: this.lastEmpty,
              attachedAt: this.attachment / sampleRate, firstAt: this.firstFrame / sampleRate,
              preAttachment: this.preAttachment, frames: this.frames, missed: this.missed, lastGap: this.lastGap
            })
            this.left = this.right = this.count = 0
          }
          return true
        }
      })
    `
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (...args) {
      const result = connect.apply(this, args)
      const ctx = this.context
      if (args[0] !== ctx.destination) return result
      window.measureThrough = () => Math.max(ctx.currentTime, bufferedUntil)
      const stats = { roomAge: 0, peak: 0, left: 0, right: 0, frames: 0, missed: 0 }
      window.meters.push(stats)
      const url = URL.createObjectURL(new Blob([meterCode], { type: 'text/javascript' }))
      ctx.audioWorklet.addModule(url).then(() => {
        const meter = new AudioWorkletNode(ctx, 'court-meter', {
          numberOfOutputs: 0, processorOptions: { attachment: Math.round(ctx.currentTime * ctx.sampleRate) }
        })
        meter.port.onmessage = ({ data }) => {
          // Chromium can leave the worklet idle after a menu click
          // and before room installation. Report the uncovered span and
          // fail for any gap overlapping continuous venue playback.
          Object.assign(stats, data, {
            roomAge: Math.max(0, data.time - roomStarted),
            roomStarted, fullRoom, fullAge: Math.max(0, data.time - fullRoom),
            gapInRoom: Math.max(data.lastGap, data.lastRewind, data.lastEmpty) > roomStarted
          })
        }
        connect.call(this, meter)
      }).finally(() => URL.revokeObjectURL(url))
      return result
    }
  })
  const stalled = process.argv.includes('--stalled-worker')
  const noWorker = stalled || process.argv.includes('--no-worker')
  if (noWorker) {
    await page.addInitScript(stalled => {
      window.audioBlocked = 0
      window.Worker = class extends Worker {
        constructor(url, options) {
          const audio = String(url).includes('space.worker-')
          if (audio) {
            window.audioBlocked++
            if (!stalled) throw new DOMException('Audio worker blocked for test', 'SecurityError')
          }
          super(url, options)
          if (audio && stalled) this.postMessage = () => {}
        }
      }
    }, stalled)
  }
  await page.goto(server.resolvedUrls.local[0] + (compact ? '?render=low' : ''))
  const tick = () => page.locator('canvas[data-tick]').evaluate(c => Number(c.dataset.tick))
  await page.waitForFunction(() => +document.querySelector('canvas[data-tick]')?.dataset.tick > 8)
  assert.equal(await page.evaluate(() => window.meters.length), 0, 'Sound before gesture')
  const menu = page.getByRole('button', { name: 'Pause match', exact: true })
  const hasMenu = await menu.count() > 0
  if (hasMenu) await menu.click()
  else await page.mouse.click(viewport.width / 2, viewport.height / 2)
  // A menu transient can satisfy an RMS check for one frame. Inspect
  // the sustained bed after its fade and the click have both finished.
  await page.waitForFunction(() => window.meters.some(s =>
    s.roomAge > 0.65 && s.left > 0.002 && s.right > 0.002))
  const bed = await page.evaluate(() => window.meters)
  if (noWorker) {
    const blocked = await page.evaluate(() => window.audioBlocked)
    assert.equal(blocked, 1, 'Expected exactly one blocked venue worker')
    assert(bed[0].roomStarted < (stalled ? 4 : 0.5), 'Fallback left the hall silent')
    await page.waitForFunction(() => window.meters[0]?.fullAge > 0.65)
    const complete = await page.evaluate(() => window.meters[0])
    console.log({ complete })
    assert(complete.left > 0.001 && complete.right > 0.001, 'Lost the room after handoff')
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
    await page.mouse.click(viewport.width / 2, viewport.height / 2)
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
    assert(cues[racket].when < cues[board].when, 'Bounce scheduled before the strike')
    assert(cues[racket].leadMs <= 56 && cues[board].leadMs <= 56, 'Contact scheduled too far ahead')
    assert(point.peak > 0.1 && point.peak < 0.94, 'Missing or clipped service')
  }
  // The worklet reports in 4096-sample batches. Wait for a report covering
  // this snapshot and all one-shots already queued, including their tails.
  const through = await page.evaluate(() => window.measureThrough())
  assert(Number.isFinite(through), 'Invalid buffered audio end time')
  await page.waitForFunction(end => window.meters[0].time >= end, through)
  const final = await page.evaluate(() => window.meters[0])
  console.log({ through, final })
  assert.equal(final.gapInRoom, false, 'Discontinuity during venue playback ' + JSON.stringify(final))
  assert(final.peak < 0.94, 'Clipped audio in the buffered tail')
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
