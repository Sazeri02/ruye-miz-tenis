import { Mesh, Ray, Raycaster, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { createAthlete } from '../../src/characters'

it('preserves each asymmetric facial profile when switching detail', () => {
  // Paired probes on the cheek, nasal wing and chin in bind space. These
  // bounds guard the authored silhouette through a resize, in metres.
  const probes = [
    [0.037, 1.617],
    [0.013, 1.606],
    [0.018, 1.55],
  ]
  const ray = new Raycaster(new Vector3(), new Vector3(0, 0, -1))
  for (const side of [0, 1] as const) {
    const actor = createAthlete(side)
    function profile() {
      const skin = actor.meshes.skin
      const mesh = new Mesh(skin.geometry, skin.material)
      function depth(x: number, y: number) {
        ray.ray.origin.set(x, y, 0.2)
        const [hit] = ray.intersectObject(mesh, false)
        if (!hit) throw Error('Missing facial surface')
        return hit.point.z
      }
      return probes.map(([x, y]) => depth(x, y) - depth(-x, y))
    }
    const full = profile()
    actor.setDetail('compact')
    const reduced = profile()
    for (const [i, delta] of full.entries()) {
      expect(Math.abs(delta)).toBeGreaterThan(0.0005)
      expect(Math.abs(delta)).toBeLessThan(0.004)
      expect(Math.abs(delta - reduced[i])).toBeLessThan(0.0005)
    }
    actor.dispose()
  }
})

it.each(['match', 'compact'] as const)(
  'keeps the %s ear and nostril returns inside the head on both sides',
  (detail) => {
    for (const side of [0, 1] as const) {
      const actor = createAthlete(side, detail)
      const skin = actor.meshes.skin.geometry
      const p = skin.attributes.position
      const index = skin.index!.array
      const points = Array.from({ length: p.count }, (_, i) =>
        new Vector3().fromBufferAttribute(p, i),
      )
      // Find connected surfaces independent of tessellation and vertex order.
      const parent = points.map((_, i) => i)
      const root = (i: number): number => {
        while (parent[i] !== i) {
          parent[i] = parent[parent[i]]
          i = parent[i]
        }
        return i
      }
      for (let i = 0; i < index.length; i += 3) {
        const a = root(index[i])
        parent[root(index[i + 1])] = a
        parent[root(index[i + 2])] = a
      }

      const head = root(points.findIndex((p) => p.y > 1.75 && p.z < 0))
      const patches = new Map<number, Map<number, number>>()
      const skull: Vector3[][] = []
      for (let i = 0; i < index.length; i += 3) {
        const id = root(index[i])
        const a = points[index[i]]
        if (id === head) {
          if (a.y > 1.53 && a.y < 1.68)
            skull.push([a, points[index[i + 1]], points[index[i + 2]]])
          continue
        }
        const ear = Math.abs(a.x) > 0.06 && Math.abs(a.z) < 0.04
        const nose = Math.abs(a.x) < 0.022 && a.y < 1.611 && a.z > 0.085
        if (a.y < 1.59 || a.y > 1.66 || !(ear || nose)) continue
        if (!patches.has(id)) patches.set(id, new Map())
        const boundary = patches.get(id)!
        // Interior edges occur twice, with opposite winding.
        for (let j = 0; j < 3; j++) {
          const from = index[i + j],
            to = index[i + ((j + 1) % 3)]
          if (!boundary.delete(to * p.count + from))
            boundary.set(from * p.count + to, from)
        }
      }
      expect(patches.size).toBe(4)
      const ray = new Ray(),
        hit = new Vector3()
      const gap = (point: Vector3, ear: boolean) => {
        if (ear) ray.direction.set(-Math.sign(point.x), 0, 0)
        else ray.direction.set(0, 0, -1)
        ray.origin.copy(point).addScaledVector(ray.direction, -0.1)
        let distance = Infinity
        for (const [a, b, c] of skull)
          if (ray.intersectTriangle(a, b, c, true, hit))
            distance = Math.min(distance, ray.origin.distanceTo(hit))
        return distance - 0.1
      }

      // A chord across a curved cheek can lift even if both ends are buried.
      const point = new Vector3()
      for (const [id, boundary] of patches) {
        const ear = Math.abs(points[id].x) > 0.06
        expect(boundary.size).toBeGreaterThanOrEqual(10)
        let peak = -Infinity
        for (const [key, from] of boundary) {
          const to = key % p.count
          for (const t of [0, 0.25, 0.5, 0.75]) {
            point.lerpVectors(points[from], points[to], t)
            peak = Math.max(peak, gap(point, ear))
          }
        }
        expect(peak, ear ? 'ear root' : 'alar rim').toBeLessThan(-0.00005)
      }
      actor.dispose()
    }
  },
)

it.each(['match', 'compact'] as const)(
  'matches the fixed edge normals of the %s lids to the adjacent skin',
  (detail) => {
    const ray = new Raycaster(new Vector3(), new Vector3(0, 0, -1))
    for (const side of [0, 1] as const) {
      const actor = createAthlete(side, detail)
      const skin = actor.meshes.skin
      const { position, normal, skinIndex, skinWeight } =
        skin.geometry.attributes
      const head = actor.skeleton.bones.indexOf(actor.bones.head)
      const lids = actor.skeleton.bones.map((bone, i) =>
        bone.name.endsWith('Lid') ? i : -1,
      )
      let count = 0,
        worst = 0
      const n = new Vector3()
      const mesh = new Mesh(skin.geometry, skin.material)
      for (let i = 0; i < position.count; i++) {
        if (!lids.includes(skinIndex.getY(i)) || skinWeight.getY(i) !== 0)
          continue
        const x = Math.abs(position.getX(i))
        if (x < 0.02 || x > 0.044) continue // exclude both canthi
        ray.ray.origin.set(position.getX(i), position.getY(i), 0.2)
        const base = ray
          .intersectObject(mesh, false)
          .find((hit) => hit.face && skinIndex.getY(hit.face.a) === head)
        if (!base?.normal) throw Error('Missing orbit')
        worst = Math.max(
          worst,
          n.fromBufferAttribute(normal, i).angleTo(base.normal),
        )
        count++
      }
      console.info(side, detail, { count, worst })
      expect(count).toBeGreaterThan(24)
      expect(worst).toBeLessThan(0.01)
      actor.dispose()
    }
  },
)
