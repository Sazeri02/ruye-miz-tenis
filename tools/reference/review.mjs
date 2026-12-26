// Replay real simulation commands through the application. No pose is injected.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { release, trace } from './pilot.mjs'
import { coverage, due } from './coverage.mjs'
import { projected } from './projected.mjs'
import { verifyEvents } from './service.mjs'

const [fitsPath, index, destination] = process.argv.slice(2)
assert.ok(fitsPath && index && destination, 'Supply fitted report, zero-based fit index and new private directory')
const folder = resolve(destination)
const parent = realpathSync(resolve(folder,'..'))
for (const root of [fileURLToPath(new URL('../../',import.meta.url)), process.cwd()]) {
  const rel = relative(realpathSync(root), parent)
  assert.ok(isAbsolute(rel) || rel === '..' || rel.startsWith('..'+sep), 'Keep output outside checkout')
}
const fit = JSON.parse(readFileSync(fitsPath, 'utf8')).aligned[Number(index)]
const {commands,events,end} = trace(await release(), fit, true)
const origin = Math.round((fit.origin_ticks[0] + fit.origin_ticks[1]) / 2)
const start = Math.max(0, origin - 240)
mkdirSync(folder,{mode:0o700})

function begin(engine) {
  const {seed, commands, start} = window.courtReview
  const packet = ([moveX,moveZ,aimX,aimZ,power,spin,swing,serve]) =>
    ({moveX,moveZ,aimX,aimZ,power,spin,swing:!!swing,serve:!!serve})
  // Fast-forward native state only. Give presentation one second of preroll.
  const reset = engine.reset
  engine.reset = () => {
    let s = reset(seed)
    for (let i = 0; i < start; ++i) s = engine.step(packet(commands[i])).state
    return s
  }
  const pilot = {
    input(c, state) {
      if (state.tick < commands.length) Object.assign(c, packet(commands[state.tick]))
    },
    event({tick,kind,side,position:p}) {
      window.courtReview.events.push({tick,kind,side,point:[p.x,p.y,p.z]})
    },
  }
  window.courtReview.pilot = pilot
}

const server = await createServer({
  configFile: false, logLevel: 'error', server: {host:'127.0.0.1'},
  plugins: [{
    name: 'reference-playback', enforce: 'pre',
    transform(source,id) {
      if (!id.endsWith('/src/app/main.ts')) return
      const loop = 'const loop = createLoop('
      const hook = 'modules.push(paddles(ctx))'
      const post = 'canvas.dataset.presented = String(result.tick)'
      if ([loop,post,hook].some(s => source.split(s).length !== 2)) throw Error('Check app instrumentation points')
      return source.replace(loop, ';(' + begin.toString() + ')(engine)\n' + loop)
        .replace(hook, hook + '\nmodules.push(window.courtReview.pilot)')
        .replace(post, post + '\n;(' + projected.toString() + ')(result.tick,ctx)')
    },
  }],
})
let browser
try {
  await server.listen()
  browser = await chromium.launch({executablePath: process.env.CHROME || '/usr/bin/chromium',
    args:['--enable-unsafe-swiftshader']})
  const page = await browser.newPage({viewport:{width:640,height:360}})
  const errors = []
  page.on('pageerror', e=>errors.push(e.message))
  await page.addInitScript(data => {window.courtReview = data},
    {seed:fit.seed, commands, start, events:[]})
  await page.clock.install({time:new Date('2026-01-01T00:00:00Z')})
  await page.clock.pauseAt(new Date('2026-01-01T00:00:02Z'))
  await page.goto(server.resolvedUrls.local[0] + '?render=low')
  await page.waitForSelector('canvas[data-presenter]',{state:'attached'})
  await page.clock.fastForward(20)
  const captures = []
  for (let i=-49; i<=162; ++i) {
    await page.clock.fastForward(20)
    if (errors.length) throw Error(errors.join('\n'))
    const tick = await page.evaluate(() => window.framing?.at(-1)?.tick)
    if (tick === undefined) continue
    for (const item of due(captures,tick,origin,fit)) {
      await page.screenshot({path:join(folder,item.name),timeout:60000})
      captures.push({...item,tick})
    }
  }
  const result = await page.evaluate(() => ({
    frames:window.framing, events:window.courtReview.events,
  }))
  const codes = ['paddle','table','net','floor','serve','point','let','game','match']
  const actual = result.events.filter(e => e.tick >= Math.floor(fit.origin_ticks[0]) && e.tick <= end)
  assert.equal(actual.length, events.length)
  const agreement = verifyEvents(events.map(e=>({...e,kind:codes[e.kind]})),actual)
  const brackets = coverage(result.frames,fit)
  assert.equal(captures.length,7)
  for (const row of brackets)
    assert.equal(captures.find(c=>c.target === row.hit)?.tick,row.after)
  writeFileSync(join(folder,'review.json'),JSON.stringify({...result,fit,origin,agreement,captures,brackets}))
  console.log({agreement,frames:result.frames.length,brackets})
} finally {
  await browser?.close()
  await server.close()
}
