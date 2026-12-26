import { Ray, Vector3, type SkinnedMesh } from 'three'

// Compare skinned triangle intersections on rays through the belt and
// through its lower supporting ring. Keep this off the game render path.
export function waistband(jersey: SkinnedMesh, shorts: SkinnedMesh) {
  const stride = (mesh: SkinnedMesh) => {
    const uv = mesh.geometry.getAttribute('uv')
    let n = 0
    while (n < uv.count && !uv.getY(n)) n++
    if (n !== 25 && n !== 17) throw Error('Unknown waistband layout')
    return n
  }
  const s = stride(jersey), b = stride(shorts)
  const outside = Array.from({length: 8*s}, () => new Vector3())
  const upper = Array.from({length: b}, () => new Vector3())
  const bottom = Array.from({length: b}, () => new Vector3())
  const centre = new Vector3()
  const ray = new Ray(), hit = new Vector3(), midpoint = new Vector3()
  const index = jersey.geometry.index!
  const counters = () => ({checked: 0, missed: 0, inside: 0, minimumMm: Infinity, maximumMm: -Infinity})
  const top = counters(), middle = counters(), lower = counters()
  function probe(point: Vector3, stats: ReturnType<typeof counters>) {
    ray.direction.subVectors(point,ray.origin).normalize()
    let nearest = Infinity
    for (let i = 0; i < 7*(s-1)*6; i += 3) {
      const a = outside[index.getX(i)], p = outside[index.getX(i+1)], c = outside[index.getX(i+2)]
      if (ray.intersectTriangle(a,p,c,false,hit)) nearest = Math.min(nearest,hit.distanceTo(ray.origin))
    }
    if (!Number.isFinite(nearest)) {
      stats.missed++
      return
    }
    const gap = 1000 * (nearest-point.distanceTo(ray.origin))
    stats.minimumMm = Math.min(stats.minimumMm,gap)
    stats.maximumMm = Math.max(stats.maximumMm,gap)
    stats.checked++
    if (gap < 0) stats.inside++
  }
  function sample() {
    shorts.updateWorldMatrix(true,false)
    jersey.updateWorldMatrix(true,false)
    for (let i = 0; i < outside.length; i++) {
      jersey.getVertexPosition(i,outside[i]).applyMatrix4(jersey.matrixWorld)
    }
    centre.set(0,0,0)
    for (const row of [4,5]) {
      const band = row === 5 ? upper : bottom
      ray.origin.set(0,0,0)
      for (let i = 0; i < b; i++) {
        shorts.getVertexPosition(row*b+i,band[i]).applyMatrix4(shorts.matrixWorld)
        if (i < b-1) ray.origin.add(band[i])
      }
      ray.origin.divideScalar(b-1)
      centre.add(ray.origin)
      for (let i = 0; i < b-1; i++) {
        probe(band[i], row === 5 ? top : lower)
        probe(midpoint.lerpVectors(band[i],band[i+1],0.5), row === 5 ? top : lower)
      }
    }
    // Span the interior of the strip on its actual vertical and
    // diagonal mesh edges. A midpoint of the four corners could lie
    // off both triangles when a panel twists.
    ray.origin.copy(centre).multiplyScalar(0.5)
    for (let i = 0; i < b-1; i++) {
      probe(midpoint.lerpVectors(upper[i],bottom[i],0.5), middle)
      probe(midpoint.lerpVectors(upper[i],bottom[i+1],0.5), middle)
    }
  }
  return { origin: ray.origin, sample, report: () => ({ top, middle, lower }) }
}
