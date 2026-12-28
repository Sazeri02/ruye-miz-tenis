import { hangCeiling, railX, washLens } from '../../src/lighting/ceiling'
import { lightGallery } from '../../src/lighting/gallery'
import { expect, it } from 'vitest'
import { Bone, Box3, BoxGeometry, Color, Group, MeshStandardMaterial, DataUtils, HemisphereLight, LightProbe, Vector3, InstancedMesh, Matrix4, Mesh, Scene, SpotLight, Texture } from 'three'
import { TABLE, type Snapshot, type StudioContext } from '../../src/contracts'
import { venuePalette } from '../../src/lighting/palette'
import { bladeContacts } from '../../src/lighting/blades'
import { soleContacts } from '../../src/lighting/soles'
import { createModule } from '../../src/lighting'

function fixture(width = 1440, hdr = true) {
  const scene = new Scene()
  const renderer = {
    capabilities: { maxTextureSize: 1024 }, shadowMap: { enabled: false, type: 0 },
    toneMapping: 0, outputColorSpace: 'original', toneMappingExposure: 0.93,
  }
  const ctx = { scene, renderer: { ...renderer, extensions: { has: () => hdr } }, canvas: { clientWidth: width } } as unknown as StudioContext
  return { renderer: ctx.renderer, scene, ctx }
}

it('restores the renderer, detaches meshes and never replaces a venue environment', () => {
  const { scene, ctx, renderer } = fixture()
  const initial = { ...renderer, shadowMap: { ...renderer.shadowMap } }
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
  const overhead = (scene: Scene) => {
    const sky = scene.getObjectByProperty('type', 'HemisphereLight') as HemisphereLight
    const probe = scene.getObjectByName('Gallery return') as LightProbe
    return sky.color.b * sky.intensity + probe.sh.getIrradianceAt(new Vector3(0, 1, 0), new Vector3()).z
  }
  expect(overhead(mobile.scene)).toBeCloseTo(2.645, 2)
  expect(overhead(lit.scene)).toBeCloseTo(1.13, 2)
  const original = overhead(mobile.scene)
  for (const width of [1440, 390, 960, 640]) rigs[0].resize!(width, 480, 1)
  expect(overhead(mobile.scene)).toBe(original)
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
    expect(contacts.geometry.drawRange.count).toBe(138)
    rig.dispose!()
  }
})

it('instances forty recessed lenses into two colour banks in a single batch', () => {
  const { scene, ctx } = fixture()
  const rig = createModule(ctx)
  const lamps = scene.getObjectByName('Strip diffusers') as InstancedMesh
  expect(lamps.count).toBe(40)
  expect(lamps.instanceColor!.getZ(0)).toBeGreaterThan(lamps.instanceColor!.getX(0))
  expect(lamps.instanceColor!.getZ(39)).toBeLessThan(lamps.instanceColor!.getX(39))
  expect(lamps.castShadow).toBe(false)
  rig.dispose!()
})

it('aims all ten housings across the centreline and registers their lenses in the HDR probe', () => {
  const { ctx, scene } = fixture(1440)
  const rig = createModule(ctx)
  const lamps = scene.getObjectByName('Strip diffusers') as InstancedMesh
  const { data, width, height } = scene.environment!.image as {
    data: Uint16Array, width: number, height: number
  }
  const matrix = new Matrix4()
  const tint = new Color()
  const probeAt = (point: Vector3, channel: number) => {
    const ray = point.clone().sub(new Vector3(0, TABLE.height + 0.32, 0)).normalize()
    const col = Math.floor((Math.atan2(ray.z, ray.x) / (2 * Math.PI) + 0.5) * width) % width
    const row = Math.floor((Math.asin(ray.y) / Math.PI + 0.5) * height)
    return DataUtils.fromHalfFloat(data[4 * (row * width + col) + channel])
  }
  for (let i = 0; i < lamps.count; i += 4) {
    const light = scene.getObjectByName(i < 20 ? 'Court fill' : 'Court key') as SpotLight
    const aim = light.target.position.clone().sub(light.position).normalize()
    const centre = new Vector3()
    for (let j = i; j < i + 4; j++) {
      lamps.getMatrixAt(j, matrix)
      lamps.getColorAt(j, tint)
      expect(tint.getHex()).toBe(light.color.getHex())
      const normal = new Vector3(0, -1, 0).transformDirection(matrix)
      expect(normal.dot(aim)).toBeCloseTo(1, 6)
      const lens = new Vector3().setFromMatrixPosition(matrix)
      centre.addScaledVector(lens, 0.25)
      // Sample centres of the outside strips too. A projection onto a
      // plane tilted away from the court loses those strips first.
      expect(probeAt(lens, i < 20 ? 2 : 0)).toBeGreaterThan(3.5)
    }
    expect(centre.x).toBeCloseTo(light.position.x, 5)
    expect(centre.y).toBeCloseTo(light.position.y, 5)
    expect(centre.z).toBeCloseTo((i / 4 % 5 - 2) * 1.9, 5)
  }
  rig.dispose!()
})

it('keeps the service lanes in the full beam of both banks with one shadow source', () => {
  const { ctx, scene } = fixture()
  const rig = createModule(ctx)
  const key = scene.getObjectByName('Court key') as SpotLight
  const fill = scene.getObjectByName('Court fill') as SpotLight
  expect(key.castShadow).toBe(true)
  expect(fill.castShadow).toBe(false)
  expect(key.position.x).toBeCloseTo(2.25)
  expect(fill.position.x).toBeCloseTo(-2.25)
  expect(key.intensity / fill.intensity).toBeCloseTo(61 / 39, 4)
  for (const light of [key, fill]) {
    const axis = light.target.position.clone().sub(light.position)
    for (const x of [-1, 0, 1]) for (const z of [-2.25, 2.25]) {
      const ray = new Vector3(x, 1.35, z).sub(light.position)
      expect(axis.angleTo(ray)).toBeLessThan(light.angle * (1 - light.penumbra))
    }
  }
  rig.dispose!()
})

it('preserves HDR energy, correct left/right bank tints and a blue table below', () => {
  const { scene, ctx } = fixture()
  const rig = createModule(ctx)
  const map = scene.environment!.image as { data: Uint16Array, width: number, height: number }
  const { data, width, height } = map
  // Compare the peak channel of the two tinted banks. Filtering blends
  // in the bluish roof, which contributes a small difference at the edges.
  let count = 0
  let maxError = 0
  for (let row = height / 2; row < height; row++) {
    for (let x = 0; x < width / 4; x++) {
      const left = 4 * (row * width + x)
      const right = 4 * (row * width + width / 2 - 1 - x)
      const cool = DataUtils.fromHalfFloat(data[left + 2])
      const warm = DataUtils.fromHalfFloat(data[right])
      if (Math.max(cool, warm) <= 1) continue
      expect(cool).toBeGreaterThan(DataUtils.fromHalfFloat(data[left]))
      expect(warm).toBeGreaterThan(DataUtils.fromHalfFloat(data[right + 2]))
      maxError = Math.max(maxError, Math.abs(cool - warm))
      count++
    }
  }
  expect(count).toBeGreaterThan(0)
  expect(maxError).toBeLessThan(0.09)
  expect(data[2]).toBeGreaterThan(data[0])
  rig.dispose!()
  expect(scene.environment).toBeNull()
})

it('filters the table sideline across more than one texel before PMREM', () => {
  const { scene, ctx } = fixture()
  const rig = createModule(ctx)
  const { data, width, height } = scene.environment!.image as {
    data: Uint16Array, width: number, height: number
  }
  const green = new Set<number>()
  for (let row = 0; row < height / 2; row++) {
    green.add(data[(row * width + width / 2) * 4 + 1])
  }
  // More than the four flat fill values (floor, table, white and stands).
  expect(green.size).toBeGreaterThan(4)
  rig.dispose!()
})

it('clips a departing ball continuously and switches to floor contact below the table', () => {
  const { scene, ctx } = fixture(640)
  const rig = createModule(ctx)
  const contacts = scene.getObjectByName('Contact shadows') as Mesh
  const { position, profile } = contacts.geometry.attributes
  const ball = { position: { x: TABLE.width / 2, y: TABLE.height + TABLE.ballRadius, z: 0 } }
  const players = [2, -2].map(z => ({ position: { x: 0, y: 0, z } }))
  const state = { ball, players } as Snapshot
  for (const mm of [-1, 1, 12, 36]) {
    ball.position.x = TABLE.width / 2 + mm / 1000
    rig.frame!(state, 0, 0)
    const width = position.getX(2) - position.getX(0)
    expect(width).toBeCloseTo(Math.max(0, 0.029 - mm / 1000), 6)
    expect(position.getX(2)).toBeCloseTo(TABLE.width / 2, 6)
  }
  ball.position.y = TABLE.ballRadius
  rig.frame!(state, 0, 0)
  expect(profile.getZ(0)).toEqual(0)
  expect(profile.getZ(16)).toBeCloseTo(0.51)
  rig.dispose!()
})

it('retains resources within a tier and releases old targets on a live resize', () => {
  const { scene, ctx, renderer } = fixture()
  const rig = createModule(ctx)
  const key = scene.getObjectByName('Court key') as SpotLight
  const probe = scene.environment!
  let disposed = 0
  probe.addEventListener('dispose', () => disposed++)
  rig.resize!(1300, 720, 1)
  expect(scene.environment).toBe(probe)
  rig.resize!(390, 844, 2)
  expect(disposed).toBe(1)
  expect(scene.environment).toBeNull()
  expect(key.castShadow).toBe(false)
  rig.resize!(960, 540, 1)
  expect(renderer.shadowMap.enabled).toBe(true)
  expect((scene.environment!.image as { height: number }).height).toBe(128)
  rig.dispose!()
  rig.resize!(1600, 900, 1)
  expect(scene.environment).toBeNull()
})

it('skips HDR on unsupported GPUs while keeping the mapped key', () => {
  const { scene, ctx, renderer } = fixture(1440, false)
  const rig = createModule(ctx)
  expect(scene.environment).toBeNull()
  expect(renderer.shadowMap.enabled).toBe(true)
  const probe = scene.getObjectByName('Gallery return') as LightProbe
  expect(probe.sh.getIrradianceAt(new Vector3(0, 1, 0), new Vector3()).z).toBeCloseTo(1.52, 2)
  const floor = probe.sh.getIrradianceAt(new Vector3(0, -1, 0), new Vector3())
  const bounce = venuePalette(scene).bounce
  expect(floor.x).toBeCloseTo(0.64 * bounce.r, 2)
  expect(floor.z).toBeCloseTo(0.64 * bounce.b, 2)
  rig.dispose!()
})

it('projects the posed sole, rotates its long axis, fades on lift and unbinds removed actors', () => {
  const scene = new Scene()
  const actor = new Group()
  actor.name = 'athlete-1'
  actor.position.set(-1, 0, -2)
  actor.rotation.y = Math.PI / 2
  const foot = new Bone()
  foot.name = 'rightFoot'
  foot.position.y = 0.092
  actor.add(foot)
  const contacts = soleContacts()
  contacts.sample(scene)
  expect(contacts.soles[3].length()).toBe(0)
  scene.add(actor)
  scene.updateMatrixWorld()
  contacts.sample(scene)
  const sole = contacts.soles[3]
  expect(sole.x).toBeCloseTo(-0.942)
  expect(sole.y).toBeCloseTo(-2)
  expect(sole.z).toBeCloseTo(1)
  expect(sole.w).toBeCloseTo(0)
  foot.position.y += 0.2
  scene.updateMatrixWorld()
  contacts.sample(scene)
  expect(sole.z).toBeLessThan(0.05)
  actor.removeFromParent()
  contacts.sample(scene)
  expect(sole.length()).toBe(0)
})

it('retains even direct coverage on the playing surface at each tier', () => {
  const { scene, ctx } = fixture()
  const rig = createModule(ctx)
  for (const width of [640, 960, 1440]) {
    rig.resize!(width, width * 9 / 16, 1)
    const direct = []
    for (const x of [-TABLE.width / 2, 0, TABLE.width / 2]) {
      for (const z of [-TABLE.length / 2, 0, TABLE.length / 2]) {
        let sum = 0
        for (const name of ['Court key', 'Court fill']) {
          const light = scene.getObjectByName(name) as SpotLight
          const delta = light.position.clone()
          delta.x -= x
          delta.y -= TABLE.height
          delta.z -= z
          const normal = light.position.clone().sub(light.target.position)
          expect(delta.angleTo(normal)).toBeLessThan(light.angle * (1 - light.penumbra))
          const distance = delta.length()
          const cutoff = 1 - (distance / light.distance) ** 4
          sum += light.intensity * cutoff ** 2 * delta.y / distance ** (1 + light.decay)
        }
        direct.push(sum)
      }
    }
    expect(Math.min(...direct) / Math.max(...direct)).toBeGreaterThan(0.88)
  }
  rig.dispose!()
})

it('reads arena-batched floor tint without altering the surface or leaking old bounce', () => {
  const { scene } = fixture()
  const surface = new MeshStandardMaterial({ color: 0xcccccc })
  const floor = new InstancedMesh(new BoxGeometry(), surface, 1)
  floor.name = 'floor'
  const tint = new Color(0x315b56)
  floor.setColorAt(0, tint)
  scene.add(floor)
  const { floor: color, bounce } = venuePalette(scene)
  expect(color.g).toBeCloseTo(surface.color.g * tint.g, 6)
  expect(bounce.g).toBeGreaterThan(bounce.r)
  expect(surface.color.getHex()).toBe(0xcccccc)
  floor.dispose()
  floor.geometry.dispose()
  surface.dispose()
})

it('models the longer bank axis and strengthens only nearby unmapped penumbrae', () => {
  const { scene, ctx } = fixture(640)
  const rig = createModule(ctx)
  const contacts = scene.getObjectByName('Contact shadows') as Mesh
  const { position, profile } = contacts.geometry.attributes
  const ball = { position: { x: 0, y: TABLE.height + TABLE.ballRadius + 0.095, z: 0 } }
  const players = [2, -2].map(z => ({ position: { x: 0, y: 0, z } }))
  const state = { ball, players } as Snapshot
  rig.frame!(state, 0, 0)
  const unmapped = profile.getZ(0)
  expect(position.getZ(2)).toBeGreaterThan(position.getX(2))
  rig.resize!(960, 540, 1)
  rig.frame!(state, 0, 0)
  expect(profile.getZ(0)).toBeLessThan(unmapped)
  expect(profile.getZ(0)).toBeGreaterThan(0.85 * unmapped)
  ball.position.y += 1
  rig.frame!(state, 0, 0)
  expect(profile.getZ(0)).toBeLessThan(0.01)
  rig.dispose!()
})

it('honours explicit rendering profiles through resizes and ignores unknown tiers', () => {
  for (const profile of ['low', 'medium', 'high', 'invalid']) {
    const { scene, ctx, renderer } = fixture(1440)
    Object.assign(ctx.canvas, { ownerDocument: { defaultView: { location: { search: '?render=' + profile } } } })
    const rig = createModule(ctx)
    expect(renderer.shadowMap.enabled).toBe(profile !== 'low')
    rig.resize!(390, 844, 2)
    expect(renderer.shadowMap.enabled).toBe(profile === 'medium' || profile === 'high')
    expect(Boolean(scene.environment)).toBe(renderer.shadowMap.enabled)
    rig.dispose!()
  }
})

it('preserves illumination at the calibrated distance as fallback and mapped banks switch', () => {
  const { ctx, scene } = fixture(640)
  const rig = createModule(ctx)
  const key = scene.getObjectByName('Court key') as SpotLight
  const energy = (distance: number) => key.intensity / distance ** key.decay
  const reference = energy(6)
  const perimeter = energy(9)
  for (let cycle = 0; cycle < 3; cycle++) {
    rig.resize!(960, 540, 1)
    expect(energy(6)).toBeCloseTo(reference)
    expect(energy(9)).toBeLessThan(perimeter)
    rig.resize!(640, 360, 1)
    expect(energy(9)).toBeCloseTo(perimeter)
  }
  rig.dispose!()
})

it('releases depth and strengthens contact shading when shadow rendering stops', () => {
  const { ctx, scene, renderer } = fixture(960)
  const rig = createModule(ctx)
  const key = scene.getObjectByName('Court key') as SpotLight
  const contacts = scene.getObjectByName('Contact shadows') as Mesh
  const table = () => contacts.geometry.attributes.profile.getZ(12)
  const mapped = table()
  let releases = 0
  key.shadow.map = { dispose: () => releases++ } as unknown as typeof key.shadow.map
  const position = { x: 0, y: 1, z: 0 }
  const state = { ball: { position }, players: [{ position }, { position }] } as Snapshot
  renderer.shadowMap.enabled = false
  rig.frame!(state, 0, 0)
  rig.frame!(state, 0, 0)
  expect(key.castShadow).toBe(false)
  expect(key.shadow.map).toBeNull()
  expect(releases).toBe(1)
  expect(table()).toBeLessThan(mapped)
  renderer.shadowMap.enabled = true
  rig.frame!(state, 0, 0)
  expect(key.castShadow).toBe(true)
  expect(table()).toBe(mapped)
  rig.dispose!()
})

it('releases only owned GPU resources on loss and removes the listener on teardown', () => {
  const { ctx, scene } = fixture(960)
  const events = new EventTarget()
  Object.assign(ctx.canvas, {
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
  })
  const borrowed = new Texture()
  scene.environment = borrowed
  let releases = 0
  borrowed.addEventListener('dispose', () => { releases++ })
  const rig = createModule(ctx)
  const contacts = scene.getObjectByName('Contact shadows') as Mesh
  contacts.geometry.addEventListener('dispose', () => { releases++ })
  events.dispatchEvent(new Event('webglcontextlost'))
  expect(releases).toBe(1)
  expect(scene.environment).toBe(borrowed)
  rig.dispose!()
  events.dispatchEvent(new Event('webglcontextlost'))
  expect(releases).toBe(2)
  expect(scene.environment).toBe(borrowed)
})

it('retains a softer pose footprint under the mapped key', () => {
  const scene = new Scene()
  const actor = new Group()
  actor.name = 'athlete-0'
  const bone = new Bone()
  bone.name = 'chest'
  actor.add(bone)
  scene.add(actor)
  bone.position.set(0, 1.4, 2)
  scene.updateMatrixWorld()
  const contacts = soleContacts()
  contacts.sample(scene)
  const chest = contacts.bodies[1]
  expect(chest.x).toBeCloseTo(-0.5625)
  expect(chest.y).toBeCloseTo(2.5)
  expect(chest.z).toBeCloseTo(1.25)
  expect(chest.w).toBeCloseTo(0.088, 3)
  actor.visible = false
  contacts.sample(scene)
  expect(chest.length()).toBe(0)
  actor.visible = true
  contacts.sample(scene, true)
  expect(chest.x).toBeCloseTo(-0.5625)
  expect(chest.w).toBeCloseTo(0.052)
  contacts.sample(scene)
  expect(chest.w).toBeCloseTo(0.088, 3)
})

it('avoids unchanged contact streams and coalesces pending in-place updates', () => {
  const { ctx, scene } = fixture(960)
  const rig = createModule(ctx)
  const ball = { position: { x: 0, y: 1, z: 0 } }
  const players = [2, -2].map(z => ({ position: { x: 0, y: 0, z } }))
  const state = { players, ball } as Snapshot
  const contacts = scene.getObjectByName('Contact shadows') as Mesh
  const position = contacts.geometry.getAttribute('position') as import('three').BufferAttribute
  rig.frame!(state, 0, 0)
  const initial = position.version
  for (let i = 0; i < 30; i++) rig.frame!(state, 0, 0)
  expect(position.version).toBe(initial)
  players[0].position.x = 0.25
  rig.frame!(state, 0, 0)
  players[1].position.y = 0.15
  rig.frame!(state, 0, 0)
  ball.position.z = 0.1
  rig.frame!(state, 0, 0)
  expect(position.version).toBe(initial + 3)
  expect(position.updateRanges).toEqual([{ start: 0, count: 60 }])
  rig.dispose!()
})

it('mirrors both end courts exactly without swapping the differently tinted banks', () => {
  for (const width of [960, 1440]) {
    const { scene, ctx } = fixture(width)
    const rig = createModule(ctx)
    const { data, width: columns, height: rows } = scene.environment!.image as {
      data: Uint16Array, width: number, height: number
    }
    let mismatches = 0
    for (let row = 0; row < rows; row++) {
      for (let x = 0; x < columns / 2; x++) {
        const left = (row * columns + x) * 4
        const right = ((row + 1) * columns - 1 - x) * 4
        for (let i = 0; i < 4; i++) {
          if (data[left + i] !== data[right + i]) mismatches++
        }
      }
    }
    expect(mismatches).toBe(0)
    rig.dispose!()
  }
})

function perimeterStrip(color: number) {
  const strip = new InstancedMesh(new BoxGeometry(), new MeshStandardMaterial(), 4)
  strip.name = 'led-ribbon'
  for (let i = 0; i < 4; i++) {
    const yaw = Math.PI * i / 2
    strip.setMatrixAt(i, new Matrix4().makeScale(1, 0.04, 1)
      .setPosition(4.2 * Math.sin(yaw), 0.78, 7.7 * Math.cos(yaw)))
    strip.setColorAt(i, new Color(color))
  }
  return strip
}

it('changes the gallery lens tint between venues without recolouring or exposing the court differently', () => {
  function read(color: number) {
    const { scene, ctx, renderer } = fixture(640)
    const strip = perimeterStrip(color)
    scene.add(strip)
    const rig = createModule(ctx)
    const lens = scene.getObjectByName('Gallery lamp 0') as InstancedMesh
    const tint = lens.geometry.getAttribute('color')
    const court = ['Court key', 'Court fill'].map(name => {
      const light = scene.getObjectByName(name) as SpotLight
      return [light.color.getHex(), light.intensity]
    })
    const result = { warmth: tint.getX(0) - tint.getZ(0), court, exposure: renderer.toneMappingExposure }
    rig.dispose!()
    strip.dispose()
    strip.geometry.dispose()
    strip.material.dispose()
    return result
  }
  const cool = read(0x3b85f2)
  const warm = read(0xde3b24)
  expect(cool.warmth).toBeLessThan(0)
  expect(warm.warmth).toBeGreaterThan(0)
  expect(cool.court).toEqual(warm.court)
  expect(cool.exposure).toBe(warm.exposure)
})

it('derives the board horizon from the mounted symmetric venue and rejects an offset rig', () => {
  const { scene } = fixture()
  const strip = perimeterStrip(0x3b85f2)
  scene.add(strip)
  const ribbon = venuePalette(scene).ribbon!
  expect(ribbon.halfX).toBeCloseTo(4.2)
  expect(ribbon.halfZ).toBeCloseTo(7.7)
  expect(ribbon.elevation).toBeCloseTo(0.78)
  expect(ribbon.thickness).toBeCloseTo(0.04)
  expect(ribbon.color.getHex()).toBe(0x3b85f2)
  strip.position.x = 1
  expect(venuePalette(scene).ribbon).toBeUndefined()
  strip.dispose()
  strip.geometry.dispose()
  strip.material.dispose()
})

it('balances warm board return independently of overhead paint exposure', () => {
  const { scene, ctx } = fixture(960)
  const { bounce } = venuePalette(scene)
  const rig = createModule(ctx)
  const sky = scene.getObjectByProperty('type', 'HemisphereLight') as HemisphereLight
  const extra = (gain: number) => sky.groundColor.clone()
    .sub(bounce.clone().multiplyScalar(gain)).multiplyScalar(sky.intensity)
  const mapped = extra(1.04)
  expect(mapped.r).toBeGreaterThan(mapped.g)
  expect(mapped.g).toBeGreaterThan(mapped.b)
  expect(sky.color.getHex()).toBe(0xe0eeff)
  rig.resize!(390, 844, 1)
  const mobile = extra(1.04)
  expect(mobile.r).toBeCloseTo(mapped.r)
  expect(mobile.g).toBeCloseTo(mapped.g)
  expect(mobile.b).toBeCloseTo(mapped.b)
  expect(sky.color.getHex()).toBe(0xeff6ff)
  rig.dispose!()
})

it('connects both ends of each lighting bridge to its roof chord without free cable ends', () => {
  const { ctx, scene } = fixture(960)
  const rig = createModule(ctx)
  const truss = scene.getObjectByName('Lighting truss') as InstancedMesh
  truss.geometry.computeBoundingBox()
  const matrix = new Matrix4()
  const bounds = Array.from({ length: truss.count }, (_, i) => {
    truss.getMatrixAt(i, matrix)
    return truss.geometry.boundingBox!.clone().applyMatrix4(matrix)
  })
  const crosses = (box: Box3, x: number, y: number, z: number) =>
    box.min.x <= x && x <= box.max.x && box.min.y <= y && y <= box.max.y &&
    box.min.z <= z && z <= box.max.z
  for (const z of [-5, 0, 5]) for (const x of [-1.65, 1.65]) {
    const bridge = bounds.find(box => crosses(box, x, 7.56, z))!
    const clamp = bounds.find(box => crosses(box, x, 9.55, z))!
    expect(bridge).toBeDefined()
    expect(clamp).toBeDefined()
    const chain = bounds.filter(box => box.min.y > 7.5 && box.min.x > x - 0.2 &&
      box.max.x < x + 0.2 && box.min.z > z - 0.2 && box.max.z < z + 0.2)
    const reached = new Set([bridge])
    for (const link of reached) {
      for (const other of chain) if (link.intersectsBox(other)) reached.add(other)
    }
    expect(reached.has(clamp)).toBe(true)
    const cables = chain.filter(box => box.min.y < 8 && box.max.y > 9)
    expect(cables).toHaveLength(2)
    for (const cable of cables) {
      expect(chain.filter(other => other !== cable && cable.intersectsBox(other))).toHaveLength(2)
    }
  }
  rig.dispose!()
})

it('keeps the gallery return directional and nonnegative without raising the tabletop', () => {
  const { scene, ctx } = fixture()
  const rig = createModule(ctx)
  const probe = scene.getObjectByName('Gallery return') as LightProbe
  const irradiance = (x: number, y: number, z: number) =>
    probe.sh.getIrradianceAt(new Vector3(x, y, z).normalize(), new Vector3())
  for (let i = -100; i <= 100; i++) {
    const x = i / 100
    const value = irradiance(x, Math.sqrt(1 - x * x), 0)
    expect(Math.min(value.x, value.y, value.z)).toBeGreaterThanOrEqual(0)
  }
  expect(irradiance(0, 1, 0).x).toBeLessThan(0.015)
  expect(irradiance(1, 0, 0).x).toBeGreaterThan(irradiance(-1, 0, 0).x)
  expect(irradiance(0, 0, 1).x).toBeCloseTo(irradiance(0, 0, -1).x)
  rig.dispose!()
})

it('moves the sole footprint toward the grounded end during a heel or toe pivot', () => {
  const scene = new Scene()
  const actor = new Group()
  actor.name = 'athlete-0'
  const foot = new Bone()
  foot.name = 'leftFoot'
  actor.add(foot)
  scene.add(actor)
  const contacts = soleContacts()
  for (const pitch of [-0.48, 0, 0.48]) {
    foot.rotation.x = pitch
    const center = new Vector3(0, -0.092, 0.058).applyQuaternion(foot.quaternion)
    foot.position.y = -center.y + Math.abs(Math.sin(pitch)) * 0.105
    scene.updateMatrixWorld()
    contacts.sample(scene)
    const sole = contacts.soles[0]
    expect(sole.w).toBeCloseTo(1)
    if (pitch === 0) {
      expect(contacts.pivot[0]).toBeCloseTo(0)
      expect(sole.y).toBeCloseTo(center.z)
    } else {
      expect(contacts.pivot[0]).toBeGreaterThan(0.55)
      expect((sole.y - center.z) * Math.sign(pitch)).toBeGreaterThan(0.04)
    }
  }
})

it('projects the blade independently of the player roots and attenuates mapped contacts', () => {
  const p = {
    position: { x: 0, y: 0, z: 2 },
    paddle: { x: 0, y: TABLE.height + 0.09, z: 1 },
    rotation: { x: -1, y: 0, z: 0, w: 1 },
  }
  const blade = bladeContacts()
  const [p0, p1] = blade.patches
  blade.sample(p, 0, false)
  const flat = p0.w
  expect(flat).toBeGreaterThan(0.2)
  expect(blade.axes[0].x * p0.z).toBeCloseTo(1)
  blade.sample(p, 1, true)
  expect(p1.w).toBeLessThan(flat)
  p.rotation.x = 0
  blade.sample(p, 0, false)
  expect(p0.w).toBeLessThan(flat / 2)
  expect(blade.axes[0].y * p0.z).toBeGreaterThan(2)
  p.paddle.z = 1.9
  blade.sample(p, 0, false)
  expect(p0.w).toBe(0)
  p.paddle.z = 1.1
  p.paddle.y = 0.72
  blade.sample(p, 1, false)
  expect(p1.w).toBe(0)
})

it('samples both hands after posing and drops buried, out-of-bounds or hidden contacts', () => {
  const scene = new Scene()
  const actor = new Group()
  actor.name = 'athlete-0'
  const open = new Bone()
  const grip = new Bone()
  open.name = 'leftHand'
  grip.name = 'rightHand'
  open.position.set(0.1, TABLE.height + 0.09, 1.2)
  open.rotation.x = -Math.PI / 2
  grip.position.set(0.22, TABLE.height + 0.06, 1.32)
  actor.add(open, grip)
  scene.add(actor)
  const contacts = soleContacts()
  function sample(mapped = false) {
    scene.updateMatrixWorld()
    contacts.sample(scene, mapped)
  }
  sample()
  const [left, right] = contacts.palms
  expect(left.y).toBeCloseTo(1.268)
  expect(right.x).toBeCloseTo(0.212)
  expect(left.w).toBeGreaterThan(0.12)
  const strength = right.w
  sample(true)
  expect(right.w).toBeGreaterThan(0)
  expect(right.w).toBeLessThan(strength)
  open.position.y = 0.64
  grip.position.z = 1.68
  sample()
  expect(left.w + right.w).toBe(0)
  grip.position.z = 1.3
  sample()
  expect(right.w).toBeGreaterThan(0)
  actor.visible = false
  sample()
  expect(right.w).toBe(0)
})

it('returns the bank-projected shadow to the exact point of bounce', () => {
  const { scene, ctx } = fixture(640)
  const rig = createModule(ctx)
  const contacts = scene.getObjectByName('Contact shadows') as Mesh
  const { position } = contacts.geometry.attributes
  const ball = { position: { x: -0.4, y: 0, z: 1 } }
  const players = [2, -2].map(z => ({ position: { x: 0, y: 0, z } }))
  for (const gap of [0.16, 0.12, 0.08, 0.04, 0, 0.08]) {
    ball.position.y = TABLE.height + TABLE.ballRadius + gap
    rig.frame!({ players, ball } as Snapshot, 0, 0)
    const x = (position.getX(0) + position.getX(2)) / 2
    const z = (position.getZ(0) + position.getZ(2)) / 2
    const ratio = gap / (7 - TABLE.height - gap)
    expect(x).toBeCloseTo(-0.4 - 0.895 * ratio, 5)
    expect(z).toBeCloseTo(1 + ratio, 5)
  }
  rig.dispose!()
})

it('continues the bank projection onto the floor and softens the handoff at corners', () => {
  const { scene, ctx } = fixture(640)
  const rig = createModule(ctx)
  const contacts = scene.getObjectByName('Contact shadows') as Mesh
  const { position, profile } = contacts.geometry.attributes
  const ball = { position: { x: 1.2, y: TABLE.ballRadius + 0.16, z: 1 } }
  const players = [2, -2].map(z => ({ position: { x: 0, y: 0, z } }))
  const state = { players, ball } as Snapshot
  rig.frame!(state, 0, 0)
  expect((position.getZ(16) + position.getZ(18)) / 2).toBeCloseTo(7 / (7 - 0.16), 6)
  ball.position = { x: 0, y: TABLE.height + TABLE.ballRadius, z: TABLE.length / 2 }
  rig.frame!(state, 0, 0)
  const edge = profile.getZ(16)
  ball.position.x = TABLE.width / 2
  rig.frame!(state, 0, 0)
  expect(profile.getZ(16)).toBeCloseTo(1.5 * edge, 6)
  ball.position.x += 0.1
  rig.frame!(state, 0, 0)
  expect(profile.getZ(16)).toBeCloseTo(2 * edge, 6)
  rig.dispose!()
})

it('restores audience batches after culling without replacing the arena material', () => {
  const { scene } = fixture()
  const arena = new Group()
  arena.name = 'Arena'
  const source = new MeshStandardMaterial()
  const geometry = new BoxGeometry()
  const head = new InstancedMesh(geometry, source, 4)
  head.name = 'gallery-heads'
  const prop = new InstancedMesh(geometry, source, 4)
  prop.name = 'counter'
  arena.add(head, prop)
  scene.add(arena)
  const release = lightGallery(scene)
  expect(prop.material).toBe(source)
  expect(head.material).not.toBe(source)
  const compact = new InstancedMesh(geometry, head.material, 4)
  arena.remove(head)
  arena.add(compact)
  let disposed = 0
  head.material.addEventListener('dispose', () => disposed++)
  release()
  expect(disposed).toBe(1)
  expect(head.material).toBe(source)
  expect(compact.material).toBe(source)
  head.dispose()
  prop.dispose()
  compact.dispose()
  geometry.dispose()
  source.dispose()
})

it('aligns the four lamp arrays to the incident rays used on seating', () => {
  const group = new Group()
  const release = hangCeiling(group, true)
  const lens = group.getObjectByName('Strip diffusers') as InstancedMesh
  expect(lens.count).toBe(40)
  const transform = new Matrix4()
  for (let i = 0; i < 4; i++) {
    const lamp = group.getObjectByName('Gallery lamp ' + i) as InstancedMesh
    expect(lamp.count).toBe(8)
    expect(lamp.geometry.type).toBe('LatheGeometry')
    const centre = new Vector3()
    for (let j = 0; j < 8; j++) {
      lamp.getMatrixAt(j, transform)
      centre.add(new Vector3().setFromMatrixPosition(transform))
    }
    centre.multiplyScalar(1 / 8)
    expect(centre.y).toBeCloseTo(washLens.y)
    expect(Math.hypot(centre.x, centre.z)).toBeCloseTo(i % 2 ? washLens.x : washLens.z)
    const normal = new Vector3().setFromMatrixColumn(transform, 2).normalize()
    expect(normal.y).toBeCloseTo(-Math.sin(washLens.pitch))
    expect(normal.x * centre.x + normal.z * centre.z).toBeGreaterThan(2)
  }
  release()
})

it('projects the calf between the ankle and knee and follows a bent leg', () => {
  const scene = new Scene()
  const root = new Group(), foot = new Bone(), knee = new Bone()
  root.name = 'athlete-0'
  knee.name = 'leftLowerLeg'
  foot.name = 'leftFoot'
  root.add(knee, foot)
  scene.add(root)
  knee.position.set(0.1, 0.48, 1.78)
  foot.position.set(0, 0.09, 2.1)
  const contacts = soleContacts()
  const sample = (mapped = false) => {
    scene.updateMatrixWorld()
    contacts.sample(scene, mapped)
    return contacts.calves[0].clone()
  }
  const planted = sample()
  expect(planted.x).toBeLessThan(0)
  expect(planted.y).toBeGreaterThan(knee.position.z)
  expect(planted.y).toBeLessThan(foot.position.z)
  expect(planted.w).toBeGreaterThan(0.09)
  expect(sample(true).w).toBeLessThan(planted.w)
  knee.position.x += 0.2
  expect(sample().x - planted.x).toBeGreaterThan(0.08)
  root.position.y += 0.3
  const airborne = sample()
  expect(airborne.z).toBeGreaterThan(planted.z)
  expect(airborne.w).toBeLessThan(planted.w)
  root.visible = false
  expect(sample().length()).toBe(0)
})

it('aligns the broad axis to the projected shin and stays finite for a vertical projection', () => {
  const scene = new Scene()
  const root = new Group(), foot = new Bone(), knee = new Bone()
  root.name = 'athlete-1'
  knee.name = 'rightLowerLeg'
  foot.name = 'rightFoot'
  root.add(knee, foot)
  scene.add(root)
  foot.position.set(railX, 0.1, 0)
  const contacts = soleContacts()
  const sample = (x: number, z: number) => {
    knee.position.set(x, 0.49, z)
    scene.updateMatrixWorld()
    contacts.sample(scene)
    const { x: a, y: b, z: c, w: d } = contacts.calfAxes[3]
    expect(a * c + b * d).toBeCloseTo(0)
    expect(a * d - b * c).toBeGreaterThan(0)
    return [Math.abs(a), Math.abs(b), Math.hypot(c, d)]
  }
  const [alongX, y, width] = sample(railX - 0.25, 0)
  expect(alongX).toBeGreaterThan(width)
  expect(y).toBeCloseTo(0)
  const [x, alongZ] = sample(railX, 0.25)
  expect(x).toBeCloseTo(0)
  expect(alongZ).toBeCloseTo(alongX)
  const [radius] = sample(railX, 0)
  expect(radius).toBeCloseTo(width)
})
