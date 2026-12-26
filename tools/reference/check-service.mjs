import { test } from 'node:test'
import assert from 'node:assert/strict'
import { classify, commands, summary, topspin } from './service.mjs'

test('topspin follows travel direction, even on a diagonal', () => {
  assert.equal(topspin(0, -4, -80, 0), 80)
  assert.equal(topspin(0, 4, 80, 0), 80)
  assert.equal(topspin(3, 4, 40, -30), 50)
  assert.equal(topspin(-3, -4, 40, -30), -50)
  assert.equal(topspin(3, 4, 30, 40), 0)
  assert.equal(topspin(0, 0, 1, 1), null)
})

const event = (kind, side) => ({ kind, side })
const service = [event('serve', 0), event('paddle', 0), event('table', 0), event('table', 1)]
const received = [...service, event('paddle', 1)]

test('grid represents neutral, short, deep, and both side placements', () => {
  const grid = Array.from(commands())
  assert.equal(new Set(grid.map(c => JSON.stringify(c))).size, 45)
  assert.ok(grid.every(c => c.power >= 0 && c.power <= 1))
  const neutral = grid.filter(c => !c.hold && !c.spin)
  assert.equal(neutral.length, 5)
  assert.equal(neutral.find(c => c.aimZ === 0).power, .28 * .76)
  assert.ok(neutral.find(c => c.aimZ > 0).power < .28 * .76)
})

test('table contact after a net touch can be playable', () => {
  const clipped = [...received, event('net', 1)]
  assert.equal(classify([...clipped, event('table', 0)]), 'landed')
  assert.equal(classify([...clipped, event('table', 1)]), 'own_half')
  assert.equal(classify([...clipped, event('floor', 1)]), 'return_miss')
  assert.equal(classify([...clipped, event('paddle', 0)]), 'blade_before_landing')
  assert.equal(classify([...service, event('table', 1)]), 'no_reception')
  assert.equal(classify([...service, event('let', 0)]), 'let')
  assert.equal(classify([...service.slice(0, 3), event('net', 0)]), 'serve_miss')
})

test('angle and spin summaries omit ambiguous event brackets', () => {
  const a = { ...event('paddle', 1), y: .90, tick: 301,
    bracket: { before: {top: 45}, after: {vx: 3, vy: 5, vz: 4} } }
  const b = { ...a, y: 1, bracket: null }
  const group = summary([a, b].map(hit => ({
    events: [...service, hit, event('net', 1)], outcome: 'own_half',
  })))
  assert.equal(group.netFirst, 2)
  assert.equal(group.bracketed, 1)
  assert.equal(group.medians.contactY, .95)
  assert.equal(group.medians.incomingTop, 45)
  assert.equal(group.medians.returnElevationDeg, 45)
  assert.equal(summary([]).medians.returnElevationDeg, null)
})
