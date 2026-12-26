// Serve once with no follow-up input. Opposite aim commands share all
// other inputs and the seed, but need not generate mirrored trajectories.
import assert from 'node:assert/strict'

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
