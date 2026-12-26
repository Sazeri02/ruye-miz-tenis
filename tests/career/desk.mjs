// Run after npm run release. Exercise the shipped bundle using only visible controls.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { readFile } from 'node:fs/promises'

const server = await preview({ preview: { host: '127.0.0.1', port: 5189 } })
let browser
const errors = []
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader']
  })
  const url = server.resolvedUrls.local[0] + '?career'
  async function open(setup) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    page.on('pageerror', e => errors.push(e.message))
    if (setup) await page.addInitScript(setup)
    await page.goto(url)
    await page.waitForSelector('canvas[data-tick]')
    return page
  }
  const click = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' }).click()
  const exportFile = async page => {
    const download = page.waitForEvent('download')
    await click(page, 'Download backup')
    return readFile(await (await download).path())
  }
  const restore = async (page, buffer) => {
    const chooser = page.waitForEvent('filechooser')
    await click(page, 'Restore backup')
    await (await chooser).setFiles({ name: 'career.json', mimeType: 'application/json', buffer })
  }
  const first = await open()
  await first.getByLabel('Player name').fill('Ari Nouri')
  await click(first, /^control$/i)
  await click(first, 'Start career')
  await click(first, /^Power/)
  await click(first, 'Record')
  const backup = await exportFile(first)
  await first.close()

  const second = await open(() => {
    if (sessionStorage.getItem('seeded')) return
    sessionStorage.setItem('seeded', '1')
    for (const slot of ['a', 'b']) localStorage.setItem('ruye-miz-tenis.career.v1.' + slot, 'broken')
  })
  assert.equal(await second.getByLabel('Player name').count(), 0)
  await restore(second, Buffer.from('invalid'))
  await second.getByText(/Could not restore/).waitFor()
  await restore(second, backup)
  await second.getByText('1 session left').waitFor()
  await click(second, 'Record')
  assert.deepEqual(await exportFile(second), backup)
  await click(second, 'Play')
  await click(second, /^Rest/)
  await second.reload()
  await click(second, 'Play match')
  assert.equal(await second.locator('.tt-career[open]').count(), 0)
  await second.close()

  const offline = await open(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw Error('Storage blocked') } })
  })
  await offline.getByText(/Local save unavailable/).waitFor()
  await restore(offline, backup)
  await offline.getByText('1 session left').waitFor()
  await click(offline, 'Retry')
  assert.deepEqual(await exportFile(offline), backup)
  await offline.close()
  assert.deepEqual(errors, [])
  console.log('Backup restored byte for byte in damaged and offline profiles.', backup.length, 'bytes')
} finally {
  await browser?.close()
  await server.close()
}
