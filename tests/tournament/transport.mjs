// Start from the public menu. Replay an actual rival pairing on a separate
// native engine and disturb only the table reader's copy of the packets.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 4199 } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium', args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } })
  const errors = []
  page.setDefaultTimeout(90_000)
  page.on('pageerror', error => errors.push(error.message))
  await page.clock.setFixedTime(new Date(Date.UTC(2027, 0, 1) + 74))
  await page.goto(server.resolvedUrls.local[0])
  await page.locator('canvas[data-tick]').waitFor()
  await page.keyboard.press('Escape')
  const button = name => page.getByRole('button', { name, exact: true })
  await button('Tournament').click()
  await button('Start circuit').click()
  await page.locator('.tt-name', { hasText: 'Dara Veil' }).waitFor()
  await page.keyboard.press('Escape')
  await button('Leave fixture').waitFor()
  const observations = await page.evaluate(async () => {
    const { loadEngine } = await import('/src/app/engine.ts')
    const { createModule } = await import('/src/ai/index.ts')
    const { default: init } = await import('/wasm/studio.mjs')
    const { Tour, nativeTable, createWorkerTable } = await import('/src/tournament/index.ts')
    const wasm = await init()
    const cpu = createModule({})
    const engine = await loadEngine()
    const key = 'rmt.tournament.v1'
    const saved = localStorage.getItem(key)
    const tour = Tour.load(saved)
    const pair = tour.current.next[1]
    const event = tour.current.event
    if (pair.players.some(p => p.id === tour.playerId)) throw Error('Expected rival pairing')
    const rows = []
    for (const fault of ['drop', 'score', 'terminal', 'healthy']) {
      let tick, first, concealed
      const run = nativeTable({
        reset(seed) {
          cpu.bind(wasm, seed ^ 12345, 'advanced', 0)
          return engine.reset(seed)
        },
        command: state => cpu.command(state),
        step(command) {
          const packet = engine.step(command)
          const { state, events } = packet
          tick = state.tick
          if (!first && events.some(e => e.kind === 'game')) {
            first = tick
            if (fault === 'drop') packet.events = events.filter(e => e.kind !== 'game')
          }
          if (fault === 'score' && tick === first + 1) state.score.reverse()
          if (fault === 'terminal' && state.phase === 'match' && !concealed) {
            concealed = true
            state.phase = 'game'
            packet.events = events.filter(e => e.kind !== 'match')
          }
          return packet
        },
      }, { yieldControl: async () => {} })
      const result = await run(pair, event).catch(e => e.message)
      rows.push({ fault, first, tick, result })
    }
    const table = createWorkerTable()
    try {
      if (JSON.stringify(await table.run(pair, event)) !== JSON.stringify(rows.at(-1).result)) {
        throw Error('Recovery differed from the actual worker')
      }
    } finally { table.dispose() }
    if (localStorage.getItem(key) !== saved) throw Error('Player tournament changed')
    return rows
  })
  console.log(JSON.stringify(observations))
  const [drop, score, terminal, healthy] = observations
  assert.equal(drop.tick, drop.first)
  assert.equal(drop.result, 'Missing game decision')
  assert.equal(score.tick, score.first + 1)
  assert.equal(score.result, 'Inconsistent game break')
  assert.equal(terminal.result, 'Missing terminal event')
  assert.equal(terminal.tick, healthy.tick)
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await server.close()
}
