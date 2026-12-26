// Shared by the built-page capture and the diagnostic development server.
// Call once per 20 ms step, immediately before advancing the browser clock.
export async function diagonal(keyboard, ms) {
  if (ms === 120) await keyboard.press('Space')
  if (ms === 620) await keyboard.down('s')
  if (ms === 840) await keyboard.down('d')
  if (ms === 1260) await keyboard.up('d')
  if (ms === 1520) await keyboard.up('s')
}
