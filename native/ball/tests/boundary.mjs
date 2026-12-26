import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'

// Restrict the comparison to an uninterrupted path to the target or
// beyond it. A mesh or own-half impact changes the trajectory.
export function boundary(grid) {
  const entries = grid.filter(s=>s.launchState && s.launchState[5]>0 &&
    (!s.first || s.first==='target'))
  if (!entries.length) return
  const rows = crossings(entries)
  let checked = 0, worst = 0, edges = 0, edgeError = 0
  for (const [i,s] of entries.entries()) {
    const [t,side,end,x,z] = rows[5*i]
    assert.equal(rows[5*i][10]===1,s.first==='target')
    if (t>0 && z>0 && (side<0 || end<0)) {
      const [, , , , ,gap,time,...centre] = rows[5*i].slice(0,10)
      assert.notEqual(gap,0,'Unresolved rim approach')
      assert.equal(time>0,s.first==='target')
      if (time>0) {
        edgeError = Math.max(edgeError,Math.hypot(...centre.map((v,j)=>v-s.next.centre[j])))
        assert.ok(Math.abs(time*1000-s.flightMs)<1e-5)
        ++edges
      }
    }
    if (s.first==='target' && side>=0 && end>=0 && t>0) {
      worst = Math.max(worst,Math.hypot(x-s.next.centre[0],z-s.next.centre[2]))
      ++checked
    }
  }
  assert.ok(worst<1e-6 && edgeError<1e-7)
  const span = a=>a.length ? [Math.min(...a),Math.max(...a)] : null
  for (const carry of ['double','long']) {
    const subset = entries.map((s,i)=>({s,row:rows[i*5],i})).filter(({s})=>s.carry===carry)
    if (!subset.length) continue
    // Different inputs can produce the same launch state. Keep the
    // fractional phase in the key because it affects collision timing.
    const unique = group=>new Map(group.map(({s,i})=>[[s.lag,...s.launchState].join(' '),i]))
    const cases = unique(subset)
    const trials = [...cases.values()].flatMap(i=>rows.slice(5*i,5*i+5))
    const edgeCount = r=>r[10]===1 && r[6]>0
    const all = subset.flatMap(({i})=>rows.slice(5*i,5*i+5))
    const errors = [11,12,13].map(j=>Math.max(...all.map(r=>r[j])))
    assert.ok(errors[0]<1e-7 && errors[1]<1e-7 && errors[2]<1e-5)
    const near = trials.filter(r=>r[14]>=0)
    assert.ok(near.every(r=>r[14]<=9 && (r[10]===1 ? r[14]>=1 : r[14]<=8)))
    if (near.length) console.log({ nearBoundary:carry, tested:near.length,
      mixed:near.filter(r=>r[14]>0 && r[14]<9).length,
      heightSensitive:near.filter(r=>r[15]).length,
      angleSensitive:near.filter(r=>r[16]).length,
      edgeLost:near.filter(r=>edgeCount(r) && r[14]<9).length })
    const misses = subset.filter(({s})=>!s.first)
    const descending = misses.filter(({row})=>row[0]>0 && row[4]>0)
    console.log({boundary:carry, total:subset.length, misses:misses.length,
      distinct:cases.size, distinctMisses:unique(misses).size,
      scenarios:trials.length, targets:trials.filter(r=>r[10]===1).length,
      scenarioEdges:all.filter(edgeCount).length, distinctEdges:trials.filter(edgeCount).length,
      intervening:trials.filter(r=>r[10]===2).length, errors,
      targetPlane:descending.length,
      wide:descending.filter(({row})=>row[1]<0).length,
      long:descending.filter(({row})=>row[2]<0).length,
      rimGapMm:span(descending.map(({row})=>row[5]*1000)),
      sideMm:span(descending.map(({row})=>row[1]*1000)),
      endMm:span(descending.map(({row})=>row[2]*1000))})
  }
  console.log({checked,worst,edges,edgeError})
}

export function crossings(entries) {
  if (!entries.length) return []
  const lines = entries.map(s=>[s.lag,...s.launchState].join(' '))
  function replay(program,args,batch=lines.length) {
    const result = []
    for (let i=0; i<lines.length; i+=batch) {
      const part = lines.slice(i,i+batch)
      const input = part.join('\n')+'\n'
      const rows = execFileSync(program,args,{input,encoding:'utf8',maxBuffer:4*1024*1024})
        .trim().split('\n').map(line=>line.split(' ').map(Number))
      assert.equal(rows.length,part.length*5)
      result.push(...rows)
    }
    assert.ok(result.every(r=>r.length===17 && r.every(Number.isFinite)))
    return result
  }
  const rows = replay('build/ball-boundary',[])
  if (process.argv.includes('--boundary-parity')) {
    // Independently run the analysis under Emscripten, including the
    // non-default air coefficients and sub-tick impact phases.
    // Emscripten's synchronous stdin can see an early end of input
    // when the Node pipe fills. Use bounded, whole-record writes.
    const wasm = replay(process.execPath,['build/boundary.cjs'],96)
    let peak = 0
    for (const [i,r] of rows.entries()) {
      const other = wasm[i]
      for (const j of [10,14,15,16]) assert.equal(other[j],r[j])
      assert.equal(other[6]>0,r[6]>0)
      for (const [j,v] of r.entries()) peak = Math.max(peak,Math.abs(v-other[j]))
    }
    console.log({scenarioParity:rows.length, peak})
    assert.ok(peak<1e-8)
  }
  return rows
}
