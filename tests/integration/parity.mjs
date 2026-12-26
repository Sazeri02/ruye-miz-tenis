import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import init from '../../dist/wasm/studio.mjs'

// Generate decimal inputs once. C++ and JS both parse identical values.
const input = Array.from({ length: 2400 }, (_, i) => [
  i < 500 ? 0 : [0, .25, -.25, 0][(i >> 6) % 4],
  i % 300 > 250 ? .18 : 0,
  i < 500 ? 0 : (i % 35 - 17) / 20, 0, .55, 0,
  +(i % 96 === 95), +(i % 240 === 0)
])
const wasm = await init()
const binary = 'build/native/studio'
for (const value of ['', '-1', '4294967296', '12x']) {
  const result = spawnSync(binary, ['--trace', value], { input: '' })
  if (result.error) throw result.error
  assert.equal(result.status, 6, 'invalid trace seed accepted: ' + value)
}

function compare(seed, input) {
  const args = seed ? ['--trace', String(seed)] : ['--trace']
  const native = execFileSync(binary, args, {
    input: input.map(command => command.join(' ')).join('\n') + '\n',
    encoding: 'utf8', maxBuffer: 8 * 1024 * 1024
  }).trim().split('\n').map(line => line.trim().split(/\s+/).map(Number))
  assert.equal(native.length, input.length)
  const trace = () => {
    wasm._tt_reset(seed)
    return input.map((cmd, i) => {
      const offset = wasm._tt_step(...cmd) / 8
      const count = wasm.HEAPF64[offset + 38]
      assert(Number.isInteger(count) && count >= 0 && count <= 16)
      const frame = wasm.HEAPF64.slice(offset, offset + 39 + count * 7)
      assert.equal(frame[2], i + 1)
      return frame
    })
  }
  const frames = trace()
  assert.deepEqual(frames, trace(), 'WASM changed after reset with identical input')
  let peak = 0, events = 0, points = 0
  for (const [i, frame] of frames.entries()) {
    const expected = native[i]
    assert.equal(frame.length, expected.length, 'event count mismatch at tick ' + (i + 1))
    events += frame[38]
    for (let j = 40; j < frame.length; j += 7) if (frame[j] === 5) points++
    for (let j = 0; j < frame.length; ++j) {
      const exact = j < 9 || j === 38 || (j >= 39 && (j - 39) % 7 < 3)
      const delta = Math.abs(frame[j] - expected[j])
      assert(delta <= (exact ? 0 : 1e-8), 'seed ' + seed + ', mismatch at tick ' + (i + 1) + ', field ' + j + ', delta ' + delta)
      peak = Math.max(peak, delta)
    }
  }
  console.log({ seed, frames: frames.length, events, points, peak })
}

compare(0, input)
// Alternate initial service, both signs of spin and the unsigned seed limit.
// Reuse the same WASM instance so the reset must erase prior fixture state.
for (const seed of [1, 2, 1206308920, 2028203663, 0xffffffff]) {
  const fixture = input.slice(0, 800).map((cmd, index) => [
    cmd[0], cmd[1], seed % 2 ? -.55 : .55, .9, .12, seed % 2 ? -.65 : .65,
    +(index === 394), +(index === 0)
  ])
  compare(seed, fixture)
}
