import { Ray, Vector3, type SkinnedMesh } from 'three'

/**
 * Measure the exposed binding against the first six skin rings on the
 * studio character. The inward neck return is deliberately buried.
 * Use actual skinned positions, including the interpolated triangle edges.
 */
export function neckline(jersey: SkinnedMesh, skin: SkinnedMesh) {
  const uv = jersey.geometry.getAttribute('uv')
  let n = 0
  while (n < uv.count && uv.getY(n) === 0) n++
  const stride = n
  n--
  if (n !== 16 && n !== 24) throw Error('Unknown jersey layout')
  const origin = new Vector3(), end = new Vector3(), next = new Vector3()
  const ray = new Ray(), hit = new Vector3()
  let checked = 0, missed = 0, inside = 0
  let minimum = Infinity, maximum = -Infinity
  function probe(p: Vector3) {
    ray.origin.copy(origin)
    ray.direction.subVectors(p, origin).normalize()
    let nearest = Infinity
    const triangles = skin.geometry.index!
    for (let i = 0; i < 30*around; i += 3) {
      const a = vertices[triangles.getX(i)]
      const b = vertices[triangles.getX(i+1)]
      const c = vertices[triangles.getX(i+2)]
      if (ray.intersectTriangle(a,b,c,false,hit)) nearest = Math.min(nearest, origin.distanceTo(hit))
    }
    if (!Number.isFinite(nearest)) {
      missed++
      return
    }
    const gap = 1000 * (p.distanceTo(origin)-nearest)
    minimum = Math.min(minimum,gap)
    maximum = Math.max(maximum,gap)
    checked++
    if (gap < 0) inside++
  }
  // The rig can switch the skin LOD without replacing the garment.
  let around = 0
  let vertices: Vector3[] = []
  function sample() {
    const pos = skin.geometry.getAttribute('position')
    if (!around || vertices.length !== 6*around || pos.getY(around) === pos.getY(0) ||
        pos.getY(around-1) !== pos.getY(0)) {
      around = 0
      while (around < pos.count && pos.getY(around) === pos.getY(0)) around++
      if (around !== 16 && around !== 24) throw Error('Unknown neck layout')
      vertices = Array.from({ length: 6*around }, () => new Vector3())
    }
    skin.updateWorldMatrix(true,false)
    jersey.updateWorldMatrix(true,false)
    origin.set(0,0,0)
    for (let i = 0; i < vertices.length; i++) {
      skin.getVertexPosition(i,vertices[i]).applyMatrix4(skin.matrixWorld)
      if (i >= around && i < 2*around) origin.add(vertices[i])
    }
    origin.divideScalar(around)
    for (let row = 21; row <= 22; row++) {
      for (let col = 0; col < n; col++) {
        const i = row*stride+col
        jersey.getVertexPosition(i,end).applyMatrix4(jersey.matrixWorld)
        jersey.getVertexPosition(i+1,next).applyMatrix4(jersey.matrixWorld)
        probe(end)
        probe(end.lerp(next,0.5))
      }
    }
  }
  function report() {
    return { checked, missed, inside, minimumMm: minimum, maximumMm: maximum }
  }
  return { origin, sample, report }
}
