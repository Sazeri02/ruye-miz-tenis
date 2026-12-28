// Run after npm run release. Replay a tap serve and a 120 ms block on
// the first wide reply. Sample the standard gamepad reader with synthetic
// right-stick values, including the dead zone. No physical HID required.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import init from '../../dist/wasm/studio.mjs'

const server = await createServer({ server: { middlewareMode: true, hmr: false },
  optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom' })
try {
  const { PlayerInput, gamepadReader, commandFor } = await server.ssrLoadModule('/src/controls/index.ts')
  const { decode } = await server.ssrLoadModule('/src/app/engine.ts')
  const game = await init()
  const hz = game._tt_hz()
  const idle = [0,0,0,0,0,0,0,0]

  function block(stick) {
    const input = new PlayerInput(), pad = gamepadReader(input)
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
    const device = { id: 'standard', index: 0, connected: true, mapping: 'standard', axes: [0,0,0,0], buttons }
    pad.poll([device], 0)
    let state = decode(game.HEAPF64, game._tt_reset(0)).state
    let aim, hit = false
    for (let tick = 1; tick <= 650; ++tick) {
      let command = idle
      // The same release ticks as the keyboard replay. Only aim varies.
      if (tick === 29 || tick === 433) {
        const serve = tick === 29, button = buttons[serve ? 5 : 4]
        const end = tick * 1000 / hz
        device.axes[2] = serve ? 0 : stick
        button.pressed = true
        pad.poll([device], serve ? end : end - 120)
        button.pressed = false
        pad.poll([device], end)
        const c = commandFor(input.sample(end), state)
        assert.equal(c.serve, serve)
        assert.equal(c.swing, !serve)
        if (c.swing) aim = c.aimX
        command = [c.moveX, c.moveZ, c.aimX, c.aimZ, c.power, c.spin, +c.swing, +c.serve]
      }
      const frame = decode(game.HEAPF64, game._tt_step(...command))
      state = frame.state
      for (const e of frame.events) {
        if (hit) return { aim, landed: e.kind === 'table' && e.side === 1, x: e.position.x }
        if (aim !== undefined && e.kind === 'paddle' && e.side === 0) hit = true
      }
    }
    assert.fail('No surface after block at stick X ' + stick)
  }

  const unique = []
  for (let i = -100; i <= 100; i++) {
    const sample = block(i / 100)
    const previous = unique.at(-1)
    if (previous && sample.aim === previous.aim) assert.deepEqual(sample, previous)
    else {
      if (previous) assert.ok(sample.aim > previous.aim)
      unique.push(sample)
    }
  }
  const landed = unique.filter(s => s.landed)
  const steps = landed.slice(1).map((s, i) => s.x - landed[i].x)
  console.info({ commands: unique.length, landed: landed.length, min: Math.min(...steps), max: Math.max(...steps) })
  assert.ok(unique.length > 100)
  assert.equal(landed.length, unique.length)
  assert.ok(landed[0].x < -.1 && landed.at(-1).x > .5)
  assert.ok(steps.every(dx => dx > 0 && dx < .02))
} finally { await server.close() }
