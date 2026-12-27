import { Box3, Ray, Vector3, type SkinnedMesh } from 'three'

export function elbowCrossings(mesh: SkinnedMesh, arm: 'left' | 'right') {
  const p = mesh.geometry.attributes.position
  const indices: number[] = []
  for (let i = 0; i < p.count; i++) {
    if (
      p.getY(i) < 0.985 ||
      p.getY(i) > 1.303 ||
      p.getX(i) * (arm === 'left' ? 1 : -1) < 0.165
    )
      continue
    indices.push(i)
  }
  return surfaceCrossings(mesh, indices, 240)
}

// Cache the topology for a fixed level of detail. Sweep the posed bounds
// along Y before testing finite edges against non-adjacent triangles.
export function surfaceCrossings(
  mesh: SkinnedMesh,
  indices: Iterable<number>,
  minimumFaces: number,
) {
  const ray = new Ray(),
    hit = new Vector3()
  const idx = mesh.geometry.index!.array
  const points = new Map<number, Vector3>()
  for (const i of indices) points.set(i, new Vector3())
  const triangles: Array<{ vertices: Vector3[]; box: Box3 }> = []
  for (let i = 0; i < idx.length; i += 3) {
    const a = points.get(idx[i]),
      b = points.get(idx[i + 1]),
      c = points.get(idx[i + 2])
    if (a && b && c) {
      const vertices = [a, b, c]
      triangles.push({ vertices, box: new Box3().setFromPoints(vertices) })
    }
  }
  if (triangles.length < minimumFaces) throw Error('Missing skin surface')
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
  return () => {
    for (const [i, v] of points) mesh.getVertexPosition(i, v)
    for (const t of triangles) t.box.setFromPoints(t.vertices)
    triangles.sort((a, b) => a.box.min.y - b.box.min.y)
    let intersections = 0
    for (let i = 0; i < triangles.length; i++) {
      const a = triangles[i]
      for (let j = i + 1; j < triangles.length; j++) {
        const b = triangles[j]
        if (b.box.min.y > a.box.max.y) break
        if (
          !a.box.intersectsBox(b.box) ||
          a.vertices.some((v) => b.vertices.includes(v))
        )
          continue
        if (crosses(a.vertices, b.vertices) || crosses(b.vertices, a.vertices))
          intersections++
      }
    }
    return intersections
  }
}
