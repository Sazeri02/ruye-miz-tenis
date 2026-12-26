// Integrated first-return calibration. The final seeds never participate in selection.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import init from '../../public/wasm/studio.mjs'

const server = await createServer({
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom',
})
try {
  const { decode } = await server.ssrLoadModule('/src/app/engine.ts')
  const { HZ } = await server.ssrLoadModule('/src/contracts/index.ts')
  const { createModule, practiceTarget, insideTarget } = await server.ssrLoadModule('/src/design/index.ts')
  const { createReturnObserver } = await server.ssrLoadModule('/src/design/return.ts')
  const { keyboardLayout, PlayerInput, commandFor } = await server.ssrLoadModule('/src/controls/index.ts')
  const game = await init()
  const session = createModule({ root: {} })
  const rally = { phase: 'rally', server: 1 }
  const idle = commandFor(new PlayerInput().sample(0), rally)
  const zones = {
    depth: practiceTarget('depth', 0, 'right'),
    touch: practiceTarget('touch', 0, 'right'),
    precision: practiceTarget('touch', 0, 'right', 'confirm'),
    left: practiceTarget('switch', 0, 'left'),
    right: practiceTarget('switch', 0, 'right'),
  }

  const defaultHold = Math.round(0.06 * HZ)
  function receive(seed, option) {
    let { key, aim, depth, offset, hold = defaultHold } = option
    let approach
    const player = new PlayerInput()
    const observer = createReturnObserver()
    session.configure({}, 'touch')
    game._tt_reset(seed)
    let bounce = null, sample, due = Infinity
    const trace = []
    for (let tick = 1; tick <= 900; tick++) {
      const time = tick * 1000 / HZ
      if (tick === due - hold) {
        for (const code of [key, aim, depth]) {
          if (code) player.button('keyboard', code, keyboardLayout[code], true, time)
        }
      }
      if (tick === due) player.button('keyboard', key, keyboardLayout[key], false, time)
      const c = tick >= due - hold ? commandFor(player.sample(time), rally) : idle
      const ptr = game._tt_step(c.moveX, c.moveZ, c.aimX, c.aimZ, c.power, c.spin, +c.swing, +c.serve)
      const { state, events } = decode(game.HEAPF64, ptr)
      for (const event of events) {
        session.event(event, state)
        trace.push(event)
        if (event.kind === 'table' && event.position.z < 0 && !approach) {
          approach = event.position.x < 0 ? 'left' : 'right'
          if (option[approach]) ({ key, aim, depth, offset, hold = defaultHold } = option[approach])
        }
        if (event.kind === 'table' && event.position.z > 0 && !bounce) {
          bounce = event.position
          sample = state
          due = tick + offset
        }
        const result = observer.observe(event, state)
        if (!result) continue
        const hits = Object.fromEntries(Object.entries(zones).map(([name, zone]) => [
          name, result.kind === 'landed' && insideTarget(zone, result.x, result.z),
        ]))
        const { results, bounceToContactMs } = session.read().practice
        const score = results[0]
        const near = trace.find(e => e.kind === 'paddle' && e.side === 0)
        const bounced = trace.find(e => e.kind === 'table' && e.position.z > 0)
        const gap = near && bounced ? near.tick - bounced.tick : 0
        assert.equal(bounceToContactMs, gap > 0 ? gap * 1000 / HZ : null)
        assert.equal(score === 'target', hits.touch)
        return { bounce, approach, score, hits, trace, bounceToContactMs, sample }
      }
      if (state.phase === 'point') break
    }
    return null
  }

  const options = []
  for (const key of ['KeyU', 'KeyL', 'KeyJ', 'KeyK', 'KeyI']) {
    for (const aim of ['ArrowLeft', null, 'ArrowRight']) {
      for (const depth of ['ArrowDown', null, 'ArrowUp']) {
        for (let offset = 10; offset <= 55; offset += 5) {
          for (const hold of [8, defaultHold]) {
            if (hold < offset) options.push({ key, aim, depth, offset, hold })
          }
        }
      }
    }
  }
  const candidates = options.map(option => ({
    option, results: Array.from({ length: 16 }, (_, i) => receive(i * 2 + 1, option)),
  }))
  const training = candidates.filter(row => row.option.hold === defaultHold)
  const outcomes = { miss: 0, fault: 0, outside: 0, target: 0, pending: 0 }
  for (const { results } of training) for (const result of results) outcomes[result?.score ?? 'pending']++
  console.info(outcomes)
  const comparison = []
  for (const goal of Object.keys(zones)) {
    const count = results => results.filter(r => r?.hits[goal]).length
    const best = training.reduce((a, b) => count(a.results) >= count(b.results) ? a : b)
    const heldOut = Array.from({ length: 80 }, (_, i) => receive(i * 2 + 33, best.option))
    comparison.push({ goal, ...best.option, calibration16: count(best.results), heldOut80: count(heldOut),
      pending: heldOut.filter(r => !r).length })
  }
  console.table(comparison)
  // Replay ten distinct first receives in order. Preserve all physical event
  // positions and relative times, offset only the reset clocks for one block.
  function switchBlock(trials, handedness) {
    session.configure({ handedness }, 'switch')
    let base = 0
    for (const trial of trials) {
      for (const event of trial.trace) session.event({ ...event, tick: event.tick + base })
      base += trial.trace.at(-1).tick + 1
    }
    return session.read().practice
  }
  // A 16-serve screen provides too few feeds from each side to rank tied
  // strokes. Recheck the leading candidates on another 48 CPU serves.
  const sides = ['left', 'right']
  const scored = (goal, approach) => row =>
    row.results.filter(r => r?.approach === approach && r.hits[goal]).length
  const shortlist = new Set()
  for (const goal of sides) {
    for (const approach of sides) {
      const count = scored(goal, approach)
      const ranked = candidates.slice().sort((a, b) => count(b) - count(a))
      for (const row of ranked.slice(0, 12)) shortlist.add(row)
    }
  }
  const refined = Array.from(shortlist, ({ option, results }) => ({
    option, results: results.concat(Array.from({ length: 48 }, (_, i) => receive(1001 + i * 2, option))),
  }))
  const switchTrials = policy => Array.from({ length: 320 }, (_, i) => receive(i * 2 + 3001, policy))
  const optionsForSwitch = { key: 'KeyU', aim: null, depth: 'ArrowDown', offset: 15 }
  const passive = switchTrials(optionsForSwitch)
  assert.ok(passive.every(Boolean))
  for (const hand of ['left', 'right']) {
    let passed = 0, consecutive = 0
    for (let i = 0; i + 20 <= passive.length; i++) {
      const first = switchBlock(passive.slice(i, i + 10), hand)
      const second = switchBlock(passive.slice(i + 10, i + 20), hand)
      if (first.passed) passed++
      if (first.passed && second.passed) consecutive++
    }
    console.info({ hand, windows: passive.length - 19, passed, consecutive })
    assert.equal(consecutive, 0, 'A fixed block can still earn switch mastery')
  }
  // Read only the server-side bounce to select a pre-calibrated command.
  // No future contact, seed, outcome or receiver bounce is a policy input.
  const dynamic = {}
  for (const goal of ['left', 'right']) {
    const policy = {}
    for (const approach of ['left', 'right']) {
      const count = scored(goal, approach)
      policy[approach] = refined.reduce((a, b) => count(a) >= count(b) ? a : b).option
    }
    console.info({ goal, policy })
    dynamic[goal] = switchTrials(policy)
  }
  for (const hand of ['left', 'right']) {
    let passed = 0, consecutive = 0
    const other = hand === 'left' ? 'right' : 'left'
    for (let i = 0; i <= 300; i++) {
      const trials = Array.from({ length: 20 }, (_, j) => dynamic[j % 2 ? other : hand][i + j])
      assert.ok(trials.every(Boolean))
      const first = switchBlock(trials.slice(0, 10), hand)
      const second = switchBlock(trials.slice(10), hand)
      if (first.passed) passed++
      if (first.passed && second.passed) consecutive++
    }
    console.info({ adaptive: hand, windows: 301, passed, consecutive })
    assert.ok(consecutive >= 15, 'Selected controls rarely meet the switch criterion')
  }
  if (process.argv.includes('--timing')) {
    const timing = []
    for (const { goal, key, aim, depth, offset } of comparison.slice(0, 3)) {
      for (const delay of [0, 2, 4, 6, 8, 12]) {
        const tests = Array.from({ length: 80 }, (_, i) => receive(i * 2 + 33,
          { key, aim, depth, offset: offset + delay }))
        const hits = tests.filter(r => r?.hits[goal])
        const measured = hits.map(r => r.bounceToContactMs).filter(ms => ms !== null)
        timing.push({
          goal, delayMs: Math.round(delay * 1000 / HZ), hits: hits.length,
          measured: measured.length, earliestMs: measured.length ? Math.round(Math.min(...measured)) : null,
          latestMs: measured.length ? Math.round(Math.max(...measured)) : null,
        })
      }
    }
    console.table(timing)

    // Compare ten-ball blocks of normal, delayed and alternating releases.
    // Hold the feed sequence fixed. Do not select feeds by success.
    const taps = [35, 43].map(offset => Array.from({ length: 320 }, (_, i) =>
      receive(i * 2 + 33, { key: 'KeyU', aim: null, depth: 'ArrowDown', offset })))
    for (const mode of ['normal', 'delayed', 'alternating']) {
      const counts = { mode, blocks: 0, earlier: 0, later: 0 }
      for (let start = 0; start <= 310; start++) {
        const coach = createModule({ root: {} })
        coach.configure({}, 'touch')
        let terminal = false
        for (let j = 0; j < 10; j++) {
          const delayed = mode === 'delayed' || (mode === 'alternating' && j % 2 === 1)
          const { trace, sample } = taps[Number(delayed)][start + j]
          terminal = trace.at(-1).kind === 'point'
          const base = j * 1000
          for (const event of trace) coach.event({ ...event, tick: event.tick + base },
            event.tick === sample.tick ? { ...sample, tick: sample.tick + base } : undefined)
        }
        const block = coach.read().practice
        assert.ok(block.complete)
        counts.blocks++
        if (block.timing) {
          counts[block.timing.direction]++
          if (terminal) assert.equal(coach.coaching()?.text, coach.read().review.cue)
          else assert.equal(coach.coaching(), null)
          if (coach.read().review.errors.fault >= 6) {
            assert.equal(coach.read().review.cue, block.timing.cue)
          }
        }
        coach.dispose()
      }
      console.info(counts)
      assert.equal(counts.earlier, 0, 'Reversed cue on a later-release comparison')
      if (mode === 'alternating') assert.ok(counts.later > 0, 'A delayed stroke was never detected')
      else assert.equal(counts.later, 0, 'A constant stroke produced a timing cue')
    }
  }
  session.dispose()
} finally {
  await server.close()
}
