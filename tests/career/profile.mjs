// Accelerate the shared application loop. The only supplied gameplay
// inputs are a native near-side CPU or a serve. Keep the scoring module,
// app's event order, camera, controls, real WASM and HUD in the loop.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 5219 } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium', args: ['--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 760, height: 510 }, deviceScaleFactor: .5 })
  page.setDefaultTimeout(330000)
  const errors = []
  page.on('pageerror', e => { errors.push(e.message); console.error(e.message) })
  page.on('console', event => {
    if (event.text().startsWith('Career test')) console.log(event.text())
  })
  await page.route(/\/src\/app\/loop\.ts(?:\?.*)?$/, route => {
    const url = new URL(route.request().url())
    if (url.searchParams.has('actual')) return route.continue()
    url.searchParams.set('actual', '1')
    return route.fulfill({ contentType: 'text/javascript', body: `
      import { createLoop as create } from ${JSON.stringify(url.href)}
      import { createModule } from '/src/ai/index.ts'
      const wasm = await (await import('/wasm/studio.mjs')).default()
      export function createLoop(engine, modules, seed) {
        const cpu = createModule()
        const log = window.profile = { resets: [], scores: [], games: [], done: false, ticks: 0 }
        const loop = create({
          reset(value) {
            log.resets.push(value)
            cpu.bind(wasm, value ^ 12345, 'elite', 0)
            return engine.reset(value)
          },
          step(input) {
            const result = engine.step(input)
            const { events, state } = result
            if (!log.done && log.resets.length === 2) {
              if (++log.ticks !== state.tick) throw Error('Tick mismatch')
              for (const event of events) {
                if (event.kind === 'game') {
                  log.games.push(state.score)
                  console.log('Career test game ' + JSON.stringify([state.tick, state.games, state.score]))
                }
                if (event.kind === 'point') point = state
                if (event.kind === 'match') log.done = true
              }
            }
            return result
          }
        }, modules, seed)
        const advance = loop.advance
        let point, now = 0, armed = false
        loop.advance = () => {
          if (!armed && location.search.includes('career')) {
            const controls = modules.find(m => typeof m.metrics === 'function')
            if (!controls) throw Error('Missing controls')
            controls.input = (cmd, s) => Object.assign(cmd, ${process.env.LOSS === '1'
              ? "{power: .55, serve: s.phase === 'ready' && s.server === 0}"
              : 'cpu.command(s)'})
            armed = true
          }
          let frame
          for (let i = 0; i < (window.boostCareer ? 640 : 12); i++) {
            frame = advance(now += 50)
            if (frame.dropped) throw Error('Dropped tick')
            if (point) {
              const read = css => Array.from(document.querySelectorAll(css), el => Number(el.textContent))
              log.scores.push({ score: point.score, games: point.games, board: read('.tt-points'), total: read('.tt-games') })
              point = null
            }
            if (!armed || log.done || frame.tick === 0 || log.resets.length !== 2) break
          }
          return frame
        }
        return loop
      }` })
  })
  const capture = async suffix => {
    if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + suffix + '.png' })
  }
  const click = name => page.getByRole('button', { name, exact: typeof name === 'string' }).click()
  await page.goto(server.resolvedUrls.local[0])
  await page.locator('.tt-board:visible').waitFor()
  await page.keyboard.press('Escape')
  await click('Career')
  await click('Open career')
  await page.getByLabel('Player name').fill('Ari Nouri')
  await click(/^left$/i)
  await click('Start career')
  await click(/^Precision/)
  await click(/^Rest/)
  await click('Enter seeded draw')
  await page.getByText('Seeded draw · 8 players').waitFor()
  await capture('setup')
  await click('Play match')
  await page.locator('.tt-board:visible').waitFor()
  assert.deepEqual(await page.locator('.tt-name').allTextContents(), ['Ari Nouri','Lina Chen'])
  const profile = await page.evaluate(async () => {
    const root = document.querySelector('#app')
    return (await import('/src/design/index.ts')).designFor(root).read().settings
  })
  console.log('Match profile', profile)
  assert.equal(profile.handedness, 'left')
  assert.equal(profile.difficulty, 'club')
  await capture('live')
  await page.evaluate(() => { window.boostCareer = true })
  const menu = page.locator('.tt-menu[open]')
  await page.waitForFunction(() => window.profile.done || document.querySelector('[role=alert]')?.textContent)
  console.log('Match state', await page.evaluate(() => [window.profile.done, window.profile.ticks, window.profile.games, document.querySelector('[role=alert]')?.textContent]))
  await menu.getByRole('button', { name: 'Continue career' }).waitFor()
  const log = await page.evaluate(() => window.profile)
  assert.deepEqual(log.resets, [0, 1392468164])
  assert.ok(log.done)
  for (const p of log.scores) {
    assert.deepEqual(p.board, p.score)
    assert.deepEqual(p.total, p.games)
  }
  const last = log.scores.at(-1)
  assert.equal(log.games.length, last.games[0] + last.games[1])
  assert.equal(log.scores.length, log.games.reduce((n, pair) => n + pair[0] + pair[1], 0))
  console.log('Final', log.resets, log.ticks, log.scores.length, last.games, log.games)
  console.log(await menu.innerText())
  await capture('result')
  const winner = last.games[0] === 3
  if (process.env.RELOAD === '1') {
    await menu.getByRole('button', { name: 'Continue career' }).click()
    await capture('recap')
    await click('Return to career')
  } else {
    await click('View court')
    await click('Continue career')
  }
  await click('Record')
  const result = page.locator('.tt-career .result').first()
  assert.equal(await result.locator('span').textContent(), 'Lina Chen')
  assert.equal(await result.locator('strong').textContent(), (winner ? 'W ' : 'L ') + last.games.join('–'))
  const latest = page.locator('.recent-match').first()
  assert.equal(await latest.getAttribute('aria-label'), 'S1 · River Open · Quarterfinal')
  assert.deepEqual(await latest.locator('.series-scores span').allTextContents(), log.games.map(g => g.join('–')))
  await latest.focus()
  await capture('record')
  await page.reload()
  if (winner) await click('Resume draw')
  else {
    await click(/^Spin/)
    await click(/^Rest/)
    await click('Enter seeded draw')
  }
  await page.getByText('Seeded draw · 8 players').waitFor()
  const next = await page.locator('.rivals h2').allTextContents()
  assert.equal(next[0], 'Ari Nouri')
  assert.notEqual(next[1], 'Lina Chen')
  console.log('Next fixture', next)
  await click('Play match')
  await page.locator('.tt-board:visible').waitFor()
  assert.deepEqual(await page.locator('.tt-name').allTextContents(), next)
  assert.equal(await page.locator('.tt-hud').count(), 1)
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
