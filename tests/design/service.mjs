// Integrated deterministic service benchmark. Opening trials stop at the first point.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import init from '../../public/wasm/studio.mjs'

const server = await createServer({
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom',
})
try {
  const { PlayerInput, keyboardLayout, gamepadReader, commandFor } = await server.ssrLoadModule('/src/controls/index.ts')
  const { HZ } = await server.ssrLoadModule('/src/contracts/index.ts')
  const { decode } = await server.ssrLoadModule('/src/app/engine.ts')
  const { createModule } = await server.ssrLoadModule('/src/design/index.ts')
  const game = await init()
  const coach = createModule({ root: {} })
  const practice = createModule({ root: {} })
  const ready = { phase: 'ready', server: 0 }
  const idle = commandFor(new PlayerInput().sample(0), ready)

  function keyboard(keys, hold) {
    const player = new PlayerInput()
    for (const key of [...keys, 'Space']) {
      if (key) player.button('keyboard', key, keyboardLayout[key], true, 0)
    }
    player.button('keyboard', 'Space', keyboardLayout.Space, false, hold)
    return commandFor(player.sample(hold), ready)
  }

  // Standard gamepad reports pass through the real reader, including the
  // first neutral poll required to arm shot buttons on a new controller.
  function pad(keys, hold) {
    const player = new PlayerInput()
    const reader = gamepadReader(player)
    const report = { connected: true, mapping: 'standard', index: 0, id: 'fixture',
      buttons: Array.from({ length: 16 }, () => ({ value: 0, pressed: false })), axes: [0, 0, 0, 0] }
    reader.poll([report], 0)
    const buttons = { ArrowDown: 13, ArrowUp: 12, ArrowLeft: 14, ArrowRight: 15, KeyQ: 6, KeyE: 7 }
    for (const key of keys) if (key) report.buttons[buttons[key]].value = 1
    report.buttons[5].value = 1
    reader.poll([report], 1)
    report.buttons[5].value = 0
    reader.poll([report], 1 + hold)
    return commandFor(player.sample(1 + hold), ready)
  }

  function play(seed, serve) {
    assert.ok(serve.serve && !serve.swing)
    game._tt_reset(seed)
    coach.configure({})
    practice.configure({}, 'switch')
    let bounce = null, contact = false, returned = false
    for (let tick = 1; tick <= 1200; tick++) {
      const c = tick === 1 ? serve : idle
      const ptr = game._tt_step(c.moveX, c.moveZ, c.aimX, c.aimZ, c.power, c.spin, +c.swing, +c.serve)
      const { state, events } = decode(game.HEAPF64, ptr)
      assert.equal(state.tick, tick)
      for (const event of events) {
        coach.event(event, state)
        practice.event(event, state)
        if (event.kind === 'let') return { kind: 'let' }
        if (event.kind === 'paddle' && event.side === 1 && bounce !== null) contact = true
        if (event.kind === 'table') {
          if (event.position.z < 0) bounce ??= -event.position.z
          if (event.position.z > 0 && contact) returned = true
        }
        if (event.kind === 'point') {
          const won = event.side === 0
          assert.deepEqual(coach.read().match.serving, { played: 1, won: +won })
          if (bounce === null) return { kind: 'noFeed' }
          const band = bounce <= 0.68 ? 'close' : 'beyond'
          const report = coach.read().match.servicePatterns.serving
          assert.deepEqual(report[band], { played: 1, returned: +returned, won: +won })
          const drill = practice.read().practice
          if (won && !returned) {
            assert.equal(drill.unanswered, 1)
            assert.equal(drill.results.length, 0)
            assert.ok(drill.feedCue)
          } else assert.equal(drill.feedCue, null)
          return { kind: 'played', bounce, returned, contact, won }
        }
      }
    }
    throw Error('Opening did not finish in 1,200 ticks at seed ' + seed)
  }

  const observed = [{ band: 'inside', count: 0, returned: 0 }, { band: 'beyond', count: 0, returned: 0 }]
  const rows = []
  for (const depth of ['ArrowDown', null, 'ArrowUp']) {
    for (const trim of ['KeyQ', null, 'KeyE']) {
      const row = {
        depth: depth ?? 'neutral', trim: trim ?? 'flat', let: 0, noFeed: 0,
        played: 0, inside68cm: 0, contact: 0, returned: 0, won: 0,
      }
      for (const lateral of ['ArrowLeft', null, 'ArrowRight']) {
        for (const hold of [0, 120, 240, 360]) {
          const keys = [depth, lateral, trim]
          const serve = keyboard(keys, hold)
          assert.deepEqual(pad(keys, hold), serve)
          for (let seed = 0; seed < 32; seed += 2) {
            const result = play(seed, serve)
            row[result.kind]++
            if (result.kind !== 'played') continue
            const band = observed[result.bounce <= 0.68 ? 0 : 1]
            band.count++
            band.returned += +result.returned
            row.inside68cm += +(result.bounce <= 0.68)
            row.contact += +result.contact
            row.returned += +result.returned
            row.won += +result.won
          }
        }
      }
      assert.equal(row.played + row.noFeed + row.let, 192)
      assert.ok(row.returned <= row.contact && row.contact <= row.played)
      rows.push(row)
    }
  }
  console.table(rows)
  console.table(observed)
  // In held mode send preparation, release and idle samples from one
  // controller for the entire match. Keep command replay for comparison.
  const held = process.argv.includes('--held')
  const matched = process.argv.includes('--matched')
  const pressure = held || matched || process.argv.includes('--pressure')
  if (pressure || process.argv.includes('--matches')) {
    const holdTicks = 14
    const holdMs = held || matched ? holdTicks * 1000 / HZ : 60
    const player = new PlayerInput()
    player.button('keyboard', 'KeyU', keyboardLayout.KeyU, true, 0)
    player.button('keyboard', 'KeyU', keyboardLayout.KeyU, false, holdMs)
    const block = commandFor(player.sample(holdMs), { phase: 'rally', server: 1 })
    assert.ok(block.swing)
    const matches = []
    const evidence = {}
    const seeds = pressure ? 16 : 4
    for (const [depth, trim] of [['ArrowDown', null], [null, null], ['ArrowUp', 'KeyQ'], [null, 'KeyQ'], ['alternate', null]]) {
      for (let seed = 0; seed < seeds; seed++) {
        const input = new PlayerInput()
        const alternate = depth === 'alternate'
        const serve = keyboard([alternate ? 'ArrowDown' : depth, trim], 0)
        const longer = keyboard(['ArrowUp', 'KeyQ'], 0)
        let state = decode(game.HEAPF64, game._tt_reset(seed)).state
        coach.configure({})
        let served = 0, serviceWins = 0, localServe = false
        let incoming = false, next = Infinity
        let points = 0, wins = 0
        for (let tick = 1; tick <= 200000; tick++) {
          const ready = state.phase === 'ready' && state.server === 0
          const delivery = alternate && served % 2 ? longer : serve
          let c = ready ? delivery : tick === next ? block : idle
          if (held) {
            const time = tick * 1000 / HZ
            const press = (code, down) => input.button('keyboard', code, keyboardLayout[code], down, time)
            if (ready) {
              const keys = alternate && served % 2 ? ['ArrowUp', 'KeyQ']
                : [alternate ? 'ArrowDown' : depth, trim].filter(Boolean)
              for (const key of keys) press(key, true)
              press('Space', true)
              press('Space', false)
              for (const key of keys.reverse()) press(key, false)
            }
            if (tick === next - holdTicks) press('KeyU', true)
            if (tick === next) press('KeyU', false)
            c = commandFor(input.sample(time), state)
            if (ready) assert.deepEqual(c, delivery)
            // Subtracting two long-running clock values can lose precision.
            if (tick === next) {
              assert.ok(Math.abs(c.power - block.power) < 1e-10)
              assert.deepEqual({ ...c, power: block.power }, block)
            }
          }
          const ptr = game._tt_step(c.moveX, c.moveZ, c.aimX, c.aimZ, c.power, c.spin, +c.swing, +c.serve)
          const frame = decode(game.HEAPF64, ptr)
          state = frame.state
          assert.equal(state.tick, tick)
          for (const event of frame.events) {
            coach.event(event, state)
            if (event.kind === 'serve') localServe = event.side === 0
            if (event.kind === 'paddle') incoming = event.side === 1
            if (incoming && event.kind === 'table' && event.position.z > 0) {
              next = tick + 35
              incoming = false
            }
            if (event.kind === 'let' || event.kind === 'point') {
              next = Infinity
              incoming = false
              if (held) input.cancel()
            }
            if (event.kind === 'point') {
              points++
              wins += +(event.side === 0)
              if (localServe) {
                served++
                serviceWins += +(event.side === 0)
              }
            }
          }
          if (state.phase === 'match') break
        }
        const m = coach.read().match
        assert.ok(m.complete)
        assert.deepEqual(m.fullMatch, { played: points, wins })
        if (m.serviceAdvice || m.thirdBallAdvice) assert.equal(m.suggestedDifficulty, null)
        if (m.thirdBallAdvice) {
          const { server, losses, thirdBallLosses, cause } = m.thirdBallAdvice
          assert.equal(Object.values(losses).reduce((n, x) => n + x, 0), thirdBallLosses)
          assert.equal((server === 0 ? m.followUp.serving : m.followUp.receiving).thirdBallLosses, thirdBallLosses)
          if (cause) assert.ok(losses[cause] * 2 > thirdBallLosses)
        }
        if (served >= 8 && serviceWins === served && m.followUp.serving.returned === 0 &&
            points - served >= 20 && wins - served <= 0.6 * (points - served)) {
          assert.ok(m.serviceAdvice)
        }
        if (pressure) {
          // Cross-check against the points actually won while receiving.
          // Count by service role even if an opening was too short to classify.
          const key = [depth ?? 'neutral', trim ?? 'flat'].join('/')
          const row = evidence[key] ??= {
            matches: 0, swept: 0, receivePoints: 0, receiveWins: 0, lower: 0, higher: 0,
            isolated: 0, broad: 0, withheld: 0, closeOutside: 0,
          }
          const played = points - served
          const won = wins - serviceWins
          const lead = played - 2 * won
          assert.equal(!!m.difficultyReview, !!m.suggestedDifficulty)
          if (m.difficultyReview?.basis === 'receive') {
            assert.equal(m.difficultyReview.wins, won)
            assert.equal(m.difficultyReview.played, played)
            assert.ok(m.difficultyReview.focus)
            assert.equal(m.suggestedDifficulty, 'club')
          } else if (m.difficultyReview?.basis === 'points') {
            assert.equal(m.difficultyReview.wins, wins)
            assert.equal(m.difficultyReview.played, points)
          }
          const concentrated = m.followUp.serving.thirdBallLosses >= Math.max(8, 0.8 * served)
          const broad = played >= 16 && lead > 2.576 * Math.sqrt(played)
          row.matches++
          row.receivePoints += played
          row.receiveWins += won
          row.swept += +(state.games[0] === 0)
          row.lower += +(m.suggestedDifficulty === 'club')
          row.higher += +(m.suggestedDifficulty === 'elite')
          row.isolated += +(concentrated && !broad)
          row.broad += +(concentrated && broad)
          row.withheld += +(concentrated && broad && m.thirdBallAdvice !== null)
          row.closeOutside += +(concentrated && Math.abs(lead) <= 1.96 * Math.sqrt(played) && !!m.suggestedDifficulty)
          assert.ok(won >= 0 && won <= played)
        }
        matches.push({ seed, trim: alternate ? 'mixed' : trim ?? 'flat', depth: depth ?? 'neutral', points, wins, served, serviceWins,
          ...m.followUp.serving, games: state.games.join('–'), cause: m.thirdBallAdvice ? m.thirdBallAdvice.cause ?? 'mixed third' : m.serviceAdvice?.band, unreturnedWins: m.serviceAdvice?.unreturnedWins ?? 0,
          nextLevel: m.suggestedDifficulty })
      }
    }
    console.table(pressure ? evidence : matches)
    if (process.argv.includes('--details')) console.info(JSON.stringify(matches))
  }
  practice.dispose()
  coach.dispose()
} finally {
  await server.close()
}
