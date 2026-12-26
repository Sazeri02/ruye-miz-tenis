// Distinct release WASM instances isolate the side-0 pilot from side-1 gameplay.
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export async function instance(root) {
  const {default:init} = await import(pathToFileURL(resolve(root,'dist/wasm/studio.mjs')))
  return init()
}

export function sample(game,pilot,seed,level) {
  assert.notEqual(game,pilot)
  pilot._tt_ai_reset(Math.imul(seed,881)>>>0,level,0)
  const cmd = new Float64Array(8)
  const data = drive(game,seed,p=>{
    const bits=pilot._tt_ai_step(p[2],p[3],p[4],p[5],p[6],p[9],p[10],p[11],p[18],p[20],p[28],p[30])
    for (let j=0;j<6;j++) cmd[j]=pilot._tt_ai_axis(j)
    cmd[6]=bits&1
    cmd[7]=(bits>>1)&1
    return cmd
  })
  return {seed,level,ticks:data.ticks,result:data.result}
}

export function drive(game,seed,control,observe) {
  const result = []
  const view = p => game.HEAPF64.subarray(p/8,p/8+39+16*7)
  let packet = view(game._tt_reset(seed))
  let serve
  for (let i=0; i<200000 && packet[3]!==4; i++) {
    const cmd=control(packet)
    packet=view(game._tt_step(...cmd))
    const n=packet[38]
    if (packet[0]!==1 || packet[1]!==240 || packet[2]!==i+1 ||
        !Number.isInteger(n) || n<0 || n>16) throw Error('Invalid packet on seed '+seed+' at tick '+(i+1))
    if (n && observe) observe(i+1, n, packet.slice(39,39+7*n))
    for (let k=0;k<n;k++) {
      const off=39+7*k
      const [tick,kind,side,x,y,z,speed]=packet.subarray(off,off+7)
      assert.equal(tick,i+1)
      if (kind===4) {
        assert.ok(!serve)
        serve={start:tick,server:side,events:[]}
      }
      if (kind<=3) {
        assert.ok(serve)
        serve.events.push({tick,kind,side,x,y,z,speed})
      }
      if (kind===5 || kind===6) {
        assert.ok(serve)
        result.push({...serve,decision:tick,winner:kind===5?side:null})
        serve=null
      }
    }
  }
  assert.equal(packet[3],4,'Match did not finish')
  assert.ok(!serve && result.length)
  return {seed,ticks:packet[2],result}
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  const [court,near]=process.argv.slice(2)
  assert.ok(court && near,'Supply gameplay and pilot build roots in that order')
  const game=await instance(court),pilot=await instance(near)
  for (let level=0;level<3;level++) for (let seed=1;seed<=8;seed++)
    console.log(JSON.stringify(sample(game,pilot,seed,level)))
}
