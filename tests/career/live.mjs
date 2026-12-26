// Optional full-length acceptance check. Requires a production build with
// gameplay WASM. Never inject events, change time or reach into career state.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const hosted = process.env.HOST_MENU === '1'
const server = hosted ? await (await import('./testHost.mjs')).testCareerHost() :
  await preview({ preview: { host: '127.0.0.1', port: 5193 } })
if (hosted) await server.listen()
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader']
  })
  const page = await browser.newPage({ viewport: { width: 640, height: 480 }, deviceScaleFactor: .5 })
  let navigations = 0
  page.on('framenavigated', frame => { if (frame === page.mainFrame()) navigations++ })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(server.resolvedUrls.local[0] + '?career')
  const click = name => page.getByRole('button', { name, exact: typeof name === 'string' }).click()
  await page.getByLabel('Player name').fill('Ari Nouri')
  await click('Start career')
  await click('Plan sessions')
  await click('Next drill for session 2')
  await click(/Swap order/)
  await click('Use plan')
  await page.getByText('Energy 100 / 100').waitFor()
  await click('Play match')
  if (hosted) assert.deepEqual(await page.locator('.tt-name').allTextContents(), ['Ari Nouri', 'Ines Valo'])
  const complete = page.getByRole('button', { name: 'View court' })
  const canvas = page.locator('canvas[data-tick]')
  let serves = 0, last = -1000
  // Request a serve through the keyboard each time the host can accept it.
  // Do not attempt returns. Tick spacing prevents unrelated repeated keypresses.
  while (!(await complete.isVisible())) {
    const tick = Number(await canvas.getAttribute('data-tick'))
    assert.ok(tick < 80000, 'Match did not finish')
    if (tick - last >= 240) {
      last = tick
      await page.keyboard.press('Space')
      serves++
      if (serves % 25 === 0) console.log('Host tick', tick)
    }
    await page.waitForFunction(t => Number(document.querySelector('canvas[data-tick]')?.dataset.tick) >= t ||
      document.querySelector('dialog[open]'), tick + 24)
  }
  const result = page.getByRole('dialog')
  console.log(await result.innerText())
  if (hosted) assert.equal(await result.getByRole('button', { name: 'Play again' }).count(), 0)
  await click('View court')
  const summary = page.getByRole('complementary', { name: 'Career result' })
  const text = await summary.innerText()
  console.log(text)
  assert.match(text, /Win 3–[012]|Loss [012]–3/)
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + 'host.png' })
  await click('Continue career')
  await click('Record')
  await page.getByRole('dialog', { name: 'Career' }).getByText('Ines Valo', { exact: true }).waitFor()
  if (hosted) {
    assert.equal(navigations, 1)
    assert.equal(await canvas.getAttribute('data-paused'), 'true')
    await click('Play')
    const training = page.getByText('2 sessions left')
    if (await training.count()) {
      await click(/^Spin/)
      await click(/^Rest/)
    }
    await click('Play match')
    await page.waitForFunction(() => document.querySelector('canvas[data-tick]')?.dataset.paused === 'false')
    assert.equal(await page.locator('.tt-hud').count(), 1)
    const next = await page.locator('.tt-name').allTextContents()
    assert.equal(next[0], 'Ari Nouri')
    assert.notEqual(next[1], 'Ines Valo')
    console.log('Next fixture without reload', next)
    if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + 'next.png' })
  }
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
