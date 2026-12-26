// Observe only the public WASM ABI. Reconstruct the expected scoreboard
// independently from point events, service rotation and game boundaries.
import { driver } from './intent.mjs'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
const { default: init } = await import(pathToFileURL('dist/wasm/studio.mjs'))
const wasm = await init()
const hz = wasm._tt_hz()
assert.equal(hz, 240)
const repetitions = process.argv.includes('--stress') ? 128 : 8
const totals = { ticks: 0, points: 0, games: 0, matches: 0, lets: 0, deuce: 0,
  starts: 0, longestDecisionGap: 0, contacts: 0, gameBreaks: 0, matchWins: [0, 0] }

function read(ptr) {
  assert.ok(ptr && !(ptr % 8))
  const start = ptr / 8, count = wasm.HEAPF64[start + 38]
  assert.ok(Number.isInteger(count) && count >= 0 && count <= 16)
  const data = wasm.HEAPF64.slice(start, start + 39 + 7 * count)
  assert.ok(data.every(Number.isFinite))
  assert.equal(data[0], 1)
  assert.equal(data[1], hz)
  assert.ok(Number.isInteger(data[3]) && data[3] >= 0 && data[3] <= 4)
  assert.ok([0, 1].includes(data[4]))
  const events = []
  for (let i = 39; i < data.length; i += 7) {
    assert.equal(data[i], data[2])
    assert.ok(Number.isInteger(data[i + 1]) && data[i + 1] >= 0 && data[i + 1] <= 8)
    assert.ok(data[i + 2] === 0 || data[i + 2] === 1)
    events.push([data[i + 1], data[i + 2]])
  }
  return { tick: data[2], phase: data[3], server: data[4], points: [data[5], data[6]],
    games: [data[7], data[8]], events, physical: data.slice(9, 38) }
}

function expectedServer(points, first) {
  const n = points[0] + points[1]
  return (first + (n < 20 ? Math.floor(n / 2) : n - 20)) % 2
}

const { PlayerInput } = await import(pathToFileURL('src/controls/input.ts'))
const { commandFor } = await import(pathToFileURL('src/controls/commands.ts'))

function command(s, sample) {
  const d = s.physical
  const c = sample({ tick: s.tick, phase: ['ready', 'rally', 'point', 'game', 'match'][s.phase],
    server: s.server, ball: { position: {x: d[0], z: d[2]}, velocity: {x: d[3], z: d[5]} },
    players: [{position: {x: d[9]}}] })
  return [c.moveX, c.moveZ, c.aimX, c.aimZ, c.power, c.spin, +c.swing, +c.serve]
}

function match(seed) {
  const sample = driver(seed % 8, PlayerInput, commandFor)
  let state = read(wasm._tt_reset(seed))
  assert.equal(state.server, seed % 2)
  assert.deepEqual(state.points, [0, 0])
  assert.deepEqual(state.games, [0, 0])
  assert.deepEqual(state.events, [])
  assert.equal(state.tick, 0)
  assert.equal(state.phase, 0)
  let points = [0, 0], games = [0, 0], first = state.server
  let between = false, rally = false, lastDecision = 0
  let resumeTick = 0
  let matchDeuce = 0
  const completed = []
  for (let t = 1; t <= 160000; ++t) {
    const msg = 'seed ' + seed + ', tick ' + t
    state = read(wasm._tt_step(...command(state, sample)))
    assert.equal(state.tick, t, msg)
    assert.ok(t - lastDecision < hz * 20, 'no decision for 20s: ' + msg)
    totals.ticks++
    if (resumeTick && t < resumeTick) {
      assert.equal(state.phase, between ? 3 : 2, 'early restart: ' + msg)
      assert.deepEqual(state.events, [], 'new event during break: ' + msg)
    }
    if (resumeTick === t) {
      assert.equal(state.phase, 0, 'late restart: ' + msg)
      resumeTick = 0
    }
    if (between && state.phase === 0) {
      between = false
      points = [0, 0]
      first = 1 - first
      totals.gameBreaks++
    }
    const outcomes = []
    let won = false, finished = false
    for (const [kind, side] of state.events) {
      if (kind === 0) totals.contacts++
      if (kind === 4) {
        assert.equal(rally, false, 'second serve without decision: ' + msg)
        assert.equal(side, expectedServer(points, first), 'wrong opening actor: ' + msg)
        rally = true
        totals.starts++
      }
      if (kind === 5 || kind === 6) {
        assert.ok(rally, 'decision without serve: ' + msg)
        totals.longestDecisionGap = Math.max(totals.longestDecisionGap, t - lastDecision)
        lastDecision = t
        rally = false
        resumeTick = kind === 5 ? t + hz : 0
        if (kind === 6) { totals.lets++; continue }
        totals.points++
        points[side]++
        if (points[0] === points[1] && points[0] >= 10) {
          totals.deuce++
          matchDeuce++
        }
        won = points[side] >= 11 && points[side] - points[1 - side] >= 2
        if (won) {
          completed.push([...points])
          games[side]++
          totals.games++
          resumeTick += hz
          outcomes.push([7, side])
          if (games[side] === 3) {
            outcomes.push([8, side])
            totals.matchWins[side]++
            finished = true
          }
          between = !finished
        }
      }
    }
    assert.deepEqual(state.events.filter(([k]) => k >= 7), outcomes, msg)
    assert.deepEqual(state.points, points, 'point total ' + msg)
    assert.deepEqual(state.games, games, 'game total ' + msg)
    if (!between && !finished) assert.equal(state.server, expectedServer(points, first), msg)
    if (finished) {
      assert.equal(state.phase, 4, msg)
      totals.matches++
      console.log(JSON.stringify({ seed, games, tick: t, deuce: matchDeuce, completed }))
      for (let j = 1; j <= hz; ++j) {
        const after = read(wasm._tt_step(1, 1, 1, 1, 1, 1, 1, 1))
        assert.deepEqual(after, { ...state, tick: t + j, events: [] }, 'terminal drift: ' + msg)
      }
      return
    }
    assert.equal(state.phase, between ? 3 : rally ? 1 : resumeTick ? 2 : 0, 'phase mismatch: ' + msg)
  }
  assert.fail('match did not finish for seed ' + seed)
}

for (let seed = 0; seed < repetitions; seed++) match(seed)
assert.equal(totals.matches, repetitions)
assert.ok(totals.games >= 3 * repetitions && totals.games <= 5 * repetitions)
assert.ok(totals.points >= 11 * totals.games)
assert.ok(totals.contacts > totals.points)
assert.equal(totals.starts, totals.points + totals.lets)
assert.equal(totals.gameBreaks, totals.games - totals.matches)
console.log(JSON.stringify(totals))
