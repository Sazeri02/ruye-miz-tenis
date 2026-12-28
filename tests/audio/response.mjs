// node tests/audio/response.mjs — compare the same five variants at each
// load through Chromium's Web Audio graph. Use live.mjs --play for a serve.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

async function sweep(rate) {
  const { Court } = await import('/src/audio/court.ts')
  const { createMix } = await import('/src/audio/mix.ts')
  const { HZ, TABLE } = await import('/src/contracts/index.ts')
  const rows = []
  for (const kind of ['paddle', 'table']) {
    for (const [speed, spin] of [[3, 0], [7, 0], [11, 0], [18, 0], [7, 90]]) {
      for (let i = 0; i < 5; i++) rows.push({ kind, speed, spin, i })
    }
  }
  const spacing = 0.4
  const ctx = new OfflineAudioContext(2, rate * spacing * (rows.length + 1), rate)
  const mix = createMix(ctx, ctx.destination, false, { crowd: 0 })
  try {
    const jobs = rows.map(({ kind, speed, spin }, i) => {
      const time = (i + 1) * spacing
      const tick = Math.round(time * HZ)
      const paddle = kind === 'paddle'
      const position = { x: 0, y: paddle ? 1 : TABLE.height + TABLE.ballRadius, z: paddle ? 1.8 : 0.9 }
      const player = { position, paddle: position, rotation: { x: 0, y: 0, z: 0, w: 1 } }
      const players = [player, player]
      // Hold incidence and the blade pose fixed while changing speed.
      const velocity = paddle ? { x: 0, y: 0, z: -3 } : { x: 0, y: -0.6 * speed, z: 0.8 * speed }
      const ball = { position, velocity, spin: { x: 0, y: 0, z: 0 } }
      const court = new Court()
      court.step({ tick: tick - 1, phase: 'rally', players, ball }, () => {})
      ball.velocity = paddle ? { x: 0, y: 0, z: speed } : { ...velocity, y: -0.9 * velocity.y }
      ball.spin.x = spin
      const cue = court.event({ kind, tick, position, side: 0, speed }, { tick, players, ball, phase: 'rally' })
      return ctx.suspend(time).then(() => {
        mix.play(cue)
        return ctx.resume()
      })
    })
    const [audio] = await Promise.all([ctx.startRendering(), ...jobs])
    const channel = audio.getChannelData(0)
    return rows.map((row, i) => {
      // Cover the scheduling lead, direct transient and first reflections.
      const start = Math.round(rate * spacing * (i + 1))
      const data = channel.subarray(start, start + rate * 0.05)
      const power = data.reduce((s, v) => s + v * v, 0)
      const changes = data.reduce((s, v, j) => s + (v - (data[j - 1] ?? 0)) ** 2, 0)
      return { ...row, level: 10 * Math.log10(power / data.length), brightness: 10 * Math.log10(changes / power) }
    })
  } finally {
    mix.dispose()
  }
}

const server = await createServer({ logLevel: 'error', server: { host: '127.0.0.1' } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium' })
  const page = await browser.newPage()
  await page.goto(server.resolvedUrls.local[0] + 'src/audio/mix.ts')
  for (const rate of [44100, 48000]) {
    const rows = await page.evaluate(sweep, rate)
    for (const kind of ['paddle', 'table']) {
      const shots = rows.filter(row => row.kind === kind)
      const spreads = [3, 7, 11, 18].map(speed => {
        const levels = shots.filter(r => r.speed === speed && !r.spin).map(r => r.level)
        return Math.max(...levels) - Math.min(...levels)
      })
      const lift = []
      for (let i = 0; i < 5; i++) {
        const [soft, normal, fast, hard, brush] = shots.filter(r => r.i === i)
        assert(soft.level < normal.level && normal.level < fast.level && fast.level < hard.level)
        assert(hard.brightness > soft.brightness + 1)
        assert(Math.abs(brush.level - normal.level) < 0.5)
        lift.push(brush.brightness - normal.brightness)
      }
      const result = { rate, kind, maxSpreadDb: Math.max(...spreads), minBrushLiftDb: Math.min(...lift) }
      console.log(result)
      assert(result.maxSpreadDb < 1 && result.minBrushLiftDb > 0.03)
    }
  }
} finally {
  await browser?.close()
  await server.close()
}
