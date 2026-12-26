// Supply a standard controller through the same browser API as a physical pad.
// A paused desk keeps processing input while its native match tick stands still.
export async function controller(page) {
  await page.addInitScript(() => {
    const pad = {
      id: 'test', connected: true, index: 0, mapping: 'standard', axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 16 }, () => ({ pressed: false, value: 0 }))
    }
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] })
  })
  return async (button, count = 1) => {
    for (let i = 0; i < count; i++) {
      await page.evaluate(async index => {
        const pad = navigator.getGamepads()[0]
        for (const pressed of [true, false]) {
          pad.buttons[index] = { pressed, value: Number(pressed) }
          // Wait for a full input sampling interval even if the preceding
          // callback ran after the game's frame hook.
          await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        }
      }, button)
    }
  }
}
