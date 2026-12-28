// Uses the same playwright-core and Chromium as the architecture entry test.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 4186 } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', entry => {
    if (entry.type() === 'error') errors.push(entry.text())
  })

  async function sample(width, view) {
    await page.setViewportSize({ width, height: width * 9 / 16 })
    await page.goto(server.resolvedUrls.local[0] + 'tests/lighting/court.html?view=' + view)
    await page.waitForSelector(view === 'restore' ? 'canvas[data-frames]' : 'canvas[data-meter]')
    const data = await page.locator('canvas').evaluate(c => ({ ...c.dataset }))
    const profile = new URLSearchParams('view=' + view).get('render')
    const mapped = profile ? profile !== 'low' : width >= 720
    const high = profile ? profile === 'high' : width >= 1280
    assert.equal(data.shadow, String(mapped))
    assert.equal(data.probe, String(mapped))
    assert.equal(Number(data.shadowSize), mapped ? high ? 2048 : 1024 : 0)
    if (view === 'stream') {
      assert.deepEqual(JSON.parse(data.frames), [0, 0, 480, 0, 480, 480])
    } else if (view === 'restore') {
      const { frames, disposed } = JSON.parse(data.frames)
      assert.equal(disposed, 0)
      assert.equal(frames.length, 3)
      for (const [index, f] of frames.entries()) {
        assert.equal(f.lostMap, index > 0)
        assert.equal(f.error, 0)
        assert.equal(f.textures, frames[0].textures)
        assert.equal(f.shadow, 1024)
        assert.deepEqual(f.display, frames[0].display)
      }
    } else if (data.frames) {
      const frames = JSON.parse(data.frames)
      assert.deepEqual(frames.map(f => f.map), [1024, 0, 1024, 0])
      assert(frames.every(f => f.casting === f.enabled))
      assert(frames[0].textures > frames[1].textures)
      assert.deepEqual(frames.slice(0, 2), frames.slice(2))
    }
    if (data.band) {
      console.log('reflected strip', data.band)
      assert(Number(data.band) > 75 && Number(data.band) < 155)
      // The centre line crosses the downward pole of the polished sphere
      // in this 1280 x 720 shot. A subpixel gap can survive the source
      // texture tests and appear only after the GPU converts it to PMREM.
      const minimum = await page.locator('canvas').evaluate(canvas => {
        const gl = canvas.getContext('webgl2')
        const pixels = new Uint8Array(70 * 152 * 4)
        gl.readPixels(340, canvas.height - 566, 70, 152, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
        let weakest = Infinity
        for (let y = 0; y < 152; y++) {
          const row = []
          for (let x = 0; x < 70; x++) {
            const i = 4 * (y * 70 + x)
            row.push(.2126 * pixels[i] + .7152 * pixels[i + 1] + .0722 * pixels[i + 2])
          }
          row.sort((a, b) => a - b)
          weakest = Math.min(weakest, row.at(-1) - row[35])
        }
        return weakest
      })
      console.log('weakest reflected line contrast', minimum)
      assert(minimum > 2, 'dropout in the reflected centre line')
    }
    if (data.cut) {
      const cut = JSON.parse(data.cut)
      const peak = Math.max(...cut.slice(1).map((value, index) => value - cut[index]))
      assert(peak < 5.6)
      assert(cut.at(-1) - cut[0] > 17)
      console.log('edge', peak, cut[0], cut.at(-1))
    }
    if (data.torso) {
      const [first, clear, last] = JSON.parse(data.torso)
      assert.deepEqual(first, last)
      assert(luma(clear) - luma(first) > 4)
      console.log('torso', data.torso)
    }
    console.log(width, view, data.stripe || data.wide || data.meter)
    if (process.env.CAPTURE) {
      const suffix = view.replace(/[^a-zA-Z0-9-]/g, '-')
      await page.screenshot({ path: process.env.CAPTURE + width + '-' + suffix + '.png' })
    }
    return JSON.parse(data.stripe || data.wide || data.meter)
  }

  const luma = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b
  const means = []
  for (const width of [640, 960, 1440]) {
    const rgb = await sample(width, 'meter')
    assert(rgb.every(card => Math.max(...card) - Math.min(...card) <= 4), 'colour cast on neutral paint')
    const cards = rgb.map(luma)
    assert.equal(cards.length, 12)
    assert(Math.min(...cards) > 115 && Math.max(...cards) < 160)
    assert(Math.max(...cards) - Math.min(...cards) < 10)
    means.push(cards.reduce((a, b) => a + b, 0) / cards.length)
  }
  assert(Math.max(...means) - Math.min(...means) < 5)

  // An even tabletop can hide a steep gradient across a player's
  // face. Match the two ends separately at each lateral position.
  for (const surface of ['cool', 'teal']) {
    const profiles = []
    for (const width of [640, 960, 1440]) {
      const rgb = await sample(width, 'vertical&court=' + surface)
      assert.equal(rgb.length, 6)
      const y = rgb.map(luma)
      assert(Math.min(...y) > 77 && Math.max(...y) < 98, 'service lane exposure')
      assert(Math.max(...y) - Math.min(...y) < 14, 'lateral falloff')
      for (let i = 0; i < y.length; i += 2) assert(Math.abs(y[i] - y[i + 1]) < 2, 'unbalanced ends')
      profiles.push(y)
    }
    for (let i = 0; i < 6; i++) {
      const y = profiles.map(row => row[i])
      assert(Math.max(...y) - Math.min(...y) < 6, 'service lane changed across quality tiers')
    }
  }

  const green = []
  for (const mm of [-1, 1, 12, 36]) {
    green.push((await sample(640, 'edge&mm=' + mm))[1])
  }
  assert(Math.abs(green[1] - green[0]) < 15)
  assert(green[3] - green[1] > 25 && green[1] < green[2] && green[2] <= green[3])
  const hdr = await sample(640, 'edge&mm=1&hdr')
  assert(Math.abs(hdr[1] - green[1]) < 18)
  const direct = await sample(640, 'floor')
  const linear = await sample(640, 'floor&hdr')
  assert(Math.abs(direct.floor[0][0] - linear.floor[0][0]) < 10)

  for (const width of [640, 960]) {
    for (const surface of ['cool', 'teal']) {
      const { fraction, dips, readings } = await sample(width, 'wide&court=' + surface)
      assert(fraction > 0.31 && fraction < 0.32)
      assert.equal(readings.length, 17)
      assert(Math.min(...readings.map(luma)) > 185)
      assert(Math.min(...dips) >= 6 && Math.max(...dips) < 24)
    }
  }
  for (const profile of ['low', 'medium', 'high']) {
    const { ball, table } = await sample(960, 'play&render=' + profile)
    assert(luma(ball) > luma(table) + 65)
  }
  for (const tier of ['medium', 'high']) await sample(960, 'penumbra&court=cool&render=' + tier)
  for (const surface of ['cool', 'teal']) await sample(1280, 'probe&boards&court=' + surface)
  await sample(1280, 'probe&boards&court=cool&render=medium')
  const banks = await page.evaluate(async () => (await import('/tests/lighting/reflectionMeter.ts')).readBanks())
  for (const { open, covered, blocked, error } of banks) {
    console.log('reflected banks', { open, covered })
    assert.equal(error, 0)
    assert(open.every(v => v > 80), 'misplaced specular highlight')
    assert(covered[blocked] < open[blocked] / 2, 'ceiling shines through deck')
    assert(covered.every((v, i) => i === blocked || v > 80), 'deck blocks clear path')
  }
  await sample(640, 'torso')
  await sample(960, 'stream')
  await sample(960, 'switch')
  await sample(960, 'restore')
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
