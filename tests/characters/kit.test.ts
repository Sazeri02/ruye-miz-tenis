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

it('follows the free shoulder in the seed-zero tick 80 service without a peaked panel', () => {
  for (const detail of ['match', 'compact'] as const) {
    const player = createAthlete(0, detail)
    const arm = player.bones.leftUpperArm
    arm.position.x = 0.192
    arm.quaternion
      .set(-0.5418834671, -0.1829581827, 0.3302535683, 0.7508802781)
      .normalize()
    player.root.updateMatrixWorld(true)
    const jersey = player.meshes.jersey
    const columns = detail === 'match' ? 24 : 16
    const sample = (i: number, j: number) =>
      jersey.getVertexPosition((27 + i) * (columns + 1) + j, new Vector3())
    const angles = []
    for (let i = 7; i <= 10; i++) {
      let peak = 0
      for (let j = 0; j <= columns / 2; j++) {
        const p = sample(i, j)
        const v = p.clone().sub(sample(i - 1, j)),
          w = sample(i + 1, j).sub(p)
        peak = Math.max(peak, (v.angleTo(w) * 180) / Math.PI)
      }
      angles.push(peak)
    }
    console.info('bend', detail, angles.map((n) => n.toFixed(2)).join(','))
    expect.soft(Math.max(...angles)).toBeLessThan(58)
    player.dispose()
  }
})

it('covers the last upper arm ring during the serve', () => {
  for (const detail of ['match', 'compact'] as const) {
    const player = createAthlete(0, detail)
    const arm = player.bones.leftUpperArm
    arm.position.x = 0.192
    arm.quaternion
      .set(-0.5418834671, -0.1829581827, 0.3302535683, 0.7508802781)
      .normalize()
    player.root.updateMatrixWorld(true)
    const { skin, jersey } = player.meshes
    const points = skin.geometry.attributes.position
    const armIndex = player.skeleton.bones.indexOf(arm)
    const ids = skin.geometry.attributes.skinIndex
    const ray = new Raycaster()
    let covered = 0,
      gap = Infinity
    jersey.computeBoundingSphere()
    for (let i = 0; i < points.count; i++) {
      if (
        Math.abs(points.getY(i) - 1.302) > 0.0001 ||
        ids.getY(i) !== armIndex ||
        points.getX(i) < 0.224
      )
        continue
      skin.getVertexPosition(i, ray.ray.origin)
      ray.ray.direction
        .set(points.getX(i) - 0.224, 0, points.getZ(i))
        .normalize()
        .applyQuaternion(arm.quaternion)
      ray.far = 0.04
      const side = jersey.material.side
      jersey.material.side = DoubleSide
      const [hit] = ray.intersectObject(jersey, false)
      jersey.material.side = side
      if (!hit) throw Error('Upper arm protrudes through sleeve')
      gap = Math.min(gap, hit.distance)
      covered++
    }
    console.info('clearance', detail, covered, gap)
    expect(covered).toBeGreaterThanOrEqual(8)
    expect(gap).toBeGreaterThan(0.001)
    player.dispose()
  }
})

it('lays the neckline trim on the outside of the chest without a hidden return', () => {
  for (const detail of ['match', 'compact'] as const) {
    const player = createAthlete(0, detail)
    const shirt = player.meshes.jersey
    const stride = detail === 'match' ? 25 : 17
    let peak = 0,
      rise = Infinity
    for (const j of [stride - 2, 0, 1]) {
      const sample = (row: number) =>
        shirt.getVertexPosition(row * stride + j, new Vector3())
      for (let i = 17; i <= 19; i++) {
        const prev = sample(i - 1),
          mid = sample(i),
          next = sample(i + 1)
        rise = Math.min(rise, next.y - mid.y)
        peak = Math.max(
          peak,
          (mid.clone().sub(prev).angleTo(next.sub(mid)) * 180) / Math.PI,
        )
      }
    }
    console.info('neckline', detail, { rise, peak })
    expect.soft(rise).toBeGreaterThan(0.003)
    expect.soft(peak).toBeLessThan(60)
    player.dispose()
  }
})

it.each(['compact', 'match'] as const)(
  'cuts all %s neck binding layers to the same rise',
  (detail) => {
    const athlete = createAthlete(0, detail)
    const positions = athlete.meshes.jersey.geometry.attributes.position
    const stride = detail === 'match' ? 25 : 17
    for (let row = 21; row <= 26; row++) {
      const rise = (col: number) =>
        positions.getY(row * stride + col) -
        positions.getY((row - 1) * stride + col)
      for (let col = 1; col < stride; col++)
        expect(Math.abs(rise(col) - rise(0))).toBeLessThan(2e-7)
    }
    athlete.dispose()
  },
)
