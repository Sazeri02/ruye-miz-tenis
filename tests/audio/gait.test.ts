import { expect, it } from 'vitest'
import { Gait } from '../../src/audio/gait'
import { HZ } from '../../src/contracts'

function lane(speed: number, stepsPerFrame: number) {
  const gait = new Gait()
  const contacts: number[] = []
  for (let i = 0; i <= HZ; i++) {
    const p = { x: i / HZ * speed, y: 0, z: 2 }
    if (gait.observe(i, p, true) !== undefined) contacts.push(i)
    // Host frame repeats the last physical state when a frame is presented.
    if (i % stepsPerFrame === 0) expect(gait.observe(i, p, true)).toBeUndefined()
  }
  return contacts
}

it('estimates soft shuffles and running cadence from the native root speed', () => {
  expect(lane(0, 6)).toEqual([])
  expect(lane(0.8, 6)).toEqual([75, 149, 223])
  expect(lane(3, 10)).toEqual([40, 80, 119, 159, 199, 238])
  expect(lane(3, 10)).toEqual(lane(3, 2))
})

it('avoids contacts from seeks, teleportation, gaps and outside rallies', () => {
  const gait = new Gait()
  for (const tick of [0, 1, 10, 11, 14, 199, 3, 4, 37, 97]) {
    expect(gait.observe(tick, { x: tick * 2, y: 0, z: 2 }, true)).toBeUndefined()
  }
  for (let i = 0; i < HZ; i++) {
    expect(gait.observe(i, { x: i * 0.01, y: 0, z: 2 }, false)).toBeUndefined()
  }
})

it('reserves high-load footing for a crossover or significant braking', () => {
  const gait = new Gait()
  const flags: boolean[] = []
  let x = 0
  for (let tick = 0; tick <= 240; tick++) {
    x += (tick < 120 ? 1 : 3) / 240
    const landing = gait.observe(tick, { x, y: 0, z: 2 }, true)
    if (landing) flags.push(landing.loaded)
  }
  expect(flags[0]).toBe(false)
  expect(flags.slice(1).every(Boolean)).toBe(true)
  expect(flags.length).toBeGreaterThan(3)
})

it('alternates estimated support across the root in either direction', () => {
  for (const sign of [1, -1]) {
    const gait = new Gait()
    const offsets = []
    for (let i = 0; i <= HZ; i++) {
      const foot = gait.observe(i, { x: sign * i / HZ, y: 0, z: sign * 2 }, true)
      if (foot) offsets.push(foot.lateral)
    }
    expect(offsets).toEqual([0.285 * sign, -0.285 * sign, 0.285 * sign])
  }
})

it('suppresses split-step shuffles on a slow receiver unless a swing intervenes', () => {
  function firstLanding(swing: boolean) {
    const gait = new Gait()
    gait.split(0)
    if (swing) gait.stroke(0)
    for (let tick = 0; tick < 150; tick++) {
      const contact = gait.observe(tick, { x: tick / 300, y: 0, z: 2 }, true)
      if (contact && !contact.plant) return tick
    }
  }
  expect(firstLanding(false)).toBe(111)
  expect(firstLanding(true)).toBe(75)
})

it('adds one centred low-load plant on estimated landing and none during flight', () => {
  const gait = new Gait()
  const contacts = []
  for (let tick = 0; tick <= 80; tick++) {
    if (tick === 8) gait.split(tick)
    const event = gait.observe(tick, { x: 0, y: 0, z: -2 }, true)
    if (event) contacts.push([tick, event.lateral, event.loaded, event.plant])
  }
  expect(contacts).toEqual([[35, 0, false, true]])
})

it('preserves grounded cadence when acceleration disproves a requested flight', () => {
  const contacts = (cue: boolean) => {
    const gait = new Gait()
    const result = []
    let x = 0
    for (let tick = 0; tick <= 180; tick++) {
      if (cue && tick === 12) gait.split(tick)
      x += (tick < 23 ? 0.8 : 1.2) / HZ
      const landing = gait.observe(tick, { x, y: 0, z: 2 }, true)
      if (landing) result.push([tick, landing.plant])
    }
    return result
  }
  expect(contacts(true)).toEqual(contacts(false))
})

it('does not alternate onto the opposite foot when both are about to settle', () => {
  function trial(brake: boolean) {
    const gait = new Gait()
    let x = 0
    const ticks = []
    for (let i = 0; i <= 84; i++) {
      x += (i < 73 || !brake ? 0.8 : Math.max(0, 0.8 - 0.09 * (i - 72))) / HZ
      if (gait.observe(i, { x, y: 0, z: 2 }, true)) ticks.push(i)
    }
    return ticks
  }
  expect(trial(false)).toEqual([75])
  expect(trial(true)).toEqual([])
})

it('blends adhesion through the crossover threshold and retains hard braking', () => {
  const grip = (speed: number, braking = false) => {
    const gait = new Gait()
    let x = 0
    for (let tick = 0; tick < HZ; tick++) {
      if (braking && tick >= 45) speed = Math.max(0, speed - 14 / HZ)
      x += speed / HZ
      const hit = gait.observe(tick, { x, y: 0, z: 2 }, true)
      if (hit) return hit.slip
    }
    throw Error('No landing')
  }
  expect(grip(1)).toBe(0)
  expect(grip(3.7)).toBe(1)
  expect(grip(2.76) - grip(2.74)).toBeLessThan(0.03)
  expect(grip(2.5, true)).toBeGreaterThan(grip(2.5))
})
