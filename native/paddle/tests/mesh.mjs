// Optional geometry check with the same Three.js grip the app renders.
// From repository root, run node native/paddle/tests/mesh.mjs.
import { Scene, Triangle, Vector3 } from 'three'
import { mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { paddles } from '../../../src/app/paddles.ts'
const scene = new Scene()
const module = paddles({scene})
const model = scene.getObjectByName('Match paddle 0')
assert(model)
model.updateMatrixWorld(true)
const triangles = []
for(const part of model.children) {
  if(part.position.y > -.05) continue
  const { attributes, index } = part.geometry
  const point = i => new Vector3().fromBufferAttribute(attributes.position,index.getX(i)).applyMatrix4(part.matrixWorld)
  for(let i=0;i<index.count;i+=3) triangles.push(new Triangle(point(i),point(i+1),point(i+2)))
}
module.dispose()
assert(triangles.length)
let seed=117
const random = () => ((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
const cases=[]
for(let i=0;i<1024;i++) {
  const a = 2*Math.PI*random()
  const start = new Vector3(.075*Math.sin(a),-.112-.084*random(),.075*Math.cos(a))
  const velocity = new Vector3(-30*Math.sin(a), (random()-.5)*3,-30*Math.cos(a))
  cases.push({start, velocity})
}
mkdirSync('build/paddle',{recursive:true})
execFileSync(process.env.CXX || 'c++', ['-O2','-ffp-contract=off','-std=c++17','-Inative',
  'native/paddle/src/paddle.cpp','native/paddle/tests/mesh.cpp','-o','build/paddle/mesh'])
const input = cases.map(c=>[...c.start,...c.velocity].join(' ')).join('\n')+'\n'
const results=execFileSync('build/paddle/mesh',[],{input,encoding:'utf8'}).trim().split('\n')
assert.equal(results.length,cases.length)
let worst=0, pointError=0
const nearest = new Vector3(), point = new Vector3()
const distance = pos => {
  let best=Infinity
  for(const t of triangles) {
    t.closestPointToPoint(pos,nearest)
    if(nearest.distanceToSquared(pos)<best) {
      best=nearest.distanceToSquared(pos)
      point.copy(nearest)
    }
  }
  return Math.sqrt(best)
}
for (const [i,{start,velocity}] of cases.entries()) {
  const [hit,time,x,y,z] = results[i].split(' ').map(Number)
  assert(hit)
  const center=t=>start.clone().addScaledVector(velocity,t)
  let lo=0,hi=.075/30
  assert(distance(center(lo))>.020 && distance(center(hi))<.020)
  for(let k=0;k<40;++k) {
    const mid=(lo+hi)*.5
    if(distance(center(mid))>.020) lo=mid
    else hi=mid
  }
  distance(center(hi))
  worst=Math.max(worst,Math.abs(time-hi))
  pointError=Math.max(pointError,point.distanceTo(new Vector3(x,y,z)))
}
console.log({triangles:triangles.length,shots:cases.length,worstTimeSeconds:worst,worstPointMeters:pointError})
assert(worst<1e-9 && pointError<1e-7)
