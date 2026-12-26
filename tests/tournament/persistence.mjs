// The production pause menu must keep an unconfirmed tournament save in
// memory until the browser can retain exactly the requested transcript.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const server = await preview({ preview: { host: '127.0.0.1', port: 4195 } })
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium', args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(90_000)
  const key = 'rmt.tournament.v1'
  const unconfirmed = process.argv.includes('--unconfirmed')
  const committed = process.argv.includes('--committed')
  const competing = process.argv.includes('--competing')
  await page.addInitScript(({ key, unconfirmed, committed, competing }) => {
    const write = Storage.prototype.setItem
    const read = Storage.prototype.getItem
    let miss = false
    Storage.prototype.getItem = function (name) {
      if (name === key && miss) {
        miss = false
        throw new DOMException('Temporary failure', 'InvalidStateError')
      }
      return read.call(this, name)
    }
    window.attempts = 0
    window.seedStorage = write.bind(localStorage)
    Storage.prototype.setItem = function (name, value) {
      if (name === key && ++window.attempts === 1) {
        if (competing) {
          // A second tab creates a different edition during confirmation.
          write.call(this, name, value)
          const other = JSON.parse(value)
          other.startsAt += 1
          window.competingSlot = JSON.stringify(other)
          return write.call(this, name, window.competingSlot)
        }
        if (committed) {
          write.call(this, name, value)
          throw Error('Post-write listener failed')
        }
        if (!unconfirmed) return
        miss = true
      }
      write.call(this, name, value)
    }
  }, { key, unconfirmed, committed, competing })
  const button = name => page.getByRole('button', { name, exact: true })
  const saved = () => page.evaluate(key => localStorage.getItem(key), key)
  const menu = async () => {
    await page.locator('canvas[data-tick]').waitFor()
    await page.keyboard.press('Escape')
    await button('Tournament').click()
  }
  await page.goto(server.resolvedUrls.local[0])
  await menu()
  await button('Start circuit').click()
  await page.waitForFunction(() => window.attempts > 0)
  const previous = await saved()
  if (competing) {
    assert.equal(previous, await page.evaluate(() => window.competingSlot))
    assert.match(await page.getByRole('alert').innerText(), /another tab/)
    assert.equal(await button('Retry save').count(), 0)
    assert.equal(await button('Resume circuit').count(), 0)
    assert.equal(await page.locator('canvas').getAttribute('data-paused'), 'true')
    if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + 'competing.png' })
  } else if (committed) {
    await page.locator('.tt-name', { hasText: 'Dara Veil' }).waitFor()
    assert.equal(await button('Retry save').count(), 0)
  } else {
    assert.equal(await button('Retry save').count(), 1)
    if (unconfirmed) assert.deepEqual(JSON.parse(previous).events, [[]])
    else assert.equal(previous, null)
    assert.equal(await page.locator('canvas').getAttribute('data-paused'), 'true')
    if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + 'unsaved.png' })
    await button('Retry save').click()
    await button('Resume circuit').waitFor()
  }
  const checkpoint = await saved()
  assert.deepEqual(JSON.parse(checkpoint).events, [[]])
  if (previous) assert.equal(previous, checkpoint)
  assert.equal(await page.evaluate(() => window.attempts), unconfirmed || committed || competing ? 1 : 2)
  await page.reload()
  await menu()
  await button('Resume circuit').click()
  await page.locator('.tt-name', { hasText: 'Dara Veil' }).waitFor()
  assert.equal(await saved(), checkpoint)
  assert.equal(await page.evaluate(() => window.attempts), 0)
  if (process.argv.includes('--invalid-time')) {
    // This can happen when an invalid JS date serializes as null. Do not
    // normalize it to 1970 or use an event ID that changes on the next save.
    const invalid = JSON.stringify({ ...JSON.parse(checkpoint), startsAt: null })
    await page.evaluate(([key, invalid]) => window.seedStorage(key, invalid), [key, invalid])
    await page.reload()
    await menu()
    await page.getByRole('dialog', { name: /Opal Quay Open|Circuit unavailable/ }).waitFor()
    assert.equal(await button('Resume circuit').count(), 0)
    assert.match(await page.getByRole('alert').innerText(), /cannot be opened/)
    assert.equal(await saved(), invalid)
    assert.equal(await page.evaluate(() => window.attempts), 0)
    if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + 'invalid-time.png' })
    console.log('Invalid date preserved without launch')
  }
  assert.deepEqual(errors, [])
  console.log(competing ? 'Competing edition' : committed ? 'Post-write error' : unconfirmed ? 'Lost acknowledgement' : 'Silent write loss', 'verified save and reload passed')
} finally {
  await browser?.close()
  await server.close()
}
