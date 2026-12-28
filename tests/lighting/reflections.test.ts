import { expect, it, vi } from 'vitest'
import {
  Bone, DataUtils, Group, type InstancedMesh, type MeshStandardMaterial,
  PerspectiveCamera, Scene, ShaderLib, Texture, Vector3,
} from 'three'
import { createModule as arena } from '../../src/arena'
import { TABLE, type StudioContext } from '../../src/contracts'
import { createModule as lights } from '../../src/lighting'
import { ceilingProbe } from '../../src/lighting/ceiling'
import { venuePalette } from '../../src/lighting/palette'
import { createModule as materials } from '../../src/materials'

it('resolves the diffuser openings without shifting overhead irradiance between probes', () => {
  function measure(size: number) {
    const map = ceilingProbe(size, venuePalette(new Scene()))
    const { data, width } = map.image
    // Integrate incident RGB over the upper hemisphere, weighted by
    // its cosine to the deck normal and the solid angle of each pixel.
    const rgb = [0, 0, 0]
    let peak = 0
    for (let y = size / 2; y < size; y++) {
      const angle = Math.PI * ((y + 0.5) / size - 0.5)
      const weight = Math.sin(angle) * Math.cos(angle) * (Math.PI / size) ** 2
      for (let x = 0; x < width; x++) {
        for (let k = 0; k < 3; k++) {
          const energy = DataUtils.fromHalfFloat(data[4 * (x + y * width) + k])
          peak = Math.max(peak, energy)
          rgb[k] += energy * weight
        }
      }
    }
    expect(peak).toBeGreaterThan(6.2) // the open strips exceed the whole-panel mean
    expect(peak).toBeLessThan(7.4)
    map.dispose()
    return rgb
  }
  const medium = measure(128)
  const high = measure(256)
  for (let i = 0; i < 3; i++) expect(Math.abs(medium[i] / high[i] - 1)).toBeLessThan(.005)
})

function mount() {
  const ctx = {
    scene: new Scene(), camera: new PerspectiveCamera(), canvas: { clientWidth: 960 },
    renderer: { capabilities: { maxTextureSize: 4096 }, shadowMap: {}, extensions: { has: () => true } },
  } as unknown as StudioContext
  const library = materials(ctx)
  const venue = arena(ctx)
  const { scene, camera, renderer } = ctx
  const batch = (name: string) => scene.getObjectByName(name) as InstancedMesh
  const paint = batch('table-fields').material as MeshStandardMaterial
  const original = [paint.onBeforeCompile, paint.onBeforeRender, paint.customProgramCacheKey]
  const rig = lights(ctx)
  function inspect(name: string) {
    const mesh = batch(name)
    const material = mesh.material as MeshStandardMaterial
    const shader = { ...ShaderLib.standard, uniforms: {} } as Parameters<typeof material.onBeforeCompile>[0]
    material.onBeforeCompile(shader, renderer)
    const sample = () => {
      scene.updateMatrixWorld()
      material.onBeforeRender(renderer, scene, camera, mesh.geometry, mesh, new Group())
      return shader.uniforms
    }
    return { material, shader, sample }
  }
  return { scene, library, venue, rig, inspect, original }
}

it('keeps one borrowed coating across all paint pieces and restores the venue hooks', () => {
  const { library, venue, rig, inspect, original } = mount()
  const { shader, material } = inspect('table-fields')
  expect(inspect('table-lines').material).toBe(material)
  expect(shader.uniforms.paintLimits.value).toEqual([TABLE.width / 2, TABLE.length / 2, .0015, .02])
  expect(shader.vertexShader).toContain('vRoughnessMapUv = (roughnessMapTransform * deckUv)')
  expect(shader.fragmentShader).toContain('courtCoverage')
  const shared = library.get('table')
  expect(material.map).toBe(shared.map)
  expect(material.roughnessMap).toBe(shared.roughnessMap)
  expect(material.bumpMap).toBe(shared.bumpMap)
  const release = vi.spyOn(shared.roughnessMap!, 'dispose')
  rig.dispose!()
  expect([material.onBeforeCompile, material.onBeforeRender, material.customProgramCacheKey]).toEqual(original)
  venue.dispose!()
  expect(release).not.toHaveBeenCalled()
  library.dispose()
  expect(release).toHaveBeenCalledTimes(1)
})

it('tracks posed shoes and ball at draw time, with no stale reflection after hiding or switching tiers', () => {
  const { scene, library, venue, rig, inspect } = mount()
  const floor = inspect('floor')
  const table = inspect('table-fields')
  expect(floor.shader.uniforms.floorPrint.value.name).toBe('arena/ink')
  expect(floor.sample().courtBlocker.value).toBe(true)
  expect(table.sample().courtBlocker.value).toBe(true)
  scene.getObjectByName('table-fields')!.visible = false
  scene.getObjectByName('net-tape')!.visible = false
  expect(floor.sample().courtBlocker.value).toBe(false)
  expect(table.sample().courtBlocker.value).toBe(false)
  const heel = floor.sample().courtHeels.value[0] as Vector3
  const span = floor.sample().courtSpans.value[0] as Vector3
  expect(heel.y).toBeLessThan(0)
  const root = new Group()
  const shoes = new Group()
  shoes.name = 'shoes'
  const bone = new Bone()
  root.name = 'athlete-0'
  bone.name = 'leftFoot'
  root.position.set(-.3, .092, 2.1)
  root.add(bone, shoes)
  const ball = new Group()
  ball.name = 'Match ball'
  ball.position.set(.32, TABLE.height + TABLE.ballRadius, -.8)
  scene.add(root, ball)
  const centre = table.sample().courtBall.value as Vector3
  expect(centre).toEqual(ball.position)
  floor.sample()
  expect(heel.y).toBeCloseTo(.051)
  expect(span.z).toBeCloseTo(.154)
  bone.rotation.y = Math.PI / 2
  floor.sample()
  expect(span.x).toBeCloseTo(.154)
  shoes.visible = false
  floor.sample()
  expect(heel.y).toBeLessThan(0)
  shoes.visible = true
  root.visible = ball.visible = false
  floor.sample()
  table.sample()
  expect(heel.y).toBeLessThan(0)
  expect(centre.y).toBeLessThan(0)
  rig.resize!(640, 360, 1)
  expect(floor.sample().courtProbe.value).toBe(false)
  rig.resize!(1280, 720, 1)
  expect(floor.sample().courtProbe.value).toBe(true)
  const other = new Texture()
  floor.material.envMap = other
  expect(floor.sample().courtProbe.value).toBe(false)
  scene.environment = other
  expect(table.sample().courtProbe.value).toBe(false)
  rig.dispose!()
  expect(scene.environment).toBe(other)
  other.dispose()
  venue.dispose!()
  library.dispose()
})
