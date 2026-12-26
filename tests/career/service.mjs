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
    const report = await page.evaluate(async style => {
      const { careerFor, createModule } = await import('/src/career/index.ts')
      const career = careerFor(document.querySelector('#app'))
      const engine = await (await import('/src/app/engine.ts')).loadEngine()
      const { commandFor, profiles } = await import('/src/controls/commands.ts')
      const { engineSeed, attributes } = career.active
      const idle = { moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, power: 0, spin: 0, serve: false, swing: false }
      const { PlayerInput } = await import('/src/controls/input.ts')
      function trial(input, applyRatings, move, player = career) {
        let start = engine.reset(engineSeed)
        if (move !== undefined) {
          const sideStep = { ...idle, moveX: move, moveZ: -.35 }
          for (let i = 0; i < 80; i++) start = engine.step(sideStep).state
        }
        const cmd = commandFor(input, start)
        if (!cmd.serve) throw Error('Expected near-side server')
        if (applyRatings) player.input(cmd, start)
        const touch = cmd.aimZ > .54 && cmd.power < .40
        let rpm = null
        let first = false
        for (let step = 0; step < 650; step++) {
          const { state, events } = engine.step(step ? idle : cmd)
          for (const e of events) {
            if (e.kind === 'paddle' && e.side === 0) rpm = state.ball.spin.x * 30 / Math.PI
            if (e.kind === 'net') return { touch, rpm, depth: null }
            if (e.kind === 'table') {
              if (first && e.position.z < 0) return { touch, rpm, depth: -e.position.z, width: e.position.x }
              if (e.position.z > 0) first = true
            }
          }
          if (state.phase === 'point') break
        }
        return { touch, rpm, depth: null }
      }
      const report = { attributes, changed: 0, valid: 0, total: 0, maxDriftMm: 0 }
      for (const trim of [-.8, 0, .8]) {
        for (const axis of [.50, .54, .55, .58, .59, .65, .80, .88, 1]) {
          for (const power of [.17, .26, .35, .39, .4, .42, .45, .47, .55, .70]) {
            const strike = { shot: 'serve', power: power / profiles.serve.power, trim, aim: { x: 0, y: -axis } }
            const input = { move: { x: 0, y: 0 }, strike }
            const base = trial(input, false)
            const rated = trial(input, true)
            report.total++
            if (base.touch !== rated.touch) report.changed++
            if (base.depth !== null && rated.depth !== null) {
              report.valid++
              report.maxDriftMm = Math.max(report.maxDriftMm, Math.round(1000 * Math.abs(base.depth - rated.depth)))
            }
          }
        }
      }
      if (style === 'balanced') {
        const brush = { samples: 0, invalid: 0, reversed: 0, maxDriftMm: 0 }
        for (const move of [-1, 0, 1]) for (const trim of [-1, -.95, -.9, -.85, -.8, -.75, -.7, -.65, -.6, -.55, -.5, -.45, -.4, -.3, 0, 1]) {
          for (const x of [-1, 0, 1]) for (const ms of [0, 60, 120, 180, 240, 360]) {
            const pad = new PlayerInput()
            pad.analog('gamepad', { x: 0, y: 0 }, { x, y: -1 }, trim, 0)
            pad.button('gamepad', 'serve', 'serve', true, 0)
            pad.button('gamepad', 'serve', 'serve', false, ms)
            const sample = pad.sample(ms)
            const a = trial(sample, false, move)
            const b = trial(sample, true, move)
            brush.samples++
            if (a.rpm === null || b.rpm === null || a.depth === null || b.depth === null) brush.invalid++
            else {
              if (a.rpm * b.rpm < 0) brush.reversed++
              brush.maxDriftMm = Math.max(brush.maxDriftMm, Math.round(1000 * Math.abs(a.depth - b.depth)))
            }
          }
        }
        report.brush = brush
        const placement = { samples: 0, invalid: 0, crossed: 0, maxDriftMm: 0 }
        for (const move of [-1, 1]) for (const y of [1, 0, -.6]) {
          for (const trim of [-1, -.8, -.7, 0, 1]) for (const ms of [0, 120, 240, 360]) {
            const pad = new PlayerInput()
            pad.analog('gamepad', { x: 0, y: 0 }, { x: -move, y }, trim, 0)
            pad.button('gamepad', 'serve', 'serve', true, 0)
            pad.button('gamepad', 'serve', 'serve', false, ms)
            const sample = pad.sample(ms)
            const a = trial(sample, false, move)
            const b = trial(sample, true, move)
            placement.samples++
            if (a.depth === null || b.depth === null) placement.invalid++
            else {
              if (Math.abs(a.width) > .005 && a.width * b.width < 0) placement.crossed++
              placement.maxDriftMm = Math.max(placement.maxDriftMm, Math.round(1000 * Math.abs(a.width - b.width)))
            }
          }
        }
        report.placement = placement
        const setup = { samples: 0, maxDriftMm: 0 }
        function walk(moveX, rated) {
          let state = engine.reset(engineSeed)
          const positions = []
          for (let i = 1; i <= 240; i++) {
            const step = { ...idle, moveX }
            if (rated) career.input(step, state)
            state = engine.step(step).state
            if (i % 60 === 0) positions.push(state.players[0].position.x)
          }
          return positions
        }
        for (const axis of [-.45, .45]) {
          const raw = walk(axis, false)
          const rated = walk(axis, true)
          raw.forEach((x, i) => {
            setup.samples++
            setup.maxDriftMm = Math.max(setup.maxDriftMm, Math.abs(x - rated[i]) * 1000)
          })
        }
        report.setup = setup
        // Spin practice should affect both directions of analogue trim.
        // Use a second in-memory player on the exact same native seed.
        const trained = createModule({})
        trained.start({ name: 'Sia', style: 'balanced', hand: 'right' })
        trained.trainPlan(['spin', 'rest'])
        trained.beginMatch()
        const practice = { improved: 0, neutral: 0, samples: 0 }
        for (const trim of [-1, -.8, -.6, -.4, -.2, 0, .2, .4, .6, .8, 1]) {
          for (const y of [-1, 0, 1]) for (const ms of [0, 240, 360]) {
            const pad = new PlayerInput()
            pad.analog('gamepad', { x: 0, y: 0 }, { x: 0, y }, trim, 0)
            pad.button('gamepad', 'serve', 'serve', true, 0)
            pad.button('gamepad', 'serve', 'serve', false, ms)
            const sample = pad.sample(ms)
            const a = trial(sample, true, 0)
            const b = trial(sample, true, 0, trained)
            practice.samples++
            if (a.rpm === null || b.rpm === null || a.depth === null || b.depth === null) continue
            if (trim === 0 && a.rpm === b.rpm) practice.neutral++
            if (trim && a.rpm * b.rpm > 0 && Math.abs(a.rpm) < Math.abs(b.rpm)) practice.improved++
          }
        }
        trained.dispose()
        report.practice = practice
      }
      return report
    }, style)
    console.log(style, JSON.stringify(report))
    assert.equal(report.changed, 0)
    assert.equal(report.valid, report.total)
    if (style === 'balanced') {
      assert.equal(report.brush.samples, 864)
      assert.equal(report.brush.invalid, 0)
      assert.equal(report.brush.reversed, 0)
      assert.equal(report.placement.samples, 120)
      assert.equal(report.placement.invalid, 0)
      assert.equal(report.placement.crossed, 0)
      assert.ok(report.placement.maxDriftMm <= 10)
      assert.deepEqual(report.setup, { samples: 8, maxDriftMm: 0 })
      assert.deepEqual(report.practice, { improved: 90, neutral: 9, samples: 99 })
    }
    await page.close()
  }
} finally {
  await browser?.close()
  await server.close()
}
