// Compare the rally ending with the reviewed relaxation phase. A gameplay point
// is not a visible motion, and a paddle event need not be an intentional stroke.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { release, trace } from './pilot.mjs'

const observations = JSON.parse(readFileSync(new URL('../../docs/reference/observations.json',import.meta.url)))
const live = observations.review_windows.find(w=>w.mode==='live')
const fps = observations.sources.find(s=>s.view===live.view).encoded_fps

export function ending({fit,events,end}) {
  const [lo,hi] = fit.origin_ticks
  const last = fit.ticks.at(-1)
  const frame = tick => [hi,lo].map(origin=>(tick-origin)*fps/240)
  assert.ok(frame(end)[0] >= live.frames-1, 'Incomplete ending')
  assert.ok(events.every((e,i)=>Number.isSafeInteger(e.tick) && e.tick<=end &&
    (!i || e.tick>=events[i-1].tick)))
  const final = events.findIndex(e=>e.tick===last && e.kind===0)
  assert.ok(final>=0,'Missing last hit')
  const extra = []
  let point = null
  for (const e of events.slice(final+1)) {
    if (e.kind===0) extra.push(frame(e.tick))
    if (e.kind===5) {
      point = frame(e.tick)
      break
    }
    assert.ok(![4,6,7,8].includes(e.kind),'Unexpected boundary before point')
  }
  const phase = !point ? 'unresolved' :
    point[1] < live.relaxation_frame ? 'before' :
    point[0] > live.relaxation_frame ? 'after' : 'overlap'
  return {seed:fit.seed,level:fit.level,first:fit.first_side,last:frame(last),extra,point,phase}
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const {aligned} = JSON.parse(readFileSync(process.argv[2],'utf8'))
  assert.ok(aligned?.length,'No fits')
  const wasm = await release()
  for (const fit of aligned)
    console.log(JSON.stringify(ending(trace(wasm,fit)),(_,x)=>typeof x==='number' ? +x.toFixed(3) : x))
}
