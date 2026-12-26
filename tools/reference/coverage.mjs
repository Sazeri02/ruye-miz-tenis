// Inspect the submitted frames on either side of every measured contact.
import assert from 'node:assert/strict'

export function coverage(frames, fit) {
  const ticks = frames.map(row => row.tick)
  assert.ok(ticks.every((t,i) => Number.isSafeInteger(t) && t >= 0 && (!i || t >= ticks[i-1])))
  const unique = [...new Set(ticks)]
  return fit.ticks.map((hit,i) => {
    const idx = unique.findIndex(t => t >= hit)
    assert.ok(idx > 0, 'Contact not bracketed by presentation samples')
    const before = unique[idx-1], after = unique[idx]
    const first = frames.find(row => row.tick === after)
    const side = (fit.first_side + i) % 2
    const [a,b] = first.players
    const left = a.right < b.left ? 0 : b.right < a.left ? 1 : null
    return { hit, before, after, side, waitTicks:after-hit,
      screen:left === null ? null : left === side ? 'left' : 'right' }
  })
}

export function due(captures,tick,origin,fit) {
  return [0,60,74].map(i => ({name:'sample-'+i+'.png',target:Math.round(origin+i*240/25)}))
    .concat(fit.ticks.map((target,i) => ({name:'hit-'+(i+1)+'.png',target})))
    .filter(item=>item.target <= tick && !captures.some(c=>c.name === item.name))
}
