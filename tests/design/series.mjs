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
  const extended = process.argv.includes('--extended')
  const rematch = process.argv.includes('--rematch')
  const panels = extended ? 4 : 1
  const groups = {}
  assert.equal(samples.length, 72 * panels)
  let lastStep = false
  for (const sample of samples) {
    const [header, ...contacts] = sample.trim().split('\n')
    const [near, far, seed, latency, spread, attack] = header.split(' ').map(Number)
    // Keep eight matches per series so that additional seeds do not
    // inherit evidence or the last suggestion from the previous panel.
    if (seed % 8 === 0 || !rematch) {
      session.configure({ difficulty: difficulties[far] })
      lastStep = false
    }
    const profile = session.read().opponent
    assert.equal(profile.reactionMs, 1000 * latency / HZ)
    assert.equal(profile.aimSpreadM, spread)
    assert.equal(profile.attackShare, attack)
    const row = rows[difficulties[near] + '/' + profile.skill] ??= {
      played: 0, points: 0, wins: 0, matchesWon: 0, higher: 0, lower: 0, reversed: 0,
    }
    assert.equal(row.played++, seed)
    const group = groups[(near === far ? 'equal' : 'unequal') + '/' + (seed % 2 ? 'receive' : 'serve')] ??= {
      matches: 0, points: 0, wins: 0, prompts: 0, reversed: 0,
    }
    let officialPoints = 0, officialWins = 0, winner = null, starter = null
    for (const line of contacts) {
      const [tick, kind, side, x, y, z, speed] = line.split(' ')
      session.event({ tick: +tick, kind, side: +side, position: { x: +x, y: +y, z: +z }, speed: +speed })
      if (kind === 'serve' && starter === null) starter = +side
      if (kind === 'point') {
        officialPoints++
        officialWins += +side === 0
        assert.equal(session.read().match.suggestedDifficulty, null)
      }
      if (kind === 'match') {
        winner = +side
        if (winner === 0) row.matchesWon++
      }
    }
    const review = session.read().match
    assert.ok(review.complete)
    assert.deepEqual(review.fullMatch, { played: officialPoints, wins: officialWins })
    row.points += officialPoints
    row.wins += officialWins
    assert.equal(starter, seed % 2)
    group.matches++
    group.points += officialPoints
    group.wins += officialWins
    assert.equal(!!review.difficultyReview, !!review.suggestedDifficulty)
    if (!review.suggestedDifficulty) {
      lastStep = false
      continue
    }
    assert.equal(lastStep, false, 'Consecutive prompts')
    lastStep = true
    group.prompts++
    if (review.difficultyReview.basis === 'points') {
      assert.equal(review.difficultyReview.played, review.difficultySample.played)
      assert.equal(review.difficultyReview.wins, review.difficultySample.wins)
    }
    const step = difficulties.indexOf(review.suggestedDifficulty) - far
    assert.equal(Math.abs(step), 1)
    assert.equal(winner, step > 0 ? 0 : 1)
    assert.ok(step * (2 * officialWins - officialPoints) > 0)
    if (step > 0) row.higher++
    else row.lower++
    if (step * (near - far) < 0) {
      row.reversed++
      group.reversed++
    }
  }
  console.table(rows)
  if (extended) console.table(groups)
  session.dispose()
} finally {
  await server.close()
}
