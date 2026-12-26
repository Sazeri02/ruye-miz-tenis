import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { verifyCareer } from './career.mjs'
import { probe } from './probe.mjs'

const server = await createServer({ plugins: [probe], server: { host: '127.0.0.1', port: 4185 } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium', args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } })
  const errors = []
  const variation = process.argv.includes('--variation')
  const fallback = process.argv.includes('--fallback')
  const parallel = process.argv.includes('--parallel') || fallback
  let peak = 0
  const workers = new Set()
  page.on('worker', worker => {
    if (!worker.url().includes('table.worker')) return
    workers.add(worker)
    worker.on('close', () => workers.delete(worker))
    peak = Math.max(peak, workers.size)
  })
  await page.addInitScript(({ variation, parallel, fallback }) => {
    // Browser close events can arrive after a replacement worker is ready.
    // Count only constructed, non-terminated table workers on this page.
    window.tableWorkers = { live: 0, peak: 0 }
    const NativeWorker = window.Worker
    window.Worker = class ObservedWorker extends NativeWorker {
      constructor(url, options) {
        if (fallback && String(url).includes('table.worker') && window.tableWorkers.live) {
          throw new DOMException('Worker budget exhausted', 'QuotaExceededError')
        }
        super(url, options)
        this.tracked = String(url).includes('table.worker')
        if (this.tracked) {
          const stats = window.tableWorkers
          stats.peak = Math.max(stats.peak, ++stats.live)
        }
      }
      terminate() {
        if (this.tracked) window.tableWorkers.live--
        this.tracked = false
        super.terminate()
      }
    }
    window.variation = variation
    window.tournamentOptions = { workerCount: parallel ? 2 : 1 }
    window.expectedWorkers = parallel && !fallback ? 2 : 1
  }, { variation, parallel, fallback })
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForFunction(() => window.menuActions && Number(document.querySelector('canvas')?.dataset.tick) > 100)
  await page.keyboard.press('Escape')
  await page.getByRole('dialog', { name: 'Match paused' }).waitFor()
  const capability = await page.evaluate(async () => {
    const { openTournament } = await import('/src/tournament/index.ts')
    const root = document.getElementById('app')
    const session = window.session = openTournament(root, window.menuActions, window.tournamentOptions)
    if (window.expectedWorkers === 2) {
      // A host signal can close the mode after the first worker has already
      // passed verification. The whole preparation belongs to that signal.
      const closing = new AbortController()
      const send = Worker.prototype.postMessage
      let checks = 0
      Worker.prototype.postMessage = function (job, ...rest) {
        if (job?.check && job.wasmUrl && ++checks === 2) return closing.abort()
        return send.call(this, job, ...rest)
      }
      try {
        const failure = await session.checkHost(closing.signal).catch(error => error.name)
        if (failure !== 'AbortError' || window.tableWorkers.live !== 0) {
          throw Error('Aborted host check retained ' + window.tableWorkers.live + ' workers')
        }
      } finally {
        Worker.prototype.postMessage = send
      }
    }
    const first = session.checkHost()
    if (session.phase !== 'preparing') throw Error('Unavailable host gate')
    const duplicate = session.start('Too early').catch(e => e.message)
    session.leave()
    const cancellation = await first.then(() => null, e => e.name)
    if (cancellation !== 'AbortError' || await duplicate !== 'Match already active') {
      throw Error('Host check did not isolate its state')
    }
    let problem = null
    try { await session.checkHost() } catch (e) { problem = e.message }
    if (problem) {
      const rejection = await session.start('Unsupported').catch(e => e.message)
      if (!session.hostError || session.phase !== 'blocked' || !rejection.includes('Check tournament host') ||
          session.tour || localStorage.getItem('rmt.tournament.v1')) throw Error('Failed probe still launched')
      session.dispose()
      const cold = openTournament(root, window.menuActions)
      const missed = await cold.start('Cold').catch(e => e.message)
      if (!cold.hostError || !missed || cold.tour || localStorage.getItem('rmt.tournament.v1')) {
        throw Error('Unchecked launch on incomplete host')
      }
      cold.dispose()
      sessionStorage.setItem('calibration', 'true')
      // Test a separate callback-only session on the calibration shell.
      window.session = openTournament(root, window.menuActions, { otherTable() { throw Error('No rival jobs') } })
    }
    return { problem, phase: window.session.phase, paused: document.querySelector('canvas').dataset.paused }
  })
  assert.equal(capability.phase, 'empty')
  assert.equal(capability.paused, 'true')
  if (process.argv.includes('--native') || variation) assert.equal(capability.problem, null)
  if (process.argv.includes('--partial')) assert.match(capability.problem, /Missing engine|Incomplete native/)
  console.log('Native capability', capability.problem ?? 'ready')
  const opening = await page.evaluate(async () => {
    const { openTournament, tournamentModule } = await import('/src/tournament/index.ts')
    const root = document.getElementById('app')
    const duplicate = openTournament(root, window.menuActions, { key: 'second-menu' })
    const launching = window.session.start('Hana', Date.UTC(2027, 0, 1))
    const duplicateError = await duplicate.start('Another').catch(e => e.message)
    if (duplicateError !== 'Match already active' || localStorage.getItem('second-menu') !== null) {
      throw Error('A competing menu wrote a second slot')
    }
    duplicate.dispose()
    const match = await launching
    if (Reflect.set(match, 'id', 'other') || Reflect.set(match.ids, 0, match.ids[1]) ||
        Reflect.set(match.names, 1, match.names[0])) throw Error('Mutable fixture identity')
    return { ids: match.ids, active: tournamentModule(root).activeMatchId, id: match.id }
  })
  assert.deepEqual(opening.ids, ['local', 'guest-1'])
  assert.equal(opening.id, opening.active)
  await page.getByRole('button', { name: 'Resume', exact: true }).click()
  await page.waitForFunction(() => document.querySelector('canvas')?.dataset.paused === 'false')
  await page.keyboard.press('Escape')
  await page.getByRole('dialog', { name: 'Match paused' }).waitFor()
  const count = await page.evaluate(() => {
    window.session.leave()
    if (window.tableWorkers.live !== 0) throw Error('Table worker retained after leaving match')
    return window.session.tour.current.results.length
  })
  assert.equal(count, 0)
  await page.reload()
  await page.waitForFunction(() => !!window.menuActions)
  const cancelled = await page.evaluate(async () => {
    const { openTournament, tournamentModule } = await import('/src/tournament/index.ts')
    const root = document.getElementById('app')
    const actions = window.menuActions
    actions.setPaused(true)
    const failed = openTournament(root, {
      ...actions,
      setPaused(value) {
        actions.setPaused(value)
        if (!value) throw Error('Incomplete resume')
      },
    }, { otherTable() { throw Error('No rival jobs') } })
    const rejected = await failed.resume().catch(error => error.message)
    if (rejected !== 'Incomplete resume' || document.querySelector('canvas').dataset.paused !== 'true' ||
        tournamentModule(root).activeMatchId || failed.tour.current.results.length) {
      throw Error('Incomplete host rollback')
    }
    failed.dispose()
    const cancelled = openTournament(root, {
      ...actions, restart() { actions.restart(); cancelled.leave() },
    }, sessionStorage.getItem('calibration') ? { otherTable() { throw Error('Calibration') } } : {})
    try { await cancelled.resume() } catch (e) {
      return [e.name, cancelled.phase, tournamentModule(root).activeMatchId, document.querySelector('canvas').dataset.paused]
    } finally { cancelled.dispose() }
  })
  assert.deepEqual(cancelled, ['AbortError', 'ready', null, 'true'])
  const resumed = await page.evaluate(async () => {
    const { openTournament } = await import('/src/tournament/index.ts')
    const options = sessionStorage.getItem('calibration') ? { otherTable() { throw Error('Calibration') } } : window.tournamentOptions
    window.session = openTournament(document.getElementById('app'), window.menuActions, options)
    return window.session.resume()
  })
  assert.equal(resumed.id, opening.id)
  assert.deepEqual(resumed.names, ['Hana', 'Dara Veil'])
  if (process.argv.includes('--native') || variation) {
    // Drive the actual host loop in 50 ms slices with serve-only or native AI input.
    // Every game and match comes from the same WASM instance as the visible HUD.
    const scoresSeen = new Set()
    const seedsSeen = new Set()
    for (let stop = 1; stop <= 3; stop++) {
      const result = await page.evaluate(async () => {
        const { tournamentModule } = await import('/src/tournament/index.ts')
        const observer = tournamentModule(document.getElementById('app'))
        const session = window.session
        const winners = []
        const played = []
        const resets = []
        let local
        if (window.variation) {
          const { createModule } = await import('/src/ai/index.ts')
          const { default: init } = await import('/wasm/studio.mjs')
          const wasm = await init()
          const ai = createModule({})
          local = () => { ai.bind(wasm, 87321, 'elite', 0); window.localOpponent = ai }
        }
        while (session.active) {
          const fixture = session.active
          local?.()
          const decision = window.finishFixture()
          if (!decision || observer.error || observer.notificationError) throw Error('No clean decision')
          if (window.lastReset !== fixture.engineSeed) throw Error('Host discarded the fixture seed')
          resets.push(window.lastReset)
          const winner = fixture.ids[decision.side]
          const result = session.lastResult
          const scores = [...document.querySelectorAll('dialog[open] tbody tr')].map(
            row => [...row.querySelectorAll('td')].map(cell => Number(cell.textContent)))
          const expected = decision.games.map((games, i) => [games, decision.points[i]])
          if (JSON.stringify(scores) !== JSON.stringify(expected)) throw Error('Incorrect HUD score')
          if (winner !== result?.winner || result.id !== fixture.id ||
              JSON.stringify(decision.games) !== JSON.stringify(result.games) ||
              JSON.stringify(decision.points) !== JSON.stringify(result.scores.at(-1))) {
            throw Error('Incorrect score identity')
          }
          winners.push(winner)
          played.push(result.scores)
          // Cancel on the first saved rival result. Start the retry before the
          // cancelled task has unwound, then check both outcomes independently.
          if (session.tour.events.length === 1 && winners.length === 1) {
            const root = document.getElementById('app')
            let retry
            function interrupt() {
              if (session.phase !== 'preparing' || session.tour.current.results.length !== 2) return
              root.removeEventListener('tournamentchange', interrupt)
              session.leave()
              retry = session.resume()
            }
            root.addEventListener('tournamentchange', interrupt)
            try { await session.resume() } catch (error) {
              if (error.name !== 'AbortError') throw error
            }
            if (!retry) throw Error('Missing rival checkpoint')
            await retry
          } else {
            await session.resume()
          }
        }
        if (window.tableWorkers.peak !== window.expectedWorkers || session.workerCount !== window.expectedWorkers) {
          throw Error('Incorrect table worker budget ' + JSON.stringify(window.tableWorkers))
        }
        return {
          winners, played, resets, last: session.lastResult, phase: session.phase, saved: session.tour.save(),
          count: session.tour.events.reduce((sum, event) => sum + event.results.length, 0),
        }
      })
      assert.ok(result.winners.length > 0)
      for (const seed of result.resets) {
        assert.ok(seed !== 0 && !seedsSeen.has(seed))
        seedsSeen.add(seed)
      }
      result.played.forEach(games => scoresSeen.add(JSON.stringify(games)))
      assert.equal(result.phase, stop === 3 ? 'complete' : 'results')
      assert.equal(result.count, stop * 7)
      await page.reload()
      await page.waitForFunction(() => !!window.menuActions)
      const next = await page.evaluate(async ({ saved, phase, last }) => {
        const { openTournament } = await import('/src/tournament/index.ts')
        const session = window.session = openTournament(document.getElementById('app'), window.menuActions, window.tournamentOptions)
        if (session.phase !== phase || session.tour.save() !== saved) throw Error('Did not recover the final')
        if (JSON.stringify(session.lastResult) !== JSON.stringify(last)) throw Error('Score lost on reload')
        if (phase === 'complete') {
          // Browser storage accepted a replacement, then failed the readback.
          // Keep the previous final until explicit retry confirms the bytes.
          const read = Storage.prototype.getItem
          const write = Storage.prototype.setItem
          let writes = 0
          let unavailable = false
          const key = 'rmt.tournament.v1'
          Storage.prototype.getItem = function (k) {
            if (k === key && unavailable) throw Error('Readback failed')
            return read.call(this, k)
          }
          Storage.prototype.setItem = function (k, value) {
            write.call(this, k, value)
            if (k === key) { writes++; unavailable = true }
          }
          try {
            const failure = await session.newSeason('Mina', Date.UTC(2028, 0, 1)).catch(e => e.message)
            if (failure !== 'Tournament save unavailable' || session.saveError !== 'unavailable' ||
                session.tour.save() !== saved || session.active) throw Error('Lost the previous final')
            unavailable = false
            session.retrySave()
            if (writes !== 1 || session.tour.save() !== localStorage.getItem(key)) {
              throw Error('Replaced the new season twice')
            }
            return await session.resume()
          } finally {
            Storage.prototype.getItem = read
            Storage.prototype.setItem = write
          }
        }
        // Stage an actual change to a separate slot while the worker is loading.
        const key = 'other-season'
        localStorage.setItem(key, saved)
        const competing = openTournament(document.getElementById('app'), window.menuActions, { key })
        const transition = competing.nextEvent().catch(error => error.message)
        localStorage.removeItem(key)
        if (await transition !== 'Tournament save conflict' || competing.tour.save() !== saved ||
            localStorage.getItem(key) !== null) throw Error('Stale event advanced on conflict')
        competing.dispose()
        return session.nextEvent()
      }, result)
      assert.ok(!result.saved.includes(next.id))
      if (stop === 1) assert.match(next.eventTitle, /Cinder Arch Masters/)
      if (stop === 3) assert.equal(next.names[0], 'Mina')
      console.log('Native winners, saved results and next match', result.winners, result.count, next.id)
    }
    console.log('Distinct native resets', seedsSeen.size)
    if (variation) {
      console.log('Distinct game transcripts', scoresSeen.size)
      assert.ok(scoresSeen.size >= 2)
    }
  }
  if (process.argv.includes('--partial')) {
    // Fault injection on the calibration build only. Do not synthesize points.
    const retry = await page.evaluate(async () => {
      const { tournamentModule } = await import('/src/tournament/index.ts')
      const observer = tournamentModule(document.getElementById('app'))
      observer.event({ kind: 'game', side: 0, tick: 12 }, { tick: 11 })
      await Promise.resolve()
      const state = [window.session.phase, window.session.matchError,
        document.querySelector('canvas').dataset.paused, window.session.tour.current.results.length]
      return [...state, (await window.session.resume()).id]
    })
    assert.deepEqual(retry, ['interrupted', 'Invalid scoring tick', 'true', 0, opening.id])
  }
  const conflict = await page.evaluate(async () => {
    const { openTournament } = await import('/src/tournament/index.ts')
    window.session.leave()
    const key = 'test.other-tab'
    const stale = openTournament(document.getElementById('app'), window.menuActions, {
      key, otherTable() { throw Error('Unexpected rival job') },
    })
    localStorage.setItem(key, window.session.tour.save())
    const previous = localStorage.getItem(key)
    try { await stale.start('Late tab') } catch { /* checked below */ }
    return [stale.phase, stale.saveError, previous === localStorage.getItem(key)]
  })
  assert.deepEqual(conflict, ['blocked', 'conflict', true])
  const access = await page.evaluate(async () => {
    const { openTournament } = await import('/src/tournament/index.ts')
    let denied = true
    const storage = {
      getItem(key) {
        if (denied) throw Error('Storage denied')
        return localStorage.getItem(key)
      },
      setItem() { throw Error('Unexpected write while loading') },
    }
    const reload = openTournament(document.getElementById('app'), window.menuActions, { storage })
    const before = reload.saveError
    denied = false
    const status = reload.retryLoad()
    const same = reload.tour?.save() === window.session.tour.save()
    reload.dispose()
    return [before, status, same]
  })
  assert.deepEqual(access, ['unavailable', 'loaded', true])
  const rejected = await page.evaluate(async () => {
    const { Tour, openTournament } = await import('/src/tournament/index.ts')
    const key = 'unsupported'
    const source = window.session.tour
    const data = new Tour(source.playerId, source.current.seeds, source.schedule[0].startsAt, 3).save()
    localStorage.setItem(key, data)
    const other = openTournament(document.getElementById('app'), window.menuActions, { key })
    const failure = await other.resume().catch(error => error.message)
    const report = [other.phase, failure, localStorage.getItem(key) === data]
    other.dispose()
    return report
  })
  assert.deepEqual(rejected, ['unsupported', 'This host requires best of five', true])
  if (process.argv.includes('--career')) await verifyCareer(page, process.argv.includes('--native') || variation)
  const teardown = await page.evaluate(async () => {
    const { tournamentModule, openTournament } = await import('/src/tournament/index.ts')
    const root = document.getElementById('app')
    const check = openTournament(root, window.menuActions).checkHost()
    tournamentModule(root).dispose()
    return check.then(() => 'unexpected startup', error => error.name)
  })
  assert.equal(teardown, 'AbortError')
  if (parallel) {
    console.log('Peak table workers', peak)
    assert.ok(peak >= (fallback ? 1 : 2))
  }
  assert.deepEqual(errors, [])
  console.log('Menu root, pause and launch passed', opening)
} finally {
  await browser?.close()
  await server.close()
}
