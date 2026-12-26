// A fresh browser profile. No preloaded scores, match resets or storage writes.
// Run after npm run release with the full engine, controls, UI and tournament.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const server = await preview({ preview: { host: '127.0.0.1', port: 4212 } })
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader']
  })
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.setDefaultTimeout(90000)

  // Accelerate only the display clock during the unattended match. Supply
  // Space through keyboard events when the actual score overlay cues a serve.
  await page.addInitScript(() => {
    const schedule = window.requestAnimationFrame.bind(window)
    const queued = new Map()
    let frame = 0, clock = 0
    window.requestAnimationFrame = cb => { queued.set(++frame, cb); return frame }
    window.cancelAnimationFrame = id => queued.delete(id)
    function flush() {
      for (let i = 0; i < (window.playFixture ? 40 : 1); ++i) {
        if (document.querySelector('dialog[open]')) window.playFixture = false
        if (window.playFixture && document.querySelector('.tt-cue')?.textContent.includes('Serve')) {
          for (const type of ['keydown', 'keyup']) {
            window.dispatchEvent(new KeyboardEvent(type, { code: 'Space', key: ' ', bubbles: true, cancelable: true }))
          }
        }
        const batch = [...queued.values()]
        queued.clear()
        clock += (window.playFixture ? 4 : 1) * 1000 / 60
        for (const run of batch) run(clock)
      }
      schedule(flush)
    }
    schedule(flush)
  })
  const button = name => page.getByRole('button', { name, exact: true })
  const capture = async name => {
    if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + name + '.png' })
  }
  async function menu() {
    await page.waitForFunction(() => Number(document.querySelector('canvas')?.dataset.presented) > 0)
    await page.keyboard.press('Escape')
    await page.getByRole('dialog').waitFor()
  }
  const circuit = button('Tournament')
  const slot = () => page.evaluate(() => JSON.parse(localStorage.getItem('rmt.tournament.v1'))?.events)
  async function fixture() {
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    const event = page.locator('.tt-event').filter({ hasText: /Best of 5/i })
    await event.waitFor()
    const names = await page.locator('.tt-name').allTextContents()
    assert.equal(names.length, 2)
    assert.equal(names[0], managed ? 'You' : 'Player 1')
    assert.notEqual(names[1], 'Player 2')
    return { event: await event.getAttribute('title') || await event.innerText(), names }
  }
  await page.goto(server.resolvedUrls.local[0])
  await menu()
  const managed = await circuit.count() === 1
  if (managed) {
    assert.equal(await button('Start tournament').count(), 0)
    await circuit.click()
    await button('Start circuit').waitFor()
    assert.equal(await slot(), undefined)
    await capture('preview')
  }
  await button(managed ? 'Start circuit' : 'Start tournament').click()
  const first = await fixture()
  await page.evaluate(() => { window.playFixture = true })
  await page.getByRole('dialog', { name: /wins/ }).waitFor({ timeout: 240000 })
  const games = (await page.locator('.tt-games').allTextContents()).map(Number)
  assert.equal(games[1], 3)
  assert.ok(games[0] < games[1])
  assert.equal(await button('Play again').count(), 0)
  assert.match(await page.locator('.tt-kicker').innerText(), /OPAL QUAY/)
  await capture('winner')
  assert.equal((await slot())[0].length, 1)
  if (managed) {
    await circuit.click()
    await button('Continue draw').waitFor()
    assert.deepEqual((await page.locator('.tt-fixture b').allTextContents()).map(Number), games)
  }
  await button(managed ? 'Continue draw' : 'Finish event').click()
  const nextAction = button(managed ? 'Next event' : 'Next tournament')
  await nextAction.waitFor({ timeout: 120000 })
  assert.equal((await slot())[0].length, 7)
  await capture('settled')
  await nextAction.click()
  const next = await fixture()
  assert.notEqual(first.event, next.event)
  await capture('next')
  await page.reload()
  await menu()
  if (managed) await circuit.click()
  await button(managed ? 'Resume circuit' : 'Resume tournament').click()
  const restored = await fixture()
  assert.deepEqual(restored, next)
  assert.deepEqual(errors, [])
  console.log({ first, games, next, restored })
} finally {
  await browser?.close()
  await server.close()
}
