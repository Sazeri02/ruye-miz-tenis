// Run with node tests/cloth/rally.mjs after npm run wasm.
// Isolate the game loop and both skinned ensembles from arena rendering.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 5189 } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  for (const [width, height, side, cadence, frame, angle] of [
    [820, 480, 0, 'rate=15', 32, 76],
    [820, 480, 1, 'rate=60&collar', 121, 164],
    [390, 640, 1, 'rate=15', 32, 17],
    [390, 640, 0, 'mixed&collar', 134, -36],
  ]) {
    await page.setViewportSize({ width, height })
    const path = 'tests/cloth/?native&knit&audit&belt&side=' + side +
      '&' + cadence + '&angle=' + angle + '&frame=' + frame
    await page.goto(server.resolvedUrls.local[0] + path, { timeout: 90000 })
    assert.deepEqual(errors, [])
    const canvas = page.locator('canvas[data-frame="' + frame + '"]')
    const data = await canvas.evaluate(c => ({ ...c.dataset }))
    assert.equal(Number(data.side), side)
    assert.equal(data.knit, 'textile/albedo')
    assert.ok(Number(data.dropped) >= 0)
    const ticks = data.contacts.split(',').map(Number)
    assert.ok(ticks.length >= 3 && ticks.every((t,i) => t > (ticks[i-1] ?? 0) && t <= Number(data.tick)))
    const faces = JSON.parse(data.audit)
    assert.deepEqual(faces.map(f => f.name), ['jersey', 'shorts'])
    for (const f of faces) {
      assert.ok(f.checked > 0)
      assert.equal(f.reversed + f.collapsed, 0)
    }
    const count = (frame+1)*(width >= 768 ? 48 : 32)
    const {top, middle, lower} = JSON.parse(data.belt)
    assert.equal(top.checked, count)
    for (const row of [top, middle, lower]) {
      assert.equal(row.checked + row.missed, count)
      assert.ok(row.minimumMm > 1)
      assert.equal(row.inside, 0)
    }
    if (cadence.includes('collar')) {
      const neck = JSON.parse(data.neck)
      assert.equal(neck.checked, 2*count)
      assert.equal(neck.missed + neck.inside, 0)
      assert.ok(neck.minimumMm > 1)
    }
    if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + width + '-' + side + '.png' })
    console.log({ width, side, ticks, dropped: data.dropped, top, middle, lower, neck: data.neck })
  }
} finally {
  await browser?.close()
  await server.close()
}
