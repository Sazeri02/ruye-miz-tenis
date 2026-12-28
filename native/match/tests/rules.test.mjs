import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmdirSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const compiler = process.env.CXX || 'c++'
const unavailable = spawnSync(compiler, ['--version']).error?.code === 'ENOENT'
const flags = [
  '-std=c++17', '-ffp-contract=off', '-Wall', '-Wextra', '-Werror', '-pedantic',
  '-Inative', 'native/match/src/studio.cpp'
]

function runSuite(cxx, wasm = false, name = 'match_test', peers = [], args = []) {
  const parent = join(root, 'build')
  mkdirSync(parent, { recursive: true })
  const dir = mkdtempSync(join(parent, 'match-test-'))
  const file = join(dir, wasm ? 'rules.cjs' : process.platform === 'win32' ? 'rules.exe' : 'rules')
  const options = { cwd: root, encoding: 'utf8', timeout: 60000 }
  try {
    execFileSync(cxx, [...flags, 'native/match/tests/' + name + '.cpp', ...peers, '-O1', '-o', file], options)
    return wasm ? execFileSync(process.execPath, [file, ...args], options) : execFileSync(file, args, options)
  } finally {
    for (const path of [file, join(dir, 'rules.wasm')]) {
      if (existsSync(path)) unlinkSync(path)
    }
    rmdirSync(dir)
  }
}

// Browser-only contributors may have neither toolchain. CI's native CMake
// compiler is available before emsdk is activated. Test Wasm parity when set up.
test.skipIf(unavailable)('C++17 singles rulings and complete-match oracle', () => {
  const native = runSuite(compiler)
  expect(native).toContain('1024 matches, 64310 points')
  expect(native).toMatch(/match: [0-9]+ checks passed/)
  if (process.env.EMSDK) expect(runSuite('em++', true)).toBe(native)
}, 150000)

const ball = 'native/ball/src/ball.cpp'
const paddle = 'native/paddle/src/paddle.cpp'
function available(paths) {
  return !unavailable && paths.every(path => existsSync(join(root, path)))
}
function compare(name, peers) {
  const native = runSuite(compiler, false, name, peers)
  if (process.env.EMSDK) expect(runSuite('em++', true, name, peers)).toBe(native)
  return native
}

test.skipIf(unavailable)('racket actors stay consistent across raw contacts and review', () => {
  expect(compare('racket_side', [])).toContain('racket sides verified')
}, 150000)

test.skipIf(!available([ball]))('700 ball feeds exclude bad feeds from trainee results', () => {
  const result = compare('feeds', [ball])
  const counts = result.match(/(\d+) valid feeds, (\d+) missed feeds, 0 invalid trainee wins/)
  expect(counts).not.toBeNull()
  expect(Number(counts[1]) + Number(counts[2])).toBe(700)
  expect(Number(result.match(/max placement error ([\d.]+) mm/)[1])).toBeLessThanOrEqual(.5)
}, 150000)

test.skipIf(!available([ball, paddle]))('242 paddle serves mirror placement across ends', () => {
  const result = compare('serves', [ball, paddle])
  const ends = [...result.matchAll(/server (\d): (\d+) on target, (\d+) outside/g)]
  expect(ends.map(row => Number(row[1]))).toEqual([0, 1])
  expect(ends[0].slice(2)).toEqual(ends[1].slice(2))
  expect(Number(ends[0][2]) + Number(ends[0][3])).toBe(121)
}, 150000)

const live = ['native/engine/replay.hpp', 'native/ai/opponent.hpp', ball, paddle]
function liveSources() {
  const peers = []
  for (const name of ['engine', 'ai', 'biomech', 'paddle', 'ball']) {
    const source = join(root, 'native', name, 'src')
    if (!existsSync(source)) continue
    for (const file of readdirSync(source).sort())
      if (file.endsWith('.cpp')) peers.push(join(source, file))
  }
  return peers
}

test.skipIf(!available(live))('service review, umpire interventions and deuce replay', () => {
  const trace = compare('officiating', liveSources())
  expect(trace).toContain('unrecorded_interventions_rejected=20')
  expect(trace).toMatch(/interruptions=20 resumed_points=[1-9]\d*/)
  expect(trace).toMatch(/match_point_forks=[1-9]\d*/)
  expect(trace).toMatch(/extended_games=[1-9]\d*/)
  const [, reviewed, samples] = trace.match(/reviews=(\d+) frames=(\d+)/)
  expect(+reviewed).toBeGreaterThan(0)
  expect(+samples).toBeGreaterThan(+reviewed)
}, 180000)

// A browser-only calibration build cannot play matches. Enable this
// comparison in release verification once the live dependencies exist.
// An explicitly requested release must contain a built Wasm module.
const verifyRelease = test.runIf(process.env.QA_RELEASE === '1')
function requireModules(paths) {
  const missing = paths.filter(path => !existsSync(join(root, path)))
  if (unavailable) missing.push(compiler)
  if (missing.length) throw Error('Match release verification needs ' + missing.join(', '))
}
verifyRelease(
  'the release decoder and career scorecard match all native game lines', () => {
    requireModules([...live, 'src/app/engine.ts', 'src/career/scorecard.ts',
      'dist/wasm/studio.mjs', 'dist/wasm/studio.wasm'])
    const stress = process.env.MATCH_STRESS === '1'
    const args = stress ? ['--stress'] : []
    const trace = runSuite(compiler, false, 'competition', liveSources(), args)
    const result = execFileSync(process.execPath, [
      'native/match/tests/report.mjs', '--json', '--history', ...args
    ], {
      cwd: root, input: trace, encoding: 'utf8', timeout: 90000
    })
    const summary = JSON.parse(result)
    expect(summary.matches).toBe(stress ? 128 : 16)
    expect(summary.history.resets).toBe(summary.matches)
    expect(summary.history.crossings).toBe(summary.games - summary.matches)
    expect(summary.history.expired).toBeGreaterThan(0)
    expect(summary.history.seeks).toBeGreaterThan(5 * summary.points)
    const excluded = summary.rawContacts - summary.accepted
    expect(summary.history.contacts + summary.history.unavailable).toBe(excluded)
    expect(summary.excluded.onAward + summary.excluded.earlier).toBe(excluded)
    expect(summary.excluded.samePlayer + summary.excluded.beforeBounce).toBe(excluded)
    expect(summary.games).toBeGreaterThanOrEqual(summary.matches * 3)
    expect(summary.points).toBe(trace.match(/^shots /gm).length)
    const { contactDifferences, ...totals } = summary
    console.info('Match verification', totals, 'UI rally differences', contactDifferences.length,
      'First example', contactDifferences[0])
  }, 160000)

verifyRelease(
  'broadcast contact cuts preserve verified decisions in the live replay window', () => {
    requireModules([...live, 'src/broadcast/replay.ts'])
    const trace = runSuite(compiler, false, 'window', ['-DTT_MATCH_EXPORT_CUTS', ...liveSources()])
    const output = execFileSync(process.execPath, ['native/match/tests/camera.mjs'], {
      cwd: root, input: trace, encoding: 'utf8', timeout: 60000
    })
    const anchors = Number(trace.match(/(\d+) verified camera anchors/)[1])
    expect(anchors).toBeGreaterThan(0)
    expect(output.trim()).toBe(anchors + ' verified replay contact edits')
    expect(trace).toMatch(/prior awards within pre-roll: \d+ before, 0 after/)
    console.info(trace.slice(trace.lastIndexOf('cut ')).split('\n').slice(1).join('\n').trim())
  }, 150000)

verifyRelease(
  'the keyboard service matrix preserves native receive markers and point awards', () => {
    requireModules([...live, 'src/app/engine.ts', 'src/controls/commands.ts',
      'src/controls/input.ts', 'src/controls/devices.ts',
      'dist/wasm/studio.mjs', 'dist/wasm/studio.wasm'])
    const trace = runSuite(compiler, false, 'returns', liveSources(), ['--trace'])
    const result = execFileSync(process.execPath, ['native/match/tests/returns.mjs'], {
      cwd: root, input: trace, encoding: 'utf8', timeout: 90000
    })
    const summary = JSON.parse(result)
    expect(summary.cases).toBe(1728)
    expect(summary.points + summary.lets).toBe(summary.cases)
    expect(summary.strikes).toBeGreaterThan(0)
    console.info('Serve returns', summary)
  }, 160000)

verifyRelease(
  'third strokes follow a legal receive and preserve the native award in release play', () => {
    requireModules([...live, 'src/app/engine.ts', 'src/controls/commands.ts',
      'src/controls/input.ts', 'src/controls/devices.ts',
      'dist/wasm/studio.mjs', 'dist/wasm/studio.wasm'])
    function check(keys) {
      const flag = keys ? '--keyboard' : '--trace'
      const trace = runSuite(compiler, false, 'replies', liveSources(), [flag])
      const output = execFileSync(process.execPath, [
        'native/match/tests/replies.mjs', ...(keys ? [flag] : [])
      ], { cwd: root, input: trace, encoding: 'utf8', timeout: 90000 })
      const report = JSON.parse(output)
      const records = trace.split('\n').filter(s => s.includes(' command='))
      expect(records).toHaveLength(keys ? 90 : 31)
      const sum = (field, lines = records) => lines.reduce((n, line) => {
        const token = line.split(' ').find(s => s.startsWith(field + '='))
        return n + Number(token.split('=')[1])
      }, 0)
      expect(report.cases).toBe(keys ? 5760 : 1984)
      expect(report.cases).toBe(sum('calls'))
      expect(report.received).toBe(sum('received'))
      expect(report.replied).toBe(sum('approved'))
      expect(report.landed).toBe(sum('landed'))
      expect(report.obstructions).toBe(sum('obstructed'))
      if (keys) {
        expect(Object.keys(report.byStroke)).toHaveLength(5)
        for (const [binding, totals] of Object.entries(report.byStroke)) {
          const rows = records.filter(s => s.startsWith(binding + ' ') && !s.includes(' command=0 '))
          expect(rows).toHaveLength(17)
          expect(totals).toEqual({ cases: sum('calls', rows), landed: sum('landed', rows) })
        }
      }
      console.info('Server reply timing', report, records.filter(s => s.includes(' command=395 ')))
    }
    check(false)
    if (process.env.MATCH_STRESS === '1') check(true)
  }, 310000)
