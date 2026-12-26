// Development-only observer. Run from the integrated game's checkout after npm run wasm.
// The Vite transform adds a read-only StudioModule in memory, never to the built app.
import { createServer } from 'vite'
import { chromium } from 'playwright-core'

function observe(modules, canvas, scene, camera) {
  const rigs = modules.find(m => m.rigs)?.rigs
  if (rigs?.length !== 2) throw Error('This check requires both animation rigs')
  const trace = { commands: [], events: [], frames: [] }
  const blades = rigs.map((_, side) => scene.getObjectByName('Match paddle ' + side))
  if (!blades.every(Boolean)) throw Error('Cannot locate the match paddles')
  function pose(rig, side) {
    const blade = blades[side]
    const world = node => node.getWorldPosition(blade.position.clone())
    const hand = world(rig.rightArm.end)
    const grip = blade.localToWorld(blade.position.clone().set(0, -0.13, 0))
    const { motion } = rig
    return {
      stage: motion.stage, stroke: motion.stroke,
      root: world(rig.root).toArray(),
      swinging: [rig.feet.left.swing, rig.feet.right.swing],
      estimatedImpact: Number.isFinite(motion.impact) ? motion.impact : null,
      blade: world(blade).toArray(), hand: hand.toArray(),
      gripError: hand.distanceTo(grip), hipHeight: world(rig.hips).y,
      elbow: world(rig.rightArm.middle).toArray(),
      feet: [world(rig.leftLeg.end).toArray(), world(rig.rightLeg.end).toArray()],
    }
  }
  window.referenceTrace = trace
  modules.push({
    input(c, state) {
      if (c.serve || c.swing) trace.commands.push({ at: state.tick, power: c.power, spin: c.spin })
    },
    event({ tick, kind, side }) {
      trace.events.push({ tick, kind, side })
    },
    frame(state) {
      const point = camera.position.clone()
      const x = z => point.set(.7625, .76, z).project(camera).x
      trace.frames.push({
        tick: state.tick,
        tableWidth: (x(-1.37) - x(1.37)) / 2,
        previousPresentation: Number(canvas.dataset.presented ?? -1),
        players: rigs.map(pose),
      })
    },
  })
}

const route = process.argv[2] ?? 'drive'
if (!['drive', 'block', 'wide'].includes(route)) throw Error('Choose drive, block or wide')
const server = await createServer({
  configFile: false, logLevel: 'error', server: { host: '127.0.0.1' },
  plugins: [{
    name: 'measure-exchange', enforce: 'pre',
    transform(source, id) {
      if (!id.endsWith('/src/app/main.ts')) return
      const marker = 'modules.push(paddles(ctx))'
      if (source.split(marker).length !== 2) throw Error('Review the app installation order')
      return source.replace(marker, marker + '\n;(' + observe.toString() + ')(modules, canvas, ctx.scene, camera)')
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
  const page = await browser.newPage({ viewport: { width: 800, height: 450 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2026-01-01T00:00:02Z'))
  await page.goto(server.resolvedUrls.local[0] + '?render=low')
  await page.waitForSelector('canvas[data-presenter], #app:not(:has(canvas)):not(:empty)', { state: 'attached' })
  if (!await page.evaluate(() => window.referenceTrace != null)) {
    throw Error('Unavailable integrated app. Check the WASM build, camera and animation modules')
  }
  // Trigger real keyboard events at fixed offsets on the controlled clock.
  await page.clock.fastForward(20)
  const keys = new Map([[120, 'Space']])
  if (route === 'drive') keys.set(1720, 'j').set(2560, 'j')
  if (route === 'block') keys.set(1720, 'u').set(2600, 'j')
  for (let ms = 0; ms < 3840; ms += 20) {
    if (keys.has(ms)) await page.keyboard.press(keys.get(ms))
    if (route === 'wide') {
      if (ms === 620) await page.keyboard.down('s')
      if (ms === 840) await page.keyboard.down('d')
      if (ms === 1260) await page.keyboard.up('d')
      if (ms === 1520) await page.keyboard.up('s')
    }
    await page.clock.fastForward(20)
  }
  if (errors.length) throw Error(errors.join('\n'))
  const trace = await page.evaluate(() => window.referenceTrace)
  if (!trace.events.some(e => e.kind === 'paddle')) throw Error('No paddle contacts recorded')
  console.log(JSON.stringify(trace))
} finally {
  await browser?.close()
  await server.close()
}
