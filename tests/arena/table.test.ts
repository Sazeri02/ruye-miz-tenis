import {
  Box3,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Raycaster,
  Vector3,
  type DataTexture,
  type WebGLRenderer,
} from 'three'
import { describe, expect, it, vi } from 'vitest'
import { Parts } from '../../src/arena/batches'
import { makeTable } from '../../src/arena/table'
import { venueFor } from '../../src/arena/venue'
import { TABLE } from '../../src/contracts'

function table(venue: 'blue' | 'graphite') {
  const parts = new Parts()
  makeTable(parts, venueFor({} as HTMLCanvasElement, { venue }))
  const group = parts.build()
  group.updateMatrixWorld()
  return (name: string) => group.getObjectByName(name) as InstancedMesh
}

function instances(mesh: InstancedMesh) {
  mesh.geometry.computeBoundingBox()
  return Array.from({ length: mesh.count }, (_, i) => {
    const matrix = new Matrix4()
    mesh.getMatrixAt(i, matrix)
    const box = mesh.geometry.boundingBox!.clone().applyMatrix4(matrix)
    return { matrix, box }
  })
}

describe.each(['blue', 'graphite'] as const)('%s table fabrication', (venue) => {
  it('seats the four levellers in the sill and at their floor contact centres', () => {
    const batch = table(venue)
    const pads = instances(batch('table-pads'))
    const studs = instances(batch('table-studs'))
    const frame = instances(batch('table-frame'))
    expect(pads).toHaveLength(4)
    expect(studs).toHaveLength(4)
    for (const x of [-0.522, 0.522])
      for (const z of [-0.745, 0.745]) {
        const contact = new Vector3(x, 0, z)
        const pad = pads.find(({ box }) => box.containsPoint(contact))!.box
        expect(pad.min.y).toBeCloseTo(0, 6)
        expect(pad.getCenter(new Vector3()).setY(0).distanceTo(contact)).toBeLessThan(1e-6)
        const shaft = studs.find(({ box }) => box.intersectsBox(pad))!.box
        expect(shaft.min.y).toBeLessThan(pad.max.y)
        const upper = contact.clone().setY(shaft.max.y)
        expect(frame.some(({ box }) => box.containsPoint(upper))).toBe(true)
      }
    const deck = frame[0]!.box
    expect(deck.getSize(new Vector3()).x).toBeCloseTo(TABLE.width, 6)
    expect(deck.getSize(new Vector3()).z).toBeCloseTo(TABLE.length, 6)
    expect(deck.max.y).toBeCloseTo(TABLE.height - 0.002, 6)
    const backing = frame[1]!.box
    expect(backing.max.y).toBeCloseTo(deck.min.y, 6)
    expect(backing.min.y).toBeCloseTo(TABLE.height - 0.03, 6)
    expect(backing.max.x).toBeLessThan(deck.max.x)
    expect(backing.max.z).toBeLessThan(deck.max.z)
    for (const { box } of frame.slice(2)) {
      expect(box.max.y).toBeLessThanOrEqual(deck.min.y)
      expect(box.min.y).toBeGreaterThan(0)
    }
  })

  it('buries both cut ends of each leg and stay in the other frame members', () => {
    const parts = instances(table(venue)('table-frame'))
    const unit = new Box3(new Vector3(-0.5, -0.5, -0.5), new Vector3(0.5, 0.5, 0.5))
    const diagonal = parts.filter(({ matrix }) => {
      const up = new Vector3(0, 1, 0).transformDirection(matrix)
      return Math.abs(up.y) < 0.99
    })
    expect(diagonal).toHaveLength(venue === 'blue' ? 8 : 4)
    for (const beam of diagonal) {
      const others = parts
        .filter((part) => part !== beam)
        .map(({ matrix }) => matrix.clone().invert())
      for (const y of [-0.5, 0.5])
        for (const x of [-0.5, 0.5])
          for (const z of [-0.5, 0.5]) {
            const corner = new Vector3(x, y, z).applyMatrix4(beam.matrix)
            expect(others.some((m) => unit.containsPoint(corner.clone().applyMatrix4(m)))).toBe(
              true,
            )
          }
    }
  })

  it('keeps the inserted stripe between the face and the machined recess', () => {
    const batch = table(venue)
    const rails = batch('apron-block-shadow')
    const inserts = batch('lacquer-block')
    expect(rails.count).toBe(4)
    for (const { matrix } of instances(rails)) {
      // Offset the sightline to miss wordmarks, net clamp and corner covers.
      const depth = (y: number, mesh: InstancedMesh) => {
        const source = new Vector3(0.18, -y, 0.1).applyMatrix4(matrix)
        const inward = new Vector3(0, 0, -1).transformDirection(matrix)
        return new Raycaster(source, inward).intersectObject(mesh)[0]!.distance - 0.1
      }
      expect(depth(0.055, rails)).toBeCloseTo(0, 6)
      expect(depth(0.0825, rails)).toBeCloseTo(0.002, 6)
      expect(depth(0.0825, inserts)).toBeCloseTo(0.0005, 6)
    }
  })

  it('puts every bolt flange on the first exposed face, with a real blind socket', () => {
    const batch = table(venue)
    const bolts = batch('table-bolts')
    const supports = [batch('table-frame'), batch('lacquer-round')]
    expect(bolts.count).toBe(venue === 'blue' ? 12 : 14)
    for (const { matrix } of instances(bolts)) {
      const center = new Vector3().setFromMatrixPosition(matrix)
      const out = new Vector3(0, 1, 0).transformDirection(matrix)
      const source = center.clone().addScaledVector(out, 0.4)
      const ray = new Raycaster(source, out.negate())
      expect(ray.intersectObjects(supports)[0]!.distance).toBeCloseTo(0.4, 6)
      const recess = ray.intersectObject(bolts)[0]!.distance
      expect(recess).toBeLessThan(0.4)
      // Move the same ray off the socket centre onto its flat lip.
      ray.ray.origin.add(new Vector3(0.5, 0, 0).applyMatrix4(matrix).sub(center))
      const lip = ray.intersectObject(bolts)[0]!.distance
      expect(recess - lip).toBeGreaterThan(0.004)
    }
  })
})

it('shares one reproducible paint grain across inlays and frees it on teardown', () => {
  function paint(venue: 'blue' | 'graphite') {
    const batch = table(venue)
    const material = batch('table-fields').material as MeshStandardMaterial
    expect(batch('table-lines').material).toBe(material)
    const shader = { uniforms: {}, vertexShader: '', fragmentShader: '' } as Parameters<
      typeof material.onBeforeCompile
    >[0]
    material.onBeforeCompile(shader, {} as WebGLRenderer)
    const texture = shader.uniforms.paintGrain!.value as DataTexture
    expect(texture.generateMipmaps).toBe(true)
    const dispose = vi.spyOn(texture, 'dispose')
    material.dispose()
    expect(dispose).toHaveBeenCalledTimes(1)
    return texture.image.data
  }
  const first = paint('blue')
  expect(first.byteLength).toBe(32768)
  expect(first).toEqual(paint('graphite'))
})
