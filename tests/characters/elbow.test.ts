import { Box3, Ray, Vector3 } from 'three'
import { it, expect } from 'vitest'
import { createAthlete } from '../../src/characters'

// Worst measured elbow diameters in the first 720 ticks of the seed-zero
// service, sampled every fourth tick. Preserve these transforms as stress
// cases even as the match engine revises the course of the rally.
const poses = [
  [0, 'left', 440, [-0.830328165, 0.065906416, -0.171466852, 0.526127933]],
  [0, 'right', 44, [-0.372412671, 0.181968671, 0.712685241, 0.565929282]],
  [1, 'left', 304, [-0.710022571, 0.020618967, -0.47766342, 0.516991745]],
  [1, 'right', 264, [-0.64614138, 0.029194833, 0.237028925, 0.724890521]],
] as const

it('preserves at least four fifths of the folded elbow diameter through service and recovery', () => {
  for (const detail of ['match', 'compact'] as const) {
    const models = [createAthlete(0, detail), createAthlete(1, detail)]
    const a = new Vector3(),
      b = new Vector3()
    let smallest = Infinity
    for (const [side, arm, tick, pose] of poses) {
      const player = models[side]
      const mesh = player.meshes.skin
      const p = mesh.geometry.attributes.position
      const joint = player.bones[`${arm}LowerArm`]
      joint.quaternion.fromArray(pose).normalize()
      player.root.updateMatrixWorld(true)
      let min = Infinity
      for (const height of [1.116, 1.137, 1.161]) {
        const row: number[] = []
        for (let i = 0; i < p.count; i++)
          if (
            Math.abs(p.getY(i) - height) < 0.00001 &&
            p.getX(i) * (arm === 'left' ? 1 : -1) > 0.14 &&
            p.getZ(i) < 0.07
          )
            row.push(i)
        expect(row.length).toBe(detail === 'match' ? 24 : 16)
        const n = row.length / 2
        for (let j = 0; j < n; j++) {
          const i = row[j],
            opposite = row[j + n]
          const rest = a
            .fromBufferAttribute(p, i)
            .distanceTo(b.fromBufferAttribute(p, opposite))
          const posed = mesh
            .getVertexPosition(i, a)
            .distanceTo(mesh.getVertexPosition(opposite, b))
          min = Math.min(min, posed / rest)
        }
      }
      console.info('elbow', detail, side, arm, tick, min)
      smallest = Math.min(smallest, min)
    }
    for (const player of models) player.dispose()
    expect.soft(smallest).toBeGreaterThan(0.8)
  }
})

it.each([
  [1.08, 1.204, 0.135],
  [1.04, 1.251, 0.225],
])('rounds the stretched outer arm starting at %s m', (startY, endY, span) => {
  for (const detail of ['match', 'compact'] as const) {
    const models = [createAthlete(0, detail), createAthlete(1, detail)]
    const count = detail === 'match' ? 24 : 16
    let maximum = 0
    for (const [side, arm, tick, pose] of poses) {
      const player = models[side]
      const mesh = player.meshes.skin
      const p = mesh.geometry.attributes.position
      player.bones[`${arm}LowerArm`].quaternion.fromArray(pose).normalize()
      player.root.updateMatrixWorld(true)
      const start = Array.from({ length: p.count }, (_, i) => i).find(
        (i) =>
          Math.abs(p.getY(i) - startY) < 0.00001 &&
          p.getX(i) * (arm === 'left' ? 1 : -1) > 0.14,
      )!
      const radii: number[] = []
      let stretched = 0
      for (let j = 0; j < count; j++) {
        const points: Vector3[] = []
        let distance = 0
        for (let i = start + j; p.getY(i) < endY; i += count) {
          const point = mesh.getVertexPosition(i, new Vector3())
          if (points.length) distance += point.distanceTo(points.at(-1)!)
          points.push(point)
        }
        if (distance < span) continue
        stretched++
        for (let k = 1; k < points.length - 1; k++) {
          const prev = points[k].clone().sub(points[k - 1])
          const next = points[k + 1].clone().sub(points[k])
          radii[k - 1] = Math.max(
            radii[k - 1] ?? 0,
            (prev.angleTo(next) * 180) / Math.PI,
          )
        }
      }
      console.info(
        'turns',
        detail,
        tick,
        stretched,
        radii.map((v) => v.toFixed(2)).join(','),
      )
      expect(stretched).toBeGreaterThan(3)
      maximum = Math.max(maximum, ...radii)
    }
    for (const player of models) player.dispose()
    expect.soft(maximum).toBeLessThan(32)
  }
})

// Count finite edge crossings of non-adjacent skin triangles, after
// deformation. A normal or lighting change cannot hide an intersection.
it('keeps the inner flexor crease free of skin crossings', () => {
  const ray = new Ray(),
    hit = new Vector3()
  const player = createAthlete(1, 'compact')
  for (const detail of ['compact', 'match'] as const) {
    player.setDetail(detail)
    const mesh = player.meshes.skin
    const p = mesh.geometry.attributes.position
    const idx = mesh.geometry.index!.array
    for (const [, arm, tick, pose] of poses) {
      player.bones[`${arm}LowerArm`].quaternion.fromArray(pose).normalize()
      player.root.updateMatrixWorld(true)
      const points = new Map<number, Vector3>()
      for (let i = 0; i < p.count; i++) {
        if (
          p.getY(i) < 1.039 ||
          p.getY(i) > 1.251 ||
          p.getX(i) * (arm === 'left' ? 1 : -1) < 0.165
        )
          continue
        points.set(i, mesh.getVertexPosition(i, new Vector3()))
      }
      const triangles = []
      for (let i = 0; i < idx.length; i += 3) {
        const a = points.get(idx[i]),
          b = points.get(idx[i + 1]),
          c = points.get(idx[i + 2])
        if (a && b && c) {
          const vertices = [a, b, c]
          triangles.push({ vertices, box: new Box3().setFromPoints(vertices) })
        }
      }
      const crosses = (from: Vector3[], to: Vector3[]) => {
        for (let j = 0; j < 3; j++) {
          ray.origin.copy(from[j])
          ray.direction.subVectors(from[(j + 1) % 3], ray.origin)
          const length = ray.direction.length()
          ray.direction.normalize()
          if (!ray.intersectTriangle(to[0], to[1], to[2], false, hit)) continue
          const distance = hit.distanceTo(ray.origin)
          if (distance > 1e-7 && distance < length - 1e-7) return true
        }
        return false
      }
      let intersections = 0
      for (let i = 0; i < triangles.length; i++) {
        const a = triangles[i]
        for (let j = i + 1; j < triangles.length; j++) {
          const b = triangles[j]
          if (
            !a.box.intersectsBox(b.box) ||
            a.vertices.some((v) => b.vertices.includes(v))
          )
            continue
          if (
            crosses(a.vertices, b.vertices) ||
            crosses(b.vertices, a.vertices)
          )
            intersections++
        }
      }
      console.info('crease', detail, tick, triangles.length, intersections)
      expect(triangles.length).toBeGreaterThan(240)
      expect.soft(intersections).toBe(0)
    }
  }
  player.dispose()
})
