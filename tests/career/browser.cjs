// Optional Playwright regression. Run against a local Vite server in an isolated context.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const events = process.env.CAREER_STREAM
  ? readFileSync(process.env.CAREER_STREAM, 'utf8').trim().split('\n').map(line => JSON.parse(line))
  : [[{ kind: 'match', side: 0 }, { phase: 'match', games: [3, 2] }]]

async function check() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true })
  try {
    const page = await browser.newPage()
    await page.goto('http://127.0.0.1:' + (process.env.VITE_PORT || '5173') + '/')
    const stage = (step, backup) => page.evaluate(async ([step, backup, stream]) => {
      const { createModule } = await import('/src/career/index.ts')
      const career = createModule({ root: document.getElementById('app') })
      const before = career.status
      if (step === 'start') {
        career.start({ name: 'Ari', hand: 'left', style: 'balanced' })
        career.train('precision')
        career.train('rest')
        career.beginMatch()
        for (const [event, state] of stream) career.event(event, state)
      } else if (step === 'damage') {
        for (const key of Object.keys(localStorage)) {
          if (key.startsWith('ruye-miz-tenis.career.')) localStorage.setItem(key, '{')
        }
      } else if (step === 'recover') {
        career.recover(backup)
      }
      return { before, state: career.state, data: career.backup() }
    }, [step, backup, events])

    const first = await stage('start')
    assert.equal(first.state.wins, 1)
    if (process.env.CAREER_STREAM) {
      assert.deepEqual(first.state.results[0].card, [[11,9], [8,11], [13,11], [9,11], [14,12]])
    }
    await page.reload()
    assert.equal((await stage('damage')).data, first.data)
    await page.reload()
    const recovered = await stage('recover', first.data)
    assert.equal(recovered.before, 'corrupt')
    assert.deepEqual(recovered.state, first.state)
    await page.reload()
    const final = await stage('load')
    assert.equal(final.data, first.data)
    assert.deepEqual(final.state, first.state)
    console.log('Career browser recovery passed after three reloads')
  } finally {
    await browser.close()
  }
}

check().catch(error => { console.error(error); process.exitCode = 1 })
