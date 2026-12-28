// Run with node tests/integration/startup.mjs after npm run release.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { presented } from './presented.mjs'

const server = await preview({ preview: { host: '127.0.0.1', port: 4184 } })
const url = server.resolvedUrls.local[0] + '?render=low'
const viewport = { width: 640, height: 360 }
let browser
const errors = []

async function freshPage() {
  const page = await browser.newPage({ viewport })
  page.on('pageerror', error => errors.push(error.message))
  return page
}

async function capture(page, label) {
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + label + '.png' })
}

async function retry() {
  const page = await freshPage()
  const attempts = new Map()
  let navigations = 0
  page.on('framenavigated', frame => { if (frame === page.mainFrame()) navigations++ })
  await page.route(/\/wasm\/studio\.(mjs|wasm)(\?.*)?$/, async route => {
    const { pathname, search } = new URL(route.request().url())
    if (!attempts.has(search)) attempts.set(search, [])
    const module = pathname.endsWith('.mjs')
    attempts.get(search).push(module ? 'module' : 'binary')
    switch (attempts.size) {
      case 1:
        if (module) return route.fulfill({ status: 404, body: 'Missing bridge' })
        break
      case 2:
        if (!module) return route.fulfill({ status: 503, body: 'Unavailable' })
        break
      case 3:
        if (!module) return route.fulfill({ contentType: 'text/html', body: '<!DOCTYPE html>' })
        break
      case 4:
        if (!module) return route.fulfill({ contentType: 'application/wasm', body: 'bad bytes' })
        break
      case 5:
        // Valid exports with an incompatible version in the first reset packet.
        if (module) return route.fulfill({ contentType: 'text/javascript', body: `
          export default () => ({
            HEAPF64: new Float64Array(39), _tt_hz: () => 240, _tt_reset: () => 0, _tt_step: () => 0
          })` })
        break
      case 6:
        // Real compiled engine, served from a static host without a WASM MIME mapping.
        if (!module) return route.fulfill({ response: await route.fetch(), contentType: 'application/octet-stream' })
    }
    await route.continue()
  })
  await page.goto(url)
  const button = page.getByRole('button', { name: 'Try again' })
  const message = page.getByRole('alert')
  for (const [i, expected] of [/connection/, /connection/, /connection/, /out of date/, /out of date/].entries()) {
    await button.waitFor({ timeout: 5000 })
    assert.match(await message.innerText(), expected)
    assert.equal(await page.locator('canvas').count(), 0)
    assert.ok(await button.evaluate(b => b === document.activeElement))
    assert.equal(attempts.size, i + 1)
    if (i === 1) await capture(page, 'unavailable')
    await page.keyboard.press('Enter')
  }
  await page.waitForFunction(presented, { last: 0, ...viewport }, { timeout: 45000 })
  assert.equal(navigations, 1)
  assert.equal(page.url(), url)
  assert.equal(attempts.size, 6)
  assert.ok(attempts.has(''))
  for (const files of attempts.values()) assert.deepEqual(files.sort(), ['binary', 'module'])
  assert.equal(await page.locator('canvas[data-presented]').count(), 1)
  assert.equal(await page.locator('.tt-startup').count(), 0)
  await capture(page, 'recovered')
  const canvas = page.locator('canvas[data-presented]')
  console.log({ attempts: attempts.size, navigations, submitted: await canvas.getAttribute('data-presented') })

  // Simulate both a fatal frame and a secondary failure during teardown.
  // The player must still be able to restart from a clean page.
  await canvas.evaluate(c => {
    const gl = c.getContext('webgl2')
    gl.fenceSync = () => { throw Error('Injected frame failure') }
    gl.deleteBuffer = () => {
      delete gl.deleteBuffer
      window.failedCleanup = true
      throw Error('Injected cleanup failure')
    }
  })
  const reload = page.getByRole('button', { name: 'Reload page' })
  await reload.waitFor()
  assert.equal(await page.evaluate(() => window.failedCleanup), true)
  assert.match(await message.innerText(), /unexpectedly/)
  assert.equal(await page.locator('canvas').count(), 0)
  await page.unrouteAll()
  await reload.click()
  await page.waitForFunction(presented, { last: 0, ...viewport }, { timeout: 45000 })
  assert.equal(navigations, 2)
  assert.equal(page.url(), url)
  await page.close()
}

async function unavailable(feature) {
  const page = await freshPage()
  await page.setViewportSize({ width: 360, height: 225 })
  await page.addInitScript(feature => {
    if (feature === 'WebAssembly') window.WebAssembly = undefined
    else {
      const get = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (...args) {
        return args[0] === 'webgl2' ? null : get.apply(this, args)
      }
    }
  }, feature)
  await page.goto(url)
  assert.ok((await page.getByRole('alert').innerText()).includes(feature))
  const box = await page.getByRole('button', { name: 'Reload page' }).boundingBox()
  assert.ok(box && box.y >= 0 && box.y + box.height <= 225)
  assert.equal(await page.locator('canvas').count(), 0)
  await page.close()
}

async function stalledImport() {
  const page = await freshPage()
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2026-01-01T00:00:02Z'))
  const pending = Promise.withResolvers()
  await page.route('**/wasm/studio.mjs', async route => {
    await pending.promise
    await route.fulfill({ contentType: 'text/javascript', body: `
      window.lateModule = true
      export default () => { window.lateFactory = true }
    ` })
  })
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.clock.fastForward(29_999)
  assert.equal(await page.getByRole('alert').count(), 0)
  await page.clock.fastForward(1)
  assert.match(await page.getByRole('alert').innerText(), /too long/)
  pending.resolve()
  await page.waitForFunction(() => window.lateModule, null, { polling: 20, timeout: 3000 })
  assert.equal(await page.evaluate(() => window.lateFactory), undefined)
  assert.equal(await page.locator('canvas').count(), 0)
  await page.close()
}

try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader']
  })
  await unavailable('WebAssembly')
  await unavailable('WebGL 2')
  await stalledImport()
  await retry()
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
