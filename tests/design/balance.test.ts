import { test } from 'vitest'
import assert from 'node:assert/strict'
import { difficulties, opponentTuning, resolveSettings, reviewOpportunity } from '../../src/design'

test('match defaults suppress live prompts and ignore corrupt preferences', () => {
  for (const raw of [null, 3, undefined, { difficulty: '__proto__', guidance: 'practice', skill: NaN }]) {
    assert.deepEqual(resolveSettings(raw), { difficulty: 'advanced', guidance: 'between-points', handedness: 'right' })
  }
  const saved = { difficulty: 'elite', guidance: 'practice', handedness: 'left' }
  assert.deepEqual(resolveSettings(saved, true), saved)
  assert.equal(resolveSettings({ guidance: 'off' }, true).guidance, 'off')
})

test('each level reacts faster and attacks more often without mutating presets', () => {
  const rows = difficulties.map(opponentTuning)
  for (let i = 1; i < rows.length; i++) {
    const [a, b] = [rows[i-1], rows[i]]
    assert.ok(a.skill !== b.skill && a.attackShare < b.attackShare)
    assert.ok(a.reactionMs > b.reactionMs && a.aimSpreadM > b.aimSpreadM)
  }
  rows[0].skill = 'elite'
  assert.ok(opponentTuning('club').skill === 'club')
})

test('shot selection changes with the opportunity and the available margin', () => {
  for (const [heightM, setupMs, marginM, expected] of [
    [-0.08, 120, 0.23, 'contain'], [0.01, 225, 0.23, 'drive'],
    [0.18, 350, 0.25, 'finish'], [0.18, 350, 0.13, 'drive'],
  ] as const) assert.equal(reviewOpportunity({ heightM, setupMs, marginM }).recommended, expected)
  for (const bad of [NaN, Infinity, -1]) {
    assert.throws(() => reviewOpportunity({ heightM: 0, setupMs: bad, marginM: 0 }), RangeError)
  }
})

test('more time never increases risk, aggressive choices always cost recovery', () => {
  const totals = { contain: 0, drive: 0, finish: 0 }
  for (let h = -12; h <= 24; h += 2) for (let m = 0; m <= 32; m += 2) {
    let previous = [1, 1, 1]
    for (let setupMs = 0; setupMs <= 450; setupMs += 10) {
      const { recommended, choices } = reviewOpportunity({ heightM: h/100, marginM: m/100, setupMs })
      totals[recommended]++
      choices.forEach(({ risk, pressure, recoveryMs }, i) => {
        assert.ok(0 <= risk && risk <= previous[i])
        if (i) {
          assert.ok(risk >= choices[i-1].risk)
          assert.ok(pressure > choices[i-1].pressure && recoveryMs > choices[i-1].recoveryMs)
        }
        previous[i] = risk
      })
    }
  }
  assert.equal(Object.values(totals).reduce((a, b) => a + b), 14858)
  assert.ok(Object.values(totals).every(n => n > 500))
})

test('difficulty choices bind to the three CPU skill identifiers in order', () => {
  const bindings = difficulties.map(id => opponentTuning(resolveSettings({ difficulty: id }).difficulty).skill)
  assert.deepEqual(bindings, ['club', 'advanced', 'elite'])
  assert.equal(resolveSettings().difficulty, 'advanced')
})

test('a low contact against incoming topspin favors control while a higher one preserves attack', () => {
  const low = { heightM: 0.01, setupMs: 500, marginM: 0.28 }
  assert.equal(reviewOpportunity({ ...low, topRatio: 0.4 }).recommended, 'contain')
  assert.equal(reviewOpportunity({ ...low, topRatio: 0.1 }).recommended, 'drive')
  assert.equal(reviewOpportunity({ ...low, topRatio: 0.4, heightM: 0.08 }).recommended, 'drive')
  assert.equal(reviewOpportunity({ ...low, topRatio: 0.4, heightM: 0.26 }).recommended, 'finish')
  assert.throws(() => reviewOpportunity({ ...low, topRatio: NaN }), RangeError)
  assert.deepEqual(reviewOpportunity(low), reviewOpportunity({ ...low, topRatio: 0 }))
})
