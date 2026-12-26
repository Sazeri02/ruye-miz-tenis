import { test } from 'node:test'
import assert from 'node:assert/strict'
import { descent, inputs, mapper, pad, validation } from './analog.mjs'
import { report, threshold } from './signs.mjs'

test('synthetic pad is constrained to one stick and one active trigger', () => {
  for (const v of [[1, 1, 0], [0, 0, 1.1], [NaN, .2, 0]]) assert.throws(() => pad(...v, false))
  const raw = pad(0, 1, -.6, true)
  assert.equal(raw.buttons[5].pressed, true)
  assert.equal(raw.buttons[6].value, .6)
  assert.equal(raw.buttons[7].value, 0)
})

test('the standard mapper shapes the grid and rejects repeated held shots', async () => {
  const map = await mapper()
  const rows = Array.from(inputs(), map)
  assert.equal(rows.length, 300)
  assert.equal(new Set(rows.map(x => JSON.stringify(x))).size, rows.length)
  const raw = {x: Math.SQRT1_2, y: Math.SQRT1_2, trim: -.55, hold: 20}
  const release = map(raw)
  assert.ok(Math.abs(release.spin + .5/.95) < 1e-12)
  assert.ok(Math.abs(release.aimX - .88) < 1e-12)
  assert.ok(Math.abs(release.aimZ - .88) < 1e-12)
  assert.ok(Math.abs(release.power - .76 * .32 * .78) < 1e-12)
  assert.ok(map({...raw, hold: 140}).power > release.power)
  assert.throws(() => map({...raw, hold: 0}))
})


test('spin reversal requires a pair of unambiguous brackets', () => {
  const event = (kind, side, top) => ({ kind, side,
    bracket: top === null ? null : {after: {top}, before: {top: 42}} })
  const row = (seed, a, b) => ({
    raw: {x: 0, y: 1, trim: -.75, hold: 20}, seed, outcome: 'landed',
    events: [event('paddle', 0, a), event('table', 0, b), event('table', 1, 51),
      event('paddle', 1, 3), event('table', 0, 95)],
  })
  const rows = [row(16,-1,8),row(18,0,9),row(20,-1,null),row(22,null,0)]
  const [s] = report(rows)
  assert.equal(s.pairs, 2)
  assert.equal(s.reversedToTop, 1)
  assert.deepEqual(s.exit, {n: 3, negative: 2, zero: 1, median: -1})
  assert.equal(s.approach.median, 42)
  assert.throws(() => report([...rows, rows[0]]))
  assert.throws(() => report([row(0, NaN, 2)]))
})

test('pressure scan separates missing, multiple and absent crossings', () => {
  const series = f => Array.from({length: 51}, (_, i) => ({
    raw: {x: 0, y: 1, hold: 80, trim: -i/50}, seed: 16, outcome: 'serve_miss',
    events: [{kind: 'paddle', side: 0, bracket: {after: {top: f(i)}}}],
  }))
  const one = series(i => 36-i)
  assert.deepEqual(threshold(one).brackets, {'0.72..0.74': 1})
  assert.equal(threshold(one.slice(1)).missing, 1)
  assert.equal(threshold(series(i => i % 2 ? 1 : 0)).never, 1)
  assert.equal(threshold(series(i => i % 2 ? -1 : 1)).multiple, 1)
  assert.equal(threshold(series(() => -1)).startsNegative, 1)
  assert.throws(() => threshold([...one, one[0]]))
})

test('off-grid pairs vary radius only and stay within controller bounds', () => {
  const pairs = Array.from(validation())
  assert.equal(pairs.length, 128)
  assert.equal(new Set(pairs.map(x => x.angle)).size, 64)
  for (let i = 0; i < pairs.length; i += 2) {
    const [a, b] = pairs.slice(i, i + 2)
    assert.equal(a.sample, i/2 + 1)
    for (const key of ['sample', 'angle', 'hold', 'trim']) assert.equal(a[key], b[key])
    assert.ok(a.hold >= 10 && a.hold <= 100 && Math.abs(a.trim) < 1)
    assert.ok(a.radius > .8 && a.radius < 1 && b.radius === 1)
    assert.ok(Math.abs(a.x * b.y - a.y * b.x) < 1e-12)
    assert.ok(Math.abs(Math.hypot(a.x, a.y) - a.radius) < 1e-12)
  }
})

test('descending plane check requires free motion after receiver contact', () => {
  const packet = (x,y,z) => [...Array(9), x,y,z]
  const a = packet(.1,.79,1.35), b = packet(.11,.77,1.39)
  const hit = {kind: 'paddle', side: 1, tick: 340}
  const result = descent(400,a,b,[hit])
  assert.ok(Math.abs(result.x - .105) < 1e-12 && Math.abs(result.z - 1.37) < 1e-12)
  assert.equal(descent(400,b,a,[hit]), undefined)
  assert.equal(descent(340,a,b,[hit]), undefined)
  for (const kind of ['net','table','floor']) {
    assert.equal(descent(400,a,b,[hit,{kind}]), undefined)
  }
  assert.equal(descent(400,a,b,[{...hit,side: 0}]), undefined)
})
