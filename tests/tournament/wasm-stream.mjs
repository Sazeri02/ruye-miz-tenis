// Optional check with architecture, engine, ball, paddle, motion, AI and match integrated.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 4174 } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 480, height: 270 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForSelector('canvas[data-tick]')
  const report = await page.evaluate(async () => {
    const { loadEngine } = await import('/src/app/engine.ts')
    const { createLoop } = await import('/src/app/loop.ts')
    const { Tour, createModule, beginAppearance } = await import('/src/tournament/index.ts')
    const { field, spec } = await import('/tests/tournament/fixture.ts')
    const engine = await loadEngine()
    const ctx = {}
    const module = createModule(ctx)
    let tour = new Tour('p2', field(2), spec.startsAt, 5)
    const results = []
    let decisions = 0
    for (let seed = 0; seed < 3; seed++) {
      if (seed) tour.nextEvent()
      let loop, terminal
      const controls = {
        input(command, state) {
          command.power = 0.55
          command.serve = state.phase === 'ready' && state.server === 0
        },
        event(event, state) {
          if (event.kind === 'match') terminal = { tick: state.tick, winner: event.side }
        },
      }
      const fixture = await beginAppearance(ctx, tour, request => {
        if (request.bestOf !== 5) throw Error('Unsupported native match length')
        loop = createLoop(engine, [controls, module], seed)
      }, () => decisions++)
      // Drive 240 Hz through the real app loop. The local input serves but never swings.
      for (let frame = 0; frame < 21000 && !terminal; frame++) {
        const step = loop.advance(frame * 50)
        if (step.dropped !== 0) throw Error('Dropped simulation steps')
      }
      if (!terminal || module.error) throw Error(module.error || 'Engine stalled')
      tour = Tour.load(tour.save())
      results.push({
        tick: terminal.tick, games: tour.current.matches[0].games,
        actual: tour.current.champion?.id, expected: fixture.ids[terminal.winner],
      })
    }
    // A separate WASM engine controls the far opponent. A second native AI controls the near end.
    const { createModule: createOpponent } = await import('/src/ai/index.ts')
    const { default: init } = await import('/wasm/studio.mjs')
    const { advanceToPlayer, nativeTable, createWorkerTable } = await import('/src/tournament/index.ts')
    const cpu = createOpponent(ctx)
    const wasm = await init()
    const other = await loadEngine()
    let ticks = 0
    const resolve = nativeTable({
      reset(seed, bestOf) {
        if (bestOf !== 5) throw Error('Unsupported match length')
        cpu.bind(wasm, seed ^ 12345, 'advanced', 0)
        return other.reset(seed)
      },
      command: state => cpu.command(state),
      step(command) { ticks++; return other.step(command) },
    })
    const snapshots = []
    const run = async (runner = resolve) => {
      const draw = new Tour('p1', field(6), spec.startsAt, 5)
      const step = await advanceToPlayer(draw.current, draw.playerId, runner, {
        onRecorded: () => snapshots.push(draw.save()),
      })
      if (step.kind !== 'play' || draw.current.results.length !== 2) throw Error('Incorrect player route')
      return { opponent: step.appearance.opponent.id, saved: draw.save() }
    }
    const start = performance.now()
    const a = await run()
    const split = performance.now()
    const background = createWorkerTable()
    const b = await run(background.run)
    const end = performance.now()
    const stop = new AbortController()
    const retry = new Tour('p1', field(6), spec.startsAt, 5)
    const pending = advanceToPlayer(retry.current, retry.playerId, background.run, { signal: stop.signal })
    await Promise.resolve()
    stop.abort()
    await pending.then(() => { throw Error('Missed cancellation') }, error => {
      if (error.name !== 'AbortError') throw error
    })
    if (retry.current.results.length) throw Error('Aborted job committed')
    await advanceToPlayer(retry.current, retry.playerId, background.run)
    if (retry.save() !== a.saved) throw Error('Aborted worker did not restart deterministically')
    background.dispose()
    if (a.saved !== b.saved || snapshots.some(save => Tour.load(save).save() !== save)) {
      throw Error('Non-reproducible background table')
    }
    return {
      results, decisions, complete: tour.complete, backgroundTicks: ticks,
      checkpoints: snapshots.length, opponent: a.opponent, inlineMs: split - start, workerMs: end - split,
    }
  })
  console.log(JSON.stringify(report))
  assert.deepEqual(errors, [])
  assert.equal(report.complete, true)
  assert.equal(report.decisions, 3)
  assert.equal(report.checkpoints, 4)
  assert.ok(report.backgroundTicks > 0)
  for (const match of report.results) {
    assert.ok(match.games.length >= 3 && match.games.length <= 5)
    assert.equal(match.actual, match.expected)
  }
} finally {
  await browser?.close()
  await server.close()
}
