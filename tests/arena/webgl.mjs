import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer, preview } from 'vite'

// Run from the repository root. Add --app after npm run release to exercise
// the built game as well as the deterministic geometry and camera fixtures.
const local = { host: '127.0.0.1', port: 0 }
const browser = await chromium.launch({
  executablePath: process.env.CHROME || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader'],
})
const errors = []
async function open(url, width = 1280, height = 720) {
  // A new document for each pose prevents hash-only navigations reusing a
  // previous WebGL scene, and exercises resource teardown between views.
  const page = await browser.newPage({ viewport: { width, height } })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text())
  })
  await page.goto(url)
  return page
}

let server
try {
  server = await createServer({ server: local })
  await server.listen()
  const fixture = new URL('tests/arena/', server.resolvedUrls.local[0])
  for (const venue of ['blue', 'graphite']) {
    for (const shot of [
      'uploads',
      'galleryUploads',
      'ribbon',
      'thread',
      'ink',
      'reflection',
      'stripe',
      'borders',
      'apron',
      'shadow',
      'cuts',
      'galleryCuts',
    ]) {
      const page = await open(fixture.href + '?venue=' + venue + '#' + shot)
      const data = await page.locator('canvas[data-stats]').evaluate((c) => ({ ...c.dataset }))
      assert.ok(data[shot], `Missing ${shot} measurement for ${venue}`)
      const result = JSON.parse(data[shot])
      console.log(venue, shot, result)
      if (shot === 'uploads' || shot === 'galleryUploads') {
        const compact = shot === 'galleryUploads'
        assert.deepEqual(result.gaze, { calls: 2, bytes: compact ? 320 : 192 })
        assert.ok(result.track.calls > 0 && result.track.calls <= 3)
        assert.ok(result.track.bytes > 0 && result.track.bytes <= (compact ? 5120 : 12288))
        // The articulated official hands occupy one additional small instance batch.
        assert.ok(result.celebrate.calls > 0 && result.celebrate.calls <= 7)
        assert.ok(result.celebrate.bytes > 0 && result.celebrate.bytes <= (compact ? 13312 : 20480))
        assert.deepEqual(result.held, { calls: 0, bytes: 0 })
        assert.deepEqual(result.paused, { calls: 0, bytes: 0 })
      } else if (shot === 'ribbon') {
        assert.equal(result.sampled, 576)
        assert.equal(result.visible, 576)
        assert.ok(result.worst > 80)
        assert.equal(result.strokes, 36)
        assert.ok(result.weakestStroke > 80)
      } else if (shot === 'thread') {
        assert.deepEqual(result, [
          [1, 1120],
          [0, 0],
          [1, 1120],
        ])
      } else if (shot === 'ink') {
        assert.equal(result.samples, 66)
        assert.ok(result.worst > 8)
      } else if (shot === 'reflection') {
        assert.ok(result.peak < 255, 'clipped reflection sample')
        assert.ok(result.paint > 0 && result.bare - result.paint > 8, 'missing matte ink finish')
        assert.ok(result.plain > 0 && result.polished - result.plain > 15, 'missing footwork polish')
      } else if (shot === 'shadow') {
        assert.deepEqual(result.sort(), ['apron-block-shadow', 'table-frame'])
      } else if (shot === 'stripe') {
        assert.ok(result.sampled >= 50)
        assert.equal(result.visible, result.sampled)
      } else if (shot === 'borders') {
        // Centre, end, side at 2 px/mm for the two opposite halves.
        assert.deepEqual(result.widths, [6, 40, 40, 6, 40, 40])
        assert.equal(result.sampled, 3024)
        assert.equal(result.visible, result.sampled)
      } else if (shot === 'apron') {
        assert.equal(result.sampled, 1040)
        assert.equal(result.leaked, 0)
      } else {
        assert.equal(result.length, 6)
        if (shot === 'galleryCuts') {
          assert.equal(result[3].shot, 'celebration')
          assert.ok(result[0].triangles < 42000)
        } else assert.ok(result[0].triangles < 62000)
        for (const frame of result) {
          assert.equal(frame.changed, 0)
          assert.ok(frame.triangles > 0 && frame.triangles < frame.total)
          assert.ok(frame.total < 250000)
        }
      }
      await page.close()
    }
  }
  if (process.argv.includes('--app')) {
    await server.close()
    server = await preview({ preview: local })
    for (const venue of ['blue', 'graphite']) {
      const page = await open(server.resolvedUrls.local[0] + '?venue=' + venue, 960, 540)
      await page.waitForFunction(() => Number(document.querySelector('canvas')?.dataset.presented) > 1)
      const png = await page.screenshot()
      const ratio = await page.evaluate(async (data) => {
        const frame = new Image()
        frame.src = 'data:image/png;base64,' + data
        await frame.decode()
        const canvas = document.createElement('canvas')
        canvas.width = frame.width
        canvas.height = frame.height
        const ctx = canvas.getContext('2d')
        ctx.drawImage(frame, 0, 0)
        // A 100 × 50 patch of central court. Ignore small occlusions by
        // the net, white centre line, a server's hand or a moving ball.
        const pixels = ctx.getImageData(430, 267, 100, 50).data
        let blue = 0
        for (let i = 0; i < pixels.length; i += 4)
          if (pixels[i + 2] - pixels[i] > 80 && pixels[i + 2] - pixels[i + 1] > 36) blue++
        return blue / (pixels.length / 4)
      }, png.toString('base64'))
      console.log(venue, 'central blue fraction', ratio)
      assert.ok(venue === 'blue' ? ratio > 0.45 : ratio < 0.12)
      await page.close()
    }
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await server?.close()
}
