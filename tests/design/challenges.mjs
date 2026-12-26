// Replay complete match sequences through the public design session. CPU
// policies play to win the match, so this measures incidental target hits.
import { createServer } from 'vite'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const server = await createServer({
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom',
})
try {
  const { createModule, difficulties, drills } = await server.ssrLoadModule('/src/design/index.ts')
  const traces = readFileSync(process.argv[2], 'utf8').split(/^M /m).slice(1)
  assert.equal(traces.length, 72)
  const rows = {}
  for (const fixture of traces) {
    const [head, ...events] = fixture.trim().split('\n')
    const [near, far, seed] = head.split(' ').map(Number)
    const cohort = seed < 4 ? 'early' : 'later'
    const difficulty = difficulties[far]
    for (const drill of drills) {
      const game = createModule({ root: {} })
      const row = rows[cohort + '/' + drill] ??= {
        blocks: 0, hits: 0, passes: 0, records: 0, repeats: 0, mastered: 0, offered: 0, reached: 0, straight: 0, redirectedPrompts: 0,
      }
      game.configure({ difficulty }, drill)
      let blocks = 0
      let best = -1
      for (const line of events) {
        const [tick, kind, side, x, y, z, speed] = line.split(' ')
        game.event({ tick: +tick, kind, side: +side, position: { x: +x, y: +y, z: +z }, speed: +speed })
        if (kind !== 'point') continue
        const { practice, progress, review } = game.read()
        if (!practice.complete) {
          const progress = game.coaching()?.progress
          if (progress && practice.milestone) {
            const max = practice.hits + 10 - practice.results.length
            if (max < practice.milestone.goal) {
              assert.equal(practice.milestone.reachable, false)
              assert.ok(progress.includes('left'))
              row.redirectedPrompts++
            }
            if (!practice.canPass) assert.doesNotMatch(progress, /Pass at|Full goal/)
          }
          continue
        }
        assert.equal(practice.canPass, practice.passed)
        const card = progress.find(c => c.drill === drill)
        const { hits, passed } = practice
        if (blocks) {
          row.repeats++
          if (hits > best) row.records++
        }
        best = Math.max(hits, best)
        assert.equal(card.best, best)
        assert.equal(card.blocks, ++blocks)
        assert.ok(review)
        assert.equal(hits + Object.values(review.errors).reduce((sum, n) => sum + n, 0), 10)
        if (practice.milestone) {
          row.offered++
          row.reached += +practice.milestone.reached
          if (practice.milestone.reached && practice.corners?.redirected === 0) row.straight++
          assert.ok(practice.milestone.goal < practice.goal)
        }
        row.hits += hits
        row.passes += +passed
        row.blocks++
        row.mastered += +review.masteredNow
        game.configure({ difficulty }, drill)
      }
      assert.ok(blocks > 0, 'No complete block at ' + [near, far, seed, drill].join('/'))
      game.dispose()
    }
  }
  console.table(rows)
  for (const row of Object.values(rows)) assert.equal(row.straight, 0)
} finally {
  await server.close()
}
