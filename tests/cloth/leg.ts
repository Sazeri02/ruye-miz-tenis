import { Ray, Vector3, type SkinnedMesh } from 'three'

// Probe the posed skin at the inner lip and the next three free rings.
// Cast through vertices and edge midpoints to catch chord intersections
// when the character switches detail without replacing the garment.
export function legClearance(skin: SkinnedMesh, shorts: SkinnedMesh, side: 'left' | 'right') {
  const uv = shorts.geometry.getAttribute('uv')
  let stride = 0
  while (stride < uv.count && uv.getY(stride) === 0) stride++
  if (stride !== 17 && stride !== 25) throw Error('Unknown shorts layout')
  const id = skin.skeleton.bones.findIndex(b => b.name === side+'UpperLeg')
  const points = new Map<number, Vector3>()
  const faces: Vector3[] = []
  let source: typeof skin.geometry | undefined
  function bindSkin() {
    source = skin.geometry
    const { skinIndex, skinWeight, position } = source.attributes
    points.clear()
    faces.length = 0
    for (let i = 0; i < position.count; i++) {
      if (position.getY(i) < 0.56) continue
      for (let c = 0; c < 4; c++) {
        if (skinIndex.getComponent(i,c) === id && skinWeight.getComponent(i,c) > 0.6) {
          points.set(i,new Vector3())
        }
      }
    }
    const index = skin.geometry.index!
    for (let i = 0; i < index.count; i += 3) {
      const a = points.get(index.getX(i)), b = points.get(index.getX(i+1)), c = points.get(index.getX(i+2))
      if (a && b && c) faces.push(a,b,c)
    }
  }
  const ring = Array.from({length: stride}, () => new Vector3())
  const ray = new Ray(), mid = new Vector3(), hit = new Vector3()
  const report = { minimumMm: Infinity, checked: 0 }
  function check(p: Vector3) {
    ray.direction.subVectors(p,ray.origin).normalize()
    let radius = -Infinity
    for (let i = 0; i < faces.length; i += 3) {
      if (ray.intersectTriangle(faces[i],faces[i+1],faces[i+2],false,hit)) {
        radius = Math.max(radius,ray.origin.distanceTo(hit))
      }
    }
    if (!Number.isFinite(radius)) return
    report.checked++
    report.minimumMm = Math.min(report.minimumMm,1000*(p.distanceTo(ray.origin)-radius))
  }
  function sample() {
    if (source !== skin.geometry) bindSkin()
    for (const [v,p] of points) skin.getVertexPosition(v,p)
    for (const row of [0,5,6,7]) {
      const start = ((side === 'left' ? 6 : 18)+row)*stride
      ray.origin.set(0,0,0)
      for (let i = 0; i < stride; i++) {
        shorts.getVertexPosition(start+i,ring[i])
        if (i < stride-1) ray.origin.add(ring[i])
      }
      ray.origin.divideScalar(stride-1)
      for (let i = 0; i < stride-1; i++) {
        check(ring[i])
        check(mid.lerpVectors(ring[i],ring[i+1],0.5))
      }
    }
  }
  return { sample, report }
}
