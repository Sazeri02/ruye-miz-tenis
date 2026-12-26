// Inspect the actual production route. No app internals or shared files are patched.
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { diagonal } from './diagonal.mjs'

const [destination, route = 'retreat'] = process.argv.slice(2)
if (!['retreat', 'wide'].includes(route)) throw Error('Choose retreat or wide')
if (!destination) throw Error('Supply a new private output directory outside the checkout')
const repo = realpathSync(fileURLToPath(new URL('../../', import.meta.url)))
const folder = resolve(destination)
const parent = realpathSync(resolve(folder, '..'))
for (const root of [repo, process.cwd()]) {
  const rel = relative(realpathSync(root), parent)
  if (!isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep)) {
    throw Error('The output parent must be outside the checkout')
  }
}
mkdirSync(folder, { mode: 0o700 })
const server = await preview({ preview: { host: '127.0.0.1', port: 4317 } })
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 800, height: 450 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2026-01-01T00:00:02Z'))
  await page.goto(server.resolvedUrls.local[0] + '?render=low')
  await page.waitForSelector('canvas[data-presenter]', { state: 'attached', timeout: 30000 })
  const frames = []
  const wide = route === 'wide'
  const stops = wide ? [68, 72, 75, 77, 79, 81, 84, 87, 90, 94] : [2, 18, 27, 32, 37, 41]
  if (wide) await page.clock.fastForward(20)
  for (let step = 0; step <= (wide ? 94 : 44); step++) {
    if (wide) {
      await diagonal(page.keyboard, step * 20)
    } else {
      if (step === 3) await page.keyboard.press('Space')
      if (step === 6) await page.keyboard.down('s')
      if (step === 42) await page.keyboard.up('s')
    }
    await page.clock.fastForward(wide ? 20 : 60)
    if (!stops.includes(step)) continue
    const state = await page.locator('canvas[data-presenter]').evaluate(c => ({
      tick: Number(c.dataset.tick), presented: Number(c.dataset.presented),
    }))
    const name = 'frame-' + String(step).padStart(2, '0') + '.png'
    await page.screenshot({ path: join(folder, name), timeout: 60000 })
    const frame = { name, step, ...state }
    console.log(frame)
    frames.push(frame)
  }
  if (errors.length) throw Error(errors.join('\n'))
  writeFileSync(join(folder, 'frames.json'), JSON.stringify(frames, null, 2))
} finally {
  await browser?.close()
  await server.close()
}
