import assert from 'node:assert/strict'
import {test} from 'node:test'
import {coverage,due} from './coverage.mjs'
import {ending} from './ending.mjs'
import {flexion,pose,summarize} from './posture.mjs'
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
  frames[5].players = [left,left]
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


function rig(depth,forward=1) {
  return {hips:[0,.9,depth],chest:[0,1.2,depth-.3*forward],
    head:[0,1.5,depth-.25*forward],rightHand:[0,1,depth-.5*forward],
    leftUpperLeg:[.2,.9,depth],leftLowerLeg:[.2,.5,depth],leftFoot:[.2,.1,depth],
    rightUpperLeg:[-.2,.9,depth],rightLowerLeg:[-.2,.5,depth],rightFoot:[-.2,.1,depth]}
}
test('folding measures zero when straight and 90 at a right angle',()=>{
  assert.equal(flexion([0,1,0],[0,0,0],[0,-1,0]),0)
  assert.equal(flexion([0,1,0],[0,0,0],[1,0,0]),90)
  assert.throws(()=>flexion([0,1,0],[0,0,0],[0,0,0]))
  assert.throws(()=>pose({...rig(2),head:[0,0,NaN]},0))
})
test('forward lean and depth are symmetric between ends',()=>{
  const a = pose(rig(2),0), b = pose(rig(-2,-1),1)
  assert.deepEqual(a,b)
  assert.ok(Math.abs(a.trunk_deg-45)<1e-8)
  assert.equal(a.stance_m,.4)
})
test('largest retreat excludes preroll and is distinct from total range',()=>{
  const frames = draws([5,120,300,390,510])
  for (const [i,depth] of [0,2,1,1.25,1.125].entries())
    frames[i].players = [{...left,joints:rig(depth)}, {...right,joints:rig(-depth,-1)}]
  const report = summarize({frames,fit})
  assert.equal(report.samples,4)
  for (const p of report.players) {
    assert.deepEqual(p.ranges.depth_m,[1,2])
    assert.equal(p.net_depth_m,-.875)
    assert.equal(p.max_retreat_m,.25)
  }
})

const resultAt = (rows,end=800) => ending({fit,end,
  events:[{tick:510,kind:0},...rows.map(([tick,kind])=>({tick,kind}))]})

test('event clock bounds keep uncertainty and stop at the first point',()=>{
  assert.equal(resultAt([[510,5]]).phase,'before')
  assert.equal(resultAt([[576,5]]).phase,'overlap')
  assert.equal(resultAt([[578,5]]).phase,'after')
  assert.equal(resultAt([]).phase,'unresolved')
  const result = resultAt([[600,0],[600,5],[650,4],[700,0]])
  assert.deepEqual(result.extra,[result.point])
  assert.ok(result.point[0]<result.point[1])
})
test('reject unbracketed rally endings, interrupted serves and backward time',()=>{
  assert.throws(()=>resultAt([],700))
  assert.throws(()=>resultAt([[650,4]]))
  assert.throws(()=>resultAt([[560,1],[540,5]]))
})
