// Pipe the C++ fixture's stdout here after installing repository dependencies.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'

const rows = readFileSync(0, 'utf8').trim().split('\n')
const server = await createServer({ server: { middlewareMode: true, hmr: false, watch: null } })
try {
  const { createModule } = await server.ssrLoadModule('/src/tournament/index.ts')
  const { fixture } = await server.ssrLoadModule('/tests/tournament/fixture.ts')
  const draw = fixture(2)
  const module = createModule({})
  module.bind(draw, draw.next[0].id, 1)
  for (const row of rows) {
    const [tick, kind, side, phase, a, b, ga, gb] = row.split(' ')
    module.event({ tick: +tick, kind, side: +side }, {
      tick: +tick, phase, score: [+a, +b], games: [+ga, +gb],
    })
    assert.equal(module.error, null)
  }
  assert.equal(draw.champion?.id, 'p2')
  assert.deepEqual(draw.matches[0].games, [[10, 12], [12, 10], [10, 12]])
  console.log(rows.length, 'native events, bracket winner', draw.champion.id, draw.matches[0].games)
} finally {
  await server.close()
}
