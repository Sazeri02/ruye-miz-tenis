import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'

// Restrict the comparison to an uninterrupted path to the target or
// beyond it. A mesh or own-half impact changes the trajectory.
export function boundary(grid) {
  const entries = grid.filter(s=>s.launchState && s.launchState[5]>0 &&
    (!s.first || s.first==='target'))
  if (!entries.length) return
  const input = entries.map(s=>[s.lag,...s.launchState].join(' ')).join('\n')
  const rows = execFileSync('build/ball-boundary',[],{input,encoding:'utf8',maxBuffer:4*1024*1024})
    .trim().split('\n').map(line=>line.split(' ').map(Number))
  assert.equal(rows.length,entries.length*5)
  assert.ok(rows.every(r=>r.length===10 && r.every(Number.isFinite)))
  let checked = 0, worst = 0, edges = 0, edgeError = 0
  for (const [i,s] of entries.entries()) {
    const [t,side,end,x,z] = rows[5*i]
    if (t>0 && z>0 && (side<0 || end<0)) {
      const [, , , , ,gap,time,...centre] = rows[5*i]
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
    const subset = entries.map((s,i)=>({s,row:rows[i*5]})).filter(({s})=>s.carry===carry)
    if (!subset.length) continue
    const misses = subset.filter(({s})=>!s.first)
    const descending = misses.filter(({row})=>row[0]>0 && row[4]>0)
    console.log({boundary:carry, total:subset.length, misses:misses.length,
      targetPlane:descending.length,
      wide:descending.filter(({row})=>row[1]<0).length,
      long:descending.filter(({row})=>row[2]<0).length,
      rimGapMm:span(descending.map(({row})=>row[5]*1000)),
      sideMm:span(descending.map(({row})=>row[1]*1000)),
      endMm:span(descending.map(({row})=>row[2]*1000))})
  }
  console.log({checked,worst,edges,edgeError})
}
