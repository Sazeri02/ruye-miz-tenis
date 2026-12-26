// Exercise the standard gamepad reader and release WASM. These are
// synthetic HID samples, not physical controller latency measurements.
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import init from '../../dist/wasm/studio.mjs'
const vite = await createServer({ server: { middlewareMode: true, hmr: false },
  optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom' })
try {
  const { PlayerInput, gamepadReader, commandFor } = await vite.ssrLoadModule('/src/controls/index.ts')
  const { decode } = await vite.ssrLoadModule('/src/app/engine.ts')
  const game = await init()
  function serve(charge, aim, depth, trim) {
    const reader = new PlayerInput()
    const pad = gamepadReader(reader)
    const state = decode(game.HEAPF64,game._tt_reset(0)).state
    const buttons = Array.from({length:17}, () => ({pressed:false,value:0}))
    const device = { id:'standard', index:0, connected:true, mapping:'standard', axes:[0,0,0,0], buttons }
    pad.poll([device], 0)
    buttons[trim < 0 ? 6 : 7].value = Math.abs(trim)
    if (depth) buttons[depth < 0 ? 12 : 13].pressed = true
    if (aim) buttons[aim < 0 ? 14 : 15].pressed = true
    buttons[5].pressed = true
    pad.poll([device], 5)
    buttons[5].pressed = false
    pad.poll([device], 5+charge)
    const cmd = commandFor(reader.sample(5+charge), state)
    assert.ok(cmd.serve && !cmd.swing)
    let rotation
    for (let t=1;t<550;t++) {
      const ptr = t === 1 ? game._tt_step(0,0,cmd.aimX,cmd.aimZ,cmd.power,cmd.spin,0,1)
                          : game._tt_step(0,0,0,0,0,0,0,0)
      const i = ptr/8, p = game.HEAPF64
      for (let n=0;n<p[i+38];n++) {
        const j = i+39+7*n
        if (p[j+1]===0 && p[j+2]===0) rotation = p[i+15]
        if (p[j+1]===1 && p[j+2]===1) return { rotation, spin:cmd.spin, landed:true }
        if (p[j+1]===2 || p[j+1]===5) return { rotation, spin:cmd.spin, landed:false }
      }
    }
    throw Error('serve timed out')
  }
  let total = 0, signed = 0, ordered = 0, landed = 0, maxNeutral = 0
  const failed = []
  for (const charge of [0,90,180,270,360]) for (const aim of [-1,0,1]) for (const depth of [-1,0,1]) {
    let previous = Infinity
    for (let k=-10;k<=10;k++) {
      const {rotation,spin,landed:success} = serve(charge,aim,depth,k/10)
      assert.ok(Number.isFinite(rotation))
      total++
      if (success) landed++
      else failed.push({charge,aim,depth,k})
      if (spin===0) maxNeutral = Math.max(maxNeutral,Math.abs(rotation))
      else if (rotation*spin<0) signed++
      if (previous>rotation) ordered++
      previous = rotation
    }
  }
  console.log({total,signed,ordered,landed,maxNeutral})
  assert.deepEqual(failed, [])
  assert.equal(landed, 945)
  assert.equal(signed, 900)
  assert.equal(ordered, 945)
  assert.ok(maxNeutral < .0001)
} finally { await vite.close() }
