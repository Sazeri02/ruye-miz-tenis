// Optional V1 browser check. Requires the playable WASM build, controls,
// broadcast and audio. A controlled presentation clock reproduces input.
// Check simulation ticks only. Web Audio still uses its own device clock.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'

function observer(modules, camera) {
  window.soundTrace = { events: [], starts: [] }
  const position = camera.position.clone()
  modules.push({
    event(e) {
      const x = position.copy(e.position).project(camera).x
      const back = camera.matrixWorldInverse.elements
      const radius = Math.hypot(back[2], back[10])
      const mic = [4 * back[2] / radius, 4 * back[10] / radius]
      window.soundTrace.events.push({
        kind: e.kind, tick: e.tick, side: e.side, x, position: { ...e.position }, mic,
      })
    },
  })
}

const route = process.argv[2] ?? 'drive'
assert(['drive', 'block', 'net', 'tape', 'skim'].includes(route), 'Expected drive, block, net, tape or skim')
const server = await createServer({
  logLevel: 'error',
  server: { host: '127.0.0.1' },
  plugins: [{
    name: 'observe-court-audio',
    enforce: 'pre',
    transform(code, id) {
      // Both observers are injected in memory only. Leave all game
      // scheduling, commands, engine events and browser audio intact.
      if (id.endsWith('/src/app/main.ts')) {
        const mount = 'modules.push(paddles(ctx))'
        assert.equal(code.split(mount).length, 2, 'Check app module installation order')
        return code.replace(mount, mount + '\n;(' + observer.toString() + ')(modules, camera)')
      }
      if (id.endsWith('/src/audio/mix.ts')) {
        const start = 'source.start(start)'
        assert.equal(code.split(start).length, 2, 'Check mixer start scheduling')
        return code.replace(start, start + '\nwindow.soundTrace.starts.push({ ...sound })')
      }
    }
  }]
})
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader']
  })
  const page = await browser.newPage({ viewport: { width: 320, height: 180 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2026-01-01T00:00:02Z'))
  await page.goto(server.resolvedUrls.local[0] + '?render=low')
  await page.waitForSelector('canvas[data-presenter]', { state: 'attached' })
  await page.clock.fastForward(20)
  await page.mouse.click(160, 90)
  // Start with the same two sequences as tools/reference/exchange.mjs.
  // A later block reaches a mesh contact on the measured engine revision.
  const keys = {
    drive: new Map([[120, 'Space'], [1720, 'j'], [2560, 'j']]),
    block: new Map([[120, 'Space'], [1720, 'u'], [2600, 'j']]),
    net: new Map([[120, 'Space'], [1740, 'u']]),
    tape: new Map([[120, 'Space'], [1720, 'ArrowUp+u']]),
    skim: new Map([[120, 'Space'], [1740, 'ArrowDown+u']]),
  }[route]
  for (let ms = 0; ms < 3840; ms += 20) {
    if (keys.has(ms)) await page.keyboard.press(keys.get(ms))
    await page.clock.fastForward(20)
  }
  assert.deepEqual(errors, [])
  const { events, starts } = await page.evaluate(() => window.soundTrace)
  const contacts = { paddle: 'racket', table: 'table', net: 'net', floor: 'floor' }
  const physical = events.filter(e => Object.hasOwn(contacts, e.kind))
  const audible = starts.filter(s => Object.values(contacts).includes(s.cue))
  assert(physical.filter(e => e.kind === 'paddle').length >= 2, 'Needs playable service and return')
  assert.deepEqual(audible.map(s => [s.tick, s.cue]), physical.map(e => [e.tick, contacts[e.kind]]))
  assert.deepEqual(starts.filter(s => s.cue === 'applause').map(s => s.tick),
    events.filter(e => e.kind === 'point').map(e => e.tick))
  let largestError = 0, pathError = 0
  for (let i = 0; i < physical.length; i++) {
    const projected = Math.min(0.82, Math.max(-0.82, physical[i].x))
    largestError = Math.max(largestError, Math.abs(projected - audible[i].pan))
    // Reconstruct the shortest image distance independently from the
    // current lens and engine contact. A stale view can pan correctly
    // near centre while still using the wrong seating delay.
    const { position: p, mic: [mx, mz] } = physical[i]
    const distance = (x, z) => Math.hypot(mx - x, 1 - p.y, mz - z)
    const shortest = Math.min(...[-1, 1].flatMap(sign => [
      distance(sign * 12.7 - p.x, p.z), distance(p.x, sign * 19.7 - p.z),
    ]))
    const expected = (shortest - distance(p.x, p.z)) / 343
    pathError = Math.max(pathError, Math.abs(expected - audible[i].returns[0].seconds))
  }
  assert(pathError < 1 / 48000, 'First seating path off by more than a sample')
  assert(largestError < 0.001, 'Live pan disagrees with the current lens')
  assert(starts.every(s => s.gain > 0 && s.gain <= 1 && Number.isFinite(s.rate)))
  console.log({ route, contacts: physical.length, largestError, pathError,
    bladeTicks: physical.filter(e => e.kind === 'paddle').map(e => e.tick),
    netContacts: audible.filter(s => s.cue === 'net').map(s => [s.tick, s.hardness, s.gain]),
    shoes: starts.filter(s => s.cue === 'shoe').length,
    reactions: starts.filter(s => s.cue === 'applause').length })
} finally {
  await browser?.close()
  await server.close()
}
