// Run with Node from the project root. Pass a tier to inspect the fallback
// lighting. CAPTURE is an optional local path prefix for the WebGL frames.
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const tier = process.argv[2] ?? 'high'
assert.ok(['low', 'medium', 'high'].includes(tier))
const server = await createServer({ server: { host: '127.0.0.1', port: 5189, hmr: false } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 960, height: 640 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()) })

  async function inspect(view) {
    await page.goto(server.resolvedUrls.local[0] + 'tests/integration/paddle/detail.html?render=' + tier + '&' + view)
    const canvas = page.locator('canvas[data-ready]')
    await canvas.waitFor({ timeout: 60000 })
    assert.equal(await canvas.getAttribute('data-ready'), tier)
    if (process.env.CAPTURE) {
      const url = await canvas.evaluate(c => c.toDataURL('image/webp', .94))
      writeFileSync(process.env.CAPTURE + view + '.webp', Buffer.from(url.split(',')[1], 'base64'))
    }
    return canvas.evaluate(c => {
      const gl = c.getContext('webgl2')
      // Two fixed poses. Sample 24 px squares well inside each face, away
      // from the edge bevels and the pressed marks. Green avoids red clipping.
      function patch(x) {
        const bytes = new Uint8Array(24 * 24 * 4)
        gl.readPixels(x - 12, c.height - 215 - 12, 24, 24, gl.RGBA, gl.UNSIGNED_BYTE, bytes)
        let sum = 0
        for (let i = 1; i < bytes.length; i += 4) sum += bytes[i]
        return Math.round(sum / (24 * 24))
      }
      return [[185, 287, 374].map(patch), [580, 665, 754].map(patch)]
    })
  }

  const offAxis = await inspect('pair')
  const reflected = await inspect('gloss')
  console.log({ tier, offAxis, reflected })
  for (const [side, name] of ['red', 'black'].entries()) {
    const [left, center, right] = reflected[side]
    assert.ok(center > Math.max(left, right) + 15, name + ' sweet spot lost its polish')
    assert.ok(center > offAxis[side][1] + 20, name + ' highlight must follow the light')
  }
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
