import { wristFlexion } from '../../src/characters/retarget'
import { measureGrip } from './replay'
import { fingers, fingerMotion } from '../../src/characters/rig'
import { describe, it, expect } from 'vitest'
import { Triangle, Bone, Group, Box3, Quaternion, Scene, Vector3 } from 'three'
import type { Snapshot, StudioContext } from '../../src/contracts'
import {
  createAthlete,
  createModule,
  readyPose,
  type Athlete,
} from '../../src/characters'

function bounds(athlete: Athlete) {
  athlete.root.updateMatrixWorld(true)
  const box = new Box3()
  for (const mesh of Object.values(athlete.meshes)) {
    mesh.computeBoundingBox()
    box.union(mesh.boundingBox!)
  }
  return box
}
describe('athlete kit', () => {
  for (const level of ['match', 'compact'] as const)
    it(level + ' rig has normalized finite skinning and bounded cost', () => {
      const athlete = createAthlete(0, level)
      let tris = 0,
        blended = 0
      for (const mesh of Object.values(athlete.meshes)) {
        expect(mesh.skeleton).toBe(athlete.skeleton)
        const g = mesh.geometry
        tris += g.index!.count / 3
        for (const key of [
          'position',
          'normal',
          'color',
          'skinWeight',
          'skinIndex',
        ]) {
          expect(g.attributes[key].array.every(Number.isFinite), key).toBe(true)
        }
        const weights = g.attributes.skinWeight
        for (let i = 0; i < weights.count; i++) {
          const total =
            weights.getX(i) +
            weights.getY(i) +
            weights.getZ(i) +
            weights.getW(i)
          if (Math.abs(total - 1) > 1e-5) throw new Error('Invalid weights')
          if (weights.getX(i) * weights.getY(i) > 0) blended++
        }
        expect(Math.max(...g.attributes.skinIndex.array)).toBeLessThan(
          athlete.skeleton.bones.length,
        )
      }
      expect(tris).toBeLessThan(level === 'match' ? 32000 : 20000)
      expect(blended).toBeGreaterThan(500)
      expect(bounds(athlete).max.y).toBeCloseTo(1.78, 1)
      readyPose(athlete)
      const box = bounds(athlete)
      console.info(level, { tris, blended, sole: box.min.y, crown: box.max.y })
      expect(Math.abs(box.min.y)).toBeLessThan(0.0001)
      expect(box.max.y).toBeLessThan(1.75)
      athlete.dispose()
    })
  it('attaches both players without taking over shared animation or leaking resources', () => {
    const scene = new Scene()
    const mod = createModule({ scene } as StudioContext)
    const players = [
      { position: { x: 1, y: 0, z: 2 } },
      { position: { x: -1, y: 0, z: -2 } },
    ]
    const [near, far] = mod.athletes
    near.bones.head.rotation.y = 0.41
    mod.frame!({ players } as Snapshot, 1 / 60, 0.3)
    expect(near.bones.head.rotation.y).toBe(0.41)
    expect(near.root.position.toArray()).toEqual([1, 0, 2])
    expect(far.root.position.toArray()).toEqual([-1, 0, -2])
    expect(near.root.getWorldDirection(new Vector3()).z).toBeCloseTo(-1)
    expect(far.root.getWorldDirection(new Vector3()).z).toBeCloseTo(1)
    let disposed = 0
    for (const a of mod.athletes)
      for (const m of Object.values(a.meshes)) {
        m.geometry.addEventListener('dispose', () => disposed++)
        m.material.addEventListener('dispose', () => disposed++)
      }
    mod.dispose!()
    mod.dispose!()
    expect(scene.children).toHaveLength(0)
    expect(disposed).toBe(24)
  })
})

it('samples world-space IK after the character frame and keeps cloth tags', () => {
  const scene = new Scene()
  const characters = createModule({ scene } as StudioContext)
  const player = characters.athletes[0]
  const source = new Group()
  source.name = 'studio.animation.0'
  scene.add(source)
  const names = ['Hips', 'Spine', 'Chest', 'Neck', 'Head']
  for (const prefix of ['Left', 'Right'])
    for (const suffix of [
      'UpperArm',
      'Forearm',
      'Hand',
      'Thigh',
      'Shin',
      'Foot',
    ])
      names.push(prefix + suffix)
  for (const name of names) {
    const b = new Bone()
    b.name = name
    source.add(b)
  }
  const state = {
    players: [
      { position: { x: 0.3, y: 0, z: 2 } },
      { position: { x: 0, y: 0, z: -2 } },
    ],
  } as Snapshot
  characters.frame!(state, 0, 0)
  const ref = source.getObjectByName('RightHand')!
  source.rotation.y = 0.67
  source.position.set(0.3, 0, 2)
  ref.position.set(0.32, 1.12, -0.47)
  ref.rotation.set(0.1, 0.35, -0.3)
  source.updateMatrixWorld(true)
  scene.updateMatrixWorld(true)
  expect(
    player.bones.rightHand
      .getWorldPosition(new Vector3())
      .distanceTo(ref.getWorldPosition(new Vector3())),
  ).toBeLessThan(1e-6)
  expect(
    player.bones.rightHand
      .getWorldQuaternion(new Quaternion())
      .angleTo(ref.getWorldQuaternion(new Quaternion())),
  ).toBeLessThan(1e-6)
  // Measure opposite samples on the wrist cross-section at 15-degree
  // paddle-roll intervals. A direct arm-to-hand blend can collapse to a line.
  const skin = player.meshes.skin
  const pos = skin.geometry.attributes.position
  const ring: number[] = []
  for (let i = 0; i < pos.count; i++) {
    if (Math.abs(pos.getY(i) - 0.89) < 1e-5 && pos.getX(i) < -0.26) ring.push(i)
  }
  expect(ring.length).toBe(24)
  for (let i = 0; i <= 24; i++) {
    ref.rotation.z = (i * Math.PI) / 12
    source.updateMatrixWorld(true)
    scene.updateMatrixWorld(true)
    for (let j = 0; j < 12; j++) {
      const a = skin.getVertexPosition(ring[j], new Vector3())
      const b = skin.getVertexPosition(ring[j + 12], new Vector3())
      expect(a.distanceTo(b)).toBeGreaterThan(0.051)
    }
  }
  expect(player.meshes.jersey.userData.cloth).toBe('jersey')
  expect(player.meshes.shorts.userData.cloth).toBe('shorts')
  characters.dispose!()
})

it('switches mobile detail with stable cloth topology and no rebinding or leaks', () => {
  const mod = createModule({ scene: new Scene() } as StudioContext)
  const player = mod.athletes[0]
  const { jersey, shorts, hair } = player.meshes
  const fabric = [jersey.geometry, shorts.geometry]
  const inverse = player.skeleton.boneInverses.map((m) => m.clone())
  const full = hair.geometry
  let disposed = 0
  full.addEventListener('dispose', () => disposed++)
  mod.resize!(390, 844, 1)
  const reduced = hair.geometry
  reduced.addEventListener('dispose', () => disposed++)
  expect(reduced.index!.count).toBeLessThan(full.index!.count * 0.25)
  mod.resize!(760, 844, 1)
  expect(hair.geometry).toBe(reduced)
  mod.resize!(1100, 680, 1)
  expect(hair.geometry).toBe(full)
  mod.resize!(390, 844, 1)
  expect(hair.geometry).toBe(reduced)
  expect(jersey.geometry).toBe(fabric[0])
  expect(shorts.geometry).toBe(fabric[1])
  expect(player.skeleton.boneInverses).toEqual(inverse)
  mod.dispose!()
  expect(disposed).toBe(2)
})

it('joins cylindrical knit panels with equal normals and a clean UV wrap', () => {
  const athlete = createAthlete(0)
  for (const mesh of [athlete.meshes.jersey, athlete.meshes.shorts]) {
    const g = mesh.geometry
    const { uv, position, normal } = g.attributes
    expect(uv.count).toBe(position.count)
    let seams = 0
    for (let i = 0; i < uv.count; i++) {
      if (uv.getY(i) > 1 || uv.getX(i) !== 0) continue
      seams++
      const end = i + 24
      expect(uv.getX(i)).toBe(0)
      expect(uv.getX(end)).toBe(1)
      for (const attr of [normal, position]) {
        const left = new Vector3().fromBufferAttribute(attr, i)
        const right = new Vector3().fromBufferAttribute(attr, end)
        expect(left.distanceTo(right)).toBeLessThan(1e-6)
      }
    }
    expect(seams).toBeGreaterThan(20)
    const indices = g.index!.array
    for (let i = 0; i < indices.length; i += 3) {
      const us = [
        uv.getX(indices[i]),
        uv.getX(indices[i + 1]),
        uv.getX(indices[i + 2]),
      ]
      if (Math.max(...us) - Math.min(...us) > 0.05)
        throw Error('texture stretched across seam')
    }
  }
  athlete.dispose()
})

it('supports the 40 mm service ball on an open palm within 1 mm', () => {
  for (const level of ['match', 'compact'] as const) {
    const athlete = createAthlete(0, level)
    const g = athlete.meshes.skin.geometry
    // Invert the presentation pose at the animation adapter. The ball centre
    // is 44 mm above and 68 mm in front of the free wrist.
    const centre = new Vector3(0.305 - 0.044, 0.887 - 0.068, 0.02)
    const finger = athlete.skeleton.bones.indexOf(athlete.bones.leftHand)
    const { skinIndex, position } = g.attributes
    const tri = new Triangle(),
      point = new Vector3()
    const indices = g.index!.array
    let nearest = Infinity
    for (let i = 0; i < indices.length; i += 3) {
      if (skinIndex.getX(indices[i]) !== finger) continue
      tri.a.fromBufferAttribute(position, indices[i])
      tri.b.fromBufferAttribute(position, indices[i + 1])
      tri.c.fromBufferAttribute(position, indices[i + 2])
      if (tri.getArea() < 1e-12) continue
      tri.closestPointToPoint(centre, point)
      nearest = Math.min(nearest, point.distanceTo(centre))
    }
    console.info(level, 'ball clearance in mm', 1000 * (nearest - 0.02))
    expect(Math.abs(nearest - 0.02)).toBeLessThan(0.001)
    athlete.dispose()
  }
})

it('keeps each indexed triangle nondegenerate at either resolution', () => {
  const tri = new Triangle()
  for (const level of ['match', 'compact'] as const) {
    const athlete = createAthlete(0, level)
    let degenerate = 0
    for (const { geometry: g } of Object.values(athlete.meshes)) {
      const pos = g.attributes.position,
        indices = g.index!.array
      for (let i = 0; i < indices.length; i += 3) {
        tri.a.fromBufferAttribute(pos, indices[i])
        tri.b.fromBufferAttribute(pos, indices[i + 1])
        tri.c.fromBufferAttribute(pos, indices[i + 2])
        if (tri.getArea() < 1e-14) degenerate++
      }
    }
    expect.soft(degenerate, level).toBe(0)
    athlete.dispose()
  }
})

it('opens all four free fingers smoothly as the palm turns up for service', () => {
  const athlete = createAthlete(0)
  const hand = athlete.bones.leftHand
  const pose = fingerMotion(hand)
  let last = Infinity
  for (let step = 0; step <= 20; step++) {
    hand.rotation.z = (-Math.PI * step) / 40
    athlete.root.updateMatrixWorld(true)
    pose()
    athlete.root.updateMatrixWorld(true)
    let lift = 0
    for (const { middle, length } of fingers) {
      const finger = hand.getObjectByName(middle)!
      const tip = finger.localToWorld(new Vector3(-0.002, -0.58 * length, 0))
      const elevation = 0.006 - hand.worldToLocal(tip).x
      if (step === 0) expect(elevation).toBeGreaterThan(0.02)
      if (step === 20) expect(elevation).toBeLessThan(0.003)
      lift += elevation
    }
    expect(lift).toBeLessThanOrEqual(last + 1e-9)
    last = lift
  }
  athlete.dispose()
})

it('detects a displaced skinned grip even when the control joint is correct', () => {
  const athlete = createAthlete(0)
  readyPose(athlete)
  athlete.root.updateMatrixWorld(true)
  const handle = new Group()
  handle.position.set(0, 0.13, 0)
  athlete.bones.rightHand.add(handle)
  handle.updateMatrixWorld(true)
  const { max, count } = measureGrip(athlete, handle)
  expect(count).toBeGreaterThan(500)
  expect(max).toBeLessThan(1e-6)
  const index = athlete.skeleton.bones.indexOf(athlete.bones.rightHand)
  athlete.skeleton.boneInverses[index].elements[12] += 0.025
  expect(measureGrip(athlete, handle).max).toBeCloseTo(0.025, 5)
  athlete.dispose()
})

it('keeps the wrist and cuff clear of the paddle on the low return', () => {
  for (const level of ['match', 'compact'] as const) {
    const player = createAthlete(0, level)
    const hand = player.bones.rightHand
    // Forearm-relative rig pose at tick 560 in the seed-zero trace.
    hand.position.set(-0.05056286, -0.33531162, 0.04524046)
    hand.quaternion
      .set(0.11206494, -0.01527501, -0.11041139, 0.98742972)
      .normalize()
    wristFlexion(player.bones)()
    player.root.updateMatrixWorld(true)
    const p = new Vector3()
    const wrist = player.skeleton.bones.findIndex(
      (b) => b.name === 'rightWrist',
    )
    for (const mesh of [player.meshes.skin, player.meshes.shoes]) {
      const ids = mesh.geometry.attributes.skinIndex
      let tested = 0,
        hits = 0
      for (let i = 0; i < ids.count; i++) {
        if (ids.getX(i) !== wrist) continue
        hand.worldToLocal(mesh.localToWorld(mesh.getVertexPosition(i, p)))
        if (
          Math.abs(p.z) < 0.006 &&
          (p.x / 0.075) ** 2 + ((p.y - 0.13) / 0.079) ** 2 < 1
        )
          hits++
        tested++
      }
      expect(tested).toBeGreaterThan(60)
      expect(hits).toBe(0)
    }
    player.dispose()
  }
})

it('distributes deep torso flexion across the waist without collapsing the ribs', () => {
  for (const level of ['match', 'compact'] as const) {
    const player = createAthlete(0, level)
    const { jersey } = player.meshes
    const stride = level === 'match' ? 25 : 17
    let peak = 0,
      narrowest = 1
    for (const sign of [-1, 1]) {
      player.bones.spine.position.y = 0.22
      player.bones.spine.rotation.set(0.74, 0.18 * sign, 0.56 * sign, 'YXZ')
      player.bones.chest.rotation.set(0.08, -0.14 * sign, 0.06 * sign)
      player.root.updateMatrixWorld(true)
      const sample = (row: number, col: number) =>
        jersey.getVertexPosition(row * stride + col, new Vector3())
      for (let row = 4; row < 11; row++)
        for (let col = 0; col < stride - 1; col++) {
          const p = sample(row, col)
          const before = p.clone().sub(sample(row - 1, col))
          const after = sample(row + 1, col).sub(p)
          peak = Math.max(peak, (before.angleTo(after) * 180) / Math.PI)
          const other = sample(row, (col + (stride - 1) / 2) % (stride - 1))
          narrowest = Math.min(narrowest, p.distanceTo(other))
        }
    }
    console.info(level, { peak, narrowest })
    expect(narrowest).toBeGreaterThan(0.19)
    expect(peak).toBeLessThan(60)
    player.dispose()
  }
})

it('keeps the shorts leg panels below the nominal jersey line on a deep pickup', () => {
  for (const level of ['match', 'compact'] as const) {
    const athlete = createAthlete(0, level)
    const { leftUpperLeg: l, rightUpperLeg: r, hips } = athlete.bones
    // Hip-relative pose from the seed-zero low exchange, tick 568.
    l.position.set(0.102, 0, 0)
    r.position.set(-0.102, 0, 0)
    l.quaternion
      .set(-0.46366051, -0.01920398, 0.18198229, 0.86690979)
      .normalize()
    r.quaternion
      .set(-0.36716548, 0.00728667, -0.20842004, 0.90647532)
      .normalize()
    athlete.root.updateMatrixWorld(true)
    const { shorts } = athlete.meshes
    const point = new Vector3()
    const skin = shorts.geometry.attributes.skinIndex
    let top = -Infinity,
      count = 0
    for (let i = 0; i < skin.count; i++) {
      const id = athlete.skeleton.bones[skin.getX(i)]
      const second = athlete.skeleton.bones[skin.getY(i)]
      if (id !== l && id !== r && second !== l && second !== r) continue
      hips.worldToLocal(shorts.localToWorld(shorts.getVertexPosition(i, point)))
      top = Math.max(top, point.y)
      count++
    }
    expect(count).toBe(24 * (level === 'match' ? 25 : 17))
    expect(top).toBeLessThan(0.944 - 0.927)
    athlete.dispose()
  }
})
