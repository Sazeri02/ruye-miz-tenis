import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const server = await createServer({ optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom' })
try {
  const { HZ } = await server.ssrLoadModule('/src/contracts/index.ts')
  const { createModule, difficulties } = await server.ssrLoadModule('/src/design/index.ts')
  const session = createModule({ root: {} })
  const rows = {}
  const samples = readFileSync(process.argv[2], 'utf8').split(/^M /m).slice(1)
  assert.equal(samples.length, 72)
  for (const sample of samples) {
    const [header, ...contacts] = sample.trim().split('\n')
    const [near, far, seed, latency, spread, attack] = header.split(' ').map(Number)
    if (seed === 0 || !process.argv.includes('--rematch')) session.configure({ difficulty: difficulties[far] })
    const profile = session.read().opponent
    assert.equal(profile.reactionMs, 1000 * latency / HZ)
    assert.equal(profile.aimSpreadM, spread)
    assert.equal(profile.attackShare, attack)
    const row = rows[difficulties[near] + '/' + profile.skill] ??= {
      played: 0, points: 0, wins: 0, matchesWon: 0, higher: 0, lower: 0, reversed: 0,
    }
    assert.equal(row.played++, seed)
    let officialPoints = 0, officialWins = 0
    for (const line of contacts) {
      const [tick, kind, side, x, y, z, speed] = line.split(' ')
      session.event({ tick: +tick, kind, side: +side, position: { x: +x, y: +y, z: +z }, speed: +speed })
      if (kind === 'point') {
        officialPoints++
        officialWins += +side === 0
        assert.equal(session.read().match.suggestedDifficulty, null)
      }
      if (kind === 'match' && +side === 0) row.matchesWon++
    }
    const review = session.read().match
    assert.ok(review.complete)
    assert.deepEqual(review.fullMatch, { played: officialPoints, wins: officialWins })
    row.points += officialPoints
    row.wins += officialWins
    if (!review.suggestedDifficulty) continue
    const step = difficulties.indexOf(review.suggestedDifficulty) - far
    assert.equal(Math.abs(step), 1)
    if (step > 0) row.higher++
    else row.lower++
    if (step * (near - far) < 0) row.reversed++
  }
  console.table(rows)
  session.dispose()
} finally {
  await server.close()
}
