// Optional integration check. Pipe the window.cpp TT_MATCH_EXPORT_CUTS
// output to this program in an app tree containing the broadcast module.
import assert from 'node:assert/strict'
import { text } from 'node:stream/consumers'
import { createServer } from 'vite'

const lines = (await text(process.stdin)).split('\n').filter(line => line.startsWith('cut '))
assert(lines.length > 0)
const vite = await createServer({
  server: { middlewareMode: true }, appType: 'custom',
  optimizeDeps: { noDiscovery: true, include: [] }
})
try {
  const { planReplay } = await vite.ssrLoadModule('/src/broadcast/replay.ts')
  for (const line of lines) {
    const [first, impact, last] = line.slice(4).split(' ').map(Number)
    const edit = planReplay(first, impact, last)
    assert(edit.start >= first && edit.end <= last)
    assert(Math.abs(edit.at(edit.impactTime).sourceTime - impact) < 1e-8)
    assert.equal(edit.at(edit.duration).done, true)
  }
  console.log(lines.length, 'verified replay contact edits')
} finally {
  await vite.close()
}
