// Optional check with architecture, engine, ball, paddle, motion, AI and match integrated.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer, preview } from 'vite'
import { readdir } from 'node:fs/promises'

const server = await createServer({ server: { host: '127.0.0.1', port: 4174 } })
let browser, production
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
    const { Tour, createModule, beginAppearance, tourSlot, advanceToPlayer, nativeTable, createWorkerTable } = await import('/src/tournament/index.ts')
    const { field, spec } = await import('/tests/tournament/fixture.ts')
    const engine = await loadEngine()
    const ctx = {}
    const module = createModule(ctx)
    const slot = tourSlot(localStorage, 'rmt.test.live')
    if (slot.read().status !== 'empty') throw Error('Expected a clean browser')
    const background = createWorkerTable()
    let tour = new Tour('p8', field(8), spec.startsAt, 5)
    let writes = 0
    const save = () => {
      if (slot.write(tour) !== 'saved') throw Error('Checkpoint failure')
      writes++
    }
    function reload() {
      const loaded = slot.read()
      if (loaded.status !== 'loaded' || loaded.tour.save() !== tour.save()) throw Error('Reload failure')
      tour = loaded.tour
    }
    const results = []
    let decisions = 0
    let restarted = false
    for (let seed = 0; seed < 3; seed++) {
      if (seed) tour.nextEvent()
      let step = await advanceToPlayer(tour.current, tour.playerId, background.run, { onRecorded: save })
      while (step.kind === 'play') {
        let loop, terminal
        const controls = {
          input(command, state) {
            command.power = 0.55
            command.serve = state.phase === 'ready' && state.server === 0
          },
          event(event, state) {
            if (event.kind === 'game' && !restarted) {
              restarted = true
              loop.restart()
            }
            if (event.kind === 'match') terminal = { tick: state.tick, winner: event.side }
          },
        }
        const fixture = await beginAppearance(ctx, tour, request => {
          if (request.bestOf !== 5) throw Error('Unsupported native match length')
          loop = createLoop(engine, [controls, module], seed)
        }, () => { decisions++; save() })
        // Drive 240 Hz through the real app loop. The local input serves but never swings.
        for (let frame = 0; frame < 21000 && !terminal; frame++) {
          const step = loop.advance(frame * 50)
          if (step.dropped !== 0) throw Error('Dropped simulation steps')
        }
        if (!terminal || module.error) throw Error(module.error || 'Engine stalled')
        reload()
        const played = tour.current.matches.find(m => m.id === fixture.id)
        results.push({
          tick: terminal.tick, games: played.games,
          actual: played.winner?.id, expected: fixture.ids[terminal.winner],
        })
        step = await advanceToPlayer(tour.current, tour.playerId, background.run, { onRecorded: save })
      }
      reload()
      if (tour.current.results.length !== 7 || tour.current.champion?.id !== step.champion.id ||
          step.player.place === null || !step.player.award) throw Error('Unsettled event')
    }
    // A separate WASM engine controls the far opponent. A second native AI controls the near end.
    const { createModule: createOpponent } = await import('/src/ai/index.ts')
    const { default: init } = await import('/wasm/studio.mjs')
    const cpu = createOpponent(ctx)
    const wasm = await init()
    const other = await loadEngine()
    let ticks = 0
    const host = {
      reset(seed, bestOf) {
        if (bestOf !== 5) throw Error('Unsupported match length')
        cpu.bind(wasm, seed ^ 12345, 'advanced', 0)
        return other.reset(seed)
      },
      command: state => cpu.command(state),
      step(command) { ticks++; return other.step(command) },
    }
    const resolve = nativeTable(host)
    // Duplicate a real terminal notification with the opposite side. The
    // corrupt stream must leave no decision, even if the first event is valid.
    const broken = nativeTable({
      ...host,
      step(command) {
        const packet = other.step(command)
        const result = packet.events.find(event => event.kind === 'match')
        if (result) packet.events.push({ ...result, side: 1 - result.side })
        return packet
      },
    }, { yieldControl: async () => {} })
    const damaged = new Tour('p1', field(6), spec.startsAt, 5)
    const issue = await advanceToPlayer(damaged.current, damaged.playerId, broken).catch(e => e.message)
    if (issue !== 'Repeated match decision' || damaged.current.results.length) {
      throw Error('Accepted a contradictory native winner')
    }
    // Deliberately skip the reset after a completed native match.
    const stale = nativeTable({
      ...host,
      reset() { return other.step({ moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, power: 0, spin: 0 }).state },
      command() { throw Error('Consumed stale input') },
    })
    const refused = await advanceToPlayer(damaged.current, damaged.playerId, stale).catch(e => e.message)
    if (refused !== 'Invalid table reset' || damaged.current.results.length) throw Error('Reused a finished table')
    const snapshots = []
    const run = async (runner = resolve, secondTable) => {
      const draw = new Tour('p1', field(6), spec.startsAt, 5)
      const step = await advanceToPlayer(draw.current, draw.playerId, runner, {
        secondTable, onRecorded: () => snapshots.push(draw.save()),
      })
      if (step.kind !== 'play' || draw.current.results.length !== 2) throw Error('Incorrect player route')
      return { opponent: step.appearance.opponent.id, saved: draw.save() }
    }
    const start = performance.now()
    const jobs = []
    const a = await run(async (match, event, signal) => {
      const games = await resolve(match, event, signal)
      jobs.push({ match, event, games })
      return games
    })
    const split = performance.now()
    const b = await run(background.run)
    const end = performance.now()
    const extra = createWorkerTable()
    try {
      const paired = await run(background.run, extra.run)
      if (paired.saved !== b.saved || snapshots[4] !== snapshots[2] || snapshots[5] !== snapshots[3]) {
        throw Error('Parallel worker changed checkpoint order')
      }
      const partial = new Tour('p1', field(6), spec.startsAt, 5)
      const interrupt = new AbortController()
      await advanceToPlayer(partial.current, partial.playerId, background.run, {
        secondTable: extra.run, signal: interrupt.signal, onRecorded: () => interrupt.abort(),
      }).then(() => { throw Error('Missed paired cancellation') }, e => {
        if (e.name !== 'AbortError') throw e
      })
      if (partial.save() !== snapshots[0]) throw Error('Lost earlier table on abort')
      const restored = Tour.load(partial.save())
      await advanceToPlayer(restored.current, restored.playerId, background.run, { secondTable: extra.run })
      if (restored.save() !== a.saved) throw Error('Paired recovery changed the final score')
    } finally { extra.dispose() }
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
      jobs, results, decisions, writes, restarted, champions: tour.events.map(e => e.champion.id), complete: tour.complete, backgroundTicks: ticks,
      checkpoints: snapshots.length, opponent: a.opponent, inlineMs: split - start, workerMs: end - split,
    }
  })
  const { jobs, ...summary } = report
  console.log(JSON.stringify(summary))
  assert.deepEqual(errors, [])
  assert.equal(report.complete, true)
  assert.equal(report.writes, 21)
  assert.equal(report.restarted, true)
  assert.equal(report.champions.length, 3)
  assert.ok(report.decisions >= 3)
  assert.equal(report.decisions, report.results.length)
  assert.equal(report.checkpoints, 6)
  assert.ok(report.backgroundTicks > 0)
  for (const match of report.results) {
    assert.ok(match.games.length >= 3 && match.games.length <= 5)
    assert.equal(match.actual, match.expected)
  }
  // Exercise the minified worker and its independently loaded production WASM.
  const files = await readdir('dist/assets')
  const bundles = files.filter(name => /^table[.]worker-.*[.]js$/.test(name))
  assert.equal(bundles.length, 1, 'Run npm run release on the integrated checkout first')
  production = await preview({ preview: { host: '127.0.0.1', port: 4184 } })
  await page.goto(production.resolvedUrls.local[0])
  await page.waitForSelector('canvas[data-tick]')
  const scores = await page.evaluate(async ({ jobs, file }) => {
    const worker = new Worker(new URL('assets/' + file, document.baseURI), { type: 'module' })
    const wasmUrl = new URL('wasm/studio.mjs', document.baseURI).href
    const scores = []
    async function request(payload) {
      const reply = await new Promise((resolve, reject) => {
        worker.onmessage = e => resolve(e.data)
        worker.onerror = e => reject(Error(e.message))
        worker.postMessage({ ...payload, wasmUrl })
      })
      if (reply.error) throw Error(reply.error)
      return reply
    }
    try {
      if (!(await request({ check: true })).ready) throw Error('Production worker failed its startup check')
      for (const { match, event } of jobs) {
        const reply = await request({ match, event })
        if (reply.matchId !== match.id) throw Error('Worker responded to another fixture')
        scores.push(reply.games)
      }
    } finally {
      worker.terminate()
    }
    return scores
  }, { jobs, file: bundles[0] })
  assert.deepEqual(scores, jobs.map(job => job.games))
  assert.deepEqual(errors, [])
  console.log('Bundled worker passed startup and matched', scores.length, 'native fixtures')
} finally {
  await browser?.close()
  await production?.close()
  await server.close()
}
