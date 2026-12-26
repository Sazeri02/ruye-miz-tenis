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

it('keeps the nape fixed to the moving skin through a sharp head turn', () => {
  for (const detail of ['match', 'compact'] as const)
    for (const side of [0, 1] as const) {
      const {
        bones,
        meshes: { hair, skin },
        skeleton,
        root,
        dispose,
      } = createAthlete(side, detail)
      const head = skeleton.bones.indexOf(bones.head)
      const {
        position: p,
        skinWeight: w,
        skinIndex: b,
      } = skin.geometry.attributes
      const rows = new Map<number, number>()
      for (let i = 0; i < p.count; i++) {
        if (p.getZ(i) > -0.054 || p.getY(i) < 1.55 || p.getY(i) > 1.61) continue
        const influence =
          b.getX(i) === head ? w.getX(i) : b.getY(i) === head ? w.getY(i) : 0
        rows.set(p.getY(i), influence)
      }
      const ordered = [...rows].sort(([a], [b]) => a - b)
      const points = hair.geometry.attributes.position
      const rest = new Vector3(),
        moved = new Vector3(),
        target = new Vector3(),
        pivot = new Vector3()
      bones.head.getWorldPosition(pivot)
      let worst = 0,
        rigid = 0,
        count = 0
      for (const yaw of [-0.75, 0.75]) {
        bones.head.rotation.set(0.2, yaw, 0)
        root.updateMatrixWorld(true)
        for (let i = 0; i < points.count; i++) {
          rest.fromBufferAttribute(points, i)
          if (rest.y >= 1.596 || rest.z > -0.054) continue
          const hi = ordered.findIndex(([y]) => y >= rest.y)
          const [y0, f0] = ordered[hi - 1],
            [y1, f1] = ordered[hi]
          const f = f0 + ((f1 - f0) * (rest.y - y0)) / (y1 - y0)
          moved
            .copy(rest)
            .sub(pivot)
            .applyQuaternion(bones.head.quaternion)
            .add(pivot)
          target.lerpVectors(rest, moved, f)
          rigid = Math.max(rigid, moved.distanceTo(target))
          worst = Math.max(
            worst,
            hair.getVertexPosition(i, moved).distanceTo(target),
          )
          count++
        }
      }
      console.info('nape drift', detail, side, { count, worst, rigid })
      expect(count).toBeGreaterThan(10)
      expect(rigid).toBeGreaterThan(0.003)
      expect(worst).toBeLessThan(0.00025)
      dispose()
    }
})

it('retains the throat relief and symmetric clavicle ridges in the lower-detail bind mesh', () => {
  const material = new MeshBasicMaterial({ side: DoubleSide })
  for (const detail of ['match', 'compact'] as const) {
    const player = createAthlete(1, detail)
    const skin = new Mesh(player.meshes.skin.geometry, material)
    const ray = new Raycaster(new Vector3(), new Vector3(0, 0, -1), 0, 0.09)
    const depth = (x: number) => {
      ray.ray.origin.set(x, 1.49, 0.11)
      return 0.11 - ray.intersectObject(skin, false)[0].distance
    }
    const prominence = depth(0) - depth(0.014)
    console.info(detail, { prominence })
    expect(prominence).toBeGreaterThan(0.004)
    expect(prominence).toBeLessThan(0.008)
    const symmetry = Math.abs(depth(0.031) - depth(-0.031))
    console.info(detail, { symmetry })
    expect(symmetry).toBeLessThan(0.00065)
    player.dispose()
  }
  material.dispose()
})

it.each(['compact', 'match'] as const)(
  'eases the %s nape into the occiput without a shelf',
  (detail) => {
    const actor = createAthlete(1, detail)
    const p = actor.meshes.skin.geometry.attributes.position
    const profile: Vector3[] = []
    for (let i = 0; i < p.count; i++) {
      if (
        Math.abs(p.getX(i)) < 1e-6 &&
        p.getZ(i) < -0.05 &&
        p.getY(i) > 1.494 &&
        p.getY(i) < 1.581
      )
        profile.push(new Vector3().fromBufferAttribute(p, i))
    }
    expect(profile.length).toBeGreaterThanOrEqual(9)
    let peak = 0
    for (let i = 2; i < profile.length; i++) {
      const a = profile[i - 1].clone().sub(profile[i - 2]),
        b = profile[i].clone().sub(profile[i - 1])
      peak = Math.max(peak, a.angleTo(b))
    }
    console.info(detail, 'nape turn', peak)
    expect(peak).toBeLessThan(0.2)
    actor.dispose()
  },
)

it.each(['compact', 'match'] as const)(
  'anchors the %s lower neck to the shirt while the jaw turns with the head',
  (detail) => {
    const actor = createAthlete(1, detail)
    const mesh = actor.meshes.skin,
      p = mesh.geometry.attributes.position
    const base: number[] = [],
      jaw: number[] = []
    for (let i = 0; i < p.count; i++) {
      if (Math.abs(p.getY(i) - 1.46) < 1e-5 && Math.abs(p.getX(i)) < 0.1)
        base.push(i)
      if (
        p.getY(i) > 1.545 &&
        p.getY(i) < 1.553 &&
        p.getZ(i) > 0.085 &&
        Math.abs(p.getX(i)) < 0.025
      )
        jaw.push(i)
    }
    expect(base.length).toBe(detail === 'match' ? 24 : 16)
    expect(jaw.length).toBeGreaterThan(3)
    const { neck, head } = actor.bones
    const rest = jaw.map((i) =>
      head.worldToLocal(new Vector3().fromBufferAttribute(p, i)),
    )
    const point = new Vector3()
    for (const yaw of [-0.8, 0.8]) {
      neck.rotation.set(-0.36, yaw, 0.22)
      head.rotation.x = 0.52
      actor.root.updateMatrixWorld(true)
      for (const i of base) {
        mesh.getVertexPosition(i, point)
        expect(
          point.distanceTo(new Vector3().fromBufferAttribute(p, i)),
        ).toBeLessThan(1e-6)
      }
      jaw.forEach((i, j) => {
        mesh.getVertexPosition(i, point)
        expect(head.worldToLocal(point).distanceTo(rest[j])).toBeLessThan(1e-6)
      })
    }
    actor.dispose()
  },
)
