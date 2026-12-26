// Serve once with no follow-up input. Opposite aim commands share all
// other inputs and the seed, but need not generate mirrored trajectories.
import assert from 'node:assert/strict'
import { crossings } from './boundary.mjs'

function quantiles(values) {
  values.sort((a,b)=>a-b)
  if (!values.length) return null
  return [.1,.5,.9].map(q=>{
    const i = (values.length-1)*q, lower = Math.floor(i)
    return +(values[lower]+(i-lower)*(values[Math.ceil(i)]-values[lower])).toFixed(5)
  })
}

export function audit(grid) {
  assert.ok(grid.every(s=>s.done && ['point','let'].includes(s.stop)))
  assert.ok(grid.every(s=>Number.isFinite(s.serveSpin) && s.quiet<240))
  console.log({ samples:grid.length, points:grid.filter(s=>s.stop==='point').length,
    lastTick:Math.max(...grid.map(s=>s.done)), maxSlowTicks:Math.max(...grid.map(s=>s.quiet)),
    serverSpinRadS:quantiles(grid.map(s=>s.serveSpin)),
    receiverSamples:grid.filter(s=>s.reply).length,
    receiverSpinRadS:quantiles(grid.filter(s=>s.reply).map(s=>Math.hypot(...s.reply.slice(6)))) })
  const key = (s,x)=>[x,s.z,s.power,s.spin].join(',')
  const commands = new Map(grid.map(s=>[key(s,s.x),s]))
  assert.equal(commands.size,grid.length)
  const pairs = grid.filter(s=>s.x>0).map(s=>[s,commands.get(key(s,-s.x))])
  assert.ok(pairs.every(([,mirror])=>mirror!==undefined))
  const decisive = pairs.filter(([a,b])=>a.first==='floor' && b.first==='target')
  const measured = decisive.filter(pair=>pair.every(s=>s.launchState && s.launchState[5]>0))
  console.log({decisive:decisive.length,measured:measured.length})
  if (measured.length) compare(measured)
  for (const x of new Set(pairs.map(([s])=>s.x))) {
    const group = pairs.filter(([s])=>s.x===x)
    const outcomes = {}
    for (const [a,b] of group) {
      const pair = [a.first||'none',b.first||'none'].join('/')
      outcomes[pair] = (outcomes[pair]||0)+1
    }
    console.log({x,pairs:group.length,positiveThenNegative:outcomes})
  }
}

// Condition on outcomes to isolate reproductions, not estimate odds of
// failure. Each entry is one command, including duplicate flight states.
function compare(pairs) {
  const entries = pairs.flat()
  const rows = crossings(entries)
  for (const [i,s] of entries.entries()) {
    const [t,side,end,,z,gap,rim] = rows[5*i]
    const target = s.first==='target'
    assert.equal(rows[5*i][10]===1,target)
    if (t<=0 || z<=0) continue
    if (side<0 || end<0) {
      assert.notEqual(gap,0)
      assert.equal(rim>0,target)
    }
    s.margin = {side,end}
  }
  const resolved = pairs.filter(pair=>pair.every(s=>s.margin))
  const long = resolved.filter(([a])=>a.margin.end<0 && a.margin.side>=0)
  if (!long.length) return
  const delta = f=>quantiles(long.map(([a,b])=>f(a)-f(b)))
  const span = f=>[Math.min(...long.map(([a])=>f(a))),Math.max(...long.map(([a])=>f(a)))]
  console.log({resolved:resolved.length,long:long.length,
    distinctLong:new Set(long.map(([s])=>[s.lag,...s.launchState].join(','))).size,
    doubleLong:long.filter(([a])=>a.carry==='double').length,
    longMm:span(s=>-1000*s.margin.end),sideMm:span(s=>1000*s.margin.side),
    deltaDepth:delta(s=>s.depthAtHit),deltaHeight:delta(s=>s.launchState[1]),
    deltaBladeUp:delta(s=>s.surfaceVy),deltaBladeForward:delta(s=>s.surfaceVz),
    deltaUp:delta(s=>s.launchState[4]),deltaForward:delta(s=>s.launchState[5]),
    deltaSpinX:delta(s=>s.launchState[6]),deltaEndMm:delta(s=>1000*s.margin.end)})
}
