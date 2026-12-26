// Replay QA's scripted control patterns, retaining the server and every point.
// Use Node 24 with the release and QA sources from the same checkout.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {drive,instance} from './pair.mjs'

const [root,log,flag] = process.argv.slice(2)
assert.ok(root && log && (!flag || flag==='--slots'), 'Supply checkout, QA log and optional --slots')
const source = path => import(pathToFileURL(resolve(root,path)))
const {driver} = await source('tests/qa/intent.mjs')
const {PlayerInput} = await source('src/controls/input.ts')
const {commandFor} = await source('src/controls/commands.ts')
const game = await instance(root)
const qa = readFileSync(log,'utf8').trim().split('\n').map(line=>JSON.parse(line))
const totals = qa.pop()
assert.ok(qa.length===totals.matches && qa.length%8===0)
const phases=['ready','rally','point','game','match']
let points=0, ticks=0
for (const [seed,expected] of qa.entries()) {
  assert.equal(expected.seed,seed)
  const sample=driver(seed%8,PlayerInput,commandFor)
  const slots=flag ? [] : undefined
  function observe(tick,n,packet) {
    let physical=0, serves=0, awards=0
    for (let j=0;j<n;j++) {
      const kind=packet[7*j+1]
      assert.ok(Number.isInteger(kind) && kind>=0 && kind<=8)
      if (kind<4) physical++
      else if (kind===4) serves++
      else awards++
    }
    assert.equal(n,physical+serves+awards)
    slots.push([tick,physical,serves,awards])
  }
  const row=drive(game,seed,p=>{
    const c=sample({tick:p[2],phase:phases[p[3]],server:p[4],
      ball:{position:{x:p[9],z:p[11]},velocity:{x:p[12],z:p[14]}},
      players:[{position:{x:p[18]}}]})
    return [c.moveX,c.moveZ,c.aimX,c.aimZ,c.power,c.spin,+c.swing,+c.serve]
  },slots ? observe : undefined)
  assert.equal(row.ticks,expected.tick)
  const completed=[]
  let score=[0,0]
  for (const {winner} of row.result) {
    if (winner===null) continue
    points++
    score[winner]++
    if (score[winner]>=11 && score[winner]-score[1-winner]>=2) {
      completed.push(score)
      score=[0,0]
    }
  }
  assert.deepEqual(completed,expected.completed)
  assert.deepEqual(score,[0,0])
  ticks+=row.ticks
  console.log(JSON.stringify({...row,profile:Math.floor(seed%8/2),games:expected.games,slots}))
}
assert.equal(points,totals.points)
assert.equal(ticks,totals.ticks)
