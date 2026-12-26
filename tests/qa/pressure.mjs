// Replay a full native pilot trace through the shipped bridge. Commands
// come from the public opponent, and no scene or physics state is injected.
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const { default: init } = await import(pathToFileURL('dist/wasm/studio.mjs'))
const game = await init()
assert.equal(game._tt_hz(), 240)
assert.equal(game._tt_engine_features() & 31, 31)
const [program, ...cases] = process.argv.slice(2)
assert.ok(program && cases.length, 'Use bash tests/qa/pressure.sh [seed:skill ...]')

function play(seed, skill) {
  const run = spawnSync(program, [String(seed), String(skill)], { maxBuffer: 64 * 1024 * 1024 })
  assert.ifError(run.error)
  assert.ok([0, 1].includes(run.status), 'pilot failed to generate commands')
  if (run.stderr.length) process.stderr.write(run.stderr)
  assert.ok(run.stdout.length && !(run.stdout.length % 8), 'incomplete command')
  const data = new Float64Array(run.stdout.buffer, run.stdout.byteOffset, run.stdout.length / 8)
  const report = { seed, skill, native: run.status, steps: 0, events: 0, peak: 0 }
  game._tt_reset(seed)
  for (let i = 0; i < data.length; i += 25 + 7 * data[i + 24]) {
    assert.ok(data.length - i >= 25, 'truncated row')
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
      break
    }
    const count = data[i + 24]
    assert.ok(Number.isInteger(count) && count >= 0 && count <= 16)
    assert.ok(data.length - i >= 25 + 7 * count, 'truncated event')
    assert.equal(game.HEAPF64[p + 38], count, 'event count at ' + report.tick)
    report.events += count
    for (let j = 0; j < 16 + 7 * count; ++j) {
      const physical = j >= 7 && (j < 16 || (j - 16) % 7 >= 3)
      const actual = game.HEAPF64[p + (j < 16 ? 2 + j : 39 + j - 16)]
      const expected = data[i + (j < 16 ? 8 + j : 25 + j - 16)]
      const diff = Math.abs(actual - expected)
      if (!(diff <= (physical ? 1e-8 * Math.max(1, Math.abs(expected)) : 0))) {
        assert.fail('seed ' + seed + ' at tick ' + report.tick + ' field ' + j +
          ' native=' + expected + ' wasm=' + actual)
      }
      report.peak = Math.max(diff, report.peak)
    }
  }
  return report
}

const failures = []
for (const spec of cases) {
  assert.match(spec, /^\d+:[012]$/, 'expected seed:skill')
  const [seed, skill] = spec.split(':').map(Number)
  assert.ok(seed <= 0xffffffff)
  const row = play(seed, skill)
  console.log(JSON.stringify(row))
  if (row.native || row.expected || row.tick !== row.steps || row.phase !== 4) failures.push(spec)
}
assert.deepEqual(failures, [], 'native and WASM must reach Match without a rejected tick')
