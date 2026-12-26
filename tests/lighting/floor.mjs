import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 4189, hmr: false } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()) })
  const samples = []
  for (const tier of ['low', 'medium', 'high']) {
    const url = server.resolvedUrls.local[0] + 'tests/lighting/court.html?view=penumbra&court=cool&render=' + tier
    await page.goto(url)
    const canvas = page.locator('canvas[data-cut]')
    await canvas.waitFor({ timeout: 60000 })
    const y = JSON.parse(await canvas.getAttribute('data-cut'))
    const gradient = y.slice(1).map((v, i) => v - y[i])
    assert(Math.max(...gradient) < 3.3, tier + ' abrupt floor shadow')
    assert(y.at(-1) - y[0] >= 17, tier + ' washed-out floor shadow')
    samples.push(y)
    console.log(JSON.stringify({ tier, y, peak: Math.max(...gradient), contrast: y.at(-1) - y[0] }))
    if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + tier + '.png' })
  }
  await page.goto(server.resolvedUrls.local[0] + 'tests/lighting/court.html?view=deck&court=cool&render=low')
  const deck = page.locator('canvas[data-deck]')
  await deck.waitFor({ timeout: 60000 })
  const [back, front] = JSON.parse(await deck.getAttribute('data-deck'))
  console.log('deck', back, front)
  assert(back[0] - front[0] >= 2 && back[1] - front[1] >= 2, 'missing stronger bank')
  assert(back.at(-1) === 0 && front.at(-1) === 0, 'unbounded footprint')
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + 'deck.png' })
  const [low, medium, high] = samples
  const distance = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])))
  assert(distance(low, medium) < 5)
  assert(distance(medium, high) < 3)
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
