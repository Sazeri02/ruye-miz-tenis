// Run against a release build. A fresh browser profile creates the career via the desk.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { observeFixture } from './fixtureClock.mjs'

const server = await preview({ preview: { host: '127.0.0.1', port: 4293 } })
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader']
  })
  const page = await browser.newPage({ deviceScaleFactor: .75, viewport: { width: 680, height: 478 } })
  const errors = []
  page.setDefaultTimeout(90000)
  page.on('pageerror', e => errors.push(e.message))
  const button = name => page.getByRole('button', { name, exact: true })
  const capture = async label => {
    if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + label + '.png' })
  }
  const read = () => page.locator('canvas[data-tick]').evaluate(el => ({
    tick: Number(el.dataset.tick), paused: el.dataset.paused === 'true'
  }))
  await observeFixture(page)
  await page.addInitScript(() => {
    const observe = ResizeObserver.prototype.observe
    window.boards = new WeakSet()
    ResizeObserver.prototype.observe = function (target, ...options) {
      if (target.classList.contains('tt-board')) window.boards.add(target)
      return observe.call(this, target, ...options)
    }
    window.drawCount = 0
    for (const name of ['drawArrays', 'drawElements', 'drawElementsInstanced', 'drawArraysInstanced']) {
      const api = WebGL2RenderingContext.prototype
      const submit = api[name]
      api[name] = function (...args) {
        window.drawCount++
        return submit.call(this, ...args)
      }
    }
  })
  if (process.env.FROM_MENU === '1') {
    await page.goto(server.resolvedUrls.local[0])
    await page.waitForFunction(() => Number(document.querySelector('canvas')?.dataset.presented) > 0)
    await page.keyboard.press('Escape')
    await button('Career').click()
    await capture('menu')
    await button('Open career').click()
    await page.waitForURL(url => url.searchParams.has('career'))
  } else await page.goto(server.resolvedUrls.local[0] + '?career')
  await page.locator('canvas[data-presented="0"]').waitFor()
  const cost = await page.evaluate(async () => {
    const first = window.drawCount
    for (let i = 0; i < 16; i++) await new Promise(requestAnimationFrame)
    return { first, extra: window.drawCount - first }
  })
  assert.ok(cost.first > 0)
  assert.equal(cost.extra, 0)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForFunction(first => {
    const canvas = document.querySelector('canvas')
    return canvas.width < canvas.height && window.drawCount > first
  }, cost.first)
  assert.deepEqual(await read(), { tick: 0, paused: true })
  await capture('portrait')
  await page.setViewportSize({ width: 680, height: 478 })
  console.log({ cost, rotated: await page.evaluate(() => window.drawCount) })
  await page.getByLabel('Player name').fill('Ari Nouri')
  await button('Start career').click()
  assert.deepEqual(await read(), { tick: 0, paused: true })
  await button('Plan sessions').click()
  await button('Next drill for session 2').click()
  await button('Use plan').click()
  await button('Play match').waitFor()
  assert.deepEqual(await read(), { tick: 0, paused: true })
  assert.equal(await page.locator('.tt-hud').count(), 0)
  const supportsDraw = await button('Enter seeded draw').count() === 1
  const seeded = process.env.SEEDED === '1'
  if (seeded) {
    assert.ok(supportsDraw)
    await button('Enter seeded draw').click()
    await page.getByText('Seeded draw · 8 players').waitFor()
  }
  const opponent = seeded ? 'Lina Chen' : 'Ines Valo'
  await capture('before')
  await button('Play match').click()
  await page.waitForFunction(() => Number(document.querySelector('canvas').dataset.presented) > 0)
  await page.keyboard.press('Escape')
  await page.getByRole('dialog', { name: 'Match paused' }).waitFor()
  const fixture = await read()
  assert.ok(fixture.tick > 0 && fixture.paused)
  assert.deepEqual(await page.locator('.tt-name').allTextContents(), ['Ari Nouri', opponent])
  assert.equal(await page.locator('.tt-kicker').textContent(), 'River Open · Quarterfinal')
  assert.equal(await button('Tournament').count(), 0)
  assert.equal(await button('Restart match').count(), 0)
  const seeds = await page.evaluate(() => window.resets.map(reset => reset.seed))
  const initial = [...'career-1-1-1'].reduce((n, char) => (Math.imul(31, n) + char.charCodeAt(0)) >>> 0, 0)
  if (seeded) {
    assert.equal(seeds.length, 2)
    assert.ok(seeds[1] !== initial && seeds[1] > 0)
  } else assert.deepEqual(seeds, [0, initial])
  const measured = () => page.locator('.tt-board').evaluate(score => window.boards.has(score))
  console.log({ scoreObserved: await measured() })
  assert.ok(await measured(), 'broadcast should observe the newly installed scoreboard')
  await capture('pause')
  await button('Resume').click()
  await page.waitForFunction(tick => Number(document.querySelector('canvas').dataset.presented) > tick, fixture.tick)
  await capture('court')
  console.log({ fixture, resumed: await read() })
  await page.evaluate(() => { window.playFixture = true })
  await page.getByRole('dialog', { name: /wins/ }).waitFor({ timeout: 240000 })
  const games = (await page.locator('.tt-games').allTextContents()).map(Number)
  assert.equal(Math.max(...games), 3)
  assert.equal(await button('Play again').count(), 0)
  await capture('result')
  await button('View court').click()
  const summary = page.getByRole('complementary', { name: 'Career result' })
  assert.ok((await summary.innerText()).includes(games.join('–') + ' · ' + opponent))
  await capture('summary')
  await button('Continue career').click()
  await page.getByRole('dialog', { name: 'Career', exact: true }).waitFor()
  assert.equal(await page.locator('.tt-hud').count(), 0)
  assert.equal(await page.locator('dialog.tt-menu').count(), 0)
  await capture('returned')
  await button('Record').click()
  const record = page.locator('.tt-career .result').filter({ hasText: opponent })
  assert.ok((await record.innerText()).includes(games.join('–')))
  if (supportsDraw) {
    assert.ok((await read()).paused)
    assert.deepEqual(await page.evaluate(() => window.resets.map(reset => reset.seed)), seeds)
    await button('Play').click()
    if (await page.getByText('2 sessions left').count()) {
      await page.getByRole('button', { name: /^Spin/ }).click()
      await page.getByRole('button', { name: /^Rest/ }).click()
    }
    const next = await page.locator('.rivals h2').allTextContents()
    await button('Play match').click()
    await page.waitForFunction(() => window.resets.length === 3)
    assert.equal(await page.locator('.tt-hud').count(), 1)
    assert.deepEqual(await page.locator('.tt-name').allTextContents(), next)
    assert.notEqual(await page.evaluate(() => window.resets.at(-1).seed), seeds[1])
    await page.waitForFunction(() => window.boards.has(document.querySelector('.tt-board')))
    await capture('second')
    console.log({ next })
  }
  await page.reload()
  await button('Record').click()
  assert.equal(await record.count(), 1)
  assert.ok((await record.innerText()).includes(games.join('–')))
  await capture('record')
  console.log({ seeds, games, record: await record.innerText() })
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
