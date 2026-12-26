// Load the checkout's key map and real control state machine. Hold Space
// for 75 ms and a rally key for 25 ms, sampling each 240 Hz tick.
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'

export async function keyboard() {
  const { createServer } = await import(pathToFileURL('node_modules/vite/dist/node/index.js'))
  const server = await createServer({ appType: 'custom', server: { middlewareMode: true, hmr: false },
    optimizeDeps: { noDiscovery: true, include: [] } })
  const { PlayerInput, commandFor, keyboardLayout } = await server.ssrLoadModule('/src/controls/index.ts')
    .finally(() => server.close())

  return (key, edge) => {
    const controls = new PlayerInput()
    return (tick, phase) => {
      const time = (tick - 1) * 1000 / 240
      const press = (code, down) => {
        assert.ok(keyboardLayout[code], 'no binding for ' + code)
        controls.button('keyboard', code, keyboardLayout[code], down, time)
      }
      if (tick === 1 || tick === 19) press('Space', tick === 1)
      if (tick === edge - 6 || tick === edge) press(key, tick !== edge)
      const c = commandFor(controls.sample(time), { phase, server: 0 })
      assert.equal(c.swing, tick === edge)
      assert.equal(c.serve, tick === 19)
      return [c.moveX, c.moveZ, c.aimX, c.aimZ, c.power, c.spin, +c.swing, +c.serve]
    }
  }
}
