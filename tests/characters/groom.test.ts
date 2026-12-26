import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { it, expect } from 'vitest'
import { createAthlete } from '../../src/characters'

it('covers the cranial vault below both parted styles across detail levels', () => {
  const material = new MeshBasicMaterial({ side: DoubleSide })
  const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0), 0, 0.11)
  for (const level of ['match', 'compact'] as const)
    for (const side of [0, 1] as const) {
      const athlete = createAthlete(side, level)
      const skin = new Mesh(athlete.meshes.skin.geometry, material)
      const hair = new Mesh(athlete.meshes.hair.geometry, material)
      let count = 0,
        margin = Infinity,
        exposed = 0
      for (let i = -6; i <= 6; i++)
        for (let j = -8; j <= 8; j++) {
          ray.ray.origin.set(0.011 * i, 1.82, 0.011 * j)
          const [scalp] = ray.intersectObject(skin, false)
          if (!scalp) continue
          const [groom] = ray.intersectObject(hair, false)
          const gap = scalp.distance - (groom?.distance ?? 0.11)
          count++
          if (gap < 0) exposed++
          margin = Math.min(margin, gap)
        }
      console.info(level, side, { count, margin, exposed })
      expect(count).toBeGreaterThan(130)
      expect.soft(exposed).toBe(0)
      expect.soft(margin).toBeGreaterThan(0.002)
      athlete.dispose()
    }
  material.dispose()
})

it('binds orthogonal anisotropy frames on both live geometry buffers', async () => {
  const { createMaterialLibrary } = await import('../../src/materials')
  const library = createMaterialLibrary({ quality: 'high' })
  const athlete = createAthlete(1, 'match', library)
  const hair = athlete.meshes.hair
  expect(hair.material).toHaveProperty('anisotropy', 0.66)
  const n = new Vector3(),
    t = new Vector3()
  for (const level of ['match', 'compact', 'match'] as const) {
    athlete.setDetail(level)
    const { tangent, normal } = hair.geometry.attributes
    expect(tangent.count).toBe(normal.count)
    let max = 0
    for (let i = 0; i < tangent.count; i++) {
      n.fromBufferAttribute(normal, i)
      t.fromBufferAttribute(tangent, i)
      max = Math.max(
        max,
        Math.abs(n.dot(t)),
        Math.abs(t.length() - 1),
        Math.abs(1 - tangent.getW(i)),
      )
    }
    console.info('frame error', level, max)
    expect(max).toBeLessThan(1e-5)
  }
  athlete.dispose()
  library.dispose()
})

it('preserves concha relief and keeps the swept hair out of the upper ear', () => {
  const material = new MeshBasicMaterial({ side: DoubleSide })
  for (const detail of ['match', 'compact'] as const)
    for (const side of [0, 1] as const) {
      const player = createAthlete(side, detail)
      const skin = new Mesh(player.meshes.skin.geometry, material)
      const hair = new Mesh(player.meshes.hair.geometry, material)
      for (const s of [-1, 1]) {
        const ray = new Raycaster(
          new Vector3(),
          new Vector3(-s, 0, 0),
          0,
          0.035,
        )
        const profile = (y: number, z: number) => {
          ray.ray.origin.set(0.105 * s, y, z)
          const [ear] = ray.intersectObject(skin, false)
          const [lock] = ray.intersectObject(hair, false)
          expect(ear).toBeDefined()
          expect(lock?.distance ?? Infinity).toBeGreaterThan(ear.distance)
          return 0.105 - ear.distance
        }
        const bowl = profile(1.623, 0.001)
        const rim = profile(1.649, -0.004)
        expect(rim - bowl).toBeGreaterThan(0.004)
        for (let i = 0; i <= 6; i++)
          profile(1.642 + i * 0.001, -0.008 + i * 0.001)
      }
      player.dispose()
    }
  material.dispose()
})

it('uses one continuous skin surface from the collar around the nape to the crown', () => {
  for (const detail of ['match', 'compact'] as const) {
    const athlete = createAthlete(0, detail)
    const mesh = athlete.meshes.skin
    const g = mesh.geometry,
      p = g.attributes.position
    const ids = g.index!.array
    const parent = Array.from({ length: p.count }, (_, i) => i)
    function root(i: number) {
      while (parent[i] !== i) {
        parent[i] = parent[parent[i]]
        i = parent[i]
      }
      return i
    }
    for (let i = 0; i < ids.length; i += 3) {
      const a = root(ids[i])
      parent[root(ids[i + 1])] = a
      parent[root(ids[i + 2])] = a
    }
    const rings = new Set<number>()
    let n = 0
    for (let i = 0; i < p.count; i++) {
      if (
        Math.abs(p.getX(i)) > 0.01 ||
        p.getZ(i) > -0.04 ||
        p.getY(i) < 1.45 ||
        p.getY(i) > 1.71
      )
        continue
      rings.add(root(i))
      n++
    }
    expect(n).toBeGreaterThan(15)
    expect(rings.size).toBe(1)
    athlete.dispose()
  }
})
