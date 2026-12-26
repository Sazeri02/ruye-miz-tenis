import { Ray, Vector3, Triangle } from 'three'
import { expect, it } from 'vitest'
import { createAthlete } from '../../src/characters'
it.each(['compact', 'match'] as const)(
  'eases each %s closed lower lid into the cheek',
  (detail) => {
    const hit = new Vector3(),
      weights = new Vector3()
    const ray = new Ray(new Vector3(), new Vector3(0, 0, -1))
    for (const side of [0, 1] as const) {
      const actor = createAthlete(side, detail)
      actor.root.gaze!.close(1)
      actor.root.updateMatrixWorld(true)
      const skin = actor.meshes.skin
      const { position: p, color } = skin.geometry.attributes,
        idx = skin.geometry.index!.array
      const section = new Map<number, Vector3>()
      for (let i = 0; i < p.count; i++) {
        if (p.getZ(i) > 0.035 && p.getY(i) > 1.605 && p.getY(i) < 1.673)
          section.set(i, skin.getVertexPosition(i, new Vector3()))
      }
      const faces = []
      for (let i = 0; i < idx.length; i += 3) {
        const a = section.get(idx[i]),
          b = section.get(idx[i + 1]),
          c = section.get(idx[i + 2])
        if (a && b && c) faces.push({ a, b, c, i })
      }
      let worst = 0
      for (const x of [0.027, 0.032, 0.037, -0.027, -0.032, -0.037]) {
        let last = 0
        for (let step = 0; step <= 60; step++) {
          ray.origin.set(x, 1.63 + step * 0.00015, 0.2)
          let z = -Infinity,
            red = 0
          for (const { a, b, c, i } of faces) {
            if (!ray.intersectTriangle(a, b, c, true, hit) || hit.z <= z)
              continue
            z = hit.z
            Triangle.getBarycoord(hit, a, b, c, weights)
            red =
              weights.x * color.getX(idx[i]) +
              weights.y * color.getX(idx[i + 1]) +
              weights.z * color.getX(idx[i + 2])
          }
          if (red <= 0) throw Error('Missing cheek surface')
          if (last) worst = Math.max(worst, Math.abs(red / last - 1))
          last = red
        }
      }
      console.info('lower lid seam', side, detail, worst)
      expect.soft(worst).toBeLessThan(0.08)
      actor.dispose()
    }
  },
)
