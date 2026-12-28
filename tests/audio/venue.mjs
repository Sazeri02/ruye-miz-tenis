// Run node tests/audio/venue.mjs after npm ci. Exercise the real Web Audio
// graph without device latency, a microphone or the renderer's frame pacing.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'

const server = await createServer({ logLevel: 'error', server: { host: '127.0.0.1' } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium' })
  const page = await browser.newPage()
  await page.goto(server.resolvedUrls.local[0] + 'src/audio/mix.ts')
  for (const rate of [44100, 48000]) {
    const results = await page.evaluate(async rate => {
      const { PerspectiveCamera } = await import('/node_modules/three/build/three.module.js')
      const { contact } = await import('/src/audio/court.ts')
      const { CourtView } = await import('/src/audio/view.ts')
      const { createMix } = await import('/src/audio/mix.ts')
      const render = async (shot, stop) => {
        const ctx = new OfflineAudioContext(2, rate / 2, rate)
        const mix = createMix(ctx, ctx.destination, false, { crowd: 0 })
        try {
          mix.play(shot)
          // Clear while the first return is still in flight.
          const change = stop && ctx.suspend(0.015).then(() => {
            if (stop === 'reset') mix.clearExchange()
            else mix.setVolume('court', 0)
            return ctx.resume()
          })
          const [buffer] = await Promise.all([ctx.startRendering(), change])
          return [buffer.getChannelData(0), buffer.getChannelData(1)]
        } finally {
          mix.dispose()
        }
      }
      const peak = (data, offset) => Math.max(...data.map(x =>
        x.subarray(Math.round(offset * rate)).reduce((p, v) => Math.max(p, Math.abs(v)), 0)))
      const inspect = async (side, sign) => {
        const camera = new PerspectiveCamera(26, 16 / 9, 0.04, 120)
        camera.position.set(side ? 12 : 0, 6, side ? 0 : 12)
        camera.lookAt(0, 1, 0)
        camera.updateMatrixWorld()
        const view = new CourtView()
        view.follow(camera)
        const position = side ? { x: 0, y: 1, z: -1.8 * sign } : { x: 1.2 * sign, y: 1, z: 0 }
        const shot = contact({ position, speed: 14, kind: 'paddle', side: 0, tick: 0 }, undefined, view)
        const full = await render(shot)
        const dry = await render({ ...shot, room: 0 })
        // Subtract identical direct signals before inspecting the returns.
        const wet = full.map((x, ear) => x.map((v, i) => v - dry[ear][i]))
        const onset = Math.min(...full.map(x => x.findIndex(v => Math.abs(v) > 0.01)))
        const balance = (from, to) => {
          const [l, r] = wet.map(channel => channel.subarray(
            onset + Math.round(from * rate), onset + Math.round(to * rate)
          ).reduce((sum, v) => sum + v * v, 0))
          return 10 * Math.log10(r / l)
        }
        // Fold the first 50 ms of room sound to mono. Opposite-side
        // delays should not cause a deep null in the broadcast downmix.
        let mono = 0, stereo = 0
        for (let i = onset; i < onset + Math.round(0.05 * rate); i++) {
          const l = wet[0][i], r = wet[1][i]
          mono += ((l + r) / 2) ** 2
          stereo += (l * l + r * r) / 2
        }
        return {
          monoDb: 10 * Math.log10(mono / stereo),
          onsetMs: 1000 * onset / rate,
          directLeak: peak(wet.map(x => x.subarray(0, onset + Math.round(0.01 * rate))), 0),
          early: side ? balance(0.028, 0.035) : balance(0.011, 0.018),
          late: balance(0.1, 0.3),
        }
      }
      const shot = contact({ kind: 'paddle', side: 0, speed: 14, tick: 0, position: { x: 1, y: 1, z: 0 } })
      return {
        end: [await inspect(false, -1), await inspect(false, 1)],
        side: [await inspect(true, -1), await inspect(true, 1)],
        reset: peak(await render(shot, 'reset'), 0.025),
        mute: peak(await render(shot, 'mute'), 0.025),
      }
    }, rate)
    console.log({ rate, ...results })
    for (const pair of [results.end, results.side]) {
      for (const hit of pair) {
        assert(Object.values(hit).every(Number.isFinite), 'Missing signal')
        assert(hit.monoDb > -4 && hit.monoDb <= 0, 'Early returns cancelled in mono')
        assert(hit.onsetMs > 6.9 && hit.onsetMs < 7.2, 'Direct contact shifted')
        assert(hit.directLeak < 1e-5, 'Reflection reached the first 10 ms')
      }
      assert(pair[0].early < -3 && pair[1].early > 3, 'Early returns did not follow the strike')
      assert(Math.abs(pair[0].late - pair[1].late) < 0.1, 'Late hall followed the strike')
    }
    assert(results.reset < 1e-6 && results.mute < 1e-6, 'Stale return after reset or mute')
  }
} finally {
  await browser?.close()
  await server.close()
}
