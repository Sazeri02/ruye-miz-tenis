// Drive the integrated Career desk, using native local input for a seeded
// win and serve-only input for a loss. No score edits or injected saves.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { probe } from './probe.mjs'

const server = await createServer({ plugins: [probe], server: { host: '127.0.0.1', port: 4198 } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium', args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 720, height: 500 }, deviceScaleFactor: .75 })
  page.setDefaultTimeout(90_000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  const button = name => page.getByRole('button', { name, exact: true })
  const capture = async name => {
    if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + name + '.png' })
  }
  const journal = () => page.evaluate(async () => {
    const { careerFor } = await import('/src/career/index.ts')
    const { Tournament } = await import('/src/tournament/index.ts')
    const career = careerFor(document.getElementById('app'))
    const draw = career.restoreDraw(Tournament.load)
    return { record: career.state.results, saved: draw?.save(), wins: career.state.wins, losses: career.state.losses }
  })
  async function play() {
    await page.getByText('Seeded draw · 8 players').waitFor()
    const expected = await page.locator('.rivals h2').allTextContents()
    await button('Play match').click()
    await page.waitForFunction(() => Number(document.querySelector('canvas').dataset.presented) > 0)
    assert.deepEqual(await page.locator('.tt-name').allTextContents(), expected)
    const entry = await page.evaluate(async () => {
      const { fixtureSeed, tournamentModule } = await import('/src/tournament/index.ts')
      const id = tournamentModule(document.getElementById('app')).activeMatchId
      if (!id || fixtureSeed(id) !== window.lastReset) throw Error('Wrong career seed')
      return { id, seed: window.lastReset }
    })
    return { ...entry, names: expected }
  }
  async function pause() {
    await page.waitForFunction(() => Number(document.querySelector('canvas')?.dataset.presented) > 0)
    await page.keyboard.press('Escape')
  }
  const slot = () => page.evaluate(() => localStorage.getItem('rmt.tournament.v1'))
  async function invitation(action) {
    await pause()
    await button('Tournament').click()
    if (action === 'Start circuit') {
      await button('Change name').click()
      await page.getByLabel('Player name').fill('Mina')
      await button('Use name').click()
      assert.equal(await slot(), null)
    }
    await button(action).click()
    await page.waitForFunction(() => window.resets === 2)
    assert.deepEqual(await page.locator('.tt-name').allTextContents(), ['Mina', 'Dara Veil'])
    return { seed: await page.evaluate(() => window.lastReset), saved: await slot() }
  }
  await page.goto(server.resolvedUrls.local[0])
  const original = await invitation('Start circuit')
  assert.deepEqual(JSON.parse(original.saved).events, [[]])
  await pause()
  await button('Leave fixture').click()
  await button('Start exhibition').click()
  await page.waitForFunction(() => window.resets === 3)
  await pause()
  await button('Career').click()
  await button('Open career').click()
  await page.waitForURL(url => url.searchParams.has('career'))
  await page.getByLabel('Player name').fill('Rin')
  await button('Start career').click()
  await button('Plan sessions').click()
  await button('Use plan').click()
  await button('Enter seeded draw').click()
  const opening = await play()
  await capture('quarter')
  const first = await page.evaluate(async seed => {
    const { createModule } = await import('/src/ai/index.ts')
    const { default: init } = await import('/wasm/studio.mjs')
    const ai = window.localOpponent = createModule({})
    ai.bind(await init(), seed, 'elite', 0)
    return window.finishFixture()
  }, Number(process.env.LOCAL_SEED ?? 1))
  console.log({ opening, first })
  assert.equal(first.side, 0)
  await page.getByRole('dialog', { name: 'Rin wins' }).waitFor()
  await capture('winner')
  const saved = await journal()
  assert.equal(saved.wins, 1)
  assert.equal(saved.record.length, 1)
  assert.deepEqual(saved.record[0].card, first.card)
  assert.equal(saved.record[0].opponent, opening.names[1])
  assert.equal(JSON.parse(saved.saved).results[0].matchId, opening.id)
  await page.reload()
  await button('Resume draw').waitFor()
  assert.deepEqual(await journal(), saved)
  await capture('resume')
  // Trigger both real actions in the same turn, before fast workers settle.
  await page.evaluate(() => {
    function click(name) {
      const btn = [...document.querySelectorAll('dialog[open] button')].find(el => el.textContent === name)
      if (!btn) throw Error('Missing action ' + name)
      btn.click()
    }
    click('Resume draw')
    click('Cancel')
  })
  await button('Resume draw').waitFor()
  assert.deepEqual(await journal(), saved)
  await button('Resume draw').click()
  const next = await play()
  assert.notEqual(next.seed, opening.seed)
  assert.notEqual(next.names[1], opening.names[1])
  const partial = await page.evaluate(() => window.finishFixture('game'))
  assert.equal(partial.card.length, 1)
  await page.reload()
  await button('Resume draw').waitFor()
  assert.deepEqual(await journal(), saved)
  await button('Resume draw').click()
  assert.deepEqual(await play(), next)
  await capture('semi')
  const last = await page.evaluate(() => window.finishFixture())
  assert.equal(last.side, 1)
  await page.getByRole('dialog', { name: next.names[1] + ' wins' }).waitFor()
  const final = await journal()
  assert.equal(final.wins, 1)
  assert.equal(final.losses, 1)
  assert.equal(final.saved, undefined)
  assert.equal(final.record.length, 2)
  assert.deepEqual(final.record[0], saved.record[0])
  assert.deepEqual(final.record[1].card, last.card)
  assert.equal(final.record[1].opponent, next.names[1])
  await page.reload()
  await button('Record').click()
  await capture('record')
  assert.deepEqual(await journal(), final)
  assert.equal(await page.locator('.tt-career .result').count(), 2)
  assert.equal(await slot(), original.saved)
  await page.getByRole('link', { name: 'Exhibition' }).click()
  await page.waitForURL(url => !url.searchParams.has('career'))
  assert.deepEqual(await invitation('Resume circuit'), original)
  await capture('invitation')
  console.log('Restored invitation seed', original.seed)
  assert.deepEqual(errors, [])
  console.log({ next, last })
} finally {
  await browser?.close()
  await server.close()
}
