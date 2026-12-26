// Command-grid sweep. Check the 135 distinct commands through PlayerInput
// using check-pair.mjs before relying on these settings in another build.
import { readFileSync } from 'node:fs'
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
  const hit = row.events.findIndex(e => e.kind === 'paddle' && e.side === 1)
  const evt = row.events[hit]
  const next = hit>=0 ? row.events[hit+1] : undefined
  return {...settings, outcome:row.outcome, crossing, evt, next,
    net:row.events.some(e => e.kind === 'net' && e.tick >= evt?.tick)}
}

// Format only uninterrupted free flights for landing.cpp --plane.
export function* floors(rows) {
  for (const [id,row] of rows.entries()) {
    if (row.next?.kind !== 'floor') continue
    if (row.outcome!=='return_miss' || row.net || !row.crossing ||
        !row.evt?.bracket?.after || row.evt.kind!=='paddle' || row.evt.side!==1)
      throw Error('Missing or inconsistent shot '+id)
    const {x,y,z,vx,vy,vz,wx,wy,wz}=row.evt.bracket.after
    const {tick,from,to}=row.crossing
    const steps=row.next.tick-row.evt.tick, at=tick-row.evt.tick
    const values=[x,y,z,vx,vy,vz,wx,wy,wz,at,...from,...to]
    if (values.length!==14 || !values.every(Number.isFinite) || !Number.isInteger(at) ||
        !Number.isInteger(steps) || at<1 || at>steps) throw Error('Invalid crossing '+id)
    yield [id,'floor',steps,...values].join(' ')
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  if (process.argv[2]==='--floor') {
    const rows=readFileSync(process.argv[3],'utf8').trim().split('\n').map(line=>JSON.parse(line))
    for (const record of floors(rows)) console.log(record)
  } else {
    const {default:init} = await import(pathToFileURL(resolve(process.argv[2],'dist/wasm/studio.mjs')))
    const wasm = await init()
    for (const settings of grid()) console.log(JSON.stringify(trial(wasm,settings)))
  }
}
