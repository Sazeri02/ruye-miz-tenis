// Feed the native competition.cpp output on stdin. This test uses the
// actual release Wasm and the same decoder and career capture as the app.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { text } from 'node:stream/consumers'
import { loadModules } from './release_modules.mjs'
import { scoreHistory } from './score_history.mjs'
import init from '../../../dist/wasm/studio.mjs'

const rows = (await text(process.stdin)).split(/\r?\n/)
const expected = rows.filter(s => s.startsWith('card '))
const decisions = rows.filter(s => s.startsWith('shots ')).map(s => s.slice(6).split(' ').map(Number))
const skips = rows.filter(s => s.startsWith('skip ')).map(s => s.slice(5).split(' ').map(Number))
const extras = rows.filter(s => s.startsWith('extra ')).map(row => {
  const [, seed, tick, raw, accepted, result] = row.split(' ')
  return { seed: +seed, tick: +tick, raw: +raw, accepted: +accepted, result }
})
const calls = rows.filter(s => s.startsWith('call ')).map(s => s.slice(5).split(' ').map(Number))
// Require the requested complete set. A truncated stress trace must
// never pass as a successful 16-seed check.
assert.equal(expected.length, process.argv.includes('--stress') ? 128 : 16)
assert(calls.length >= decisions.length)
const server = await loadModules()
try {
  const { decode } = await server.ssrLoadModule('/src/app/engine.ts')
  const { captureScorecard } = await server.ssrLoadModule('/src/career/scorecard.ts')
  const ui = existsSync('src/ui/statistics.ts')
    ? await server.ssrLoadModule('/src/ui/statistics.ts') : null
  const display = existsSync('src/ui/score.ts')
    ? await server.ssrLoadModule('/src/ui/score.ts') : null
  const wasm = await init()
  const exhibitionBestOf = wasm._tt_engine_best_of()
  const history = process.argv.includes('--history') ? scoreHistory(wasm) : null
  let games = 0, points = 0, ticks = 0, extendedGames = 0, decidingGames = 0
  let longest = { seed: -1, ticks: 0 }
  const contactDifferences = []
  const additionalByRuling = {}
  const excluded = { onAward: 0, earlier: 0, samePlayer: 0, beforeBounce: 0, maxLead: 0 }
  let batches = 0
  let gaps = 0, rawContacts = 0, accepted = 0
  let labels = 0, formatSensitive = 0
  let announced = 0, signals = 0, lets = 0, extended = 0, matchPoints = 0
  for (const [seed, row] of expected.entries()) {
    const [id, tick, shots, pa, pb, sa, sb, wa, wb, a, b, ...scores] = row.slice(5).split(' ').map(Number)
    assert.equal(id, seed)
    const stats = ui && new ui.MatchStatistics()
    const capture = captureScorecard()
    const best = [0, 0]
    let streak = 0, last, result
    let striker, court, bounces, strikes, lastServer, contacts
    const ignored = []
    let longestRaw = { count: 0 }
    const initial = wasm._tt_reset(seed)
    let frame = decode(wasm.HEAPF64, initial)
    history?.record(initial, 0)
    while (frame.state.phase !== 'match' && frame.state.tick < tick) {
      const { phase, server, tick: previous } = frame.state
      const serve = phase === 'ready' && server === 0
      const offset = wasm._tt_step(0, 0, 0, 0, .55, 0, +((previous + 1) % 43 === 0), +serve)
      frame = decode(wasm.HEAPF64, offset)
      assert.equal(frame.state.tick, previous + 1)
      history?.record(offset, frame.state.tick)
      if (history) {
        const crossed = phase === 'game' && frame.state.phase === 'ready'
        if (crossed || frame.events.some(e => e.kind === 'point' || e.kind === 'let'))
          history.inspect(frame.state.tick, crossed)
      }
      let skipped = false
      for (const event of frame.events) {
        stats?.observe(event, frame.state.score)
        // Independent v1 presentation check. A raw contact can be
        // an obstruction or a dead ball. Wait for both service bounces
        // and the correct landing for every further strike.
        if (event.kind === 'serve') {
          lastServer = striker = court = event.side
          bounces = strikes = contacts = 0
          ignored.length = 0
        }
        if (event.kind === 'table' && event.side === court && event.position.y > .76) {
          ++bounces
          court = 1 - court
        }
        if (event.kind === 'paddle') {
          ++contacts
          if (event.side === striker && (!strikes || bounces === strikes + 1)) {
            ++strikes
            striker = 1 - striker
          } else {
            skipped = true
            ignored.push({ tick: event.tick, side: event.side, repeat: event.side !== striker })
          }
        }
        if (event.kind === 'point' || event.kind === 'let') {
          const [source, time, game, format, next, first, a, b, signal, gamePoint,
            matchPoint, tied, hand, over, final] = calls[announced++]
          const { score, games, server, phase } = frame.state
          assert.equal(source, seed)
          assert.equal(time, event.tick)
          assert.equal(exhibitionBestOf, format)
          assert.equal(game, games[0] + games[1] + 1 - over)
          assert.equal(next, server)
          assert.equal(hand, +(event.kind === 'let'))
          assert.equal(over, +(phase === 'game' || phase === 'match'))
          assert.equal(final, +(phase === 'match'))
          assert.equal(first, over ? event.side : server)
          assert.deepEqual([a, b], [score[first], score[1 - first]])
          assert.equal(signal, !over && next !== lastServer ? next : 2)
          const high = Math.max(...score)
          const leader = score[0] === high ? 0 : 1
          const deuce = !over && high >= 10 && score[0] === score[1]
          const chance = !over && high >= 10 && !deuce
          assert.equal(tied, +deuce)
          assert.equal(gamePoint, chance ? leader : 2)
          assert.equal(matchPoint, chance && games[leader] * 2 + 1 === format ? leader : 2)
          if (display) {
            const state = { points: score, games, server, bestOf: exhibitionBestOf,
              betweenGames: phase === 'game', winner: final ? event.side : undefined }
            const expected = final ? 'Final' : over ? 'Game over' : tied ? 'Deuce'
              : matchPoint !== 2 ? 'Match point' : gamePoint !== 2 ? 'Game point' : ''
            assert.equal(display.gameNumber(state), game)
            assert.equal(display.stakes(state), expected)
            const names = ['Player 1', 'Player 2']
            const spoken = display.spokenScore(state, names)
            assert(spoken.includes('Game ' + game + '.'))
            for (const [index, name] of names.entries()) assert(spoken.includes(name + ' ' + score[index]))
            if (final) assert(spoken.includes(names[first] + ' wins the match'))
            else if (!over) assert(spoken.includes(names[next] + ' to serve'))
            if (expected && !final) assert(spoken.includes(expected))
            // An exhibition host can omit the format. Measure the effect
            // independently from verifying a fully specified scoreboard.
            if (display.stakes({ ...state, bestOf: undefined }) !== expected) ++formatSensitive
            ++labels
          }
          signals += +(signal !== 2)
          lets += hand
          extended += tied
          matchPoints += +(matchPoint !== 2)
        }
        if (event.kind === 'point') {
          assert.deepEqual(decisions[points], [seed, event.tick, strikes])
          rawContacts += contacts
          accepted += strikes
          const difference = contacts - strikes
          assert.equal(difference, ignored.length)
          for (const gap of ignored) {
            history?.contact(gap.tick, event.tick)
            if (gap.repeat) ++excluded.samePlayer
            else ++excluded.beforeBounce
            if (gap.tick === event.tick) ++excluded.onAward
            else ++excluded.earlier
            excluded.maxLead = Math.max(excluded.maxLead, event.tick - gap.tick)
          }
          let result
          if (difference) {
            const extra = extras[gaps++]
            assert(extra, 'Missing contact discrepancy at ' + seed + '/' + event.tick)
            result = extra.result
            assert.deepEqual(extra, { seed, tick: event.tick, raw: contacts, accepted: strikes, result })
            additionalByRuling[result] = (additionalByRuling[result] ?? 0) + difference
          }
          if (contacts > longestRaw.count) longestRaw = { count: contacts, tick: event.tick, result, ignored: ignored.slice() }
          ++points
          streak = last === event.side ? streak + 1 : 1
          last = event.side
          best[last] = Math.max(best[last], streak)
        }
        if (event.kind === 'game') {
          ++games
          last = undefined
        }
        result = capture(event, frame.state) ?? result
      }
      if (skipped) assert.deepEqual(skips[batches++], [seed, frame.state.tick, contacts, strikes])
    }
    assert.equal(frame.state.tick, tick)
    assert.equal(frame.state.phase, 'match')
    assert.deepEqual(result.card.flat(), scores)
    assert(result.card.length >= 3 && result.card.length <= 5)
    ticks += tick
    if (tick > longest.ticks) longest = { seed, ticks: tick, games: result.card }
    decidingGames += +(result.card.length === 5)
    extendedGames += result.card.filter(pair => Math.min(...pair) >= 10).length
    assert.deepEqual(best, [a, b])
    if (stats) {
      const summary = stats.read()
      assert.deepEqual(summary.games.flat(), scores)
      assert.deepEqual(summary.players.map(p => p.won), [pa, pb])
      assert.deepEqual(summary.players.map(p => p.services), [sa, sb])
      assert.deepEqual(summary.players.map(p => p.serviceWins), [wa, wb])
      // UI versions which count every paddle contact can overstate a
      // shot count. Keep this diagnostic separate from score parity.
      if (summary.longest !== shots) contactDifferences.push({
        seed, shots, ui: summary.longest, firstRawMaximum: longestRaw
      })
    }
  }
  assert.equal(points, decisions.length)
  assert.equal(batches, skips.length)
  assert.equal(gaps, extras.length)
  assert.equal(rawContacts - accepted, Object.values(additionalByRuling).reduce((a, b) => a + b, 0))
  assert.equal(announced, calls.length)
  if (display) assert.equal(labels, calls.length)
  if (history) {
    assert.equal(history.totals.crossings, games - expected.length)
    assert.equal(history.totals.resets, expected.length)
    assert.equal(history.totals.contacts + history.totals.unavailable, rawContacts - accepted)
    assert.equal(history.totals.seeks, expected.length + history.totals.contacts +
      5 * (announced + history.totals.crossings))
  }
  const summary = {
    rawContacts, accepted, additionalByRuling, excluded, history: history?.totals, matches: expected.length, games, points, ticks, longest, extendedGames, decidingGames,
    labels, formatSensitive, announced, signals, lets, extended, matchPoints, ui: !!ui, contactDifferences
  }
  console.log(process.argv.includes('--json') ? JSON.stringify(summary) : summary)
} finally {
  await server.close()
}
