// Verify fitted native matches by re-running the near-side pilot via release WASM.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export function validateFit(fit) {
  const {seed, level, ticks, origin_ticks: origin, first_side: side} = fit
  assert.ok(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff)
  assert.ok([0,1,2].includes(level) && [0,1].includes(side))
  assert.ok(ticks.length === 4 && ticks.every((x,i) =>
    Number.isInteger(x) && x > (i ? ticks[i-1] : fit.serve_tick) && x <= 200000))
  assert.ok(Number.isInteger(fit.serve_tick) && fit.serve_tick > 0)
  assert.ok(origin.length === 2 && origin.every(Number.isFinite) && origin[0] <= origin[1])
  assert.ok(['x0','z0','x1','z1'].every(key =>
    Number.isFinite(fit.ranges_m?.[key]) && fit.ranges_m[key] >= 0))
  assert.ok(origin[0] >= 0 && origin[1] < ticks[0])
}

export function trace(wasm, fit, retain = false) {
  validateFit(fit)
  const {seed, level, ticks} = fit
  wasm._tt_ai_reset(Math.imul(seed, 881) >>> 0, level, 0)
  const view = ptr => wasm.HEAPF64.subarray(ptr / 8, ptr / 8 + 39 + 16 * 7)
  let s = view(wasm._tt_reset(seed))
  const commands = [], hits = [], events = []
  const axes = { x0: 18, z0: 20, x1: 28, z1: 30 }
  const bounds = Object.fromEntries(Object.keys(axes).map(key => [key,[Infinity,-Infinity]]))
  let serve = 0
  const lo = Math.floor(fit.origin_ticks[0])
  const end = Math.ceil(fit.origin_ticks[1] + 80 * 240 / 25)
  for (let tick = 1; tick <= end; ++tick) {
    assert.ok(s[0] === 1 && s[1] === 240 && s[2] === tick - 1)
    const bits = wasm._tt_ai_step(s[2], s[3], s[4], s[5], s[6], s[9], s[10], s[11],
      s[18], s[20], s[28], s[30])
    const command = []
    for (let i = 0; i < 6; ++i) command.push(wasm._tt_ai_axis(i))
    command.push(bits & 1, (bits >> 1) & 1)
    if (retain) commands.push(command)
    s = view(wasm._tt_step(...command))
    assert.ok(s[2] === tick && Number.isInteger(s[38]) && s[38] >= 0 && s[38] <= 16)
    if (tick >= ticks[0] && tick <= ticks[3]) {
      for (const [key, index] of Object.entries(axes)) {
        const span = bounds[key]
        span[0] = Math.min(span[0], s[index])
        span[1] = Math.max(span[1], s[index])
      }
    }
    for (let j = 0; j < s[38]; ++j) {
      const [at, kind, side, x, y, z] = s.subarray(39 + j*7, 45 + j*7)
      assert.equal(at, tick)
      if (kind === 4) serve = tick
      if (kind === 0 && tick >= ticks[0] && tick <= ticks[3]) {
        assert.equal(serve, fit.serve_tick, 'Service differs from native sample')
        hits.push([tick,side])
      }
      if (tick >= lo) events.push({tick,kind,side,x,y,z})
    }
  }
  assert.deepEqual(hits, ticks.map((t,i) => [t,(fit.first_side+i)%2]))
  const differences = Object.entries(bounds).map(([key,[low,high]]) =>
    Math.abs(high-low-fit.ranges_m[key]))
  const maxRootDelta = Math.max(...differences)
  // The sampler serializes eight significant digits, compare.py rounds to 10 µm.
  assert.ok(maxRootDelta <= .000006, 'Root excursion differs from native sample')
  return {fit, commands, events, end, maxRootDelta}
}

export async function release() {
  const {default: init} = await import(pathToFileURL(resolve('dist/wasm/studio.mjs')).href)
  return init()
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const fits = JSON.parse(readFileSync(process.argv[2], 'utf8')).aligned
  assert.ok(fits?.length, 'No common offsets for playback')
  const wasm = await release()
  for (const fit of fits) {
    const {end,events,maxRootDelta} = trace(wasm, fit)
    console.log(JSON.stringify({seed: fit.seed, level: fit.level, end, events: events.length, maxRootDelta}))
  }
}
