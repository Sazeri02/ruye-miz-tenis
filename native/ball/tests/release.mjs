// Compare a real release serve with native trajectory prediction through
// both table bounces. Never use frames across an intervening paddle hit.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { PerspectiveCamera, Vector3 } from 'three'
import init from '../../../dist/wasm/studio.mjs'

const game = await init()
assert.equal(game._tt_hz(), 240)
assert.ok(game._tt_engine_features?.() & 16, 'Requires an integrated match build')
const camera = new PerspectiveCamera(22, 640 / 360, .02, 100)
camera.position.set(11.708, 7.029, 0)
camera.lookAt(0, 1.313, 0)
camera.updateMatrixWorld()
const projection = [640, 360, camera.fov, ...camera.matrixWorld.elements]

function test(aim, power, spin) {
  game._tt_reset(0)
  const samples = [], bounces = []
  let launch, startTick
  for (let tick = 1; tick <= 600; ++tick) {
    const index = game._tt_step(0, 0, 0, aim, power, spin, 0, +(tick === 1)) / 8
    const p = game.HEAPF64
    assert.deepEqual([...p.slice(index, index + 3)], [1, 240, tick])
    const kinds = Array.from({ length: p[index + 38] }, (_, i) => p[index + 40 + 7*i])
    if (launch && kinds.some(k => [0, 3, 4, 5, 6].includes(k))) break
    if (kinds.includes(0)) {
      launch = [...p.slice(index + 9, index + 18)]
      startTick = tick
    }
    if (!launch) continue
    if (kinds.includes(1)) bounces.push(tick)
    const q = new Vector3(...p.slice(index + 9, index + 12)).project(camera)
    samples.push([(tick-startTick)/240, (q.x+1)*320, (1-q.y)*180, 1])
  }
  assert.equal(bounces.length, 2)
  assert.ok(samples.length > bounces[1]-startTick)
  function compare(rows) {
    const input = [...projection, ...launch, .47, .60, ...rows.flat()].join(' ')
    return JSON.parse(execFileSync('build/ball-evaluate', { input, encoding: 'utf8' }))
  }
  const full = compare(samples)
  assert.ok(full.within && full.max_px < 1e-7)
  // Approximate a 25 Hz camera by selecting the closest published tick.
  // Preserve the actual tick times, including the 9/10-tick alternation.
  const sparse = []
  for (let frame = 0; Math.round(frame*240/25) < samples.length; ++frame) {
    sparse.push(samples[Math.round(frame*240/25)])
  }
  assert.ok(compare(sparse).within)
  const delayed = compare(sparse.map(([t, ...rest]) => [t+.04, ...rest]))
  assert.equal(delayed.within, false)
  return { aim, power, spin, bounces, ticks: full.samples, peakPx: full.max_px, delayedPx: delayed.max_px }
}

for (const input of [[0,.55,0], [-1,.35,-.5], [1,.75,.5]]) console.log(test(...input))
