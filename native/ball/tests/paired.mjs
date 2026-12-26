// Serve once with no follow-up input. Opposite aim commands share all
// other inputs and the seed, but need not generate mirrored trajectories.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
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
  const interrupted = grid.filter(s=>s.interruption)
  if (interrupted.length) console.log({interrupted:interrupted.length,
    receiverAgain:interrupted.filter(s=>s.interruption.side===1).length,
    gapTicks:quantiles(interrupted.map(s=>s.interruption.tick-s.returned))})
  const key = (s,x)=>[s.seed,x,s.z,s.power,s.spin].join(',')
  const commands = new Map(grid.map(s=>[key(s,s.x),s]))
  assert.equal(commands.size,grid.length)
  const pairs = grid.filter(s=>s.x>0).map(s=>[s,commands.get(key(s,-s.x))])
  assert.ok(pairs.every(([,mirror])=>mirror!==undefined))
  reflect(grid.filter(s=>s.impact))
  const outcomes = pairs.filter(([a,b])=>
    (a.first==='floor' && b.first==='target') || (b.first==='floor' && a.first==='target'))
  approach(outcomes.flat())
  swapMotion(outcomes.filter(pair=>pair.every(s=>s.impact)))
  swapAim(outcomes.filter(pair=>pair.every(s=>s.lead>0 && s.reply)))
  const seeds = new Set(grid.map(s=>s.seed))
  if (seeds.size>1) {
    for (const seed of seeds) {
      const sample = pairs.filter(([s])=>s.seed===seed)
      const count = test=>sample.filter(([a,b])=>test(a.first,b.first)).length
      console.log({seed,pairs:sample.length,both:count((a,b)=>a==='target' && b==='target'),
        positiveFloor:count((a,b)=>a==='floor' && b==='target'),
        negativeFloor:count((a,b)=>a==='target' && b==='floor'),
        neither:count((a,b)=>a!=='target' && b!=='target')})
    }
  }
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
  const recorded = long.filter(pair=>pair.every(s=>s.lead!==undefined))
  const difference = f=>quantiles(recorded.map(([a,b])=>f(a)-f(b)))
  console.log(JSON.stringify({controllers:recorded.length,
    deltaPower:difference(s=>s.shotPower),deltaSpin:difference(s=>s.shotSpin),
    deltaAimZ:difference(s=>s.shotZ),deltaLeadTicks:difference(s=>s.lead),
    reflectedAimXError:quantiles(recorded.map(([a,b])=>Math.abs(a.shotX+b.shotX))),
    sameSwing:recorded.filter(([a,b])=>a.shotPower===b.shotPower && a.shotSpin===b.shotSpin).length,
    sameLead:recorded.filter(([a,b])=>a.lead===b.lead).length,
    example:recorded[0]?.map(s=>({seed:s.seed,serve:[s.x,s.z,s.power,s.spin],
      swing:[s.shotX,s.shotZ,s.shotPower,s.shotSpin],tick:s.returned-s.lead,
      hit:s.returned,margin:s.margin.end}))}))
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

// Reflect the physics inputs across x=0 independently of the AI. Polar
// vectors reverse X. Axial vectors (spin and quaternion vector parts)
// reverse Y and Z. The blade and handle are symmetric in local X.
function reflect(shots) {
  const polar = ([x,y,z])=>[-x,y,z]
  const axial = ([x,y,z])=>[x,-y,-z]
  const ball = b=>[...polar(b),...polar(b.slice(3)),...axial(b.slice(6))]
  const pose = p=>[...polar(p),...axial(p.slice(3)),p[6]]
  const input = shots.map(({impact:r})=>[r[0],...polar(r.slice(1)),...ball(r.slice(4)),
    ...pose(r.slice(13)),...pose(r.slice(20)),...ball(r.slice(27))].join(' ')).join('\n')
  const rows = execFileSync('build/ball-strike',[],{input,encoding:'utf8',maxBuffer:4*1024*1024})
    .trim().split('\n')
  assert.equal(rows.length,shots.length)
  const worst = {packet:0,time:0,launch:0,centre:0}
  let contacts = 0, floors = 0
  for (const [i,s] of shots.entries()) {
    const r = rows[i].split(' ').map(Number)
    assert.ok(r.length===25 && r.every(Number.isFinite))
    worst.packet = Math.max(worst.packet,...r.slice(0,5))
    worst.time = Math.max(worst.time,Math.abs(r[5]-s.lag))
    worst.launch = Math.max(worst.launch,...ball(s.launchState).map((v,k)=>Math.abs(r[11+k]-v)))
    if (s.next) {
      assert.equal(['none','net','own','target'][r[20]],s.first)
      worst.centre = Math.max(worst.centre,
        Math.hypot(...polar(s.next.centre).map((v,k)=>r[22+k]-v)))
      worst.time = Math.max(worst.time,Math.abs(r[21]-s.flightMs/1000))
      ++contacts
    } else if (s.first==='floor') {
      assert.equal(r[20],0)
      ++floors
    }
  }
  console.log({reflected:shots.length,contacts,floors,worst})
  assert.ok(worst.time<1e-9 && worst.packet<1e-7 && worst.launch<1e-7 && worst.centre<1e-7)
}

// Keep each observed pre-swing path and substitute the opposite side's
// reflected lateral aim starting on the next tick. Include both directions.
function swapAim(pairs) {
  if (!pairs.length) return
  const lines = pairs.flatMap(pair=>pair.map((s,i)=>
    [s.seed,s.x,s.z,s.power,s.spin,-pair[1-i].shotX].join(' ')))
  const replay = execFileSync('build/ball-decision',['--aim'],{input:lines.join('\n'),encoding:'utf8'})
    .trim().split('\n')
  assert.equal(replay.length,lines.length)
  const groups = {floor:[],target:[]}
  for (const [i,s] of pairs.flat().entries()) {
    const r = replay[i].split(' ').map(Number)
    assert.ok(r.length===11 && r.every(Number.isFinite))
    assert.equal(r[0],s.returned-s.lead)
    assert.equal(r[1],s.returned)
    assert.equal(r[2],s.first==='target' ? 1 : 4)
    assert.ok(Math.hypot(...r.slice(3,6).map((v,k)=>v-s.reply[3+k]))<1e-7)
    groups[s.first].push({hit:r[6],outcome:r[7],tick:r[6]-r[1],up:r[9]-r[4],forward:r[10]-r[5]})
  }
  for (const [baseline,group] of Object.entries(groups)) {
    const hits = group.filter(r=>r.hit)
    console.log({baseline,swapped:group.length,contacts:hits.length,
      targets:hits.filter(r=>r.outcome===1).length,floors:hits.filter(r=>r.outcome===4).length,
      deltaTick:quantiles(hits.map(r=>r.tick)),deltaUp:quantiles(hits.map(r=>r.up)),
      deltaForward:quantiles(hits.map(r=>r.forward))})
  }
}

// Change the blade translation over just the impact tick, preserving
// orientation, contact location and time. This local sensitivity test does
// not establish that a player could achieve those endpoint poses.
function swapMotion(pairs) {
  if (!pairs.length) return
  const lines = pairs.flatMap(pair=>pair.map((s,i)=>
    [...s.impact,pair[1-i].surfaceVy,pair[1-i].surfaceVz].join(' ')))
  const rows = execFileSync('build/ball-strike',['--motion'],{input:lines.join('\n'),encoding:'utf8'})
    .trim().split('\n').map(row=>row.trim().split(' ').map(Number))
  assert.equal(rows.length,lines.length)
  const shots = pairs.flat()
  for (const [i,row] of rows.entries()) {
    assert.ok(row.length===4 && row.every(n=>Number.isInteger(n) && n>=-1 && n<32))
    if (row[0]>=0) assert.equal(!!(row[0]&1),shots[i].first==='target')
  }
  for (const baseline of ['floor','target']) {
    const group = rows.filter((_,i)=>shots[i].first===baseline)
    const comparable = group.filter(row=>row.every(n=>n>=0))
    const counts = accept=>[0,1,2,3].map(k=>comparable.filter(row=>accept(row[k])).length)
    console.log({motion:baseline,total:group.length,comparable:comparable.length,
      nominal:counts(mask=>mask&1),allFive:counts(mask=>mask===31)})
  }
}

// Resolve the blade path relative to the receiver root. The root itself
// moves each tick. Separate its translation from the stroke contribution.
function approach(shots) {
  for (const baseline of ['floor','target']) {
    const group = shots.filter(s=>s.first===baseline && s.lead>0 && s.lead<31)
    if (!group.length) continue
    const traces = group.map(s=>{
      const pose = t=>{
        const index = 7*(t%32)
        assert.equal(s.path[index],t)
        return [0,1,2].map(j=>s.path[index+4+j]-s.path[index+1+j])
      }
      const start = s.returned-s.lead-1
      const origin = pose(start)
      let prior = origin, speed = 0, length = 0, peak = 0, final
      for (let t=start+1; t<=s.returned; ++t) {
        const current = pose(t)
        final = current.map((v,j)=>240*(v-prior[j]))
        speed = Math.hypot(...final)
        length += speed/240
        peak = Math.max(speed,peak)
        prior = current
      }
      return {length,peak,speed,dx:Math.abs(prior[0]-origin[0]),up:final[1],forward:final[2]}
    })
    const dist = key=>quantiles(traces.map(r=>r[key]))
    console.log({path:baseline,samples:traces.length,distance:dist('length'),
      lateralTravel:dist('dx'),peakSpeed:dist('peak'),impactSpeed:dist('speed'),
      impactUp:dist('up'),impactForward:dist('forward')})
  }
}
