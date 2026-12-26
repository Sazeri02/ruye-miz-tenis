import { Ray, Vector3, type SkinnedMesh } from 'three'

/**
 * Measure the exposed binding against the six neck rings on the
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
    for (let i = 0; i < faces.length; i += 3) {
      const a = vertices[faces[i]]
      const b = vertices[faces[i+1]]
      const c = vertices[faces[i+2]]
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
  let around = 0, start = 0
  const faces: number[] = []
  let source: typeof skin.geometry | undefined
  let vertices: Vector3[] = []
  function sample() {
    const pos = skin.geometry.getAttribute('position')
    if (source !== skin.geometry) {
      // The body can now precede the connected head. Find the full
      // horizontal base ring, then collect its actual indexed strips.
      around = 0
      for (start = 0; start < pos.count; start++) {
        if (Math.abs(pos.getY(start)-1.412) > 1e-5) continue
        let end = start+1
        while (end < pos.count && pos.getY(end) === pos.getY(start)) end++
        if ([16,24,52,84].includes(end-start)) {
          around = end-start
          break
        }
        start = end-1
      }
      if (!around) throw Error('Unknown neck layout')
      vertices = Array.from({ length: 6*around }, () => new Vector3())
      const index = skin.geometry.index!
      faces.length = 0
      for (let t = 0; t < index.count; t += 3) {
        const a = index.getX(t)-start, b = index.getX(t+1)-start, c = index.getX(t+2)-start
        if (Math.min(a,b,c) >= 0 && Math.max(a,b,c) < vertices.length) faces.push(a,b,c)
      }
      if (faces.length !== 30*around) throw Error('Incomplete neck surface')
      source = skin.geometry
    }
    skin.updateWorldMatrix(true,false)
    jersey.updateWorldMatrix(true,false)
    origin.set(0,0,0)
    for (let i = 0; i < vertices.length; i++) {
      skin.getVertexPosition(start+i,vertices[i]).applyMatrix4(skin.matrixWorld)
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
