// Run after npm run release and npm ci --prefix tests/qa.
// node tests/qa/touchMotion.mjs ../new-directory 375x740 375x741 [--left] [--tap] [--project]
import assert from 'node:assert/strict'
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { PNG } from 'pngjs'
import { createServer, preview } from 'vite'
import { launch, watchFailures } from './browser.cjs'
import { frame, observeCamera } from './framing.cjs'
import { touchCheck } from './occlusion.mjs'

const { values, positionals } = parseArgs({
  options: { left: { type: 'boolean' }, tap: { type: 'boolean' }, project: { type: 'boolean' } },
  allowPositionals: true,
})
const [destination, ...sizes] = positionals
assert.ok(destination, 'Supply a new directory outside the checkout and optional WIDTHxHEIGHT sizes')
if (!sizes.length) sizes.push('640x360')
assert.equal(new Set(sizes).size, sizes.length, 'repeated viewport')
const viewports = sizes.map(size => {
  assert.match(size, /^[1-9]\d*x[1-9]\d*$/, 'expected WIDTHxHEIGHT')
  const [width, height] = size.split('x').map(Number)
  assert.ok([width, height].every(n => Number.isSafeInteger(n) && n >= 100), 'invalid playfield dimensions')
  return { width, height }
})
const root = realpathSync(fileURLToPath(new URL('../../', import.meta.url)))
const output = resolve(destination)
const parent = relative(root, realpathSync(dirname(output)))
assert.ok(isAbsolute(parent) || parent === '..' || parent.startsWith('..' + sep),
  'Keep screenshots outside the checkout')
mkdirSync(output, { mode: 0o700 })

async function capture(page, url, folder) {
  const { width, height } = page.viewportSize()
  const failures = watchFailures(page)
  const engine = []
  page.on('response', r => {
    if (new URL(r.url()).pathname === '/wasm/studio.wasm') engine.push(r.status())
  })
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2026-01-01T00:00:02Z'))
  if (values.project) await observeCamera(page)
  await page.goto(url.href)
  const canvas = page.locator('canvas[data-presenter="render"]')
  await canvas.waitFor({ state: 'attached' })
  assert.deepEqual(engine, [200], 'expected the release engine')
  // The first callback establishes tick zero. Finish its compositor pass
  // before stepping the display clock to avoid lapping the GPU fence.
  await page.clock.fastForward(50)
  await page.screenshot()
  const serve = page.getByRole('button', { name: 'Serve', exact: true })
  const drive = page.getByRole('button', { name: 'Drive', exact: true })
  assert.equal(await page.locator('.tt-touch-left').count(), Number(!!values.left), 'unexpected control hand')
  assert.equal(await page.locator('.tt-touch-place').count(), Number(!!values.tap), 'unexpected tap mode')
  const files = []
  let controls, check
  for (let step = 1; step <= 12; ++step) {
    if (step === 2) {
      const target = await serve.boundingBox()
      assert.ok(target, 'missing serve target')
      await page.touchscreen.tap(target.x + target.width / 2, target.y + target.height / 2)
    }
    await page.clock.fastForward(50)
    const state = await canvas.evaluate(c => {
      const gl = c.getContext('webgl2')
      if (!gl || gl.isContextLost() || !gl.drawingBufferWidth || !gl.drawingBufferHeight) {
        throw Error('no live WebGL2 court')
      }
      return {
        tick: Number(c.dataset.tick), presented: Number(c.dataset.presented),
        buffer: [c.width, c.height], css: [c.clientWidth, c.clientHeight],
        controls: [...document.querySelectorAll('.tt-touch button, .tt-touch-move')].map(el => {
          const { left, right, top, bottom } = el.getBoundingClientRect()
          return { name: el.textContent.trim(), left, right, top, bottom }
        }),
      }
    })
    assert.deepEqual(state.css, [width, height])
    // A point break would disable both controls.
    assert.equal(await serve.isEnabled(), step === 1, 'unexpected service state')
    assert.equal(await drive.isEnabled(), step > 1, 'expected an active rally after the tap')
    controls ??= state.controls
    check ??= touchCheck(controls, { width, height })
    assert.deepEqual(state.controls, controls, 'touch layout moved during the serve')
    const { tick, presented, buffer } = state
    assert.equal(tick, step * 12, 'unexpected simulation tick')
    const prefix = String(tick).padStart(3, '0')
    const view = prefix + '-view.png', court = prefix + '-court.png'
    const original = await page.screenshot({ path: join(folder, view) })
    // Keep the same canvas submission, camera, score and layout. Playwright
    // applies the isolation style for this one diagnostic exposure only.
    const isolated = await page.screenshot({
      path: join(folder, court), style: '.tt-touch { visibility: hidden !important }',
    })
    assert.deepEqual(await canvas.evaluate(c => [Number(c.dataset.tick), Number(c.dataset.presented)]),
      [tick, presented], 'court advanced during capture')
    check.add({ tick, presented, view: PNG.sync.read(original), court: PNG.sync.read(isolated) })
    const projection = values.project ? await frame(page) : undefined
    const subjects = projection?.subjects
    if (projection) {
      assert.equal(projection.tick, tick, 'projection and screenshot ticks differ')
      assert.ok(subjects.every(s => !s.clipped && Number.isFinite(s.gap)), 'invalid or clipped projection')
    }
    files.push({ tick, presented, buffer, view, court, subjects })
  }
  assert.deepEqual(failures, [], 'browser errors: ' + failures.join(', '))
  return { files, controls, ...check.result() }
}

// The optional camera probe needs unbundled modules. Keep the release
// check independent of module names and browser request interception.
const local = { host: '127.0.0.1', port: 4358 }
const server = values.project
  ? await createServer({ root, server: { ...local, hmr: false }, cacheDir: 'node_modules/.vite-qa-motion' })
  : await preview({ root, preview: local })
let browser
try {
  if (values.project) await server.listen()
  browser = await launch()
  const url = new URL(server.resolvedUrls.local[0])
  if (values.left) url.searchParams.set('controlHand', 'left')
  if (values.tap) url.searchParams.set('controlMode', 'tap')
  const build = values.project ? 'dev' : 'release'
  const route = url.pathname + url.search
  // Collect the comparison view even if the first layout obscures play.
  const failures = []
  for (const [i, viewport] of viewports.entries()) {
    const size = sizes[i]
    const folder = join(output, size)
    mkdirSync(folder)
    const page = await browser.newPage({ viewport, hasTouch: true, isMobile: true, deviceScaleFactor: 1 })
    const report = await capture(page, url, folder)
    await page.close()
    const overlaps = values.project ? report.files.flatMap(({ tick, subjects }) =>
      subjects.filter(s => s.control).map(s => ({ tick, subject: s.name, control: s.control }))) : undefined
    const result = { browser: browser.version(), build, viewport, route, overlaps, ...report }
    writeFileSync(join(folder, 'report.json'), JSON.stringify(result, null, 2) + '\n')
    const summary = { build, size, route, blocked: report.blocked, projectedOverlaps: overlaps?.length }
    console.log(JSON.stringify(summary))
    if (report.blocked.length || overlaps?.length) failures.push(size)
  }
  if (failures.length) {
    console.error('Touch controls obscure play at ' + failures.join(', ') + '. See each viewport’s report.json.')
    process.exitCode = 1
  }
} finally {
  await browser?.close()
  await server.close()
}
