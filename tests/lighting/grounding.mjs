import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 4191, hmr: false } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 800, height: 450 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()) })
  const venue = process.argv[2] ?? 'blue'
  const tiers = process.argv.length > 3 ? process.argv.slice(3) : ['medium', 'low', 'high']
  let reference
  for (const tier of tiers) {
    assert(['low', 'medium', 'high'].includes(tier))
    const url = server.resolvedUrls.local[0] + 'tests/lighting/angles.html?render=' + tier + '&venue=' + venue
    await page.goto(url)
    await page.waitForSelector('canvas[data-angles]', { timeout: 60000 })
    async function capture(name) {
      if (process.env.CAPTURE) await page.screenshot({
        path: process.env.CAPTURE + [venue, tier, name].join('-') + '.jpg', quality: 94,
      })
    }
    const pads = []
    for (const offset of [0, -0.06, 0.06, 0]) {
      pads.push(await page.evaluate(z => window.inspectPad(z), offset))
      if (pads.length === 1) await capture('pad')
    }
    console.log(venue, tier, 'pad pan', pads)
    assert.deepEqual(pads[0], pads.at(-1), 'returning lens changed the support shadow')
    for (const profile of pads) {
      assert(profile[1] < 0.6 * profile.at(-1), 'bright ring next to the pad')
      assert(profile.every((v, i) => i === 0 || v >= profile[i - 1]), 'reversed pad falloff')
      assert(profile.every((v, i) => Math.abs(v - pads[0][i]) <= 4), 'contact shifted during pan')
    }
    const edges = {}
    for (const [pose, roll, lift] of [
      ['flat', 0, 0], ['inside', 0.38, 0], ['outside', -0.38, 0], ['lift', 0, 0.11],
    ]) {
      edges[pose] = await page.evaluate(([roll, lift]) => {
        window.inspectShoe(0, lift, roll)
        return window.soleEdge()
      }, [roll, lift])
      await capture(pose)
    }
    console.log(venue, tier, 'shoe edge', edges)
    const { flat, inside, outside, lift } = edges
    assert(inside[0] - outside[0] >= 6, 'roll lost the loaded side')
    assert(lift[0] - flat[0] > 18, 'sole failed to release on lift')
    assert(Math.abs(lift.at(-1) - flat.at(-1)) <= 3, 'contact darkened distant floor')
    // High blends into a linear intermediate. Check against the same
    // landmarks on the direct path, including the dark toe of the curve.
    const levels = [...pads[0], ...flat, ...inside, ...outside, ...lift]
    reference ??= levels
    assert(levels.every((v, i) => Math.abs(v - reference[i]) <= 6), 'contact drift between tiers')
  }
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
