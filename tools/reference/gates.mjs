// Matched command grid. Independent axes can exceed a single stick's range.
// This is a simulation probe, not a count of reachable controller settings.
import { run } from './service.mjs'
import { descent } from './analog.mjs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export function *grid() {
  for (const aimZ of [.88, 0, -.88]) {
    for (const aimX of [-.88, 0, .88]) {
      for (const spin of [-1, 0, 1]) {
        for (const charge of [.28, .46, .64, .82, 1]) {
          const power = .76 * (charge - aimZ * .25 * (aimZ > 0 ? charge : 1-charge))
          for (let seed=0; seed<64; seed+=2)
            yield {seed, aimX, aimZ, power, spin, charge}
        }
      }
    }
  }
}

export function trial(wasm, settings) {
  let crossing
  const observer = (...args) => { crossing ??= descent(...args) }
  const row = run(wasm, settings.seed, settings, 1, observer)
  const evt = row.events.find(e => e.kind === 'paddle' && e.side === 1)
  return {...settings, outcome:row.outcome, crossing, evt,
    net:row.events.some(e => e.kind === 'net' && e.tick >= evt?.tick)}
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const {default:init} = await import(pathToFileURL(resolve(process.argv[2],'dist/wasm/studio.mjs')))
  const wasm = await init()
  for (const settings of grid()) console.log(JSON.stringify(trial(wasm,settings)))
}
