import { expect, it } from 'vitest'
import {
  Bone, CylinderGeometry, Float32BufferAttribute, Scene, Skeleton, SkinnedMesh,
  Uint16BufferAttribute,
} from 'three'
import type { Snapshot, StudioContext } from '../../src/contracts'
import { createModule } from '../../src/cloth'

it('discovers the athlete kit and isolates bone-driven forces on a stationary player', () => {
  const g = new CylinderGeometry(0.13, 0.15, 0.5, 24, 12, true)
  const pos = g.getAttribute('position')
  const ids = [], weights = []
  for (let v = 0; v < pos.count; v++) {
    const t = Math.min(1, Math.max(0, 0.5 + pos.getX(v)*6))
    ids.push(0, 1, 0, 0)
    weights.push(1-t, t, 0, 0)
  }
  g.setAttribute('skinIndex', new Uint16BufferAttribute(ids, 4))
  g.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4))
  const mesh = new SkinnedMesh(g)
  mesh.name = 'jersey'
  const scene = new Scene()
  const root = new Bone(), arm = new Bone()
  root.add(arm)
  scene.add(mesh, root)
  mesh.bind(new Skeleton([root, arm]))
  const studio = createModule({ scene } as StudioContext)
  const frame = () => studio.frame!({} as Snapshot, 1/60, 0)
  frame()
  expect(mesh.geometry).not.toBe(g)
  const live = mesh.geometry.getAttribute('position').array
  const fit = live.slice()
  arm.rotation.z = 0.04
  frame()
  let moving = 0, stationary = 0
  for (let v = 0; v < pos.count; v++) {
    const i = 3*v
    const d = Math.hypot(live[i]-fit[i], live[i+1]-fit[i+1], live[i+2]-fit[i+2])
    if (pos.getX(v) > 0.1) moving = Math.max(moving, d)
    if (pos.getX(v) < -0.1) stationary = Math.max(stationary, d)
  }
  expect(moving).toBeGreaterThan(0.001)
  expect(stationary).toBeLessThan(moving / 3)
  expect(mesh.geometry.getAttribute('skinWeight').array).toEqual(g.getAttribute('skinWeight').array)
  expect(arm.rotation.z).toBe(0.04)
  studio.dispose!()
  expect(mesh.geometry).toBe(g)
})

it('keeps the hem outside the waistband throughout a lateral acceleration cycle', () => {
  const scene = new Scene()
  const hips = new Bone()
  scene.add(hips)
  const skeleton = new Skeleton([hips])
  function layer(name: string, radius: number, y: number, height: number) {
    const g = new CylinderGeometry(radius, radius, height, 24, 10, true)
    g.translate(0, y, 0)
    const n = g.getAttribute('position').count
    g.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(4*n), 4))
    const weights = new Float32Array(4*n)
    for (let i = 0; i < weights.length; i += 4) weights[i] = 1
    g.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4))
    const mesh = new SkinnedMesh(g)
    mesh.name = name
    mesh.bind(skeleton)
    scene.add(mesh)
    return mesh
  }
  const shorts = layer('shorts', 0.17, 0.83, 0.3)
  const jersey = layer('jersey', 0.16, 1.2, 0.5)
  const studio = createModule({ scene } as StudioContext)
  let gap = Infinity
  for (let frame = 0; frame < 120; frame++) {
    hips.position.x = Math.sin(frame/6)*0.12
    studio.frame!({} as Snapshot, 1/60, 0)
    const outer = jersey.geometry.getAttribute('position')
    const inner = shorts.geometry.getAttribute('position')
    for (let v = 0; v < 24; v++) {
      const a = 250 + v
      const radius = Math.hypot(outer.getX(a), outer.getZ(a))
      gap = Math.min(gap, radius - Math.hypot(inner.getX(v), inner.getZ(v)))
    }
  }
  expect(gap).toBeGreaterThan(0.0029)
  studio.dispose!()
})

it('forms lasting compression creases on the inside of a held torso bend', () => {
  const g = new CylinderGeometry(0.14, 0.14, 0.55, 24, 24, true)
  const pos = g.getAttribute('position')
  const ids = [], weights = []
  for (let v = 0; v < pos.count; v++) {
    const t = Math.min(1, Math.max(0, 0.5 + pos.getY(v)*3))
    ids.push(0, 1, 0, 0)
    weights.push(1-t, t, 0, 0)
  }
  g.setAttribute('skinIndex', new Uint16BufferAttribute(ids, 4))
  g.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4))
  const mesh = new SkinnedMesh(g)
  mesh.name = 'jersey'
  const scene = new Scene()
  const hips = new Bone(), chest = new Bone()
  hips.name = 'hips'
  chest.name = 'chest'
  hips.add(chest)
  scene.add(mesh, hips)
  mesh.bind(new Skeleton([hips, chest]))
  const studio = createModule({ scene } as StudioContext)
  const frame = () => studio.frame!({} as Snapshot, 1/60, 0)
  frame()
  const live = mesh.geometry.getAttribute('position').array
  const fit = live.slice()
  chest.rotation.x = 0.45
  for (let i = 0; i < 75; i++) frame()
  let front = 0, back = 0
  for (let v = 0; v < pos.count; v++) {
    const diff = Math.abs(live[v*3+2] - fit[v*3+2])
    if (pos.getZ(v) > 0.1) front = Math.max(front, diff)
    if (pos.getZ(v) < -0.1) back = Math.max(back, diff)
  }
  expect(front).toBeGreaterThan(0.003)
  expect(front).toBeLessThan(0.007)
  expect(back).toBeLessThan(0.00001)
  const bent = live.slice()
  hips.rotation.y = 1.5
  for (let i = 0; i < 75; i++) frame()
  let change = 0
  for (let i = 0; i < live.length; i++) change = Math.max(change, Math.abs(live[i] - bent[i]))
  expect(change).toBeLessThan(1e-6)
  studio.dispose!()
})

it('reads the retargeted pose in the same frame and resets when the match clock rewinds', () => {
  const hips = new Bone()
  let offset = 0
  class Rig extends Bone {
    override updateMatrixWorld(force?: boolean) {
      hips.position.x = offset
      super.updateMatrixWorld(force)
    }
  }
  const rig = new Rig()
  rig.name = 'athlete-0'
  const g = new CylinderGeometry(0.16, 0.14, 0.5, 24, 12, true)
  const n = g.getAttribute('position').count
  g.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(4*n), 4))
  const weights = new Float32Array(4*n)
  for (let i = 0; i < weights.length; i += 4) weights[i] = 1
  g.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4))
  const mesh = new SkinnedMesh(g)
  mesh.name = 'jersey'
  rig.add(hips, mesh)
  mesh.bind(new Skeleton([hips]))
  const scene = new Scene()
  scene.add(rig)
  const studio = createModule({ scene } as StudioContext)
  const frame = (tick: number, dt: number) => studio.frame!({ tick } as Snapshot, dt, 0)
  frame(0, 0)
  const live = mesh.geometry.getAttribute('position').array
  const neutral = live.slice()
  frame(4, 1/60)
  offset = 0.004
  frame(8, 1/60)
  expect(live[900]).toBeLessThan(neutral[900]-0.001)
  const paused = live.slice()
  frame(8, 0)
  expect(live).toEqual(paused)
  offset = 0
  frame(0, 0)
  expect(live).toEqual(neutral)
  studio.dispose!()
})

it('separates a tight shorts panel from the matching thigh during repeated plants', () => {
  const scene = new Scene()
  const leg = new Bone()
  leg.name = 'rightUpperLeg'
  scene.add(leg)
  const skeleton = new Skeleton([leg])
  function surface(name: string, radius: number) {
    const g = new CylinderGeometry(radius, radius, 0.2, 20, 8, true)
    g.translate(-0.12, 0.72, 0.006)
    const count = g.getAttribute('position').count
    const w = new Float32Array(4*count)
    for (let i = 0; i < w.length; i+=4) w[i] = 1
    g.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(w.length), 4))
    g.setAttribute('skinWeight', new Float32BufferAttribute(w, 4))
    const mesh = new SkinnedMesh(g)
    mesh.name = name
    mesh.bind(skeleton)
    scene.add(mesh)
    return mesh
  }
  surface('skin', 0.08)
  const shorts = surface('shorts', 0.079)
  const studio = createModule({ scene } as StudioContext)
  let gap = Infinity
  for (let t = 0; t < 160; t++) {
    leg.rotation.x = -0.55 + 0.28*Math.sin(t*0.15)
    leg.position.x = 0.16*Math.sin(t*0.21)
    studio.frame!({ tick: t*4 } as Snapshot, 1/60, 0)
    const p = shorts.geometry.getAttribute('position')
    for (let v = 0; v < p.count; v++) {
      gap = Math.min(gap, Math.hypot(p.getX(v)+0.12, p.getZ(v)-0.006)-0.08)
    }
  }
  expect(gap).toBeGreaterThan(0.0029)
  studio.dispose!()
})

it('keeps a sliding sleeve outside the sloped upper arm through stroke recovery', () => {
  const scene = new Scene(), arm = new Bone()
  arm.name = 'rightUpperArm'
  scene.add(arm)
  const skeleton = new Skeleton([arm])
  function sleevePart(name: string, r: number) {
    const g = new CylinderGeometry(r, r, 0.18, 24, 12, true)
    const p = g.getAttribute('position')
    const weights = new Float32Array(p.count*4)
    for (let i = 0; i < p.count; i++) {
      p.setX(i, p.getX(i) - 0.21 + p.getY(i)*0.3)
      weights[i*4] = 1
    }
    g.translate(0, 1.3, 0)
    g.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(weights.length), 4))
    g.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4))
    const mesh = new SkinnedMesh(g)
    mesh.name = name
    mesh.bind(skeleton)
    scene.add(mesh)
    return mesh
  }
  sleevePart('skin', 0.055)
  const sleeve = sleevePart('jersey', 0.058)
  const studio = createModule({ scene } as StudioContext)
  let gap = Infinity
  for (let t = 0; t < 160; t++) {
    arm.rotation.x = -1 + 0.74*Math.sin(t*0.15)
    arm.position.x = 0.16*Math.sin(t*0.21)
    studio.frame!({ tick: t*4 } as Snapshot, 1/60, 0)
    const p = sleeve.geometry.getAttribute('position')
    for (let v = 0; v < p.count; v++) {
      const x = p.getX(v) + 0.21 - (p.getY(v)-1.3)*0.3
      gap = Math.min(gap, Math.hypot(x,p.getZ(v))-0.055)
    }
  }
  expect(gap).toBeGreaterThan(0.0002)
  studio.dispose!()
})

it.each([false, true])('supports hip blends without freezing the leg opening (blended=%s)', blended => {
  const scene = new Scene()
  const hips = new Bone(), thigh = new Bone()
  hips.name = 'hips'
  thigh.name = 'leftUpperLeg'
  hips.add(thigh)
  scene.add(hips)
  const g = new CylinderGeometry(0.085, 0.092, 0.3, 24, 12, true)
  const pos = g.getAttribute('position')
  const ids = [], weights = []
  for (let i = 0; i < pos.count; i++) {
    const hip = blended ? Math.min(1, Math.max(0, 0.6 + pos.getY(i)*5)) : 1
    ids.push(0, 1, 0, 0)
    weights.push(hip, 1-hip, 0, 0)
  }
  g.setAttribute('skinIndex', new Uint16BufferAttribute(ids, 4))
  g.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4))
  const mesh = new SkinnedMesh(g)
  mesh.name = 'shorts'
  mesh.bind(new Skeleton([hips, thigh]))
  scene.add(mesh)
  const studio = createModule({ scene } as StudioContext)
  studio.frame!({ tick: 0 } as Snapshot, 0, 0)
  const p = mesh.geometry.getAttribute('position')
  const fit = p.clone()
  let hem = 0, blend = 0
  for (let i = 1; i <= 100; i++) {
    hips.position.x = 0.12*Math.sin(i*0.2)
    studio.frame!({ tick: i*4 } as Snapshot, 1/60, 0)
    hem = Math.max(hem, Math.abs(p.getX(300)-fit.getX(300)))
    blend = Math.max(blend, Math.abs(p.getX(150)-pos.getX(150)))
  }
  expect(hem).toBeGreaterThan(0.003)
  if (blended) expect(blend).toBeLessThan(1e-6)
  studio.dispose!()
})

it('fits a dominant second influence without rescanning for each limb', () => {
  const scene = new Scene()
  const bones = ['hips','leftUpperArm','rightUpperArm'].map(name => {
    const bone = new Bone()
    bone.name = name
    scene.add(bone)
    return bone
  })
  const skeleton = new Skeleton(bones)
  const part = (name: string, radius: number) => {
    const g = new CylinderGeometry(radius, radius, 0.16, 16, 8, true)
    const n = g.getAttribute('position').count
    g.setAttribute('skinIndex', new Uint16BufferAttribute(
      Array.from({ length: n }, () => [0,2,0,0]).flat(), 4))
    g.setAttribute('skinWeight', new Float32BufferAttribute(
      Array.from({ length: n }, () => [0.2,0.8,0,0]).flat(), 4))
    const mesh = new SkinnedMesh(g)
    mesh.name = name
    mesh.bind(skeleton)
    scene.add(mesh)
    return mesh
  }
  const skin = part('skin', 0.05)
  const sleeve = part('sleeve', 0.052)
  sleeve.userData.cloth = 'sleeve'
  const second = part('sleeve', 0.051)
  second.userData.cloth = 'sleeve'
  const ids = skin.geometry.getAttribute('skinIndex')
  const get = ids.getComponent.bind(ids)
  let reads = 0
  ids.getComponent = (i,c) => {
    reads++
    return get(i,c)
  }
  const studio = createModule({ scene } as StudioContext)
  studio.frame!({ tick: 0 } as Snapshot, 0, 0)
  expect(reads).toBe(ids.count)
  for (const item of [sleeve, second]) {
    expect(item.geometry.getAttribute('position').getZ(0)).toBeGreaterThan(0.053)
  }
  const late = part('sleeve', 0.051)
  late.userData.cloth = 'sleeve'
  for (let i = 1; i <= 35; i++) studio.frame!({ tick: i*4 } as Snapshot, 1/60, 0)
  expect(reads).toBe(ids.count*2)
  studio.dispose!()
})
