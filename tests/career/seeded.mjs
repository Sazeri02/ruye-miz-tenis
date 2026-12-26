// Browser entry regression with the real tournament worker and gameplay WASM.
// Drive the player's side using the native CPU during the accelerated fixture.
// The normal application owns both registered observers and the entire save.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 5197 } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium', args: ['--enable-unsafe-swiftshader']
  })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const click = name => page.getByRole('button', { name, exact: typeof name === 'string' }).click()
  await page.goto(server.resolvedUrls.local[0] + '?career')
  await page.getByLabel('Player name').fill('Sia')
  await click('Start career')
  await click(/^Precision/)
  await click(/^Rest/)
  await click('Enter seeded draw')
  await page.getByText('Seeded draw · 8 players').waitFor()
  const first = await page.locator('.rivals h2').allTextContents()
  assert.equal(first[0], 'Sia')
  assert.ok(first[1])
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + 'draw.png' })
  await click('Play match')
  const result = await page.evaluate(async () => {
    const { careerFor } = await import('/src/career/index.ts')
    const { tournamentModule } = await import('/src/tournament/index.ts')
    const { createModule } = await import('/src/ai/index.ts')
    const { decode } = await import('/src/app/engine.ts')
    const { createLoop } = await import('/src/app/loop.ts')
    const wasm = await (await import('/wasm/studio.mjs')).default()
    const root = document.getElementById('app')
    const observer = tournamentModule(root)
    const career = careerFor(root)
    const seed = career.active.engineSeed
    const cpu = createModule()
    const engine = {
      reset(seed) {
        cpu.bind(wasm, seed ^ 12345, 'elite', 0)
        const ptr = wasm._tt_reset(seed)
        return decode(wasm.HEAPF64, ptr).state
      },
      step(c) {
        const ptr = wasm._tt_step(c.moveX, c.moveZ, c.aimX, c.aimZ, c.power, c.spin, +c.swing, +c.serve)
        return decode(wasm.HEAPF64, ptr)
      }
    }
    const player = { input(c, state) { Object.assign(c, cpu.command(state)) } }
    const loop = createLoop(engine, [player, observer, career], seed)
    for (let i = 0; i < 16000 && career.active; i++) loop.advance(i * 50)
    if (observer.error || observer.notificationError) throw Error(observer.error ?? observer.notificationError)
    return career.state.results.at(-1)
  })
  assert.equal(result.opponent, first[1])
  assert.equal(result.card.length, result.games[0] + result.games[1])
  await click('Continue career')
  if (result.won) {
    await click('Resume draw')
    await page.getByText('Seeded draw · 8 players').waitFor()
    const second = await page.locator('.rivals h2').allTextContents()
    assert.notEqual(second[1], first[1])
    if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + 'semifinal.png' })
    await page.reload()
    await click('Resume draw')
    await page.getByText('Seeded draw · 8 players').waitFor()
    assert.deepEqual(await page.locator('.rivals h2').allTextContents(), second)
    console.log('Resumed semifinal', second)
  } else {
    await page.getByText('SEASON 1 / WEEK 2').waitFor()
  }
  assert.deepEqual(errors, [])
  console.log('Quarterfinal', first, result.games, result.card)
} finally {
  await browser?.close()
  await server.close()
}
