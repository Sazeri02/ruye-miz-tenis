import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { presented } from './presented.mjs'

const server = await preview({ preview: { host: '127.0.0.1', port: 4173 } })
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader']
  })
  const errors = []
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } })
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()) })
  const downloads = []
  page.on('response', r => { if (r.url().endsWith('.wasm')) downloads.push(r.status()) })
  await page.goto(server.resolvedUrls.local[0])
  let last = 0
  for (const [width, height] of [[960, 540], [390, 844]]) {
    await page.setViewportSize({ width, height })
    const started = performance.now()
    try {
      await page.waitForFunction(presented, { last, width, height }, { timeout: 45000 })
    } catch (error) {
      const snapshot = await page.evaluate(() => {
        const c = document.querySelector('canvas[data-tick]')
        return c ? { ...c.dataset, css: [c.clientWidth, c.clientHeight], buffer: [c.width, c.height] }
          : { canvas: false }
      }).catch(() => null)
      console.error({ last, width, height, snapshot, errors, downloads })
      throw error
    }
    const readyMs = Math.round(performance.now() - started)
    const result = await page.locator('canvas[data-tick]').evaluate(c => ({
      tick: Number(c.dataset.tick), submitted: Number(c.dataset.presented),
      buffer: [c.width, c.height], width: c.clientWidth, height: c.clientHeight,
      webgl: !!c.getContext('webgl2'), presenter: c.dataset.presenter
    }))
    // Inspect the central court, excluding score graphics in the screen corners.
    const png = await page.screenshot()
    const lit = await page.evaluate(async base64 => {
      const frame = new Image()
      frame.src = 'data:image/png;base64,' + base64
      await frame.decode()
      const ctx = document.createElement('canvas').getContext('2d')
      ctx.drawImage(frame, frame.width * .3, frame.height * .4,
        frame.width * .4, frame.height * .2, 0, 0, 64, 32)
      const data = ctx.getImageData(0, 0, 64, 32).data
      let count = 0
      for (let i = 0; i < data.length; i += 4) {
        if (Math.max(data[i], data[i+1], data[i+2]) > 18) count++
      }
      return count / 2048
    }, png.toString('base64'))
    console.log({ ...result, readyMs, lit })
    assert(lit > .35, 'Court appears unlit')
    assert.equal(result.height, height)
    assert(result.webgl)
    last = result.tick
    if (process.env.CAPTURE) (await import('node:fs')).writeFileSync(process.env.CAPTURE + width + '.png', png)
  }
  if (await page.getByRole('button', { name: 'Pause match' }).count()) {
    const readTick = () => page.locator('canvas[data-tick]').evaluate(c => Number(c.dataset.tick))
    await page.keyboard.press('Escape')
    const menu = page.getByRole('dialog', { name: 'Match paused' })
    await menu.waitFor()
    const frozen = await readTick()
    await menu.getByRole('button', { name: 'Restart match' }).click()
    await page.getByRole('button', { name: 'Keep playing' }).click()
    assert.equal(await readTick(), frozen)
    await menu.getByRole('button', { name: 'Resume' }).click()
    await page.waitForFunction(prev => Number(document.querySelector('canvas[data-tick]').dataset.tick) > prev, frozen)
    await page.keyboard.press('Escape')
    await menu.getByRole('button', { name: 'Restart match' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Restart match' }).click()
    await page.waitForFunction(prev => Number(document.querySelector('canvas[data-tick]').dataset.tick) < prev, frozen)
    console.log({ frozen, reset: await readTick() })
  }
  assert.deepEqual(downloads, [200])
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
