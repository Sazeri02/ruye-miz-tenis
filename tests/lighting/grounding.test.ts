import { Bone, CylinderGeometry, Group, InstancedMesh, Matrix4, MeshBasicMaterial, Scene, SpotLight, Vector3 } from 'three'
import { expect, it } from 'vitest'
import type { StudioContext } from '../../src/contracts'
import { createLighting } from '../../src/lighting'
import { soleContacts } from '../../src/lighting/soles'
import { tablePads } from '../../src/lighting/tablePads'

it('tracks both slopes of the mounted rubber separately from its shifting penumbra', () => {
  const scene = new Scene()
  const actor = new Group()
  actor.name = 'athlete-1'
  actor.rotation.y = 1.3
  const foot = new Bone()
  foot.name = 'rightFoot'
  actor.add(foot)
  scene.add(actor)
  const contacts = soleContacts()
  for (const pitch of [-0.38, 0, 0.38]) for (const roll of [-0.29, 0.29]) {
    foot.rotation.set(pitch, 0, roll)
    foot.position.y = 0.15
    scene.updateMatrixWorld()
    contacts.sample(scene)
    const plane = contacts.solePlanes[3]
    const centre = foot.localToWorld(new Vector3(0, -0.092, 0.058))
    expect(plane.x).toBeCloseTo(centre.y, 7)
    for (const [x, z] of [[0.049, 0], [-0.049, 0], [0, -0.123], [0.012, 0.1]]) {
      const raised = foot.localToWorld(new Vector3(x, -0.092, 0.058 + z))
      expect(plane.x + x * plane.y + z * plane.z).toBeCloseTo(raised.y, 7)
    }
    const shifted = foot.localToWorld(new Vector3(0, -0.092, 0.058 + plane.w))
    expect(contacts.soles[3].x).toBeCloseTo(shifted.x, 7)
    expect(contacts.soles[3].y).toBeCloseTo(shifted.z, 7)
  }
  actor.visible = false
  contacts.sample(scene)
  expect(contacts.solePlanes[3].length()).toBe(0)
  expect(contacts.pivot[3]).toBe(0)
  expect(contacts.soles[3].length()).toBe(0)
})

it('uses installed table pads only for a complete, level and symmetric set on the floor', () => {
  const scene = new Scene()
  expect(tablePads(scene).length()).toBe(0)
  const pads = new InstancedMesh(new CylinderGeometry(0.5, 0.5, 1), new MeshBasicMaterial(), 4)
  pads.name = 'vinyl-round'
  const mount = new Group()
  mount.add(pads)
  scene.add(mount)
  // Use a different size from the arena to catch fixed, painted-on placements.
  const m = new Matrix4().makeScale(0.08, 0.02, 0.08)
  for (let i = 0; i < 4; i++) {
    pads.setMatrixAt(i, m.setPosition(i & 1 ? 0.4 : -0.4, 0.01, i & 2 ? 0.9 : -0.9))
  }
  expect(tablePads(scene).distanceTo(new Vector3(0.4, 0.9, 0.04))).toBeLessThan(1e-6)
  mount.position.y = 0.03
  expect(tablePads(scene).length()).toBe(0)
  mount.position.y = 0
  pads.count = 3
  expect(tablePads(scene).length()).toBe(0)
  pads.count = 4
  pads.setMatrixAt(0, m)
  expect(tablePads(scene).length()).toBe(0)
  pads.geometry.dispose()
  pads.material.dispose()
  pads.dispose()
})

it('scales key bias with actual shadow texels and holds the world filter through resizes', () => {
  const scene = new Scene()
  const renderer = {
    shadowMap: { enabled: false }, capabilities: { maxTextureSize: 2048 }, extensions: { has: () => false },
  }
  const ctx = { scene, renderer, canvas: { clientWidth: 960 } } as unknown as StudioContext
  const lights = createLighting(ctx)
  const key = scene.getObjectByName('Court key') as SpotLight
  const { shadow } = key
  const radius = () => shadow.radius / shadow.mapSize.x
  const medium = { radius: radius(), depth: shadow.bias, normal: shadow.normalBias }
  expect(medium.depth).toBeLessThan(0)
  expect(medium.normal).toBeGreaterThan(0)
  expect(medium.normal).toBeLessThan(0.003)
  lights.resize!(1600, 900, 1)
  expect(shadow.bias).toBeCloseTo(medium.depth / 2, 9)
  expect(shadow.normalBias).toBeCloseTo(medium.normal / 2, 9)
  expect(radius()).toBeCloseTo(medium.radius, 9)
  lights.resize!(640, 360, 1)
  renderer.capabilities.maxTextureSize = 1024
  lights.resize!(1600, 900, 1)
  expect(shadow.bias).toBe(medium.depth)
  expect(shadow.normalBias).toBe(medium.normal)
  expect(radius()).toBe(medium.radius)
  lights.dispose!()
})
