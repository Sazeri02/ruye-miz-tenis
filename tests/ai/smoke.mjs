// Run after npm run release with Node >= 22.18.
import assert from 'node:assert/strict'
import createStudio from '../../public/wasm/studio.mjs'
import { createModule } from '../../src/ai/index.ts'

const wasm = await createStudio()
const cpu = createModule({})
assert.equal(cpu.input, undefined)
const state = {
  tick: 0, score: [0, 0], phase: 'ready', server: 1,
  players: [{position:{x:0, z:1.96}}, {position:{x:0, z:-1.96}}],
  ball: {position:{x:0,y:1,z:1.7}}
}
cpu.bind(wasm, 372198, 'advanced', 1)
const commands = []
for (; state.tick < 240; state.tick++) {
  const command = cpu.command(state)
  if (command.serve) commands.push(state.tick)
}
assert.equal(commands.length, 1)
assert.ok(commands[0] >= 163 && commands[0] <= 211)
state.phase = 'rally'
let swings = 0
for (let i = 0; i < 170; i++, state.tick++) {
  const t = i / 240
  const incoming = Math.max(0,t-.35)
  state.ball.position = {
    x: t, z: 1.65 - 7*t + .56*incoming,
    y: incoming ? .78 + 2.3*incoming - 4.905*incoming**2 : 1.10 + .8*t - 4.905*t**2
  }
  const command = cpu.command(state)
  if (command.swing) {
    assert.ok(command.aimZ > 0 && command.power > 0)
    swings++
  }
  state.players[1].position.x += command.moveX / 80
}
assert.equal(swings, 1)
cpu.changeEnds()
state.server = 0
state.phase = 'ready'
let services = 0
for (let tick = 0; tick < 240; tick++, state.tick++) {
  const c = cpu.command(state)
  if (c.serve) {
    assert.ok(c.aimZ < 0)
    services++
  }
}
assert.equal(services, 1)
cpu.dispose()
assert.throws(() => cpu.command(state))
console.log('Studio WASM + TS command path passed for serve and rally')

cpu.bind(wasm, 93, 'advanced', 1)
state.server = 1
state.phase = 'ready'
let edges = 0
for (let tick = 0; tick < 700; tick++, state.tick++) {
  if (tick === 280 || tick === 512) continue
  if (cpu.command(state).serve) edges++
}
assert.equal(edges, 1)
state.phase = 'rally'
state.players[1].position.x = Infinity
const neutral = cpu.command(state)
assert.equal(neutral.moveX, 0)
state.players[1].position.x = .6
state.tick++
assert.ok(cpu.command(state).moveX < 0)
console.log('Skipped delivery and recovery passed via TS/WASM')
