// Run from the project root after npm run wasm.
import { writeFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 4185 } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()) })
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForFunction(() => Number(document.querySelector('canvas[data-tick]')?.dataset.tick) > 0,
    undefined, { timeout: 60000 })
  for (const reducedMotion of ['no-preference', 'reduce']) {
    await page.emulateMedia({ reducedMotion })
    const results = await page.evaluate(async () => {
      const { portrait } = await import('/tests/vfx/portrait.ts')
      const { tracking } = await import('/tests/vfx/tracking.ts')
      const { broadside } = await import('/tests/vfx/broadside.ts')
      const { screen } = await import('/tests/vfx/screen.ts')
      const { tableFraction, changed, lostCore, drive, fastDrive } = broadside()
      const compact = broadside(.8)
      return { tableFraction, changed, lostCore, drive, fastDrive, compact: compact.changed,
        portrait: portrait(), court: portrait(true), shots: tracking(), desktop: screen(), mobile: screen(390, 844) }
    })
    console.log(reducedMotion, results)
  }
  if (process.argv.includes('--court')) {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    const prefix = process.env.VFX_CAPTURE
    const { sweep, images } = await page.evaluate(async capture => {
      const { courtSweep } = await import('/tests/vfx/court.ts')
      const images = []
      const save = (id, canvas) => images.push([id, canvas.toDataURL('image/png').split(',')[1]])
      return { sweep: courtSweep(capture ? save : undefined), images }
    }, !!prefix)
    console.log('court sweep', JSON.stringify(sweep))
    for (const [id, png] of images)
      await writeFile(prefix + id + '.png', Buffer.from(png, 'base64'))
  }
  if (process.argv.includes('--review')) {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    console.log('native review', await page.evaluate(async () => {
      const { nativeReview } = await import('/tests/vfx/native.ts')
      return nativeReview()
    }))
  }
  if (process.argv.includes('--streak')) {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    for (const shot of ['drive', 'impact']) {
      const { frames, png } = await page.evaluate(async shot => {
        const { streakFrames } = await import('/tests/vfx/streak.ts')
        return streakFrames(shot)
      }, shot)
      console.log(shot, frames)
      if (process.env.VFX_CAPTURE)
        await writeFile(process.env.VFX_CAPTURE + shot + '.png', Buffer.from(png, 'base64'))
    }
  }
  if (errors.length) throw new Error(errors.join('\n'))
} finally {
  await browser?.close()
  await server.close()
}
