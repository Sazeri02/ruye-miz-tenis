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
  const run = spawnSync(program, [String(seed), String(skill)], { maxBuffer: 16 * 1024 * 1024 })
  assert.ifError(run.error)
  assert.ok([0, 1].includes(run.status), 'pilot failed to generate commands')
  if (run.stderr.length) process.stderr.write(run.stderr)
  assert.ok(run.stdout.length && !(run.stdout.length % 64), 'incomplete command')
  const data = new Float64Array(run.stdout.buffer, run.stdout.byteOffset, run.stdout.length / 8)
  const report = { seed, skill, native: run.status, steps: data.length / 8 }
  game._tt_reset(seed)
  for (let i = 0; i < data.length; i += 8) {
    const p = game._tt_step(...data.subarray(i, i + 8)) / 8
    assert.ok(Number.isInteger(p) && p > 0)
    report.tick = game.HEAPF64[p + 2]
    report.phase = game.HEAPF64[p + 3]
    if (report.tick !== i / 8 + 1) {
      // Forward progress is mandatory. Further commands only diagnose
      // whether the first failure persists when all controls go neutral.
      report.expected = i / 8 + 1
      report.retries = Array.from({ length: 10 }, () => {
        const next = game._tt_step(0, 0, 0, 0, 0, 0, 0, 0) / 8
        return game.HEAPF64[next + 2]
      })
      break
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
