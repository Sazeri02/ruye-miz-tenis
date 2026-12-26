// Integrated Vite entry only. Supply QA's command stream to the real loop
// and observe actual character bones after all frame hooks. No pose writes.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 4193, hmr: false } })
await server.listen()
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader']
  })
  for (const [width, height] of [[1280,720], [844,390], [390,844]]) {
    const page = await browser.newPage({ viewport: { width, height } })
    const errors = []
    page.on('pageerror', e => errors.push(e.message))
    await page.route('**/src/app/loop.ts', route => route.fulfill({
      contentType: 'text/javascript',
      body: `
        import { createLoop as real } from './loop.ts?original'
        export function createLoop(engine, modules, seed) {
          const loop = real(engine, modules, seed)
          let frame = 0
          return {
            ...loop,
            advance() {
              // A 60 Hz input and display clock independent of GPU speed.
              // Leave the 240 Hz simulation and all render hooks unchanged.
              return loop.advance(frame++ * 1000 / 60)
            }
          }
        }`
    }))
    await page.route('**/src/controls/index.ts', route => route.fulfill({
      contentType: 'text/javascript',
      body: `
        export * from './index.ts?original'
        import { createModule as real } from './index.ts?original'
        export function createModule(ctx, options) {
          const controls = real(ctx, options)
          return { ...controls,
            input(c, s) {
              controls.input(c,s)
              Object.assign(c, { moveX:0, moveZ:0, aimX:0, aimZ:-.5, power:.7, spin:.1,
                swing:s.tick%80===66, serve:s.tick===0 })
            }
          }
        }`
    }))
    await page.route('**/src/app/paddles.ts', route => route.fulfill({
      contentType: 'text/javascript',
      body: `
        import { paddles as real } from './paddles.ts?original'
        export function paddles(ctx) {
          const model = real(ctx)
          const result = window.grips = { frames:0, samples:0, misses:0, worst:0,
            allPhases:0, at568:[], events:[], done:false }
          return { ...model,
            event(e) { if (!result.done) result.events.push([e.tick,e.kind,e.side]) },
            frame(s, dt, alpha) {
              model.frame(s,dt,alpha)
              if (result.done) return
              ctx.scene.updateMatrixWorld(true)
              result.frames++
              for (const side of [0,1]) {
                const root = ctx.scene.getObjectByName('athlete-'+side)
                const paddle = ctx.scene.getObjectByName('Match paddle '+side)
                const bone = root.getObjectByName('rightHand')
                if (!bone?.isBone) throw Error('missing live hand bone')
                const hand = bone.getWorldPosition(ctx.camera.position.clone())
                const grip = paddle.localToWorld(hand.clone().set(0,-.13,0))
                const distance = hand.distanceTo(grip)
                if (!Number.isFinite(distance)) throw Error('invalid grip')
                if (s.tick === 568) result.at568.push(distance)
                result.allPhases = Math.max(result.allPhases, distance)
                if (s.phase !== 'rally') continue
                result.samples++
                result.worst = Math.max(result.worst, distance)
                if (distance >= .02) result.misses++
              }
              result.done = s.tick >= 720
            }
          }
        }`
    }))
    try {
      await page.goto(server.resolvedUrls.local[0])
      await page.waitForFunction(() => window.grips?.done, undefined, { timeout: 180000 })
      const result = await page.evaluate(() => window.grips)
      console.log({ width, height, ...result })
      assert.deepEqual(errors, [])
      assert.equal(result.frames, 181)
      assert.equal(result.at568.length, 2)
      assert.ok(result.samples > 20 && result.events.some(e => e[1] === 'serve'))
      assert.equal(result.misses, 0)
      assert.ok(result.worst < .02)
    } catch (error) {
      console.error(errors, await page.evaluate(() => window.grips))
      throw error
    } finally {
      await page.close()
    }
  }
} finally {
  await browser?.close()
  await server.close()
}
