import { blinkAt } from '../../src/characters/gaze'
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

it('keeps both sculpted brows close to the underlying ridge', () => {
  for (const side of [0, 1] as const)
    for (const level of ['match', 'compact'] as const) {
      const a = createAthlete(side, level)
      const skin = a.meshes.skin.geometry
      const hair = a.meshes.hair.geometry
      const p = hair.attributes.position
      const q = skin.attributes.position
      const index = skin.index!.array
      const ray = new Ray(new Vector3(), new Vector3(0, 0, -1))
      const x = new Vector3(),
        y = new Vector3(),
        z = new Vector3(),
        hit = new Vector3()
      const columns = level === 'match' ? 17 : 11
      let maximum = -Infinity,
        minimum = Infinity
      for (let patch = 0; patch < 2; patch++)
        for (let i = 1; i < columns - 1; i++) {
          const k = (patch * 5 + 2) * columns + i
          ray.origin.set(p.getX(k), p.getY(k), 0.2)
          let front = -Infinity
          for (let j = 0; j < index.length; j += 3) {
            x.fromBufferAttribute(q, index[j])
            y.fromBufferAttribute(q, index[j + 1])
            z.fromBufferAttribute(q, index[j + 2])
            if (ray.intersectTriangle(x, y, z, true, hit))
              front = Math.max(front, hit.z)
          }
          minimum = Math.min(minimum, p.getZ(k) - front)
          maximum = Math.max(maximum, p.getZ(k) - front)
        }
      console.info(level, side, { minimum, maximum })
      expect.soft(minimum).toBeGreaterThan(0)
      expect.soft(maximum).toBeLessThan(0.0035)
      a.dispose()
    }
})

it('tracks in head space, converges on a nearby ball and recentres behind play', () => {
  const athlete = createAthlete(0)
  const { root, bones } = athlete
  root.rotation.y = 1.2
  bones.head.rotation.set(0.3, -0.27, 0.09)
  root.updateMatrixWorld(true)
  const eyes = ['rightIris', 'leftIris'].map((name) =>
    bones.head.getObjectByName(name)!,
  )
  const bind = eyes.map((m) => m.position.clone())
  function aim(x: number, y: number, z: number) {
    root.gaze!.aim(bones.head.localToWorld(new Vector3(x, y, z)))
    root.updateMatrixWorld(true)
    return eyes.map((m, i) => m.position.clone().sub(bind[i]))
  }
  for (const sign of [1, -1]) {
    for (const diff of aim(sign * 3, sign * 1.4, 1)) {
      expect(diff.x * sign).toBeCloseTo(0.0032, 6)
      expect(diff.y * sign).toBeCloseTo(0.00085, 6)
      expect(diff.length()).toBeLessThan(0.004)
    }
  }
  const [a, b] = aim(0, 0.066, 0.44)
  expect(a.x).toBeGreaterThan(0)
  expect(b.x).toBeCloseTo(-a.x, 6)
  for (const diff of aim(1, 1, -1)) expect(diff.length()).toBeLessThan(1e-6)
  root.gaze!.aim()
  root.updateMatrixWorld(true)
  expect(eyes.map((eye) => eye.position)).toEqual(bind)
  athlete.dispose()
})

it('covers each cornea with actual skin and suppresses the break blink in rallies', () => {
  const athlete = createAthlete(0)
  const { skin, eyes } = athlete.meshes
  const hit = new Vector3(),
    a = new Vector3(),
    b = new Vector3(),
    c = new Vector3()
  const ray = new Ray(new Vector3(), new Vector3(0, 0, -1))
  function front(mesh: typeof eyes) {
    const ids = mesh.geometry.index!.array
    const points = Array.from(
      { length: mesh.geometry.attributes.position.count },
      (_, i) => mesh.getVertexPosition(i, new Vector3()),
    )
    let z = -Infinity
    for (let i = 0; i < ids.length; i += 3) {
      a.copy(points[ids[i]])
      b.copy(points[ids[i + 1]])
      c.copy(points[ids[i + 2]])
      if (ray.intersectTriangle(a, b, c, true, hit)) z = Math.max(z, hit.z)
    }
    return z
  }
  for (const step of [0, 16, 21, 44]) {
    const amount = blinkAt(31 + step, 0, 'point', 0)
    expect(blinkAt(31 + step, 0, 'rally', 0)).toBe(0)
    const closed = step === 16 || step === 21
    expect(amount).toBe(+closed)
    athlete.root.gaze!.close(amount)
    athlete.root.updateMatrixWorld(true)
    for (const sign of [-1, 1]) {
      ray.origin.set(sign * 0.032, 1.6442, 0.18)
      expect(front(skin) > front(eyes)).toBe(closed)
    }
  }
  expect(blinkAt(47, 1, 'point', 0)).toBe(0)
  expect(blinkAt(69, 1, 'point', 0)).toBe(1)
  athlete.dispose()
})

it('bounds lip relief against the facial surface in each detail preset', () => {
  for (const side of [0, 1] as const)
    for (const level of ['match', 'compact'] as const) {
      const model = createAthlete(side, level)
      const g = model.meshes.skin.geometry
      const ids = g.index!.array,
        p = g.attributes.position
      const ray = new Ray(new Vector3(), new Vector3(0, 0, -1))
      const a = new Vector3(),
        b = new Vector3(),
        c = new Vector3(),
        hit = new Vector3()
      let peak = 0,
        checks = 0
      for (const x of [-0.016, -0.008, 0.00025, 0.008, 0.016]) {
        for (const y of [1.5705, 1.5735]) {
          ray.origin.set(x, y, 0.2)
          const layers: number[] = []
          for (let i = 0; i < ids.length; i += 3) {
            a.fromBufferAttribute(p, ids[i])
            b.fromBufferAttribute(p, ids[i + 1])
            c.fromBufferAttribute(p, ids[i + 2])
            if (ray.intersectTriangle(a, b, c, true, hit) && hit.z > 0.075)
              layers.push(hit.z)
          }
          if (layers.length < 2) continue
          peak = Math.max(peak, Math.max(...layers) - Math.min(...layers))
          checks++
        }
      }
      console.info(side, level, { peak, checks })
      expect.soft(checks).toBeGreaterThanOrEqual(8)
      expect.soft(peak).toBeLessThan(0.0028)
      model.dispose()
    }
})

it.each(['match', 'compact'] as const)(
  'seats the %s outer canthus at the orbital rim',
  (detail) => {
    const point = new Vector3(),
      a = new Vector3(),
      b = new Vector3(),
      c = new Vector3()
    const ray = new Ray(new Vector3(), new Vector3(0, 0, -1))
    for (const side of [0, 1] as const) {
      const actor = createAthlete(side, detail)
      const skin = actor.meshes.skin.geometry,
        p = skin.attributes.position,
        ids = skin.attributes.skinIndex
      const eye = actor.meshes.eyes.geometry.attributes.position
      const lids = actor.skeleton.bones.map((bone, i) =>
        bone.name.endsWith('Lid') ? i : -1,
      )
      for (const sign of [-1, 1]) {
        // The lateral tip of each sclera should meet the face even in profile.
        let outer = -Infinity
        for (let i = 0; i < eye.count; i++) {
          if (eye.getX(i) * sign <= outer) continue
          outer = eye.getX(i) * sign
          ray.origin.fromBufferAttribute(eye, i)
        }
        const z = ray.origin.z
        ray.origin.z = 0.2
        let surface = -Infinity
        const triangles = skin.index!.array
        for (let i = 0; i < triangles.length; i += 3) {
          if (lids.includes(ids.getY(triangles[i]))) continue
          if (
            ray.intersectTriangle(
              a.fromBufferAttribute(p, triangles[i]),
              b.fromBufferAttribute(p, triangles[i + 1]),
              c.fromBufferAttribute(p, triangles[i + 2]),
              true,
              point,
            )
          )
            surface = Math.max(surface, point.z)
        }
        console.info('outer corner', side, detail, sign, z - surface)
        expect.soft(Math.abs(z - surface)).toBeLessThan(0.0006)
      }
      actor.dispose()
    }
  },
)
