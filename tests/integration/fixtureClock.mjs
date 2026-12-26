export async function observeFixture(page) {
  // Record the input and first public packet of each reset without changing
  // the original call, memory, result, engine or background worker.
  await page.route('**/wasm/studio.mjs', route => route.fulfill({
    contentType: 'text/javascript',
    body: `
      import init from './studio.mjs?observed'
      export default async function (...args) {
        const game = await init(...args)
        if (typeof window === 'undefined') return game
        window.resets = []
        const reset = game._tt_reset
        game._tt_reset = seed => {
          const pointer = reset(seed)
          const offset = pointer / 8
          window.resets.push({ seed, packet: Array.from(game.HEAPF64.slice(offset, offset + 39)) })
          return pointer
        }
        return game
      }`
  }))

  // Accelerate only the display clock during the unattended match. Supply
  // Space through keyboard events when the actual score overlay cues a serve.
  await page.addInitScript(() => {
    const schedule = window.requestAnimationFrame.bind(window)
    const queued = new Map()
    let frame = 0, clock = 0
    window.requestAnimationFrame = cb => { queued.set(++frame, cb); return frame }
    window.cancelAnimationFrame = id => queued.delete(id)
    function flush() {
      for (let i = 0; i < (window.playFixture ? 40 : 1); ++i) {
        if (document.querySelector('dialog[open]')) window.playFixture = false
        if (window.playFixture && document.querySelector('.tt-cue')?.textContent.includes('Serve')) {
          for (const type of ['keydown', 'keyup']) {
            window.dispatchEvent(new KeyboardEvent(type, { code: 'Space', key: ' ', bubbles: true, cancelable: true }))
          }
        }
        const batch = [...queued.values()]
        queued.clear()
        clock += (window.playFixture ? 4 : 1) * 1000 / 60
        for (const run of batch) run(clock)
      }
      schedule(flush)
    }
    schedule(flush)
  })
}
