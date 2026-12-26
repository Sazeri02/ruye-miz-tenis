// Compare a real release serve with native trajectory prediction through
// both table bounces. Never use frames across an intervening paddle hit.
import { convertReview } from './review.mjs'
import { cameraParameters } from '../calibration/camera.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { PerspectiveCamera, Vector3 } from 'three'
import init from '../../../dist/wasm/studio.mjs'

const game = await init()
assert.equal(game._tt_hz(), 240)
assert.ok(game._tt_engine_features?.() & 16, 'Requires an integrated match build')
// The framing audit yields several lens/pose pairs with the same table bounds.
const poses = JSON.parse(execFileSync(process.execPath, ['tools/reference/broadside.mjs'], { encoding: 'utf8' }))
const cameras = poses.map(pose => {
  const c = new PerspectiveCamera(pose.vertical_fov_deg, 640 / 360, .02, 100)
  c.position.fromArray(pose.position_m)
  c.lookAt(...pose.target_m)
  c.updateMatrixWorld()
  return c
})

function test(aim, power, spin, zoom) {
  const camera = cameras[1].clone()
  camera.zoom = zoom
  camera.updateProjectionMatrix()
  const projection = cameraParameters(camera, 640, 360)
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
  function compare(rows, args = [], lens = projection) {
    const input = [...lens, ...launch, .47, .60, ...rows.flat()].join(' ')
    return JSON.parse(execFileSync('build/ball-evaluate', args, { input, encoding: 'utf8' }))
  }
  const full = compare(samples)
  assert.ok(full.within && full.max_px < 1e-7)
  const poseErrors = cameras.map(c => compare(samples, [], cameraParameters(c, 640, 360)).max_px)
  if (zoom === 1) {
    assert.ok(poseErrors[0] > 1 && poseErrors[1] < 1e-7 && poseErrors[2] > 1)
  } else assert.ok(poseErrors[1] > 10)
  // Approximate a 25 Hz camera by selecting the closest published tick.
  // Preserve the actual tick times, including the 9/10-tick alternation.
  const sparse = []
  for (let frame = 0; Math.round(frame*240/25) < samples.length; ++frame) {
    sparse.push(samples[Math.round(frame*240/25)])
  }
  assert.ok(compare(sparse).within)
  const rounded = compare(sparse.map(([, ...row], i) => [i/25, ...row]))
  assert.ok(rounded.max_px > .1)
  const pts = JSON.parse(execFileSync('build/ball-evaluate', [],
    { input: convertReview(projection, launch, sparse), encoding: 'utf8' }))
  assert.ok(pts.within && pts.max_px < 1e-7 && pts.samples === sparse.length-1)
  const delayed = compare(sparse.map(([t, ...rest]) => [t+.04, ...rest]))
  assert.equal(delayed.within, false)
  // Omit one occluded frame. A common shift can explain a clock error,
  // but not a clock that jumps forwards halfway through the same flight.
  const grid = ['--offset-ms', ...Array.from({ length: 41 }, (_, i) => String(i-20))]
  const visible = sparse.filter((_, i) => i !== 3)
  const shifted = visible.map(([t, ...rest]) => [t+.012, ...rest])
  assert.equal(compare(shifted).within, false)
  const fit = compare(shifted, grid)
  assert.ok(fit.within_ms.includes(-12) && !fit.within_ms.includes(0))
  assert.equal(fit.tested + fit.out_of_range, 41)
  const jumped = visible.map(([t, ...rest], i) => [t+(i<visible.length/2 ? 0 : .012), ...rest])
  assert.deepEqual(compare(jumped, grid).within_ms, [])
  return { aim, power, spin, zoom, poseErrors, bounces, ticks: full.samples, peakPx: full.max_px,
    nominalPx: rounded.max_px, ptsPx: pts.max_px, delayedPx: delayed.max_px, acceptedMs: fit.within_ms }
}

for (const input of [[0,.55,0,1], [-1,.35,-.5,1.25], [1,.75,.5,.8]]) console.log(test(...input))
