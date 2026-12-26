import { Mesh, DoubleSide, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { createAthlete } from '../../src/characters'

it('slopes from the collar to the outer deltoid without a raised second cap', () => {
  const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0), 0, 0.25)
  const mat = new MeshBasicMaterial({ side: DoubleSide })
  for (const detail of ['match', 'compact'] as const) {
    const player = createAthlete(0, detail)
    const shirt = new Mesh(player.meshes.jersey.geometry, mat)
    let ridge = 0,
      peak = 0
    for (const sign of [-1, 1])
      for (const z of [-0.03, 0, 0.03]) {
        let low = Infinity
        const points: number[] = []
        for (let i = 0; i <= 32; i++) {
          ray.ray.origin.set(sign * (0.075 + i * 0.005), 1.55, z)
          const [hit] = ray.intersectObject(shirt, false)
          if (!hit) throw Error('No shoulder surface')
          const y = hit.point.y
          points.push(y)
          low = Math.min(low, y)
          ridge = Math.max(ridge, y - low)
          if (i >= 2)
            peak = Math.max(
              peak,
              Math.abs(y - 2 * points[i - 1] + points[i - 2]),
            )
        }
      }
    console.info('shoulder', detail, { ridge, peak })
    expect(ridge).toBeLessThan(0.0015)
    expect(peak).toBeLessThan(0.0025)
    player.dispose()
  }
  mat.dispose()
})
