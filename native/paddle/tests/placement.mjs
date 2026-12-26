// Compare decisions in order, then continuous values in SI units.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

function samples(target) {
  const lines = readFileSync(`build/paddle/${target}-placement.log`, 'utf8').trim().split('\n')
  const result = []
  for (const line of lines) {
    if (!line.startsWith('sample ')) {
      if (target === 'native') console.log(line)
      continue
    }
    const fields = line.split(' ').slice(1).map(Number)
    assert.equal(fields.length, 11)
    assert.ok(fields.every(Number.isFinite))
    result.push(fields)
  }
  return result
}
const native = samples('native')
const wasm = samples('wasm')
assert.ok(native.length > 0 && native.length % 2 === 0)
assert.equal(native.length, wasm.length)
let maxSpin = 0, maxLocation = 0, maxImpulse = 0
for (const [i, row] of native.entries()) {
  const values = wasm[i]
  assert.deepEqual(values.slice(0, 5), row.slice(0, 5), `Decision differs at sample ${i}`)
  const error = j => Math.abs(row[j] - values[j])
  maxImpulse = Math.max(maxImpulse, error(5))
  maxSpin = Math.max(maxSpin, error(6), error(7), error(8))
  maxLocation = Math.max(maxLocation, error(9), error(10))
}
console.log({ samples: native.length, maxSpin, maxLocation, maxImpulse })
assert.ok(maxSpin < 1e-7 && maxLocation < 1e-8 && maxImpulse < 1e-10)
