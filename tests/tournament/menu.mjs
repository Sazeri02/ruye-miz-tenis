// Test-only Vite probe forwards the real UI factory and retains the two private
// menu actions. No changes to app, menu, native events or the production bundle.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createServer } from 'vite'

const probe = {
  name: 'tournament-menu-probe',
  enforce: 'pre',
  resolveId(id, importer) {
    if (importer?.endsWith('/src/app/main.ts') && id.endsWith('/ui/index.ts')) return '\0test-menu'
  },
  load(id) {
    if (id === '\0test-menu') return `
      import { createModule as install } from '/src/ui/index.ts'
      export function createModule(ctx, options) {
        window.menuActions = options.actions
        return install(ctx, options)
      }
    `
  },
}

const server = await createServer({ plugins: [probe], server: { host: '127.0.0.1', port: 4185 } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium', args: ['--enable-unsafe-swiftshader'],
  })
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(server.resolvedUrls.local[0])
  await page.waitForFunction(() => window.menuActions && Number(document.querySelector('canvas')?.dataset.tick) > 100)
  await page.keyboard.press('Escape')
  await page.getByRole('dialog', { name: 'Match paused' }).waitFor()
  const opening = await page.evaluate(async () => {
    const { launchTournament, Tour, tournamentModule } = await import('/src/tournament/index.ts')
    const { field, spec } = await import('/tests/tournament/fixture.ts')
    const root = document.getElementById('app')
    const tour = new Tour('p8', field(8), spec.startsAt, 5)
    const match = await launchTournament(root, window.menuActions, tour)
    return { ids: match.ids, active: tournamentModule(root).activeMatchId, id: match.id }
  })
  assert.deepEqual(opening.ids, ['p8', 'p1'])
  assert.equal(opening.id, opening.active)
  await page.getByRole('button', { name: 'Resume', exact: true }).click()
  await page.waitForFunction(() => document.querySelector('canvas')?.dataset.paused === 'false')
  assert.deepEqual(errors, [])
  console.log('Menu root, pause and launch passed', opening)
} finally {
  await browser?.close()
  await server.close()
}
