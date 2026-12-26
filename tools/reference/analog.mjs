// Stationary synthetic standard-pad inputs through the app's real control mapper.
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'
import { run } from './service.mjs'

export function pad(x, y, trim, held) {
  assert.ok([x, y, trim].every(Number.isFinite) && Math.abs(trim) <= 1 && Math.hypot(x, y) <= 1 + 1e-12)
  const buttons = Array.from({length: 17}, () => ({pressed: false, value: 0}))
  buttons[5] = {pressed: held, value: +held}
  buttons[trim > 0 ? 7 : 6].value = Math.abs(trim)
  return { index: 0, id: 'reference', mapping: 'standard', connected: true,
    axes: [0, 0, x, y], buttons }
}

export async function mapper() {
  const server = await createServer({ configFile: false, logLevel: 'error', optimizeDeps: {noDiscovery: true, include: []},
    server: { middlewareMode: true, hmr: false }, appType: 'custom' })
  try {
    const { PlayerInput } = await server.ssrLoadModule('/src/controls/input.ts')
    const { gamepadReader } = await server.ssrLoadModule('/src/controls/devices.ts')
    const { commandFor, allowedShots } = await server.ssrLoadModule('/src/controls/commands.ts')
    return ({ x, y, trim, hold }) => {
      assert.ok(Number.isFinite(hold) && hold > 0)
      const input = new PlayerInput({serveBufferMs: 400})
      const reader = gamepadReader(input)
      const ready = {phase: 'ready', server: 0}
      function sample(raw, time) {
        input.restrictShots(allowedShots(ready))
        reader.poll([raw], time)
        return commandFor(input.sample(time), ready)
      }
      assert.ok(!sample(pad(0, 0, 0, false), 20).serve)
      assert.ok(!sample(pad(x, y, trim, true), 120).serve)
      const command = sample(pad(x, y, trim, false), 120 + hold)
      assert.ok(command.serve && !command.swing && !command.moveX && !command.moveZ)
      assert.ok(!sample(pad(0, 0, 0, false), 140 + hold).serve)
      const {aimX, aimZ, power, spin} = command
      return {aimX, aimZ, power, spin}
    }
  } finally {
    await server.close()
  }
}

// Right stick angles are expressed from down (short), positive to the right.
export function* inputs(pressure = false) {
  const trims = pressure ? Array.from({length: 51}, (_, i) => -i / 50) : [-1, -.55, 0, .55, 1]
  for (const angle of [-45, -22.5, 0, 22.5, 45]) {
    const a = angle * Math.PI / 180
    for (const radius of [.8, .9, 1]) {
      for (const trim of trims) {
        for (const hold of [20, 80, 140, 260]) {
          yield {angle, radius, x: radius * Math.sin(a), y: radius * Math.cos(a), trim, hold}
        }
      }
    }
  }
}

// Fixed low-discrepancy sample. The two cohorts differ only in stick radius.
function radical(i, base) {
  let value = 0, step = 1
  while (i) {
    step /= base
    value += (i % base) * step
    i = Math.floor(i / base)
  }
  return value
}

export function* validation() {
  for (let sample = 1; sample <= 64; sample++) {
    const angle = 90 * radical(sample, 2) - 45
    const a = angle * Math.PI / 180
    const hold = 10 + Math.floor(91 * radical(sample, 3))
    const trim = 2 * radical(sample, 5) - 1
    for (const radius of [.8 + .2 * radical(sample, 7), 1]) {
      yield {sample, angle, radius, x: radius * Math.sin(a), y: radius * Math.cos(a), trim, hold}
    }
  }
}

// Bound the descending centre crossing using two consecutive free-flight
// packets. Do not interpolate across a net, blade or table impulse.
export function descent(tick, before, after, events) {
  const prior = events.at(-1)
  if (prior?.kind !== 'paddle' || prior.side !== 1 || prior.tick >= tick) return
  const height = .76 + .02
  if (!(before[10] >= height && after[10] < height)) return
  const mix = (before[10] - height) / (before[10] - after[10])
  const at = i => before[i] + mix * (after[i] - before[i])
  return {tick, x: at(9), z: at(11), from: [before[9], before[11]], to: [after[9], after[11]]}
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const timed = process.argv[2] === '--timed'
  const pressure = process.argv[2] === '--pressure'
  const validate = process.argv[2] === '--validate'
  if (process.argv.length > (timed || pressure || validate ? 3 : 2))
    throw Error('Use --timed, --pressure, --validate or no flags')
  const map = await mapper()
  const { default: init } = await import(pathToFileURL(resolve('dist/wasm/studio.mjs')).href)
  const wasm = await init()
  const seeds = validate ? Array.from({length: 16}, (_, i) => 24 + 2*i) :
    pressure ? [16] : [16, 18, 20, 22]
  for (const raw of validate ? validation() : inputs(pressure)) {
    const command = map(raw)
    for (const seed of seeds) {
      const at = timed || validate ? Math.floor((120 + raw.hold) * 240 / 1000) + 1 : 29
      let crossing
      const observe = (...args) => { crossing ??= descent(...args) }
      const point = run(wasm, seed, command, at, validate ? observe : undefined)
      console.log(JSON.stringify({raw, at, ...point, crossing}))
    }
  }
}
