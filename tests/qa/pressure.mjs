// Replay a full native pilot trace through the shipped bridge. Commands
// come from the public opponent, and no scene or physics state is injected.
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const { default: init } = await import(pathToFileURL('dist/wasm/studio.mjs'))
const game = await init()
assert.equal(game._tt_hz(), 240)
assert.equal(game._tt_engine_features() & 31, 31)
const fields = ['tick', 'phase', 'server', 'score0', 'score1', 'games0', 'games1',
  ...['ball', 'velocity', 'spin'].flatMap(k => [...'xyz'].map(axis => k + '.' + axis)),
  ...[0, 1].flatMap(side => ['position', 'paddle', 'rotation'].flatMap(k =>
    [...(k === 'rotation' ? 'xyzw' : 'xyz')].map(axis => side + '.' + k + '.' + axis)))]
const eventFields = ['tick', 'kind', 'side', 'x', 'y', 'z', 'speed']
function field(j) {
  if (j < fields.length) return fields[j]
  const i = j - fields.length
  return 'event[' + Math.floor(i / 7) + '].' + eventFields[i % 7]
}
const [program, ...cases] = process.argv.slice(2)
assert.ok(program && cases.length, 'Use bash tests/qa/pressure.sh [seed:skill ...]')

// Pipe reads can split a double, a command or an event. Keep at most
// one incomplete packet and never buffer an entire match.
async function consume(stream, visit) {
  let pending = Buffer.alloc(0)
  for await (const part of stream) {
    const bytes = pending.length ? Buffer.concat([pending, part]) : part
    const data = new Float64Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.length / 8))
    let i = 0
    while (data.length - i >= 45) {
      const count = data[i + 44]
      assert.ok(Number.isInteger(count) && count >= 0 && count <= 16, 'invalid event count')
      const width = 45 + 7 * count
      if (data.length - i < width) break
      visit(data, i, count)
      i += width
    }
    pending = bytes.subarray(i * 8)
  }
  assert.equal(pending.length, 0, 'truncated pilot packet')
}

async function play(seed, skill) {
  const run = spawn(program, [String(seed), String(skill)], { stdio: ['ignore', 'pipe', 'inherit'] })
  const closed = once(run, 'close')
  const report = { seed, skill, steps: 0, events: 0, peak: 0 }
  game._tt_reset(seed)
  function step(data, i, count) {
    if (report.expected) return
    ++report.steps
    const p = game._tt_step(...data.subarray(i, i + 8)) / 8
    assert.ok(Number.isInteger(p) && p > 0)
    report.tick = game.HEAPF64[p + 2]
    report.phase = game.HEAPF64[p + 3]
    if (report.tick !== report.steps) {
      // Forward progress is mandatory. Further commands only diagnose
      // whether the first failure persists when all controls go neutral.
      report.expected = report.steps
      report.retries = Array.from({ length: 10 }, () => {
        const next = game._tt_step(0, 0, 0, 0, 0, 0, 0, 0) / 8
        return game.HEAPF64[next + 2]
      })
      return
    }
    assert.equal(game.HEAPF64[p + 38], count, 'event count at ' + report.tick)
    for (const offset of [24, 34]) {
      const q = game.HEAPF64
      const norm = Math.hypot(q[p + offset], q[p + offset + 1], q[p + offset + 2], q[p + offset + 3])
      if (Math.abs(norm - 1) > 1e-5) assert.fail('invalid paddle orientation at tick ' + report.tick)
    }
    report.events += count
    for (let j = 0; j < 36 + 7 * count; ++j) {
      const physical = j >= 7 && (j < 36 || (j - 36) % 7 >= 3)
      const actual = game.HEAPF64[p + (j < 36 ? 2 + j : 39 + j - 36)]
      const expected = data[i + (j < 36 ? 8 + j : 45 + j - 36)]
      const diff = Math.abs(actual - expected)
      if (!(diff <= (physical ? 1e-8 * Math.max(1, Math.abs(expected)) : 0))) {
        assert.fail('seed ' + seed + ' at tick ' + report.tick + ' field ' + field(j) +
          ' native=' + expected + ' wasm=' + actual)
      }
      report.peak = Math.max(diff, report.peak)
    }
  }
  try {
    const [[code]] = await Promise.all([closed, consume(run.stdout, step)])
    assert.ok([0, 1].includes(code), 'pilot failed to generate commands')
    assert.ok(report.steps, 'empty pilot trace')
    report.native = code
    return report
  } finally {
    if (run.exitCode === null && run.signalCode === null) run.kill()
  }
}

// Search natively first. Reproduce every rejected run through the release.
// Keep a native failure even if a second invocation cannot reproduce it.
const failures = []
if (cases[0] === '--scan') {
  assert.equal(cases.length, 3, 'use --scan FIRST_SEED LAST_SEED')
  const [, first, last] = cases.map(Number)
  assert.ok(Number.isInteger(first) && first >= 0 && Number.isInteger(last) &&
    first <= last && last <= 0xffffffff)
  cases.length = 0
  for (let skill = 0; skill <= 2; ++skill) {
    const rejected = []
    let completedTicks = 0
    for (let seed = first; seed <= last; ++seed) {
      const run = spawnSync(program, [String(seed), String(skill), '--scan'], { encoding: 'utf8' })
      assert.ifError(run.error)
      assert.ok([0, 1].includes(run.status), 'native search failed')
      if (run.status) rejected.push(seed + ':' + skill)
      else {
        assert.match(run.stdout, /^[1-9]\d*\s*$/)
        completedTicks += Number(run.stdout)
      }
    }
    console.log(JSON.stringify({ skill, first, last, completedTicks, rejected }))
    cases.push(...rejected)
    failures.push(...rejected)
  }
}

for (const spec of cases) {
  assert.match(spec, /^\d+:[012]$/, 'expected seed:skill')
  const [seed, skill] = spec.split(':').map(Number)
  assert.ok(seed <= 0xffffffff)
  const row = await play(seed, skill)
  console.log(JSON.stringify(row))
  if ((row.native || row.expected || row.tick !== row.steps || row.phase !== 4)
    && !failures.includes(spec)) failures.push(spec)
}
assert.deepEqual(failures, [], 'native and WASM must reach Match without a rejected tick')
