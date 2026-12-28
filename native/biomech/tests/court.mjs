// Optional integrated check after npm run wasm. Observe the real player
// and paddle after the app's frame hooks. No pose or input substitution.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'

const scenario = process.argv[2] ?? 'movement'
assert.ok(['movement', 'cuts', 'late', 'short', 'low', 'cross', 'serve', 'return', 'lunge'].includes(scenario))

const startTick = { serve: 110, return: 370, lunge: 330 }[scenario] ?? 400

function observe(modules, scene, scenario, startTick) {
  const rig = modules.find(m => m.rigs)?.rigs[0]
  const avatar = scene.getObjectByName('athlete-0')
  const paddle = scene.getObjectByName('Match paddle 0')
  const world = name => avatar.getObjectByName(name).getWorldPosition(paddle.position.clone())
  const jersey = avatar.getObjectByName('jersey')
  // Transform skinned vertices to blade space. An empty result is only
  // evidence for these vertices, not a full triangle intersection test.
  function countInside() {
    scene.updateMatrixWorld(true)
    const local = paddle.matrixWorld.clone().invert().multiply(jersey.matrixWorld)
    const point = paddle.position.clone()
    let count = 0
    for (let i = 0; i < jersey.geometry.attributes.position.count; ++i) {
      jersey.getVertexPosition(i, point).applyMatrix4(local)
      if (Math.abs(point.z) < .006 && (point.x / .075) ** 2 + (point.y / .079) ** 2 <= 1) ++count
    }
    return count
  }

  window.contacts = []
  window.playerSamples = []
  modules.push({
    event(event) {
      window.contacts.push({ tick: event.tick, kind: event.kind, side: event.side })
    },
    input(command, state) {
      if (command.swing) window.contacts.push({ tick: state.tick + 1, kind: 'drive' })
    },
    frame(state) {
      const grip = paddle.localToWorld(paddle.position.clone().set(0, -.13, 0))
      window.playerSamples.push({
        tick: state.tick,
        blade: paddle.position.toArray(),
        inside: scenario === 'movement' || scenario === 'cuts' || state.tick < startTick
          ? 0 : countInside(),
        root: avatar.position.toArray(),
        hip: world('hips').toArray(),
        hand: world('rightHand').toArray(),
        grip: world('rightHand').distanceTo(grip),
        feet: ['left', 'right'].map(side => ({
          position: world(side + 'Foot').toArray(),
          swinging: rig.feet[side].swing,
          anchor: rig.feet[side].anchor.toArray(),
        })),
      })
    },
  })
}

function planted(samples) {
  const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]))
  const ankleHeight = samples[0].feet.map(foot => foot.position[1])
  let slip = 0, horizontal = 0, pairs = 0, high = 0
  for (const [index, frame] of samples.entries()) {
    if (frame.feet.every((foot, i) => foot.position[1] > ankleHeight[i] + .01)) ++high
    if (!index) continue
    const previous = samples[index - 1]
    if (previous.tick === frame.tick) continue
    frame.feet.forEach((foot, i) => {
      const before = previous.feet[i]
      if (foot.swinging || before.swinging || distance(foot.anchor, before.anchor) > 1e-6) return
      ++pairs
      horizontal = Math.max(horizontal, Math.hypot(
        foot.position[0] - before.position[0], foot.position[2] - before.position[2]))
      slip = Math.max(slip, distance(foot.position, before.position))
    })
  }
  return { slip, horizontal, pairs, high }
}

function inspect(samples) {
  const { slip, pairs, high } = planted(samples)
  const grip = Math.max(...samples.map(f => f.grip))
  const nearest = Math.min(...samples.map(f => f.root[2]))
  const last = samples.at(-1)
  console.log({
    samples: samples.length, tick: last.tick, nearest, finalDepth: last.root[2],
    gripMm: grip * 1000, plantedPairs: pairs, slipMm: slip * 1000, bothAbove10mm: high,
  })
  assert.ok(last.tick >= 710 && nearest < 1.2 && last.root[2] - nearest > .3)
  assert.ok(grip < .002 && pairs >= 20 && slip < .001)
}

// Observe the posed player after three changes of direction. Use a
// window for each extremum since presentation can skip simulation ticks.
function inspectCuts(samples) {
  const { horizontal, pairs } = planted(samples)
  const grip = Math.max(...samples.map(f => f.grip))
  const turn = (start, end, direction) => samples
    .filter(f => f.tick >= start && f.tick <= end)
    .reduce((a, b) => direction * (b.root[0] - a.root[0]) > 0 ? b : a)
  const turns = [turn(52, 150, 1), turn(163, 255, -1), turn(264, 326, 1)]
  const [first, second, third] = turns.map(f => f.root[0])
  const last = samples.at(-1)
  console.log({
    turns: turns.map(f => ({ tick: f.tick, x: f.root[0] })),
    finalX: last.root[0], plantedPairs: pairs, slipMm: horizontal * 1000, gripMm: grip * 1000,
  })
  assert.ok(first > .35 && second < -.22 && third - second > .25)
  assert.ok(last.tick >= 440 && third - last.root[0] > .05)
  assert.ok(samples.filter(f => f.tick >= 400).every(f => Math.abs(f.root[0] - last.root[0]) < .001))
  assert.ok(pairs >= 40 && horizontal < .001 && grip < .002)
}

const server = await createServer({
  configFile: false, logLevel: 'error', server: { host: '127.0.0.1', hmr: false },
  plugins: [{
    name: 'inspect-player-recovery', enforce: 'pre',
    transform(source, id) {
      if (!id.endsWith('/src/app/main.ts')) return
      const marker = 'modules.push(paddles(ctx))'
      assert.equal(source.split(marker).length, 2, 'Check presentation hook order')
      const hook = `(${observe})(modules, ctx.scene, ${JSON.stringify(scenario)}, ${startTick})`
      return source.replace(marker, marker + '\n;' + hook)
    },
  }],
})
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2026-01-01T00:00:02Z'))
  await page.goto(server.resolvedUrls.local[0] + '?render=low')
  await page.waitForSelector('canvas[data-presenter]', { state: 'attached' })
  await page.clock.fastForward(20)
  if (scenario === 'movement' || scenario === 'cuts') {
    const cuts = scenario === 'cuts'
    const keys = new Map(cuts ? [
      [0, 'd'], [220, 'a'], [680, 'd'], [1100, 'a'], [1360, ''],
    ] : [
      [0, 'd'], [440, ''], [800, 'w'], [1160, 's'], [1660, 'w'], [2080, 's'], [2460, ''],
    ])
    const captures = cuts ? [200, 380, 840, 1220, 1840] : [1160, 1360, 2080, 2680, 3000]
    let active
    for (let t = 0; t <= (cuts ? 1880 : 3000); t += 20) {
      if (keys.has(t)) {
        if (active) await page.keyboard.up(active)
        active = keys.get(t)
        if (active) await page.keyboard.down(active)
      }
      await page.clock.fastForward(20)
      if (process.env.CAPTURE && captures.includes(t)) {
        await page.screenshot({ path: process.env.CAPTURE + t + '.png' })
      }
    }
    assert.deepEqual(errors, [])
    const samples = await page.evaluate(() => window.playerSamples)
    if (cuts) inspectCuts(samples)
    else inspect(samples)
  } else {
    await trackBlade(page)
    assert.deepEqual(errors, [])
  }
} finally {
  await browser?.close()
  await server.close()
}

async function trackBlade(page) {
  const serving = scenario === 'serve'
  const returning = scenario === 'return'
  const lunging = scenario === 'lunge'
  const drive = returning ? 1555 : scenario === 'late' ? 1796 : scenario === 'cross' ? 2122 : 2046
  const keys = serving
    ? new Map([[0, 'w'], [470, ''], [800, 'Space']])
    : lunging
      ? new Map([[0, 'Space'], [500, 'd'], [750, ''], [833, 'w'], [1413, 'j'], [1601, 'j'], [1744, '']])
      : new Map([[0, 'Space'], [667, 'w'], [1125, ''], [1250, 'd'], [1667, ''], [drive, 'j']])
  // Keep the original short receive. Withdraw for the lower return
  // so the actual blade travels below the engine's over-table limit.
  if (scenario === 'low' || returning) {
    keys.set(1688, 's')
    keys.set(2000, '')
  }
  const frames = serving
    ? [800, 940, 1080, 1130, 1160, 1195, 1230, 1300, 1450]
    : [1796, 1830, 1860, 1890, 1920, 1950, 1980, 2000, 2025, 2045, 2065, 2085, 2105,
      2140, 2180, 2220, 2260, 2300, 2360, 2420, 2480, 2540, 2600, 2660, 2720, 2780,
      2840, 2900, 2960, 3020, 3080, 3140, 3200, 3260]
  if (returning) frames.push(1570, 1590, 1610, 1635, 1650, 1677, 1697, 1715, 1733, 1750, 1763, 1780, 1810)
  // Leave a full display interval before each key edge so the previous
  // simulation tick is visible to controls even on a slow renderer.
  if (lunging) frames.push(1435, 1460, 1490, 1520, 1550, 1575, 1625, 1650, 1675, 1700, 1722, 1762, 1780)
  const captures = lunging ? [1550, 1650, 1700, 1780, 1860, 1980]
    : [1080, 1160, 1195, 1635, 1697, 1780, 1860, 1980, 2045, 2105, 2140, 2180, 2300]
  let active, ms = 0
  for (const t of [...new Set([...keys.keys(), ...frames])].sort((a, b) => a - b)) {
    const count = Math.ceil((t - ms) / 60)
    const start = ms
    for (let i = 1; i <= count; ++i) {
      const next = start + Math.round((t - start) * i / count)
      await page.clock.fastForward(next - ms)
      ms = next
    }
    // Keep the movement key held through the drive.
    if ((returning || lunging) && keys.get(t) === 'j') await page.keyboard.press('j')
    else if (keys.has(t)) {
      if (active) await page.keyboard.up(active)
      const key = keys.get(t)
      active = ''
      if (key === 'Space' || key === 'j') await page.keyboard.press(key)
      else if (key) {
        active = key
        await page.keyboard.down(key)
      }
    }
    if (process.env.CAPTURE && captures.includes(t))
      await page.screenshot({ path: process.env.CAPTURE + t + '.png' })
  }
  const [all, contacts] = await page.evaluate(() => [window.playerSamples, window.contacts])
  const samples = all.filter(f => f.tick >= startTick)
  if (lunging && process.env.CAPTURE) {
    const { writeFileSync } = await import('node:fs')
    writeFileSync(process.env.CAPTURE + 'trace.json', JSON.stringify({ contacts, samples }))
  }
  const serve = contacts.find(e => e.kind === 'serve')
  const hit = contacts.find(e => e.kind === 'paddle' && e.side === 0)
  const swing = contacts.find(e => e.kind === 'drive')
  const grip = Math.max(...samples.map(f => f.grip))
  const lowest = Math.min(...samples.map(f => f.blade[1]))
  const inside = samples.reduce((sum, f) => sum + f.inside, 0)
  const closest = Math.min(...samples.map(f => f.root[2]))
  assert.ok(samples.length >= 10)
  const { slip, pairs, high } = planted(samples)
  console.log({
    scenario, frames: samples.length, closest, lowest, inside, gripMm: grip * 1000,
    plantedPairs: pairs, slipMm: slip * 1000, bothAbove10mm: high, contacts,
  })
  assert.ok(serve && hit && hit.tick - serve.tick === 95)
  assert.ok(grip < .002 && closest < 1.7)
  if (!serving) {
    const expected = { lunge: 340, return: 374, late: 432, cross: 510 }[scenario] ?? 492
    assert.ok(swing && Math.abs(swing.tick - expected) <= 1)
    assert.ok(samples.length >= 30 && contacts.some(e => e.kind === 'point'))
    assert.equal(inside, 0)
    if (lunging) {
      // A second attempt starts with the hand still across the trunk.
      // Observe the skinned hand in metres relative to the moving root.
      const drives = contacts.filter(e => e.kind === 'drive')
      assert.equal(drives.length, 2)
      assert.ok(Math.abs(drives[1].tick - 385) <= 1)
      const stroke = samples.filter(f => f.tick >= drives[1].tick && f.tick <= 420)
      const across = Math.max(...stroke.map(f => f.root[0] - f.hand[0]))
      const hip = Math.max(...stroke.map(f => f.root[0] - f.hip[0]))
      const guard = samples.find(f => f.tick > 420 && f.hand[0] - f.root[0] > .2)
      console.log({ across, hip, guard: guard?.tick })
      assert.ok(stroke.length >= 6 && across > .85 && across < .96)
      assert.ok(hip < .2 && guard && guard.tick < 520)
    }
    if (returning) {
      const strike = contacts.find(e => e.kind === 'paddle' && e.side === 0 && e.tick > swing.tick)
      assert.ok(strike && strike.tick - swing.tick <= 32)
      // The split lifts both ankles vertically with fixed anchors.
      // Check horizontal drift separately and retain the full 3D bound.
      const { horizontal } = planted(samples)
      const depth = Math.max(...samples.map(f => f.root[2])) - closest
      let hand = 0, root = 0
      for (let i = 1; i < samples.length; ++i) {
        const a = samples[i - 1], b = samples[i]
        if (a.tick === b.tick) continue
        const speed = key => Math.hypot(...a[key].map((v, k) => v - b[key][k])) * 240 / (b.tick - a.tick)
        hand = Math.max(hand, speed('hand'))
        root = Math.max(root, speed('root'))
      }
      console.log({ strike: strike.tick, depth, hand, root, horizontalMm: horizontal * 1000 })
      assert.ok(pairs >= 30 && horizontal < .001 && slip < .01 && high === 0)
      assert.ok(depth > .5 && hand < 13 && root < 4.5)
    }
    if (scenario === 'low') assert.ok(lowest < .84)
    if (scenario === 'short') assert.ok(lowest >= .84 && lowest < .87)
  }
}
