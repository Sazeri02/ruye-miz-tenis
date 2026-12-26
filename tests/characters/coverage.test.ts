import { Ray, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { createAthlete } from '../../src/characters'
it.each(['compact', 'match'] as const)(
  'covers the %s eye during closure',
  (detail) => {
    const actor = createAthlete(0, detail)
    const { eyes, skin } = actor.meshes
    const p = skin.geometry.attributes.position,
      index = skin.geometry.index!.array
    const q = eyes.geometry.attributes.position
    const hit = new Vector3(),
      v = new Vector3()
    const ray = new Ray(new Vector3(), new Vector3(0, 0, -1))
    const lids = new Map<number, Vector3>()
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) > 1.62 && p.getY(i) < 1.665 && p.getZ(i) > 0.04)
        lids.set(i, new Vector3())
    }
    const faces = []
    for (let i = 0; i < index.length; i += 3) {
      const a = lids.get(index[i]),
        b = lids.get(index[i + 1]),
        c = lids.get(index[i + 2])
      if (a && b && c) faces.push({ a, b, c })
    }
    actor.root.gaze!.close(1)
    actor.root.updateMatrixWorld(true)
    for (const [i, v] of lids) skin.getVertexPosition(i, v)
    // Test all eye vertices, including the corners and glints at glancing angles.
    for (const angle of [0, 35, 60, 75]) {
      ray.direction.set(
        -Math.sin((angle * Math.PI) / 180),
        0,
        -Math.cos((angle * Math.PI) / 180),
      )
      let uncovered = 0,
        total = 0,
        peak = -Infinity,
        where: number[] = []
      for (const x of [-3, 0, 3])
        for (const y of [-1.4, 0, 1.4]) {
          actor.root.gaze!.aim(
            actor.bones.head.localToWorld(new Vector3(x, y, 1)),
          )
          actor.root.updateMatrixWorld(true)
          for (let i = 0; i < q.count; i++) {
            eyes.getVertexPosition(i, v)
            ray.origin.copy(v).addScaledVector(ray.direction, -0.2)
            let z = -Infinity
            for (const { a, b, c } of faces)
              if (ray.intersectTriangle(a, b, c, true, hit))
                z = Math.max(z, hit.z)
            if (v.z > z + 1e-9) uncovered++
            if (v.z - z > peak) {
              peak = v.z - z
              where = [i, x, y, ...v.toArray()]
            }
            total++
          }
        }
      expect(total).toBeGreaterThan(2500)
      expect(uncovered, JSON.stringify({ angle, peak, where })).toBe(0)
    }
    actor.dispose()
  },
)
