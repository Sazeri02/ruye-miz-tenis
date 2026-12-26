// Exercise the selected fixture using a separate instance of gameplay WASM.
// Compare identical controller commands with and without the player's ratings.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'
const server = await createServer({ server: { host: '127.0.0.1', port: 5222 } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'] })
  for (const style of ['balanced', 'attack', 'control']) {
    const page = await browser.newPage({ viewport: { width: 360, height: 640 } })
    page.setDefaultTimeout(90000)
    await page.goto(server.resolvedUrls.local[0] + '?career')
    const click = name => page.getByRole('button', { name }).click()
    await page.getByLabel('Player name').fill('Sia')
    await click(new RegExp('^' + style + '$', 'i'))
    await click('Start career')
    await click(/^Precision/)
    await click(/^Rest/)
    await click('Enter seeded draw')
    await page.locator('.draw-details').waitFor()
    await click('Play match')
    const report = await page.evaluate(async () => {
      const { careerFor } = await import('/src/career/index.ts')
      const career = careerFor(document.querySelector('#app'))
      const engine = await (await import('/src/app/engine.ts')).loadEngine()
      const { commandFor, profiles } = await import('/src/controls/commands.ts')
      const { engineSeed, attributes } = career.active
      const idle = { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, power: 0, spin: 0, serve: false, swing: false }
      function trial(strike, applyRatings) {
        const start = engine.reset(engineSeed)
        const cmd = commandFor({ move: { x: 0, y: 0 }, strike }, start)
        if (!cmd.serve) throw Error('Expected near-side server')
        if (applyRatings) career.input(cmd, start)
        const touch = cmd.aimZ > .54 && cmd.power < .40
        let first = false
        for (let step = 0; step < 650; step++) {
          const { state, events } = engine.step(step ? idle : cmd)
          for (const e of events) {
            if (e.kind === 'table') {
              if (first && e.position.z < 0) return { touch, depth: -e.position.z }
              if (e.position.z > 0) first = true
            }
          }
          if (state.phase === 'point') break
        }
        return { touch, depth: null }
      }
      const report = { attributes, changed: 0, valid: 0, total: 0, maxDriftMm: 0 }
      for (const trim of [-.8, 0, .8]) {
        for (const axis of [.50, .54, .55, .58, .59, .65, .80, .88, 1]) {
          for (const power of [.17, .26, .35, .39, .4, .42, .45, .47, .55, .70]) {
            const strike = { shot: 'serve', power: power / profiles.serve.power, trim, aim: { x: 0, y: -axis } }
            const base = trial(strike, false)
            const rated = trial(strike, true)
            report.total++
            if (base.touch !== rated.touch) report.changed++
            if (base.depth !== null && rated.depth !== null) {
              report.valid++
              report.maxDriftMm = Math.max(report.maxDriftMm, Math.round(1000 * Math.abs(base.depth - rated.depth)))
            }
          }
        }
      }
      return report
    })
    console.log(style, JSON.stringify(report))
    assert.equal(report.changed, 0)
    assert.equal(report.valid, report.total)
    await page.close()
  }
} finally {
  await browser?.close()
  await server.close()
}
