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

it('blends the shoulder panel across the chest and sleeve surfaces', () => {
  const mat = new MeshBasicMaterial({ side: DoubleSide })
  const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0), 0, 0.28)
  for (const detail of ['match', 'compact'] as const) {
    const player = createAthlete(1, detail)
    const g = player.meshes.jersey.geometry
    const shirt = new Mesh(g, mat)
    const color = g.attributes.color
    let jump = 0,
      covered = 0
    for (const sign of [-1, 1])
      for (const z of [-0.039, -0.015, 0, 0.015, 0.039]) {
        let previous = NaN
        for (let i = 0; i <= 36; i++) {
          ray.ray.origin.set(sign * (0.13 + i * 0.003), 1.55, z)
          const [hit] = ray.intersectObject(shirt, false)
          const { a, b, c } = hit.face!,
            v = hit.barycoord!
          const brightness =
            color.getX(a) * v.x + color.getX(b) * v.y + color.getX(c) * v.z
          if (Number.isFinite(previous))
            jump = Math.max(jump, Math.abs(brightness - previous))
          previous = brightness
          covered++
        }
      }
    console.info(detail, { jump, covered })
    expect.soft(jump).toBeLessThan(0.045)
    player.dispose()
  }
  mat.dispose()
})
