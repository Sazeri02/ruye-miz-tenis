import { Color, Mesh, Raycaster, Triangle, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { createAthlete } from '../../src/characters'
import { kits } from '../../src/characters/body'
import { createMaterialLibrary } from '../../src/materials'

it.each([0, 1] as const)(
  'keeps the crown silhouette of athlete %i through a live detail swap',
  (side) => {
    const athlete = createAthlete(side)
    const hair = athlete.meshes.hair
    const ray = new Raycaster(new Vector3(), new Vector3(), 0, 0.16)
    const profile = () => {
      // Cast against the front faces of the actual bind geometry. Compare
      // the envelope of the locks, independent of the vertex layout.
      const mesh = new Mesh(hair.geometry, hair.material)
      const distances: number[] = []
      for (let i = 0; i < 64; i++) {
        const angle = (i * Math.PI) / 32
        ray.ray.direction.set(-Math.sin(angle), 0, -Math.cos(angle))
        for (const y of [1.716, 1.73, 1.745, 1.76, 1.77]) {
          ray.ray.origin.copy(ray.ray.direction).multiplyScalar(-0.16)
          ray.ray.origin.y = y
          const [hit] = ray.intersectObject(mesh, false)
          if (!hit) throw Error(`Open crown at ${angle} rad, ${y} m`)
          distances.push(hit.distance)
        }
      }
      return distances
    }
    const full = profile()
    athlete.setDetail('compact')
    const differences = profile()
      .map((distance, i) => Math.abs(distance - full[i]))
      .sort((a, b) => a - b)
    expect(differences[Math.floor(differences.length * 0.95)]).toBeLessThan(
      0.003,
    )
    expect(differences.at(-1)).toBeLessThan(0.005)
    athlete.dispose()
  },
)

it('graduates both napes from skin to dark hair at each detail level', () => {
  const ray = new Raycaster(new Vector3(), new Vector3(0, 0, 1), 0, 0.13)
  for (const side of [0, 1] as const) {
    const athlete = createAthlete(side)
    const skin = new Color(kits[side].tone).r
    const pigment = new Color(kits[side].hair).r
    for (const detail of ['match', 'compact'] as const) {
      athlete.setDetail(detail)
      const hair = athlete.meshes.hair
      const mesh = new Mesh(hair.geometry, hair.material)
      const { color } = hair.geometry.attributes
      // Interpolate across triangle interiors at 4 mm intervals, independent
      // of the number and placement of vertices in the two meshes.
      for (const x of [-0.02, 0, 0.02]) {
        let previous = 1
        for (let mm = 1590; mm <= 1650; mm += 4) {
          ray.ray.origin.set(x, mm / 1000, -0.16)
          const [hit] = ray.intersectObject(mesh, false)
          const { a, b, c } = hit.face!
          const w = hit.barycoord!
          const red =
            color.getX(a) * w.x + color.getX(b) * w.y + color.getX(c) * w.z
          const tint = (red - pigment) / (skin - pigment)
          if (mm === 1590) expect(tint).toBeGreaterThan(0.9)
          expect(Math.abs(tint - previous)).toBeLessThan(0.28)
          previous = tint
        }
        expect(previous).toBeLessThan(0.1)
      }
    }
    athlete.dispose()
  }
})

it('keeps comb guides continuous at the seam and orients the crown outward', () => {
  const finishes = createMaterialLibrary({ quality: 'high' })
  const tri = new Triangle(),
    axis = new Vector3(),
    normal = new Vector3()
  for (const side of [0, 1] as const) {
    const athlete = createAthlete(side, 'match', finishes)
    expect(athlete.meshes.hair.material).toHaveProperty(
      'defines.STUDIO_HAIR_GUIDES',
      1,
    )
    for (const detail of ['match', 'compact'] as const) {
      athlete.setDetail(detail)
      const geometry = athlete.meshes.hair.geometry
      const { position, hairGuide: guide } = geometry.attributes
      const indices = geometry.index!.array
      expect(guide.count).toBe(position.count)
      let largestStep = 0,
        minimumFacing = Infinity,
        crossings = 0,
        guided = 0
      for (let i = 0; i < indices.length; i += 3) {
        tri.a.fromBufferAttribute(position, indices[i])
        tri.b.fromBufferAttribute(position, indices[i + 1])
        tri.c.fromBufferAttribute(position, indices[i + 2])
        tri.getMidpoint(axis)
        if (axis.y < 1.68) continue // eyebrows share the hair draw
        axis.y = Math.max(0, axis.y - 1.71)
        minimumFacing = Math.min(
          minimumFacing,
          tri.getNormal(normal).dot(axis.normalize()),
        )
        for (let j = 0; j < 3; j++) {
          const a = indices[i + j],
            b = indices[i + ((j + 1) % 3)]
          const x = guide.getX(a),
            y = guide.getY(a)
          const u = guide.getX(b),
            v = guide.getY(b)
          // A single welded tip has no unique direction.
          if ((x === 0 && y === 0) || (u === 0 && v === 0)) continue
          guided++
          if (x * u <= 0 && y < 0 && v < 0) crossings++
          largestStep = Math.max(largestStep, Math.hypot(x - u, y - v))
        }
      }
      expect(minimumFacing).toBeGreaterThan(0)
      expect(guided).toBeGreaterThan(indices.length / 2)
      expect(crossings).toBeGreaterThan(0)
      expect(largestStep).toBeLessThan(0.15)
    }
    athlete.dispose()
  }
  finishes.dispose()
})

it('keeps the directional stream off the low and medium material paths', () => {
  for (const quality of ['low', 'medium'] as const) {
    const finishes = createMaterialLibrary({ quality })
    const athlete = createAthlete(1, 'compact', finishes)
    for (const detail of ['compact', 'match'] as const) {
      athlete.setDetail(detail)
      const mesh = athlete.meshes.hair
      expect(mesh.geometry.hasAttribute('hairGuide')).toBe(false)
      expect(mesh.geometry.hasAttribute('tangent')).toBe(false)
      expect(mesh.material.transparent).toBe(false)
    }
    athlete.dispose()
    finishes.dispose()
  }
})
