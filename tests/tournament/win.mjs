// Exercise the same menu as the user. Only the near player's input comes from
// a second native AI. Observe all scoring via the integrated app loop.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { probe } from './probe.mjs'

const server = await createServer({ plugins: [probe], server: { host: '127.0.0.1', port: 4186 } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.setDefaultTimeout(90_000)
  const button = name => page.getByRole('button', { name, exact: true })
  const capture = async name => {
    if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + name + '.png' })
  }
  const slot = () => page.evaluate(() => JSON.parse(localStorage.getItem('rmt.tournament.v1')))
  const names = () => page.locator('.tt-name').allTextContents()
  async function menu() {
    await page.waitForFunction(() => Number(document.querySelector('canvas')?.dataset.presented) > 0)
    await page.keyboard.press('Escape')
    await button('Tournament').click()
  }
  const long = process.argv.includes('--long')
  // This edition produced a full five games including deuce on the
  // integrated release. Only the reset seed is selected, never a score.
  await page.clock.setFixedTime(new Date(Date.UTC(2027, 0, 1) + (long ? 463 : 0)))
  await page.goto(server.resolvedUrls.local[0])
  await menu()
  await button('Start circuit').click()
  await page.locator('.tt-name', { hasText: 'Dara Veil' }).waitFor()
  const opening = await names()
  assert.deepEqual(opening, ['You', 'Dara Veil'])
  assert.deepEqual((await slot()).events, [[]])
  // Restart after a real game has been scored. No part of the abandoned
  // game may appear in the player's card or advance this draw.
  const abandoned = await page.evaluate(() => ({
    game: window.finishFixture('game'), seed: window.lastReset, resets: window.resets,
  }))
  assert.equal(abandoned.game.card.length, 1)
  assert.equal(abandoned.game.games[0] + abandoned.game.games[1], 1)
  await page.keyboard.press('Escape')
  await button('Restart match').click()
  await capture('restart')
  await page.getByRole('dialog', { name: 'Restart match?' }).getByRole('button', { name: 'Restart match' }).click()
  await page.waitForFunction(n => window.resets === n + 1, abandoned.resets)
  assert.deepEqual((await page.locator('.tt-games').allTextContents()).map(Number), [0, 0])
  assert.equal(await page.evaluate(() => window.lastReset), abandoned.seed)
  assert.deepEqual((await slot()).events, [[]])
  const quota = process.argv.includes('--quota')
  if (quota) await page.evaluate(() => {
    const write = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, bytes) {
      if (key === 'rmt.tournament.v1') {
        Storage.prototype.setItem = write
        throw new DOMException('Full', 'QuotaExceededError')
      }
      write.call(this, key, bytes)
    }
  })
  const result = await page.evaluate(async long => {
    if (long) {
      const { driver } = await import('/tests/qa/intent.mjs')
      const { PlayerInput } = await import('/src/controls/input.ts')
      const { commandFor } = await import('/src/controls/commands.ts')
      window.localOpponent = { command: driver(window.lastReset % 8, PlayerInput, commandFor) }
      return window.finishFixture()
    }
    const { createModule } = await import('/src/ai/index.ts')
    const { default: init } = await import('/wasm/studio.mjs')
    const ai = window.localOpponent = createModule({})
    ai.bind(await init(), 87321, 'elite', 0)
    return window.finishFixture()
  }, long)
  if (long) {
    console.log('Gamepad fixture', abandoned.seed, result)
    assert.equal(result.card.length, 5)
    assert.ok(result.card.some(([a, b]) => Math.min(a, b) >= 10))
  }
  assert.equal(result.side, 0)
  assert.equal(result.games[0], 3)
  await page.getByRole('dialog', { name: /^You wins?$/ }).waitFor()
  assert.deepEqual((await page.locator('.tt-games').allTextContents()).map(Number), result.games)
  await capture('win')
  if (quota) {
    assert.deepEqual((await slot()).events, [[]])
    await button('Tournament').click()
    await button('Retry save').waitFor()
    await capture('quota')
    // A reload would erase this native victory. Dismiss the browser's
    // unsaved changes warning, then confirm persistence through the menu.
    const warning = page.waitForEvent('dialog', { timeout: 8000 })
    await page.evaluate(() => { setTimeout(() => location.reload(), 0) })
    const dialog = await warning
    assert.equal(dialog.type(), 'beforeunload')
    await dialog.dismiss()
    await button('Retry save').click()
    await button('Continue draw').waitFor()
  }
  const record = (await slot()).events[0]
  assert.equal(record.length, 1)
  // Seed eight is bracket player 1 but always native player 0.
  const localFirst = record[0].games.map(([a, b]) => [b, a])
  assert.deepEqual(localFirst, result.card)
  assert.deepEqual(localFirst.at(-1), result.points)
  assert.equal(localFirst.filter(([a, b]) => a > b).length, 3)
  if (!quota) await button('Tournament').click()
  await button('Continue draw').waitFor()
  assert.deepEqual(await page.locator('.tt-fixture bdi').allTextContents(), opening)
  assert.deepEqual(await page.locator('.tt-sets span').allTextContents(), localFirst.map(pair => pair.join('–')))
  await capture('card')
  // Dispatch the real cancel button as soon as the first rival posts. Waiting
  // for cross-process input could let the entire round finish on a fast CPU.
  await page.evaluate(() => {
    const root = document.getElementById('app')
    function interrupt() {
      if (JSON.parse(localStorage.getItem('rmt.tournament.v1')).events[0].length !== 2) return
      root.removeEventListener('tournamentchange', interrupt)
      const cancel = [...document.querySelectorAll('dialog[open] button')].find(b => b.textContent === 'Cancel')
      if (!cancel) throw Error('Missing progress cancellation')
      cancel.click()
    }
    root.addEventListener('tournamentchange', interrupt)
  })
  await button('Continue draw').click()
  await button('Tournament').waitFor()
  const partial = await slot()
  assert.equal(partial.events[0].length, 2)
  assert.deepEqual(partial.events[0][0], record[0])
  await page.reload()
  await menu()
  await button('Continue draw').waitFor()
  assert.deepEqual(await slot(), partial)
  assert.deepEqual(await page.locator('.tt-sets span').allTextContents(), localFirst.map(pair => pair.join('–')))
  await capture('recovered')
  await button('Continue draw').click()
  await page.locator('.tt-event', { hasText: 'Semifinals' }).waitFor()
  const next = await names()
  assert.equal(next[0], 'You')
  assert.notEqual(next[1], opening[1])
  const restored = (await slot()).events[0]
  assert.equal(restored.length, 4)
  assert.deepEqual(restored.slice(0, 2), partial.events[0])
  assert.equal(new Set(restored.map(row => row.matchId)).size, 4)
  await capture('semi')
  assert.deepEqual(errors, [])
  console.log({ opening, abandoned, result, localFirst, next })
} finally {
  await browser?.close()
  await server.close()
}
