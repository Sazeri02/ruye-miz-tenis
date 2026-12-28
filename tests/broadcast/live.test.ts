import { Vector3, type PerspectiveCamera } from 'three'
import { expect, it } from 'vitest'
import { BroadcastRig, type End } from '../../src/broadcast'
import { HZ, TABLE } from '../../src/contracts'

const subjects = () => [1.92, -1.92].map(z => ({ position: { x: 0, y: 0, z } }))
const project = (camera: PerspectiveCamera, x: number, y: number, z: number) => {
  const p = new Vector3(x, y, z).project(camera)
  return { u: (1 + p.x) / 2, v: (1 - p.y) / 2 }
}
const lower = { top: 350.34375 / 450, bottom: 432 / 450, right: 223 / 800 }

it.each([1, -1] as End[])('keeps a low exit clear of the lower board from end %i', end => {
  const rig = new BroadcastRig(end)
  const players = subjects()
  // Rounded samples along the final descent of the seed-0, power-0.45
  // serve with no return. Mirror the trajectory for the reverse mount.
  let last = 0
  for (let tick = 0; tick <= 90; tick++) {
    const t = tick / 90
    const ball = { x: end * (0.58 + 0.384 * t), y: 0.94 - 0.36 * t - 0.557 * t * t, z: end * (1.84 + 1.34 * t) }
    const camera = rig.frame({ shot: 'sideline', subjects: players, score: lower, ball, dt: 1 / HZ }, 16 / 9)
    const rim = project(camera, ball.x, ball.y - TABLE.ballRadius, ball.z)
    if (rim.u < lower.right) expect(rim.v).toBeLessThan(lower.top - 0.01)
    const net = project(camera, 0, TABLE.height, 0).v
    if (last) expect(Math.abs(net - last) * 450).toBeLessThan(1)
    last = net
  }
  const held = rig.frame({ shot: 'sideline', subjects: players, score: lower, dt: 1 / HZ }, 16 / 9)
  expect(Math.abs(project(held, 0, TABLE.height, 0).v - last) * 450).toBeLessThan(1)
})

it.each([640 / 540, 4 / 3])('retains the athletes’ scale at tablet aspect %f', aspect => {
  const rig = new BroadcastRig()
  const players = subjects()
  const camera = rig.frame({ shot: 'sideline', subjects: players }, aspect)
  const near = TABLE.width / 2
  const width = project(camera, near, TABLE.height, -1.37).u - project(camera, near, TABLE.height, 1.37).u
  expect(width).toBeGreaterThan(0.41)
  const feet = project(camera, 0, 0, 1.92)
  const head = project(camera, 0, 1.65, 1.92)
  expect(feet.v - head.v).toBeGreaterThan(0.25)
  expect(feet.v - head.v).toBeLessThan(0.30)
})

it.each([640 / 540, 16 / 9])('uses available pan on a deep diagonal recovery at aspect %f', aspect => {
  const rig = new BroadcastRig()
  const players = subjects()
  let smallest = 1
  for (let i = 0; i <= 360; ++i) {
    const t = i / 360
    players[0].position.x = 1.97 * Math.min(1, t * 1.25)
    players[0].position.z = 1.92 + 3.16 * t
    const camera = rig.frame({ shot: 'sideline', subjects: players, score: lower, dt: 1 / HZ }, aspect)
    const edge = (z: number) => project(camera, TABLE.width / 2, TABLE.height, z).u
    smallest = Math.min(smallest, edge(-1.37) - edge(1.37))
    for (const { position: p } of players) {
      for (const sign of [-1, 1]) {
        const outside = project(camera, p.x + 0.46, 2, p.z + sign * 0.22)
        expect(outside.u).toBeGreaterThan(0.0499)
        expect(outside.u).toBeLessThan(0.9501)
        const foot = project(camera, p.x + 0.46, 0, p.z + sign * 0.22)
        if (foot.u < lower.right) expect(foot.v).toBeLessThan(lower.top)
      }
    }
  }
  expect(smallest).toBeGreaterThan(0.235)
})

it('shares a near-side split step between tilt and lens without a snap at the call', () => {
  const score = { top: 12 / 320, bottom: 90 / 320, right: 215 / 568 }
  const rig = new BroadcastRig()
  const players = subjects()
  let previous = 0
  let peak = 0
  for (let tick = 0; tick <= 375; tick++) {
    players[0].position.x = Math.min(3, tick * 0.015)
    const t = tick / 375
    const ball = tick === 375 ? undefined : { x: -1.15 * t, y: 1 - t ** 5, z: 5.16 * t - 2 }
    const camera = rig.frame({ shot: 'sideline', subjects: players, score, dt: 1 / HZ, ball }, 568 / 320)
    if (previous) peak = Math.max(peak, HZ * Math.abs(camera.fov - previous))
    previous = camera.fov
    if (ball) {
      const rim = project(camera, ball.x, ball.y + TABLE.ballRadius, ball.z)
      if (rim.u <= score.right) expect(rim.v).toBeGreaterThan(score.bottom)
    }
  }
  expect(peak).toBeLessThan(28)
})

it.each([1, -1] as End[])('leads a deep lob with a steady tablet lens at end %i', end => {
  const rig = new BroadcastRig(end)
  const players = subjects()
  let last = 0
  let peak = 0
  for (let tick = 0; tick <= 200; ++tick) {
    const t = tick / 200
    const ball = { x: end * (1.15 - 0.35 * t), y: 2.73 - 2.69 * t * t, z: end * (1.56 + 3.6 * t - 0.79 * t * t) }
    const camera = rig.frame({ shot: 'sideline', subjects: players, score: lower, ball, dt: 1 / HZ }, 640 / 540)
    const rim = project(camera, ball.x, ball.y, ball.z + end * TABLE.ballRadius)
    expect(rim.u).toBeGreaterThan(0.049)
    if (last) peak = Math.max(peak, HZ * Math.abs(camera.fov - last))
    last = camera.fov
  }
  expect(peak).toBeLessThan(24)
  expect(last).toBeLessThan(38)
})

it('does not jolt when a low ball passes beside the enlarged score', () => {
  const score = { top: 317 / 440, bottom: 422 / 440, right: 281 / 740 }
  const rig = new BroadcastRig()
  const players = subjects()
  let last = 0
  for (let tick = 0; tick <= 55; ++tick) {
    const t = tick / 55
    const ball = { x: 2.05 + 0.31 * t, y: 0.98 - 0.95 * t, z: -0.1 - 0.066 * t }
    const camera = rig.frame({ shot: 'sideline', subjects: players, score, ball, dt: 1 / HZ }, 740 / 440)
    const net = project(camera, 0, TABLE.height, 0).v
    if (last) expect(Math.abs(net - last) * 440).toBeLessThan(1)
    last = net
  }
})

it.each([640 / 540, 16 / 9])('covers the last half metre before a deep out call at %f', aspect => {
  const rig = new BroadcastRig()
  const players = subjects()
  // Approximate seed 4, QA controller 4, ticks 11304–11424.
  for (let i = 0; i <= 120; i++) {
    const t = i / 120
    const ball = { x: -0.84 + 0.11 * t, y: 1.16 + 0.37 * t - 0.69 * t * t, z: -1.605 - 5.56 * t + 1.19 * t * t }
    const camera = rig.frame({ shot: 'sideline', subjects: players, score: lower, ball, dt: 1 / HZ }, aspect)
    expect(project(camera, ball.x, ball.y, ball.z - TABLE.ballRadius).u).toBeLessThan(0.951)
  }
})

it.each([
  { aspect: 16 / 9, score: lower, limit: 60 },
  { aspect: 570 / 320, score: { top: 12 / 320, bottom: 102 / 320, right: 244 / 570 }, limit: 90 },
])('avoids a second zoom surge at the four metre side limit at $aspect', ({ aspect, score, limit }) => {
  const rig = new BroadcastRig()
  const players = subjects()
  let last = 0
  let peak = 0
  players[0].position.x = 0.6
  // Approximate seed 2, QA controller 2, ticks 55992–56052.
  for (let i = 0; i <= 60; i++) {
    const t = i / 60
    const ball = { x: 1.55 + 2.88 * t - 0.44 * t * t, y: 0.91 - 0.23 * t - 0.31 * t * t, z: -1.6 }
    const camera = rig.frame({ shot: 'sideline', subjects: players, score, ball, dt: 1 / HZ }, aspect)
    if (last) peak = Math.max(peak, HZ * Math.abs(camera.fov - last))
    last = camera.fov
    expect(project(camera, ball.x, ball.y, ball.z).v).toBeLessThan(0.941)
  }
  expect(peak).toBeLessThan(limit)
})

it('uses available headroom on a cinema-width display without exceeding the player scale', () => {
  const players = subjects()
  const rig = new BroadcastRig()
  const aspect = 1280 / 540
  const score = { top: 422 / 540, bottom: 518 / 540, right: 310 / 1280 }
  const camera = rig.frame({ shot: 'sideline', subjects: players, score }, aspect)
  const edge = (z: number) => project(camera, TABLE.width / 2, TABLE.height, z).u
  expect(edge(-1.37) - edge(1.37)).toBeGreaterThan(0.25)
  const height = project(camera, 0, 0, 1.92).v - project(camera, 0, 1.65, 1.92).v
  expect(height).toBeLessThan(0.30)
  expect(project(camera, 0.46, 0, 2.14).v).toBeLessThan(0.94)
})

it('lets the enlarged upper score override residual tilt as a player crosses away', () => {
  const rig = new BroadcastRig()
  const players = subjects()
  const score = { top: 12 / 320, bottom: 102 / 320, right: 244 / 570 }
  for (let i = 0; i <= 120; i++) {
    const p = players[0].position
    p.x = Math.max(-3, 2.7 - 0.05 * i)
    p.z = Math.min(5.2, 2.05 + 0.034 * i)
    const camera = rig.frame({ shot: 'sideline', subjects: players, score, dt: 1 / 60 }, 570 / 320)
    const crown = project(camera, p.x - 0.46, 1.9, p.z + 0.22)
    expect(crown.v).toBeGreaterThan(score.bottom + 0.0119)
  }
})

it('keeps the net continuous when an upper score outlasts a wide return', () => {
  const rig = new BroadcastRig()
  const players = subjects()
  const score = { top: 12 / 320, bottom: 94 / 320, right: 215 / 568 }
  const aspect = 568 / 320
  const ball = { x: 2.36, y: 0.027, z: -0.166 }
  const pose = { shot: 'sideline' as const, subjects: players, score, dt: 1 / HZ }
  const before = rig.frame({ ...pose, ball }, aspect)
  const net = project(before, 0, TABLE.height, 0).v
  const after = rig.frame(pose, aspect)
  expect(Math.abs(project(after, 0, TABLE.height, 0).v - net) * 320).toBeLessThan(1)
})
