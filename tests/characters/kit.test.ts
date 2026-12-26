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

it('supports sleeve volume through a raised and internally rotated upper arm', () => {
  for (const level of ['match', 'compact'] as const) {
    const player = createAthlete(1, level)
    const mesh = player.meshes.jersey
    const columns = level === 'match' ? 24 : 16,
      stride = columns + 1
    const rest = mesh.geometry.attributes.position
    let minimum = 1
    const a = new Vector3(),
      b = new Vector3()
    for (const side of [0, 1]) {
      const arm = player.bones[side === 0 ? 'leftUpperArm' : 'rightUpperArm']
      const sign = side === 0 ? 1 : -1
      for (const flex of [-0.4, -1.2, -1.8, -2.22]) {
        arm.rotation.set(flex, 0.79 * sign, 0.42 * sign, 'XYZ')
        player.root.updateMatrixWorld(true)
        for (let row = 8; row <= 11; row++) {
          const start =
            27 * stride + side * (14 * stride + columns) + row * stride
          for (let k = 0; k < columns / 2; k++) {
            const i = start + k,
              j = i + columns / 2
            const original = a
              .fromBufferAttribute(rest, i)
              .distanceTo(b.fromBufferAttribute(rest, j))
            const posed = mesh
              .getVertexPosition(i, a)
              .distanceTo(mesh.getVertexPosition(j, b))
            minimum = Math.min(minimum, posed / original)
          }
        }
      }
    }
    console.info('sleeve volume', level, minimum)
    expect.soft(minimum).toBeGreaterThan(0.825)
    player.dispose()
  }
})
