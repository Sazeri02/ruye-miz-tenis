import assert from 'node:assert/strict'

export async function verifyCareer(page, native) {
  const careerLaunch = await page.evaluate(async () => {
    const { careerFor, drawSetup } = await import('/src/career/index.ts')
    const { Tournament, launchCareerDraw, tournamentModule } = await import('/src/tournament/index.ts')
    const root = document.getElementById('app')
    const career = careerFor(root)
    const invitation = window.session.tour.save()
    career.start({ name: 'Rin', style: 'attack', hand: 'left' })
    career.train('rest')
    career.train('rest')
    const { event, field, playerId } = drawSetup(career.state, Date.UTC(2027, 3, 1))
    const current = new Tournament(event, field)
    const broken = { ...window.menuActions, restart() { throw Error('Host reset rejected') } }
    const error = await launchCareerDraw(root, broken, career, { current, playerId }).catch(e => e.message)
    if (error !== 'Host reset rejected' || career.active || tournamentModule(root).activeMatchId) {
      throw Error('Career still bound after reset failure')
    }
    const original = await launchCareerDraw(root, window.menuActions, career, { current, playerId })
    career.leaveMatch()
    if (tournamentModule(root).activeMatchId) throw Error('Stale career binding')
    const stop = new AbortController()
    const match = await launchCareerDraw(root, window.menuActions, career, { current, playerId }, stop.signal)
    if (original.id !== match.id) throw Error('Career fixture changed')
    const armed = tournamentModule(root).activeMatchId
    const opponent = career.active.opponent
    stop.abort()
    if (document.querySelector('canvas').dataset.paused !== 'true') throw Error('Orphaned career court')
    return [!career.active && !tournamentModule(root).activeMatchId, match.id === armed, match.names[0],
      match.names[1] === opponent, current.results.length, window.session.tour.save() === invitation]
  })
  assert.deepEqual(careerLaunch, [true, true, 'Rin', true, 0, true])
  console.log('Career fixture and invitation isolation passed')
  if (!native) return

  const expected = await page.evaluate(async () => {
    const { careerFor, drawSetup } = await import('/src/career/index.ts')
    const { Tournament, launchCareerDraw, tournamentModule } = await import('/src/tournament/index.ts')
    const root = document.getElementById('app')
    const career = careerFor(root)
    const { event, field, playerId } = drawSetup(career.state, Date.UTC(2027, 3, 1))
    const current = new Tournament(event, field)
    if (window.variation) {
      const { createModule } = await import('/src/ai/index.ts')
      const { default: init } = await import('/wasm/studio.mjs')
      const ai = createModule({})
      ai.bind(await init(), 0, 'elite', 0)
      window.localOpponent = ai
    }
    const match = await launchCareerDraw(root, window.menuActions, career, { current, playerId })
    const result = window.finishFixture()
    const observer = tournamentModule(root)
    if (!result || observer.error || observer.notificationError || career.active || observer.activeMatchId) {
      throw Error('Career fixture did not settle cleanly')
    }
    const row = current.matches.find(m => m.id === match.id)
    const score = career.state.results.at(-1)
    const card = row.players[0].id === playerId ? row.games : row.games.map(([a, b]) => [b, a])
    if (row.winner.id !== match.ids[result.side] || score.opponent !== match.names[1] ||
        JSON.stringify(score.card) !== JSON.stringify(card) ||
        JSON.stringify(score.games) !== JSON.stringify(result.games)) throw Error('Career card mismatch')
    return {
      career: career.backup(), draw: result.side === 0 ? current.save() : null,
      invitation: window.session.tour.save(), games: score.games,
    }
  })
  await page.reload()
  await page.waitForFunction(() => !!window.menuActions)
  const restored = await page.evaluate(async () => {
    const { careerFor } = await import('/src/career/index.ts')
    const { Tournament, openTournament } = await import('/src/tournament/index.ts')
    const root = document.getElementById('app')
    const career = careerFor(root)
    window.session = openTournament(root, window.menuActions)
    return {
      career: career.backup(), draw: career.restoreDraw(Tournament.load)?.save() ?? null,
      invitation: window.session.tour.save(), games: career.state.results.at(-1).games,
    }
  })
  assert.deepEqual(restored, expected)
  console.log('Native career journal and invitation recovered', restored.games)
}
