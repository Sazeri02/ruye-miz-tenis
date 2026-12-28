// After npm run release in a checkout with architecture and the native engine.
// CHROME selects Chromium. CAPTURE optionally names an output path prefix.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1' } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  })
  const portrait = !!process.env.PORTRAIT
  const viewport = portrait ? { width: Number(process.env.WIDTH || 390), height: 844 }
    : process.env.SMALL ? { width: 568, height: 320 } : { width: 740, height: 440 }
  const page = await browser.newPage({ viewport })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  // Present one real root frame before swapping to a manually sampled clip.
  await page.addInitScript(large => {
    if (large) localStorage.setItem('ruye.ui.v1', JSON.stringify({ large: true }))
    const pending = new Map()
    let id = 0
    window.requestAnimationFrame = callback => { pending.set(++id, callback); return id }
    window.cancelAnimationFrame = key => pending.delete(key)
    window.drawOnce = () => {
      const callbacks = Array.from(pending.values())
      pending.clear()
      for (const callback of callbacks) callback(performance.now())
    }
  }, !!process.env.LARGE)
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForSelector('canvas', { state: 'attached' })
  const tick = await page.evaluate(async mode => {
    window.drawOnce()
    const tick = document.querySelector('canvas[data-tick]')?.dataset.tick
    const { mount } = await import('/tests/broadcast/fixture.js')
    window.scrub = await mount(document.querySelector('#app'), mode)
    return Number(tick)
  }, process.env.WIDE ? 'wide' : process.env.HIGH ? 'high' : 'routine')
  assert(Number.isFinite(tick), 'Root failed to present an engine tick')
  let contact
  let atImpact
  for (const shot of ['reaction', 'approach', 'contact', 'departure', 'follow', 'contact', 'sideline']) {
    const result = await page.evaluate(shot => window.scrub(shot), shot)
    console.log(result)
    const expected = portrait && shot === 'sideline' ? 'wide' : shot
    assert.equal(result.shot, shot === 'departure' ? 'contact' : expected)
    if (shot === 'departure') {
      assert(Math.abs(result.ndc[0]) < 0.9 && Math.abs(result.ndc[1]) < 0.84)
      assert(Math.abs(result.fov - atImpact) < 0.1, 'Contact zoom surge')
    }
    assert.equal(result.last, result.point - 1, 'Point replay lost the end of the rally')
    if (shot === 'follow') assert.equal(result.tick, result.last, 'Landing never aired before returning to live')
    assert(result.triangles > 0)
    if (shot === 'reaction' || shot === 'sideline') assert.equal(result.tick, result.held)
    if (shot === 'sideline') {
      const [x, y] = result.ndc
      assert(Math.abs(x) <= 0.901 && Math.abs(y) <= 0.881, 'Lost the landing on the cut back to live')
    }
    if (portrait && process.env.HIGH && shot === 'approach') assert.deepEqual(result.hiddenBy, [])
    if (shot === 'follow' || shot === 'approach') {
      const [top, bottom] = result.board
      const y = (1 - result.ndc[1]) / 2
      assert(top > 0.5 ? y < top - 0.018 : y > bottom + 0.018, 'Ball under score')
    }
    if (shot === 'contact') {
      assert.equal(result.tick, result.impact)
      assert.equal(result.tick, result.finalHit)
      const [x, y, z] = result.ndc
      assert(Math.max(Math.abs(x), Math.abs(y)) < 0.2 && Math.abs(z) < 1)
      if (contact) assert.deepEqual(result.ndc, contact, 'Camera moved on rewind')
      contact = result.ndc
      atImpact = result.fov
    }
    if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + shot + '.png' })
  }
  if (process.env.SCAN) {
    // Test visibility on the actual animated player meshes between the
    // rendered stills. No rasterization cost in the intermediate samples.
    const sweep = await page.evaluate(() => {
      const samples = []
      const { duration } = window.scrub(0, false)
      for (let frame = 0; frame / 30 < duration; ++frame) {
        const at = frame / 30
        const { shot, fov, hiddenBy, ndc, tick, board, height } = window.scrub(at, false)
        const x = (1 + ndc[0]) / 2
        const y = (1 - ndc[1]) / 2
        const covered = x < board[2] && y >= board[0] && y <= board[1]
        samples.push({ shot, fov, hiddenBy, ndc, at, tick, covered, height })
      }
      return samples
    })
    if (process.env.CAPTURE) {
      const apex = sweep.reduce((a, b) => a.height >= b.height ? a : b)
      await page.evaluate(at => window.scrub(at), apex.at)
      await page.screenshot({ path: process.env.CAPTURE + 'apex.png' })
    }
    for (const shot of ['approach', 'contact', 'follow']) {
      const frames = sweep.filter(frame => frame.shot === shot)
      const blocked = frames.filter(frame => frame.hiddenBy.length)
      const fields = frames.map(frame => frame.fov)
      console.log('Sweep', shot, frames.length, Math.max(...fields) - Math.min(...fields),
        'score', frames.filter(f => f.covered).length, 'blocked', blocked.length, JSON.stringify(blocked.map(f => f.tick)))
      assert(frames.every(f => Math.abs(f.ndc[0]) < 0.901 && Math.abs(f.ndc[1]) < 0.881))
      assert.equal(frames.filter(f => f.covered).length, 0, 'Ball under score in ' + shot)
      assert(Math.max(...fields) - Math.min(...fields) < 0.1, 'Unstable replay lens during ' + shot)
      assert.equal(blocked.length, 0, 'Player obstructs replay during ' + shot)
      if (shot === 'follow' && process.env.CAPTURE) {
        await page.evaluate(at => window.scrub(at), frames[0].at)
        await page.screenshot({ path: process.env.CAPTURE + 'first-follow.png' })
      }
    }
  }
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
