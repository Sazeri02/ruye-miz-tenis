// Exercise the actual release binary. Do not use an emulated engine.
import { pathToFileURL } from 'node:url'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const { default: init } = await import(pathToFileURL('dist/wasm/studio.mjs'))
const wasm = await init()
assert.equal(wasm._tt_hz(), 240)
const runs = JSON.parse(readFileSync(0, 'utf8'))
const traces = []
for (const { seed, inputs } of runs) {
  const trace = []
  function packet(ptr) {
    assert.ok(ptr > 0 && ptr % 8 === 0)
    const offset = ptr / 8
    const count = wasm.HEAPF64[offset + 38]
    assert.ok(Number.isInteger(count) && count >= 0 && count <= 16)
    const data = Array.from(wasm.HEAPF64.slice(offset, offset + 39 + 7 * count))
    assert.ok(data.every(Number.isFinite))
    trace.push(data)
  }
  packet(wasm._tt_reset(seed))
  for (const input of inputs) packet(wasm._tt_step(...input))
  traces.push(trace)
}
process.stdout.write(JSON.stringify(traces))
