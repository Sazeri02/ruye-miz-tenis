// Integration check using gameplay WASM. The host mounts the career from
// ?career. A second native instance advances the same fixture at test speed.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const session = process.env.SESSION_ONLY === '1'
const server = session ? await (await import('./testHost.mjs')).testCareerHost() : await createServer({ server: { host: '127.0.0.1', port: 5188 } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader']
  })
  const page = await browser.newPage({ viewport: { width: 980, height: 620 } })
  page.setDefaultTimeout(75000)
  if (session) {
    await page.setViewportSize({ width: 740, height: 360 })
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', { get() { throw Error('Storage disabled') } })
    })
  }
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(server.resolvedUrls.local[0] + '?career')
  await page.getByLabel('Player name').fill('Ari Nouri')
  const click = name => page.getByRole('button', { name }).click()
  await click('Start career')
  await click(/^Power/)
  await click(/^Rest/)
  await click('Play match')
  const match = await page.evaluate(async () => {
    const { careerFor } = await import('/src/career/index.ts')
    const { loadEngine } = await import('/src/app/engine.ts')
    const { createLoop } = await import('/src/app/loop.ts')
    const career = careerFor(document.getElementById('app'))
    const fixture = career.active
    const engine = await loadEngine()
    const player = {
      input(command, state) {
        command.power = .55
        command.serve = state.phase === 'ready' && state.server === 0
      }
    }
    const loop = createLoop(engine, [player, career], 0)
    let ticks
    for (let frame = 0; career.active && frame < 24000; ++frame) {
      ticks = loop.advance(frame * 50).tick
    }
    const result = career.state.results.at(-1)
    if (career.scoringError || result?.id !== fixture.id) throw Error('Fixture failed')
    return { result, ticks, next: career.state.week, rank: career.state.rank }
  })
  const summary = page.getByRole('complementary', { name: 'Career result' })
  await summary.waitFor()
  assert.ok((await summary.innerText()).includes(match.result.games.join('–')))
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + 'result.png' })
  if (session) {
    await summary.getByText(/Unsaved progress/).waitFor()
    assert.equal(await summary.getByRole('button', { name: 'Continue in this tab' }).count(), 1)
    const download = page.waitForEvent('download')
    await summary.getByRole('button', { name: 'Download backup' }).click()
    const file = await (await download).path()
    await summary.getByRole('button', { name: 'Continue in this tab' }).click()
    await page.getByText(/Local save unavailable/).waitFor()
    const second = await browser.newPage({ viewport: { width: 680, height: 420 } })
    second.setDefaultTimeout(90000)
    await second.goto(server.resolvedUrls.local[0] + '?career')
    await second.locator('input[type=file]').setInputFiles(file)
    await second.getByText('SEASON 1 / WEEK ' + match.next).waitFor()
    await second.getByRole('button', { name: 'Record' }).click()
    await second.getByText(match.result.opponent, { exact: true }).waitFor()
    await second.close()
  } else await click('Continue career')
  await page.getByText('SEASON 1 / WEEK ' + match.next).waitFor()
  await click('Record')
  await page.getByRole('dialog', { name: 'Career' }).getByText(match.result.opponent, { exact: true }).waitFor()
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + 'record.png' })
  assert.deepEqual(errors, [])
  console.log(match)
} finally {
  await browser?.close()
  await server.close()
}
