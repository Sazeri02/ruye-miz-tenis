// Compare two independent samplers, including every surface and score decision.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { test } from 'node:test'
import { createServer } from 'vite'
import { floors, grid } from './gates.mjs'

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

if (process.argv[2] && pathToFileURL(process.argv[1]).href===import.meta.url) {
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

  test('each requested serve is reachable through the production keyboard mapper',async()=>{
    const server=await createServer({configFile:false,logLevel:'error',
      optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false}})
    try {
      const {PlayerInput}=await server.ssrLoadModule('/src/controls/input.ts')
      const {keyboardLayout}=await server.ssrLoadModule('/src/controls/devices.ts')
      const {commandFor,allowedShots}=await server.ssrLoadModule('/src/controls/commands.ts')
      const ready={phase:'ready',server:0}
      let verified=0
      for (const r of grid()) {
        if (r.seed!==0) continue
        const input=new PlayerInput({serveBufferMs:400})
        input.restrictShots(allowedShots(ready))
        const down=(code)=>input.button('keyboard',code,keyboardLayout[code],true,100)
        if (r.aimX) down(r.aimX>0?'ArrowRight':'ArrowLeft')
        if (r.aimZ) down(r.aimZ>0?'ArrowDown':'ArrowUp')
        if (r.spin) down(r.spin>0?'KeyE':'KeyQ')
        down('Space')
        const time=100+Math.round((r.charge-.28)*500)
        input.button('keyboard','Space',keyboardLayout.Space,false,time)
        const c=commandFor(input.sample(time),ready)
        assert.ok(c.serve && !c.swing && !c.moveX && !c.moveZ)
        for (const k of ['aimX','aimZ','spin','power']) assert.ok(Math.abs(c[k]-r[k])<1e-12)
        assert.ok(!commandFor(input.sample(time+5),ready).serve)
        verified++
      }
      assert.equal(verified,135)
    } finally {
      await server.close()
    }
  })

  test('do not cross an impulse or silently discard an invalid free flight',()=>{
    const after={x:.1,y:1,z:-1,vx:0,vy:1,vz:7,wx:25,wy:0,wz:0}
    const flight={outcome:'return_miss', net:false, next:{kind:'floor',tick:235},
      evt:{tick:100,kind:'paddle',side:1,bracket:{after}},
      crossing:{tick:200,from:[.1,1.41],to:[.1,1.43]}}
    assert.equal([...floors([flight])][0].split(' ').length,17)
    assert.deepEqual([...floors([{...flight,next:{kind:'net'}}])],[])
    for (const bad of [{net:true},{crossing:null},{next:{kind:'floor',tick:190}},
      {crossing:{...flight.crossing,from:[.1,NaN]}}])
      assert.throws(()=>[...floors([{...flight,...bad}])])
  })
}
