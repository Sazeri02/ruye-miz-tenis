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
