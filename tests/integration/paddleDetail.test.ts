import {
  Box3, type BufferGeometry, type DataTexture, type Mesh, type MeshStandardMaterial,
  NoColorSpace, Raycaster, Scene, SRGBColorSpace, Vector3,
} from 'three'
import { expect, test, vi } from 'vitest'
import { paddles } from '../../src/app/paddles'
import type { StudioContext } from '../../src/contracts'

function mount() {
  const scene = new Scene()
  const model = paddles({ scene } as StudioContext)
  scene.updateMatrixWorld(true)
  const parts = (side: number) => scene.getObjectByName('Match paddle ' + side)!.children as
    Mesh<BufferGeometry, MeshStandardMaterial>[]
  return { scene, model, near: parts(0), far: parts(1) }
}

test('the bonded layers retain the blade outline and both outward-facing contact planes', () => {
  const { model, near: [core, red, black] } = mount()
  const size = (mesh: Mesh) => new Box3().setFromObject(mesh).getSize(new Vector3())
  expect(size(core).toArray()).toEqual([.15, .158, .006].map(n => expect.closeTo(n, 7)))
  for (const [sheet, side] of [[red, 1], [black, -1]] as const) {
    expect(size(sheet).toArray()).toEqual([.1496, .1576, .003].map(n => expect.closeTo(n, 7)))
    const ray = new Raycaster()
    ray.ray.direction.set(0, 0, -side)
    // Probe just inside the perimeter of the 48-sided contact-shadow
    // receiver as well as the centre and the cut through the throat.
    for (let i = 0; i < 48; i++) {
      const angle = 2 * Math.PI * i / 48
      for (const radius of [.01, .88, .9999]) {
        ray.ray.origin.set(.0748 * radius * Math.cos(angle), .0788 * radius * Math.sin(angle), side * .1)
        const [hit] = ray.intersectObject(sheet)
        expect(hit?.point.z).toBeCloseTo(side * .006, 7)
        expect(hit.face!.normal.z * side).toBeGreaterThan(.99)
      }
    }
  }
  model.dispose!()
})

test('the blade and both rubbers form one closed shell across all material seams', () => {
  const { model, near } = mount()
  const edges = new Set<string>()
  const point = new Vector3()
  for (const mesh of near.slice(0, 3)) {
    // Weld duplicate UV and colour vertices in world space to a micron.
    const { position } = mesh.geometry.attributes
    const keys = Array.from({ length: position.count }, (_, i) =>
      point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld)
        .multiplyScalar(1e6).round().toArray().join(','))
    const index = mesh.geometry.index!
    for (let i = 0; i < index.count; i += 3) {
      for (let j = 0; j < 3; j++) {
        const a = keys[index.getX(i + j)]
        const b = keys[index.getX(i + (j + 1) % 3)]
        if (a === b || edges.has(a + '/' + b)) throw new Error('Degenerate or repeated edge at ' + a)
        edges.add(a + '/' + b)
      }
    }
  }
  // Adjacent triangles must traverse each shared edge in opposite directions.
  for (const edge of edges) {
    const [a, b] = edge.split('/')
    if (!edges.has(b + '/' + a)) throw new Error('Open seam at ' + edge)
  }
  model.dispose!()
})

test('the grip and heel band keep the two native tapered twelve-sided profiles', () => {
  const { model, near: [, , , grip, band] } = mount()
  for (const [part, bottom, top, lowerRadius, upperRadius] of [
    [grip, -.186, -.066, .018, .013],
    [band, -.184, -.178, .0181, .0181],
  ] as const) {
    const positions = part.geometry.attributes.position
    const actual = new Vector3()
    const corners = new Set<string>()
    for (let i = 0; i < positions.count; i++) {
      actual.fromBufferAttribute(positions, i).applyMatrix4(part.matrixWorld)
      const upper = actual.y > (top + bottom) / 2
      expect(actual.y).toBeCloseTo(upper ? top : bottom, 7)
      const radius = Math.hypot(actual.x, actual.z / .73)
      if (radius < 1e-8) continue // cap centre
      expect(radius).toBeCloseTo(upper ? upperRadius : lowerRadius, 7)
      const step = Math.atan2(actual.x, actual.z / .73) * 6 / Math.PI
      expect(step).toBeCloseTo(Math.round(step), 6)
      corners.add(upper + '/' + (Math.round(step) + 12) % 12)
    }
    expect(corners.size).toBe(24)
  }
  model.dispose!()
})

test('the rubber has a smoother centre, a matte margin and filtered colour and relief', () => {
  const { model, near: [, red, black] } = mount()
  const { map, bumpMap, roughnessMap, roughness } = red.material
  expect(map!.colorSpace).toBe(SRGBColorSpace)
  expect(map!.generateMipmaps).toBe(true)
  expect(roughnessMap).toBe(black.material.roughnessMap)
  expect(bumpMap).toBe(roughnessMap)
  expect(roughnessMap!.colorSpace).toBe(NoColorSpace)
  expect(roughnessMap!.generateMipmaps).toBe(true)
  const { width, height, data } = (roughnessMap as DataTexture).image
  function patch(u: number) {
    let sum = 0
    for (let x = -3; x <= 3; x++) for (let y = -3; y <= 3; y++) {
      const pixel = (height / 2 + y) * width + Math.floor(u * width) + x
      sum += data[2 * pixel + 1]
    }
    return roughness * sum / (49 * 255)
  }
  expect(patch(.5)).toBeGreaterThan(.42)
  expect(patch(.94) - patch(.5)).toBeGreaterThan(.08)
  model.dispose!()
})

test('both players share five opaque draws and release all local resources once', () => {
  const { scene, model, near, far } = mount()
  const resources = new Set<{ dispose(): void }>()
  expect(near).toHaveLength(5)
  near.forEach(({ geometry, material, castShadow, receiveShadow }, i) => {
    expect(far[i].geometry).toBe(geometry)
    expect(far[i].material).toBe(material)
    expect(material.transparent).toBe(false)
    expect(castShadow && receiveShadow).toBe(true)
    for (const item of [geometry, material, material.map, material.bumpMap, material.roughnessMap]) {
      if (item) resources.add(item)
    }
  })
  const released = [...resources].map(item => vi.spyOn(item, 'dispose'))
  model.dispose!()
  model.dispose!()
  expect(scene.children).toHaveLength(0)
  for (const release of released) expect(release).toHaveBeenCalledTimes(1)
})
