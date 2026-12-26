// Third-ball calibration. Replay each serving choice with identical opponents.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import init from '../../public/wasm/studio.mjs'

const server = await createServer({
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom',
})
try {
  const { HZ } = await server.ssrLoadModule('/src/contracts/index.ts')
  const { decode } = await server.ssrLoadModule('/src/app/engine.ts')
  const { createModule } = await server.ssrLoadModule('/src/design/index.ts')
  const { PlayerInput, keyboardLayout, commandFor } = await server.ssrLoadModule('/src/controls/index.ts')
  const game = await init()
  const coach = createModule({ root: {} })
  const keyboard = new PlayerInput()
  const idle = commandFor(keyboard.sample(0), { phase: 'rally', server: 0 })
  function shot(code, keys, hold, phase) {
    const player = new PlayerInput()
    for (const key of [...keys, code]) player.button('keyboard', key, keyboardLayout[key], true, 0)
    player.button('keyboard', code, keyboardLayout[code], false, hold)
    const c = commandFor(player.sample(hold), { phase, server: 0 })
    assert.ok(phase === 'ready' ? c.serve : c.swing)
    return c
  }

  function run(seed, serve, stroke, delay, gesture) {
    const input = gesture && new PlayerInput()
    let held = false
    coach.configure({}, 'depth')
    game._tt_reset(seed)
    let due = Infinity
    let receiverStroke = false
    let contactTick = null
    let replyTick = null
    let net = false, own = false
    for (let tick = 1; tick <= 1400; tick++) {
      let command = tick === 1 ? serve : tick === due ? stroke : idle
      if (input && tick <= due) {
        const release = due * 1000 / HZ
        const time = tick * 1000 / HZ
        const start = release - gesture.hold
        if (!held && time >= start) {
          for (const code of [...gesture.aim, 'KeyU']) {
            input.button('keyboard', code, keyboardLayout[code], true, start)
          }
          held = true
        }
        if (held) {
          if (tick === due) input.button('keyboard', 'KeyU', 'block', false, release)
          command = commandFor(input.sample(time), { phase: 'rally', server: 0 })
          if (tick === due) {
            assert.ok(command.swing)
            assert.equal(command.aimZ, stroke.aimZ)
            assert.ok(Math.abs(command.power - stroke.power) < 1e-9)
          }
        }
      }
      const { moveX, moveZ, aimX, aimZ, power, spin, swing, serve: serving } = command
      const ptr = game._tt_step(moveX, moveZ, aimX, aimZ, power, spin, +swing, +serving)
      const { state, events } = decode(game.HEAPF64, ptr)
      assert.equal(state.tick, tick, 'Nonconsecutive tick on seed ' + seed)
      for (const event of events) {
        coach.event(event, state)
        if (event.kind === 'paddle' && event.side === 1) {
          receiverStroke = true
          replyTick ??= tick
        }
        if (event.kind === 'paddle' && event.side === 0 && receiverStroke) contactTick ??= tick
        if (event.kind === 'table' && event.position.z > 0 && receiverStroke && due === Infinity) due = tick + delay
        if (contactTick && event.kind === 'net') net = true
        if (contactTick && event.kind === 'table' && event.position.z > 0) own = true
        if (event.kind === 'let') return { result: 'let' }
      }
      if (!events.length) continue
      const { results, lastOpportunity, lastReceive, bounceToContactMs } = coach.read().practice
      if (results.length) return {
        result: results[0], opportunity: lastOpportunity, lastReceive, bounceToContactMs,
        detail: results[0] === 'fault' ? net ? 'net' : own ? 'own' : 'other' : null,
        before: contactTick !== null && contactTick < due,
        afterBounce: contactTick !== null ? contactTick - (due - delay) : null,
        afterReply: contactTick !== null ? contactTick - replyTick : null,
      }
      if (state.phase === 'point') return { result: 'noFeed' }
    }
    throw Error('Third ball unresolved on seed ' + seed)
  }

  const rows = []
  const responses = {}
  for (const [name, keys] of [['short', ['ArrowDown']], ['neutral', []], ['deepCut', ['ArrowUp', 'KeyQ']]]) {
    const gaps = responses[name] = { own: 0, net: 0, other: 0, early: 0, afterBounce: [], afterReply: [] }
    const serve = shot('Space', keys, 0, 'ready')
    for (const code of ['KeyU', 'KeyL', 'KeyJ', 'KeyK', 'KeyI']) {
      const stroke = shot(code, [], 60, 'rally')
      const row = { name, stroke: keyboardLayout[code], miss: 0, fault: 0, outside: 0, target: 0, let: 0, noFeed: 0 }
      for (const delay of [15, 25, 35, 45]) {
        for (let i = 0; i < 16; i++) {
          const t = run(i * 2, serve, stroke, delay)
          row[t.result]++
          if (t.detail) gaps[t.detail]++
          if (t.before) gaps.early++
          if (Number.isFinite(t.afterBounce)) gaps.afterBounce.push(t.afterBounce)
          if (Number.isFinite(t.afterReply)) gaps.afterReply.push(t.afterReply)
        }
      }
      assert.equal(row.miss + row.fault + row.outside + row.target + row.let + row.noFeed, 64)
      rows.push(row)
    }
  }
  console.table(rows)
  const range = a => a.length ? [Math.min(...a), Math.max(...a)] : null
  for (const [name, { early, afterBounce, afterReply, ...faults }] of Object.entries(responses)) {
    console.info({ name, early, faults, contacts: afterBounce.length, bounceTicks: range(afterBounce), replyTicks: range(afterReply) })
  }
  console.info('Offsets in ms', [15, 25, 35, 45].map(ticks => Math.round(ticks * 1000 / HZ)))
  if (process.argv.includes('--search')) {
    const serve = shot('Space', ['ArrowDown'], 0, 'ready')
    const tests = []
    for (const code of ['KeyU', 'KeyL', 'KeyJ', 'KeyK', 'KeyI']) {
      for (const aim of [[], ['ArrowUp'], ['ArrowDown']]) {
        for (const hold of [0, 120, 300]) {
          const stroke = shot(code, aim, hold, 'rally')
          for (const delay of [1, 5, 10, 15, 20, 30, 40, 50]) {
            let landed = 0, fed = 0
            for (let i = 0; i < 8; i++) {
              const t = run(i * 2, serve, stroke, delay)
              if (t.result === 'noFeed' || t.result === 'let') continue
              fed++
              if (t.result === 'target' || t.result === 'outside') landed++
            }
            tests.push({ code, aim, hold, delay, landed, fed })
          }
        }
      }
    }
    tests.sort((a, b) => b.landed - a.landed)
    console.table(tests.slice(0, 8))
    if (tests[0].landed === 0) {
      console.info('No successful calibration command. No candidate selected.')
    } else {
      const winner = tests[0]
      const stroke = shot(winner.code, winner.aim, winner.hold, 'rally')
      let fed = 0, landed = 0, baseline = 0
      for (let i = 8; i < 88; i++) {
        const t = run(i * 2, serve, stroke, winner.delay)
        const control = run(i * 2, serve, shot('KeyU', [], 60, 'rally'), 35)
        if (t.result === 'noFeed' || t.result === 'let') continue
        fed++
        if (t.result === 'target' || t.result === 'outside') landed++
        if (control.result === 'target' || control.result === 'outside') baseline++
      }
      console.info({ fed, landed, baseline })
    }
  }
  if (process.argv.includes('--paired')) {
    // These start after the sweep's 8 calibration and 80 evaluation seeds.
    const trials = []
    const serve = shot('Space', ['ArrowDown'], 0, 'ready')
    for (const aim of [[], ['ArrowUp']]) {
      for (const hold of [60, 120]) {
        for (const delay of [30, 35]) {
          const stroke = shot('KeyU', aim, hold, 'rally')
          const counts = { aim: aim[0] ?? 'flat', hold, delay, fed: 0, landed: 0, early: 0 }
          for (let i = 88; i < 168; i++) {
            const t = run(i * 2, serve, stroke, delay, { aim, hold })
            if (t.result === 'noFeed' || t.result === 'let') continue
            counts.fed++
            if (t.before) counts.early++
            if (t.result === 'target' || t.result === 'outside') counts.landed++
          }
          trials.push(counts)
        }
      }
    }
    console.table(trials)
    assert.ok(trials.every(row => row.fed === trials[0].fed), 'Gestures affected the feed selection')
  }
  if (process.argv.includes('--tactics')) {
    const summary = {}
    const samples = []
    let groups = 0, disagree = 0
    for (const charge of [0, 120, 240, 360]) {
      const serve = shot('Space', [], charge, 'ready')
      for (let i = 0; i < 16; i++) {
        for (const delay of [10, 20, 30, 40, 50]) {
          const views = new Set()
          for (const code of ['KeyU', 'KeyL', 'KeyJ', 'KeyK', 'KeyI']) {
            for (const hold of [60, 240]) {
              const strike = shot(code, [], hold, 'rally')
              const t = run(i * 2, serve, strike, delay)
              if (!t.opportunity) continue
              const { recommended } = t.opportunity
              views.add(recommended)
              samples.push({ charge, seed: i * 2, delay, code, hold, ...t.opportunity, ...t.lastReceive,
                gapMs: t.bounceToContactMs, result: t.result })
              const label = recommended + '/' + keyboardLayout[code]
              const row = summary[label] ??= { contacts: 0, landed: 0, deep: 0, net: 0 }
              row.contacts++
              if (t.result === 'target' || t.result === 'outside') row.landed++
              if (t.result === 'target') row.deep++
              if (t.detail === 'net') row.net++
            }
          }
          if (views.size) groups++
          if (views.size > 1) disagree++
        }
      }
    }
    console.table(summary)
    if (process.argv.includes('--samples')) {
      const { mkdirSync, writeFileSync } = await import('node:fs')
      mkdirSync('build/design', { recursive: true })
      writeFileSync('build/design/tactics.json', JSON.stringify(samples))
    }
    console.info({ groups, disagree })
  }
  coach.dispose()
} finally {
  await server.close()
}
