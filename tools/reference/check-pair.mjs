// Compare two independent samplers, including every surface and score decision.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { grid } from './gates.mjs'

export function verify(a,b) {
  const keys=new Set()
  let points=0, events=0
  assert.equal(a.length,b.length)
  assert.ok(a.length)
  for (const [i,m] of a.entries()) {
    assert.deepEqual(m,b[i])
    const key=[m.level,m.seed].join()
    assert.ok(!keys.has(key),'Repeated match')
    keys.add(key)
    for (const row of m.result) {
      if (row.winner!==null) points++
      for (const e of row.events) {
        assert.ok([e.x,e.y,e.z,e.speed].every(Number.isFinite))
        events++
      }
    }
  }
  assert.ok(points && events)
  return {matches:a.length,points,events}
}

if (process.argv[2]) {
  const read = path => readFileSync(path,'utf8').trim().split('\n').map(s=>JSON.parse(s))
  console.log(verify(read(process.argv[2]),read(process.argv[3])))
} else if (pathToFileURL(process.argv[1]).href===import.meta.url) {
  test('reject physically different outcomes even at identical ticks',()=>{
    const events=[{tick:8,side:1,kind:0,x:0,y:.9,z:-1.5,speed:5}]
    const rows=[{seed:3,level:0,result:[{events,winner:0}]}]
    const other=structuredClone(rows)
    assert.deepEqual(verify(rows,other),{matches:1,points:1,events:1})
    events[0].x=.001
    assert.throws(()=>verify(rows,other))
    assert.throws(()=>verify(rows,[]))
    assert.throws(()=>verify(rows.concat(rows),rows.concat(rows)))
  })

  test('service sweep has every seed, aim and trim without duplicates',()=>{
    const rows=[...grid()]
    assert.equal(rows.length,4320)
    assert.equal(new Set(rows.map(r=>JSON.stringify(r))).size,rows.length)
    assert.equal(rows.filter(r=>r.aimX===.88 && r.aimZ===.88 && r.charge===.28).length,96)
    assert.ok(rows.every(r=>r.power>=0 && r.power<=1 && r.seed%2===0))
  })
}
