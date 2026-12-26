import { expect, it } from 'vitest'
import type { InputCommand, Snapshot, StudioContext } from '../../src/contracts'
import { createModule } from '../../src/career'
import { commandFor } from '../../src/controls/commands'
import { PlayerInput } from '../../src/controls/input'

const ready = { tick: 0, phase: 'ready', server: 0 } as Snapshot
const touch = (c: InputCommand) => c.serve && c.aimZ > .54 && c.power < .40

it.each(['attack', 'control', 'balanced'] as const)('maintains touch-serve intent across charge lengths for %s', style => {
  const career = createModule({} as StudioContext)
  career.start({ name: 'Mina', style, hand: 'left' })
  career.trainPlan(['precision', 'rest'])
  career.beginMatch()
  let short = 0
  let hard = 0
  let prev = -1
  for (let ms = 0; ms <= 360; ms += 5) {
    const player = new PlayerInput()
    player.button('keyboard', 'aim', 'short', true, 0)
    player.button('keyboard', 'serve', 'serve', true, 0)
    player.button('keyboard', 'serve', 'serve', false, ms)
    const raw = commandFor(player.sample(ms), ready)
    const rated = { ...raw }
    career.input!(rated, ready)
    expect(raw.serve).toBe(true)
    expect(touch(rated)).toBe(touch(raw))
    expect(rated.power).toBeGreaterThan(prev)
    expect(rated.power).toBeLessThanOrEqual(raw.power)
    prev = rated.power
    if (touch(rated)) short++
    if (raw.power > rated.power) hard++
  }
  expect(short).toBeGreaterThan(0)
  expect(hard).toBeGreaterThan(0)
  career.dispose!()
})
