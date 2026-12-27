// Run with node tests/cloth/rally.mjs after npm run wasm.
// Isolate the game loop and both skinned ensembles from arena rendering.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

function checkLegs(data, samplesPerRing) {
  const legs = JSON.parse(data.legs)
  assert.equal(legs.length, 2)
  for (const leg of legs) {
    assert.equal(leg.checked, 4*samplesPerRing)
    assert.ok(leg.minimumMm > 1)
  }
}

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
    const path = 'tests/cloth/?native&knit&audit&legs&belt&side=' + side +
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
    checkLegs(data, count)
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
    console.log({ width, side, ticks, dropped: data.dropped, top, middle, lower, legs: data.legs, neck: data.neck })
  }
  // Optional 25 fps close-up. Capture the WebGL canvas immediately after
  // drawing, before the browser discards the drawing buffer.
  const dir = process.env.SEQUENCE
  if (dir) {
    await mkdir(dir, { recursive: true })
    await page.setViewportSize({ width: 800, height: 680 })
    await page.goto(server.resolvedUrls.local[0] +
      'tests/cloth/?native&knit&audit&legs&sequence&rate=25&angle=-54&frame=0')
    const canvas = page.locator('canvas[data-frame]')
    const frames = []
    for (let frame = 1; frame <= 64; frame++) {
      const { png, data } = await canvas.evaluate(c => {
        c.dispatchEvent(new Event('cloth:step'))
        return { png: c.toDataURL('image/png'), data: { ...c.dataset } }
      })
      assert.equal(Number(data.frame), frame)
      assert.equal(Number(data.dropped), 0)
      checkLegs(data, (frame+1)*48)
      for (const face of JSON.parse(data.audit)) assert.equal(face.reversed + face.collapsed, 0)
      await writeFile(join(dir, String(frame).padStart(3,'0')+'.png'), Buffer.from(png.split(',')[1], 'base64'))
      frames.push(data)
    }
    assert.ok(frames.at(-1).contacts.split(',').length >= 3)
    assert.deepEqual(errors, [])
    await writeFile(join(dir, 'data.json'), JSON.stringify(frames, null, 2))
    console.log('Captured native sequence', dir, frames.length, frames.at(-1))
  }
} finally {
  await browser?.close()
  await server.close()
}
