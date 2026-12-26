import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'

// Run offline against the native.cpp trace. Only the first playable return is sampled.
const server = await createServer({ optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
try {
  const { HZ } = await server.ssrLoadModule('/src/contracts/index.ts')
  const { createModule, createPractice } = await server.ssrLoadModule('/src/design/index.ts')
  const session = createModule({ root: {} })
  const files = process.argv.slice(2)
  assert.ok(files.length, 'Supply at least one native trace file')
  for (const file of files) {
    const traces = readFileSync(file, 'utf8').split(/^R /m).slice(1)
    assert.equal(traces.length, 6435)
    const rows = {}
    const intervals = []
    for (const trace of traces) {
      const [, ...lines] = trace.trim().split('\n')
      const events = lines.map(line => {
        const [tick, kind, side, x, y, z, speed] = line.split(' ')
        return { tick: +tick, kind, side: +side, position: { x: +x, y: +y, z: +z }, speed: +speed }
      })
      // Sample only the first pair after the opponent's reply. Ignore toss
      // preparation and the opening service stroke.
      const far = events.find(event => event.kind === 'paddle' && event.side === 1)
      const near = far && events.find(event => event.kind === 'paddle' && event.side === 0 && event.tick > far.tick)
      if (near) intervals.push((near.tick - far.tick) / HZ)
      for (const [drill, handedness = 'right'] of [
        ['depth'], ['touch'], ['switch', 'right'], ['switch', 'left'],
      ]) {
        if (drill === 'touch') {
          const precision = createPractice('touch', handedness, 'confirm')
          for (const event of events) precision.observe(event)
          const outcome = precision.read().results[0] ?? 'pending'
          const counts = rows['touch-confirm'] ??= { target: 0, outside: 0, fault: 0, miss: 0, pending: 0 }
          counts[outcome]++
        }
        session.configure({ handedness }, drill)
        for (const event of events) session.event(event)
        const result = session.read().practice.results[0] ?? 'pending'
        const key = drill + '-' + handedness
        const row = rows[key] ??= { target: 0, outside: 0, fault: 0, miss: 0, pending: 0 }
        row[result]++
      }
    }
    console.info(file)
    console.table(rows)
    intervals.sort((a, b) => a - b)
    console.info({
      contacts: intervals.length, minSeconds: intervals[0], maxSeconds: intervals.at(-1),
      medianSeconds: intervals[Math.floor(intervals.length / 2)],
      insideSample: intervals.filter(t => t >= 0.4 && t <= 0.7).length,
    })
    const landed = row => row.target + row.outside
    for (const row of Object.values(rows)) {
      assert.equal(landed(row), landed(rows['depth-right']))
      assert.equal(Object.values(row).reduce((a,b) => a + b), traces.length)
    }
  }
  session.dispose()
} finally {
  await server.close()
}
