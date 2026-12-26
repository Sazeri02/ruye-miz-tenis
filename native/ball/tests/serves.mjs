// Offline sample from the actual game bridge. Do not tune to the landing
// count. Input grid, CPU policy and adjudication all affect that number.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import init from '../../../dist/wasm/studio.mjs'

const holdout = process.argv.includes('--holdout')
const paired = process.argv.includes('--paired')
const outer = process.argv.includes('--outer')
assert.ok(!outer || (paired && !holdout),'Use --outer only with --paired and without --holdout')
const game = await init()
assert.equal(game._tt_engine_features?.() & 31, 31, 'Integrated release required')

function serve(x, z, power, spin, seed=holdout ? 2 : 0) {
  const shot = { x, z, power, spin, seed }
  game._tt_reset(shot.seed)
  // Copy the prior ball (9) and receiver pose (7) before the shared
  // Wasm packet is overwritten. The bridge orders side zero first.
  const previous = new Float64Array(16)
  // Preserve the receiver root and blade centre through contact. Use
  // tick tags so an older swing cannot alias a newer ring entry.
  if (paired) shot.path = new Float64Array(7*32)
  let quiet = 0
  const limit = paired ? 1440 : 600
  for (let t=1; t<=limit; ++t) {
    const index = game._tt_step(0,0,t===1 ? x : 0,t===1 ? z : 0,t===1 ? power : 0,
      t===1 ? spin : 0,0,+(t===1))/8
    const p = game.HEAPF64
    assert.equal(p[index+2], t, `Clock stalled at ${t} for ${[x,z,power,spin]}`)
    if (paired) {
      if (!shot.returned) {
        const offset = 7*(t%32)
        shot.path[offset] = t
        shot.path.set(p.subarray(index+28,index+34),offset+1)
      }
      const speed = Math.hypot(p[index+12],p[index+13],p[index+14])
      assert.ok(Number.isFinite(speed))
      quiet = p[index+3]===1 && speed<.05 ? quiet+1 : 0
      shot.quiet = Math.max(shot.quiet||0,quiet)
    }
    for (let j=0; j<p[index+38]; ++j) {
      const e = index+39+7*j
      const kind = p[e+1], side = p[e+2]
      if (kind===0 && side===0 && !shot.launch) {
        shot.launch = t
        if (paired) shot.serveSpin = Math.hypot(p[index+15],p[index+16],p[index+17])
      }
      if (kind===1 && !side && !shot.bounce) shot.bounce = t
      if (kind===1 && side && !shot.receive && !shot.returned) {
        shot.receive = t
        shot.depth = -p[e+5]
        shot.after = [...p.slice(index+9,index+18)]
      }
      // A second blade contact interrupts free flight. A later table or
      // net centre cannot be tested against the first outgoing arc.
      if (kind===0 && shot.returned && !shot.first) {
        shot.first = 'blade'
        shot.interruption = {tick:t,side}
        if (shot.returned===t) delete shot.reply
      }
      if (kind===0 && side && !shot.returned) {
        shot.returned = t
        shot.hitY = p[e+4]
        shot.reply = [...p.slice(index+9,index+18)]
        if (t>1 && j===0 && p[index+38]===1)
          shot.impact = [p[e+6],...p.slice(e+3,e+6),...previous,...p.slice(index+31,index+38),...shot.reply]
        // End-of-tick state no longer belongs to the incoming flight.
        if (shot.receive===t) delete shot.after
      }
      if (shot.returned && (kind===1 || kind===2)) {
        if (shot.returned===t) delete shot.reply
        if (!shot.first) {
          shot.first = kind===2 ? 'net' : side ? 'own' : 'target'
          shot.next = { tick:t, centre:[...p.slice(e+3,e+6)] }
        }
      }
      if (kind===1 && !side && shot.returned) {
        shot.landed ??= t
        if (!paired) return shot
      }
      if (paired && kind===3 && shot.returned && !shot.first) shot.first = 'floor'
      if (kind===5 || kind===6) {
        shot.stop = kind===5 ? 'point' : 'let'
        shot.done = t
        return shot
      }
    }
    previous.set(p.subarray(index+9,index+18))
    previous.set(p.subarray(index+31,index+38),9)
  }
  throw new Error(`Unresolved serve after ${limit} ticks for ${[x,z,power,spin]}`)
}

const grid = []
if (outer) {
  // Deliberately stress lateral travel while changing both the seed and
  // the command coordinates. Keep the same inputs across all seeds.
  for (const seed of [4,6,8,10]) for (const x of [.625,.775,.875,.975])
    for (const z of [-.375,.375,.625,.925]) for (const power of [.08,.42])
      for (const spin of [-.72,-.22,.22,.72]) for (const side of [-1,1])
        grid.push(serve(x*side,z,power,spin,seed))
} else if (holdout) {
  // A separate near-side server seed and previously untested combinations.
  // Focus on shallower commands, keeping both spin directions and misses.
  for (const x of [-.9,-.3,.3,.9]) for (const z of [.55,.7,.85,.95])
    for (const power of [.05,.15,.25,.35,.45,.6,.75,.9])
      for (let spin=-7; spin<=7; spin+=2) grid.push(serve(x,z,power,spin/8))
} else {
  for (let x=-2; x<=2; ++x) for (let z=-2; z<=2; ++z)
    for (let power=0; power<=5; ++power) for (let spin=-3; spin<=3; ++spin)
      grid.push(serve(x/2,z/2,power/5,spin/3))
}

const isolated = grid.filter(s=>s.impact)
assert.ok(isolated.length)
const replay = execFileSync('build/ball-strike',[], {
  input:isolated.map(s=>s.impact.join(' ')).join('\n'),encoding:'utf8'
}).trim().split('\n')
assert.equal(replay.length,isolated.length)
const worst = Array(5).fill(0)
let checked = 0, centreError = 0, roundedDelay = 0
for (const [i,row] of replay.entries()) {
  const r = row.split(' ').map(Number)
  assert.ok(r.length===25 && r.every(Number.isFinite))
  for (let k=0; k<5; ++k) worst[k] = Math.max(worst[k],r[k])
  Object.assign(isolated[i],{ lag:r[5], depthAtHit:-r[6], ny:r[7],
    surfaceVy:r[8], surfaceVz:r[9], grip:r[10], launchState:r.slice(11,20) })
  const shot = isolated[i]
  if (shot.next) {
    const elapsed = r[21]-shot.lag
    const ticks = shot.next.tick-shot.returned
    assert.equal(['none','net','own','target'][r[20]],shot.first)
    assert.ok(elapsed>(ticks-1)/240-1e-10 && elapsed<=ticks/240+1e-10)
    centreError = Math.max(centreError,Math.hypot(...shot.next.centre.map((v,j)=>v-r[22+j])))
    roundedDelay = Math.max(roundedDelay,Math.abs(ticks/240-r[21]))
    shot.flightMs = r[21]*1000
    ++checked
  }
}
console.log({ isolated:isolated.length, worst, checked, centreError, roundedDelay })
assert.ok(checked>0 && centreError<1e-7)
assert.ok(worst.every(v=>v<1e-7))
const valid = grid.filter(s => s.after)
assert.ok(valid.length)
const input = valid.map(s => s.after.concat(s.launchState || Array(9).fill(0)).join(' ')).join('\n')
const rows = execFileSync('build/ball-carry', [], { input, encoding:'utf8' }).trim().split('\n')
assert.equal(rows.length,valid.length)
for (let i=0; i<rows.length; ++i) {
  const [carry,apex,secondBounce,seconds,height,tickHeight,bounded,min,max,inside,slope,...labels] = rows[i].split(' ')
  assert.equal(labels.length,3)
  assert.ok(Number.isFinite(+apex))
  Object.assign(valid[i],{carry,secondBounce:+secondBounce,labels:labels.map(Number),apex:+apex,seconds:+seconds,height:+height,tickHeight:+tickHeight,
    bounded:+bounded,min:+min,max:+max,inside:+inside,slope:+slope})
}

if (process.argv.some(arg=>arg==='--boundary' || arg==='--boundary-parity')) {
  const {boundary} = await import('./boundary.mjs')
  boundary(valid)
  process.exit(0)
}

if (paired || process.argv.includes('--decisions')) {
  const recorded = execFileSync('build/ball-decision',[], {
    input:grid.map(s=>[s.seed,s.x,s.z,s.power,s.spin].join(' ')).join('\n'),
    encoding:'utf8'
  }).trim().split('\n')
  assert.equal(recorded.length,grid.length)
  for (const [i,row] of recorded.entries()) {
    const [receive,hit,y,decision,latency,spin,power,aimX,aimZ] = row.split(' ').map(Number)
    const s = grid[i]
    assert.equal(receive,s.receive||0)
    assert.equal(hit,s.returned||0)
    assert.ok(Math.abs(y-(s.hitY||0))<1e-8)
    if (hit && receive && decision) {
      assert.ok(decision<=hit)
      assert.ok(Math.abs(spin)<=1 && power>=0 && power<=1)
      assert.ok(Number.isFinite(aimX) && Number.isFinite(aimZ))
      s.shotX = aimX
      s.shotZ = aimZ
      s.shotSpin = spin
      s.shotPower = power
      s.lead = hit-decision
      s.available = decision-1-latency-receive+1
    }
  }
}

if (paired) {
  const {audit} = await import('./paired.mjs')
  audit(grid)
  process.exit(0)
}

const top = .76+.1525+.020
assert.ok(!valid.some(s=>s.first==='target' && s.inside && s.max<top))
const measurable = valid.filter(s=>s.seconds>=0)
const low = s=>s.seconds>=0 && s.height<top
function range(values) {
  values.sort((a,b)=>a-b)
  if (!values.length) return null
  return [0,.1,.5,.9,1].map(q=>+values[Math.round(q*(values.length-1))].toFixed(6))
}
function report(name, shots) {
  const count = key => shots.filter(s => s[key]).length
  const carry = {}
  for (const s of shots) {
    const key = s.carry || 'noSample'
    carry[key] = (carry[key] || 0)+1
  }
  const reconstructed = shots.filter(s=>s.launchState)
  return { name, shots: shots.length, received: count('receive'), carry,
    blade: count('returned'), landed: count('landed'), first: Object.fromEntries(['net','own','target','blade','other'].map(k=>
      [k,shots.filter(s=>s.returned && (s.first || 'other')===k).length])),
    reconstructed:reconstructed.length,
    receding:reconstructed.filter(s=>s.surfaceVz<0).length,
    reversed:reconstructed.filter(s=>s.launchState[5]<=0).length,
    firstSurfaceMs:range(reconstructed.filter(s=>s.flightMs).map(s=>s.flightMs)),
    lagMs:range(reconstructed.map(s=>1000*s.lag)),
    depthAtHitM:range(reconstructed.map(s=>s.depthAtHit)),
    normalY:range(reconstructed.map(s=>s.ny)),
    surfaceVerticalMps:range(reconstructed.map(s=>s.surfaceVy)),
    surfaceForwardMps:range(reconstructed.map(s=>s.surfaceVz)),
    launchUpMps:range(reconstructed.map(s=>s.launchState[4])),
    netTickShiftMm:range(reconstructed.map(s=>1000*(s.reply[2]-s.launchState[2]))),
    bounded:count('bounded'), tooLow:shots.filter(s=>s.bounded && s.max<top).length,
    insideTooLow:shots.filter(s=>s.inside && s.max<top).length,
    clearanceUpperMm:range(shots.filter(s=>s.bounded).map(s=>1000*(s.max-top))),
    packetUpMps:range(reconstructed.map(s=>s.reply[4])),
    observedDeg:range(reconstructed.filter(s=>s.launchState[5]>0).map(s=>180/Math.PI*Math.atan2(s.launchState[4],s.launchState[5]))),
    floorDeg:range(shots.filter(s=>s.bounded).map(s=>180/Math.PI*Math.atan(s.slope))),
    minUpMps:range(shots.filter(s=>s.bounded).map(s=>
      Math.hypot(s.launchState[4],s.launchState[5])*s.slope/Math.hypot(1,s.slope))),
    above:shots.filter(s=>s.bounded && s.min>top).length,
    firstToReceiverMs: range(shots.filter(s=>s.receive && s.bounce).map(s=>(s.receive-s.bounce)*1000/240)),
    endHeightM: range(shots.filter(s=>s.seconds>=0).map(s=>s.height)) }
}
console.log(JSON.stringify([
  report('all',grid),
  report('aimZ >= 0.5',grid.filter(s=>s.z>=.5)),
  report('double bounce',grid.filter(s=>s.carry==='double')),
  report('below tape clearance at end',measurable.filter(low)),
  report('aimZ >= 0.5 and low',measurable.filter(s=>s.z>=.5 && low(s))),
  { crossingSamples:measurable.length,
    changes:measurable.filter(s=>low(s)!==(s.tickHeight<top)).length,
    quantizationMm:range(measurable.map(s=>Math.abs(s.height-s.tickHeight)*1000)) }
],null,2))

// Optional native replay. Reject a mismatched build or command stream.
if (process.argv.includes('--decisions')) {
  // Compare the same command across carry classes. The incoming ball
  // determines the class. Do not infer a short ball from a command.
  for (const carry of ['double','long']) {
    const measured = valid.filter(s=>s.carry===carry && s.launchState && s.shotSpin!==undefined)
    const fullCut = measured.filter(s=>s.shotSpin===-1 && s.shotPower===1)
    if (!measured.length) continue
    console.log({ commandCarry:carry, measurements:measured.length,
      spin:range(measured.map(s=>s.shotSpin)), power:range(measured.map(s=>s.shotPower)),
      fullCut:fullCut.length, own:fullCut.filter(s=>s.first==='own').length,
      net:fullCut.filter(s=>s.first==='net').length,
      target:fullCut.filter(s=>s.first==='target').length,
      upMps:range(fullCut.map(s=>s.surfaceVy)) })
  }
  for (const below of [true,false]) {
    const group = measurable.filter(s=>s.z>=.5 && low(s)===below && s.returned)
    const decisions = group.filter(s=>Number.isInteger(s.available))
    console.log({ decisionGroup:below ? 'low' : 'high', hits:group.length,
      decisions:decisions.length, leadTicks:range(decisions.map(s=>s.lead)),
      samples:range(decisions.map(s=>s.available)),
      sawBounce:decisions.filter(s=>s.available>=1).length,
      threePositions:decisions.filter(s=>s.available>=3).length })
  }
}

// A fixed comparison selected on the seed-0 low sample, never optimized
// here. Count losses among baseline successes as well as recovered cases.
const forward = measurable.filter(s=>s.first!=='blade' && s.launchState && s.launchState[5]>0)
if (forward.length) {
  const paired = execFileSync('build/ball-strike',['--pair'], {
    input:forward.map(s=>s.impact.join(' ')).join('\n'),encoding:'utf8'
  }).trim().split('\n')
  assert.equal(paired.length,forward.length)
  for (const [i,row] of paired.entries()) {
    const [before,after] = row.trim().split(/\s+/).map(Number)
    assert.ok([before,after].every(n=>Number.isInteger(n) && n>=-1 && n<=5))
    Object.assign(forward[i],{before,after})
  }
  for (const [i,halfWidthMs] of [0,500/240,20].entries()) {
    const group = forward.filter(s=>s.z>=.5)
    const selected = group.filter(s=>s.labels[i]===1)
    for (const s of group) {
      const label = s.labels[i]
      assert.ok([0,1,2,3].includes(label))
      if (label===1 || label===2) {
        assert.equal(label===1,low(s))
        if (i) assert.equal(label,s.labels[i-1])
      }
    }
    const comparable = selected.filter(s=>s.before>=0 && s.after>=0)
    console.log({ halfWidthMs, selected:selected.length,
      ambiguous:group.filter(s=>s.labels[i]===3).length,
      unknown:group.filter(s=>!s.labels[i]).length,
      comparable:comparable.length,
      gains:comparable.filter(s=>s.before!==5 && s.after===5).length,
      losses:comparable.filter(s=>s.before===5 && s.after!==5).length })
  }
  for (const below of [true,false]) {
    const group = forward.filter(s=>s.z>=.5 && low(s)===below)
    const pairs = group.filter(s=>s.before>=0 && s.after>=0)
    const kept = pairs.filter(s=>s.before===5 && s.after===5).length
    const lost = pairs.filter(s=>s.before===5 && s.after!==5).length
    const gained = pairs.filter(s=>s.before!==5 && s.after===5).length
    console.log({ holdout, below, cases:group.length, comparable:pairs.length,
      baseline:kept+lost, modified:kept+gained, kept, lost, gained })
  }
}

// Keep misses in the denominator. A sampled set may be disconnected.
const chosen = measurable.filter(s=>s.first!=='blade' && s.z>=.5 && low(s) && s.launchState && s.launchState[5]>0)
if (chosen.length) {
  const angles = execFileSync('build/ball-carry',['--angles'], {
    input:chosen.map(s=>s.launchState.join(' ')).join('\n'),encoding:'utf8'
  }).trim().split('\n').map(r=>r.trim().split(/\s+/).map(Number))
  assert.equal(angles.length,chosen.length)
  for (const [i,r] of angles.entries()) {
    assert.equal(r.length,9)
    assert.ok(r[6]<=r[2])
    if (r[2] && r[8]) assert.ok(r[0]*.25>=Math.atan(chosen[i].slope)*180/Math.PI)
  }
  for (const offset of [0,4]) {
    const passing = angles.filter(r=>r[offset+2]>0)
    console.log({ models:offset ? 5 : 1, tested:angles.length, any:passing.length,
      disconnected:passing.filter(r=>r[offset+3]>1).length,
      firstDegrees:range(passing.map(r=>r[offset]*.25)),
      lastDegrees:range(passing.map(r=>r[offset+1]*.25)),
      samples:range(passing.map(r=>r[offset+2])) })
  }
}

if (chosen.length) {
  const trials = execFileSync('build/ball-strike',['--vertical'], {
    input:chosen.map(s=>s.impact.join(' ')).join('\n'),encoding:'utf8'
  }).trim().split('\n').map(r=>r.split(' ').map(Number))
  assert.equal(trials.length,21*chosen.length)
  const first = [], spinDelta = []
  for (let k=0; k<chosen.length; ++k) {
    const velocities = trials.slice(k*21,(k+1)*21)
    const shot = chosen[k]
    if (velocities[0][0]) assert.ok(Math.abs(velocities[0][2]-shot.launchState[4])<1e-8)
    for (const [i,r] of velocities.entries()) {
      if (r[0]) assert.ok(Math.abs(r[1]-shot.surfaceVy-i*.25)<1e-6)
    }
    if (!velocities[0][0]) continue
    const feasible = velocities.find(r=>r[0] && r[4]===5)
    if (feasible) {
      first.push(feasible[1])
      spinDelta.push(feasible[3]-velocities[0][3])
    }
  }
  console.log({ verticalTrials:trials.length, retained:trials.filter(r=>r[0]).length,
    repliesWithCommonLanding:first.length, firstUpMps:range(first),
    spinChangeRadPerS:range(spinDelta) })
}

if (chosen.length) {
  const trials = execFileSync('build/ball-strike',['--pitch'], {
    input:chosen.map(s=>s.impact.join(' ')).join('\n'),encoding:'utf8'
  }).trim().split('\n').map(r=>r.split(' ').map(Number))
  assert.equal(trials.length,57*chosen.length)
  for (const up of [0,1,2]) {
    const first = [], surface = [], spin = []
    let clear = 0
    for (let k=0; k<chosen.length; ++k) {
      const index = k*57+up*19
      const row = trials.slice(index,index+19)
      clear += row.filter(r=>r[0]).length
      if (!up && row[0][0]) assert.ok(Math.abs(row[0][2]-chosen[k].launchState[4])<1e-8)
      const i = row.findIndex(r=>r[0] && r[4]===5)
      if (i>=0) {
        first.push(i)
        surface.push(row[i][1])
        spin.push(row[i][3]-Math.hypot(...chosen[k].launchState.slice(6)))
      }
    }
    console.log({ addedUpMps:up, tested:chosen.length*19, clear, any:first.length,
      firstDegrees:range(first), surfaceUpMps:range(surface), spinChangeRadPerS:range(spin) })
  }
}

// Report the actual reply before any change. For a changed contact,
// withhold poses that fail conservative grip or blade clearance.
function margins(group, name) {
  group = group.filter(s=>s.first!=='blade')
  if (!group.length) return
  const data = execFileSync('build/ball-strike',['--margin'], {
    input:group.map(s=>s.impact.join(' ')).join('\n'),encoding:'utf8'
  }).trim().split('\n').map(r=>r.split(' ').map(Number))
  assert.equal(data.length,group.length*10)
  for (const [i,shot] of group.entries()) {
    const row = data[i*10]
    if (shot.first) assert.equal(row[0]===1,shot.first==='target')
    if (row[0]===1 && shot.flightMs) assert.ok(Math.abs(row[4]*1000-shot.flightMs)<1e-6)
  }
  for (const modified of [false,true]) {
    const rows = data.filter((_,i)=>(i%10>=5)===modified)
    const hits = rows.filter(r=>r[0]===1)
    assert.ok(rows.every(r=>r.length===6 && r.every(Number.isFinite)))
    console.log({ marginGroup:name, marginModified:modified,
      gripClear:hits.filter(r=>r[5]).length, total:rows.length, withheld:rows.filter(r=>r[0]<0).length,
      target:hits.length, inside:hits.filter(r=>r[1]>0 && r[2]>0 && r[3]>0).length,
      lowerNetMm:range(hits.map(r=>1000*r[1])), edgeMm:range(hits.map(r=>1000*r[2])),
      descentMps:range(hits.map(r=>r[3])), flightMs:range(hits.map(r=>1000*r[4])) })
  }
}

margins(chosen,'low at end line')
const doubles = valid.filter(s=>s.carry==='double')
const struck = doubles.filter(s=>s.launchState)
if (doubles.length) {
  const beforeSecondMs = struck.map(s=>
    (s.secondBounce+s.lag-(s.returned-s.receive)/240)*1000)
  assert.ok(beforeSecondMs.every(t=>t>0))
  const lowContact = struck.filter(s=>s.launchState[1]<top)
  console.log({ physicalShort:doubles.length, reconstructed:struck.length,
    lowContact:lowContact.length, secondBounceMs:range(doubles.map(s=>1000*s.secondBounce)),
    beforeSecondMs:range(beforeSecondMs), heightM:range(struck.map(s=>s.launchState[1])),
    depthM:range(struck.map(s=>-s.launchState[2])),
    forward:struck.filter(s=>s.launchState[5]>0).length })
  margins(lowContact,'double bounce and low at contact')
  margins(struck.filter(s=>s.launchState[1]>=top),'double bounce and higher at contact')
}
