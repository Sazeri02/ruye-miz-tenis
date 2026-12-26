// Observe only the public WASM ABI. Reconstruct the expected scoreboard
// independently from point events, service rotation and game boundaries.
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
const { default: init } = await import(pathToFileURL('dist/wasm/studio.mjs'))
const wasm = await init()
const hz = wasm._tt_hz()
assert.equal(hz, 240)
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

function command(s, seed) {
  const t = s.tick
  const dir = ((t / 120 | 0) + seed) % 3 - 1
  const move = (seed % 4 === 0 ? .4 : 0) * dir
  return [move, 0, .25 * dir, -.5, .4 + .05 * (seed % 10), .3 * dir,
    +(s.phase === 1 && (t + seed) % (60 + seed % 13) === 0),
    +(s.phase === 0 && s.server === 0)]
}

function match(seed) {
  let state = read(wasm._tt_reset(seed))
  assert.equal(state.server, seed % 2)
  assert.deepEqual(state.points, [0, 0])
  assert.deepEqual(state.games, [0, 0])
  assert.deepEqual(state.events, [])
  assert.equal(state.tick, 0)
  assert.equal(state.phase, 0)
  let points = [0, 0], games = [0, 0], first = state.server
  let between = false, rally = false, lastDecision = 0
  for (let t = 1; t <= 160000; ++t) {
    const msg = 'seed ' + seed + ', tick ' + t
    state = read(wasm._tt_step(...command(state, seed)))
    assert.equal(state.tick, t, msg)
    assert.ok(t - lastDecision < hz * 20, 'no decision for 20s: ' + msg)
    totals.ticks++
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
        if (kind === 6) { totals.lets++; continue }
        totals.points++
        points[side]++
        if (points[0] === points[1] && points[0] >= 10) totals.deuce++
        won = points[side] >= 11 && points[side] - points[1 - side] >= 2
        if (won) {
          games[side]++
          totals.games++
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
      for (let j = 1; j <= hz; ++j) {
        const after = read(wasm._tt_step(1, 1, 1, 1, 1, 1, 1, 1))
        assert.deepEqual(after, { ...state, tick: t + j, events: [] }, 'terminal drift: ' + msg)
      }
      return
    }
    if (won) assert.equal(state.phase, 3, msg)
    if (between) assert.equal(state.phase, 3, msg)
    if (rally) assert.equal(state.phase, 1, msg)
  }
  assert.fail('match did not finish for seed ' + seed)
}

for (let seed = 0; seed < 8; seed++) match(seed)
assert.equal(totals.matches, 8)
assert.ok(totals.games >= 24 && totals.games <= 40)
assert.ok(totals.points >= 11 * totals.games)
assert.ok(totals.contacts > totals.points)
assert.equal(totals.starts, totals.points + totals.lets)
assert.equal(totals.gameBreaks, totals.games - totals.matches)
console.log(JSON.stringify(totals))
