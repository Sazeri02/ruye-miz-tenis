// Browser failure probes use separate temporary profiles and never edit a player's slot.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const server = await preview({ preview: { host: '127.0.0.1', port: 4229 } })
const slot = 'rmt.tournament.v1'
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader']
  })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.setDefaultTimeout(90000)
  const button = name => page.getByRole('button', { name, exact: true })
  const menu = async () => {
    await page.locator('canvas[data-tick]').waitFor()
    await page.keyboard.press('Escape')
    await page.getByRole('dialog').waitFor()
  }
  const capture = async name => {
    if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + name + '.png' })
  }
  const read = () => page.evaluate(key => localStorage.getItem(key), slot)
  const opponent = () => page.locator('.tt-name').filter({ hasText: 'Dara Veil' }).waitFor()

  // Fail the first write only. The user must explicitly retry before a match starts.
  await page.addInitScript(key => {
    const save = Storage.prototype.setItem
    let fail = true
    Storage.prototype.setItem = function (name, value) {
      if (name === key && fail) {
        fail = false
        throw new DOMException('Test quota exceeded', 'QuotaExceededError')
      }
      save.call(this, name, value)
    }
  }, slot)
  // Lose the first worker script. Retry starts a new isolated table.
  await page.route('**/assets/table.worker-*.js', route => route.abort(), { times: 1 })
  await page.goto(server.resolvedUrls.local[0])
  await menu()
  await button('Retry tournament tables').waitFor()
  assert.equal(await read(), null)
  await capture('worker')
  await button('Retry tournament tables').click()
  await button('Start tournament').click()
  await button('Retry tournament save').waitFor()
  assert.equal(await read(), null)
  await capture('retry')
  await button('Retry tournament save').click()
  await button('Resume tournament').waitFor()
  const checkpoint = await read()
  assert.deepEqual(JSON.parse(checkpoint).events, [[]])
  await button('Resume tournament').click()
  await opponent()
  await menu()
  assert.equal(await button('Restart match').count(), 0)
  await capture('playing')
  await button('Leave tournament').click()
  await page.locator('.tt-name').filter({ hasText: 'Player 2' }).waitFor()
  await menu()
  await capture('exhibition')
  await button('Resume tournament').click()
  await opponent()
  assert.equal(await page.locator('dialog').count(), 1)
  assert.equal(await page.locator('.tt-board').count(), 1)
  assert.equal(await read(), checkpoint)
  assert.deepEqual(errors, [])
  console.log('Save retry, leave, resume', await page.locator('.tt-row').allTextContents())
} finally {
  await browser?.close()
  await server.close()
}
