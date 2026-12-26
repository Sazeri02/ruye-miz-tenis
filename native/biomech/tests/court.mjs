// Optional integrated check after npm run wasm. Observe the real player
// and paddle after the app's frame hooks. No pose or input substitution.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'

function observe(modules, scene) {
  const rig = modules.find(m => m.rigs)?.rigs[0]
  const avatar = scene.getObjectByName('athlete-0')
  const paddle = scene.getObjectByName('Match paddle 0')
  const world = name => avatar.getObjectByName(name).getWorldPosition(paddle.position.clone())
  window.playerSamples = []
  modules.push({
    frame(state) {
      const grip = paddle.localToWorld(paddle.position.clone().set(0, -.13, 0))
      window.playerSamples.push({
        tick: state.tick,
        root: avatar.position.toArray(),
        hip: world('hips').toArray(),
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

function inspect(samples) {
  const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]))
  const ankleHeight = samples[0].feet.map(foot => foot.position[1])
  let slip = 0, pairs = 0, high = 0
  for (const [index, frame] of samples.entries()) {
    if (frame.feet.every((foot, i) => foot.position[1] > ankleHeight[i] + .01)) ++high
    if (!index) continue
    const previous = samples[index - 1]
    if (previous.tick === frame.tick) continue
    frame.feet.forEach((foot, i) => {
      const before = previous.feet[i]
      if (foot.swinging || before.swinging || distance(foot.anchor, before.anchor) > 1e-6) return
      ++pairs
      slip = Math.max(slip, distance(foot.position, before.position))
    })
  }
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

const server = await createServer({
  configFile: false, logLevel: 'error', server: { host: '127.0.0.1', hmr: false },
  plugins: [{
    name: 'inspect-player-recovery', enforce: 'pre',
    transform(source, id) {
      if (!id.endsWith('/src/app/main.ts')) return
      const marker = 'modules.push(paddles(ctx))'
      assert.equal(source.split(marker).length, 2, 'Check presentation hook order')
      return source.replace(marker, marker + '\n;(' + observe.toString() + ')(modules,ctx.scene)')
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
  const keys = new Map([
    [0, 'd'], [440, ''], [800, 'w'], [1160, 's'], [1660, 'w'], [2080, 's'], [2460, ''],
  ])
  let active
  for (let t = 0; t <= 3000; t += 20) {
    if (keys.has(t)) {
      if (active) await page.keyboard.up(active)
      active = keys.get(t)
      if (active) await page.keyboard.down(active)
    }
    await page.clock.fastForward(20)
    if (process.env.CAPTURE && [1160, 1360, 2080, 2680, 3000].includes(t)) {
      await page.screenshot({ path: process.env.CAPTURE + t + '.png' })
    }
  }
  assert.deepEqual(errors, [])
  inspect(await page.evaluate(() => window.playerSamples))
} finally {
  await browser?.close()
  await server.close()
}
