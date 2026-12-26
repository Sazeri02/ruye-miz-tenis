import { expect, it } from 'vitest'
import { Mesh, Scene, SpotLight, Texture } from 'three'
import { TABLE, type Snapshot, type StudioContext } from '../../src/contracts'
import { createModule } from '../../src/lighting'

function fixture(width = 1440) {
  const scene = new Scene()
  const renderer = {
    capabilities: { maxTextureSize: 1024 }, shadowMap: { enabled: false, type: 0 },
    toneMapping: 0, outputColorSpace: 'original', toneMappingExposure: 0.93,
  }
  const ctx = { scene, renderer, canvas: { clientWidth: width } } as unknown as StudioContext
  return { renderer, scene, ctx }
}

it('restores the renderer, detaches meshes and never replaces a venue environment', () => {
  const { scene, ctx, renderer } = fixture()
  const initial = structuredClone(renderer)
  scene.environment = new Texture()
  const existing = scene.environment
  const rig = createModule(ctx)
  const key = scene.getObjectByName('Court key') as SpotLight
  expect(key.shadow.mapSize.x).toBe(1024)
  expect(scene.environment).toBe(existing)
  rig.dispose!()
  rig.dispose!()
  expect(renderer).toEqual(initial)
  expect(scene.children).toHaveLength(0)
  expect(scene.environment).toBe(existing)
})

it('bounds table contacts and keeps a mobile fallback without shadow targets', () => {
  const { scene, ctx, renderer } = fixture(640)
  const rig = createModule(ctx)
  expect(renderer.shadowMap.enabled).toBe(false)
  expect(scene.environment).toBeNull()
  const contacts = scene.getObjectByName('Contact shadows') as Mesh
  expect(contacts.visible).toBe(false)
  const ball = { position: { x: TABLE.width / 2, y: TABLE.height + TABLE.ballRadius, z: TABLE.length / 2 } }
  const players = [2, -2].map(z => ({ position: { x: 0, y: 0, z } }))
  const state = { ball, players } as Snapshot
  rig.frame!(state, 0, 0)
  const { position, profile } = contacts.geometry.attributes
  for (let i = 0; i < 4; i++) {
    expect(position.getX(i)).toBeLessThanOrEqual(TABLE.width / 2)
    expect(position.getZ(i)).toBeLessThanOrEqual(TABLE.length / 2 + 1e-6)
  }
  const contact = profile.getZ(0)
  ball.position.y += 0.25
  rig.frame!(state, 0, 0)
  expect(profile.getZ(0)).toBeLessThan(contact / 4)
  rig.dispose!()
})

it('uses a matched diffuse fill only when the mobile tier has no venue probe', () => {
  const mobile = fixture(640)
  const lit = fixture(640)
  lit.scene.environment = new Texture()
  const rigs = [createModule(mobile.ctx), createModule(lit.ctx)]
  const intensity = (scene: Scene) =>
    Reflect.get(scene.getObjectByProperty('type', 'HemisphereLight')!, 'intensity')
  expect(intensity(mobile.scene)).toBeGreaterThan(intensity(lit.scene))
  expect(mobile.renderer.toneMappingExposure).toBe(lit.renderer.toneMappingExposure)
  rigs.forEach(rig => rig.dispose!())
})

it('keeps the soft table footprint in the same contact draw for all tiers', () => {
  for (const width of [640, 1024, 1440]) {
    const { scene, ctx } = fixture(width)
    const rig = createModule(ctx)
    const contacts = scene.getObjectByName('Contact shadows') as Mesh
    const { position } = contacts.geometry.attributes
    expect(position.getX(12)).toBeLessThan(-TABLE.width / 2)
    expect(position.getZ(13)).toBeGreaterThan(TABLE.length / 2)
    expect(contacts.geometry.getIndex()?.count).toBe(24)
    rig.dispose!()
  }
})

it('instances forty recessed lenses into two colour banks in a single batch', () => {
  const { scene, ctx } = fixture()
  const rig = createModule(ctx)
  const lamps = scene.getObjectByName('Strip diffusers') as import('three').InstancedMesh
  expect(lamps.count).toBe(40)
  expect(lamps.instanceColor!.getZ(0)).toBeGreaterThan(lamps.instanceColor!.getX(0))
  expect(lamps.instanceColor!.getZ(39)).toBeLessThan(lamps.instanceColor!.getX(39))
  expect(lamps.castShadow).toBe(false)
  rig.dispose!()
})

it('preserves HDR energy, correct left/right bank tints and a blue table below', () => {
  const { scene, ctx } = fixture()
  const rig = createModule(ctx)
  const map = scene.environment!.image as { data: Uint16Array, width: number, height: number }
  const { data, width, height } = map
  // Half-float values with positive sign order monotonically. 0x3c00 is 1.
  const cool = { count: 0 }, warm = { count: 0 }
  for (let i = 0; i < width * height; i++) {
    if (data[4 * i] <= 0x3c00) continue
    const x = Math.cos(2 * Math.PI * ((i % width + 0.5) / width - 0.5))
    if (x < 0 && data[4 * i] < data[4 * i + 2]) cool.count++
    if (x > 0 && data[4 * i] > data[4 * i + 2]) warm.count++
  }
  expect(cool.count).toBeGreaterThan(0)
  expect(warm.count).toEqual(cool.count)
  expect(data[2]).toBeGreaterThan(data[0])
  rig.dispose!()
  expect(scene.environment).toBeNull()
})
