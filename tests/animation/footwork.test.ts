import { pathToFileURL } from 'node:url'
import { SkinnedMesh, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { HZ, type CreateModule, type StudioContext } from '../../src/contracts'
import { fixture } from './fixture'

const characters = Object.values(
  import.meta.glob<{ createModule: CreateModule }>('../../src/characters/index.ts', { eager: true }),
)[0]

// Sample the deformed rubber, including the first and last ticks of a step.
// An ankle or a swing flag alone cannot detect rotation across the floor.
if (characters) {
  it.each([390, 960])('keeps the skinned outsole still through low contact at width %i', (width) => {
    const { scene, animation, state, frame } = fixture()
    const skin = characters.createModule({ scene } as StudioContext)
    skin.resize!(width, 540, 1)
    const soles = animation.rigs.map(({ side }) => {
      const mesh = scene.getObjectByName('athlete-' + side)!.getObjectByName('shoes')!
      if (!(mesh instanceof SkinnedMesh)) throw Error('Missing skinned shoes')
      const bind = mesh.geometry.getAttribute('position')
      const indices = Array.from({ length: bind.count }, (_, i) => i).filter(
        (i) => bind.getY(i) < 0.01,
      )
      return { mesh, indices, last: indices.map(() => new Vector3()) }
    })
    let lowPairs = 0,
      slip = 0,
      clearance = Infinity,
      lift = 0
    const point = new Vector3()
    for (let tick = 0; tick <= 480; tick++) {
      const t = Math.min(tick / HZ, 1.5)
      for (const [side, p] of state.players.entries()) {
        const dir = side ? -1 : 1
        p.position.x = dir * 0.84 * Math.sin(t * Math.PI / 0.75)
        p.position.z = dir * (2 + 0.21 * Math.sin(t * Math.PI / 0.75))
        p.paddle.x = p.position.x + dir * 0.35
        p.paddle.z = p.position.z - dir * 0.4
      }
      frame(tick)
      skin.frame!(state, 1 / HZ, 0)
      scene.updateMatrixWorld(true)
      for (const { mesh, indices, last } of soles) {
        for (const [i, index] of indices.entries()) {
          mesh.getVertexPosition(index, point).applyMatrix4(mesh.matrixWorld)
          clearance = Math.min(clearance, point.y)
          lift = Math.max(lift, point.y)
          if (tick && Math.max(last[i].y, point.y) < 0.002) {
            lowPairs++
            slip = Math.max(slip, Math.hypot(point.x - last[i].x, point.z - last[i].z))
          }
          last[i].copy(point)
        }
      }
    }
    console.info({ width, lowPairs, clearance, slip, lift })
    expect(lowPairs).toBeGreaterThan(1000)
    expect(clearance).toBeGreaterThan(-1e-6)
    expect(lift).toBeGreaterThan(0.045)
    expect(slip).toBeLessThan(0.0001)
    skin.dispose!()
    animation.dispose!()
  })
}

it.each([1, 4, 8, 16])('lands a moving split over the new base every %i ticks', (interval) => {
  for (const side of [0, 1] as const) {
    const { state, animation, frame } = fixture()
    const dir = side ? -1 : 1
    const player = state.players[side]
    const rig = animation.rigs[side]
    const { left, right } = rig.feet
    const hit = 16
    const landing = hit + 26
    let width = 0
    for (let tick = 0; tick <= 144; tick += interval) {
      player.position.x = dir * 0.25 * Math.min(tick, landing) / HZ
      player.paddle.x = player.position.x + dir * 0.35
      if (tick === hit || tick === 80) {
        state.tick = tick
        animation.event!(
          { kind: 'paddle', side: side ? 0 : 1, tick, position: state.ball.position, speed: 7 },
          state,
        )
      }
      frame(tick)
      const span = dir * (right.anchor.x - left.anchor.x)
      if (tick <= hit + 12) expect(span).toBeCloseTo(0.64, 7)
      if (tick >= landing) {
        expect(Math.abs((left.anchor.x + right.anchor.x) / 2 - player.position.x)).toBeLessThan(0.002)
        expect(span).toBeGreaterThan(0.66)
        expect(span).toBeLessThan(0.69)
        if (!width) width = span
        expect(span).toBeCloseTo(width, 6)
      }
      expect(left.swing || right.swing).toBe(false)
      expect(rig.gripError).toBeLessThan(1e-6)
    }
    expect(rig.feet.splitLoad).toBe(0)
    animation.dispose!()
  }
})

it('drops a split cue between frames when the receiver is already pushing off', () => {
  const { animation, state, frame } = fixture()
  const { feet } = animation.rigs[0]
  const player = state.players[0]
  frame(0)
  // At 15 Hz the impact can arrive before the renderer has seen any of
  // the new motion. The interpolated roots must still veto the split.
  state.tick = 9
  animation.event!(
    { tick: 9, kind: 'paddle', side: 1, speed: 7, position: state.ball.position },
    state,
  )
  for (const tick of [16, 32, 48]) {
    player.position.x = (1.95 * tick) / HZ
    player.paddle.x = player.position.x + 0.35
    frame(tick)
    if (tick === 16) expect(feet.right.swing).toBe(true)
    expect(feet.splitLift).toBe(0)
    expect(feet.splitLoad).toBe(0)
  }
  animation.dispose!()
})

it('absorbs touchdown before rising and holds the new plants through recovery', () => {
  const { animation, frame } = fixture()
  const rig = animation.rigs[0]
  const { left, right } = rig.feet
  frame(0)
  rig.feet.split(1)
  const heights: number[] = []
  const touchdown = 27
  const anchors = [new Vector3(), new Vector3()]
  for (let tick = 1; tick <= 60; tick++) {
    frame(tick)
    heights[tick] = rig.hips.position.y
    for (const [i, foot] of [left, right].entries()) {
      if (tick === touchdown) anchors[i].copy(foot.anchor)
      if (tick > touchdown) expect(foot.anchor.distanceTo(anchors[i])).toBeLessThan(1e-7)
    }
  }
  expect(heights[touchdown + 5]).toBeLessThan(heights[touchdown] - 0.002)
  expect(heights[55]).toBeGreaterThan(heights[touchdown] + 0.018)
  animation.dispose!()
})

// Replay the actual ?wasm&move&tickrate inspector commands. Sampling
// consecutive ticks also catches a re-launch on the landing tick itself.
it.skipIf(process.env.ANIMATION_RELEASE !== '1')(
  'bounds foot speed, lateral order and plant time through full-speed cuts',
  async () => {
    const { decode } = await import('../../src/app/engine')
    const url = pathToFileURL('dist/wasm/studio.mjs').href
    const { default: init } = await import(/* @vite-ignore */ url)
    const wasm = await init()
    const { animation, state, frame } = fixture()
    Object.assign(state, decode(wasm.HEAPF64, wasm._tt_reset(0)).state)
    frame(0)
    const rig = animation.rigs[0]
    const tracks = [rig.leftLeg, rig.rightLeg].map((leg, i) => ({
      leg,
      foot: i ? rig.feet.right : rig.feet.left,
      last: leg.end.getWorldPosition(new Vector3()),
      start: -Infinity,
      landed: -Infinity,
    }))
    const point = new Vector3()
    let speed = 0,
      minimum = Infinity,
      maximum = 0,
      support = Infinity,
      bank = 0,
      longest = 0,
      flight = 0,
      steps = 0
    for (let tick = 1; tick <= 960; tick++) {
      const x = tick < 136 ? 1 : tick < 440 ? -1 : tick < 532 ? 1 : tick < 712 ? -1 : 0
      const pointer = wasm._tt_step(x, 0, 0, 0, 0.55, 0, 0, 0)
      Object.assign(state, decode(wasm.HEAPF64, pointer).state)
      frame(tick)
      let high = 0
      for (const track of tracks) {
        const { foot, leg, last } = track
        leg.end.getWorldPosition(point)
        speed = Math.max(speed, last.distanceTo(point) * HZ)
        last.copy(point)
        if (foot.start !== track.start) {
          support = Math.min(support, foot.start - track.landed)
          track.start = foot.start
          track.landed = foot.start + foot.duration
          steps++
        }
        bank = Math.max(bank, Math.abs(point.setFromMatrixColumn(leg.end.matrixWorld, 0).y))
        const toe = point.set(0, -0.083, -0.2).applyMatrix4(leg.end.matrixWorld).y
        const heel = point.set(0, -0.083, 0.085).applyMatrix4(leg.end.matrixWorld).y
        if (Math.min(toe, heel) > 0.005) high++
      }
      flight = high === 2 ? flight + 1 : 0
      longest = Math.max(longest, flight)
      const width = tracks[1].last.x - tracks[0].last.x
      minimum = Math.min(minimum, width)
      maximum = Math.max(maximum, width)
    }
    console.info({ steps, speed, support, minimum, maximum, longest, bank })
    expect(steps).toBeGreaterThan(20)
    expect(speed).toBeLessThan(9)
    expect(support).toBeGreaterThan(0.024)
    expect(minimum).toBeGreaterThan(0.35)
    expect(maximum).toBeLessThan(0.95)
    expect(longest).toBeLessThanOrEqual(6)
    expect(bank).toBeGreaterThan(0.07)
    expect(tracks.every(({ foot }) => !foot.swing)).toBe(true)
    animation.dispose!()
  },
)

it.each([-1, 1])('opens a split stance with the leading shoe towards %i', (direction) => {
  const { animation, state, frame } = fixture()
  for (const rig of animation.rigs) rig.feet.split(0)
  const first = [0, 0]
  for (let tick = 0; tick <= 96; tick++) {
    for (const [side, p] of state.players.entries()) {
      const dir = side ? -1 : 1
      p.position.x = dir * direction * 5 * (Math.max(0, tick - 48) / HZ) ** 2
      p.paddle.x = p.position.x + dir * 0.35
    }
    frame(tick)
    for (const { feet, side } of animation.rigs) {
      if (!first[side]) first[side] = Number(feet.right.swing) - Number(feet.left.swing)
    }
  }
  expect(first).toEqual([direction, direction])
  animation.dispose!()
})

it('discards an obsolete takeoff on a discontinuity but accepts a fresh cue after reset', () => {
  const { animation, state, frame } = fixture()
  const rig = animation.rigs[0]
  const { feet } = rig
  frame(0)
  feet.split(1)
  frame(19)
  expect(feet.splitLift).toBeGreaterThan(0.005)
  const player = state.players[0]
  player.position.x += 1
  player.paddle.x += 1
  frame(20)
  expect(feet.splitLift).toBe(0)
  expect(feet.left.anchor.x).toBeCloseTo(0.68)
  for (let tick = 21; tick <= 37; tick++) {
    player.position.x += 0.01
    player.paddle.x += 0.01
    frame(tick)
  }
  expect(feet.right.swing).toBe(true)
  rig.reset()
  feet.split(38)
  frame(38)
  frame(56)
  expect(feet.splitLift).toBeGreaterThan(0.005)
  expect(feet.right.swing).toBe(false)
  animation.dispose!()
})
