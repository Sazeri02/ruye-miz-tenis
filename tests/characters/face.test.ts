import { it, expect } from 'vitest'
import { Ray, Vector3 } from 'three'
import { createAthlete } from '../../src/characters'

it('keeps the inner and outer iris visible across the curved eye surface', () => {
  for (const level of ['match', 'compact'] as const) {
    const athlete = createAthlete(0, level)
    const g = athlete.meshes.eyes.geometry
    const { position, color } = g.attributes
    const indices = g.index!.array
    const hit = new Vector3(),
      a = new Vector3(),
      b = new Vector3(),
      c = new Vector3()
    const ray = new Ray(new Vector3(), new Vector3(0, 0, -1))
    function redAt(x: number) {
      ray.origin.set(x, 1.644, 0.18)
      let front = -Infinity,
        value = Infinity
      for (let i = 0; i < indices.length; i += 3) {
        a.fromBufferAttribute(position, indices[i])
        b.fromBufferAttribute(position, indices[i + 1])
        c.fromBufferAttribute(position, indices[i + 2])
        if (!ray.intersectTriangle(a, b, c, true, hit) || hit.z <= front)
          continue
        front = hit.z
        value =
          (color.getX(indices[i]) +
            color.getX(indices[i + 1]) +
            color.getX(indices[i + 2])) /
          3
      }
      return value
    }
    for (const s of [-1, 1]) {
      for (const d of [-1, 1]) {
        const iris = redAt(s * (0.032 + d * 0.0035)),
          white = redAt(s * (0.032 + d * 0.008))
        expect(Number.isFinite(white)).toBe(true)
        expect(iris).toBeLessThan(0.15)
        expect(white - iris).toBeGreaterThan(0.2)
      }
    }
    athlete.dispose()
  }
})
