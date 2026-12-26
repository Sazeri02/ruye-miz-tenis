import assert from 'node:assert/strict'
import {test} from 'node:test'
import {coverage,due} from './coverage.mjs'
import {validateFit} from './pilot.mjs'

const fit = {level:1, seed:12, serve_tick:10, first_side:1,
  ticks:[120,300,390,510], origin_ticks:[0,1], ranges_m:{x0:.2,x1:0,z0:0,z1:0}}
const left = {left:0,right:.4}, right = {left:.6,right:1}
function draws(ticks) { return ticks.map(tick=>({tick,players:[right,left]})) }

test('bracket first submission at or beyond each tick, not nearest simulation time',()=>{
  validateFit(fit)
  const frames = draws([0,116,120,120,299,315,389,397,521])
  const result = coverage(frames,fit)
  assert.deepEqual(result.map(r=>r.waitTicks),[0,15,7,11])
  assert.deepEqual(result.map(r=>r.before),[116,299,389,397])
  assert.deepEqual(result.map(r=>r.screen),['left','right','left','right'])
  frames[4+1].players = [left,left]
  assert.equal(coverage(frames,fit)[1].screen,null)
})

test('fail closed for truncated or reordered samples',()=>{
  for (const ticks of [[120,300,390,510],[0,120,300,390],[0,300,120,390,510]])
    assert.throws(()=>coverage(draws(ticks),fit))
})

test('record crossed targets after skipped draws without duplicate capture',()=>{
  const first = due([],0,0,fit)
  assert.equal(first.length,1)
  assert.deepEqual(due(first,119,0,fit),[])
  assert.deepEqual(due(first,301,0,fit).map(row=>row.target),[120,300])
  assert.equal(due([],711,0,fit).length,7)
})

test('reject missing, nonfinite or unordered native fit data',()=>{
  for (const patch of [{level:3},{seed:-1},{first_side:2},{ticks:[120,120,390,510]},
    {origin_ticks:[0,NaN]},{ranges_m:{}}])
    assert.throws(()=>validateFit({...fit,...patch}))
})
