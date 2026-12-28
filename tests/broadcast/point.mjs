// Run after npm run release. Drive the production entry, including the
// ordinary keyboard serve, pause dialog, render pacer and WASM engine.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const server = await preview({ preview: { host: '127.0.0.1', port: 4215 } })
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()) })
  // Observe the public event tape independently of the replay controller.
  // Forward all input, memory and return values unchanged.
  await page.route('**/wasm/studio.mjs', route => route.fulfill({
    contentType: 'text/javascript',
    body: `
      import init from './studio.mjs?observed'
      export default async function (...args) {
        const game = await init(...args)
        if (typeof window === 'undefined') return game
        window.tape = []
        window.steps = 0
        const step = game._tt_step
        game._tt_step = (...command) => {
          const ptr = step(...command)
          const start = ptr / 8
          const packet = game.HEAPF64
          window.steps++
          for (let i = 0; i < packet[start + 38]; ++i) {
            const at = start + 39 + i * 7
            window.tape.push({ tick: packet[at], kind: packet[at + 1], side: packet[at + 2] })
          }
          return ptr
        }
        return game
      }`,
  }))
  // Step the host display clock only. No injected poses, scores or events.
  await page.addInitScript(() => {
    const queued = new Map()
    let id = 0, clock = 0
    window.requestAnimationFrame = cb => { queued.set(++id, cb); return id }
    window.cancelAnimationFrame = id => queued.delete(id)
    window.step = (delta = 1000 / 15) => {
      clock += delta
      const callbacks = [...queued.values()]
      queued.clear()
      for (const cb of callbacks) cb(clock)
    }
  })
  const button = name => page.getByRole('button', { name, exact: true })
  async function click(name) {
    const rect = await button(name).boundingBox({ timeout: 5000 })
    assert(rect, 'Missing button ' + name)
    await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2)
  }
  async function capture(name) {
    if (process.env.CAPTURE) {
      await page.screenshot({ path: process.env.CAPTURE + name + '.jpg', quality: 86 })
    }
  }
  const live = () => page.evaluate(() => ({
    tick: Number(document.querySelector('canvas').dataset.tick), steps: window.steps,
    score: [...document.querySelectorAll('.tt-points')].map(cell => cell.textContent),
    events: window.tape.length,
  }))
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForFunction(() => !!document.querySelector('canvas'), null, { polling: 100 })
  await page.evaluate(() => { window.step(); window.step() })
  await page.keyboard.press('Space')
  const tape = await page.evaluate(() => {
    for (let i = 0; i < 90 && !window.tape.some(e => e.kind === 5); ++i) window.step()
    return window.tape
  })
  const point = tape.find(e => e.kind === 5)
  assert(point, 'Expected a native point event')
  const impact = tape.filter(e => e.kind === 0 && e.tick < point.tick).at(-1)
  assert(impact, 'Expected a paddle event before the point')
  const bounce = tape.find(e => e.kind === 1 && e.tick > impact.tick && e.tick < point.tick)
  await page.keyboard.press('Escape')
  await page.evaluate(() => window.step())
  const frozen = await live()
  await capture('menu')
  await click('Replay last point')

  async function frame(delta = 1000 / 60) {
    const result = await page.evaluate(async delta => {
      // Paused submissions can write the same tick repeatedly. Wait for
      // the next actual draw without charging GPU waits to the test clock.
      const canvas = document.querySelector('canvas')
      let submitted = false
      const observer = new MutationObserver(() => { submitted = true })
      observer.observe(canvas, { attributes: true, attributeFilter: ['data-presented'] })
      for (let j = 0; j < 600 && !submitted; ++j) {
        window.step(j ? 0 : delta)
        await new Promise(resolve => setTimeout(resolve, 16))
      }
      observer.disconnect()
      const slider = document.querySelector('.tt-review input')
      return {
        submitted, tick: Number(slider?.dataset.tick), offset: slider?.getAttribute('aria-valuetext'),
        speed: document.querySelector('.tt-review-bug span')?.textContent,
      }
    }, delta)
    assert(result.submitted, 'No GPU submission')
    assert.deepEqual(await live(), frozen)
    return result
  }

  const first = await frame()
  assert.equal(first.speed, '0.8×')
  assert.equal(await page.locator('.tt-review-result bdi').textContent(), 'Player ' + (point.side + 1))
  assert.equal(await page.locator('.tt-review-result strong').textContent(), frozen.score.join('–'))
  await capture('approach')
  const slider = await page.getByRole('slider').boundingBox()
  await page.mouse.click(slider.x + slider.width / 4, slider.y + slider.height / 2)
  const scrubbed = await frame()
  assert.equal(scrubbed.speed, 'Still')
  assert(scrubbed.tick > first.tick && scrubbed.tick < impact.tick)
  await click('Contact')
  const hit = await frame()
  assert.equal(hit.offset, '0 ms from contact')
  assert.equal(hit.tick, impact.tick)
  await capture('contact')
  await page.keyboard.press('ArrowLeft')
  assert.equal((await frame()).tick, impact.tick - 1)
  await page.keyboard.press('ArrowRight')
  assert.deepEqual(await frame(), hit)
  await click('Play')
  const slow = await frame()
  assert(parseFloat(slow.speed) > 0 && parseFloat(slow.speed) <= 0.25)
  await capture('slow')
  const moved = await frame(250)
  assert(Math.abs((moved.tick - impact.tick) - parseFloat(slow.speed) * 60) < 1.1)
  assert.equal(await button('Bounce').count(), Number(!!bounce))
  if (bounce) {
    await click('Bounce')
    assert.equal((await frame()).tick, bounce.tick)
    await capture('bounce')
    await click('Play')
    await frame()
  }
  assert.equal((await frame(8000)).tick, point.tick - 1)
  await capture('finish')
  await click('Again')
  assert.equal((await frame()).tick, first.tick)
  for (const [width, height] of [[390, 844], [568, 320], [320, 640]]) {
    await page.setViewportSize({ width, height })
    await click('Contact')
    assert.deepEqual(await frame(), hit)
    assert(await page.locator('.tt-menu').evaluate(dialog => {
      const items = dialog.querySelectorAll('button, input, .tt-review-bug, .tt-review-result')
      return [...items].every(item => {
        const rect = item.getBoundingClientRect()
        return rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight
          && item.scrollWidth <= item.clientWidth + 1
      })
    }), 'Clipped replay controls at ' + width)
    await capture('contact-' + width)
  }
  await page.keyboard.press('Escape')
  await frame()
  assert(await button('Replay last point').evaluate(el => el.matches(':focus')))
  await click('Resume')
  await page.evaluate(() => window.step(5000))
  assert.deepEqual(await live(), frozen)
  // Three 60 Hz frames total an integral 50,000 microseconds. A single
  // 16,666.67 µs interval can straddle a carried simulation remainder.
  await page.evaluate(() => { for (let i = 0; i < 3; ++i) window.step(1000 / 60) })
  const resumed = await live()
  assert.equal(resumed.tick, frozen.tick + 12)
  assert.equal(resumed.steps, frozen.steps + 12)
  assert.deepEqual(errors, [])
  console.log({ frozen, impact, bounce, point, slow, resumed })
} finally {
  await browser?.close()
  await server.close()
}
