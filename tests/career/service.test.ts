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

it('a held serve has the same target and charge as its release in the same frame', () => {
  const career = createModule({} as StudioContext)
  career.start({ name: 'Sia', style: 'balanced', hand: 'right' })
  career.trainPlan(['precision', 'rest'])
  career.beginMatch()
  let jumps = 0
  let deltaPower = 0
  let deltaDepth = 0
  for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) {
    for (const trim of [-1, 0, 1]) for (let ms = 0; ms <= 360; ms += 30) {
      const pad = new PlayerInput()
      pad.analog('gamepad', { x: 0, y: 0 }, { x, y }, trim, 0)
      pad.button('gamepad', 'serve', 'serve', true, 0)
      const held = commandFor(pad.sample(ms), ready)
      pad.button('gamepad', 'serve', 'serve', false, ms)
      const released = commandFor(pad.sample(ms), ready)
      expect(held.serve).toBe(false)
      expect(released.serve).toBe(true)
      career.input!(held, ready)
      career.input!(released, ready)
      if (held.aimX !== released.aimX || held.aimZ !== released.aimZ ||
          held.power !== released.power || held.spin !== released.spin) jumps++
      deltaPower = Math.max(deltaPower, Math.abs(held.power - released.power))
      deltaDepth = Math.max(deltaDepth, Math.abs(held.aimZ - released.aimZ))
    }
  }
  expect({ jumps, deltaPower, deltaDepth }).toEqual({ jumps: 0, deltaPower: 0, deltaDepth: 0 })
  career.dispose!()
})

it('preserves a neutral blade while spin practice strengthens both signs of trim', () => {
  function trims(drill: 'spin' | 'rest') {
    const career = createModule({} as StudioContext)
    career.start({ name: 'Sia', style: 'balanced', hand: 'right' })
    career.trainPlan([drill, 'rest'])
    career.beginMatch()
    const mapped = Array.from({ length: 201 }, (_, i) => {
      const cmd = { serve: true, swing: false, spin: (i - 100) / 100, power: .5, aimX: 0, aimZ: 1, moveX: 0, moveZ: 0 }
      career.input!(cmd, ready)
      return cmd.spin
    })
    career.dispose!()
    return mapped
  }
  const base = trims('rest')
  const trained = trims('spin')
  expect(trained[0]).toBeLessThan(base[0])
  expect(trained[200]).toBeGreaterThan(base[200])
  for (let i = 1; i <= 200; i++) {
    expect(trained[i]).toBeGreaterThan(trained[i - 1])
    expect(Math.abs(trained[i])).toBeCloseTo(Math.abs(trained[200 - i]), 12)
    if (i !== 100) expect(Math.abs(trained[i])).toBeGreaterThan(Math.abs(base[i]))
    else expect(trained[i]).toBe(0)
  }
})

it('keeps service targets intact while precision training extends rally placement', () => {
  function placement(drill: 'precision' | 'rest') {
    const career = createModule({} as StudioContext)
    career.start({ name: 'Sia', style: 'attack', hand: 'right' })
    career.trainPlan([drill, 'rest'])
    career.beginMatch()
    const target = { aimX: -.88, aimZ: .66, power: .45, spin: 0, moveX: 0, moveZ: 0 }
    const serve = { ...target, serve: true, swing: false }
    career.input!(serve, ready)
    expect([serve.aimX, serve.aimZ]).toEqual([target.aimX, target.aimZ])
    const rally = { ...target, serve: false, swing: true }
    career.input!(rally, { ...ready, phase: 'rally' })
    career.dispose!()
    return rally
  }
  const base = placement('rest')
  const trained = placement('precision')
  expect(trained.aimX).toBeLessThan(base.aimX)
  expect(trained.aimZ).toBeGreaterThan(base.aimZ)
})

it('keeps analogue setup speed while footwork practice still helps during receiving and rallies', () => {
  function movement(drill: 'footwork' | 'rest') {
    const career = createModule({} as StudioContext)
    career.start({ name: 'Sia', style: 'balanced', hand: 'right' })
    career.trainPlan([drill, 'rest'])
    career.beginMatch()
    const input = new PlayerInput()
    input.analog('gamepad', { x: .45, y: -.17 }, { x: .1, y: 0 }, 0, 0)
    const move = commandFor(input.sample(20), ready)
    const setup = { ...move }
    const receiving = { ...move }
    const rally = { ...move }
    career.input!(setup, ready)
    career.input!(receiving, { ...ready, server: 1 })
    career.input!(rally, { ...ready, phase: 'rally' })
    expect(move.moveX).toBeGreaterThan(0)
    expect(move.moveZ).toBeGreaterThan(0)
    expect(setup.moveX).toBe(move.moveX)
    expect(setup.moveZ).toBe(move.moveZ)
    expect(receiving.moveX).toBeLessThan(move.moveX)
    expect(rally.moveZ).toBeLessThan(move.moveZ)
    career.dispose!()
    return [receiving.moveX, rally.moveZ]
  }
  const base = movement('rest')
  const trained = movement('footwork')
  expect(trained[0]).toBeGreaterThan(base[0])
  expect(trained[1]).toBeGreaterThan(base[1])
})
