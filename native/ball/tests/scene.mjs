// Observe submitted Three.js geometry and the public Wasm packet at the
// same instant. No assumptions about the number of ticks in a display frame.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { preview } from 'vite'
import { chromium } from 'playwright-core'
import { observe } from '../../../tests/qa/inputs.cjs'

const server = await preview({ preview: { host:'127.0.0.1', port:4196 } })
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader']
  })
  const page = await browser.newPage({ viewport:{ width:640, height:360 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await observe(page)
  await page.addInitScript(() => {
    window.submissions = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener('observe', ({detail: scene}) => {
      if (!scene.isScene) return
      const original = scene.onAfterRender
      scene.onAfterRender = function(renderer, world, camera) {
        original.call(this, renderer, world, camera)
        const packet = window.__qa.log.at(-1)
        if (!packet || packet.phase !== 1 || !camera.isPerspectiveCamera) return
        const ball = scene.getObjectByName('Match ball')
        if (!ball) return
        const centre = ball.position.clone().setFromMatrixPosition(ball.matrixWorld)
        const ndc = centre.clone().project(camera)
        const {clientWidth: w, clientHeight: h} = renderer.domElement
        window.submissions.push({
          tick:packet.tick, ball:packet.ball, centre:centre.toArray(),
          camera:[w,h,camera.getEffectiveFOV(),...camera.matrixWorld.elements],
          uv:[(ndc.x+1)*w/2,(1-ndc.y)*h/2]
        })
      }
    })
  })
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForFunction(() => window.__qa.log.at(-1)?.tick>64)
  await page.keyboard.press('Space')
  await page.waitForFunction(() => window.__qa.log.some(row => row.events.some(e => e[1]===5)),
    null, { timeout:120000 })
  const rows = await page.evaluate(() => window.submissions)
  assert.deepEqual(errors, [])
  assert.ok(rows.length>=3, 'No observable active rally in the integrated game')
  let worldError = 0, pixelError = 0, staleError = 0
  let last = rows[0]
  for (const row of rows) {
    // Use the current camera for both positions so a pan cannot masquerade
    // as a ball update. The previous submission is a deliberate stale control.
    const input = [...row.camera, ...row.ball, ...last.centre].join(' ')
    const uv = execFileSync('build/ball-project', { input, encoding:'utf8' }).trim().split(/\s+/).map(Number)
    assert.equal(uv.length, 4)
    staleError = Math.max(staleError, Math.hypot(uv[2]-row.uv[0],uv[3]-row.uv[1]))
    last = row
    worldError = Math.max(worldError, Math.hypot(...row.ball.map((n,i) => n-row.centre[i])))
    pixelError = Math.max(pixelError, Math.hypot(uv[0]-row.uv[0],uv[1]-row.uv[1]))
  }
  console.log({ submissions:rows.length, first:rows[0].tick, last:rows.at(-1).tick, worldError, pixelError, staleError })
  assert.ok(staleError>1)
  assert.ok(worldError<1e-9 && pixelError<1e-6)
} finally {
  await browser?.close()
  await server.close()
}
