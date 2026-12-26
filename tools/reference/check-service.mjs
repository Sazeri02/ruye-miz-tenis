import { test } from 'node:test'
import assert from 'node:assert/strict'
import { classify, commands, summary, topspin, verifyEvents } from './service.mjs'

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

// Two anonymous simulated packets from the current launch study.
// Each row starts with trial number, observed first surface and delta ticks.
test('native replay rejects timing drift and distinguishes opposite misses', async t => {
  const { spawnSync } = await import('node:child_process')
  const { mkdtempSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { fileURLToPath } = await import('node:url')
  const dir = mkdtempSync(join(tmpdir(), 'launch-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const exe = join(dir, 'landing')
  const src = fileURLToPath(new URL('./landing.cpp', import.meta.url))
  const build = spawnSync('c++', ['-std=c++17', '-O2', '-I', 'native', src, '-o', exe], {encoding: 'utf8'})
  assert.equal(build.status, 0, build.stderr)
  const rows = [
    '112 own 47 -0.159881 0.869557 -1.516139 1.242491 0.484077 6.011989 -5.959413 25.958729 -25.839179',
    '312 floor 193 -0.159860 0.920609 -1.472708 1.772735 2.394497 8.964269 -56.455650 40.105014 -18.204083',
  ]
  const run = input => spawnSync(exe, ['--sweep'], { input, encoding: 'utf8' })
  const good = run(rows.join('\n'))
  assert.equal(good.status, 0, good.stderr)
  const results = good.stdout.trim().split('\n').map(line => line.split(' '))
  assert.ok(+results[0][4] > 0)
  assert.ok(+results[1][4] < 0)
  assert.equal(run(rows[0].replace('own 47', 'own 48')).status, 3)
  // A floor-first validation shot. The descent is internal to tick 80.
  const plane = input => spawnSync(exe, ['--plane'], { input, encoding: 'utf8' })
  const bracket = '5 floor 145 -0.1599871614 1.0526938366 -1.1827195318 ' +
    '0.8001851825 0.3787962454 9.2840059566 -79.0335006859 17.1547931439 -3.9190167783 ' +
    '80 0.0826929973 1.3858003112 0.0855364374 1.4134102288'
  const result = plane(bracket)
  assert.equal(result.status, 0, result.stderr)
  assert.ok(Math.abs(+result.stdout.split(' ')[4] - 1.39268588) < 1e-7)
  assert.equal(plane(bracket.replace('80 0.082', '81 0.082')).status, 4)
  assert.equal(plane(bracket.replace('1.385', '1.386')).status, 4)
  assert.equal(plane(bracket + ' extra').status, 4)
  assert.equal(run('112 own 47').status, 2)
})

test('browser point verification catches actor, landmark and timing drift', () => {
  const expected = [{ tick: 10, kind: 'paddle', side: 1, x: 0, y: .93, z: -1.5 }]
  const actual = { tick: 10, kind: 'paddle', side: 1, point: [0, .93, -1.5] }
  assert.equal(verifyEvents(expected, [actual]).maxError, 0)
  for (const change of [{ side: 0 }, { tick: 11 }, { point: [0, .94, -1.5] }]) {
    assert.throws(() => verifyEvents(expected, [{ ...actual, ...change }]))
  }
  assert.throws(() => verifyEvents(expected, []))
})
