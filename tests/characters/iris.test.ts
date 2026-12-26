import { Ray, Vector3 } from 'three'
import { it, expect } from 'vitest'
import { createAthlete } from '../../src/characters'
it.each(['compact', 'match'] as const)(
  'fits the moving %s iris to the ocular surface',
  (detail) => {
    const actor = createAthlete(0, detail)
    const mesh = actor.meshes.eyes,
      g = mesh.geometry
    const { skinIndex: ids, color } = g.attributes
    const head = actor.skeleton.bones.indexOf(actor.bones.head)
    const faces = []
    for (let j = 0; j < g.index!.count; j += 3) {
      const t = [0, 1, 2].map((n) => g.index!.getX(j + n))
      if (ids.getX(t[0]) !== head) continue
      faces.push(t.map((i) => mesh.getVertexPosition(i, new Vector3())))
    }
    const hit = new Vector3(),
      v = new Vector3()
    const ray = new Ray(new Vector3(), new Vector3(0, 0, -1))
    for (const x of [-3, 0, 3]) {
      let min = Infinity,
        max = -Infinity,
        hidden = 0,
        total = 0,
        missed = 0
      for (const y of [-1.4, 0, 1.4]) {
        actor.root.gaze!.aim(
          actor.bones.head.localToWorld(new Vector3(x, y, 1)),
        )
        actor.root.updateMatrixWorld(true)
        for (let i = 0; i < ids.count; i++) {
          if (ids.getX(i) === head || color.getX(i) > 0.4) continue
          mesh.getVertexPosition(i, v)
          ray.origin.copy(v).z = 0.2
          let z = -Infinity
          for (const [a, b, c] of faces)
            if (ray.intersectTriangle(a, b, c, true, hit))
              z = Math.max(z, hit.z)
          if (!Number.isFinite(z)) {
            missed++
            continue
          }
          const gap = 1000 * (v.z - z)
          total++
          if (gap < 0) hidden++
          min = Math.min(min, gap)
          max = Math.max(max, gap)
        }
      }
      console.info(
        'limbus',
        detail,
        x,
        JSON.stringify({ min, max, total, hidden, missed }),
      )
      expect(total).toBeGreaterThan(300)
      expect(hidden).toBe(0)
      expect(min).toBeGreaterThan(0.035)
      expect(max).toBeLessThan(0.85)
      // The caps can extend behind the lids above and below the sclera.
      expect(missed / (total + missed)).toBeLessThan(0.08)
    }
    actor.dispose()
  },
)
