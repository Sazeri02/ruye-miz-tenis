// Full integration only. Drive player 0 with an additional native CPU for this
// test. Tournament runs the other matches in its own worker and WASM instance.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'

const server = await createServer({ server: { host: '127.0.0.1', port: 5199 } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader']
  })
  const page = await browser.newPage({ viewport: { width: 480, height: 480 } })
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForSelector('canvas[data-tick]')
  const result = await page.evaluate(async () => {
    const tournament = await import('/src/tournament/index.ts')
    const api = await import('/src/career/index.ts')
    const ai = await import('/src/ai/index.ts')
    const { decode } = await import('/src/app/engine.ts')
    const { createLoop } = await import('/src/app/loop.ts')
    const wasm = await (await import('/wasm/studio.mjs')).default()
    const { prepareAppearance } = await import('/src/career/appearance.ts')
    let other = 0
    const adapter = {
      ...tournament,
      createWorkerTable() {
        const worker = tournament.createWorkerTable()
        return {
          ...worker,
          async run(...args) {
            const result = await worker.run(...args)
            other++
            return result
          }
        }
      }
    }
    const root = document.querySelector('#app')
    const career = api.careerFor(root)
    const design = (await import('/src/design/index.ts')).designFor(root)
    design.configure({ guidance: 'off' })
    const observer = tournament.tournamentModule(root)
    const cpu = ai.createModule()
    let appliedSeed
    const engine = {
      reset(seed) {
        appliedSeed = seed
        cpu.bind(wasm, seed ^ 12345, 'elite', 0)
        const ptr = wasm._tt_reset(seed)
        return decode(wasm.HEAPF64, ptr).state
      },
      step(c) {
        const ptr = wasm._tt_step(c.moveX, c.moveZ, c.aimX, c.aimZ, c.power, c.spin, +c.swing, +c.serve)
        return decode(wasm.HEAPF64, ptr)
      }
    }
    const outcomes = []
    const driver = { input(c, s) { Object.assign(c, cpu.command(s)) } }
    career.start({ name: 'Sia', style: 'balanced', hand: 'left' })
    const seeds = new Set()
    const standings = []
    for (let week = 1; week <= api.calendar.length; week++) {
      const forecasts = api.rankingForecast(career.state)
      if (career.state.week !== week) throw Error('Wrong week after settlement')
      career.trainPlan(['precision', 'rest'])
      for (let round = 0; round < 3; round++) {
        const binding = await prepareAppearance(career, observer, adapter, new AbortController().signal)
        const preview = api.drawPreview(binding)
        const rows = preview.stages.flatMap(s => s.matches)
        const now = rows.filter(m => m.current)
        if (now.length !== 1 || rows.filter(m => m.onPath).length !== 3 - round ||
            !now[0].entrants[binding.nearIndex].mine ||
            now[0].entrants[1 - binding.nearIndex].name !== binding.fixture.opponent) {
          throw Error('Wrong route or next opponent in the draw')
        }
        const loop = createLoop(engine, [driver, observer, career], 0)
        let request
        const match = api.launchCareerMatch(root, {
          restart(seed, skill) {
            request = { seed, skill }
            loop.restart(seed)
          },
          setPaused: loop.setPaused
        }, binding)
        if (request.seed !== match.engineSeed || request.skill !== match.skill) throw Error('Launch request mismatch')
        const { settings, opponent } = design.read()
        if (settings.handedness !== 'left' || settings.guidance !== 'off' || opponent.skill !== request.skill) {
          throw Error('Incorrect design profile ' + JSON.stringify(settings) + ', requested ' + request.skill)
        }
        if (seeds.has(request.seed)) throw Error('Repeated match seed')
        seeds.add(request.seed)
        if (match.engineSeed !== tournament.fixtureSeed(binding.matchId)) throw Error('Seed mismatch')
        if (match.names[0] !== 'Sia' || match.names[1] !== binding.fixture.opponent) throw Error('Names mismatch')
        let ticks = 0
        for (let i = 0; i < 10000 && career.active; i++) ticks = loop.advance(i * 50).tick
        if (appliedSeed !== match.engineSeed) throw Error('Host did not reset to the proposed seed')
        if (observer.activeMatchId || observer.error || observer.notificationError || career.active) {
          throw Error(observer.error ?? observer.notificationError ?? 'No result')
        }
        const record = career.state.results.at(-1)
        if (!record || record.opponent !== binding.fixture.opponent || record.id !== binding.fixture.id) {
          throw Error('Wrong result')
        }
        outcomes.push({ week, round, near: binding.nearIndex, opponent: record.opponent, games: record.games, ticks, requested: match.skill })
        const rival = api.headToHead(career.state, record.opponent)
        const prior = outcomes.filter(o => o.opponent === record.opponent)
        if (rival.recent[0].id !== record.id || rival.wins + rival.losses !== prior.length ||
            rival.gamesWon !== prior.reduce((sum, o) => sum + o.games[0], 0) ||
            rival.gamesLost !== prior.reduce((sum, o) => sum + o.games[1], 0)) throw Error('Wrong series total')
        const report = api.seasonReport(career.state, 1)
        if (report.wins + report.losses !== outcomes.length ||
            report.gamesWon + report.gamesLost !== outcomes.reduce((n, m) => n + m.games[0] + m.games[1], 0)) {
          throw Error('Wrong match or game count in season report')
        }
        const table = api.rankingHistory(career.state)
        if (table.length !== week - Number(!record.points)) throw Error('Unexpected number of ranking awards')
        if (record.points) {
          const expected = forecasts[round + Number(record.won)]
          if (table[0].rank !== expected.rank || table[0].total !== expected.total ||
              table[0].result.opponent !== match.names[1]) throw Error('Incorrect leaderboard after native match')
          standings.push(table[0].rank)
        }
        if (!record.won) break
      }
    }
    const closed = api.seasonReport(career.state, 1)
    if (!closed.complete || closed.finishes.length !== standings.length || api.seasonReport(career.state).points) {
      throw Error('Season points leaked into the next year')
    }
    const replay = api.importCareer(career.backup())
    if (JSON.stringify(replay.state) !== JSON.stringify(career.state)) throw Error('Season replay diverged')
    return { outcomes, other, standings, rank: career.state.rank, season: replay.state.season, stops: api.calendar.length }
  })
  assert.equal(result.season, 2)
  assert.equal(result.outcomes.filter(m => m.round === 0).length, result.stops)
  for (const match of result.outcomes) assert.equal(Math.max(...match.games), 3)
  console.log(JSON.stringify(result))
} finally {
  await browser?.close()
  await server.close()
}
