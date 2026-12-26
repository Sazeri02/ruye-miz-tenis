import { chromium } from 'playwright-core'
import { preview } from 'vite'
import assert from 'node:assert/strict'

const server = await preview({ preview: { host: '127.0.0.1', port: 4191 } })
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/chromium', args: ['--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({viewport:{width:640,height:360}})
  page.setDefaultTimeout(60000)
  await page.addInitScript(() => {
    window.draws = 0
    const api = WebGL2RenderingContext.prototype
    const fence = api.fenceSync
    api.fenceSync = function (...args) {
      window.draws++
      return fence.call(this, ...args)
    }
  })
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForFunction(() => Number(document.querySelector('canvas')?.dataset.presented)>0)
  await page.keyboard.press('Escape')
  await page.getByRole('dialog',{name:'Match paused'}).waitFor()
  await page.waitForFunction(() => {
    const data = document.querySelector('canvas').dataset
    return data.presented === data.tick && data.paused === 'true'
  })
  const baseline = await page.evaluate(async () => {
    const tick = document.querySelector('canvas').dataset.tick
    const start = window.draws
    for (let i=0;i<32;i++) await new Promise(requestAnimationFrame)
    return {tick, start, extra:window.draws-start}
  })
  console.log(baseline)
  assert.ok(baseline.extra <= 1)
  assert.equal(await page.locator('canvas').getAttribute('data-tick'), baseline.tick)
  if (process.env.CAPTURE) await page.screenshot({path:process.env.CAPTURE+'pause.png'})
  await page.getByRole('button',{name:'Resume'}).click()
  await page.waitForFunction(tick => Number(document.querySelector('canvas').dataset.presented)>Number(tick),baseline.tick)
  if (process.env.CAPTURE) await page.screenshot({path:process.env.CAPTURE+'resume.png'})
} finally {
  await browser?.close()
  await server.close()
}
