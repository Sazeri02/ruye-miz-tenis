// Use the production WASM packet, with no access to hidden AI decisions.
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export function* commands() {
  // Equivalent to taps and 180/360 ms holds. Use one digital aim axis at a time.
  for (const hold of [0, 180, 360]) {
    for (const [aimX, aimZ] of [[0, 0], [-.88, 0], [.88, 0], [0, -.88], [0, .88]]) {
      const base = .28 + .72 * hold / 360
      const power = .76 * (base - aimZ * .25 * (aimZ < 0 ? 1 - base : base))
      for (const spin of [-1, 0, 1]) yield { hold, aimX, aimZ, power, spin }
    }
  }
}

export function classify(events) {
  const first = events.findIndex(e => e.kind === 'paddle')
  if (first < 0 || events[first].side !== 0) throw Error('Missing near-side service')
  const flight = events.slice(first + 1)
  const required = flight.filter(e => e.kind !== 'net')
  if (required.some(e => e.kind === 'let')) return 'let'
  if (required[0]?.kind !== 'table' || required[0].side !== 0 ||
      required[1]?.kind !== 'table' || required[1].side !== 1) return 'serve_miss'
  if (required[2]?.kind !== 'paddle' || required[2].side !== 1) return 'no_reception'
  if (required[3]?.kind === 'paddle') return 'blade_before_landing'
  if (required[3]?.kind === 'table') return required[3].side === 0 ? 'landed' : 'own_half'
  if (required[3]?.kind === 'floor') return 'return_miss'
  return 'other'
}

// Right-handed frame, +Y up. Positive is the topspin component that
// deflects the ball downward through the solver's omega cross velocity.
export function topspin(vx, vz, wx, wz) {
  const horizontal = Math.hypot(vx, vz)
  return horizontal > 1e-8 ? (wx * vz - wz * vx) / horizontal : null
}

function flight(packet) {
  const [vx, vy, vz, wx, wy, wz] = packet.slice(12, 18)
  return { vx, vy, vz, wx, wy, wz, top: topspin(vx, vz, wx, wz) }
}

export function run(wasm, seed, input) {
  const kinds = ['paddle', 'table', 'net', 'floor', 'serve', 'point', 'let', 'game', 'match']
  const reset = wasm._tt_reset(seed) / 8
  let previous = wasm.HEAPF64.slice(reset, reset + 18)
  const events = []
  for (let tick = 1; tick <= 1200; tick++) {
    const serve = tick === 29
    const offset = wasm._tt_step(0, 0, serve ? input.aimX : 0, serve ? input.aimZ : 0,
      serve ? input.power : 0, serve ? input.spin : 0, 0, +serve) / 8
    const f = wasm.HEAPF64.subarray(offset, offset + 39 + 16 * 7)
    if (f[0] !== 1 || f[1] !== 240 || f[2] !== tick || !Number.isInteger(f[38]) ||
        f[38] < 0 || f[38] > 16) throw Error('Invalid simulation frame')
    for (let i = 0; i < f[38]; ++i) {
      const [at, code, side, x, y, z, speed] = f.slice(39 + 7*i, 46 + 7*i)
      if (tick !== at || !kinds[code]) throw Error('Invalid event')
      // These bracket the entire tick. Several contacts can share a tick.
      const bracket = f[38] === 1 ? { before: flight(previous), after: flight(f) } : null
      events.push({ tick, kind: kinds[code], side, x, y, z, speed, bracket })
    }
    previous.set(f.subarray(0, 18))
    if (events.some(e => e.kind === 'point' || e.kind === 'let')) {
      return { seed, ...input, outcome: classify(events), events }
    }
  }
  throw Error('No result within five seconds. Check the engine and opponent build')
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { default: init } = await import(pathToFileURL(resolve('dist/wasm/studio.mjs')).href)
  const wasm = await init()
  const samples = []
  for (const input of commands()) {
    for (let seed = 0; seed < 16; seed += 2) samples.push(run(wasm, seed, input))
  }
  console.log(JSON.stringify(samples))
}
